/**
 * Public API for sidekick-shared.
 */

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
export { listRecentSessions, readSessionTranscript } from './sessionTranscripts';
export {
  collectPromptHistory,
  isPromptHistorySessionSettled,
  parsePromptHistoryCursor,
  PROMPT_HISTORY_ORDINAL_MAX_RECORD_BYTES,
} from './promptHistory';
export { findToolCallOrigins } from './toolCallOrigins';
export type { FindToolCallOriginsOptions, ToolCallOrigin } from './toolCallOrigins';
export type {
  CollectPromptHistoryOptions,
  PromptHistoryAnswerState,
  PromptHistoryBound,
  PromptHistoryBounds,
  PromptHistoryCursor,
  PromptHistoryCursorSession,
  PromptHistoryEntry,
  PromptHistoryExclusion,
  PromptHistoryMetadataStatus,
  PromptHistoryPendingPrompt,
  PromptHistoryProvider,
  PromptHistoryResult,
  PromptHistoryResumeState,
  PromptHistoryStats,
  PromptHistoryUsage,
} from './promptHistory';
export { collectSessionPromptHistory } from './sessionPromptHistory';
export type {
  CollectSessionPromptHistoryOptions,
  PromptHistorySession,
  PromptHistorySessionPrompt,
  PromptHistorySessionRef,
  SessionPromptHistoryBound,
  SessionPromptHistoryBounds,
  SessionPromptHistoryInclude,
  SessionPromptHistoryResult,
  SessionPromptHistoryStats,
} from './sessionPromptHistory';
export type {
  PromptHistoryReply,
  PromptHistorySignal,
  PromptHistorySignalKind,
} from './sessionPromptSignals';
// Structured tool-error signals (0.31)
export {
  SIGNAL_COMMAND_CHARS,
  SIGNAL_OUTPUT_CHARS,
  SIGNAL_TEXT_CHARS,
} from './sessionPromptSignals';
export type { SessionPromptSignalLimits } from './sessionPromptSignals';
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
export {
  computeSessionFileStats,
  firstUserPrompt,
  providerContextSizeFn,
  readSessionFileStats,
} from './sessionStats';
export { readSessionReportInputs } from './report/sessionReportInputs';
export type { SessionReportInputs } from './report/sessionReportInputs';
export { replayActivity } from './activityReplay';
export type {
  ActivityReplay,
  ActivityReplaySubagent,
  ReplayActivityOptions,
} from './activityReplay';
export { fingerprintString, sessionFingerprintParts } from './sessionFingerprint';
export {
  STATE_FILE_NAME,
  STATE_FILE_SCHEMA_VERSION,
  billingBlockToStateFile,
  getStateFilePath,
  quotaToStateFile,
  readStateFile,
  writeStateFile,
} from './stateFile';
export type {
  SidekickStateFile,
  SidekickStateInput,
  StateFileAccount,
  StateFileBillingBlock,
  StateFileContext,
  StateFileQuota,
  StateFileQuotaWindow,
  StateFileQuotaLimit,
  StateFileSession,
  StateFileWriter,
  WriteStateFileOptions,
} from './stateFile';
export type { ComputeSessionFileStatsOptions, ReadSessionFileStatsOptions } from './sessionStats';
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
export {
  MAX_USAGE_CACHE_FILES,
  USAGE_CACHE_VERSION,
  collectUsageEvents,
  getUsageCacheDir,
  pruneUsageCache,
} from './usage/usageEvents';
export type {
  CollectUsageEventsOptions,
  CollectUsageEventsResult,
  UsageEventRecord,
  UsageSessionRecord,
} from './usage/usageEvents';
export {
  applySessionSummary,
  isFileImported,
  markFileImported,
  removeSessionSummary,
  sessionSummaryFromStats,
} from './historicalStore';
export type { ApplySessionSummaryOptions, SessionSummaryFromStatsOptions } from './historicalStore';
export {
  ACTIVE_SESSION_MTIME_THRESHOLD_MS,
  importSessionHistory,
} from './usage/importSessionHistory';
export type {
  ImportSessionHistoryOptions,
  ImportSessionHistoryResult,
} from './usage/importSessionHistory';
export { bucketUsage, summarizeUsageRows, usageBucketKey, weekKey } from './usage/usageReports';
export type {
  BucketUsageOptions,
  UsageBucketRow,
  UsageGranularity,
  UsageGroupDimension,
  UsageTotals,
} from './usage/usageReports';
export type { ProviderSessionIndex, ListRecentSessionsOptions } from './sessionTranscripts';
export {
  ObservedSessionCollector,
  observedSessionSourceFromProvider,
  fileFingerprint,
  fileFingerprintParts,
} from './observedSessionCollector';
export type {
  KnownObservedSessionFingerprint,
  ObservedSessionChange,
  ObservedSessionChangeBatch,
  ObservedSessionChangeType,
  ObservedSessionReference,
  ObservedSessionFingerprintParts,
  ObservedSessionSourceSubscribeOptions,
  ObservedSessionSubscribeOptions,
  ObservedSessionCollectionSource,
  ProviderObservedSessionCollectionSource,
  ObservedSessionDiagnosticKind,
  ObservedSessionDiagnosticPhase,
  ObservedSessionDiagnosticSeverity,
  ObservedSessionDiagnostic,
  ObservedSessionCollection,
  ObservedSessionCollectorOptions,
  ObservedSessionCollectOptions,
  ObservedSessionDiscoverOptions,
  ObservedSessionDiscoveryStats,
  ObservedSessionDiscoveryTrigger,
  ObservedSessionSourceSignal,
  ObservedSessionSourceListener,
  ObservedSessionResolution,
} from './observedSessionCollector';
export { DirectoryListingCache, splitWatchedPath } from './providers/directoryListingCache';
export type {
  CachedDirectoryListing,
  CachedFileStat,
  DirectoryListingCacheOptions,
  DirectoryListingCounters,
  ListDirectoryOptions,
} from './providers/directoryListingCache';

// Session Event Types (canonical, shared across VS Code extension and CLI)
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

// OpenCode format types
export type {
  OpenCodeSession,
  OpenCodeMessage,
  OpenCodePart,
  OpenCodeTextPart,
  OpenCodeReasoningPart,
  OpenCodeToolInvocationPart,
  OpenCodeCompactionPart,
  OpenCodeDbToolPart,
  OpenCodeStepStartPart,
  OpenCodeStepFinishPart,
  OpenCodePatchPart,
  OpenCodeSubtaskPart,
  OpenCodeAgentPart,
  OpenCodeFilePart,
  OpenCodeRetryPart,
  OpenCodeSnapshotPart,
  OpenCodeProject,
  DbProject as OpenCodeDbProject,
  DbSession as OpenCodeDbSession,
  DbMessage as OpenCodeDbMessage,
  DbPart as OpenCodeDbPart,
} from './types/opencode';

// Codex format types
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

