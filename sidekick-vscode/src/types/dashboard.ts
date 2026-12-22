/**
 * @fileoverview Type definitions for dashboard webview communication.
 *
 * This module defines message types for communication between the extension
 * and the dashboard webview, as well as the dashboard state structure.
 *
 * @module types/dashboard
 */

import type {
  SessionSummaryData,
  TaskPerformanceData,
  CacheEffectivenessData,
  RecoveryPatternData,
  AdvancedBurnRateData,
  ToolEfficiencyData,
} from './sessionSummary';
import type { DecisionEntryDisplay } from './decisionLog';
import type { ChangelogEntry } from '../utils/changelogParser';
import type {
  BillingBlock,
  CodexResetCreditsSnapshot,
  FailingToolTrendRow,
  HealthReport,
  PeakHoursState,
  QuotaExtraUsage,
  QuotaLimitRow,
  SessionProviderDiagnostic,
} from 'sidekick-shared';

/** Official five-hour sample persisted by the status line, shown beside the local block estimate. */
export interface BillingBlockOfficialSample {
  fiveHourUtilization: number;
  fiveHourResetsAt: string;
  /** True when the plan has no five-hour window (Claude Ultra); the line shows the weekly window. */
  fiveHourAbsent?: boolean;
  sevenDayUtilization: number;
  /** Weekly reset, sent when the five-hour window is absent. */
  sevenDayResetsAt?: string;
  capturedAt?: string;
  ageMs?: number;
}
import type { ProviderStatusDisplay } from '../utils/providerStatusDisplay';
import type { PricingHealthLine } from '../utils/pricingCatalogLabel';

/**
 * Session info for the session card navigator.
 */
export interface SessionInfo {
  /** Full path to the session file */
  path: string;
  /** Session filename (UUID without .jsonl) */
  filename: string;
  /** Last modified timestamp as ISO string */
  modifiedTime: string;
  /** Whether this is the currently monitored session */
  isCurrent: boolean;
  /** First user prompt text (truncated to 60 chars), or null if unavailable */
  label: string | null;
  /** Whether the session was modified within the last 2 minutes */
  isActive: boolean;
}

/**
 * Group of sessions from a single project directory.
 */
export interface SessionGroup {
  /** Decoded human-readable project path (e.g., "/home/cal/code/myproject") */
  projectPath: string;
  /** Short display path with home dir replaced by ~ (e.g., "~/code/myproject") */
  displayPath: string;
  /** Proximity tier relative to the current workspace */
  proximity: 'current' | 'related' | 'other';
  /** Sessions in this project, sorted by modification time (most recent first) */
  sessions: SessionInfo[];
}

/**
 * Quota data for a single time window (5-hour or 7-day).
 */
export interface QuotaWindow {
  /** Utilization percentage (0-100) */
  utilization: number;
  /** ISO timestamp when the quota resets */
  resetsAt: string;
  /** True when the plan has no such window (Claude Ultra has no five-hour limit) */
  absent?: boolean;
  /** Window length in milliseconds when the provider reports it */
  windowMs?: number;
}

/**
 * Complete quota state for a Claude subscription (or Codex / z.ai limits).
 */
