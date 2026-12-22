/**
 * @fileoverview Stateful parser converting Codex rollout lines to SessionEvent[].
 *
 * Unlike OpenCode's stateless converter, this is stateful because:
 * - exec_command_begin/end and mcp_tool_call_begin/end need pairing by call_id
 * - turn_context sets the current model for subsequent events
 * - token_count repeats its cumulative total on duplicate events, so each
 *   call is counted only when `total_token_usage` changes
 *
 * Moved from sidekick-vscode to sidekick-shared for reuse across packages.
 *
 * @module parsers/codexParser
 */

import type { SessionEvent, MessageUsage } from '../types/sessionEvent';
import type {
  CodexRolloutLine,
  CodexSessionMeta,
  CodexResponseItem,
  CodexCompacted,
  CodexTurnContext,
  CodexEventMsg,
  CodexMessageItem,
  CodexReasoningItem,
  CodexFunctionCallItem,
  CodexFunctionCallOutputItem,
  CodexLocalShellCallItem,
  CodexCustomToolCallItem,
  CodexCustomToolCallOutputItem,
  CodexContentPart,
  CodexTokenUsage,
  CodexRateLimits,
  CodexTokenCountEvent,
  CodexTaskStartedEvent,
  CodexExecCommandBeginEvent,
  CodexExecCommandEndEvent,
  CodexMcpToolCallBeginEvent,
  CodexMcpToolCallEndEvent,
  CodexErrorEvent,
  CodexContextCompactedEvent,
  CodexPatchAppliedEvent,
  CodexPatchApplyEndEvent,
  CodexAgentMessageItem,
  CodexItemCompletedEvent,
} from '../types/codex';
import { isAggregateCodexLimit } from '../types/codex';
import { normalizeToolName } from './openCodeParser';
import { normalizeProviderUsage } from '../usageNormalization';
import {
  SUBAGENT_ACTIVITY_BLOCK_TYPE,
  SUBAGENT_ACTIVITY_ORIGIN_KIND,
  parseCodexAgentMessageText,
  type SubagentActivity,
  type SubagentActivityKind,
} from '../subagentActivity';
import {
  TURN_LIFECYCLE_BLOCK_TYPE,
  TURN_LIFECYCLE_ORIGIN_KIND,
  type TurnLifecycle,
  type TurnLifecycleKind,
} from '../turnLifecycle';
import {
  codexInheritedHistoryBoundary,
  isCodexInheritedRecord,
  parseCodexInheritedHistoryBoundary,
  withCodexStartMarker,
  type CodexInheritedHistoryBoundary,
} from './codexInheritedHistory';
import { extractPatchFilePaths } from './patchPaths';

/** Pending exec command awaiting its end event. */
interface PendingExecCommand {
  call_id: string;
  command: string[];
  workdir?: string;
  timestamp: string;
}

function reportedCompaction(
  tokensBefore: number | undefined,
  tokensAfter: number | undefined,
): Pick<SessionEvent, 'compaction'> | Record<string, never> {
  if (
    typeof tokensBefore !== 'number' ||
    typeof tokensAfter !== 'number' ||
    !Number.isFinite(tokensBefore) ||
    !Number.isFinite(tokensAfter) ||
    tokensBefore < tokensAfter ||
    tokensAfter < 0
  ) {
    return {};
  }
  return { compaction: { tokensBefore, tokensAfter } };
}

/** Pending MCP tool call awaiting its end event. */
interface PendingMcpToolCall {
  call_id: string;
  server_name?: string;
  tool_name: string;
  arguments?: Record<string, unknown>;
  timestamp: string;
}

function normalizeRateLimits(
  rateLimits: CodexRateLimits | null | undefined,
): SessionEvent['rateLimits'] | undefined {
  if (!rateLimits?.primary && !rateLimits?.secondary) return undefined;
  return {
    primary: rateLimits.primary
      ? {
          usedPercent: rateLimits.primary.used_percent || 0,
          windowMinutes: rateLimits.primary.window_minutes || 0,
          resetsAt: rateLimits.primary.resets_at || 0,
        }
      : undefined,
    secondary: rateLimits.secondary
      ? {
          usedPercent: rateLimits.secondary.used_percent || 0,
          windowMinutes: rateLimits.secondary.window_minutes || 0,
          resetsAt: rateLimits.secondary.resets_at || 0,
        }
      : undefined,
  };
}

const CODEX_USAGE_FIELDS = [
  'input_tokens',
  'cached_input_tokens',
  'cache_write_input_tokens',
  'output_tokens',
  'reasoning_output_tokens',
  'total_tokens',
] as const;

