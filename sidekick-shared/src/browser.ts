/**
 * Browser / webview entry.
 *
 * Pure, synchronous, filesystem-free helpers. Safe to bundle for browser
 * runtimes (VS Code webviews, web apps, etc.). Does NOT pull in node:fs,
 * node:path, or any Node-only module.
 *
 * For pricing hydration (LiteLLM catalog refresh), use `sidekick-shared/node`.
 */

export {
  getModelContextWindowSize,
  resolveModelContextWindow,
  DEFAULT_CONTEXT_WINDOW,
} from './modelContext';
export type {
  ModelCatalogMatch,
  ModelContextWindowProvenance,
  ModelContextWindowSource,
  ResolvedModelContextWindow,
} from './modelContext';
export {
  normalizeProviderUsage,
  extractNormalizedUsage,
  calculateNormalizedUsageCost,
} from './usageNormalization';
export type {
  UsageProvider,
  UsageSemantics,
  UsageNormalizationProvenance,
  ProviderUsageInput,
  AnthropicUsageInput,
  OpenAIUsageInput,
  SidekickUsageInput,
  NormalizedUsage,
  PricingProvenance,
  NormalizedUsageCostInput,
  NormalizedUsageCost,
} from './usageNormalization';
// One-call pricing of raw provider usage objects.
export {
  RAW_USAGE_FORMATS,
  PRICING_PROVENANCES,
  normalizeRawProviderUsage,
  priceProviderUsage,
} from './usageNormalization';
export type {
  RawUsageFormat,
  RawUsageExtras,
  PriceProviderUsageInput,
  ProviderUsagePrice,
} from './usageNormalization';
export {
  formatTokenBreakdown,
  summarizeTokens,
  sumTokenTotals,
  TOKEN_CONTEXT_LABEL,
  TOKEN_MAIN_THREAD_LABEL,
  TOKEN_SESSION_TOTAL_LABEL,
  TOKEN_SUBAGENTS_LABEL,
  TOKEN_TOTAL_LABEL,
} from './tokenSummary';
export type { TokenSummary, TokenTotalsLike } from './tokenSummary';
export { ClaudeUsageDeduper, SYNTHETIC_MODEL } from './usage/claudeUsageDedupe';
export type { ClaudeUsageDedupeBuckets, ClaudeUsageDedupeState } from './usage/claudeUsageDedupe';
export {
  ASCII_CHARS_PER_TOKEN,
  estimateTextTokens,
  estimateSerializedTokens,
} from './tokenEstimation';
export type {
  ExactTokenCounterContext,
  ExactTokenCounter,
  TokenEstimationMethod,
  TokenEstimationConfidence,
  TokenEstimationOptions,
  TokenEstimate,
} from './tokenEstimation';
export { projectSessionTranscript } from './transcript';
export type {
  TranscriptFidelity,
  TranscriptSourceProvenance,
  CanonicalTranscriptBlock,
  CanonicalTranscriptMessage,
  CanonicalToolCall,
  CanonicalTranscriptUsageTotals,
  CanonicalSessionTranscript,
  ProjectSessionTranscriptOptions,
} from './transcript';
export {
  addLocalDays,
  formatDurationMs,
  formatLocalDateKey,
  formatTokenCount,
  parseLocalDateKey,
} from './formatting';
export type { FormatDurationMsOptions, FormatTokenCountOptions } from './formatting';
export { parseMcpToolName } from './parsers/mcpToolName';
export type { McpToolNameParts } from './parsers/mcpToolName';
export {
  buildSessionContextSnapshot,
  calculateSessionContextPressure,
  createSessionContextProjector,
} from './context/sessionContext';

export {
  ACCOUNT_PROVIDER_IDS,
  MODEL_PROVIDER_IDS,
  QUOTA_PROVIDER_IDS,
  RUNTIME_QUOTA_PROVIDER_IDS,
  SESSION_PROVIDER_IDS,
} from './providerIds';
export {
  isAntigravityStatuslineObject,
  parseAntigravityStatuslinePayload,
  quotaFromAntigravityStatuslinePayload,
} from './statusline/antigravityStatuslinePayload';
export type {
  AntigravityStatuslinePayload,
  AntigravityStatuslineQuotaBucket,
  QuotaFromAntigravityStatuslineOptions,
} from './statusline/antigravityStatuslinePayload';
export type {
  AccountProviderId,
  ModelProviderId,
  QuotaProviderId,
  RuntimeQuotaProviderId,
  SessionProviderId,
  /** Same type as `ProviderId` from the package root and `sidekick-shared/node`. */
  SessionProviderId as ProviderId,
} from './providerIds';
export type {
  BuildSessionContextSnapshotOptions,
  SessionContextCapabilities,
  SessionContextLayerBreakdown,
  SessionContextPressure,
  SessionContextProjector,
  SessionContextSnapshot,
  SessionContextSource,
  SessionContextSourceType,
} from './context/sessionContext';