export interface QuotaState {
  /** 5-hour rolling quota */
  fiveHour: QuotaWindow;
  /** 7-day rolling quota */
  sevenDay: QuotaWindow;
  /** Whether quota data is available (false if no token or API key mode) */
  available: boolean;
  /** Error message if quota fetch failed */
  error?: string;
  /** Machine-readable failure classification for unavailable states */
  failureKind?: 'auth' | 'network' | 'rate_limit' | 'server' | 'unknown';
  /** HTTP status code for unavailable API responses */
  httpStatus?: number;
  /** Retry delay in milliseconds when rate-limited */
  retryAfterMs?: number;
  /** Projected 5-hour utilization at reset time (percentage) */
  projectedFiveHour?: number;
  /** Projected 7-day utilization at reset time (percentage) */
  projectedSevenDay?: number;
  /** Provider that produced this quota sample */
  providerId?: 'claude-code' | 'codex' | 'zai' | 'gemini' | 'antigravity';
  /** Source of the sample */
  source?: 'api' | 'session' | 'cache' | 'statusline';
  /** Milliseconds between `capturedAt` and the read, when read from a snapshot. */
  ageMs?: number;
  /** Freshness tier derived from `ageMs` (see sidekick-shared `classifyQuotaFreshness`). */
  freshness?: 'fresh' | 'aging' | 'stale';
  /** When the sample was captured */
  capturedAt?: string;
  /** Whether the sample is cached rather than live */
  stale?: boolean;
  /** Provider-specific display label for the first window */
  fiveHourLabel?: string;
  /** Provider-specific display label for the second window */
  sevenDayLabel?: string;
  /** Optional display label for the active account/profile */
  accountLabel?: string;
  /** Optional secondary identity detail */
  accountDetail?: string;
  /** Codex reset credits available for rate-limit resets */
  resetCredits?: CodexResetCreditsSnapshot;
  /** Subscription plan type and display name, e.g. `max` / `Ultra` */
  planType?: string;
  planLabel?: string;
  /** Every usage meter the provider reported (see sidekick-shared `extraQuotaRows`) */
  limits?: QuotaLimitRow[];
  /** Claude extra-usage (usage credits) spend */
  extraUsage?: QuotaExtraUsage;
}

export interface QuotaFailureDisplay {
  severity: 'info' | 'warning' | 'error';
  title: string;
  message: string;
  detail?: string;
  alertKey: string;
}

/**
 * Per-day cell in the quota-history heatmap.
 */
export interface QuotaHistoryDailyCell {
  /** UTC date string (YYYY-MM-DD) */
  date: string;
  /** Max observed utilization across the day, 0-100. The larger of fiveHour/sevenDay. */
  utilization: number;
  /** True if any sample on that day reported `available: false`. */
  unavailable: boolean;
  /** Number of samples observed that day. */
  samples: number;
}

/**
 * Heatmap payload pushed from the extension to the dashboard webview.
 */
export interface QuotaHistoryPayload {
  /** Window in weeks (e.g. 13). */
  weeks: number;
  /** Per-runtime-provider cells; either may be absent if no data exists. */
  providers: {
    claude?: { cells: QuotaHistoryDailyCell[] };
    codex?: { cells: QuotaHistoryDailyCell[] };
    gemini?: { cells: QuotaHistoryDailyCell[] };
    antigravity?: { cells: QuotaHistoryDailyCell[] };
    zai?: { cells: QuotaHistoryDailyCell[] };
  };
  /** ISO timestamp when the payload was generated. */
  generatedAt: string;
}

/**
 * Messages from extension to webview.
 *
 * These messages update the dashboard UI with session data.
 */
/**
 * The `updateStats` payload: the dashboard state minus the timeline, which
 * travels only through `updateTimeline` (the webview's stats handler never
 * read it, and it is the largest part of the state).
 */
export type DashboardStatsPayload = Omit<DashboardState, 'timeline'>;

export interface SessionAvailability {
  status: 'active' | 'paused' | 'empty' | 'unavailable';
  /**
   * With `active`: whether the attached session is live (its file changed
   * recently) or a past session being viewed. Absent means live.
   */
  live?: boolean;
  providerName: string;
  workspacePath: string | null;
  sessionDirectory: string | null;
  message?: string;
}

