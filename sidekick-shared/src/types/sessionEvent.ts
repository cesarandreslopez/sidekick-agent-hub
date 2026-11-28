/**
 * @fileoverview Canonical session event types shared across VS Code extension and CLI.
 *
 * These types define the rich event model used for parsing and monitoring
 * Claude Code, OpenCode, and Codex CLI sessions. SessionEvent is the canonical
 * type; ClaudeSessionEvent is a backward-compatible alias.
 *
 * @module types/sessionEvent
 */

/**
 * Token usage data from Claude API messages.
 *
 * Represents the usage field in assistant message events,
 * tracking input/output tokens and prompt caching metrics.
 */
export interface MessageUsage {
  /** Number of input tokens consumed */
  input_tokens: number;

  /** Number of output tokens generated */
  output_tokens: number;

  /** Number of tokens written to cache (1.25x input cost) */
  cache_creation_input_tokens?: number;

  /** Number of tokens read from cache (0.1x input cost) */
  cache_read_input_tokens?: number;

  /** Cost reported by the provider (used by OpenCode) */
  reported_cost?: number;

  /** Number of reasoning/thinking tokens (used by OpenCode) */
  reasoning_tokens?: number;
}

/**
 * Message object within session events.
 *
 * Contains role, model, and usage information for user/assistant messages.
 */
export interface SessionMessage {
  /** Message role (user, assistant, etc.) */
  role: string;

  /** Optional message identifier (for deduplication) */
  id?: string;

  /** Optional human-readable source label (e.g. "developer", "base instructions"). */
  sourceLabel?: string;

  /** Model identifier (e.g., "claude-opus-4-20250514") */
  model?: string;

  /** Token usage statistics (only present in assistant messages) */
  usage?: MessageUsage;

  /** Authoritative disjoint usage projection, when normalized by a provider parser. */
  normalizedUsage?: import('../usageNormalization').NormalizedUsage;

  /**
   * `'correction'` marks usage that tops up a call already counted (a later
   * split line of the same response reported more tokens). Add it to token and
   * cost totals, but do not count another call or context sample. Absent means
   * a regular call.
   */
  usageKind?: 'call' | 'correction';

  /** Message content (may be string or structured content) */
  content?: unknown;

  /** Provider stop reason (`end_turn`, `tool_use`, …) when the transcript carries one. */
  stop_reason?: string;
}

/** How a tool call was allowed or refused (see {@link SessionEventBase.permissionDecision}). */
export interface PermissionDecision {
  decision: 'accept' | 'reject' | (string & {});
  source?: string;
  reasonType?: string;
}

/**
 * Canonical session event from JSONL/DB log files.
 *
 * Events are normalized from provider-specific formats into this common shape.
 * Each event represents a single interaction in a CLI agent session.
 */
export interface SessionEventBase {
  /** ISO 8601 timestamp of event */
  timestamp: string;

  /** Provider-reported entrypoint that produced this event. */
  entrypoint?: string;

  /** Whether the provider identifies this as orchestration or metadata. */
  isMeta?: boolean;

  /** Whether this is a subagent/sidechain event */
  isSidechain?: boolean;

  /** Whether the provider marks this event as a compaction/continuation summary. */
  isCompactSummary?: boolean;

  /** Provider-reported prompt origin (Claude Code `origin.kind`, e.g. `human`, `task-notification`). */
  origin?: { kind?: string };

  /** Provider-reported prompt source (Claude Code `promptSource`, e.g. `typed`, `system`). */
  promptSource?: string;

  /** Provider-reported working directory for this event/session. */
  cwd?: string;

  /** Provider-reported git branch for this event/session. */
  gitBranch?: string;

  /** Permission mode active when this event occurred */
  permissionMode?: PermissionMode;

  /** Subscription rate limits, when provided by the session source. */
  rateLimits?: {
    primary?: { usedPercent: number; windowMinutes: number; resetsAt: number };
    secondary?: { usedPercent: number; windowMinutes: number; resetsAt: number };
  };

  /** Exact context compaction counts when reported by the provider. */
  compaction?: {
    tokensBefore: number;
    tokensAfter: number;
    /** What started the compaction, when the provider records it. */
    trigger?: 'auto' | 'manual';
  };

  /**
   * The subagent that wrote this line, when the provider records it on each
   * line (Claude Code subagent transcripts carry `agentId`). Absent for the
   * main loop.
   */
  agentId?: string;