// Persistence types
export type { PersistedTask, TaskPersistenceStore, TaskStatus } from './types/taskPersistence';
export { TASK_PERSISTENCE_SCHEMA_VERSION, normalizeTaskStatus } from './types/taskPersistence';
export type { DecisionEntry, DecisionLogStore, DecisionSource } from './types/decisionLog';
export { DECISION_LOG_SCHEMA_VERSION } from './types/decisionLog';
export type {
  KnowledgeNote,
  KnowledgeNoteStore,
  KnowledgeNoteType,
  KnowledgeNoteSource,
  KnowledgeNoteStatus,
  KnowledgeNoteImportance,
} from './types/knowledgeNote';
export {
  KNOWLEDGE_NOTE_SCHEMA_VERSION,
  IMPORTANCE_DECAY_FACTORS,
  STALENESS_THRESHOLDS,
} from './types/knowledgeNote';
export type {
  HistoricalDataStore,
  DailyData,
  HourlyData,
  MonthlyData,
  AllTimeStats,
  TokenTotals,
  ModelUsageRecord,
  ToolUsageRecord,
  SessionSummary,
  SessionHistoryRecord,
} from './types/historicalData';
export {
  HISTORICAL_DATA_SCHEMA_VERSION,
  HISTORICAL_SESSION_RETENTION_LIMIT,
  createEmptyTokenTotals,
  createEmptyDataStore,
} from './types/historicalData';
export type {
  PersistedPlan,
  PersistedPlanStep,
  PlanHistoryStore,
  PlanStepStatus,
  PlanStatus,
  PlanSource,
  PlanStepComplexity,
} from './types/plan';
export { PLAN_SCHEMA_VERSION, MAX_PLANS_PER_PROJECT } from './types/plan';

// Paths
export {
  CONFIG_DIR_ENV_VAR,
  getConfigDir,
  getConfigDirOverride,
  getDefaultConfigDir,
  setConfigDir,
  getProjectDataPath,
  getGlobalDataPath,
  encodeWorkspacePath,
  getProjectSlug,
  getProjectSlugRaw,
  resolveProjectIdentity,
} from './paths';
export type { ProjectIdentity } from './paths';
export { migrateLegacyProjectStores } from './projectMigration';

// Readers
export { readTasks } from './readers/tasks';
export type { ReadTasksOptions } from './readers/tasks';
export { readDecisions } from './readers/decisions';
export type { ReadDecisionsOptions } from './readers/decisions';
export { readNotes } from './readers/notes';
export type { ReadNotesOptions } from './readers/notes';
export { readHistory } from './readers/history';
export { readLatestHandoff } from './readers/handoff';
export {
  readPlans,
  getLatestPlan,
  writePlans,
  getPlanAnalytics,
  readClaudeCodePlanFiles,
} from './readers/plans';
export type { ReadPlansOptions, PlanAnalytics } from './readers/plans';

// Atomic persistence writers
export {
  atomicWriteJson,
  atomicWriteJsonSync,
  atomicWriteFileSync,
  updateJsonStoreAtomic,
  updateJsonStoreAtomicSync,
  waitForPendingAtomicWrites,
  withFileLockSync,
} from './writers/atomic';
export { addTask, completeTask } from './writers/tasks';
export { addDecision, decisionFingerprint } from './writers/decisions';
export { addNote } from './writers/notes';
export { renderHandoffUrlTemplate } from './handoffUrl';
export type { HandoffUrlIdentifiers } from './handoffUrl';

// Providers
export type {
  ProviderId,
  SessionProvider,
  SessionProviderBase,
  SessionEnumerationCounters,
  ListSessionFilesOptions,
  WatchedSessionFile,
  SessionFileStats,
  SessionFileStatsAvailability,
  SessionFileInfo,
  SearchHit,
  ProjectFolderInfo,
  SessionReader,
  SessionReaderOptions,
  SessionReaderReset,
  SessionProviderOptions,
  ProviderOperationStatus,
  SessionProviderDiagnostic,
  SessionProviderDiagnosticKind,
  SessionProviderDiagnosticPhase,
  SessionProviderDiagnosticSeverity,
  ProviderRuntimeStatus,
} from './providers/types';
export { SESSION_PROVIDER_IDS } from './providers/types';
export { createSessionProviders } from './providers/factory';
export type {
  CreateSessionProvidersOptions,
  CreateSessionProvidersResult,
} from './providers/factory';
export {
  createProviderSessionAdapterV1,
  derivePendingUserRequestV1,
  getObservedActivityReason,
} from './types/observedSessionV1';
export type {
  ObservationProvenanceV1,
  ObservedAgentSessionV1,
  ObservedValueV1,
  PendingUserRequestV1,
  ProviderCapabilitiesV1,
  ProviderSessionAdapterV1,
  ProviderSessionAdapterV1Options,
  SessionEvidenceRefV1,
} from './types/observedSessionV1';
export {
  _resetProviderDetectionCache,
  detectProvider,
  getAllDetectedProviders,
} from './providers/detect';
export { ClaudeCodeProvider } from './providers/claudeCode';
export { OpenCodeProvider, getOpenCodeDataDir } from './providers/openCode';
export { CodexProvider, findCodexRolloutFile } from './providers/codex';
export { walkRolloutFiles, walkRolloutFilesAsync } from './providers/rolloutWalker';
export type { RolloutFileInfo, WalkRolloutFilesOptions } from './providers/rolloutWalker';
export type { CodexProviderOptions, FindCodexRolloutFileOptions } from './providers/codex';
export {
  COMPRESSED_ROLLOUT_SUFFIX,
  isCompressedRolloutPath,
  isZstdDecompressionAvailable,
  readRolloutBuffer,
  readRolloutText,
  resolveRolloutPath,
} from './providers/compressedRollouts';
export type { ReadRolloutOptions } from './providers/compressedRollouts';

// Parsers — JSONL
export { JsonlParser, TRUNCATION_PATTERNS } from './parsers/jsonl';
export type { RawSessionEvent, JsonlParserCallbacks, JsonlParserOptions } from './parsers/jsonl';

// Parsers — OpenCode
export {
  normalizeToolName,
  openCodeRefusalSource,
  normalizeToolInput,
  detectPlanModeFromText,
  convertOpenCodeMessage,
  parseDbMessageData,
  parseDbPartData,
} from './parsers/openCodeParser';

// Parsers — Codex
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
export { readCodexInheritedHistoryBoundary } from './providers/codexRollouts';
export type {
  CodexInheritedHistoryRead,
  ReadCodexInheritedHistoryBoundaryOptions,
} from './providers/codexRollouts';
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

// Parsers — Subagent scanning
export { scanSubagentDir, extractTaskInfo, readAgentMeta } from './parsers/subagentScanner';
export type { AgentMeta } from './parsers/subagentScanner';

// Usage — split-line dedupe, subagent tokens, session totals
export {
  ClaudeUsageDeduper,
  SYNTHETIC_MODEL,
  dedupedRawClaudeUsage,
  normalizeClaudeUsage,
} from './usage/claudeUsageDedupe';
export type { ClaudeUsageDedupeBuckets, ClaudeUsageDedupeState } from './usage/claudeUsageDedupe';
export { addUsageToSubagent } from './usage/subagentUsage';
export {
  collectSessionTokenTotals,
  combineSessionTokenTotals,
  readMainThreadTokenTotals,
  scanSessionSubagents,
  subagentTokenTotals,
} from './sessionTokenTotals';
export type { SessionTokenTotals, SubagentTokenSummary } from './sessionTokenTotals';