function usageField(usage: CodexTokenUsage, field: (typeof CODEX_USAGE_FIELDS)[number]): number {
  const value = usage[field];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function codexTotalOf(usage: CodexTokenUsage): number {
  return (
    usageField(usage, 'total_tokens') ||
    usageField(usage, 'input_tokens') + usageField(usage, 'output_tokens')
  );
}

/**
 * Resolve the usage of the single call a Codex `token_count` event reports.
 *
 * Codex emits `token_count` repeatedly — rate-limit refreshes and resumes
 * resend the same `info` — so summing `last_token_usage` per event counts
 * those calls again. `total_token_usage` is cumulative, which makes an
 * unchanged total the reliable duplicate signal. When `last_token_usage` is
 * missing, the call is the growth of the cumulative total (never the total
 * itself). A total that drops means the counter restarted; re-baseline on it.
 */
export function resolveCodexCallUsage(
  info:
    | { last_token_usage?: CodexTokenUsage | null; total_token_usage?: CodexTokenUsage | null }
    | null
    | undefined,
  previousTotal: CodexTokenUsage | null,
): {
  usage: CodexTokenUsage | null;
  total: CodexTokenUsage | null;
  /** `usage` is one model call's (`last_token_usage`), not a difference of running totals. */
  single?: boolean;
} {
  if (!info) return { usage: null, total: previousTotal };
  const last = info.last_token_usage ?? null;
  const total = info.total_token_usage ?? null;

  if (total && previousTotal) {
    const unchanged = CODEX_USAGE_FIELDS.every(
      (field) => usageField(total, field) === usageField(previousTotal, field),
    );
    if (unchanged) return { usage: null, total };
    if (codexTotalOf(total) < codexTotalOf(previousTotal)) {
      return last ? { usage: last, total, single: true } : { usage: total, total };
    }
  }
  if (last) return { usage: last, total: total ?? previousTotal, single: true };
  if (!total) return { usage: null, total: previousTotal };

  const delta = {} as CodexTokenUsage;
  let any = false;
  for (const field of CODEX_USAGE_FIELDS) {
    // Older Codex builds never write cache writes; keep their deltas' shape.
    if (field === 'cache_write_input_tokens' && total[field] === undefined) continue;
    const value = Math.max(
      0,
      usageField(total, field) - (previousTotal ? usageField(previousTotal, field) : 0),
    );
    delta[field] = value;
    if (value > 0) any = true;
  }
  return { usage: any ? delta : null, total };
}

/**
 * Codex-specific tool name normalization.
 * Extends the shared normalizeToolName with Codex-specific mappings.
 */
export function normalizeCodexToolName(name: string): string {
  if (!name) return name;
  const lower = name.toLowerCase();
  if (lower === 'local_shell' || lower === 'local_shell_call') return 'Bash';
  if (lower === 'exec_command') return 'Bash';
  if (lower === 'write_stdin') return 'Bash';
  if (lower === 'request_user_input') return 'AskUserQuestion';
  if (lower === 'update_plan') return 'UpdatePlan';
  if (lower === 'web_search') return 'WebSearch';
  return normalizeToolName(name);
}

/**
 * Normalizes Codex tool input fields for downstream monitor compatibility.
 */
export function normalizeCodexToolInput(
  canonicalToolName: string,
  rawToolName: string,
  input: Record<string, unknown>,
): Record<string, unknown> {
  const normalized = { ...input };
  normalized._sidekickRawToolName = rawToolName;

  // Codex exec_command uses cmd; monitor expects command for Bash context extraction.
  if (
    canonicalToolName === 'Bash' &&
    typeof normalized.cmd === 'string' &&
    normalized.command === undefined
  ) {
    normalized.command = normalized.cmd;
  }

  // request_user_input currently emits questions; keep as-is (compatible with AskUserQuestion extractor).
  return normalized;
}

function parsePlainTextFailure(output: string): boolean {
  if (!output) return false;
  const exitCodeMatch = /Process exited with code\s+(-?\d+)/i.exec(output);
  if (exitCodeMatch) {
    return Number(exitCodeMatch[1]) !== 0;
  }

  return /(Permission denied|No such file|not found|SyntaxError|failed|error:)/i.test(output);
}

/**
 * Extracts plain text from Codex message content.
 */
function extractTextFromContent(content: CodexContentPart[] | string): string {
  if (typeof content === 'string') return content;
  const texts: string[] = [];
  for (const part of content) {
    if (part.text) texts.push(part.text);
  }
  return texts.join('\n');
}

export { extractPatchFilePaths };

/** How a declined command or patch is recorded, in Claude Code's terms. */
const DECLINED_BY_USER = { decision: 'reject', source: 'user_reject' } as const;

/** Default cap on each piece of per-call correlation state the parser keeps. */
export const DEFAULT_MAX_TRACKED_TOOL_CALLS = 4096;

export interface CodexRolloutParserOptions {
  /**
   * How many call ids each correlation table (emitted tool uses, expanded
   * patches, pending exec and MCP calls) remembers before forgetting the
   * oldest. Bounds memory on long-running rollouts; default 4096.
   */
  maxTrackedToolCalls?: number;
  /**
   * Approximate bytes the parser may hold for pending tool calls: exec and
   * MCP calls still waiting for their end event (with their buffered command
   * or arguments) and `apply_patch` calls waiting for their output. Past the
   * budget the oldest pending call is forgotten first, as
   * `maxTrackedToolCalls` does by count, so its end event still emits a tool
   * use but without the forgotten details; a single call larger than the
   * budget is not kept at all. `getPendingStats()` counts the evictions.
   * Default: unlimited.
   */
  maxPendingBytes?: number;
  /**
   * Metadata-only scan: tool-call inputs are emitted as `{}` plus the
   * `_sidekick*` raw-name keys, tool results carry empty content (their
   * `is_error` and `duration` are kept), reasoning is emitted with empty
   * thinking text, and pending calls buffer no command or arguments. Tool
   * names, ids, timestamps, models, usage, rate limits, and message text are
   * unchanged. For cheap passes over large rollouts; default false.
   */
  metadataOnly?: boolean;
  /**
   * Emit the multi-agent lifecycle as `system` events with `origin: { kind:
   * 'subagent-activity' }` (read them with `subagentActivityFromEvent()`):
   * `SubAgentActivity` items (`started`, `completed`, `interacted`,
   * `interrupted`) and each `FINAL_ANSWER` agent message. Transcripts,
   * context attribution, and the aggregator's message counts skip them.
   * Default false: those records produce no events.
   */
  includeSubagentActivity?: boolean;
  /**
   * Emit each turn's boundaries as `system` events with `subtype`
   * `task_started`, `task_complete`, or `turn_aborted` and `origin: { kind:
   * 'turn-lifecycle' }` (read them with `turnLifecycleFromEvent()`). Without
   * them a Codex turn never visibly ends; `classifyTurnState()` and the
   * session activity detector use them. Transcripts, context attribution,
   * and the aggregator's counts skip them. Default false: those records
   * produce no events (plan-mode tool uses aside).
   */
  includeTurnLifecycle?: boolean;
  /**
   * How much of the rollout's `session_meta` the parser keeps, in memory and
   * in `exportResumeState()`. `'full'` (default) keeps the payload as
   * written; `'identity'` keeps only the fields that identify the session
   * and its lineage (ids, cwd, source, git, versions, agent fields, history
   * markers) and drops its instructions and tool lists, which can run to
   * tens of KB per session. The `session_meta` event itself is unchanged.
   */
  sessionMeta?: 'full' | 'identity';
}

/** Codex turn events (and their v2 aliases) by the lifecycle kind they report. */
const TURN_LIFECYCLE_KINDS: Readonly<Record<string, TurnLifecycleKind>> = {
  task_started: 'task_started',
  turn_started: 'task_started',
  task_complete: 'task_complete',
  turn_complete: 'task_complete',
  turn_aborted: 'turn_aborted',
};

/** The `session_meta` fields kept with `sessionMeta: 'identity'`. */
const SESSION_META_IDENTITY_FIELDS = [
  'id',
  'session_id',
  'timestamp',
  'cwd',
  'originator',
  'model_provider',
  'cli_version',
  'source',
  'git',
  'forked_from_id',
  'parent_thread_id',
  'thread_source',
  'agent_nickname',
  'agent_path',
  'agent_role',
  'subagent_history_start_ordinal',
  'history_base',
  'history_mode',
  'multi_agent_version',
] as const;

/**
 * The identity fields of a `session_meta` payload (see the parser's
 * `sessionMeta: 'identity'` option).
 *
 * @internal
 */
export function sessionMetaIdentity(meta: CodexSessionMeta): CodexSessionMeta {
  const kept: Record<string, unknown> = {};
  for (const field of SESSION_META_IDENTITY_FIELDS) {
    const value = (meta as unknown as Record<string, unknown>)[field];
    if (value !== undefined) kept[field] = value;
  }
  return kept as unknown as CodexSessionMeta;
}

/** Pending tool-call state counters from {@link CodexRolloutParser.getPendingStats}. */
export interface CodexPendingStats {
  /** Tool calls waiting for their end or output event. */
  pendingCalls: number;
  /** Approximate bytes they hold; `null` unless `maxPendingBytes` is set. */
  pendingBytes: number | null;
  /** Pending calls forgotten because a table exceeded `maxTrackedToolCalls`. */
  evictedByCount: number;
  /** Pending calls forgotten because `maxPendingBytes` was exceeded. */
  evictedByBytes: number;
  /**
   * Call ids held across every correlation table: emitted tool uses,
   * multi-agent calls, and pending calls. Each table stops at
   * `maxTrackedToolCalls`. Always set by `getPendingStats()` since 0.31.
   */
  trackedCallIds?: number;
  /**
   * Approximate bytes of the stored `session_meta` (JSON length); 0 before one.
   * Always set by `getPendingStats()` since 0.31.
   */
  sessionMetaBytes?: number;
}

/**
 * JSON-serializable continuation state of a {@link CodexRolloutParser}, from
 * `exportResumeState()`, for `importResumeState()` in a parser that resumes
 * at the same rollout position (for example from a persisted session
 * snapshot). Every table lists its entries oldest first.
 */
export interface CodexRolloutResumeState {
  version: 1;
  sessionMeta: CodexSessionMeta | null;
  /** Model from the latest `turn_context`, attributed to later events. */
  currentModel: string | null;
  /** Cumulative total of the previous token_count event, to skip its duplicates. */
  prevTotalUsage: CodexTokenUsage | null;
  lastTokenUsage: CodexTokenUsage | null;
  modelContextWindow: number | null;
  lastRateLimits: CodexRateLimits | null;
  hasAggregateRateLimits: boolean;
  inPlanMode: boolean;
  /** Call ids whose tool use was already emitted, so their end event does not emit another. */
  emittedToolUseIds: string[];
  /** `apply_patch` calls awaiting output: call id and its per-file tool-use ids. */
  patchExpandedToolUseIds: Array<[string, string[]]>;
  /** `exec_command_begin` events awaiting their end. */
  pendingExecCommands: PendingExecCommand[];
  /** `mcp_tool_call_begin` events awaiting their end. */
  pendingMcpToolCalls: PendingMcpToolCall[];
  /**
   * Multi-agent tool calls by call id with their raw tool names, so a later
   * `SubAgentActivity` record names its tool. Optional: absent in states
   * from earlier versions (and when `includeSubagentActivity` is off).
   */
  collaborationCalls?: Array<[string, string]>;
  /**
   * Forked subagent rollouts: the ordinal below which records are the
   * embedded parent history (see `getInheritedHistoryEnd()`). Optional:
   * absent (nothing skipped) in states from earlier versions.
   */
  inheritedHistoryEnd?: number | null;
  /**
   * The rollout's inherited-history boundary (see
   * `getInheritedHistoryBoundary()`), once its `session_meta` was parsed.
   * Optional: states from earlier versions derive it from
   * `inheritedHistoryEnd` and `sessionMeta`.
   */
  inheritedHistory?: CodexInheritedHistoryBoundary;
}

/** Entries per table {@link CodexRolloutParser.exportResumeState} keeps by default. */
const DEFAULT_RESUME_STATE_LIMIT = 256;

/** Raw names of Codex's multi-agent tools (namespace `collaboration`). */
const COLLABORATION_TOOL_NAMES: ReadonlySet<string> = new Set([
  'spawn_agent',
  'followup_task',
  'send_message',
  'interrupt_agent',
  'wait_agent',
  'list_agents',
]);

const SUBAGENT_ACTIVITY_KINDS: ReadonlySet<string> = new Set([
  'started',
  'completed',
  'interacted',
  'interrupted',
]);

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * The boundary of a resume state from before `inheritedHistory` was saved:
 * proven when it recorded where the inherited history ends, else derived
 * from its session metadata (pending until the next record).
 */
function legacyBoundary(
  meta: CodexSessionMeta | null,
  inheritedEnd: number | null | undefined,
): CodexInheritedHistoryBoundary | null {
  if (!meta) return null;
  const derived = codexInheritedHistoryBoundary([{ type: 'session_meta', payload: meta }], {
    complete: false,
  });
  if (typeof inheritedEnd !== 'number') return derived;
  const proven: CodexInheritedHistoryBoundary = {
    ...derived,
    status: 'proven',
    proof: 'embedded-ancestor-meta',
    ownFromOrdinal: inheritedEnd,
    embeddedMetaOrdinal: 1,
  };
  delete proven.reason;
  return proven;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** A valid `CodexTokenUsage` (copied), `null` for `null`, or `undefined` when invalid. Internal. */
export function codexTokenUsageFrom(value: unknown): CodexTokenUsage | null | undefined {
  if (value === null) return null;
  if (!isPlainObject(value)) return undefined;
  if (!isTokenCount(value.input_tokens) || !isTokenCount(value.output_tokens)) return undefined;
  const usage: CodexTokenUsage = {
    input_tokens: value.input_tokens,
    output_tokens: value.output_tokens,
  };
  for (const field of [
    'cached_input_tokens',
    'cache_write_input_tokens',
    'reasoning_output_tokens',
    'total_tokens',
  ] as const) {
    const count = value[field];
    if (count === undefined) continue;
    if (!isTokenCount(count)) return undefined;
    usage[field] = count;
  }
  return usage;
}

/** Last `limit` items of an insertion-ordered collection, oldest first. */
function newest<T>(items: Iterable<T>, size: number, limit: number): T[] {
  const count = limit >= 0 ? Math.min(size, Math.floor(limit)) : 0;
  const kept: T[] = [];
  let skip = size - count;
  for (const item of items) {
    if (kept.length >= count) break;
    if (skip > 0) {
      skip -= 1;
      continue;
    }
    kept.push(item);
  }
  return kept;
}

/** Fixed per-entry cost added to each pending call's byte estimate. */
const PENDING_ENTRY_OVERHEAD_BYTES = 64;

/** Prefix of the bookkeeping keys the parser stashes inside tool inputs. */
const SIDEKICK_INPUT_KEY_PREFIX = '_sidekick';

/** Adds `key`, refreshing its position, and evicts the oldest past `max`. */
function rememberBounded<K>(set: Set<K>, key: K, max: number): void {
  set.delete(key);
  set.add(key);
  while (set.size > max) set.delete(set.values().next().value as K);
}

/** A pending call's place in the oldest-first byte budget. */
interface PendingLedgerEntry {
  table: Map<string, unknown>;
  callId: string;
  bytes: number;
}

function stringBytes(...values: Array<string | undefined>): number {
  let total = 0;
  for (const value of values) if (typeof value === 'string') total += value.length;
  return total;
}

function approxJsonBytes(value: unknown): number {
  if (value === undefined) return 0;
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return 0;
  }
}

/** Only the `_sidekick*` bookkeeping keys of a tool input. */
function sidekickKeysOnly(input: Record<string, unknown>): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (key.startsWith(SIDEKICK_INPUT_KEY_PREFIX)) kept[key] = input[key];
  }
  return kept;
}