  /**
   * How a tool call was allowed or refused, when the provider records it on
   * the result line. Claude Code writes `decision` (`accept`, `reject`) and
   * `source` (`config`, `user_temporary`, `user_permanent`, `user_reject`, …);
   * the Codex parser maps a declined command or patch to `{ decision:
   * 'reject', source: 'user_reject' }`. Only these three fields are kept.
   */
  permissionDecision?: PermissionDecision;

  /** Provider-specific signals normalized for shared analytics. */
  providerMetadata?: {
    providerId?: string;
    source?: string;
    retryAttempts?: number[];
    finishReasons?: string[];
    providerError?: { type?: string; message?: string; code?: string | number };
    /** The context window the provider reported for the current model (Codex token counts). */
    contextWindowTokens?: number;
  };

  /** Optional on the base so consumers can inspect legacy enriched events. */
  tool?: { name: string; input: Record<string, unknown> };
  /** Optional on the base so consumers can inspect legacy enriched events. */
  result?: { tool_use_id: string; output?: unknown; is_error?: boolean };
}

export interface UserSessionEvent extends SessionEventBase {
  type: 'user';
  message: SessionMessage;
}

export interface AssistantSessionEvent extends SessionEventBase {
  type: 'assistant';
  message: SessionMessage;
}

export type MessageSessionEvent = UserSessionEvent | AssistantSessionEvent;

/** Providers must emit textual summary data, exact compaction counts, or both. */
export type SummarySessionEvent = SessionEventBase & { type: 'summary' } & (
    | {
        message: SessionMessage;
        summary?: string;
        compaction?: { tokensBefore: number; tokensAfter: number };
      }
    | {
        message?: SessionMessage;
        summary: string;
        compaction?: { tokensBefore: number; tokensAfter: number };
      }
    | {
        message?: SessionMessage;
        summary?: string;
        compaction: { tokensBefore: number; tokensAfter: number };
      }
  );

export interface SystemSessionEvent extends SessionEventBase {
  type: 'system';
  /** Bookkeeping-only system rows legitimately have no message. */
  message?: SessionMessage;
  /**
   * The provider's system-line subtype, when it wrote one (Claude Code:
   * `turn_duration`, `compact_boundary`, `agents_killed`, …).
   */
  subtype?: string;
}

export interface ToolUseSessionEvent extends SessionEventBase {
  type: 'tool_use';
  message?: SessionMessage;
  tool: { name: string; input: Record<string, unknown> };
}

export interface ToolResultSessionEvent extends SessionEventBase {
  type: 'tool_result';
  message?: SessionMessage;
  result: { tool_use_id: string; output?: unknown; is_error?: boolean };
}

/** Canonical provider-neutral event contract. */
export type SessionEvent =
  | UserSessionEvent
  | AssistantSessionEvent
  | SummarySessionEvent
  | SystemSessionEvent
  | ToolUseSessionEvent
  | ToolResultSessionEvent;

/**
 * Permission mode values from Claude Code JSONL. `auto` approves or denies
 * permission prompts with a model classifier; `dontAsk` denies anything not
 * pre-approved. Unknown future modes are dropped by the schema, not rejected.
 */
export type PermissionMode =
  | 'default'
  | 'acceptEdits'
  | 'bypassPermissions'
  | 'plan'
  | 'auto'
  | 'dontAsk';

/**
 * A permission mode change event in the session timeline.
 */
export interface PermissionModeChange {
  /** When the mode changed */
  timestamp: string;
  /** The new permission mode */
  mode: PermissionMode;
  /** The previous permission mode (null for first observation) */
  previousMode: PermissionMode | null;
}

/**
 * Backward-compatible alias for SessionEvent.
 * @deprecated Use SessionEvent instead.
 */
export type ClaudeSessionEvent = SessionEvent;

/**
 * Normalized token usage with model information.
 *
 * Provides a standardized view of token consumption with camelCase
 * naming and explicit model tracking for cost calculation.
 */
export interface TokenUsage {
  /** Number of input tokens consumed */
  inputTokens: number;

  /** Number of output tokens generated */
  outputTokens: number;

  /** Number of tokens written to cache */
  cacheWriteTokens: number;

  /** Number of tokens read from cache */
  cacheReadTokens: number;