// Parsers — Session activity detection
export {
  classifySessionActivity,
  detectSessionActivity,
  refreshSessionActivityState,
  SESSION_ACTIVITY_GRACE_PERIOD_MS,
  SESSION_ACTIVITY_STALENESS_MS,
} from './parsers/sessionActivityDetector';
export type {
  ClassifySessionActivityOptions,
  SessionActivityState,
  SessionActivityResult,
} from './parsers/sessionActivityDetector';

// Parsers — Session path resolution (Claude Code)
export {
  encodeWorkspacePath as encodeClaudeWorkspacePath,
  getSessionDirectory as getClaudeSessionDirectory,
  discoverSessionDirectory,
  findActiveSession as findActiveClaudeSession,
  findAllSessions as findAllClaudeSessions,
  findSessionsInDirectory,
  findSessionFilesWithStats,
  findSubdirectorySessionDirs,
  getMostRecentlyActiveSessionDir,
  decodeEncodedPath,
  getAllProjectFolders as getAllClaudeProjectFolders,
  resolveWorktreeMainRepo,
  discoverWorktreeSiblings,
  findAllSessionsWithWorktrees,
} from './parsers/sessionPathResolver';

// Parsers — Subagent traces
export { scanSubagentTraces } from './parsers/subagentTraceParser';
export type { SubagentTrace, SubagentTraceEvent } from './parsers/subagentTraceParser';

// Parsers — MCP tool names
export { parseMcpToolName } from './parsers/mcpToolName';
export type { McpToolNameParts } from './parsers/mcpToolName';

// Parsers — Codex native history
export { readCodexHistory } from './parsers/codexHistory';
export type { CodexHistoryEntry, ReadCodexHistoryOptions } from './parsers/codexHistory';

// Session previews (bounded, stat-first)
export {
  listSessionPreviews,
  listSessionPreviewsAsync,
  readSessionPreview,
  readSessionPreviewAsync,
} from './sessionPreviews';
export type {
  AsyncSessionPreviewOptions,
  ListSessionPreviewsAsyncOptions,
  ListSessionPreviewsOptions,
  ReadSessionPreviewAsyncOptions,
  ReadSessionPreviewOptions,
  SessionPreview,
  SessionPreviewListResult,
  SessionPreviewReadResult,
} from './sessionPreviews';

// Parsers — Debug log parsing
export {
  parseDebugLog,
  filterByLevel,
  collapseDuplicates,
  discoverDebugLogs,
} from './parsers/debugLogParser';
export type { DebugLogEntry, DebugLogFile, DebugLogLevel } from './parsers/debugLogParser';

// Database wrappers
export { OpenCodeDatabase } from './providers/openCodeDatabase';
export { CodexDatabase, isCodexSubagentThread } from './providers/codexDatabase';
export type { CodexSpawnedThread } from './providers/codexDatabase';

// Search
export { searchSessions } from './search/sessionSearch';
export type { SearchResult, SessionSearchOptions } from './search/sessionSearch';
export { FilterEngine } from './search/advancedFilter';
export type {
  FilterMode,
  FilterState,
  HighlightFormat as FilterHighlightFormat,
} from './search/advancedFilter';

// Context
export { composeContext } from './context/composer';
export type { Fidelity, ContextResult } from './context/composer';
export {
  buildSessionContextSnapshot,
  calculateSessionContextPressure,
  createSessionContextProjector,
  readSessionContextSnapshot,
} from './context/sessionContext';
export type {
  BuildSessionContextSnapshotOptions,
  ReadSessionContextSnapshotOptions,
  SessionContextCapabilities,
  SessionContextLayerBreakdown,
  SessionContextPressure,
  SessionContextProjector,
  SessionContextSnapshot,
  SessionContextSource,
  SessionContextSourceType,
} from './context/sessionContext';

// Subagent spawns (`Agent` / `Task`) and background-task notifications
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

// Assistant turn projection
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

// Plan Extraction
export {
  PlanExtractor,
  parsePlanMarkdown as parsePlanMarkdownShared,
  extractProposedPlan as extractProposedPlanShared,
} from './parsers/planExtractor';
export type { ExtractedPlan, ExtractedPlanStep } from './parsers/planExtractor';

// Changelog Parsing
export { parseChangelog } from './parsers/changelogParser';
export type { ChangelogEntry } from './parsers/changelogParser';

// Watchers
export type {
  FollowEvent,
  FollowEventType,
  SessionWatcher,
  SessionWatcherCallbacks,
} from './watchers/types';
export { createWatcher, resolveSessionPath } from './watchers/factory';
export type { CreateWatcherOptions } from './watchers/factory';
export { toFollowEvents } from './watchers/eventBridge';
export {
  captureJsonlCheckpoint,
  createJsonlTail,
  DEFAULT_JSONL_TAIL_MAX_LINE_BYTES,
  DEFAULT_JSONL_TAIL_READ_BYTES,
  JSONL_TAIL_CHECKPOINT_VERSION,
  JsonlTailSymlinkError,
  verifyJsonlCheckpoint,
} from './watchers/jsonlTail';
export type {
  JsonlCheckpointFileOptions,
  JsonlTail,
  JsonlTailCheckpoint,
  JsonlTailReadResult,
  JsonlTailEntry,
  JsonlTailRewritePolicy,
  JsonlTailBatch,
  JsonlTailLine,
  JsonlTailOptions,
  JsonlTailReset,
  JsonlTailResetReason,
} from './watchers/jsonlTail';
// JSONL tail gaps (0.31)
export type { JsonlTailGap, JsonlTailGapReason } from './watchers/jsonlTail';

// Headless agent output: claude -p stream-json, codex exec --json (0.31)
export {
  createClaudeStreamJsonParser,
  createCodexExecJsonParser,
  DEFAULT_HEADLESS_MAX_LINE_BYTES,
  parseClaudeStreamMessage,
  parseCodexExecEvent,
} from './headless';
export type {
  HeadlessCompactionEvent,
  HeadlessErrorEvent,
  HeadlessEvent,
  HeadlessHookEvent,
  HeadlessParseOptions,
  HeadlessProvider,
  HeadlessResultEvent,
  HeadlessSessionEvent,
  HeadlessStatusEvent,
  HeadlessStreamOptions,
  HeadlessStreamParser,
  HeadlessStreamState,
  HeadlessTextEvent,
  HeadlessTokenUsage,
  HeadlessToolEvent,
  HeadlessToolStatus,
  HeadlessUnknownEvent,
  HeadlessUsageEvent,
} from './headless';