export {
  SUBAGENT_SPAWN_TOOL_NAMES,
  agentsStoppedNoticeFromEvent,
  isAgentsKilledSystemEvent,
  isCodexSubagentSpawnTool,
  isSubagentSpawnTool,
  isTaskNotificationSystemEvent,
  isTaskStatusSystemEvent,
  parseAgentsStoppedNotice,
  parseCodexSpawnLaunch,
  parseSpawnResultAgentId,
  parseTaskNotification,
  taskNotificationFromEvent,
  taskStatusFromAttachment,
  taskStatusFromEvent,
} from './subagentSpawn';
export type {
  AgentsStoppedNotice,
  CodexSpawnLaunch,
  SubagentTaskStatus,
  TaskNotification,
} from './subagentSpawn';
export {
  SUBAGENT_PARENT_IDLE_ENDED_MS,
  SUBAGENT_UNREPORTED_QUIET_MS,
  resolveSubagentDisplayState,
  subagentDisplayLabel,
} from './subagentDisplayState';
export type {
  SubagentDisplayLifecycle,
  SubagentDisplayOptions,
  SubagentDisplayReason,
  SubagentDisplayState,
  SubagentDisplayStateName,
  SubagentDisplayTrace,
} from './subagentDisplayState';
export type { SubagentOutcome, SubagentSettledBy } from './aggregation/types';

export {
  assistantTurnEventsFromSessionEvents,
  extractTurnSubagents,
  isAssistantTurnSubagentTool,
  reasoningSummary,
  segmentAssistantTurn,
} from './turns/assistantTurn';
export type {
  AssistantTurnEvent,
  AssistantTurnEventType,
  AssistantTurnProcess,
  AssistantTurnProcessStep,
  AssistantTurnProjection,
  AssistantTurnSubagent,
  AssistantTurnSubagentStatus,
  AssistantTurnTimelineItem,
  AssistantTurnToolRef,
  ExtractTurnSubagentsOptions,
  ReasoningSummary,
  SegmentAssistantTurnOptions,
} from './turns/assistantTurn';

export {
  parseModelId,
  getModelPricing,
  resolveModelPricing,
  resolvePricingTier,
  getModelInfo,
  calculateCost,
  calculateCostWithPricing,
  calculateCostWithProvenance,
  mergeCostSources,
  shortModelName,
  getModelDisplayInfo,
  compareModelIds,
  sortModelIds,
  formatCost,
  canonicalModelId,
  isMovingModelAlias,
  MOVING_MODEL_ALIASES,
  COST_SOURCES,
  registerModelPricing,
  clearRegisteredModelPricing,
  getPricingCatalogInfo,
  costSourceFromPricingProvenance,
  mergeCostComponents,
} from './modelInfo';

export type {
  ModelPricing,
  ModelPricingTier,
  ResolveModelPricingOptions,
  RegisterModelPricingOptions,
  PricingCatalogInfo,
  PricingCatalogSource,
  CostComponent,
  FormatCostOptions,
  CostTokenUsage,
  CostSource,
  CostProvenanceInput,
  CostWithProvenance,
  ModelProvider,
  ParsedModelId,
  ModelInfo,
  ModelDisplayInfo,
  ModelPricingMatch,
  ModelPricingProvenance,
  ModelPricingSource,
  ResolvedModelPricing,
} from './modelInfo';
export { anthropicRequestTuning, openAiReasoningEffort } from './inferenceTuning';
export type {
  AnthropicRequestBody,
  AnthropicRequestTuning,
  InferenceEffort,
  OpenAiReasoningEffort,
} from './inferenceTuning';