  /** Model identifier used for this operation */
  model: string;

  /** When this usage occurred */
  timestamp: Date;

  /** Cost reported by the provider (bypasses local pricing calculation) */
  reportedCost?: number;

  /** Number of reasoning/thinking tokens */
  reasoningTokens?: number;

  /**
   * `'correction'` tops up a call already counted (a later split line of the
   * same response reported more tokens): add it to totals, but do not count a
   * call or treat it as a context-size sample.
   */
  usageKind?: 'call' | 'correction';
}

/**
 * Tool invocation record.
 *
 * Tracks tool calls made during the session for analysis
 * of extension behavior and usage patterns.
 */
export interface ToolCall {
  /** Tool name (e.g., "Read", "Write", "Bash") */
  name: string;

  /** Provider-specific tool name before canonical normalization (if available) */
  rawName?: string;

  /** Provider ID that emitted this tool call */
  providerId?: string;

  /** Tool input parameters */
  input: Record<string, unknown>;

  /** When the tool was called */
  timestamp: Date;

  /** How long the tool took to execute (milliseconds) */
  duration?: number;

  /** True if this call failed (is_error from tool_result) */
  isError?: boolean;

  /** Truncated error message if the call failed */
  errorMessage?: string;

  /** Error category (permission, not_found, timeout, syntax, exit_code, tool_error, other) */
  errorCategory?: import('../extractors/errorTaxonomy').ErrorCategory;

  /** Tool use ID for correlation with tool_result */
  toolUseId?: string;

  /** Truncated tool output/result content (max 5000 chars) */
  output?: string;
}

/**
 * Analytics for a specific tool type.
 *
 * Tracks success/failure rates and timing across all calls
 * to a particular tool (e.g., Read, Write, Bash).
 */
export interface ToolAnalytics {
  /** Tool name (e.g., "Read", "Write", "Bash") */
  name: string;

  /** Number of successful completions */
  successCount: number;

  /** Number of failed completions (is_error: true) */
  failureCount: number;

  /** Total duration across all calls (milliseconds) */
  totalDuration: number;

  /** Number of completed calls (has result) */
  completedCount: number;

  /** Number of pending calls (no result yet) */
  pendingCount: number;
}

/**
 * Entry for session activity timeline.
 *
 * Represents a single event in the chronological session history.
 */
export interface TimelineEvent {
  /** Event type for display categorization */
  type:
    | 'user_prompt'
    | 'tool_call'
    | 'tool_result'
    | 'error'
    | 'session_start'
    | 'session_end'
    | 'assistant_response'
    | 'compaction';

  /** ISO 8601 timestamp */
  timestamp: string;

  /** Human-readable description */
  description: string;

  /** Noise classification for filtering */
  noiseLevel?: 'user' | 'ai' | 'system' | 'noise';

  /** Whether this event is from a sidechain/subagent */
  isSidechain?: boolean;

  /** Soft noise reason if event is classified as soft noise */
  softNoiseReason?: string;

  /** Semantic message classification from noise classifier */
  messageClassification?: 'user' | 'ai' | 'system' | 'teammate' | 'compact';

  /** Optional metadata for filtering/display */
  metadata?: {
    model?: string;
    toolName?: string;
    toolUseId?: string;
    isError?: boolean;
    /** Tokens billed for this response, cache included (see `summarizeTokens`). */
    tokenCount?: number;
    fullText?: string;
    /** Context tokens before compaction */
    contextBefore?: number;
    /** Context tokens after compaction */
    contextAfter?: number;
    /** Tokens reclaimed by compaction */
    tokensReclaimed?: number;
    /** Permission mode active at this event */
    permissionMode?: string;
  };
}

/**
 * Pending tool call awaiting result.
 *
 * Used internally to correlate tool_use with tool_result.
 */
export interface PendingToolCall {
  /** Tool use ID for correlation */
  toolUseId: string;

  /** Tool name */
  name: string;

  /** When the tool was called */
  startTime: Date;
}

/**
 * Task status values matching Claude Code's task management.
 */
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'deleted';

/**
 * Tracked task from TaskCreate/TaskUpdate/TaskGet/TaskList tools.
 *
 * Represents a task in the session's task list, tracking its lifecycle
 * and associated tool calls made while the task was in progress.
 */
export interface TrackedTask {
  /** Unique task identifier assigned by Claude Code */
  taskId: string;