// Formatters
export {
  addLocalDays,
  formatDurationMs,
  formatLocalDateKey,
  formatTokenCount,
  parseLocalDateKey,
} from './formatting';
export type { FormatDurationMsOptions, FormatTokenCountOptions } from './formatting';
export { formatToolSummary } from './formatters/toolSummary';
export {
  isHardNoise,
  isHardNoiseFollowEvent,
  getSoftNoiseReason,
  classifyMessage,
  classifyFollowEvent,
  shouldMergeWithPrevious,
  classifyNoise,
} from './formatters/noiseClassifier';
export type { MessageClassification, NoiseResult } from './formatters/noiseClassifier';
export {
  formatSessionText,
  formatSessionMarkdown,
  formatSessionJson,
} from './formatters/sessionDump';
export type { SessionDumpOptions } from './formatters/sessionDump';
export {
  highlight as highlightEvent,
  clearHighlightCache,
  HIGHLIGHT_CSS,
} from './formatters/eventHighlighter';
export type { HighlightFormat } from './formatters/eventHighlighter';

// Phrases
export { ALL_PHRASES, PHRASE_CATEGORIES, getRandomPhrase } from './phrases';
export type { PhraseCategory } from './phrases';

// Aggregation
export { EventAggregator, parseTodoDependencies } from './aggregation/EventAggregator';
export { SessionMonitor } from './sessionMonitor';
export type { SessionMonitorOptions, SessionMonitorSubscribeOptions } from './sessionMonitor';
export type { SerializedAggregatorState, SubagentEvidence } from './aggregation/EventAggregator';
export {
  saveSnapshot,
  loadSnapshot,
  deleteSnapshot,
  isSnapshotValid,
  pruneSnapshots,
  MAX_SNAPSHOT_FILES,
  getSnapshotPath,
} from './aggregation/snapshot';
export type { SessionSnapshot } from './aggregation/snapshot';
export type {
  EventAggregatorOptions,
  AggregatedCostProvenance,
  AggregatedTokens,
  ModelUsageStats,
  BurnRateInfo,
  SubagentLifecycle,
  SubagentOutcome,
  SubagentSettledBy,
  AggregatedMetrics,
  FrequencyMetric,
  PatternMetric,
  HeatmapBucketMetric,
  ErrorRollup,
  ErrorRollupEntry,
  ErrorBucketMetric,
} from './aggregation/types';
export {
  ERROR_HISTORY_SCHEMA_VERSION,
  MAX_ERROR_HISTORY_SESSIONS,
  appendErrorHistory,
  getTopFailingTools,
  readErrorHistory,
} from './errorHistory';
export type { ErrorHistorySessionRecord, ErrorHistoryStore, TopFailingTool } from './errorHistory';

// Aggregation — analytics engines
export { FrequencyTracker } from './aggregation/FrequencyTracker';
export type { FrequencyEntry, SerializedFrequencyState } from './aggregation/FrequencyTracker';
export { HeatmapTracker } from './aggregation/HeatmapTracker';
export type { HeatmapBucket, SerializedHeatmapState } from './aggregation/HeatmapTracker';
export { PatternExtractor } from './aggregation/PatternExtractor';
export type { PatternCluster, SerializedPatternState } from './aggregation/PatternExtractor';
export { calculateQualityTrend, scoreSessionQuality } from './analytics/qualityScore';
export type {
  QualityFactorContribution,
  QualityFactorId,
  SessionQualityScore,
  QualityTrend,
} from './analytics/qualityScore';
export { calculateCodeImpact } from './analytics/codeImpact';
export type { CodeImpact, ModelCostInput } from './analytics/codeImpact';
export { classifyCostProvenance, describeCostProvenance } from './aggregation/costProvenance';
export type { AggregatedCostProvenanceInput } from './aggregation/costProvenance';
export { calculateCompactionLedger, formatCompactionLedger } from './analytics/compactionLedger';
export type { CompactionLedger } from './analytics/compactionLedger';

// Report — HTML session report generation
export {
  generateHtmlReport,
  parseTranscript,
  parseTranscriptFromEvents,
  openInBrowser,
} from './report';
export type { TranscriptContentBlock, TranscriptEntry, HtmlReportOptions } from './report';

// Credential I/O (platform-aware: Keychain on macOS, file on Linux/Windows)
export {
  readActiveCredentials,
  readClaudeCredentialStore,
  writeActiveCredentials,
  deleteStoredCredentials,
  ClaudeCredentialWriteError,
  SIDEKICK_KEYCHAIN_COMMENT_PREFIX,
} from './credentialIO';
export type { ClaudeCredentialStoreRead, ClaudeCredentialStoreSource } from './credentialIO';
export { decideLiveClaudeWrite } from './claudeLiveGuard';
export type {
  LiveClaudeStoreState,
  LiveClaudeWriteDecision,
  LiveClaudeWriteIntent,
  LiveClaudeWriteRefusal,
  LiveClaudeWriteRequest,
} from './claudeLiveGuard';
export {
  readClaudeCredentialLedger,
  getClaudeCredentialLedgerPath,
} from './claudeCredentialLedger';
export type {
  ClaudeCredentialLedgerEntry,
  ClaudeCredentialHomePurpose,
} from './claudeCredentialLedger';
export {
  inspectClaudeCredentialStores,
  repairClaudeCredentialStores,
  parseKeychainDump,
} from './claudeCredentialDoctor';
export type {
  ClaudeCredentialFinding,
  ClaudeCredentialFindingKind,
  ClaudeCredentialInspection,
  ClaudeCredentialRepairOutcome,
  ClaudeCredentialRepairResult,
  InspectClaudeCredentialStoresOptions,
  KeychainItemSummary,
} from './claudeCredentialDoctor';

// Credentials
export {
  readClaudeMaxCredentials,
  readClaudeMaxCredentialsRaw,
  readClaudeMaxAccessTokenSync,
} from './credentials';
export type { ClaudeMaxCredentials } from './credentials';
export {
  parseClaudeCredentialBlob,
  claudeCredentialFreshness,
  isNewerClaudeCredential,
  resolveClaudeRefreshExpiry,
  claudeRefreshFingerprint,
  claudeLoginOnly,
  mergeClaudeLoginIntoLive,
  CLAUDE_ACCESS_TOKEN_LIFETIME_MS,
  CLAUDE_REFRESH_TOKEN_LIFETIME_ESTIMATE_MS,
} from './claudeCredentials';
export type { ClaudeOauthCredentials } from './claudeCredentials';
export {
  parseAuthJson as parseCodexAuthJson,
  readAuthIdentityFromRaw as readCodexAuthIdentity,
  readLastRefresh as readCodexLastRefresh,
  readAccessTokenExpiry as readCodexAccessTokenExpiry,
  identitiesMatch as codexIdentitiesMatch,
  codexRefreshFingerprint,
  compareCodexAuthFreshness,
} from './codexAuth';
export type { CodexAuthIdentity, CodexAuthJsonFile } from './codexAuth';