/**
 * Stateful parser for Codex JSONL rollout lines.
 *
 * Maintains internal state for:
 * - Session metadata (from session_meta)
 * - Current model (from turn_context)
 * - Pending exec commands and MCP tool calls (begin/end pairing)
 * - Previous cumulative token total (to skip duplicate token_count events)
 */
export class CodexRolloutParser {
  private sessionMeta: CodexSessionMeta | null = null;
  private currentModel: string | null = null;
  private pendingExecCommands = new Map<string, PendingExecCommand>();
  private pendingMcpToolCalls = new Map<string, PendingMcpToolCall>();
  private lastTokenUsage: CodexTokenUsage | null = null;
  /** Cumulative `total_token_usage` from the previous token_count event. */
  private prevTotalUsage: CodexTokenUsage | null = null;
  private modelContextWindow: number | null = null;
  private lastRateLimits: CodexRateLimits | null = null;
  private hasAggregateRateLimits = false;
  private inPlanMode = false;
  private emittedToolUseIds = new Set<string>();
  private patchExpandedToolUseIds = new Map<string, string[]>();
  /** `apply_patch` calls the person declined or that failed, until their output arrives. */
  private patchOutcomes = new Map<string, 'declined' | 'failed'>();
  private readonly maxTrackedToolCalls: number;
  /** Byte budget for pending calls; `null` = unlimited (no accounting). */
  private readonly maxPendingBytes: number | null;
  private readonly metadataOnly: boolean;
  private readonly includeSubagentActivity: boolean;
  private readonly identityMetaOnly: boolean;
  private readonly includeTurnLifecycle: boolean;
  /** JSON length of `sessionMeta`, computed when first asked for. */
  private sessionMetaBytes: number | null = null;
  /**
   * Where the rollout's own records start (see `codexInheritedHistory`);
   * `null` until its own session_meta was parsed. Records it marks as
   * inherited (a proven fork's embedded parent history) are skipped.
   */
  private inheritedBoundary: CodexInheritedHistoryBoundary | null = null;
  /** Multi-agent tool calls (call id → raw name), only with `includeSubagentActivity`. */
  private collaborationCalls = new Map<string, string>();
  /** Pending calls in insertion order, for the byte budget. */
  private pendingLedger = new Map<string, PendingLedgerEntry>();
  private pendingBytes = 0;
  private evictedByCount = 0;
  private evictedByBytes = 0;

  constructor(options: CodexRolloutParserOptions = {}) {
    const max = options.maxTrackedToolCalls;
    this.maxTrackedToolCalls =
      typeof max === 'number' && max >= 1 ? Math.floor(max) : DEFAULT_MAX_TRACKED_TOOL_CALLS;
    const maxBytes = options.maxPendingBytes;
    this.maxPendingBytes =
      typeof maxBytes === 'number' && Number.isFinite(maxBytes) && maxBytes >= 1
        ? Math.floor(maxBytes)
        : null;
    this.metadataOnly = options.metadataOnly === true;
    this.includeSubagentActivity = options.includeSubagentActivity === true;
    this.identityMetaOnly = options.sessionMeta === 'identity';
    this.includeTurnLifecycle = options.includeTurnLifecycle === true;
  }

  /** Stores the rollout's own session metadata as the `sessionMeta` option asks. */
  private storeSessionMeta(meta: CodexSessionMeta | null): void {
    this.sessionMeta = meta && this.identityMetaOnly ? sessionMetaIdentity(meta) : meta;
    this.sessionMetaBytes = null;
  }

  /** Counters for the pending tool-call state and what the caps evicted. */
  getPendingStats(): CodexPendingStats {
    return {
      pendingCalls:
        this.pendingExecCommands.size +
        this.pendingMcpToolCalls.size +
        this.patchExpandedToolUseIds.size,
      pendingBytes: this.maxPendingBytes === null ? null : this.pendingBytes,
      evictedByCount: this.evictedByCount,
      evictedByBytes: this.evictedByBytes,
      trackedCallIds:
        this.emittedToolUseIds.size +
        this.collaborationCalls.size +
        this.pendingExecCommands.size +
        this.pendingMcpToolCalls.size +
        this.patchExpandedToolUseIds.size,
      sessionMetaBytes: (this.sessionMetaBytes ??= approxJsonBytes(this.sessionMeta ?? undefined)),
    };
  }

  /** Get stored session metadata. */
  getSessionMeta(): CodexSessionMeta | null {
    return this.sessionMeta;
  }

  /** Get current model from turn_context. */
  getCurrentModel(): string | null {
    return this.currentModel;
  }

  /** Get the last observed token usage snapshot. */
  getLastTokenUsage(): CodexTokenUsage | null {
    return this.lastTokenUsage;
  }