export type DashboardMessage =
  | { type: 'updateStats'; state: DashboardStatsPayload }
  /**
   * The VS Code color theme changed. CSS-styled elements re-theme on their
   * own — VS Code rewrites the `--vscode-*` variables live — but Chart.js
   * bakes colors into the canvas and has to re-resolve them.
   */
  | { type: 'themeChanged' }
  | {
      type: 'updateBurnRate';
      burnRate: number;
      sessionStartTime: string | null;
      /** Newest event in the session; Duration stops at it once the session goes idle. */
      lastActivityTime?: string | null;
    }
  | { type: 'updateToolAnalytics'; analytics: ToolAnalyticsDisplay[] }
  /** `search` marks the uncapped reply to a timeline search, not a live push. */
  | { type: 'updateTimeline'; events: TimelineEventDisplay[]; search?: boolean }
  | { type: 'sessionStart'; sessionPath: string }
  | { type: 'sessionEnd' }
  | {
      type: 'updateSessionProvider';
      providerId: 'claude-code' | 'opencode' | 'codex' | 'gemini' | 'antigravity';
      displayName: string;
    }
  | {
      type: 'updateSessionList';
      groups: SessionGroup[];
      isPinned: boolean;
      isUsingCustomPath?: boolean;
      customPathDisplay?: string | null;
    }
  | { type: 'accountQuota'; report?: import('sidekick-shared').AccountQuotaReport }
  | { type: 'updateQuota'; quota: QuotaState; quotaFailure?: QuotaFailureDisplay }
  | {
      type: 'updateQuotaMap';
      quotas: Partial<
        Record<
          'claude-code' | 'codex' | 'zai' | 'gemini' | 'antigravity',
          { quota: QuotaState; quotaFailure?: QuotaFailureDisplay }
        >
      >;
    }
  | { type: 'updateQuotaHistory'; payload: QuotaHistoryPayload }
  | {
      type: 'updateBillingBlock';
      block: BillingBlock | null;
      official: BillingBlockOfficialSample | null;
    }
  | { type: 'updateHistoricalData'; data: HistoricalSummary }
  | { type: 'historicalDataLoading'; loading: boolean }
  | { type: 'updateHealth'; data: DashboardHealthPayload }
  | { type: 'healthLoading'; loading: boolean }
  /** The Health checks failed to run; the tab shows the reason and a Retry. */
  | { type: 'healthError'; message: string }
  /** Activate a dashboard tab (the doctor command focuses Health). */
  | { type: 'showTab'; tab: DashboardTab }
  | { type: 'updateLatency'; latency: LatencyDisplay }
  | { type: 'showSuggestions'; suggestions: ClaudeMdSuggestionDisplay[] }
  | { type: 'suggestionsLoading'; loading: boolean }
  | { type: 'suggestionsError'; error: string }
  | { type: 'updateSessionSummary'; summary: SessionSummaryData }
  | { type: 'updateTaskPerformance'; data: TaskPerformanceData }
  | { type: 'updateCacheEffectiveness'; data: CacheEffectivenessData }
  | { type: 'updateRecoveryPatterns'; data: RecoveryPatternData }
  | { type: 'updateAdvancedBurnRate'; data: AdvancedBurnRateData }
  | { type: 'updateToolEfficiency'; data: ToolEfficiencyData[] }
  | { type: 'sessionNarrative'; narrative: string }
  | { type: 'narrativeLoading'; loading: boolean }
  | { type: 'narrativeError'; error: string }
  | { type: 'updateCompactions'; compactions: CompactionEventDisplay[] }
  | { type: 'updateContextAttribution'; attribution: ContextAttributionDisplay[] }
  | { type: 'sessionsLoading'; loading: boolean }
  | { type: 'updateSessionAvailability'; availability: SessionAvailability }
  | { type: 'notification'; title: string; body: string; severity: 'info' | 'warning' | 'error' }
  | { type: 'toolCallDetails'; toolName: string; calls: ToolCallDetailDisplay[] }
  | { type: 'syncEventLogState'; enabled: boolean }
  | { type: 'updateDecisions'; decisions: DecisionEntryDisplay[]; totalCount: number }
  | { type: 'updateContextHealth'; score: number; compactionCount: number }
  | { type: 'updateTruncations'; count: number; byTool: Array<{ tool: string; count: number }> }
  | { type: 'updateTurnAttributions'; turns: TurnAttributionDisplay[] }
  | { type: 'updateContextWaterfall'; waterfall: ContextWaterfallDisplay }
  | {
      type: 'updateNotificationHistory';
      notifications: NotificationHistoryDisplay[];
      unreadCount: number;
    }
  | { type: 'updatePhrase'; phrase: string }
  | { type: 'updateEmptyPhrase'; phrase: string }
  | { type: 'updatePlan'; plan: PlanDisplay | null }
  | { type: 'updatePlanHistory'; history: PlanHistoryDisplay }
  | { type: 'updateAnalytics'; analytics: AnalyticsDisplay }
  | { type: 'updateProviderStatus'; display: ProviderStatusDisplay }
  | { type: 'updateOpenAIStatus'; display: ProviderStatusDisplay }
  | { type: 'updatePeakHours'; status: PeakHoursState | null };