// Accounts
export { ensureDefaultAccounts } from './ensureDefaultAccounts';
export type {
  EnsureDefaultAccountStatus,
  EnsureDefaultAccountsOptions,
  EnsureDefaultAccountsResult,
} from './ensureDefaultAccounts';
export {
  readAccountRegistry,
  writeAccountRegistry,
  readActiveClaudeAccount,
  addCurrentAccount,
  switchToAccount,
  switchToAccountAsync,
  syncClaudeLiveState,
  cleanupAbandonedClaudeLogins,
  resolveActiveClaudeHome,
  applyActiveClaudeToLiveHome,
  reconcileClaudeAuthState,
  removeAccount,
  listAccounts,
  getActiveAccount,
  resolveActiveClaudeAccount,
  isMultiAccountEnabled,
} from './accounts';
export type {
  AccountEntry,
  AccountRegistry,
  ActiveAccountInfo,
  AccountManagerResult,
} from './accounts';
export {
  beginAccountLogin,
  getAccountLoginStatus,
  getAccountLoginStatusAsync,
  finalizeAccountLogin,
  finalizeAccountLoginAsync,
  spawnAccountLogin,
  switchAccount,
  switchAccountAsync,
  undoLastSwitch,
  getLastSwitch,
  listAllAccounts,
  resolveClaudeLoginCommand,
  discardAccountLogin,
} from './accountManager';
export type {
  AccountLoginCommand,
  AccountLoginState,
  AccountLoginStatus,
  BeginAccountLoginOptions,
  BeginAccountLoginResult,
  BeginAccountLoginSuccess,
  FinalizeAccountLoginOptions,
  ListAllAccountsResult,
  SpawnAccountLoginOptions,
} from './accountManager';
export { readLastSwitch, getLastSwitchPath } from './accountSwitch';
export type {
  LastSwitchRecord,
  SwitchAccountOptions,
  SwitchAccountResult,
  SwitchVerification,
} from './accountSwitch';
export {
  syncLiveAccountState,
  syncLiveAccountStateSync,
  cleanupAbandonedLogins,
} from './accountSync';
export type { SyncLiveAccountStateOptions, CleanupAbandonedLoginsResult } from './accountSync';
export type { ProviderSyncReport, SyncReason, SyncReport } from './accountSyncTypes';
export {
  getAccountHealth,
  listAccountsWithHealth,
  readHealthSidecar,
  getHealthSidecarPath,
} from './accountHealth';
export type {
  AccountHealth,
  AccountHealthOptions,
  AccountHealthSidecar,
  AccountHealthSource,
  AccountHealthState,
  AccountView,
} from './accountHealth';
export { getAccountLaunchEnv } from './accountLaunch';
export type { AccountLaunchEnv, AccountLaunchOptions } from './accountLaunch';
export { refreshInactiveAccounts, keepAliveCommand } from './keepAlive';
export type {
  KeepAliveRunner,
  RefreshInactiveAccountsOptions,
  RefreshInactiveAccountsResult,
} from './keepAlive';
export {
  findRunningProcesses,
  findRunningProcessesSync,
  detectRunningAccountConsumers,
  detectRunningAccountConsumersSync,
  describeAccountConsumer,
  ACCOUNT_CONSUMER_REACHABILITY,
} from './processDetection';
export type {
  AccountConsumerKind,
  RunningAccountConsumer,
  RunningProcess,
} from './processDetection';
export {
  getAccountsDir,
  readSavedAccountRegistry,
  writeSavedAccountRegistry,
  listSavedAccountProfiles,
  getActiveSavedAccount,
  upsertSavedAccountProfile,
  setActiveSavedAccount,
  replaceSavedAccountProfiles,
  removeSavedAccountProfile,
} from './accountRegistry';
export type {
  AccountProviderId,
  AccountIdentityMetadata,
  AccountProfileOrigin,
  ResolvedActiveAccount,
  SavedAccountProfile,
  SavedAccountRegistry,
} from './accountRegistry';
export { ACCOUNT_PROVIDER_IDS } from './accountRegistry';
export { getActiveAccountStatus } from './accountStatus';
export type {
  ActiveAccountStatus,
  ActiveAccountStatusOptions,
  ActiveProviderAccountStatus,
} from './accountStatus';
export { onAccountsChanged } from './accountChanges';
export type { AccountsChangedEvent, OnAccountsChangedOptions } from './accountChanges';
export {
  getClaudeProfilesDir,
  getClaudeProfileHome,
  getClaudeConfigPath,
  claudeKeychainSuffix,
  claudeKeychainService,
  claudeKeychainAccountName,
  buildClaudeChildEnv,
  CLAUDE_SECURESTORAGE_CONFIG_DIR_ENV,
  isClaudeProfileAuthenticated,
  readClaudeProfileIdentity,
  readLiveClaudeIdentity,
  readLiveClaudeOrganizationUuid,
} from './claudeProfiles';
export type { ClaudeProfileIdentity } from './claudeProfiles';
export {
  getLiveClaudeHome,
  getDefaultClaudeHome,
  isDefaultClaudeHome,
  getClaudeProjectsDir,
} from './claudePaths';
export {
  getCodexProfilesDir,
  getCodexProfileHome,
  getCodexMonitoringHomes,
  getSystemCodexHome,
  listCodexAccounts,
  getActiveCodexAccount,
  resolveActiveCodexAccount,
  resolveSidekickCodexHome,
  getCodexExecutionEnv,
  prepareCodexAccount,
  prepareCodexAccountAsync,
  finalizeCodexAccount,
  finalizeCodexAccountAsync,
  switchToCodexAccount,
  switchToCodexAccountAsync,
  removeCodexAccount,
  syncCodexLiveState,
  cleanupAbandonedCodexLogins,
  getCodexCredentialStoreMode,
  CODEX_KEYRING_FIX_HINT,
} from './codexProfiles';
export type { CodexAccountManagerResult, CodexCredentialStoreMode } from './codexProfiles';
export { writeAccountLauncher, writeLauncher, removeLauncher } from './terminalSync';
export { DEFAULT_AUTO_SWITCH_CONFIG, decideAutoSwitch, AutoSwitchController } from './autoSwitch';
export type {
  AutoSwitchActiveAccount,
  AutoSwitchCandidate,
  AutoSwitchConfig,
  AutoSwitchControllerOptions,
  AutoSwitchDecision,
  AutoSwitchTransitionEvent,
} from './autoSwitch';