  /** Get the model context window size from token_count events. */
  getModelContextWindow(): number | null {
    return this.modelContextWindow;
  }

  /** Get the last observed rate limits from token_count events. */
  getLastRateLimits(): CodexRateLimits | null {
    return this.lastRateLimits;
  }

  /**
   * In a forked subagent's rollout, the ordinal of its first own record:
   * records with a lower `ordinal` (above the rollout's own `session_meta`)
   * are the parent history the fork embeds and produce no events. Set only
   * for a proven boundary — once the record at ordinal 1 turned out to be an
   * ancestor's `session_meta` — so `null` while that is pending and for
   * every rollout that is not such a fork. See
   * {@link getInheritedHistoryBoundary} for the full answer.
   */
  getInheritedHistoryEnd(): number | null {
    const boundary = this.inheritedBoundary;
    return boundary?.status === 'proven' ? (boundary.ownFromOrdinal ?? null) : null;
  }

  /**
   * Where the rollout's own records start and whether that is proven (see
   * `codexInheritedHistoryBoundary()`): `pending` until the rollout's own
   * `session_meta` and the record after it were parsed. A copy.
   */
  getInheritedHistoryBoundary(): CodexInheritedHistoryBoundary {
    return this.inheritedBoundary
      ? cloneJson(this.inheritedBoundary)
      : { status: 'pending', reason: 'awaiting-records', isSubagent: false };
  }

  /**
   * The state later lines depend on — session metadata, current model,
   * previous cumulative token total, context window, rate limits, plan mode,
   * and the tool-call correlation tables (newest `limit` entries each) — as
   * JSON-serializable data. Eviction counters are not included.
   */
  exportResumeState(limit = DEFAULT_RESUME_STATE_LIMIT): CodexRolloutResumeState {
    return cloneJson({
      version: 1,
      sessionMeta: this.sessionMeta,
      currentModel: this.currentModel,
      prevTotalUsage: this.prevTotalUsage,
      lastTokenUsage: this.lastTokenUsage,
      modelContextWindow: this.modelContextWindow,
      lastRateLimits: this.lastRateLimits,
      hasAggregateRateLimits: this.hasAggregateRateLimits,
      inPlanMode: this.inPlanMode,
      emittedToolUseIds: newest(this.emittedToolUseIds, this.emittedToolUseIds.size, limit),
      patchExpandedToolUseIds: newest(
        this.patchExpandedToolUseIds,
        this.patchExpandedToolUseIds.size,
        limit,
      ),
      pendingExecCommands: newest(
        this.pendingExecCommands.values(),
        this.pendingExecCommands.size,
        limit,
      ),
      pendingMcpToolCalls: newest(
        this.pendingMcpToolCalls.values(),
        this.pendingMcpToolCalls.size,
        limit,
      ),
      ...(this.getInheritedHistoryEnd() !== null
        ? { inheritedHistoryEnd: this.getInheritedHistoryEnd() }
        : {}),
      ...(this.inheritedBoundary ? { inheritedHistory: this.inheritedBoundary } : {}),
      ...(this.collaborationCalls.size > 0
        ? {
            collaborationCalls: newest(
              this.collaborationCalls,
              this.collaborationCalls.size,
              limit,
            ),
          }
        : {}),
    } satisfies CodexRolloutResumeState);
  }

  /**
   * Replaces this parser's state with one from {@link exportResumeState}, as
   * if it had parsed the rollout up to where that state was taken. Returns
   * false, changing nothing, when `state` is not a valid version-1 state.
   * This parser's own `maxTrackedToolCalls`, `maxPendingBytes`, and
   * `metadataOnly` options apply to the imported tables.
   */
  importResumeState(state: unknown): boolean {
    if (!isPlainObject(state) || state.version !== 1) return false;
    const s = state;
    const prevTotalUsage = codexTokenUsageFrom(s.prevTotalUsage);
    const lastTokenUsage = codexTokenUsageFrom(s.lastTokenUsage);
    if (prevTotalUsage === undefined || lastTokenUsage === undefined) return false;
    if (s.sessionMeta !== null && !isPlainObject(s.sessionMeta)) return false;
    if (s.lastRateLimits !== null && !isPlainObject(s.lastRateLimits)) return false;
    if (s.currentModel !== null && typeof s.currentModel !== 'string') return false;
    const contextWindow = s.modelContextWindow;
    if (
      contextWindow !== null &&
      !(typeof contextWindow === 'number' && Number.isFinite(contextWindow) && contextWindow > 0)
    ) {
      return false;
    }
    if (typeof s.hasAggregateRateLimits !== 'boolean' || typeof s.inPlanMode !== 'boolean') {
      return false;
    }
    if (!isStringArray(s.emittedToolUseIds)) return false;
    const patches = s.patchExpandedToolUseIds;
    if (
      !Array.isArray(patches) ||
      !patches.every(
        (entry) =>
          Array.isArray(entry) &&
          entry.length === 2 &&
          typeof entry[0] === 'string' &&
          isStringArray(entry[1]),
      )
    ) {
      return false;
    }
    const execs = s.pendingExecCommands;
    if (
      !Array.isArray(execs) ||
      !execs.every(
        (entry) =>
          isPlainObject(entry) &&
          typeof entry.call_id === 'string' &&
          isStringArray(entry.command) &&
          isOptionalString(entry.workdir) &&
          typeof entry.timestamp === 'string',
      )
    ) {
      return false;
    }
    const mcps = s.pendingMcpToolCalls;
    if (
      !Array.isArray(mcps) ||
      !mcps.every(
        (entry) =>
          isPlainObject(entry) &&
          typeof entry.call_id === 'string' &&
          typeof entry.tool_name === 'string' &&
          isOptionalString(entry.server_name) &&
          (entry.arguments === undefined || isPlainObject(entry.arguments)) &&
          typeof entry.timestamp === 'string',
      )
    ) {
      return false;
    }
    const inheritedEnd = s.inheritedHistoryEnd;
    if (
      inheritedEnd !== undefined &&
      inheritedEnd !== null &&
      !(typeof inheritedEnd === 'number' && Number.isInteger(inheritedEnd) && inheritedEnd > 0)
    ) {
      return false;
    }
    const inheritedHistory =
      s.inheritedHistory === undefined
        ? undefined
        : parseCodexInheritedHistoryBoundary(s.inheritedHistory);
    if (s.inheritedHistory !== undefined && inheritedHistory === undefined) return false;
    const collaborationCalls = s.collaborationCalls;
    if (
      collaborationCalls !== undefined &&
      !(
        Array.isArray(collaborationCalls) &&
        collaborationCalls.every(
          (entry) =>
            Array.isArray(entry) &&
            entry.length === 2 &&
            typeof entry[0] === 'string' &&
            typeof entry[1] === 'string',
        )
      )
    ) {
      return false;
    }

    const copy = cloneJson({
      sessionMeta: s.sessionMeta as CodexSessionMeta | null,
      lastRateLimits: s.lastRateLimits as CodexRateLimits | null,
      patches: patches as Array<[string, string[]]>,
      execs: execs as unknown as PendingExecCommand[],
      mcps: mcps as unknown as PendingMcpToolCall[],
    });
    this.reset();
    this.storeSessionMeta(copy.sessionMeta);
    this.inheritedBoundary =
      inheritedHistory ??
      legacyBoundary(copy.sessionMeta, inheritedEnd as number | null | undefined);
    this.currentModel = s.currentModel as string | null;
    this.prevTotalUsage = prevTotalUsage;
    this.lastTokenUsage = lastTokenUsage;
    this.modelContextWindow = contextWindow as number | null;
    this.lastRateLimits = copy.lastRateLimits;
    this.hasAggregateRateLimits = s.hasAggregateRateLimits;
    this.inPlanMode = s.inPlanMode;
    for (const id of s.emittedToolUseIds) {
      rememberBounded(this.emittedToolUseIds, id, this.maxTrackedToolCalls);
    }
    for (const [callId, toolUseIds] of copy.patches) this.putPendingPatch(callId, toolUseIds);
    for (const pending of copy.execs) {
      this.putPendingExec(
        this.metadataOnly
          ? { call_id: pending.call_id, command: [], timestamp: pending.timestamp }
          : pending,
      );
    }
    for (const pending of copy.mcps) {
      this.putPendingMcp(this.metadataOnly ? { ...pending, arguments: undefined } : pending);
    }
    if (this.includeSubagentActivity && Array.isArray(collaborationCalls)) {
      for (const [callId, name] of collaborationCalls as Array<[string, string]>) {
        this.rememberCollaborationCall(callId, name);
      }
    }
    return true;
  }