export {
  exportResolvedModelCatalog,
  importResolvedModelCatalog,
  registerModelAlias,
  resolveModelAlias,
  RESOLVED_MODEL_CATALOG_SCHEMA_VERSION,
} from './modelCatalog';
export type {
  ImportResolvedModelCatalogResult,
  ResolvedModelCatalogEntry,
  ResolvedModelCatalogSnapshot,
} from './modelCatalog';
export {
  BILLING_BLOCK_DURATION_MS,
  computeBillingBlocks,
  findActiveBillingBlock,
} from './usage/billingBlocks';
export type {
  BillingBlock,
  BillingBlockInput,
  BillingBlockModelUsage,
  BillingBlockTokens,
  ComputeBillingBlocksOptions,
} from './usage/billingBlocks';
export { bucketUsage, summarizeUsageRows, usageBucketKey, weekKey } from './usage/usageReports';
export type {
  BucketUsageOptions,
  UsageBucketRow,
  UsageGranularity,
  UsageGroupDimension,
  UsageTotals,
} from './usage/usageReports';
export {
  applySessionSummary,
  isFileImported,
  markFileImported,
  removeSessionSummary,
  sessionSummaryFromStats,
} from './historicalStore';
export type { ApplySessionSummaryOptions, SessionSummaryFromStatsOptions } from './historicalStore';
export {
  FAILING_TOOL_TREND_ARROWS,
  failingToolTrend,
  mergeFailingToolWindows,
} from './failingTools';
export type { FailingToolTrend, FailingToolTrendRow, FailingToolWindow } from './failingTools';

export {
  diagnoseProviderFailure,
  PROVIDER_AUTHENTICATION_SOURCES,
  PROVIDER_AUTHENTICATION_STATES,
  PROVIDER_CREDENTIAL_KINDS,
  PROVIDER_FAILURE_CODES,
  PROVIDER_FAILURE_EVIDENCE_SOURCES,
  PROVIDER_RECOVERY_ACTIONS,
  CODEX_ERROR_INFO_KINDS,
  decodeCodexErrorInfo,
} from './providerFailure';
export { parseClaudeAuthStatus, parseCodexLoginStatus } from './authStatus';
export type { AuthStatusState, ParsedClaudeAuthStatus, ParsedCodexLoginStatus } from './authStatus';
export type {
  CodexErrorInfoKind,
  CodexErrorInfoSummary,
  ProviderCredentialKind,
  ProviderAuthenticationEvidence,
  ProviderFailureInput,
  ProviderFailureCode,
  ProviderRecoveryAction,
  ProviderRetryAfter,
  ProviderFailureEvidence,
  ProviderFailureDiagnosis,
} from './providerFailure';

export type {
  ProviderServiceSeverity,
  ProviderServiceComponent,
  ProviderServiceIncident,
  ProviderServiceStatusFailureReason,
  ObservedProviderServiceStatus,
  UnavailableProviderServiceStatus,
  ProviderServiceStatus,
  FetchProviderServiceStatusOptions,
} from './providerServiceStatusTypes';

// Session event and Codex rollout shapes (types only)
export type {
  SessionEvent,
  ClaudeSessionEvent,
  MessageUsage,
  SessionMessage,
  SessionEventBase,
  MessageSessionEvent,
  UserSessionEvent,
  AssistantSessionEvent,
  SummarySessionEvent,
  SystemSessionEvent,
  ToolUseSessionEvent,
  ToolResultSessionEvent,
  TokenUsage,
  ToolCall,
  ToolAnalytics,
  TimelineEvent,
  PendingToolCall,
  TaskStatus as SessionTaskStatus,
  TrackedTask,
  TaskState,
  SubagentStats,
  PendingUserRequest,
  ResponseLatency,
  LatencyStats,
  PlanStep,
  PlanState,
  SessionStats,
  CompactionEvent,
  TruncationEvent,
  ContextAttribution,
  TurnAttribution,
  ContextSizePoint,
  PermissionMode,
  PermissionModeChange,
} from './types/sessionEvent';
export type {
  CodexRolloutLine,
  CodexSessionMeta,
  CodexResponseItem,
  CodexMessageItem,
  CodexContentPart,
  CodexReasoningItem,
  CodexFunctionCallItem,
  CodexFunctionCallOutputItem,
  CodexLocalShellCallItem,
  CodexWebSearchCallItem,
  CodexCustomToolCallItem,
  CodexCustomToolCallOutputItem,
  CodexCompacted,
  CodexTurnContext,
  CodexEventMsg,
  CodexEvent,
  CodexTurnStartedEvent,
  CodexTurnCompleteEvent,
  CodexTaskStartedEvent,
  CodexTaskCompleteEvent,
  CodexTurnAbortedEvent,
  CodexTokenCountEvent,
  CodexTokenUsage,
  CodexRateLimits,
  CodexAgentMessageEvent,
  CodexAgentReasoningEvent,
  CodexUserMessageEvent,
  CodexExecCommandBeginEvent,
  CodexExecCommandEndEvent,
  CodexMcpToolCallBeginEvent,
  CodexMcpToolCallEndEvent,
  CodexErrorEvent,
  CodexContextCompactedEvent,
  CodexPatchAppliedEvent,
  CodexBackgroundEvent,
  CodexGenericEvent,
  CodexDbThread,
  CodexReasoningSummary,
} from './types/codex';
export { isAggregateCodexLimit } from './types/codex';