/**
 * Plan history analytics display data.
 */
export interface PlanHistoryDisplay {
  totalPlans: number;
  completedPlans: number;
  failedPlans: number;
  avgCompletionRate: number;
  avgDurationMs: number;
  avgStepsPerPlan: number;
  avgTokensPerPlan: number;
  avgCostPerPlan: number;
  recentPlans: Array<{
    title: string;
    status: string;
    completionRate: number;
    createdAt: string;
    source: string;
    stepCount: number;
  }>;
}

/**
 * Plan display data sent to the dashboard webview.
 */
export interface PlanStepDisplay {
  id: string;
  description: string;
  status: string;
  phase?: string;
  complexity?: 'low' | 'medium' | 'high';
  durationMs?: number;
  tokensUsed?: number;
  toolCalls?: number;
  errorMessage?: string;
}

export interface PlanDisplay {
  title: string;
  active: boolean;
  completionRate: number;
  totalDurationMs?: number;
  steps: PlanStepDisplay[];
  rawMarkdown?: string;
}

/**
 * Messages from webview to extension.
 *
 * These messages are sent by the webview to request data or signal state.
 */
export type DashboardWebviewMessage =
  | { type: 'readAccountQuota'; refresh: boolean; model: string }
  /**
   * An uncaught error inside the webview. Routed to the extension log rather
   * than rendered into the session list, where it read as product copy.
   */
  | { type: 'webviewError'; message: string; line?: number }
  | { type: 'webviewReady' }
  | { type: 'selectSession'; sessionPath: string }
  | { type: 'setSessionProvider'; providerId: 'claude-code' | 'opencode' | 'codex' }
  | { type: 'refreshSessions' }
  | { type: 'resumeMonitoring' }
  | { type: 'runDoctor' }
  | { type: 'togglePin' }
  | { type: 'browseSessionFolders' }
  | { type: 'clearCustomPath' }
  | {
      type: 'requestHistoricalData';
      range: HistoricalRange;
      metric: string;
      series?: HistoricalSeries;
      project?: string | null;
    }
  | { type: 'drillDown'; timestamp: string; currentRange: string }
  | { type: 'drillUp' }
  | { type: 'importHistoricalData' }
  | { type: 'analyzeSession' }
  | { type: 'copySuggestion'; text: string }
  | { type: 'openInstructionFile' }
  | { type: 'generateNarrative' }
  | { type: 'requestSessionSummary' }
  | { type: 'requestHealth' }
  | { type: 'searchTimeline'; query: string }
  | { type: 'requestToolCallDetails'; toolName: string }
  | { type: 'toggleEventLog'; enabled: boolean }
  | { type: 'searchDecisions'; query: string }
  | { type: 'generateHandoff' }
  | { type: 'requestNotificationHistory' }
  | { type: 'markNotificationRead'; id: string }
  | { type: 'markAllNotificationsRead' }
  | { type: 'clearNotificationHistory' }
  | { type: 'openCliDashboard' }
  | { type: 'openExternal'; url: string };

/**
 * Model usage breakdown entry.
 *
 * Tracks usage statistics for a specific Claude model.
 */
export interface ModelBreakdownEntry {
  /** Model identifier (e.g., "claude-opus-4-20250514", "gpt-5.4") */
  model: string;

  /** Number of API calls to this model */
  calls: number;

  /** Total tokens used by this model */
  tokens: number;

  /** USD cost for the priced portion. `0` when `priced === false`. */
  cost: number;

  /**
   * `false` when no pricing was known for this model (cost is 0 and the UI
   * should render "—" instead of "$0"). Defaults to `true` for legacy data.
   */
  priced?: boolean;
}

/**
 * Tool analytics formatted for display.
 */
export interface ToolAnalyticsDisplay {
  /** Tool name */
  name: string;
  /** Total calls (success + failure) */
  totalCalls: number;
  /** Success rate as percentage (0-100) */
  successRate: number;
  /** Average duration in milliseconds */
  avgDuration: number;
  /** Currently pending calls */
  pendingCount: number;
}