  /**
   * Converts a single rollout line to zero or more session events.
   */
  convertLine(line: CodexRolloutLine): SessionEvent[] {
    if (line.type === 'session_meta' && !this.sessionMeta) {
      return this.handleSessionMeta(line.timestamp, line.payload as CodexSessionMeta);
    }
    this.observeBoundary(line);
    // A forked subagent rollout embeds the parent's history (and session_meta)
    // before its own records; that history is the parent's, not the child's.
    // Only the rollout's own (first) session_meta counts.
    const boundary = this.inheritedBoundary;
    if (line.type === 'session_meta' || (boundary && isCodexInheritedRecord(boundary, line))) {
      return [];
    }
    switch (line.type) {
      case 'response_item':
        return this.handleResponseItem(line.timestamp, line.payload as CodexResponseItem);
      case 'compacted':
        return this.handleCompacted(line.timestamp, line.payload as CodexCompacted);
      case 'turn_context':
        return this.handleTurnContext(line.payload as CodexTurnContext);
      case 'event_msg':
        return this.handleEventMsg(line.timestamp, line.payload as CodexEventMsg);
      default:
        return [];
    }
  }

  /**
   * Reset all parser state. A parser reset in the middle of a rollout (for
   * example to bound memory) forgets what later lines depend on: the
   * previous cumulative token total, so the next `token_count` that resends
   * it is counted again; the session metadata and inherited-history
   * boundary, so a fork's embedded parent history is no longer recognized;
   * the current model; and pending tool calls, whose end events then emit
   * tool uses without their details. Persist and restore
   * `exportResumeState()` instead when continuing a rollout.
   */
  reset(): void {
    this.storeSessionMeta(null);
    this.inheritedBoundary = null;
    this.collaborationCalls.clear();
    this.currentModel = null;
    this.pendingExecCommands.clear();
    this.pendingMcpToolCalls.clear();
    this.lastTokenUsage = null;
    this.prevTotalUsage = null;
    this.modelContextWindow = null;
    this.lastRateLimits = null;
    this.hasAggregateRateLimits = false;
    this.inPlanMode = false;
    this.emittedToolUseIds.clear();
    this.patchExpandedToolUseIds.clear();
    this.patchOutcomes.clear();
    this.pendingLedger.clear();
    this.pendingBytes = 0;
    this.evictedByCount = 0;
    this.evictedByBytes = 0;
  }

  // --- Pending call state ---

  /**
   * Stores a pending call, refreshing its position, then enforces the count
   * cap on its table and the byte budget across all pending tables, oldest
   * first.
   */
  private putPending<V>(
    table: Map<string, V>,
    callId: string,
    value: V,
    estimateBytes: () => number,
  ): void {
    this.forgetPendingBytes(table, callId);
    table.delete(callId);
    table.set(callId, value);
    while (table.size > this.maxTrackedToolCalls) {
      const oldest = table.keys().next().value as string;
      table.delete(oldest);
      this.forgetPendingBytes(table, oldest);
      this.evictedByCount += 1;
    }
    if (this.maxPendingBytes === null) return;
    const bytes = PENDING_ENTRY_OVERHEAD_BYTES + estimateBytes();
    this.pendingLedger.set(this.ledgerKey(table, callId), {
      table: table as Map<string, unknown>,
      callId,
      bytes,
    });
    this.pendingBytes += bytes;
    while (this.pendingBytes > this.maxPendingBytes && this.pendingLedger.size > 0) {
      const [key, oldest] = this.pendingLedger.entries().next().value as [
        string,
        PendingLedgerEntry,
      ];
      this.pendingLedger.delete(key);
      this.pendingBytes -= oldest.bytes;
      oldest.table.delete(oldest.callId);
      this.evictedByBytes += 1;
    }
  }

  private putPendingExec(pending: PendingExecCommand): void {
    this.putPending(this.pendingExecCommands, pending.call_id, pending, () =>
      stringBytes(
        pending.call_id,
        pending.workdir,
        pending.timestamp,
        ...(Array.isArray(pending.command) ? pending.command : []),
      ),
    );
  }

  private putPendingMcp(pending: PendingMcpToolCall): void {
    this.putPending(
      this.pendingMcpToolCalls,
      pending.call_id,
      pending,
      () =>
        stringBytes(pending.call_id, pending.server_name, pending.tool_name, pending.timestamp) +
        approxJsonBytes(pending.arguments),
    );
  }

  private putPendingPatch(callId: string, toolUseIds: string[]): void {
    this.putPending(this.patchExpandedToolUseIds, callId, toolUseIds, () =>
      stringBytes(callId, ...toolUseIds),
    );
  }

  /** Removes and returns a pending call. */
  private takePending<V>(table: Map<string, V>, callId: string): V | undefined {
    const value = table.get(callId);
    table.delete(callId);
    this.forgetPendingBytes(table, callId);
    return value;
  }

  private forgetPendingBytes(table: Map<string, unknown>, callId: string): void {
    if (this.maxPendingBytes === null) return;
    const key = this.ledgerKey(table, callId);
    const entry = this.pendingLedger.get(key);
    if (!entry) return;
    this.pendingLedger.delete(key);
    this.pendingBytes -= entry.bytes;
  }

  private ledgerKey(table: Map<string, unknown>, callId: string): string {
    const kind =
      table === this.pendingExecCommands ? 'e' : table === this.pendingMcpToolCalls ? 'm' : 'p';
    return `${kind}\u0000${callId}`;
  }

  /** The emitted tool input: unchanged, or only its `_sidekick*` keys in metadata-only mode. */
  private toolInput(input: Record<string, unknown>): Record<string, unknown> {
    return this.metadataOnly ? sidekickKeysOnly(input) : input;
  }

  /** The emitted tool-result content: unchanged, or empty in metadata-only mode. */
  private toolOutput<V>(content: V): V | string {
    return this.metadataOnly ? '' : content;
  }

  // --- Handlers ---

  /**
   * Updates the inherited-history boundary with a record that follows the
   * rollout's own session_meta: the first such record decides a pending
   * boundary, and a proven one picks up its start marker.
   */
  private observeBoundary(line: CodexRolloutLine): void {
    const boundary = this.inheritedBoundary;
    if (!boundary || !this.sessionMeta) return;
    if (boundary.status === 'pending') {
      this.inheritedBoundary = codexInheritedHistoryBoundary(
        [{ type: 'session_meta', payload: this.sessionMeta }, line],
        { complete: false },
      );
    } else if (boundary.status === 'proven' && boundary.startMarker === undefined) {
      this.inheritedBoundary = withCodexStartMarker(boundary, line);
    }
  }

  private handleSessionMeta(timestamp: string, payload: CodexSessionMeta): SessionEvent[] {
    if (!payload || typeof payload !== 'object') return [];
    this.storeSessionMeta(payload);
    this.inheritedBoundary = codexInheritedHistoryBoundary([{ type: 'session_meta', payload }], {
      complete: false,
    });
    const text = payload.base_instructions?.text?.trim();
    return [
      {
        type: 'system',
        ...(text
          ? {
              message: {
                role: 'system',
                id: `${payload.id}:base-instructions`,
                sourceLabel: 'base instructions',
                content: [{ type: 'text', text }],
              },
            }
          : {}),
        timestamp,
        cwd: payload.cwd || undefined,
      },
    ];
  }

  private handleResponseItem(timestamp: string, payload: CodexResponseItem): SessionEvent[] {
    // payload IS the item directly (no .item wrapper)
    if (!payload || !payload.type) return [];

    switch (payload.type) {
      case 'message':
        return this.handleMessage(timestamp, payload as CodexMessageItem);
      case 'reasoning':
        return this.handleReasoning(timestamp, payload as CodexReasoningItem);
      case 'function_call':
        return this.handleFunctionCall(timestamp, payload as CodexFunctionCallItem);
      case 'function_call_output':
        return this.handleFunctionCallOutput(timestamp, payload as CodexFunctionCallOutputItem);
      case 'local_shell_call':
        return this.handleLocalShellCall(timestamp, payload as CodexLocalShellCallItem);
      case 'custom_tool_call':
        return this.handleCustomToolCall(timestamp, payload as CodexCustomToolCallItem);
      case 'custom_tool_call_output':
        return this.handleCustomToolCallOutput(timestamp, payload as CodexCustomToolCallOutputItem);
      case 'agent_message':
        return this.handleAgentMessage(timestamp, payload as CodexAgentMessageItem);
      default:
        return [];
    }
  }