  /** Brief task title (from TaskCreate subject) */
  subject: string;

  /** Detailed task description */
  description?: string;

  /** Current task status */
  status: TaskStatus;

  /** When the task was created */
  createdAt: Date;

  /** When the task was last updated */
  updatedAt: Date;

  /** Present continuous form shown while task is in_progress */
  activeForm?: string;

  /** Task IDs that this task is blocked by */
  blockedBy: string[];

  /** Task IDs that this task blocks */
  blocks: string[];

  /** Tool calls made while this task was in_progress */
  associatedToolCalls: ToolCall[];

  /** Whether this task represents a subagent spawn (Task tool) */
  isSubagent?: boolean;

  /** Subagent type (e.g. "Explore", "Plan", "Bash") */
  subagentType?: string;

  /** Tool use ID for correlating spawn with completion */
  toolUseId?: string;

  /** Whether this task is a critical goal gate (blocking or high-priority) */
  isGoalGate?: boolean;
}

/**
 * Task state tracking for a session or subagent.
 *
 * Maintains the collection of tasks and tracks which task is currently active.
 */
export interface TaskState {
  /** Map of task IDs to tracked tasks */
  tasks: Map<string, TrackedTask>;

  /** Currently active task ID (most recently set to in_progress) */
  activeTaskId: string | null;
}

/**
 * Statistics for a subagent spawned via the Task tool.
 *
 * Tracks subagent identity and its tool calls for mind map visualization.
 */
export interface SubagentStats {
  /** Unique agent identifier (from filename, e.g., "a55af98") */
  agentId: string;

  /** Agent type (e.g., "Explore", "Plan", "Bash") */
  agentType?: string;

  /** Short description from Task tool input */
  description?: string;

  /** All tool calls made by this subagent */
  toolCalls: ToolCall[];

  /** Task state for this subagent */
  taskState?: TaskState;

  /** Total input tokens consumed by this subagent */
  inputTokens: number;

  /** Total output tokens generated by this subagent */
  outputTokens: number;

  /** Tokens read from the prompt cache by this subagent */
  cacheReadTokens?: number;

  /** Tokens written to the prompt cache by this subagent */
  cacheWriteTokens?: number;

  /** Reasoning tokens reported by this subagent (display only) */
  reasoningTokens?: number;

  /** Every billed token, cache included — the same vocabulary as `summarizeTokens().total` */
  totalTokens?: number;

  /** Timestamp when subagent started (first event) */
  startTime?: Date;

  /** Timestamp when subagent ended (last event) */
  endTime?: Date;

  /** Duration in milliseconds */
  durationMs?: number;

  /**
   * Codex: the subagent's rollout file — the `.jsonl`, or the `.jsonl.zst`
   * when only the compressed one exists (with `includeCompressedRollouts`).
   */
  filePath?: string;

  /**
   * Codex: the parent's spawn call (`spawn_agent` call id) that started this
   * subagent — the tool-use id of that call in the parent's events.
   */
  spawnToolUseId?: string;

  /** Codex: the display nickname Codex gave the subagent (e.g. `Banach`). */
  agentNickname?: string;

  /** Codex: the subagent's agent path (e.g. `/root/review_builder`). */
  agentPath?: string;

  /**
   * Codex: the thread that spawned this subagent — the session's id for its
   * own children, another subagent's `agentId` below that.
   */
  parentAgentId?: string;

  /** Codex: spawn depth — 1 for the session's own children, 2 for theirs, … */
  depth?: number;

  /**
   * The subagent's transcript ended cleanly: Claude Code, its last assistant
   * turn stopped with `end_turn` / `stop_sequence` and left no tool call
   * unanswered; Codex, its last own turn ended with `task_complete`. A later
   * prompt (a resumed agent) clears it. Absent when unknown.
   */
  endedCleanly?: boolean;
}

/**
 * Pending user request awaiting assistant response.
 *
 * Tracks timing from when a user prompt is sent until the first
 * assistant response with content is received.
 */
export interface PendingUserRequest {
  /** Timestamp when the user request was sent */
  timestamp: Date;

  /** Whether the first response has been received */
  firstResponseReceived: boolean;

  /** Timestamp when the first response was received */
  firstResponseTimestamp?: Date;

  /** Time to first token in milliseconds */
  firstTokenLatencyMs?: number;
}