/**
 * Timeline event formatted for display.
 */
export interface TimelineEventDisplay {
  /** Event type for icon selection */
  type: 'user_prompt' | 'tool_call' | 'tool_result' | 'error' | 'assistant_response' | 'compaction';
  /** Formatted time (e.g., "2:34 PM") */
  time: string;
  /** Event description */
  description: string;
  /** Whether this is an error event */
  isError?: boolean;
  /** Full text for expandable content (when truncated) */
  fullText?: string;
  /** Noise classification for filtering */
  noiseLevel?: 'user' | 'ai' | 'system' | 'noise';
  /** Whether this event is from a sidechain */
  isSidechain?: boolean;
  /** Context before compaction (for compaction events) */
  contextBefore?: number;
  /** Context after compaction (for compaction events) */
  contextAfter?: number;
  /** Tokens reclaimed by compaction */
  tokensReclaimed?: number;
}

/**
 * Compaction event formatted for display.
 */
export interface CompactionEventDisplay {
  /** Formatted time */
  time: string;
  /** Context before compaction (tokens) */
  contextBefore: number;
  /** Context after compaction (tokens) */
  contextAfter: number;
  /** Tokens reclaimed */
  tokensReclaimed: number;
  /** Percentage of context reclaimed */
  reclaimedPercent: number;
  source: 'reported' | 'heuristic';
  reestablishmentCostUsd: number | null;
}

/**
 * Context attribution breakdown for display.
 */
export interface ContextAttributionDisplay {
  /** Category label */
  category: string;
  /** Token count */
  tokens: number;
  /** Percentage of total context */
  percent: number;
  /** CSS color for chart rendering */
  color: string;
}

/**
 * Data point for historical time-series display.
 */
export interface HistoricalDataPoint {
  /** Timestamp for this data point (ISO string or label like "2024-01-15") */
  timestamp: string;

  /** Display label for the x-axis */
  label: string;

  /** Input tokens for this period */
  inputTokens: number;

  /** Output tokens for this period */
  outputTokens: number;

  /** Cache write tokens for this period */
  cacheWriteTokens: number;

  /** Cache read tokens for this period */
  cacheReadTokens: number;

  /** Total estimated cost in USD */
  totalCost: number;

  /** Number of messages (API calls) */
  messageCount: number;

  /** Number of sessions in this period */
  sessionCount: number;

  /**
   * Per-series values for this point (model id or tool name → usage), present
   * when the summary was requested with a `model` or `tool` series and the
   * source records carry a breakdown. Hourly buckets have none.
   */
  breakdown?: Record<string, HistoricalBreakdownValue>;
}

/** One series' share of a data point. Tool series carry calls only. */
export interface HistoricalBreakdownValue {
  tokens: number;
  cost: number;
  calls: number;
}

export type HistoricalRange = 'today' | 'week' | 'month' | 'all';
export type HistoricalSeries = 'total' | 'model' | 'tool';

/**
 * Historical data summary for a time range.
 */
export interface HistoricalSummary {
  /** Time range type */
  range: HistoricalRange;

  /** Granularity of data points */
  granularity: 'hourly' | 'daily' | 'monthly';

  /** Data points for the range */
  dataPoints: HistoricalDataPoint[];

  /** Series the points were split by (default `total`). */
  series?: HistoricalSeries;

  /** Breakdown keys across all points, largest first, when `series` is not `total`. */
  seriesKeys?: string[];

  /** Distinct workspace paths seen in the durable session records (for the project filter). */
  projects?: string[];

  /** Project filter applied, if any. Filtered summaries aggregate the last 500 session records. */
  project?: string | null;

  /** The same range one period earlier (yesterday, the previous 7 days, the previous month); empty for `all`. */
  previousPeriod?: HistoricalDataPoint[];

  /**
   * For a period still in progress (today, the current month): how many of
   * its slots have elapsed. The tile deltas compare against that many slots
   * of `previousPeriod`, not all of it. Absent when the whole period compares.
   */
  comparableSlots?: number;