// Codex rollout parsing (pure: no filesystem access)
export {
  CodexRolloutParser,
  DEFAULT_MAX_TRACKED_TOOL_CALLS,
  extractPatchFilePaths,
  normalizeCodexToolName,
  normalizeCodexToolInput,
  resolveCodexCallUsage,
} from './parsers/codexParser';
export type {
  CodexPendingStats,
  CodexRolloutParserOptions,
  CodexRolloutResumeState,
} from './parsers/codexParser';
export { codexRolloutOrigin, codexSpawnParentFromSource } from './parsers/codexRolloutOrigin';
export type { CodexRolloutOrigin } from './parsers/codexRolloutOrigin';
// Codex inherited-history boundary (0.31)
export {
  codexInheritedHistoryBoundary,
  isCodexInheritedRecord,
} from './parsers/codexInheritedHistory';
export type {
  CodexHistoryBase,
  CodexInheritedHistoryBoundary,
  CodexInheritedHistoryOptions,
  CodexInheritedHistoryProof,
  CodexInheritedHistoryReason,
  CodexInheritedHistoryStatus,
} from './parsers/codexInheritedHistory';
export {
  SUBAGENT_ACTIVITY_BLOCK_TYPE,
  SUBAGENT_ACTIVITY_ORIGIN_KIND,
  describeSubagentActivity,
  isSubagentActivitySystemEvent,
  parseCodexAgentMessageText,
  subagentActivityFromEvent,
} from './subagentActivity';
export type {
  CodexAgentMessageText,
  SubagentActivity,
  SubagentActivityKind,
} from './subagentActivity';
// Codex turn lifecycle events (0.31)
export {
  TURN_LIFECYCLE_BLOCK_TYPE,
  TURN_LIFECYCLE_ORIGIN_KIND,
  describeTurnLifecycle,
  isTurnLifecycleSystemEvent,
  turnLifecycleFromEvent,
} from './turnLifecycle';
export type { TurnLifecycle, TurnLifecycleKind } from './turnLifecycle';

// Hook runs and pushed memory files as content-free system events (0.32)
export {
  HOOK_ACTIVITY_BLOCK_TYPE,
  HOOK_ACTIVITY_ORIGIN_KIND,
  describeHookActivity,
  hookActivityFromAttachment,
  hookActivityFromEvent,
  hookProgramName,
  isHookActivitySystemEvent,
} from './hookActivity';
export type { HookActivity, HookActivityOutcome } from './hookActivity';
export {
  MEMORY_ATTACHMENT_BLOCK_TYPE,
  MEMORY_ATTACHMENT_ORIGIN_KIND,
  describeMemoryAttachment,
  isMemoryAttachmentSystemEvent,
  memoryAttachmentFromAttachment,
  memoryAttachmentFromEvent,
} from './memoryAttachment';
export type { MemoryAttachment } from './memoryAttachment';
// Turn state: working / waiting / idle / ended (0.31)
export {
  DEFAULT_TURN_STATE_IDLE_MS,
  DEFAULT_TURN_STATE_STALE_MS,
  TURN_STATE_REPLY_GRACE_MS,
  classifyTurnState,
  createTurnStateTracker,
} from './turnState';
export type {
  TurnState,
  TurnStateOptions,
  TurnStateReason,
  TurnStateResult,
  TurnStateSnapshot,
  TurnStateTracker,
} from './turnState';

export {
  HUMAN_CLAUDE_ENTRYPOINTS,
  HUMAN_CODEX_SOURCES,
  humanPromptText,
  isHumanPrompt,
  isInjectedPromptText,
} from './humanPrompt';
export type { HumanPromptProvider } from './humanPrompt';
// Prompt-ordinal scheme (0.31)
export { PROMPT_ORDINAL_SCHEME_VERSION } from './promptOrdinalScheme';

export { renderHandoffUrlTemplate } from './handoffUrl';
export type { HandoffUrlIdentifiers } from './handoffUrl';