  // --- Subagent activity ---

  private rememberCollaborationCall(callId: string, name: string): void {
    this.collaborationCalls.delete(callId);
    this.collaborationCalls.set(callId, name);
    while (this.collaborationCalls.size > this.maxTrackedToolCalls) {
      this.collaborationCalls.delete(this.collaborationCalls.keys().next().value as string);
    }
  }

  private subagentActivityEvent(
    timestamp: string,
    id: string,
    activity: SubagentActivity,
  ): SessionEvent {
    return {
      type: 'system',
      timestamp,
      origin: { kind: SUBAGENT_ACTIVITY_ORIGIN_KIND },
      message: {
        role: 'system',
        id: `subagent-activity:${id}`,
        sourceLabel: 'subagent activity',
        content: [{ type: SUBAGENT_ACTIVITY_BLOCK_TYPE, ...activity }],
      },
      providerMetadata: { providerId: 'codex', source: 'codex-rollout' },
    };
  }

  /** A child's `FINAL_ANSWER` message to its parent (opt-in). */
  private handleAgentMessage(timestamp: string, item: CodexAgentMessageItem): SessionEvent[] {
    if (!this.includeSubagentActivity || !Array.isArray(item.content)) return [];
    const first = item.content.find(
      (part): part is CodexContentPart =>
        !!part && typeof part === 'object' && typeof (part as CodexContentPart).text === 'string',
    );
    const parsed = parseCodexAgentMessageText(first?.text);
    if (!parsed || parsed.messageType !== 'FINAL_ANSWER') return [];
    const agentPath = nonEmptyString(item.author) ?? parsed.sender;
    const recipient = nonEmptyString(item.recipient) ?? parsed.taskName;
    const text = this.metadataOnly ? undefined : nonEmptyString(parsed.payload.trim());
    const activity: SubagentActivity = {
      kind: 'final-answer',
      ...(agentPath ? { agentPath } : {}),
      ...(recipient ? { recipient } : {}),
      ...(text ? { text } : {}),
    };
    return [
      this.subagentActivityEvent(
        timestamp,
        nonEmptyString(item.id) ?? `final-answer-${timestamp}-${agentPath ?? ''}`,
        activity,
      ),
    ];
  }

  /** A `SubAgentActivity` turn item (opt-in). */
  private handleItemCompleted(timestamp: string, event: CodexItemCompletedEvent): SessionEvent[] {
    if (!this.includeSubagentActivity) return [];
    const item = event.item;
    if (!item || item.type !== 'SubAgentActivity') return [];
    const kind = typeof item.kind === 'string' ? item.kind : '';
    if (!SUBAGENT_ACTIVITY_KINDS.has(kind)) return [];
    const itemId = nonEmptyString(item.id);
    const completedTurn =
      kind === 'completed' && itemId?.startsWith('subagent-completed-')
        ? nonEmptyString(itemId.slice('subagent-completed-'.length))
        : undefined;
    const callId = kind === 'completed' ? undefined : itemId;
    const tool = callId ? this.collaborationCalls.get(callId) : undefined;
    const fields: Omit<SubagentActivity, 'kind'> = {
      callId,
      tool,
      turnId: completedTurn,
      agentThreadId: nonEmptyString(item.agent_thread_id),
      agentPath: nonEmptyString(item.agent_path),
      model: nonEmptyString(item.model),
      reasoningEffort: nonEmptyString(item.reasoning_effort),
      parentThreadId: nonEmptyString(event.thread_id),
      parentTurnId: nonEmptyString(event.turn_id),
    };
    const activity: SubagentActivity = { kind: kind as SubagentActivityKind };
    for (const [key, value] of Object.entries(fields) as Array<
      [keyof typeof fields, string | undefined]
    >) {
      if (value !== undefined) activity[key] = value;
    }
    return [
      this.subagentActivityEvent(
        timestamp,
        itemId ?? `${kind}-${timestamp}-${activity.agentThreadId ?? ''}`,
        activity,
      ),
    ];
  }

  private handleMessage(timestamp: string, item: CodexMessageItem): SessionEvent[] {
    const text = extractTextFromContent(item.content);
    if (!text) return [];

    if (item.role === 'user') {
      return [
        {
          type: 'user',
          message: {
            role: 'user',
            id: item.id,
            content: [{ type: 'text', text }],
          },
          timestamp,
        },
      ];
    }

    if (item.role === 'assistant') {
      return [
        {
          type: 'assistant',
          message: {
            role: 'assistant',
            id: item.id,
            model: this.currentModel || undefined,
            content: [{ type: 'text', text }],
          },
          timestamp,
        },
      ];
    }

    if (item.role === 'developer' || item.role === 'system') {
      return [
        {
          type: 'system',
          message: {
            role: item.role,
            id: item.id,
            sourceLabel: item.role,
            content: [{ type: 'text', text }],
          },
          timestamp,
        },
      ];
    }

    return [];
  }

  private handleReasoning(timestamp: string, item: CodexReasoningItem): SessionEvent[] {
    const summaryTexts = (item.summary || [])
      .filter((s) => s.type === 'summary_text' && s.text)
      .map((s) => s.text);

    if (summaryTexts.length === 0) return [];

    return [
      {
        type: 'assistant',
        message: {
          role: 'assistant',
          id: item.id,
          model: this.currentModel || undefined,
          content: [
            { type: 'thinking', thinking: this.metadataOnly ? '' : summaryTexts.join('\n') },
          ],
        },
        timestamp,
      },
    ];
  }

  private handleFunctionCall(timestamp: string, item: CodexFunctionCallItem): SessionEvent[] {
    let parsedArgs: Record<string, unknown> = {};
    if (!this.metadataOnly) {
      try {
        parsedArgs = JSON.parse(item.arguments);
      } catch {
        parsedArgs = { raw: item.arguments };
      }
    }

    const canonicalName = normalizeCodexToolName(item.name);
    const normalizedInput = normalizeCodexToolInput(canonicalName, item.name, parsedArgs);
    if (typeof item.namespace === 'string' && item.namespace) {
      normalizedInput._sidekickNamespace = item.namespace;
      const server = /^mcp__(.+)$/.exec(item.namespace)?.[1];
      if (server && normalizedInput._sidekickMcpServerName === undefined) {
        normalizedInput._sidekickMcpServerName = server;
      }
    }
    rememberBounded(this.emittedToolUseIds, item.call_id, this.maxTrackedToolCalls);
    if (
      this.includeSubagentActivity &&
      typeof item.call_id === 'string' &&
      (item.namespace === 'collaboration' || COLLABORATION_TOOL_NAMES.has(item.name))
    ) {
      this.rememberCollaborationCall(item.call_id, item.name);
    }

    return [
      {
        type: 'assistant',
        message: {
          role: 'assistant',
          id: item.id,
          model: this.currentModel || undefined,
          content: [
            {
              type: 'tool_use',
              id: item.call_id,
              name: canonicalName,
              input: this.toolInput(normalizedInput),
            },
          ],
        },
        timestamp,
      },
    ];
  }

  private handleFunctionCallOutput(
    timestamp: string,
    item: CodexFunctionCallOutputItem,
  ): SessionEvent[] {
    const isError = parsePlainTextFailure(item.output);
    return [
      {
        type: 'user',
        message: {
          role: 'user',
          id: `${item.call_id}:result`,
          content: [
            {
              type: 'tool_result',
              tool_use_id: item.call_id,
              content: this.toolOutput(item.output),
              is_error: isError,
            },
          ],
        },
        timestamp,
      },
    ];
  }

  private handleLocalShellCall(timestamp: string, item: CodexLocalShellCallItem): SessionEvent[] {
    const command = item.action?.command?.join(' ') || '';
    rememberBounded(this.emittedToolUseIds, item.call_id, this.maxTrackedToolCalls);
    return [
      {
        type: 'assistant',
        message: {
          role: 'assistant',
          id: item.id,
          model: this.currentModel || undefined,
          content: [
            {
              type: 'tool_use',
              id: item.call_id,
              name: 'Bash',
              input: this.toolInput({
                command,
                workdir: item.action?.workdir,
                _sidekickRawToolName: 'local_shell_call',
              }),
            },
          ],
        },
        timestamp,
      },
    ];
  }