  /** Aggregated totals for the range */
  totals: {
    inputTokens: number;
    outputTokens: number;
    totalCost: number;
    messageCount: number;
    sessionCount: number;
  };

  /**
   * Models in the range recorded without (complete) pricing; `totals.totalCost`
   * covers only the priced part. Absent when every model was priced.
   */
  unpricedModelIds?: string[];
  /**
   * Whether any history exists at all (outside this range too), so an empty
   * range says "no activity" instead of offering an import.
   */
  hasAnyHistory?: boolean;
  /**
   * Set when this summary is a drill-down (a month's days or a day's hours):
   * how deep the drill stack is and the breadcrumb label. Absent at the top level.
   */
  drill?: { depth: number; label: string } | null;
  qualityTrend?: import('sidekick-shared').QualityTrend;
  latestQuality?: {
    score: number;
    factors: import('./historicalData').SessionHistoryRecord['qualityFactors'];
  } | null;
}

/**
 * CLAUDE.md suggestion formatted for display.
 *
 * Contains a single suggestion for improving CLAUDE.md based on
 * session analysis.
 */
export interface ClaudeMdSuggestionDisplay {
  /** Short descriptive title */
  title: string;

  /** What was observed in the session that led to this suggestion */
  observed: string;

  /** The exact text to add to CLAUDE.md */
  suggestion: string;

  /** Why this suggestion would help */
  reasoning: string;
}

/**
 * Response latency metrics formatted for display.
 *
 * Human-readable latency values for the dashboard UI.
 */
export interface LatencyDisplay {
  /** Average first token latency (e.g., "2.3s") */
  avgFirstToken: string;

  /** Maximum first token latency (e.g., "4.2s") */
  maxFirstToken: string;

  /** Most recent first token latency (e.g., "1.8s") */
  lastFirstToken: string;

  /** Average total response time (e.g., "5.1s") */
  avgTotal: string;

  /** Number of completed request-response cycles */
  cycleCount: number;

  /** Whether any latency data is available */
  hasData: boolean;
}

/**
 * Dashboard state structure.
 *
 * Represents the complete state of the session analytics dashboard,
 * including token usage, costs, and model breakdown.
 */
export interface DashboardState {
  /** Total input tokens consumed */
  totalInputTokens: number;

  /** Total output tokens generated */
  totalOutputTokens: number;

  /** Total cache write tokens (1.25x input cost) */
  totalCacheWriteTokens: number;

  /** Total cache read tokens (0.1x input cost) */
  totalCacheReadTokens: number;

  /** Total estimated cost in USD */
  totalCost: number;

  /**
   * Tokens the session's subagents used in their own transcripts (every
   * bucket, cache included). The session total is the main-thread total
   * (`summarizeTokens` of the four buckets above) plus `total`. Refreshed on a
   * throttle, not per event; null when the session has no subagents.
   */
  subagentTokens?: { count: number; total: number } | null;

  /** Context window usage percentage (0-100) */
  contextUsagePercent: number;

  /** Per-model usage breakdown */
  modelBreakdown: ModelBreakdownEntry[];

  /** Whether a Claude Code session is currently active */
  sessionActive: boolean;

  /** ISO 8601 timestamp of last update */
  lastUpdated: string;

  /** Tool analytics for display */
  toolAnalytics: ToolAnalyticsDisplay[];

  /** Recent timeline events for display */
  timeline: TimelineEventDisplay[];

  /** Error details by type (with messages for foldable display) */
  errorDetails: { type: string; count: number; messages: string[] }[];

  /** Summary of file changes (additions/deletions) across all Write/Edit operations */
  fileChangeSummary?: {
    /** Number of unique files modified */
    totalFilesChanged: number;
    /** Total lines added */
    totalAdditions: number;
    /** Total lines deleted */
    totalDeletions: number;
    /** Session cost divided by additions + deletions. */
    costPerChangedLine: number | null;
  };

  /** Response latency metrics for display */
  latencyDisplay?: LatencyDisplay;

  /** Compaction events for display */
  compactions?: CompactionEventDisplay[];

  /** Context token attribution breakdown */
  contextAttribution?: ContextAttributionDisplay[];

  /** Current permission mode (default, acceptEdits, bypassPermissions, plan) */
  permissionMode?: string;