/**
 * Response latency for a single request-response cycle.
 *
 * Captures timing data for a complete user prompt → assistant response cycle.
 */
export interface ResponseLatency {
  /** Time to first token in milliseconds */
  firstTokenLatencyMs: number;

  /** Total time from request to final response in milliseconds */
  totalResponseTimeMs: number;

  /** Timestamp when the user request was sent */
  requestTimestamp: Date;
}

/**
 * Aggregated latency statistics.
 *
 * Provides summary metrics for response latency across the session.
 */
export interface LatencyStats {
  /** Recent latency measurements (capped at 100) */
  recentLatencies: ResponseLatency[];

  /** Average first token latency in milliseconds */
  avgFirstTokenLatencyMs: number;

  /** Maximum first token latency in milliseconds */
  maxFirstTokenLatencyMs: number;

  /** Average total response time in milliseconds */
  avgTotalResponseTimeMs: number;

  /** Most recent first token latency in milliseconds */
  lastFirstTokenLatencyMs: number | null;

  /** Number of completed request-response cycles */
  completedCycles: number;
}

/**
 * A single step in a plan extracted from plan mode.
 */
export interface PlanStep {
  /** Step identifier (e.g., "step-0", "step-1") */
  id: string;

  /** Step text/description */
  description: string;

  /** Current step status */
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'skipped';

  /** Optional phase grouping (from markdown headers) */
  phase?: string;

  /** Estimated complexity of this step */
  complexity?: 'low' | 'medium' | 'high';

  /** ISO timestamp when step went in_progress */
  startedAt?: string;

  /** ISO timestamp when step completed/failed */
  completedAt?: string;

  /** Duration in milliseconds (completedAt - startedAt) */
  durationMs?: number;

  /** Summary of what the step produced (truncated to ~200 chars) */
  output?: string;

  /** Tokens consumed during this step's execution */
  tokensUsed?: number;

  /** Tool calls made during this step */
  toolCalls?: number;

  /** Error message if status is 'failed' */
  errorMessage?: string;

  /** Dollar cost for this step (from ModelPricingService) */
  costUsd?: number;
}

/**
 * State of a plan extracted from plan mode.
 *
 * Captures the structured plan content from Claude Code's EnterPlanMode/ExitPlanMode,
 * OpenCode's proposed_plan blocks, or Codex's UpdatePlan tool calls.
 */
export interface PlanState {
  /** Whether plan mode is currently active */
  active: boolean;

  /** Extracted plan steps */
  steps: PlanStep[];

  /** Plan title (from first H1/H2 header) */
  title?: string;

  /** When plan mode was entered */
  enteredAt?: Date;

  /** When plan mode was exited */
  exitedAt?: Date;

  /** Which provider generated the plan */
  source: 'claude-code' | 'opencode' | 'codex' | 'gemini' | 'antigravity';

  /** The user prompt that triggered this plan */
  prompt?: string;

  /** Total plan execution time in milliseconds */
  totalDurationMs?: number;

  /** Completed steps / total steps (0-1) */
  completionRate?: number;

  /** Plan revision count (incremented when agent modifies plan) */
  revision?: number;

  /** Raw plan markdown content for rich rendering */
  rawMarkdown?: string;
}

/**
 * Aggregated statistics for a session.
 *
 * Provides rollup metrics for token consumption, model usage,
 * and tool activity across an entire session.
 */
export interface SessionStats {
  /** Total input tokens across all messages */
  totalInputTokens: number;

  /** Total output tokens across all messages */
  totalOutputTokens: number;

  /** Total cache write tokens across all messages */
  totalCacheWriteTokens: number;

  /** Total cache read tokens across all messages */
  totalCacheReadTokens: number;

  /** Number of messages processed */
  messageCount: number;

  /** All tool calls made during session */
  toolCalls: ToolCall[];

  /** Per-model usage breakdown */
  modelUsage: Map<
    string,
    {
      calls: number;
      tokens: number;
      inputTokens: number;
      outputTokens: number;
      cacheWriteTokens: number;
      cacheReadTokens: number;
      reasoningTokens?: number;
    }
  >;

  /** When the session was last updated */
  lastUpdated: Date;

  /** Per-tool analytics */
  toolAnalytics: Map<string, ToolAnalytics>;

  /** Session timeline (most recent first, capped at 100) */
  timeline: TimelineEvent[];