// Tool categories across providers
export { classifyTool, TOOL_CATEGORIES } from './toolCategory';
export type { ClassifyToolOptions, ToolCategory } from './toolCategory';

// Quota window helpers (pure; safe for webviews)
export {
  claudePlanLabel,
  extraQuotaRows,
  formatExtraUsage,
  formatExtraUsageSpendLimit,
  formatUsageCreditBalance,
  quotaWindowApplies,
  quotaWindowHasData,
  quotaWindowLabel,
  quotaWindowShortLabel,
} from './quota';
export type { AccountQuotaReport } from './accountQuota';
export type { ComparisonWindow } from './quotaComparison';
export type { QuotaExtraUsage, QuotaLimitRow, QuotaWindow } from './quota';

// Activity map (0.32): pure records, reducer, insights and renderers
export {
  ACTIVITY_CSS_VAR_PREFIX,
  ACTIVITY_DARK_PALETTE,
  ACTIVITY_LABEL_KEYS,
  ACTIVITY_LIGHT_PALETTE,
  ACTIVITY_PALETTE_ROLES,
  ACTIVITY_SCHEMA_VERSION,
  ACTIVITY_STATIONS,
  DEFAULT_ACTIVITY_STRINGS,
  activityHostLabel,
  activityMapStyles,
  activityPathLabel,
  applyActivityRecord,
  applyActivityRecords,
  buildActivitySnapshot,
  classifyActivityShell,
  classifyActivityTool,
  cleanActivityLabel,
  cloneActivityState,
  createActivityRecorder,
  createActivityState,
  createActivityTimeline,
  describeActivityInsights,
  describeActivityNow,
  describeActivityPattern,
  exportActivity,
  foldActivityFeed,
  isActivityStationId,
  layoutActivityMapText,
  listActivityCssVariables,
  normalizeActivityRecords,
  renderActivityMapSvg,
  resolveActivityStrings,
  restoreActivityState,
  snapshotActivity,
  summarizeActivity,
} from './activity';
export type {
  ActivityAgentSnapshot,
  ActivityAlternationPattern,
  ActivityClassification,
  ActivityClassifyOptions,
  ActivityCompactionRecord,
  ActivityContextObservation,
  ActivityContextRecord,
  ActivityContextSnapshot,
  ActivityContextSource,
  ActivityCssVariable,
  ActivityDeniedBy,
  ActivityEntry,
  ActivityEntryMark,
  ActivityEventSource,
  ActivityExport,
  ActivityFeedOptions,
  ActivityFeedRow,
  ActivityHint,
  ActivityHookOutcome,
  ActivityHookRecord,
  ActivityInboundRecord,
  ActivityInsights,
  ActivityLabelCount,
  ActivityLabelKey,
  ActivityLabelMode,
  ActivityLayout,
  ActivityMarker,
  ActivityMarkerKind,
  ActivityMemoryOptions,
  ActivityMemoryPushedRecord,
  ActivityMemoryVia,
  ActivityModelSnapshot,
  ActivityMotion,
  ActivityOrigin,
  ActivityOutcome,
  ActivityPalette,
  ActivityPaletteRole,
  ActivityPattern,
  ActivityPromptRecord,
  ActivityRecord,
  ActivityRecordBase,
  ActivityRecordBatch,
  ActivityRecordKind,
  ActivityRecorder,
  ActivityRecorderOptions,
  ActivityRecorderState,
  ActivityRetryStreakPattern,
  ActivityRouteStop,
  ActivitySessionRecord,
  ActivitySlowCall,
  ActivitySnapshot,
  ActivityState,
  ActivityStateOptions,
  ActivityStationId,
  ActivityStationInsight,
  ActivityStationOverrides,
  ActivityStationSnapshot,
  ActivityStepRecord,
  ActivityStrings,
  ActivitySubagentEndRecord,
  ActivitySubagentStartRecord,
  ActivityTextLayout,
  ActivityTextSegment,
  ActivityTheme,
  ActivityTimeline,
  ActivityTimelineOptions,
  ActivityTone,
  ActivityToolEndRecord,
  ActivityToolStartRecord,
  ActivityTotals,
  ActivityTurnEndRecord,
  ActivityTurnOutcome,
  ActivityTurnSnapshot,
  DescribeActivityInsightsOptions,
  DescribeActivityOptions,
  LayoutActivityMapTextOptions,
  RenderActivityMapSvgOptions,
} from './activity';