  /** Context window size history per turn for timeline visualization */
  contextTimeline?: Array<{ timestamp: string; inputTokens: number; turnIndex: number }>;

  /**
   * Model IDs seen this session with no known pricing. Surfaced as a
   * "N model(s) unpriced" footer under the model breakdown table.
   */
  unpricedModelIds?: string[];
}

/**
 * Individual tool call formatted for drill-down display.
 */
export interface ToolCallDetailDisplay {
  /** Formatted time */
  time: string;
  /** Tool context description */
  description: string;
  /** Duration in human-readable format */
  duration: string;
  /** Whether this call was an error */
  isError: boolean;
  /** Error message if applicable */
  errorMessage?: string;
}

/**
 * Timeline filter state for noise filtering.
 */
export interface TimelineFilterState {
  /** Show user messages */
  showUser: boolean;
  /** Show AI/assistant messages */
  showAi: boolean;
  /** Show system/noise messages */
  showSystem: boolean;
  /** Show sidechain events */
  showSidechain: boolean;
}

/**
 * Per-turn attribution data formatted for display.
 */
export interface TurnAttributionDisplay {
  /** Turn index within the session */
  turnIndex: number;
  /** Formatted time string */
  time: string;
  /** Message role */
  role: 'user' | 'assistant';
  /** Input tokens for this turn */
  inputTokens: number;
  /** Output tokens for this turn */
  outputTokens: number;
  /** Per-category breakdown for chart rendering */
  categories: ContextAttributionDisplay[];
}

/**
 * Context waterfall chart data for display.
 */
export interface ContextWaterfallDisplay {
  /** Context size data points over time */
  points: Array<{ time: string; tokens: number; turnIndex: number }>;
  /** Compaction event markers */
  compactions: Array<{ time: string; before: number; after: number }>;
}

/**
 * Notification history entry formatted for display.
 */
export interface NotificationHistoryDisplay {
  /** Unique notification ID */
  id: string;
  /** Trigger that fired this notification */
  triggerId: string;
  /** Human-readable trigger name */
  triggerName: string;
  /** Notification severity */
  severity: 'info' | 'warning' | 'error';
  /** Notification title */
  title: string;
  /** Notification body */
  body: string;
  /** Formatted time string */
  time: string;
  /** Whether this notification has been read */
  isRead: boolean;
}

/**
 * Analytics display data from Gonzo/Lazyjournal integration.
 * Includes tool frequency, event patterns, and activity heatmap.
 */
export interface AnalyticsDisplay {
  toolFrequency: Array<{ name: string; count: number }>;
  wordFrequency: Array<{ name: string; count: number }>;
  patterns: Array<{ template: string; count: number; examples: string[] }>;
  heatmapBuckets: Array<{ timestamp: string; count: number }>;
}

/** Session-list flags embedded for the dashboard's first paint. */
export interface DashboardInitSession {
  /** Null until `updateSessionList` arrives after `webviewReady`. */
  groups: SessionGroup[] | null;
  isPinned: boolean;
  isUsingCustomPath: boolean;
  customPathDisplay: string | null;
  providerId: string;
  providerName: string;
}

/**
 * Initial data the extension embeds in the dashboard document as JSON
 * (`<script type="application/json">`), read by the webview bundle on load.
 */
export interface DashboardInit {
  session: DashboardInitSession;
  changelog: ChangelogEntry[];
  /** Attribution label → CSS variable name, for chart colours. */
  attributionVars: Record<string, string>;
}

export type DashboardTab = 'session' | 'summary' | 'history' | 'health';

/** The Health tab's data: the shared doctor report plus live provider diagnostics and failing tools. */
export interface DashboardHealthPayload {
  report: HealthReport;
  /** Diagnostics the session providers emitted while being probed for this request. */
  providerDiagnostics: SessionProviderDiagnostic[];
  /** The 7-day and 30-day failing-tool windows merged with a trend (mergeFailingToolWindows). */
  failingTools: FailingToolTrendRow[];
  /** The pricing basis behind cost estimates and custom pricing, described on the host. */
  pricing?: PricingHealthLine[];
}