// Quota
export {
  FIVE_HOUR_WINDOW_MS,
  QUOTA_PROVIDER_IDS,
  SEVEN_DAY_WINDOW_MS,
  claudePlanLabel,
  extraQuotaRows,
  fetchClaudePrepaidCredits,
  fetchQuota,
  formatExtraUsage,
  formatExtraUsageSpendLimit,
  formatUsageCreditBalance,
  parsePrepaidCredits,
  projectQuotaWindow,
  quotaSampleExpired,
  quotaStateFromClaudeUsagePayload,
  quotaWindowApplies,
  quotaWindowHasData,
  quotaWindowLabel,
  quotaWindowShortLabel,
  withClaudePlan,
  withQuotaProjections,
} from './quota';
export type {
  ClaudePlanInfo,
  ClaudePrepaidCredits,
  CodexResetCredit,
  CodexResetCreditsSnapshot,
  QuotaExtraUsage,
  QuotaLimitRow,
  QuotaProjectionInput,
  QuotaProviderId,
  QuotaWindow,
  QuotaState,
} from './quota';
export { describeQuotaFailure } from './quotaPresentation';
export type { QuotaFailureDescriptor } from './quotaPresentation';
export { QuotaPoller } from './quotaPoller';
export type { QuotaPollerCredentials, QuotaPollerOptions } from './quotaPoller';
export { readQuotaSnapshot, writeQuotaSnapshot } from './quotaSnapshots';
export type { QuotaSnapshotRecord } from './quotaSnapshots';
export { resolveQuota } from './quotaResolver';
export type {
  QuotaResolution,
  QuotaResolveProviderId,
  ResolveQuotaOptions,
  ResolvedQuota,
} from './quotaResolver';
export {
  classifyQuotaFreshness,
  formatQuotaAge,
  QUOTA_AGING_MAX_AGE_MS,
  QUOTA_FRESH_MAX_AGE_MS,
} from './quota';
export type { QuotaFreshness } from './quota';
export {
  DEFAULT_QUOTA_THRESHOLDS,
  describeQuotaThresholdAlert,
  evaluateQuotaThresholds,
} from './quotaThresholds';
export type {
  QuotaAlertMemory,
  QuotaThresholdAlert,
  QuotaThresholdConfig,
  QuotaThresholdEvaluation,
  QuotaThresholdWindow,
} from './quotaThresholds';
export {
  parseClaudeStatuslinePayload,
  quotaFromStatuslinePayload,
} from './statusline/claudeStatuslinePayload';
export type {
  ClaudeStatuslinePayload,
  ClaudeStatuslineRateLimitWindow,
  QuotaFromStatuslineOptions,
} from './statusline/claudeStatuslinePayload';
export {
  appendQuotaHistorySample,
  readQuotaHistoryRange,
  readQuotaHistoryDailyBuckets,
  pruneQuotaHistory,
  getWorkspaceIdFromPath,
  quotaHistoryWindow,
} from './quotaHistory';
export type {
  QuotaHistorySample,
  QuotaHistoryAppendOptions,
  QuotaHistoryRangeOptions,
  QuotaHistoryDailyBucket,
  QuotaHistoryRuntimeProvider,
} from './quotaHistory';
export {
  fetchCodexResetCreditsFromApi,
  fetchCodexQuotaFromApi,
  quotaFromCodexRateLimits,
  readLatestCodexQuotaFromRollouts,
  resolveCodexQuota,
  resolveCodexQuotaFromLocalSources,
} from './codexQuota';
export type {
  CodexQuotaApiOptions,
  CodexQuotaCreditsSnapshot,
  CodexQuotaResolveOptions,
  CodexQuotaResolveSource,
} from './codexQuota';
export { CodexQuotaWatcher } from './codexQuotaWatcher';
export type { CodexQuotaWatcherOptions } from './codexQuotaWatcher';
export {
  fetchZaiQuotaFromApi,
  quotaStateFromZaiQuotaLimitPayload,
  readZaiCredentials,
  resolveZaiQuota,
} from './zaiQuotaApi';
export type {
  ReadZaiCredentialsOptions,
  ZaiCredentialSource,
  ZaiCredentials,
  ZaiPlatform,
  ZaiQuotaApiOptions,
  ZaiQuotaResolveOptions,
} from './zaiQuotaApi';
export {
  GEMINI_DAILY_WINDOW_MS,
  enrichGeminiQuota,
  fetchGeminiQuotaFromApi,
  geminiPlanLabel,
  quotaStateFromGeminiBuckets,
  resolveGeminiQuota,
} from './geminiQuota';
export type {
  GeminiCodeAssistTier,
  GeminiLoadCodeAssistResponse,
  GeminiQuotaApiOptions,
  GeminiQuotaBucket,
  GeminiQuotaResolveOptions,
  GeminiRetrieveUserQuotaResponse,
} from './geminiQuota';
export { GeminiQuotaWatcher } from './geminiQuotaWatcher';
export type { GeminiQuotaWatcherOptions } from './geminiQuotaWatcher';
export {
  ANTIGRAVITY_DEFAULT_ACCOUNT_ID,
  ANTIGRAVITY_STATUSLINE_SETUP_HINT,
  enrichAntigravityQuota,
  fetchAntigravityQuotaFromCli,
  findAntigravityCliBinary,
  isAntigravityCliAvailable,
  isAntigravityInstalled,
  isAntigravityStatuslineConfigured,
  parseAntigravityCliUsageJson,
  resolveAntigravityQuota,
} from './antigravityQuota';
export type {
  AntigravityCliExecImpl,
  AntigravityCliExecResult,
  AntigravityCliFetchOptions,
  AntigravityQuotaResolveOptions,
} from './antigravityQuota';
export {
  decodeGeminiJwtPayload,
  geminiIdentitiesMatch,
  geminiRefreshFingerprint,
  isGeminiAccessTokenExpired,
  parseGeminiAuthIdentity,
  parseGeminiAuthModeFromSettings,
  parseGeminiGoogleAccounts,
  parseGeminiOauthCreds,
} from './geminiAuth';
export type {
  GeminiAuthIdentity,
  GeminiAuthMode,
  GeminiGoogleAccountsJson,
  GeminiOauthCreds,
} from './geminiAuth';
export {
  _resetGeminiOauthClientCache,
  discoverGeminiOauthClient,
  hasGeminiOauthCredentials,
  readGeminiAccessToken,
  readGeminiOauthCredentials,
  refreshGeminiAccessToken,
} from './geminiCredentials';
export type {
  DiscoverGeminiOauthClientOptions,
  GeminiCredentialSource,
  GeminiCredentialsRead,
  GeminiOauthClientCredentials,
  ReadGeminiAccessTokenResult,
  ReadGeminiCredentialsOptions,
  RefreshGeminiTokenOptions,
  RefreshGeminiTokenResult,
} from './geminiCredentials';
export {
  ensureGeminiLoginDirs,
  ensureGeminiProfileDirs,
  geminiCliHomeForDotDir,
  getGeminiBackupAccountsPath,
  getGeminiBackupPath,
  getGeminiExecutionEnv,
  getGeminiLoginDir,
  getGeminiLoginDotDir,
  getGeminiLoginHome,
  getGeminiLoginsDir,
  getGeminiLoginStatePath,
  getGeminiMonitoringHomes,
  getGeminiProfileDir,
  getGeminiProfileDotDir,
  getGeminiProfileHome,
  getGeminiProfilesDir,
  getGeminiProfileStatePath,
  getSystemGeminiHome,
  isSidekickGeminiHome,
} from './geminiPaths';
export {
  addCurrentGeminiAccount,
  cleanupAbandonedGeminiLogins,
  discardGeminiLogin,
  finalizeGeminiLogin,
  getActiveGeminiAccount,
  isGeminiLoginAuthenticated,
  isLiveGeminiProfile,
  listGeminiAccounts,
  prepareGeminiLogin,
  removeGeminiAccount,
  resolveActiveGeminiAccount,
  switchToGeminiAccount,
  switchToGeminiAccountAsync,
  syncGeminiLiveStateUnlocked,
  withGeminiAuthSwapLock,
} from './geminiProfiles';
export type { GeminiAccountManagerResult } from './geminiProfiles';
export {
  ANTIGRAVITY_WORKSPACE_INDEX_FILE,
  getAntigravityBrainDirs,
  getAntigravityDataDirs,
  getAntigravityWorkspaceIndexPath,
  readAntigravityWorkspaceIndex,
  recordAntigravityConversationWorkspace,
} from './antigravityPaths';
export type { AntigravityWorkspaceIndexEntry } from './antigravityPaths';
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
export { GeminiProvider, geminiProviderFactory } from './providers/gemini';
export type { GeminiProviderOptions } from './providers/gemini';
export { AntigravityProvider, antigravityProviderFactory } from './providers/antigravity';
export type { AntigravityProviderOptions } from './providers/antigravity';
export {
  GeminiJsonReader,
  GeminiJsonlReader,
  createGeminiSessionReader,
  extractGeminiContentText,
  extractGeminiMessageEvents,
  parseGeminiSessionHead,
} from './parsers/geminiParser';
export type { GeminiSessionHeadInfo } from './parsers/geminiParser';
export {
  AntigravityJsonlReader,
  extractAntigravityStepEvents,
  extractAntigravityUserText,
  parseAntigravityTranscriptHead,
} from './parsers/antigravityParser';
export type {
  AntigravityStepContext,
  AntigravityTranscriptHeadInfo,
} from './parsers/antigravityParser';
export type {
  GeminiConversationRecord,
  GeminiMessageRecord,
  GeminiSessionMetadataRecord,
  GeminiThought,
  GeminiTokenBreakdown,
  GeminiToolCall,
} from './types/gemini';
export type { AntigravityTranscriptStep, AntigravityTranscriptToolCall } from './types/antigravity';
export { MultiProviderQuotaService } from './multiProviderQuotaService';
export type { MultiProviderQuotaServiceOptions } from './multiProviderQuotaService';
export { RUNTIME_QUOTA_PROVIDER_IDS } from './providerQuota';
export type { ProviderQuotaMap, ProviderQuotaState, RuntimeQuotaProvider } from './providerQuota';
export type { QuotaSnapshotProviderId } from './quotaSnapshots';
export { BurnRateCalculator, estimateTimeToQuota } from './statusline/BurnRateCalculator';
export { formatStatusline, selectStatuslineAccount } from './statusline/formatter';
export type { StatuslineInput, StatuslineSelection } from './statusline/formatter';

