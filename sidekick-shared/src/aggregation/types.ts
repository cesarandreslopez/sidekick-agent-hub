/**
 * Aggregated metrics output types for EventAggregator.
 * Re-exports canonical types from sessionEvent and defines aggregation-specific shapes.
 */

// Re-export canonical types consumers will need
export type {
  SessionEvent,
  MessageUsage,
  TokenUsage,
  ToolCall,
  ToolAnalytics,
  TimelineEvent,
  PendingToolCall,
  TrackedTask,
  TaskState,
  TaskStatus,
  SubagentStats,
  PlanState,
  PlanStep,
  CompactionEvent,
  TruncationEvent,
  ContextAttribution,
  TurnAttribution,
  ContextSizePoint,
  PendingUserRequest,
  ResponseLatency,
  LatencyStats,
  SessionStats,
  PermissionMode,
  PermissionModeChange,
} from '../types/sessionEvent';

import type {
  ContextAttribution,
  ContextSizePoint,
  CompactionEvent,
  TruncationEvent,
  ToolAnalytics,
  TimelineEvent,
  TaskState,
  PlanState,
  LatencyStats,
  PermissionMode,
  PermissionModeChange,
} from '../types/sessionEvent';
import type { ErrorCategory } from '../extractors/errorTaxonomy';

export interface ErrorRollupEntry {
  tool: string;
  category: ErrorCategory;
  count: number;
}

export interface ErrorBucketMetric extends ErrorRollupEntry {
  /** ISO hour bucket, e.g. 2026-07-18T14. */
  hour: string;
  model: string;
}

export interface ErrorRollup {
  totalFailures: number;
  byToolCategory: ErrorRollupEntry[];
  byHourModel: ErrorBucketMetric[];
  retryAttempts: number;
  finishReasons: Array<{ reason: string; count: number }>;
}

/** Configuration options for EventAggregator. */
export interface EventAggregatorOptions {
  /** Maximum timeline events to retain (default 200). */
  timelineCap?: number;
  /** Maximum latency records to retain (default 100). */
  latencyCap?: number;
  /** Maximum context-size points to retain (default 2000). */
  contextTimelineCap?: number;
  /** Burn rate sliding window in ms (default 5 * 60_000). */
  burnWindowMs?: number;
  /** Burn rate sample interval in ms (default 10_000). */
  burnSampleMs?: number;
  /** Provider-specific context size computation (default: input + cacheWrite + cacheRead). */
  computeContextSize?: (usage: {
    inputTokens: number;
    outputTokens: number;
    cacheWriteTokens: number;
    cacheReadTokens: number;
    reasoningTokens?: number;
  }) => number;
  /** Provider ID for timeline events. */
  providerId?: 'claude-code' | 'opencode' | 'codex' | 'gemini' | 'antigravity';
  /** Read a plan file from disk (fallback when Edit tool is used instead of Write). */
  readPlanFile?: (path: string) => string | null;
}

/**
 * How an aggregate cost figure was produced.
 *
 * - `reported`  — every priced event carried a provider-reported cost.
 * - `estimated` — every priced event was priced from the model catalog.
 * - `mixed`     — some events reported, some estimated.
 * - `unpriced`  — no event could be priced at all.
 * - `none`      — no usage events yet.
 */
export type AggregatedCostProvenance = 'reported' | 'estimated' | 'mixed' | 'unpriced' | 'none';

/** Token accumulation totals (aggregation-specific, includes cost). */
export interface AggregatedTokens {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
  /** Overall total after applying provider reasoning-in-output semantics. */
  totalTokens: number;
  /**
   * Cost in USD for the priced portion of the session. Read `costProvenance`
   * before labelling it: only `'reported'` came from the provider; anything
   * else includes Sidekick's own catalog estimate.
   */
  costUsd: number;
  /** Portion of `costUsd` the provider reported itself. */
  reportedCostUsd: number;
  /** Portion of `costUsd` Sidekick estimated from catalog pricing. */
  estimatedCostUsd: number;
  /** Usage events that had neither a reported cost nor a catalog price. */
  unpricedCalls: number;
  /** Classification of `costUsd`. */
  costProvenance: AggregatedCostProvenance;
  /**
   * @deprecated Same value as `costUsd`. Despite the name it has always mixed
   * catalog estimates with provider-reported figures; use `costUsd` together
   * with `costProvenance`.
   */
  reportedCost: number;
}