  /** Error count by type */
  errorDetails: Map<string, string[]>;

  /** Current context window size (from most recent assistant message) */
  currentContextSize: number;

  /** Most recently observed model ID for context window estimation */
  lastModelId?: string;

  /** Recent token usage events for burn rate calculation (timestamp, tokens) */
  recentUsageEvents: Array<{ timestamp: Date; tokens: number }>;

  /** When the session started (first event timestamp) */
  sessionStartTime: Date | null;

  /** Task tracking state for the session */
  taskState?: TaskState;

  /** Plan state extracted from plan mode */
  planState?: PlanState;

  /** Response latency statistics */
  latencyStats?: LatencyStats;

  /** Compaction events that occurred during the session */
  compactionEvents?: CompactionEvent[];

  /** Estimated context token attribution by content category */
  contextAttribution?: ContextAttribution;

  /** Per-turn token attribution breakdown */
  turnAttributions?: TurnAttribution[];

  /** Context size over time for waterfall chart */
  contextTimeline?: ContextSizePoint[];

  /** Total cost reported by the provider (when available, e.g., OpenCode) */
  totalReportedCost?: number;

  /** Truncation events detected during the session */
  truncationEvents?: TruncationEvent[];

  /** Number of truncated tool outputs detected */
  truncationCount: number;

  /** Context health score (0-100, based on compaction severity) */
  contextHealth: number;
}

/**
 * Record of a context compaction event.
 *
 * Compaction occurs when the context window fills up and Claude Code
 * summarizes the conversation to reclaim space. Tracks the before/after
 * token counts to show how much context was lost.
 */
export interface CompactionEvent {
  /** When the compaction occurred */
  timestamp: Date;

  /** Context window size before compaction (tokens) */
  contextBefore: number;

  /** Context window size after compaction (tokens) */
  contextAfter: number;

  /** Tokens reclaimed (contextBefore - contextAfter) */
  tokensReclaimed: number;

  /** Whether the provider reported exact counts or Sidekick inferred them. */
  source: 'reported' | 'heuristic';
}

/**
 * Record of a tool output truncation event.
 *
 * Truncation occurs when a tool's output exceeds size limits and is
 * clipped, losing potentially important information.
 */
export interface TruncationEvent {
  /** When the truncation was detected */
  timestamp: Date;

  /** The tool that produced the truncated output */
  toolName: string;

  /** File path involved, if applicable */
  filePath?: string;

  /** Estimated characters removed by truncation */
  estimatedCharsRemoved?: number;

  /** The truncation marker pattern that was matched */
  marker: string;
}

/**
 * Categories for context token attribution.
 *
 * Breaks down where context budget is being spent.
 */
export interface ContextAttribution {
  /** Tokens from system prompts (CLAUDE.md, skills, etc.) */
  systemPrompt: number;

  /** Tokens from user messages/prompts */
  userMessages: number;

  /** Tokens from assistant responses */
  assistantResponses: number;

  /** Tokens from tool inputs (tool_use blocks) */
  toolInputs: number;

  /** Tokens from tool outputs (tool_result blocks) */
  toolOutputs: number;

  /** Tokens from thinking/reasoning blocks */
  thinking: number;

  /** Unclassified tokens */
  other: number;
}

/**
 * Per-turn token attribution breakdown.
 *
 * Tracks token usage for each conversation turn, using actual API
 * token counts from assistant messages and estimates for user messages.
 */
export interface TurnAttribution {
  /** Turn index within the session (0-based) */
  turnIndex: number;

  /** ISO 8601 timestamp of the turn */
  timestamp: string;

  /** Message role */
  role: 'user' | 'assistant';

  /** Input tokens (from message.usage for assistant, estimated for user) */
  inputTokens: number;

  /** Output tokens (from message.usage for assistant, 0 for user) */
  outputTokens: number;

  /** Per-category token split for this turn */
  breakdown: ContextAttribution;
}

/**
 * A single data point in the context size timeline.
 *
 * Tracks cumulative context window size at each assistant turn
 * for rendering the compaction waterfall chart.
 */
export interface ContextSizePoint {
  /** ISO 8601 timestamp */
  timestamp: string;

  /** Cumulative context size in tokens at this point */
  inputTokens: number;

  /** Turn index within the session */
  turnIndex: number;
}