// Model Context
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

// Model Info & Pricing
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
  MODEL_PROVIDER_IDS,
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
  ModelInfo,
  ModelProvider,
  ParsedModelId,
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

// Pricing Catalog (LiteLLM hydration) — Node-only. Safe for extension host
// and CLI; do NOT import from browser bundles (webviews).
export {
  hydratePricingCatalog,
  normalizeLiteLlmCatalog,
  normalizeLiteLlmContextWindows,
  LITELLM_CATALOG_URL,
} from './pricingCatalog';
export type { HydrateOptions, HydrateResult } from './pricingCatalog';

// Observed context windows (provider-reported, persisted) — Node-only.
export {
  loadObservedContextWindows,
  recordObservedContextWindow,
  getObservedContextWindowPath,
} from './observedContextWindows';
export type {
  ObservedContextWindowOptions,
  ObservedContextWindowStore,
} from './observedContextWindows';

// Extractors — per-event token usage and tool call extraction
export { extractTokenUsage } from './extractors/tokenUsage';
// Extractors — actionable session assets. Node-only: safe for CLI and
// extension-host code, not for browser/webview bundles.
export { extractUrls, extractFilePaths, extractCommands } from './extractors/sessionAssets';
export type {
  AssetAgent,
  ExtractedAsset,
  ExtractedAssetProvenance,
  ExtractedAssetType,
  ExtractedAssets,
  SourceAssets,
} from './extractors/sessionAssets';
export { readClaudeAssets, claudeSessions } from './extractors/sources/claudeAssets';
export { readCodexAssets, codexSessions } from './extractors/sources/codexAssets';
export { gatherAssetsForCwd } from './extractors/gatherAssets';
export { categorizeError, extractErrorMessage } from './extractors/errorTaxonomy';
export type { ErrorCategory } from './extractors/errorTaxonomy';
export { extractToolCall, extractToolCalls, ToolCallTracker } from './extractors/toolCall';
export type { GatherAssetsOptions, GatherAssetsResult } from './extractors/gatherAssets';

// Schemas — Zod runtime validation for session events
export {
  messageUsageSchema,
  sessionMessageSchema,
  sessionEventSchema,
  permissionModeSchema,
  extractSessionEvents,
} from './schemas/sessionEvent';
export type { ExtractSessionEventsOptions } from './schemas/sessionEvent';
// Activity map wire schemas (0.32)
export {
  activityAlternationPatternSchema,
  activityEntrySchema,
  activityExportSchema,
  activityInsightsSchema,
  activityLabelKeySchema,
  activityLabelSchema,
  activityPatternSchema,
  activityRecordBatchSchema,
  activityRecordSchema,
  activityRetryStreakPatternSchema,
  activitySnapshotSchema,
  activityStationIdSchema,
  activityStationInsightSchema,
  activityStationSnapshotSchema,
} from './schemas/activity';

// Schemas — Zod runtime validation for quota / provider quota / peak hours
export {
  quotaWindowSchema,
  quotaStateSchema,
  quotaLimitRowSchema,
  quotaExtraUsageSchema,
  quotaFailureKindSchema,
  quotaProviderIdSchema,
  quotaSourceSchema,
  codexResetCreditSchema,
  codexResetCreditsSnapshotSchema,
  peakHoursStateSchema,
  quotaFailureDescriptorSchema,
  runtimeQuotaProviderSchema,
  providerQuotaStateSchema,
  claudeProviderQuotaStateSchema,
  codexProviderQuotaStateSchema,
  zaiProviderQuotaStateSchema,
  geminiProviderQuotaStateSchema,
  antigravityProviderQuotaStateSchema,
  providerQuotaMapSchema,
} from './schemas/quota';

// Schemas — Zod runtime validation for quota history
export {
  quotaHistoryRuntimeProviderSchema,
  quotaHistorySampleSchema,
  quotaHistoryDailyBucketSchema,
} from './schemas/quotaHistory';

// Schemas — Zod runtime validation for provider-failure diagnoses
export {
  providerAuthenticationEvidenceSchema,
  providerFailureEvidenceSchema,
  providerRetryAfterSchema,
  providerFailureDiagnosisSchema,
} from './schemas/providerFailure';
export { boundedProviderFailureDiagnosisSchema } from './schemas/providerFailure';

// Schemas — Zod runtime validation for account status
export {
  activeProviderAccountStatusSchema,
  activeAccountStatusSchema,
} from './schemas/accountStatus';
export {
  accountProviderIdSchema,
  accountManagerResultSchema,
  beginAccountLoginResultSchema,
  accountLoginStatusSchema,
  accountEntrySchema,
  savedAccountProfileSchema,
  listAllAccountsResultSchema,
} from './schemas/accountManager';
export {
  assistantTurnEventSchema,
  assistantTurnEventTypeSchema,
  assistantTurnNarrationStepSchema,
  assistantTurnProcessSchema,
  assistantTurnProcessStepSchema,
  assistantTurnProjectionSchema,
  assistantTurnReasoningTimelineItemSchema,
  assistantTurnSubagentSchema,
  assistantTurnSubagentStatusSchema,
  assistantTurnTimelineItemSchema,
  assistantTurnToolGroupStepSchema,
  assistantTurnToolRefSchema,
} from './schemas/assistantTurn';