  private handleCustomToolCall(timestamp: string, item: CodexCustomToolCallItem): SessionEvent[] {
    if (item.name === 'apply_patch') {
      const filePaths = extractPatchFilePaths(item.input);
      if (filePaths.length === 0) return [];
      const toolUseIds = filePaths.map((fp) => `${item.call_id}-${fp}`);
      this.putPendingPatch(item.call_id, toolUseIds);
      for (const id of toolUseIds) {
        rememberBounded(this.emittedToolUseIds, id, this.maxTrackedToolCalls);
      }
      return filePaths.map((fp) => ({
        type: 'assistant' as const,
        message: {
          role: 'assistant' as const,
          id: `${item.call_id}-${fp}`,
          model: this.currentModel || undefined,
          content: [
            {
              type: 'tool_use',
              id: `${item.call_id}-${fp}`,
              name: 'Edit',
              input: this.toolInput({
                file_path: fp,
                _sidekickRawToolName: 'apply_patch',
                _sidekickPatchCallId: item.call_id,
                _sidekickPatchFileCount: filePaths.length,
              }),
            },
          ],
        },
        timestamp,
      }));
    }

    // Generic custom tool
    let parsedInput: Record<string, unknown> = {};
    if (!this.metadataOnly) {
      try {
        parsedInput = JSON.parse(item.input);
      } catch {
        parsedInput = { raw: item.input };
      }
    }

    const canonicalName = normalizeCodexToolName(item.name);
    const normalizedInput = normalizeCodexToolInput(canonicalName, item.name, parsedInput);
    rememberBounded(this.emittedToolUseIds, item.call_id, this.maxTrackedToolCalls);

    return [
      {
        type: 'assistant',
        message: {
          role: 'assistant',
          id: item.call_id,
          model: this.currentModel || undefined,
          content: [
            {
              type: 'tool_use',
              id: item.call_id,
              name: canonicalName,
              input: this.toolInput(normalizedInput),
            },
          ],
        },
        timestamp,
      },
    ];
  }

  private handleCustomToolCallOutput(
    timestamp: string,
    item: CodexCustomToolCallOutputItem,
  ): SessionEvent[] {
    let isError = false;
    let duration: number | undefined;
    try {
      const parsed = JSON.parse(item.output);
      isError = parsed?.metadata?.exit_code !== 0 && parsed?.metadata?.exit_code !== undefined;
      if (parsed?.metadata?.duration_seconds) {
        duration = Math.round(parsed.metadata.duration_seconds * 1000);
      }
    } catch {
      isError = parsePlainTextFailure(item.output);
    }

    const toolUseIds = this.takePending(this.patchExpandedToolUseIds, item.call_id) ?? [
      item.call_id,
    ];
    const patchOutcome = this.patchOutcomes.get(item.call_id);
    if (patchOutcome) this.patchOutcomes.delete(item.call_id);
    return toolUseIds.map((toolUseId) => ({
      type: 'user',
      message: {
        role: 'user',
        id: `${toolUseId}:result`,
        content: [
          {
            type: 'tool_result',
            tool_use_id: toolUseId,
            content: this.toolOutput(item.output),
            is_error: isError || patchOutcome !== undefined,
            duration,
          },
        ],
      },
      timestamp,
      ...(patchOutcome === 'declined' ? { permissionDecision: DECLINED_BY_USER } : {}),
    }));
  }

  private handleCompacted(timestamp: string, payload: CodexCompacted): SessionEvent[] {
    return [
      {
        type: 'summary',
        message: {
          role: 'assistant',
          id: `compacted-${timestamp}`,
          content: payload.summary || 'Context compacted',
        },
        timestamp,
        ...reportedCompaction(payload.tokens_before, payload.tokens_after),
      },
    ];
  }

  private handleTurnContext(payload: CodexTurnContext): SessionEvent[] {
    if (payload.model) {
      this.currentModel = payload.model;
    }
    return [];
  }