/** Per-model usage breakdown. */
export interface ModelUsageStats {
  model: string;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  reasoningTokens?: number;
  cost: number;
  /**
   * `false` when the aggregator encountered this model with no known
   * pricing — `cost` is the priced-portion only. UIs render "—" for
   * unpriced rows rather than "$0".
   */
  priced?: boolean;
}

/** Burn rate info. */
export interface BurnRateInfo {
  /** Current tokens per minute. */
  tokensPerMinute: number;
  /** Sampled burn rate points for charting. */
  points: number[];
  /** Number of samples in the window. */
  sampleCount: number;
}

/** How a subagent ended: a failed spawn, or a background agent's notification status. */
export type SubagentOutcome = 'completed' | 'failed' | 'killed' | 'stopped';

/**
 * What settled a background subagent, when something other than its spawn's
 * own tool result did:
 *
 * - `notification`: its final task notification (Claude Code), or a Codex
 *   `SubAgentActivity` `completed` record or `FINAL_ANSWER` report.
 * - `meta`: the host's evidence from Claude Code's `agent-<id>.meta.json`
 *   (`finished`, `stoppedByUser`), via `EventAggregator.applySubagentEvidence()`.
 * - `stop-marker`: an in-stream stop: Claude Code's `agents_killed` system
 *   line or its "background agents were stopped by the user" notice, or a
 *   Codex `interrupt_agent` record.
 * - `task-status`: a Claude Code `task_status` attachment with a final status.
 */
export type SubagentSettledBy = 'notification' | 'meta' | 'stop-marker' | 'task-status';

/** Subagent lifecycle info (for tracking spawn/completion from tool events). */
export interface SubagentLifecycle {
  /** The spawning tool_use id (`Agent` / `Task`, or Codex `spawn_agent`). */
  id: string;
  description: string;
  subagentType: string;
  spawnTime: string;
  completionTime?: string;
  /**
   * A background agent stays `running` after its spawn's immediate result
   * until its task notification arrives.
   */
  status: 'running' | 'completed';
  durationMs?: number;
  /**
   * The agent's id, once known: Claude Code's agent id (the `agent-<id>.jsonl`
   * transcript name), or the Codex child thread id (its rollout's session id).
   */
  agentId?: string;
  /** Codex: the child's agent path (e.g. `/root/review_builder`), once known. */
  agentPath?: string;
  /** The agent was launched in the background (its spawn returned at once). */
  background?: boolean;
  /** How the agent ended, once `status` is `completed`. */
  outcome?: SubagentOutcome;
  /**
   * What settled a background agent (see {@link SubagentSettledBy}); absent
   * while it runs and when its spawn's own result settled it.
   */
  settledBy?: SubagentSettledBy;
}

/** Frequency entry for tool/word frequency tracking. */
export interface FrequencyMetric {
  name: string;
  count: number;
}

/** Pattern cluster from event summary clustering. */
export interface PatternMetric {
  template: string;
  count: number;
  examples: string[];
}

/** Heatmap bucket for activity visualization. */
export interface HeatmapBucketMetric {
  timestamp: string;
  count: number;
}

/** Full aggregated metrics snapshot. */
export interface AggregatedMetrics {
  sessionStartTime: string | null;
  lastEventTime: string | null;
  messageCount: number;
  eventCount: number;
  currentModel: string | null;
  providerId: string | null;

  tokens: AggregatedTokens;
  modelStats: ModelUsageStats[];

  currentContextSize: number;
  contextAttribution: ContextAttribution;
  compactionCount: number;
  compactionEvents: CompactionEvent[];
  truncationCount: number;
  truncationEvents: TruncationEvent[];

  toolStats: ToolAnalytics[];
  errorRollup: ErrorRollup;
  burnRate: BurnRateInfo;

  taskState: TaskState;
  subagents: SubagentLifecycle[];
  plan: PlanState | null;

  /** Current permission mode (default | acceptEdits | bypassPermissions | plan | auto | dontAsk) */
  permissionMode: PermissionMode | null;
  /** History of permission mode changes */
  permissionModeHistory: PermissionModeChange[];

  /** Context size over time for visualization */
  contextTimeline: ContextSizePoint[];

  timeline: TimelineEvent[];
  latencyStats: LatencyStats | null;

  /** Top tool names by usage frequency. */
  toolFrequency: FrequencyMetric[];
  /** Top words from event summaries. */
  wordFrequency: FrequencyMetric[];
  /** Detected event patterns from summary clustering. */
  patterns: PatternMetric[];
  /** Rolling activity heatmap buckets (minute resolution). */
  heatmapBuckets: HeatmapBucketMetric[];
}