// Provider Status
export { fetchProviderStatus, fetchOpenAIStatus, toLegacyProviderStatus } from './providerStatus';
export type { ProviderStatusState } from './providerStatus';

// Shared diagnostics / health report
export { formatHealthReport, getSessionDiagnostics, runDoctor } from './doctor';
export type {
  DeprecatedSetting,
  DoctorOptions,
  HealthCheck,
  HealthCheckStatus,
  HealthReport,
  SessionDiagnostics,
} from './doctor';

// Peak Hours (PromoClock — third-party)
export {
  _resetPeakHoursCache,
  createPeakHoursNotApplicableState,
  DEFAULT_PEAK_HOURS_TIMEOUT_MS,
  fetchPeakHoursStatus,
  getScheduledPeakHoursState,
  isClaudeCodeSessionProvider,
  PEAK_HOURS_CACHE_MS,
  PEAK_HOURS_DESCRIPTION,
  scopePeakHoursToSessionProvider,
} from './peakHours';
export type { FetchPeakHoursOptions, PeakHoursState } from './peakHours';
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
  PROVIDER_FAILURE_DIAGNOSIS_BOUNDS,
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

export { SERVICE_STATUS_PROVIDER_IDS } from './providerServiceStatusTypes';
export type {
  ServiceStatusProviderId,
  ProviderServiceSeverity,
  ProviderServiceComponent,
  ProviderServiceIncident,
  ProviderServiceStatusFailureReason,
  ObservedProviderServiceStatus,
  UnavailableProviderServiceStatus,
  ProviderServiceStatus,
  FetchProviderServiceStatusOptions,
} from './providerServiceStatusTypes';

export { fetchProviderServiceStatus } from './providerServiceStatus';

export { inspectCodexCredentialStores, repairCodexCredentialStores } from './codexCredentialDoctor';
export type {
  CodexCredentialFinding,
  CodexCredentialInspection,
  CodexCredentialRepairResult,
} from './codexCredentialDoctor';
export { readStoredCodexAccount, syncCodexLiveStateAsync } from './codexProfiles';

// Codex rollout directories (live and archived)
export {
  getCodexSessionsDirs,
  forceFileCredentialStore,
  CODEX_SESSIONS_SUBDIR,
  CODEX_ARCHIVED_SESSIONS_SUBDIR,
} from './codexPaths';
export type { CodexSessionsDirsOptions } from './codexPaths';

// Tool categories across providers
export { classifyTool, TOOL_CATEGORIES } from './toolCategory';
export type { ClassifyToolOptions, ToolCategory } from './toolCategory';

// Workspace roots (realpath plus git worktree expansion)
export { resolveWorkspaceRoots } from './workspaceRoots';
export type { ResolveWorkspaceRootsOptions, ResolvedWorkspaceRoots } from './workspaceRoots';

// Agent homes: explicit Claude Code / Codex homes for session readers
export { CLAUDE_CONFIG_DIR_ENV_VAR, CODEX_HOME_ENV_VAR, resolveAgentHomes } from './agentHomes';
export type {
  AgentHomeProvider,
  AgentHomesEnv,
  IgnoredAgentHome,
  ResolveAgentHomesOptions,
  ResolvedAgentHomes,
  SessionHomesOptions,
} from './agentHomes';
export { resolveMonitoredHomes } from './monitoredHomes';
export type { CodexMonitoringHomesOptions } from './codexPaths';
export { CLAUDE_PROJECTS_SUBDIR } from './claudePaths';
export type { ClaudeCodeProviderOptions } from './providers/claudeCode';

// Git worktrees read from the filesystem (no `git` process)
export {
  GIT_METADATA_READ_BYTES,
  MAX_GIT_WORKTREE_ENTRIES,
  resolveGitWorktrees,
} from './gitWorktrees';
export type { GitWorktree, GitWorktreeKind, GitWorktreeLayout } from './gitWorktrees';

// Claude Code subagent transcript paths
export {
  CLAUDE_AGENT_ID_PATTERN,
  getClaudeSubagentTranscriptPath,
  getClaudeSubagentsDir,
  isClaudeAgentId,
  parseClaudeSubagentFileName,
} from './claudePaths';

// Agent transcript paths and versions (also on `sidekick-shared/agentPaths`)
export { classifyAgentTranscriptPath } from './agentPaths';
export type {
  AgentTranscriptKind,
  AgentTranscriptPath,
  ClassifyAgentTranscriptPathOptions,
} from './agentPaths';
export {
  DEFAULT_AGENT_VERSION_WINDOW_BYTES,
  readAgentModel,
  readAgentVersion,
} from './agentVersion';
export type {
  AgentModelInfo,
  AgentVersionInfo,
  AgentVersionProvider,
  ReadAgentModelOptions,
  ReadAgentVersionOptions,
} from './agentVersion';
export {
  codexRolloutDayCandidates,
  extractRolloutSessionId,
  isCompressedRolloutFile,
  isRolloutFile,
} from './codexLayout';
// Transcript lookup by session id (also on `sidekick-shared/agentPaths`)
export {
  DEFAULT_MAX_CLAUDE_PROJECT_DIRS,
  findClaudeSessionFile,
  locateCodexRolloutFile,
} from './agentTranscriptLookup';
export type {
  FindClaudeSessionFileOptions,
  LocateCodexRolloutFileOptions,
} from './agentTranscriptLookup';

// Strict workspace scope for session listings and usage
export { pathWithinRoots } from './workspaceRoots';
export type { SessionPreviewListStats, SessionScopeMode } from './sessionPreviews';
export type { CollectUsageEventsStats } from './usage/usageEvents';

// One shared session listing; bounded, cursor-based usage collection
export { listAgentSessions } from './sessionListing';
export type {
  ListAgentSessionsOptions,
  SessionListing,
  SessionListingFile,
  SessionListingProvider,
} from './sessionListing';
export { computeSessionKey } from './sessionKey';
export { parseUsageEventsCursor } from './usage/usageEvents';
export type {
  UsageEventsBound,
  UsageEventsBounds,
  UsageEventsCursor,
  UsageSessionRef,
} from './usage/usageEvents';

// Provider-selective construction (bundle only the providers you build)
export { createSessionProvidersFrom } from './providers/sessionProviderRegistry';
export type {
  SessionProviderFactory,
  SessionProviderFactoryContext,
} from './providers/sessionProviderRegistry';
export { claudeCodeProviderFactory } from './providers/claudeCode';
export { codexProviderFactory } from './providers/codex';
export { openCodeProviderFactory } from './providers/openCode';

// Activity map: records, reducer, insights, renderers (0.32)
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

export { getAccountQuotaReport, readAccountQuotas, profilesForQuota } from './accountQuota';
export type { AccountQuotaReport, AccountQuotaOptions } from './accountQuota';
export { accountQuotaSummary } from './quotaComparison';
export type { AccountQuotaRow, ComparisonWindow } from './quotaComparison';
export { useQuotaReset } from './quotaReset';