  private handleEventMsg(timestamp: string, event: CodexEventMsg): SessionEvent[] {
    // payload IS the event directly (no .event wrapper)
    if (!event || !event.type) return [];

    switch (event.type) {
      case 'token_count': {
        const e = event as CodexTokenCountEvent;
        // Store model_context_window if provided (actual limit for current model)
        if (e.info?.model_context_window) {
          this.modelContextWindow = e.info.model_context_window;
        }
        // Store rate_limits if provided (subscription quota data). Codex interleaves
        // multiple families (aggregate "codex" plus per-model ones like codex_bengalfox);
        // keep the latest aggregate sample so a trailing model-specific event at 0% does
        // not mask the plan quota. Fall back to a non-aggregate sample only until an
        // aggregate one has been seen.
        if (e.rate_limits) {
          if (isAggregateCodexLimit(e.rate_limits.limit_id)) {
            this.lastRateLimits = { ...e.rate_limits, observedAt: timestamp };
            this.hasAggregateRateLimits = true;
          } else if (!this.hasAggregateRateLimits) {
            this.lastRateLimits = { ...e.rate_limits, observedAt: timestamp };
          }
        }
        // Usage data is nested under info (info can be null). Codex repeats an
        // unchanged cumulative total on duplicate events; count each call once.
        const resolved = resolveCodexCallUsage(e.info, this.prevTotalUsage);
        this.prevTotalUsage = resolved.total;
        return this.handleTokenCount(
          timestamp,
          resolved.usage,
          e.rate_limits,
          resolved.single === true,
        );
      }

      // agent_message and user_message are suppressed — they duplicate
      // response_item/message events which carry richer metadata (id, content parts, role).

      case 'exec_command_begin': {
        const e = event as CodexExecCommandBeginEvent;
        const pending: PendingExecCommand = this.metadataOnly
          ? { call_id: e.call_id, command: [], timestamp }
          : { call_id: e.call_id, command: e.command, workdir: e.workdir, timestamp };
        this.putPendingExec(pending);
        return [];
      }

      case 'exec_command_end': {
        const e = event as CodexExecCommandEndEvent;
        const pending = this.takePending(this.pendingExecCommands, e.call_id);
        const command = pending?.command?.join(' ') || '';
        const events: SessionEvent[] = [];

        if (!this.emittedToolUseIds.has(e.call_id)) {
          rememberBounded(this.emittedToolUseIds, e.call_id, this.maxTrackedToolCalls);
          events.push({
            type: 'assistant',
            message: {
              role: 'assistant',
              id: `exec-${e.call_id}`,
              model: this.currentModel || undefined,
              content: [
                {
                  type: 'tool_use',
                  id: e.call_id,
                  name: 'Bash',
                  input: this.toolInput({
                    command,
                    workdir: pending?.workdir,
                    _sidekickRawToolName: 'exec_command',
                  }),
                },
              ],
            },
            timestamp: pending?.timestamp || timestamp,
          });
        }

        const output = this.metadataOnly
          ? ''
          : [e.stdout, e.stderr].filter(Boolean).join('\n') || '';
        events.push({
          type: 'user',
          message: {
            role: 'user',
            id: `exec-${e.call_id}:result`,
            content: [
              {
                type: 'tool_result',
                tool_use_id: e.call_id,
                content: output,
                is_error: e.exit_code !== 0 || e.status === 'declined',
                duration: e.duration_ms,
              },
            ],
          },
          timestamp,
          ...(e.status === 'declined' ? { permissionDecision: DECLINED_BY_USER } : {}),
        });

        return events;
      }

      case 'patch_apply_end': {
        // Its output (custom_tool_call_output) follows: remember how it ended.
        const e = event as CodexPatchApplyEndEvent;
        if (typeof e.call_id !== 'string') return [];
        const outcome =
          e.status === 'declined' ? 'declined' : e.success === false ? 'failed' : undefined;
        if (outcome) {
          this.patchOutcomes.delete(e.call_id);
          this.patchOutcomes.set(e.call_id, outcome);
          while (this.patchOutcomes.size > this.maxTrackedToolCalls) {
            this.patchOutcomes.delete(this.patchOutcomes.keys().next().value as string);
          }
        }
        return [];
      }

      case 'mcp_tool_call_begin': {
        const e = event as CodexMcpToolCallBeginEvent;
        const pending: PendingMcpToolCall = {
          call_id: e.call_id,
          server_name: e.server_name,
          tool_name: e.tool_name,
          arguments: this.metadataOnly ? undefined : e.arguments,
          timestamp,
        };
        this.putPendingMcp(pending);
        return [];
      }

      case 'mcp_tool_call_end': {
        const e = event as CodexMcpToolCallEndEvent;
        const pendingMcp = this.takePending(this.pendingMcpToolCalls, e.call_id);
        const toolName = pendingMcp?.tool_name || 'McpTool';
        const events: SessionEvent[] = [];

        if (!this.emittedToolUseIds.has(e.call_id)) {
          rememberBounded(this.emittedToolUseIds, e.call_id, this.maxTrackedToolCalls);
          events.push({
            type: 'assistant',
            message: {
              role: 'assistant',
              id: `mcp-${e.call_id}`,
              model: this.currentModel || undefined,
              content: [
                {
                  type: 'tool_use',
                  id: e.call_id,
                  name: normalizeCodexToolName(toolName),
                  input: this.toolInput({
                    ...(pendingMcp?.arguments || {}),
                    _sidekickRawToolName: toolName,
                    _sidekickMcpServerName: pendingMcp?.server_name,
                  }),
                },
              ],
            },
            timestamp: pendingMcp?.timestamp || timestamp,
          });
        }

        events.push({
          type: 'user',
          message: {
            role: 'user',
            id: `mcp-${e.call_id}:result`,
            content: [
              {
                type: 'tool_result',
                tool_use_id: e.call_id,
                content: this.toolOutput(e.result || ''),
                is_error: e.is_error || false,
                duration: e.duration_ms,
              },
            ],
          },
          timestamp,
        });

        return events;
      }

      case 'error': {
        const e = event as CodexErrorEvent;
        return [
          {
            type: 'assistant',
            message: {
              role: 'assistant',
              id: `error-${timestamp}`,
              model: this.currentModel || undefined,
              content: [
                { type: 'text', text: `[Error${e.code ? ` (${e.code})` : ''}] ${e.message}` },
              ],
            },
            timestamp,
          },
        ];
      }

      case 'context_compacted': {
        const e = event as CodexContextCompactedEvent;
        return [
          {
            type: 'summary',
            message: {
              role: 'assistant',
              id: `ctx-compacted-${timestamp}`,
              content: e.summary || 'Context compacted',
            },
            timestamp,
            ...reportedCompaction(e.tokens_before, e.tokens_after),
          },
        ];
      }

      case 'patch_applied': {
        const e = event as CodexPatchAppliedEvent;
        if (!e.file_path) return [];
        const patchId = `patch-${timestamp}-${e.file_path}`;
        return [
          {
            type: 'assistant',
            message: {
              role: 'assistant',
              id: patchId,
              model: this.currentModel || undefined,
              content: [
                {
                  type: 'tool_use',
                  id: patchId,
                  name: 'Edit',
                  input: this.toolInput({
                    file_path: e.file_path,
                    additions: e.additions ?? 0,
                    deletions: e.deletions ?? 0,
                    _sidekickRawToolName: 'patch_applied',
                  }),
                },
              ],
            },
            timestamp,
          },
        ];
      }

      case 'turn_started':
      case 'turn_complete':
      case 'task_started': {
        const lifecycle = this.turnLifecycleEvents(timestamp, event);
        const collaborationMode = (event as CodexTaskStartedEvent).collaboration_mode_kind;
        if (collaborationMode !== 'plan' || this.inPlanMode) return lifecycle;
        this.inPlanMode = true;
        return [
          ...lifecycle,
          {
            type: 'assistant',
            message: {
              role: 'assistant',
              id: `plan-enter-${timestamp}`,
              model: this.currentModel || undefined,
              content: [
                {
                  type: 'tool_use',
                  id: `plan-enter-${timestamp}`,
                  name: 'EnterPlanMode',
                  input: this.toolInput({
                    source: 'codex_task_started',
                    _sidekickRawToolName: 'task_started',
                  }),
                },
              ],
            },
            timestamp,
          },
        ];
      }

      case 'task_complete': {
        const lifecycle = this.turnLifecycleEvents(timestamp, event);
        if (!this.inPlanMode) return lifecycle;
        this.inPlanMode = false;
        return [
          {
            type: 'assistant',
            message: {
              role: 'assistant',
              id: `plan-exit-${timestamp}`,
              model: this.currentModel || undefined,
              content: [
                {
                  type: 'tool_use',
                  id: `plan-exit-${timestamp}`,
                  name: 'ExitPlanMode',
                  input: this.toolInput({
                    source: 'codex_task_complete',
                    _sidekickRawToolName: 'task_complete',
                  }),
                },
              ],
            },
            timestamp,
          },
          ...lifecycle,
        ];
      }

      case 'item_completed':
        return this.handleItemCompleted(timestamp, event as CodexItemCompletedEvent);

      case 'turn_aborted':
        return this.turnLifecycleEvents(timestamp, event);

      case 'agent_reasoning':
      case 'agent_message':
      case 'user_message':
      case 'background':
        return [];

      default:
        return [];
    }
  }

  /** A turn boundary as a turn-lifecycle `system` event (opt-in). */
  private turnLifecycleEvents(timestamp: string, event: CodexEventMsg): SessionEvent[] {
    if (!this.includeTurnLifecycle) return [];
    const payload = event as unknown as Record<string, unknown>;
    const kind = TURN_LIFECYCLE_KINDS[String(payload.type)];
    if (!kind) return [];
    const turnId = nonEmptyString(payload.turn_id);
    const reason = kind === 'turn_aborted' ? nonEmptyString(payload.reason) : undefined;
    const failed =
      kind === 'task_complete' && payload.error !== undefined && payload.error !== null;
    const lifecycle: TurnLifecycle = {
      kind,
      ...(turnId ? { turnId } : {}),
      ...(reason ? { reason } : {}),
      ...(failed ? { failed: true as const } : {}),
    };
    return [
      {
        type: 'system',
        subtype: kind,
        timestamp,
        origin: { kind: TURN_LIFECYCLE_ORIGIN_KIND },
        message: {
          role: 'system',
          id: `turn-lifecycle:${kind}:${turnId ?? timestamp}`,
          sourceLabel: 'turn lifecycle',
          content: [{ type: TURN_LIFECYCLE_BLOCK_TYPE, ...lifecycle }],
        },
        providerMetadata: { providerId: 'codex', source: 'codex-rollout' },
      },
    ];
  }

  private handleTokenCount(
    timestamp: string,
    usage: CodexTokenUsage | null,
    rateLimits?: CodexRateLimits | null,
    singleRequest = false,
  ): SessionEvent[] {
    const normalizedRateLimits = normalizeRateLimits(rateLimits);
    if (!usage && !normalizedRateLimits) return [];

    const normalizedUsage = usage
      ? normalizeProviderUsage({
          semantics: 'openai',
          provider: 'openai',
          source: 'codex-token-count',
          model: this.currentModel || undefined,
          inputTokens: usage.input_tokens,
          outputTokens: usage.output_tokens,
          cacheReadTokens: usage.cached_input_tokens,
          // Inside `input_tokens` like cache reads (`openai` semantics take
          // both out), so a model with a write rate bills them at it.
          cacheWriteTokens: usage.cache_write_input_tokens,
          reasoningTokens: usage.reasoning_output_tokens,
          // Only `last_token_usage` is one model call's, so only its prompt
          // selects the long-context tier; a difference of running totals
          // can span several calls and stays at base rates.
          singleRequest,
        })
      : undefined;
    const mappedUsage: MessageUsage | undefined = normalizedUsage
      ? {
          // Codex reports cached_input_tokens as a subset of input_tokens,
          // while MessageUsage categories are disjoint. Normalize once here
          // so aggregation and pricing do not count cached input twice.
          input_tokens: normalizedUsage.uncachedInputTokens,
          output_tokens: normalizedUsage.outputTokens,
          cache_read_input_tokens: normalizedUsage.cacheReadTokens,
          cache_creation_input_tokens: normalizedUsage.cacheWriteTokens,
          reasoning_tokens: normalizedUsage.reasoningTokens,
        }
      : undefined;

    if (usage) {
      this.lastTokenUsage = usage;
    }

    return [
      {
        type: 'system',
        message: {
          role: 'system',
          id: `token-count-${timestamp}`,
          sourceLabel: 'token count',
          model: this.currentModel || undefined,
          usage: mappedUsage,
          normalizedUsage,
          content: [],
        },
        timestamp,
        providerMetadata: {
          providerId: 'codex',
          source: 'codex-rollout',
          ...(this.modelContextWindow ? { contextWindowTokens: this.modelContextWindow } : {}),
        },
        rateLimits: normalizedRateLimits,
      },
    ];
  }
}
