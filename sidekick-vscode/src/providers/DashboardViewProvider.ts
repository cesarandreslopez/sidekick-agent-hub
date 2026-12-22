/**
 * @fileoverview Dashboard webview provider for session analytics.
 *
 * This provider manages a sidebar webview that displays real-time
 * token usage analytics from Claude Code sessions. It subscribes to
 * SessionMonitor events and updates the dashboard accordingly.
 *
 * Features:
 * - Real-time token usage display
 * - Cost estimation with model breakdown
 * - Context window visualization
 * - Chart.js integration for time-series data
 *
 * @module providers/DashboardViewProvider
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { SessionMonitor, SessionResetEvent } from '../services/SessionMonitor';
import type { QuotaService } from '../services/QuotaService';
import type { HistoricalDataService } from '../services/HistoricalDataService';
import type { GuidanceAdvisor } from '../services/GuidanceAdvisor';
import type {
  QuotaState as DashboardQuotaState,
  QuotaFailureDisplay,
  HistoricalSummary,
  LatencyDisplay,
  ClaudeMdSuggestionDisplay,
  DashboardStatsPayload,
} from '../types/dashboard';
import { resolveInstructionTarget } from '../types/instructionFile';
import type { HandoffService } from '../services/HandoffService';
import {
  combineSessionTokenTotals,
  createSessionProviders,
  getConfigDir,
  getPricingCatalogInfo,
  getProjectSlug,
  getTopFailingTools,
  mergeFailingToolWindows,
  runDoctor,
  summarizeTokens,
} from 'sidekick-shared';
import type { QuotaProviderId, SessionProviderDiagnostic } from 'sidekick-shared';
import { collectDeprecatedSettings } from '../services/deprecatedSettings';
import { resolveModel } from '../services/ModelResolver';
import { TimeoutError } from '../types';
import type {
  TokenUsage,
  SessionStats,
  ToolAnalytics,
  TimelineEvent,
  ToolCall,
  LatencyStats,
} from '../types/claudeSession';
import type {
  DashboardMessage,
  DashboardWebviewMessage,
  DashboardState,
  CompactionEventDisplay,
  ToolCallDetailDisplay,
} from '../types/dashboard';
import type { SessionAnalyzer } from '../services/SessionAnalyzer';
import type { AuthService } from '../services/AuthService';
import type { SessionEventLogger } from '../services/SessionEventLogger';
import type { DecisionLogService } from '../services/DecisionLogService';
import type { NotificationPersistenceService } from '../services/NotificationPersistenceService';
import type { SessionSummaryData } from '../types/sessionSummary';
import { priceSessionModelUsage, type ModelUsageEntry } from '../services/ModelPricingService';
import { getCustomModelPricingStatus } from '../services/customModelPricing';
import { describePricingCatalog } from '../utils/pricingCatalogLabel';
import { parseChangelog } from '../utils/changelogParser';
import type { ChangelogEntry } from '../utils/changelogParser';
import { calculateLineChanges } from '../utils/lineChangeCalculator';
import { BurnRateCalculator } from '../services/BurnRateCalculator';
import { SessionSummaryService } from '../services/SessionSummaryService';
import { extractDecisions } from '../services/DecisionExtractor';
import { log, logError } from '../services/Logger';
import { getNonce } from '../utils/nonce';
import { safeJsonForScript } from '../utils/safeJson';
import {
  ATTRIBUTION_LABELS,
  ATTRIBUTION_VARS,
  attributionVarRef,
  attributionVarsByLabel,
  type AttributionCategory,
} from '../utils/themePalette';
import {
  AntigravityProvider,
  BILLING_BLOCK_DURATION_MS,
  ClaudeCodeProvider,
  CodexProvider,
  GeminiProvider,
  GeminiQuotaWatcher,
  OpenCodeProvider,
  billingBlockToStateFile,
  collectUsageEvents,
  computeBillingBlocks,
  describeQuotaFailure,
  findActiveBillingBlock,
  getActiveAccountStatus,
  hasGeminiOauthCredentials,
  isAntigravityCliAvailable,
  isAntigravityInstalled,
  quotaToStateFile,
  resolveAntigravityQuota,
  writeStateFile,
  formatDurationMs,
  readQuotaHistoryDailyBuckets,
  resolveQuota,
  scopePeakHoursToSessionProvider,
  calculateCompactionLedger,
} from 'sidekick-shared';
import type { BillingBlock, SessionProviderBase } from 'sidekick-shared';
import type {
  BillingBlockOfficialSample,
  DashboardInit,
  DashboardTab,
  HistoricalRange,
  HistoricalSeries,
} from '../types/dashboard';
import {
  buildHistoricalSummary,
  drillDownLabel,
  drillDownTarget,
} from '../services/HistoricalSummaryBuilder';
import { renderDashboardHtml } from './dashboardTemplate';
import { getWorkspaceId } from '../utils/workspaceId';
import type { QuotaHistoryPayload, QuotaHistoryDailyCell } from '../types/dashboard';
import { PhraseRotationManager } from '../utils/PhraseRotationManager';
import {
  scopeProviderStatuses,
  type DashboardSessionProviderId,
} from '../utils/providerStatusScope';
import { formatProviderStatusDisplay } from '../utils/providerStatusDisplay';
import { MAX_DISPLAY_TIMELINE, DEFAULT_CONTEXT_WINDOW } from '../constants';
import { getSessionLiveness } from '../utils/sessionLiveness';

/**
 * WebviewViewProvider for the session analytics dashboard.
 *
 * Renders a sidebar panel with token usage statistics, cost estimates,
 * and model breakdown from active Claude Code sessions.
 *
 * @example
 * ```typescript
 * const provider = new DashboardViewProvider(context.extensionUri, sessionMonitor);
 * vscode.window.registerWebviewViewProvider('sidekick.dashboard', provider);
 * ```
 */
type DashboardFlushKind = 'stats' | 'timeline' | 'toolAnalytics' | 'plan' | 'burnRate';

/** The stats message without the timeline (sent separately as `updateTimeline`). */
/** Minimum gap between subagent transcript rescans for the session total. */
const SUBAGENT_TOKEN_REFRESH_MS = 15_000;
/**
 * Trailing throttle for the derived Session-tab panels (file changes, errors,
 * attribution, analytics, the richer panels) while a session runs. A
 * throttle, not a debounce: a steady event stream still refreshes them.
 */
const PANELS_REFRESH_MS = 4_000;
/** Decision extraction rescans every tool call; it runs at most this often while live. */
const DECISION_REFRESH_MS = 60_000;
/** Token-usage samples kept for burn-rate re-seeding and the trend (see `_recentUsage`). */
const RECENT_USAGE_WINDOW_MS = 10 * 60_000;
const RECENT_USAGE_MAX = 500;
/** While a session is live, Duration and tok/min are re-sent this often so they age. */
const BURN_RATE_TICK_MS = 30_000;

const HISTORICAL_RANGES: readonly HistoricalRange[] = ['today', 'week', 'month', 'all'];
const HISTORICAL_SERIES: readonly HistoricalSeries[] = ['total', 'model', 'tool'];

function isHistoricalRange(value: unknown): value is HistoricalRange {
  return typeof value === 'string' && (HISTORICAL_RANGES as readonly string[]).includes(value);
}

function isHistoricalSeries(value: unknown): value is HistoricalSeries {
  return typeof value === 'string' && (HISTORICAL_SERIES as readonly string[]).includes(value);
}

/**
 * A path under the Sidekick config folder for display: `~`-abbreviated with
 * forward slashes when it is under the home directory (so no username lands
 * in a committed file), absolute otherwise. Built from `getConfigDir()`, so
 * Windows (`%APPDATA%`) and `SIDEKICK_CONFIG_DIR` resolve where files really are.
 */
export function displayConfigPath(...segments: string[]): string {
  const full = path.join(getConfigDir(), ...segments);
  const home = os.homedir();
  return full === home || full.startsWith(home + path.sep)
    ? '~' + full.slice(home.length).split(path.sep).join('/')
    : full;
}

function statsPayload(state: DashboardState): DashboardStatsPayload {
  const payload: Partial<DashboardState> = { ...state };
  delete payload.timeline;
  return payload as DashboardStatsPayload;
}

export class DashboardViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  /** View type identifier for VS Code registration */
  public static readonly viewType = 'sidekick.dashboard';

  /** Current webview view instance */
  private _view?: vscode.WebviewView;

  /** Disposables for cleanup */
  private _disposables: vscode.Disposable[] = [];

  /** Bindings tied to the currently resolved webview instance. */
  private _viewDisposables: vscode.Disposable[] = [];
  /** The resolved webview's script has posted `webviewReady` (it can take messages). */
  private _webviewReady = false;
  /** A tab requested (Doctor, Generate Session Summary) before the webview was ready. */
  private _pendingTab?: DashboardTab;
  private _changelogEntries: ChangelogEntry[] | undefined;

  /** Current dashboard state */
  private _state: DashboardState;

  /** Burn rate calculator with 5-minute sliding window */
  private _burnRateCalculator = new BurnRateCalculator(5);

  /** Current context window size from session (actual context, not cumulative) */
  private _currentContextSize: number = 0;

  /** Last subagent transcript rescan (ms epoch); see `_refreshSubagentTokens`. */
  private _lastSubagentTokenRefresh = 0;

  /** Last observed model ID (for dynamic context window limit) */
  private _lastModelId: string | undefined;

  /** Tool analytics by name */
  private _toolAnalytics: Map<string, ToolAnalytics> = new Map();

  /** Timeline events (most recent first) */
  private _timeline: TimelineEvent[] = [];

  /** QuotaService for subscription quota data */
  private readonly _quotaService?: QuotaService;

  /** HistoricalDataService for long-term analytics */
  private _historicalDataService?: HistoricalDataService;

  /** Current historical data range being displayed */
  private _currentHistoricalRange: HistoricalRange = 'week';
  private _currentHistoricalSeries: HistoricalSeries = 'total';
  private _currentHistoricalProject: string | null = null;
  private _healthInFlight = false;
  private _antigravityRefreshInFlight = false;

  /** Current drill-down level for historical data */
  private _drillDownStack: Array<{ range: string; timestamp: string }> = [];
  /** This webview has opened the History tab, so a session end refreshes it. */
  private _historyRequested = false;

  /** GuidanceAdvisor for generating instruction file suggestions */
  private _guidanceAdvisor?: GuidanceAdvisor;

  /** SessionAnalyzer for analysis data */
  private _sessionAnalyzer?: SessionAnalyzer;

  /** AuthService for AI narrative generation */
  private _authService?: AuthService;

  /** SessionSummaryService for aggregation */
  private _summaryService = new SessionSummaryService();

  /** Cached session summary for the Summary tab */
  private _cachedSummary: SessionSummaryData | null = null;

  /** Debounce timer for richer panel updates */
  private _richerPanelTimer?: ReturnType<typeof setTimeout>;
  /** Throttle timer for the derived Session-tab panels; see PANELS_REFRESH_MS. */
  private _panelsRefreshTimer?: ReturnType<typeof setTimeout>;
  /** Live events arrived while the view was hidden; refresh the panels on show. */
  private _panelsStale = false;
  private _lastDecisionExtractMs = 0;
  /** The decisions search the webview has open, so refreshes keep it applied. */
  private _decisionsQuery: string | undefined;
  /**
   * Recent token-usage samples for this session. The monitor's
   * `recentUsageEvents` is always empty, so without these a webview reload
   * restarted tok/min from zero and the burn-rate trend never moved.
   */
  private _recentUsage: Array<{ timestamp: Date; tokens: number }> = [];
  /** Re-sends the burn rate while the view is visible, so idle time shows. */
  private _burnRateTimer?: ReturnType<typeof setInterval>;
  /** Newest activity in the session (ms epoch), from event timestamps, not the wall clock. */
  private _lastActivityMs = 0;
  /**
   * Coalesced webview sends. Hot handlers (token usage, timeline events, tool
   * analytics) mark a kind dirty; one trailing timer posts each dirty message
   * once, so a burst of events costs one post per kind.
   */
  private readonly _dirty = new Set<DashboardFlushKind>();
  private _flushTimer?: ReturnType<typeof setTimeout>;
  private static readonly FLUSH_MS = 250;

  /** Suppresses session list updates during provider switches */
  private _suppressSessionListUpdates = false;
  /** The `live` flag last sent with the session availability, to re-send on a flip. */
  private _lastLivePosted: boolean | undefined;

  /** Throttles the billing-block recomputation triggered by token usage. */
  private _billingBlockTimer?: ReturnType<typeof setTimeout>;
  private _billingBlockLastRunMs = 0;
  /** Provider whose billing block is being computed, or null. */
  private _billingBlockInFlight: string | null = null;
  /** Bumped per run; a run whose generation is no longer current posts nothing. */
  private _billingBlockGeneration = 0;
  /** Shared providers used only to read usage for the billing block, keyed by id. */
  private readonly _usageProviders = new Map<string, SessionProviderBase>();
  /** Latest quota sample per provider, keyed by the sample's origin (for `state.json`). */
  /** Latest quota sample per provider, used for state.json and cross-provider switcher. */
  private _lastQuotaByProvider = new Map<QuotaProviderId, DashboardQuotaState>();
  private _geminiQuotaWatcher: GeminiQuotaWatcher | null = null;
  /** Last billing block computed, for the public state file. */
  private _lastBillingBlock: BillingBlock | null = null;

  /** Decision log service for cross-session decision persistence */
  private _decisionLogService?: DecisionLogService;

  /** Handoff service for session context handoff */
  private _handoffService?: HandoffService;

  /** Manages rotating phrase timers */
  private readonly _phrases: PhraseRotationManager;

  /** Plan persistence service for historical plan data */
  private _planPersistenceService?: import('../services/PlanPersistenceService').PlanPersistenceService;

  /** Provider status service for Claude API health */
  private _providerStatusService?: import('../services/ProviderStatusService').ProviderStatusService;

  /** Peak-hours service for Claude Max subscription (promoclock.co) */
  private _peakHoursService?: import('../services/PeakHoursService').PeakHoursService;

  /** Last quota alert emitted into dashboard surfaces */
  private _lastQuotaAlertKey: string | null = null;

  /**
   * Kept for the extension's wiring. The Event Log checkbox now only writes
   * `sidekick.enableEventLog`; the extension's settings listener attaches
   * or detaches the logger, so the setting and the logger never disagree.
   */
  setEventLogger(_logger: SessionEventLogger): void {
    // Nothing to hold: see above.
  }

  /**
   * Sets the handoff service instance for session context handoff generation.
   */
  setHandoffService(service: HandoffService): void {
    this._handoffService = service;
  }

  /**
   * Sets the plan persistence service for historical plan analytics.
   */
  setPlanPersistenceService(
    service: import('../services/PlanPersistenceService').PlanPersistenceService,
  ): void {
    this._planPersistenceService = service;
  }

  /**
   * Sets the provider status service for Claude & OpenAI API health monitoring.
   *
   * Dashboard status cards follow the monitored session provider:
   * - claude-code → Claude status
   * - codex → OpenAI status
   * - opencode → no provider status card
   */
  setProviderStatusService(
    service: import('../services/ProviderStatusService').ProviderStatusService,
  ): void {
    this._providerStatusService = service;
    this._disposables.push(
      service.onStatusUpdate(() => this._syncProviderStatusCards()),
      service.onOpenAIStatusUpdate(() => this._syncProviderStatusCards()),
    );
  }

  /**
   * Sets the peak-hours service. Dashboard surfaces the indicator only when
   * the current inference provider is `claude-max`; off-peak and
   * unavailable states render nothing.
   */
  setPeakHoursService(service: import('../services/PeakHoursService').PeakHoursService): void {
    this._peakHoursService = service;
    this._disposables.push(service.onStatusUpdate(() => this._syncPeakHoursCard()));
  }

  /**
   * Creates a new DashboardViewProvider.
   *
   * @param _extensionUri - URI of the extension directory
   * @param _sessionMonitor - SessionMonitor instance for token events
   * @param quotaService - Optional QuotaService for subscription quota
   * @param historicalDataService - Optional HistoricalDataService for long-term analytics
   * @param guidanceAdvisor - Optional GuidanceAdvisor for generating suggestions
   * @param sessionAnalyzer - Optional SessionAnalyzer for richer panel data
   * @param authService - Optional AuthService for AI narrative generation
   * @param decisionLogService - Optional DecisionLogService for cross-session decisions
   */
  constructor(
    private readonly _extensionUri: vscode.Uri,
    private readonly _sessionMonitor: SessionMonitor,
    quotaService?: QuotaService,
    historicalDataService?: HistoricalDataService,
    guidanceAdvisor?: GuidanceAdvisor,
    sessionAnalyzer?: SessionAnalyzer,
    authService?: AuthService,
    decisionLogService?: DecisionLogService,
    private readonly _notificationPersistence?: NotificationPersistenceService,
  ) {
    this._quotaService = quotaService;
    this._historicalDataService = historicalDataService;
    this._guidanceAdvisor = guidanceAdvisor;
    this._sessionAnalyzer = sessionAnalyzer;
    this._authService = authService;
    this._decisionLogService = decisionLogService;
    this._phrases = new PhraseRotationManager((msg) => this._postMessage(msg));
    // Initialize empty state
    this._state = {
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalCacheWriteTokens: 0,
      totalCacheReadTokens: 0,
      totalCost: 0,
      contextUsagePercent: 0,
      modelBreakdown: [],
      sessionActive: false,
      lastUpdated: new Date().toISOString(),
      toolAnalytics: [],
      timeline: [],
      errorDetails: [],
    };

    // Subscribe to session events
    this._disposables.push(
      this._sessionMonitor.onTokenUsage((usage) => this._handleTokenUsage(usage)),
    );

    this._disposables.push(
      this._sessionMonitor.onSessionStart((path) => this._handleSessionStart(path)),
    );

    this._disposables.push(
      this._sessionMonitor.onSessionReset((event) => this._handleSessionReset(event)),
    );

    this._disposables.push(this._sessionMonitor.onSessionEnd(() => this._handleSessionEnd()));

    this._disposables.push(
      this._sessionMonitor.onToolAnalytics((analytics) => this._handleToolAnalytics(analytics)),
    );

    this._disposables.push(
      this._sessionMonitor.onTimelineEvent((event) => this._handleTimelineEvent(event)),
    );

    this._disposables.push(
      this._sessionMonitor.onDiscoveryModeChange((inDiscoveryMode) =>
        this._handleDiscoveryModeChange(inDiscoveryMode),
      ),
    );

    this._disposables.push(
      this._sessionMonitor.onLatencyUpdate((stats) => this._handleLatencyUpdate(stats)),
    );

    this._disposables.push(
      this._sessionMonitor.onCompaction((event) => this._handleCompaction(event)),
    );

    this._disposables.push(this._sessionMonitor.onTruncation(() => this._handleTruncation()));

    // Subscribe to quota updates if service available
    if (this._quotaService) {
      this._disposables.push(
        this._quotaService.onQuotaUpdate((quota) => this._handleQuotaUpdate(quota)),
      );
    }

    // Subscribe to session-based quota updates (e.g., Codex rate_limits)
    this._disposables.push(
      this._sessionMonitor.onQuotaUpdate((quota) => this._handleQuotaUpdate(quota)),
    );

    // Optional Gemini CLI background quota watcher (dormant unless credentials exist)
    this._geminiQuotaWatcher = new GeminiQuotaWatcher();
    this._disposables.push(
      this._geminiQuotaWatcher,
      this._geminiQuotaWatcher.onUpdate((quota) => this._handleQuotaUpdate(quota)),
    );

    // Subscribe to notification persistence changes
    if (this._notificationPersistence) {
      this._disposables.push(
        this._notificationPersistence.onDidChange(() => this._sendNotificationHistoryToWebview()),
      );
    }

    // Initialize state from existing session if active
    if (this._sessionMonitor.isActive()) {
      this._syncFromSessionMonitor();
    }
    // If in discovery mode, state is already initialized to inactive

    log('DashboardViewProvider initialized');
  }

  /**
   * Resolves the webview view when it becomes visible.
   *
   * Called by VS Code when the view needs to be rendered.
   *
   * @param webviewView - The webview view to resolve
   * @param _context - Context for the webview
   * @param _token - Cancellation token
   */
  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this._disposeViewBindings();
    this._view = webviewView;
    this._webviewReady = false;

    // Configure webview options
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this._extensionUri, 'out', 'webview'),
        vscode.Uri.joinPath(this._extensionUri, 'images'),
      ],
    };

    // Set HTML content
    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

    // Chart.js colors are baked into the canvas, so a theme switch needs an
    // explicit nudge. Registered on _viewDisposables, which the existing
    // teardown already clears.
    this._viewDisposables.push(
      vscode.window.onDidChangeActiveColorTheme(() => {
        this._postMessage({ type: 'themeChanged' });
      }),
      // The Event Log checkbox mirrors the setting, including edits made in
      // Settings while the dashboard is open.
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('sidekick.enableEventLog')) this._sendEventLogState();
      }),
    );

    // Handle messages from webview
    webviewView.webview.onDidReceiveMessage(
      (message: DashboardWebviewMessage) => this._handleDashboardWebviewMessage(message),
      undefined,
      this._viewDisposables,
    );

    // Resend state when view becomes visible, manage quota + status refresh
    webviewView.onDidChangeVisibility(
      () => {
        if (webviewView.visible) {
          // Panels skipped while hidden are rebuilt before the state goes out.
          if (this._panelsStale) this._refreshDerivedPanels();
          this._sendStateToWebview();
          this._sendBurnRateUpdate();
          this._sendSessionList();
          this._sendProviderInfo();
          // Start quota refresh when visible (the Claude poller only for Claude Code)
          this._syncQuotaRefresh();
          this._providerStatusService?.startRefresh();
          this._peakHoursService?.startRefresh();
          this._startBurnRateTicker();
          void this._sendBillingBlock();
        } else {
          // Stop quota + status refresh when hidden to save resources
          this._quotaService?.stopRefresh();
          this._geminiQuotaWatcher?.stop();
          this._providerStatusService?.stopRefresh();
          this._peakHoursService?.stopRefresh();
          this._stopBurnRateTicker();
        }
      },
      undefined,
      this._viewDisposables,
    );

    webviewView.onDidDispose(
      () => {
        if (this._view === webviewView) {
          this._view = undefined;
          this._webviewReady = false;
          this._quotaService?.stopRefresh();
          this._geminiQuotaWatcher?.stop();
          this._providerStatusService?.stopRefresh();
          this._peakHoursService?.stopRefresh();
          this._stopBurnRateTicker();
          this._phrases.stop();
        }
        this._disposeViewBindings();
      },
      undefined,
      this._viewDisposables,
    );

    // Start quota + status refresh if view is initially visible
    if (webviewView.visible) {
      this._syncQuotaRefresh();
      this._providerStatusService?.startRefresh();
      this._peakHoursService?.startRefresh();
      this._startBurnRateTicker();
      void this._sendBillingBlock();
    }

    // Start phrase rotation timers
    this._phrases.start(() => this._state.sessionActive);

    log('Dashboard webview resolved');
  }

  private _disposeViewBindings(): void {
    const bindings = this._viewDisposables;
    this._viewDisposables = [];
    for (const binding of bindings) binding.dispose();
  }

  /**
   * Handles messages from the webview.
   *
   * @param message - Message from webview
   */
  private _handleDashboardWebviewMessage(message: DashboardWebviewMessage): void {
    log(`Dashboard: received message from webview: ${message.type}`);
    switch (message.type) {
      case 'readAccountQuota':
        void this._sendAccountQuota(
          message.refresh === true,
          typeof message.model === 'string' ? message.model.slice(0, 120) : '',
        );
        break;
      case 'webviewError':
        logError(
          `Dashboard webview error${message.line ? ` (line ${message.line})` : ''}`,
          message.message,
        );
        return;

      case 'webviewReady':
        log('Dashboard webview ready, sending initial state');
        // A reloaded webview starts with an empty search box and no History.
        this._decisionsQuery = undefined;
        this._historyRequested = false;
        // Always sync from session monitor to get current data
        if (this._sessionMonitor.isActive()) {
          this._syncFromSessionMonitor();
        }
        this._sendStateToWebview();
        // updateStats carries no timeline; a reloaded webview needs both lists,
        // and a past session sends no live event that would deliver them.
        this._sendTimelineToWebview();
        this._sendToolAnalyticsToWebview();
        this._sendPlanState();
        this._sendBurnRateUpdate();
        this._sendSessionList();
        this._sendProviderInfo();
        this._sendEventLogState();
        // Send provider quota if available (e.g., Codex rate_limits, z.ai API quota)
        void this._sendProviderQuotaToWebview();
        // Send plan history if available
        this._sendPlanHistory();
        void this._sendQuotaHistory();
        this._webviewReady = true;
        void this._sendAccountQuota(false);
        // A tab a command asked for while the view was opening. Posted last,
        // after the webview restores its own saved tab, so the command wins.
        if (this._pendingTab) {
          const tab = this._pendingTab;
          this._pendingTab = undefined;
          this._postMessage({ type: 'showTab', tab });
        }
        break;

      case 'selectSession':
        log(`Dashboard: user selected session: ${message.sessionPath}`);
        this._sessionMonitor.switchToSession(message.sessionPath);
        break;

      case 'setSessionProvider':
        log(`Dashboard: user selected session provider: ${message.providerId}`);
        this._suppressSessionListUpdates = true;
        // However the switch ends (including a rejected command or an early
        // return), list updates resume; otherwise the list spinner never clears.
        void Promise.resolve(
          vscode.commands.executeCommand('sidekick.setSessionProvider', message.providerId),
        )
          .catch((error: unknown) => logError('Dashboard: session provider switch failed', error))
          .finally(() => {
            this._suppressSessionListUpdates = false;
            this._sendSessionList();
            this._sendProviderInfo();
          });
        break;

      case 'refreshSessions':
        if (this._sessionMonitor.isStopped()) {
          this._sendSessionList();
        } else {
          void this._sessionMonitor.refreshSession().then(
            () => this._sendSessionList(),
            (error) => {
              logError('Failed to refresh sessions', error);
              this._sendSessionList();
            },
          );
        }
        break;

      case 'resumeMonitoring':
        void vscode.commands.executeCommand('sidekick.startMonitoring');
        break;

      case 'runDoctor':
        void vscode.commands.executeCommand('sidekick.doctor');
        break;

      case 'togglePin':
        this._sessionMonitor.togglePin();
        this._sendSessionList();
        break;

      case 'browseSessionFolders':
        log('Dashboard: user requested to browse session folders');
        vscode.commands.executeCommand('sidekick.selectSessionFolder');
        break;

      case 'clearCustomPath':
        log('Dashboard: user requested to clear custom path');
        vscode.commands.executeCommand('sidekick.clearCustomSessionPath');
        break;

      case 'importHistoricalData':
        log('Dashboard: user requested to import historical data');
        vscode.commands.executeCommand('sidekick.importHistoricalData');
        break;

      case 'requestHistoricalData':
        // A malformed request (a stray button without a range) must not
        // replace the stored range, or every later refresh comes back empty.
        if (!isHistoricalRange(message.range)) {
          log(`Dashboard: ignoring History request for range ${String(message.range)}`);
          break;
        }
        this._currentHistoricalRange = message.range;
        this._currentHistoricalSeries = isHistoricalSeries(message.series)
          ? message.series
          : 'total';
        this._currentHistoricalProject = message.project ?? null;
        this._drillDownStack = [];
        this._historyRequested = true;
        this._sendHistoricalData(message.range);
        break;

      case 'drillDown': {
        // Only a drill that resolves to a month's days or a day's hours is
        // recorded; an unresolvable click leaves the view and stack alone.
        if (!drillDownTarget(message.timestamp, message.currentRange)) break;
        this._drillDownStack.push({
          range: message.currentRange,
          timestamp: message.timestamp,
        });
        this._sendDrillDownData(message.timestamp, message.currentRange);
        break;
      }

      case 'drillUp':
        if (this._drillDownStack.length > 0) {
          this._drillDownStack.pop();
          if (this._drillDownStack.length === 0) {
            this._sendHistoricalData(this._currentHistoricalRange);
          } else {
            const prev = this._drillDownStack[this._drillDownStack.length - 1];
            this._sendDrillDownData(prev.timestamp, prev.range);
          }
        } else {
          this._sendHistoricalData(this._currentHistoricalRange);
        }
        break;

      case 'analyzeSession':
        this._handleAnalyzeSession().catch((err) => {
          logError('Dashboard: Unhandled error in _handleAnalyzeSession', err);
        });
        break;

      case 'copySuggestion':
        this._handleCopySuggestion(message.text);
        break;

      case 'openInstructionFile':
        this._handleOpenInstructionFile();
        break;

      case 'generateNarrative':
        this._handleGenerateNarrative().catch((err) => {
          logError('Dashboard: Unhandled error in _handleGenerateNarrative', err);
        });
        break;

      case 'requestSessionSummary':
        this._handleRequestSessionSummary();
        break;

      case 'requestHealth':
        void this._sendHealth();
        break;

      case 'searchTimeline':
        this._handleSearchTimeline(message.query);
        break;

      case 'requestToolCallDetails':
        this._handleToolCallDetails(message.toolName);
        break;

      case 'toggleEventLog':
        void this._toggleEventLog(message.enabled);
        break;

      case 'searchDecisions':
        this._sendDecisionsToWebview(message.query ?? '');
        break;

      case 'generateHandoff':
        this._handleGenerateHandoff().catch((err) => {
          logError('Dashboard: Unhandled error in _handleGenerateHandoff', err);
        });
        break;

      case 'requestNotificationHistory':
        this._sendNotificationHistoryToWebview();
        break;

      case 'markNotificationRead':
        if (this._notificationPersistence) {
          this._notificationPersistence.markRead(message.id);
        }
        break;

      case 'markAllNotificationsRead':
        if (this._notificationPersistence) {
          this._notificationPersistence.markAllRead();
        }
        break;

      case 'clearNotificationHistory':
        if (this._notificationPersistence) {
          this._notificationPersistence.clearAll();
          this._sendNotificationHistoryToWebview();
        }
        break;

      case 'openCliDashboard':
        vscode.commands.executeCommand('sidekick.openCliDashboard');
        break;

      case 'openExternal':
        if (message.url && /^https?:\/\//i.test(message.url)) {
          vscode.env.openExternal(vscode.Uri.parse(message.url));
        }
        break;
    }
  }

  /**
   * Handles timeline search from the webview.
   *
   * When a search query is provided, sends ALL timeline events
   * (not capped at MAX_DISPLAY_TIMELINE) so the webview can filter them.
   * When query is empty, reverts to the standard capped view.
   *
   * @param query - Search query string, empty to clear search
   */
  private _handleSearchTimeline(query: string): void {
    if (query.trim().length === 0) {
      // Clear search: revert to standard capped timeline
      this._updateTimelineState();
      this._sendTimelineToWebview();
      return;
    }

    // When searching, send ALL timeline events from SessionMonitor
    const stats = this._sessionMonitor.getStats();
    const allTimeline = stats.timeline;

    // Convert all events to display format (no cap)
    const allEvents = allTimeline.map((e) => ({
      type: e.type as
        | 'user_prompt'
        | 'tool_call'
        | 'tool_result'
        | 'error'
        | 'assistant_response'
        | 'compaction',
      time: new Date(e.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      description: e.description,
      isError: e.metadata?.isError,
      fullText: e.metadata?.fullText,
      noiseLevel: e.noiseLevel,
      isSidechain: e.isSidechain,
      contextBefore: e.metadata?.contextBefore,
      contextAfter: e.metadata?.contextAfter,
      tokensReclaimed: e.metadata?.tokensReclaimed,
    }));

    this._postMessage({
      type: 'updateTimeline',
      events: allEvents,
      search: true,
    });
  }

  /**
   * Handles tool call drill-down request.
   * Sends individual tool calls for a specific tool name.
   *
   * @param toolName - Name of the tool to get details for
   */
  private _handleToolCallDetails(toolName: string): void {
    // Open tool rows re-request as counts move; the view avoids copying the session.
    const stats = this._sessionMonitor.getStatsView();
    const calls = stats.toolCalls
      .filter((tc) => tc.name === toolName)
      .map((tc) => {
        const durationMs = tc.duration ?? 0;
        let durationStr: string;
        if (durationMs < 1000) {
          durationStr = durationMs + 'ms';
        } else {
          durationStr = (durationMs / 1000).toFixed(1) + 's';
        }

        // Build description from tool input
        let desc = toolName;
        if (tc.input?.file_path) {
          // Windows paths too, or the row shows the whole path cut to "C:\…".
          desc = String(tc.input.file_path).split(/[\\/]/).pop() || desc;
        } else if (tc.input?.command) {
          const cmd = String(tc.input.command);
          desc = cmd.length > 60 ? cmd.substring(0, 57) + '...' : cmd;
        } else if (tc.input?.pattern) {
          desc = String(tc.input.pattern);
        }

        return {
          time: tc.timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          description: desc,
          duration: durationStr,
          isError: tc.isError ?? false,
          errorMessage: tc.errorMessage,
        } as ToolCallDetailDisplay;
      })
      .reverse(); // Most recent first

    this._postMessage({
      type: 'toolCallDetails',
      toolName,
      calls,
    });
  }

  /**
   * Handles the analyze session request from webview.
   * Calls GuidanceAdvisor and sends results to webview.
   * Shows a progress notification with provider/model info.
   *
   * @param timeoutOverride - Optional timeout override in ms (for retry after timeout)
   */
  private async _handleAnalyzeSession(timeoutOverride?: number): Promise<void> {
    log('Dashboard: _handleAnalyzeSession called');
    if (!this._guidanceAdvisor) {
      log('Dashboard: _guidanceAdvisor is not available');
      this._postMessage({
        type: 'suggestionsError',
        error: 'Agent guidance analysis is not available. Please check extension configuration.',
      });
      return;
    }

    const target = resolveInstructionTarget(this._sessionMonitor.getProvider().id);

    log('Dashboard: Starting session analysis');
    log(`Dashboard: _view exists: ${!!this._view}`);
    // The analysis takes 30-60 s; its result describes this session only.
    const sessionPath = this._sessionMonitor.getSessionPath();
    this._postMessage({ type: 'suggestionsLoading', loading: true });

    try {
      const inferenceProvider = this._authService?.getProviderDisplayName() ?? 'AI';
      const model = this._authService
        ? resolveModel('balanced', this._authService.getProviderId(), 'explanationModel')
        : 'unknown';

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Analyzing session for ${target.primaryFile} suggestions`,
          cancellable: false,
        },
        async (progress) => {
          progress.report({
            message: `Using ${inferenceProvider} (${model})... This may take 30-60 seconds.`,
          });

          const result = await this._guidanceAdvisor!.analyze(
            timeoutOverride ? { timeout: timeoutOverride } : undefined,
          );

          if (this._sessionMonitor.getSessionPath() !== sessionPath) {
            log('Dashboard: dropping session analysis for a session no longer on screen');
            return;
          }
          if (result.success) {
            const suggestions: ClaudeMdSuggestionDisplay[] = result.suggestions.map((s) => ({
              title: s.title,
              observed: s.observed,
              suggestion: s.suggestion,
              reasoning: s.reasoning,
            }));
            this._postMessage({ type: 'showSuggestions', suggestions });
            log(`Dashboard: Analysis complete, ${suggestions.length} suggestions`);
          } else {
            this._postMessage({
              type: 'suggestionsError',
              error: result.error || 'Analysis failed',
            });
            logError(`Dashboard: Analysis failed: ${result.error}`);
          }
        },
      );
    } catch (error) {
      if (error instanceof TimeoutError) {
        const retry = await vscode.window.showWarningMessage(
          `Analysis timed out after ${error.timeoutMs / 1000}s. Try again with a longer timeout?`,
          'Retry (3 min)',
          'Retry (5 min)',
          'Cancel',
        );
        if (retry?.startsWith('Retry')) {
          const newTimeout = retry.includes('3') ? 180000 : 300000;
          // Awaited, so the loading state below clears when the retry ends,
          // not the moment it starts.
          return await this._handleAnalyzeSession(newTimeout);
        }
      }

      logError('Dashboard: Analysis error', error);
      // A failure for a session no longer on screen is not news about this one.
      if (this._sessionMonitor.getSessionPath() !== sessionPath) return;
      const message = error instanceof Error ? error.message : 'Unknown error';
      this._postMessage({
        type: 'suggestionsError',
        error: `Analysis failed: ${message}`,
      });
    } finally {
      this._postMessage({ type: 'suggestionsLoading', loading: false });
    }
  }

  /**
   * Handles copying suggestion text to clipboard.
   */
  private async _handleCopySuggestion(text: string): Promise<void> {
    await vscode.env.clipboard.writeText(text);
    vscode.window.showInformationMessage('Suggestion copied to clipboard');
  }

  /**
   * Handles opening the project's instruction file (CLAUDE.md or AGENTS.md).
   * If the file doesn't exist, offers to create it.
   */
  private async _handleOpenInstructionFile(): Promise<void> {
    const target = resolveInstructionTarget(this._sessionMonitor.getProvider().id);
    const existingPath = await this._findProjectInstructionFile(target.primaryFile);
    if (existingPath) {
      const doc = await vscode.workspace.openTextDocument(existingPath);
      await vscode.window.showTextDocument(doc);
    } else {
      const action = await vscode.window.showInformationMessage(
        target.notFoundMessage,
        `Create ${target.primaryFile}`,
      );
      if (action) {
        const wsFolder = vscode.workspace.workspaceFolders?.[0];
        if (wsFolder) {
          const newPath = path.join(wsFolder.uri.fsPath, target.primaryFile);
          await fs.promises.writeFile(newPath, `# ${target.primaryFile}\n\n`, 'utf-8');
          const doc = await vscode.workspace.openTextDocument(newPath);
          await vscode.window.showTextDocument(doc);
        }
      }
    }
  }

  /**
   * Handles generating a session context handoff document.
   * After generation, offers to add the pointer to the instruction file.
   */
  private async _handleGenerateHandoff(): Promise<void> {
    if (!this._handoffService || !this._sessionAnalyzer) {
      vscode.window.showWarningMessage(
        'Handoff service is not available. Ensure a workspace is open.',
      );
      return;
    }

    const stats = this._sessionMonitor.getStats();
    const analysisData = this._sessionAnalyzer.getCachedData();
    const summaryData = this._summaryService.generateSummary(
      stats,
      analysisData,
      this._getContextWindowLimit(),
      { lastActivityMs: this._lastActivityMs },
    );

    try {
      const handoffPath = await this._handoffService.generateHandoff(
        summaryData,
        analysisData,
        stats,
      );

      // Check if instruction file already has the pointer
      const target = resolveInstructionTarget(this._sessionMonitor.getProvider().id);
      const wsFolder = vscode.workspace.workspaceFolders?.[0];
      const instructionFilePath = wsFolder
        ? path.join(wsFolder.uri.fsPath, target.primaryFile)
        : null;

      const slug = wsFolder ? getProjectSlug(wsFolder.uri.fsPath) : '';
      let hasPointer = false;
      if (instructionFilePath) {
        try {
          const content = await fs.promises.readFile(instructionFilePath, 'utf-8');
          // Any earlier pointer names this file, wherever the config folder lives.
          hasPointer =
            content.includes('sidekick/handoffs/') ||
            (slug !== '' && content.includes(`${slug}-latest.md`));
        } catch {
          // File doesn't exist yet — no pointer
        }
      }

      if (hasPointer) {
        // Pointer already set up — just confirm
        const action = await vscode.window.showInformationMessage(
          `Handoff generated.`,
          'Open Handoff',
        );
        if (action === 'Open Handoff') {
          const doc = await vscode.workspace.openTextDocument(handoffPath);
          await vscode.window.showTextDocument(doc);
        }
      } else {
        // Offer to add pointer to instruction file
        const action = await vscode.window.showInformationMessage(
          `Handoff generated. Add a pointer to ${target.primaryFile} so your agent knows where to find it?`,
          `Add to ${target.primaryFile}`,
          'Open Handoff',
          'Skip',
        );
        if (action === `Add to ${target.primaryFile}` && wsFolder) {
          // Where HandoffService really writes (getConfigDir(): %APPDATA% on
          // Windows, or SIDEKICK_CONFIG_DIR), `~`-abbreviated under home.
          const shown = displayConfigPath('handoffs', `${slug}-latest.md`);
          const oneLiner = `\nIf resuming prior work or need context on previous sessions, read ${shown}\n`;

          let existingContent = '';
          try {
            existingContent = await fs.promises.readFile(instructionFilePath!, 'utf-8');
          } catch {
            // File doesn't exist — will create
          }

          await fs.promises.writeFile(instructionFilePath!, existingContent + oneLiner, 'utf-8');
          vscode.window.showInformationMessage(`Pointer added to ${target.primaryFile}.`);
        } else if (action === 'Open Handoff') {
          const doc = await vscode.workspace.openTextDocument(handoffPath);
          await vscode.window.showTextDocument(doc);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      vscode.window.showErrorMessage(`Handoff generation failed: ${message}`);
      logError('Dashboard: Handoff generation error', error);
    }
  }

  /**
   * Finds an instruction file for the current workspace.
   *
   * @param filename - The instruction file to look for
   * @returns Path to the file if found, undefined otherwise
   */
  private async _findProjectInstructionFile(filename: string): Promise<string | undefined> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
      return undefined;
    }

    for (const folder of workspaceFolders) {
      const filePath = path.join(folder.uri.fsPath, filename);
      if (fs.existsSync(filePath)) {
        return filePath;
      }
    }

    return undefined;
  }

  /**
   * Handles the generate narrative request from webview.
   *
   * @param timeoutOverride - Optional timeout override in ms (for retry after timeout)
   */
  private async _handleGenerateNarrative(timeoutOverride?: number): Promise<void> {
    // The narrative describes the session on screen: build its summary if
    // the cache was cleared by a session switch.
    if (this._authService && (!this._cachedSummary || this._sessionMonitor.isActive())) {
      this._buildSummary();
    }
    if (!this._authService || !this._cachedSummary) {
      this._postMessage({ type: 'narrativeError', error: 'Summary data or auth not available.' });
      return;
    }

    this._postMessage({ type: 'narrativeLoading', loading: true });
    // The narrative takes 15-30 s; it describes this session only.
    const sessionPath = this._sessionMonitor.getSessionPath();

    try {
      const inferenceProvider = this._authService.getProviderDisplayName();
      const model = resolveModel('balanced', this._authService.getProviderId(), 'explanationModel');

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Generating session narrative',
          cancellable: false,
        },
        async (progress) => {
          progress.report({
            message: `Using ${inferenceProvider} (${model})... This may take 15-30 seconds.`,
          });
          const narrative = await this._summaryService.generateNarrative(
            this._cachedSummary!,
            this._authService!,
            timeoutOverride ? { timeout: timeoutOverride } : undefined,
          );
          if (this._sessionMonitor.getSessionPath() !== sessionPath) {
            log('Dashboard: dropping a narrative for a session no longer on screen');
            return;
          }
          this._postMessage({ type: 'sessionNarrative', narrative });
        },
      );
    } catch (error) {
      if (error instanceof TimeoutError) {
        const retry = await vscode.window.showWarningMessage(
          `Narrative generation timed out after ${error.timeoutMs / 1000}s. Try again with a longer timeout?`,
          'Retry (3 min)',
          'Retry (5 min)',
          'Cancel',
        );
        if (retry?.startsWith('Retry')) {
          const newTimeout = retry.includes('3') ? 180000 : 300000;
          // Awaited, so the loading state below clears when the retry ends.
          return await this._handleGenerateNarrative(newTimeout);
        }
      }

      logError('Dashboard: Narrative generation error', error);
      if (this._sessionMonitor.getSessionPath() !== sessionPath) return;
      const message = error instanceof Error ? error.message : 'Unknown error';
      this._postMessage({
        type: 'narrativeError',
        error: `Narrative generation failed: ${message}`,
      });
    } finally {
      this._postMessage({ type: 'narrativeLoading', loading: false });
    }
  }

  /**
   * Handles session summary request from webview.
   */
  private _handleRequestSessionSummary(): void {
    // A live session changes under the summary, so rebuild it; an ended one
    // can reuse the summary built when it ended. With no session attached and
    // nothing cached there is nothing to summarize: the tab keeps its empty
    // state rather than an all-zero summary with an AI narrative button.
    if (!this._sessionMonitor.isActive()) {
      if (this._cachedSummary) {
        this._postMessage({ type: 'updateSessionSummary', summary: this._cachedSummary });
      }
      return;
    }
    this._buildAndSendSummary();
  }

  /** Builds the full session summary into the cache (null without an analyzer). */
  private _buildSummary(): SessionSummaryData | null {
    if (!this._sessionAnalyzer) return null;
    const stats = this._sessionMonitor.getStats();
    const analysisData = this._sessionAnalyzer.getCachedData();
    this._cachedSummary = this._summaryService.generateSummary(
      stats,
      analysisData,
      this._getContextWindowLimit(),
      { lastActivityMs: this._lastActivityMs },
    );
    return this._cachedSummary;
  }

  /**
   * Builds full session summary and sends to webview.
   */
  private _buildAndSendSummary(): void {
    const summary = this._buildSummary();
    if (summary) this._postMessage({ type: 'updateSessionSummary', summary });
  }

  /**
   * Sends richer panel updates (debounced 2s).
   * Called from _syncFromSessionMonitor and event handlers.
   */
  private _sendRicherPanelUpdates(): void {
    if (this._richerPanelTimer) {
      clearTimeout(this._richerPanelTimer);
    }

    this._richerPanelTimer = setTimeout(() => {
      this._richerPanelTimer = undefined;
      this._postRicherPanels(this._sessionMonitor.getStatsView());

      // Decision extraction
      this._extractAndPersistDecisions();
    }, 2000);
  }

  /** Task performance, cache, recovery, burn rate, tool efficiency, attribution. */
  private _postRicherPanels(stats: Readonly<SessionStats>): void {
    // Task Performance
    const taskPerf = this._summaryService.getTaskPerformance(stats.taskState);
    this._postMessage({ type: 'updateTaskPerformance', data: taskPerf });

    // Cache Effectiveness
    const cacheData = this._summaryService.getCacheEffectiveness(stats);
    this._postMessage({ type: 'updateCacheEffectiveness', data: cacheData });

    // Recovery Patterns (needs analyzer)
    if (this._sessionAnalyzer) {
      const analysisData = this._sessionAnalyzer.getCachedData();
      const recoveryData = this._summaryService.getRecoveryPatterns(analysisData);
      this._postMessage({ type: 'updateRecoveryPatterns', data: recoveryData });
    }

    // Advanced Burn Rate (trend from this provider's own usage samples, and
    // exhaustion projected against this provider's own quota)
    const quotaState = this._lastQuotaByProvider.get(this._expectedQuotaOrigin()) ?? undefined;
    const burnData = this._summaryService.getAdvancedBurnRate(
      stats,
      this._burnRateCalculator,
      quotaState,
      this._recentUsage,
    );
    this._postMessage({ type: 'updateAdvancedBurnRate', data: burnData });

    // Tool Efficiency
    const toolEfficiency = this._summaryService.getToolEfficiency(stats);
    this._postMessage({ type: 'updateToolEfficiency', data: toolEfficiency });

    // Context Attribution
    if (this._state.contextAttribution && this._state.contextAttribution.length > 0) {
      this._postMessage({
        type: 'updateContextAttribution',
        attribution: this._state.contextAttribution,
      });
    }
  }

  /**
   * Extracts decisions from session data and persists them.
   */
  private _extractAndPersistDecisions(): void {
    if (!this._decisionLogService) return;
    this._lastDecisionExtractMs = Date.now();

    try {
      const analysisData = this._sessionAnalyzer?.getCachedData() ?? null;
      const stats = this._sessionMonitor.getStats();
      const assistantTexts = this._sessionMonitor.getAssistantTexts();
      const sessionId = this._sessionMonitor.getSessionPath() ?? 'unknown';

      const decisions = extractDecisions(analysisData, stats.toolCalls, assistantTexts, sessionId);

      if (decisions.length > 0) {
        this._decisionLogService.addEntries(decisions);
        this._decisionLogService.setLastSessionId(sessionId);
      }

      this._sendDecisionsToWebview();
    } catch (error) {
      logError('Failed to extract/persist decisions', error);
    }
  }

  /**
   * Sends decision entries to the webview, filtered by the open search (or
   * the given query, which becomes the open search).
   */
  private _sendDecisionsToWebview(query: string | undefined = this._decisionsQuery): void {
    if (!this._decisionLogService) return;
    this._decisionsQuery = query?.trim() ? query : undefined;

    const entries = this._decisionLogService.getEntries(query);
    const totalCount = this._decisionLogService.getEntryCount();
    this._postMessage({ type: 'updateDecisions', decisions: entries, totalCount });
  }

  /**
   * Sends historical data for a given time range.
   */
  private _sendHistoricalData(range: 'today' | 'week' | 'month' | 'all'): void {
    if (!this._historicalDataService) {
      return;
    }

    this._postMessage({ type: 'historicalDataLoading', loading: true });

    try {
      const summary = this._buildHistoricalSummary(range);
      this._postMessage({ type: 'updateHistoricalData', data: summary });
    } finally {
      this._postMessage({ type: 'historicalDataLoading', loading: false });
    }
  }

  /**
   * Activate a dashboard tab, e.g. Health after `Sidekick: Doctor`. Commands
   * focus the view and call this at once; a view that is still opening has
   * no script to receive it, so the tab is held until `webviewReady`.
   */
  showTab(tab: DashboardTab): void {
    if (!this._view || !this._webviewReady) {
      this._pendingTab = tab;
      return;
    }
    this._postMessage({ type: 'showTab', tab });
  }

  /**
   * Answers the Health tab: the shared doctor report (with the deprecated
   * settings the doctor command reports), diagnostics the session providers
   * emit when probed for this workspace, the failing-tool windows, and the
   * pricing basis behind cost estimates.
   */
  private async _sendHealth(): Promise<void> {
    if (this._healthInFlight) return;
    this._healthInFlight = true;
    this._postMessage({ type: 'healthLoading', loading: true });
    try {
      const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      const providerDiagnostics: SessionProviderDiagnostic[] = [];
      const created = createSessionProviders({
        includeCompressedRollouts: true,
        onDiagnostic: (diagnostic) =>
          providerDiagnostics.push(
            diagnostic.providerId === this._sessionMonitor.getProvider().id
              ? diagnostic
              : { ...diagnostic, severity: 'info' },
          ),
      });
      try {
        // Constructors do no I/O; one discovery per provider surfaces the
        // missing-directory / sqlite diagnostics that matter here.
        for (const provider of created.providers) {
          try {
            provider.findAllSessions(workspacePath ?? process.cwd());
          } catch (error) {
            providerDiagnostics.push({
              providerId: provider.id,
              kind: 'read_failed',
              severity: provider.id === this._sessionMonitor.getProvider().id ? 'error' : 'info',
              phase: 'enumerate',
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }
      } finally {
        for (const provider of created.providers) provider.dispose();
      }
      const [report, last7, last30] = await Promise.all([
        runDoctor({
          cwd: workspacePath,
          provider: this._sessionMonitor.getProvider().id,
          deprecatedSettings: collectDeprecatedSettings(
            vscode.workspace.getConfiguration('sidekick'),
          ),
        }),
        getTopFailingTools(7),
        getTopFailingTools(30),
      ]);
      this._postMessage({
        type: 'updateHealth',
        data: {
          report,
          providerDiagnostics,
          failingTools: mergeFailingToolWindows(last7, last30),
          pricing: describePricingCatalog(getPricingCatalogInfo(), getCustomModelPricingStatus()),
        },
      });
    } catch (error) {
      logError('Dashboard: failed to build the Health tab', error);
      this._postMessage({
        type: 'healthError',
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this._healthInFlight = false;
      this._postMessage({ type: 'healthLoading', loading: false });
    }
  }

  /**
   * Builds the History tab summary for a range with the requested series and
   * project filter (see HistoricalSummaryBuilder), plus the quality trend.
   */
  private _buildHistoricalSummary(range: HistoricalRange): HistoricalSummary {
    if (!this._historicalDataService) {
      return {
        range,
        granularity: range === 'today' ? 'hourly' : range === 'all' ? 'monthly' : 'daily',
        dataPoints: [],
        totals: { inputTokens: 0, outputTokens: 0, totalCost: 0, messageCount: 0, sessionCount: 0 },
      };
    }
    const summary = buildHistoricalSummary(this._historicalDataService, range, {
      series: this._currentHistoricalSeries,
      project: this._currentHistoricalProject,
    });
    const latestQuality = this._historicalDataService.getLatestSessionRecord();
    return {
      ...summary,
      qualityTrend: this._historicalDataService.getQualityTrend(),
      latestQuality: latestQuality
        ? { score: latestQuality.qualityScore, factors: latestQuality.qualityFactors }
        : null,
    };
  }

  /**
   * Sends drill-down data for a specific timestamp: a month from the all-time
   * view drills to its days, a day drills to its hours. The summary is built
   * the same way the top-level view is, so the History tab's series and
   * project filter carry through and the Project select keeps its options.
   */
  private _sendDrillDownData(timestamp: string, currentRange: string): void {
    if (!this._historicalDataService) {
      return;
    }

    this._postMessage({ type: 'historicalDataLoading', loading: true });

    try {
      const target = drillDownTarget(timestamp, currentRange);
      const summary = target
        ? {
            ...buildHistoricalSummary(this._historicalDataService, target.range, {
              series: this._currentHistoricalSeries,
              project: this._currentHistoricalProject,
              now: target.now,
            }),
            drill: { depth: this._drillDownStack.length, label: drillDownLabel(timestamp, target) },
          }
        : this._buildHistoricalSummary(this._currentHistoricalRange);
      this._postMessage({ type: 'updateHistoricalData', data: summary });
    } finally {
      this._postMessage({ type: 'historicalDataLoading', loading: false });
    }
  }

  /**
   * Handles token usage events from SessionMonitor.
   *
   * Updates state and sends to webview.
   *
   * @param usage - Token usage data
   */
  private _handleTokenUsage(usage: TokenUsage): void {
    // Track model for dynamic context window limit
    this._lastModelId = usage.model;

    // Update totals
    this._state.totalInputTokens += usage.inputTokens;
    this._state.totalOutputTokens += usage.outputTokens;
    this._state.totalCacheWriteTokens += usage.cacheWriteTokens;
    this._state.totalCacheReadTokens += usage.cacheReadTokens;
    this._state.lastUpdated = new Date().toISOString();
    this._state.sessionActive = true;

    // The monitor has already added this usage to its per-model rows; price
    // them the way a rebuild does, so the live total and the rebuilt total agree.
    this._applyModelCosts(this._sessionMonitor.getStatsView().modelUsage);

    const usageTokens = summarizeTokens(usage).total;
    // A correction tops up a response already counted: not a context sample.
    const isCorrection = usage.usageKind === 'correction';

    // Track burn rate on the same total the aggregator samples.
    this._burnRateCalculator.addEvent(usageTokens, usage.timestamp);
    this._recordUsageSample(usageTokens, usage.timestamp);
    this._noteActivity(usage.timestamp);

    // Update current context size (provider-specific formula).
    // OpenCode emits some assistant step rows with zero token signal; those
    // should not zero out the gauge between real updates.
    const provider = this._sessionMonitor.getProvider();
    const hasContextSignal =
      !isCorrection &&
      (usage.inputTokens > 0 ||
        usage.outputTokens > 0 ||
        usage.cacheWriteTokens > 0 ||
        usage.cacheReadTokens > 0 ||
        (usage.reasoningTokens ?? 0) > 0);

    if (hasContextSignal) {
      this._currentContextSize = provider.computeContextSize
        ? provider.computeContextSize(usage)
        : usage.inputTokens + usage.cacheWriteTokens + usage.cacheReadTokens;
    }

    // Update context usage
    this._updateContextUsage();
    this._refreshSubagentTokens();

    // Send updated state to webview (coalesced)
    this._scheduleFlush('stats', 'burnRate');
    this._scheduleBillingBlockUpdate();
    this._schedulePanelsRefresh();
  }

  /** Advances the session's last-activity time from an event timestamp. */
  private _noteActivity(timestamp: Date | string | undefined): void {
    if (!timestamp) return;
    const ms = timestamp instanceof Date ? timestamp.getTime() : Date.parse(timestamp);
    if (Number.isFinite(ms) && ms > this._lastActivityMs) this._lastActivityMs = ms;
  }

  /** Keeps the last RECENT_USAGE_WINDOW_MS of token samples (bounded). */
  private _recordUsageSample(tokens: number, timestamp: Date): void {
    if (!(tokens > 0)) return;
    const at = timestamp instanceof Date ? timestamp : new Date(timestamp);
    if (Number.isNaN(at.getTime())) return;
    this._recentUsage.push({ timestamp: at, tokens });
    const cutoff = Date.now() - RECENT_USAGE_WINDOW_MS;
    while (
      this._recentUsage.length > RECENT_USAGE_MAX ||
      (this._recentUsage.length > 0 && this._recentUsage[0].timestamp.getTime() < cutoff)
    ) {
      this._recentUsage.shift();
    }
  }

  /**
   * Arms the trailing panel refresh. While the view is hidden nothing is
   * computed; the panels are marked stale and refreshed when it is shown.
   */
  private _schedulePanelsRefresh(): void {
    if (!this._view?.visible) {
      this._panelsStale = true;
      return;
    }
    if (this._panelsRefreshTimer) return;
    this._panelsRefreshTimer = setTimeout(() => {
      this._panelsRefreshTimer = undefined;
      this._refreshDerivedPanels();
    }, PANELS_REFRESH_MS);
  }

  /** Recomputes the derived Session-tab panels from the live monitor. */
  private _refreshDerivedPanels(): void {
    if (!this._view?.visible) {
      this._panelsStale = true;
      return;
    }
    this._panelsStale = false;
    if (!this._sessionMonitor.isActive()) return;
    try {
      this._repostLivenessIfChanged();
      const stats = this._sessionMonitor.getStatsView();
      this._syncDerivedPanels(stats);
      this._postContextHealth(stats);
      this._postTruncations(stats);
      this._postRicherPanels(stats);
      if (Date.now() - this._lastDecisionExtractMs >= DECISION_REFRESH_MS) {
        this._extractAndPersistDecisions();
      }
      this._scheduleFlush('stats');
    } catch (error) {
      logError('Dashboard: failed to refresh the session panels', error);
    }
  }

  /**
   * Subagents write their own transcripts, which the session watcher never
   * reads. Rescan them at most every SUBAGENT_TOKEN_REFRESH_MS (unchanged
   * transcripts cost one stat each) so the session total includes them.
   */
  private _refreshSubagentTokens(force = false): void {
    const now = Date.now();
    if (!force && now - this._lastSubagentTokenRefresh < SUBAGENT_TOKEN_REFRESH_MS) return;
    this._lastSubagentTokenRefresh = now;
    try {
      const stats = this._sessionMonitor.getSubagentStats();
      this._state.subagentTokens =
        stats.length > 0
          ? {
              count: stats.length,
              total: combineSessionTokenTotals({ inputTokens: 0, outputTokens: 0 }, stats)
                .subagentTotal.total,
            }
          : null;
    } catch (error) {
      log(`Subagent token refresh failed: ${error}`);
    }
  }

  /** Mark message kinds dirty and arm the trailing flush timer. */
  private _scheduleFlush(...kinds: DashboardFlushKind[]): void {
    for (const kind of kinds) this._dirty.add(kind);
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = undefined;
      this._flushDirty();
    }, DashboardViewProvider.FLUSH_MS);
  }

  /** Post each dirty message once, in a stable order. */
  private _flushDirty(): void {
    const kinds = new Set(this._dirty);
    this._dirty.clear();
    if (kinds.has('stats')) this._sendStateToWebview();
    if (kinds.has('timeline')) this._sendTimelineToWebview();
    if (kinds.has('toolAnalytics')) this._sendToolAnalyticsToWebview();
    if (kinds.has('plan')) this._sendPlanState();
    if (kinds.has('burnRate')) this._sendBurnRateUpdate();
  }

  /**
   * Handles tool analytics updates from SessionMonitor.
   */
  private _handleToolAnalytics(analytics: ToolAnalytics): void {
    this._toolAnalytics.set(analytics.name, analytics);
    this._updateToolAnalyticsState();
    this._scheduleFlush('toolAnalytics', 'plan');
    this._schedulePanelsRefresh();
  }

  /**
   * Handles timeline events from SessionMonitor.
   */
  private _handleTimelineEvent(event: TimelineEvent): void {
    this._noteActivity(event.timestamp);
    // Add to beginning
    this._timeline.unshift(event);

    // Cap at display limit
    if (this._timeline.length > MAX_DISPLAY_TIMELINE) {
      this._timeline = this._timeline.slice(0, MAX_DISPLAY_TIMELINE);
    }

    this._updateTimelineState();
    this._scheduleFlush('timeline');
    this._schedulePanelsRefresh();
  }

  /**
   * Converts internal tool analytics to display format.
   */
  private _updateToolAnalyticsState(): void {
    this._state.toolAnalytics = Array.from(this._toolAnalytics.values())
      .map((a) => ({
        name: a.name,
        totalCalls: a.completedCount,
        successRate: a.completedCount > 0 ? (a.successCount / a.completedCount) * 100 : 0,
        avgDuration: a.completedCount > 0 ? Math.round(a.totalDuration / a.completedCount) : 0,
        pendingCount: a.pendingCount,
      }))
      .sort((a, b) => b.totalCalls - a.totalCalls); // Sort by most used
  }

  /**
   * Converts internal timeline to display format.
   */
  private _updateTimelineState(): void {
    this._state.timeline = this._timeline.map((e) => ({
      type: e.type as
        | 'user_prompt'
        | 'tool_call'
        | 'tool_result'
        | 'error'
        | 'assistant_response'
        | 'compaction',
      time: new Date(e.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      description: e.description,
      isError: e.metadata?.isError,
      fullText: e.metadata?.fullText,
      noiseLevel: e.noiseLevel,
      isSidechain: e.isSidechain,
      contextBefore: e.metadata?.contextBefore,
      contextAfter: e.metadata?.contextAfter,
      tokensReclaimed: e.metadata?.tokensReclaimed,
    }));
  }

  /**
   * Sends tool analytics update to webview.
   */
  private _sendToolAnalyticsToWebview(): void {
    this._postMessage({
      type: 'updateToolAnalytics',
      analytics: this._state.toolAnalytics,
    });
  }

  /**
   * Sends timeline update to webview.
   */
  private _sendTimelineToWebview(): void {
    this._postMessage({
      type: 'updateTimeline',
      events: this._state.timeline,
    });
  }

  /**
   * Handles session start events.
   *
   * @param sessionPath - Path to the session file
   */
  private _handleSessionStart(sessionPath: string): void {
    log(`Dashboard: session started at ${sessionPath}`);
    this._state.sessionActive = true;
    this._clearSessionDerivedState();
    this._syncFromSessionMonitor();

    // Notify webview. The webview clears its lists on sessionStart, so the
    // new session's timeline and tools go out after it: a past session
    // replays without live events and would otherwise keep the old ones.
    this._postMessage({ type: 'sessionStart', sessionPath });
    this._sendStateToWebview();
    this._sendTimelineToWebview();
    this._sendToolAnalyticsToWebview();
    this._sendPlanState();
    this._sendBurnRateUpdate();
    this._sendSessionList();
  }

  /**
   * Handles a session file that was truncated, rewritten, or replaced. The
   * monitor replayed it without per-event notifications, so the running
   * totals built from `onTokenUsage` / `onTimelineEvent` are dropped and
   * rebuilt from the monitor, as on session start but for the same session.
   */
  private _handleSessionReset(event: SessionResetEvent): void {
    log(`Dashboard: session file ${event.reason}, rebuilt from ${event.sessionPath}`);
    this._clearSessionDerivedState();
    this._syncFromSessionMonitor();
    this._sendStateToWebview();
    this._sendPlanState();
    this._sendBurnRateUpdate();
    this._sendTimelineToWebview();
    this._sendToolAnalyticsToWebview();
  }

  /** Drops everything accumulated from the current session's events. */
  private _clearSessionDerivedState(): void {
    this._burnRateCalculator.reset();
    this._toolAnalytics.clear();
    this._timeline = [];
    this._state.toolAnalytics = [];
    this._state.timeline = [];
    this._state.errorDetails = [];
    this._state.compactions = [];
    this._state.contextAttribution = [];
    this._state.contextTimeline = [];
    this._state.permissionMode = undefined;
    this._state.subagentTokens = null;
    // Response times and the context window belong to the previous session's
    // model; a new session that has not answered yet has neither.
    this._state.latencyDisplay = undefined;
    this._lastModelId = undefined;
    this._lastSubagentTokenRefresh = 0;
    this._currentContextSize = 0;
    this._recentUsage = [];
    this._lastActivityMs = 0;
    // A summary describes one session; never show it for the next.
    this._cachedSummary = null;
  }

  /**
   * Handles session end events.
   */
  private _handleSessionEnd(): void {
    log('Dashboard: session ended');
    this._state.sessionActive = false;
    this._postMessage({ type: 'sessionEnd' });
    this._sendStateToWebview();
    this._sendSessionList();

    // Final decision extraction pass before session closes
    this._extractAndPersistDecisions();

    // Build and cache full session summary on session end
    this._buildAndSendSummary();

    // The extension saved the ended session's totals and plan (its listener
    // runs first): show them in History and Plan History without a reload.
    // A drilled-down view is left where the user put it.
    this._sendPlanHistory();
    if (this._historyRequested && this._drillDownStack.length === 0) {
      this._sendHistoricalData(this._currentHistoricalRange);
    }
  }

  /**
   * Handles discovery mode change events.
   * @param inDiscoveryMode - Whether the monitor is now in discovery mode
   */
  private _handleDiscoveryModeChange(inDiscoveryMode: boolean): void {
    log(`Dashboard: discovery mode changed to ${inDiscoveryMode}`);
    this._sendSessionList();
  }

  /**
   * Handles quota updates from QuotaService.
   * @param quota - Updated quota state
   */
  private _handleQuotaUpdate(quota: DashboardQuotaState): void {
    const quotaFailure = describeQuotaFailure(quota) ?? undefined;
    const origin = this._quotaOrigin(quota);
    // Every provider's latest sample is kept for state.json and the optional
    // cross-provider quota switcher; only the active provider's card is drawn
    // directly and alerted on by default.
    this._lastQuotaByProvider.set(origin, quota);
    const expected = this._expectedQuotaOrigin();
    if (origin === expected) {
      this._postMessage({ type: 'updateQuota', quota, quotaFailure });
      this._maybeEmitQuotaAlert(quota, quotaFailure);
    }
    this._postQuotaMap();
    void this._sendQuotaHistory();
    this._writeStateFile();
  }

  /** Push all known per-provider quotas so the webview can show switcher pills when 2+ exist. */
  private _accountReportRequest = 0;
  private async _sendAccountQuota(refresh: boolean, model = '') {
    const request = ++this._accountReportRequest;
    try {
      const { getAccountQuotaReport } = await import('sidekick-shared');
      const report = await getAccountQuotaReport({ refresh, model });
      if (request === this._accountReportRequest)
        this._postMessage({ type: 'accountQuota', report });
    } catch {
      if (request === this._accountReportRequest) this._postMessage({ type: 'accountQuota' });
    }
  }
  private _postQuotaMap(): void {
    const expected = this._expectedQuotaOrigin();
    const quotas: Partial<
      Record<QuotaProviderId, { quota: DashboardQuotaState; quotaFailure?: QuotaFailureDisplay }>
    > = {};
    for (const [providerId, sample] of this._lastQuotaByProvider.entries()) {
      if (sample.available || providerId === expected) {
        quotas[providerId] = {
          quota: sample,
          quotaFailure: describeQuotaFailure(sample) ?? undefined,
        };
      }
    }
    this._postMessage({ type: 'updateQuotaMap', quotas });
  }

  /** The quota origin the session provider's card shows (OpenCode shows z.ai). */
  private _expectedQuotaOrigin(): QuotaProviderId {
    const id = this._sessionMonitor.getProvider().id;
    if (id === 'codex') return 'codex';
    if (id === 'opencode') return 'zai';
    if (id === 'gemini') return 'gemini';
    if (id === 'antigravity') return 'antigravity';
    return 'claude-code';
  }

  /**
   * Runs the Claude subscription poller when visible under Claude Code, and the
   * Gemini watcher when visible under Gemini CLI or when Gemini credentials exist.
   * Also reads any local Antigravity status-line snapshot (zero network).
   */
  private _syncQuotaRefresh(): void {
    const activeId = this._sessionMonitor.getProvider().id;
    const visible = Boolean(this._view?.visible);
    if (this._quotaService) {
      if (visible && activeId === 'claude-code') {
        this._quotaService.startRefresh();
      } else {
        this._quotaService.stopRefresh();
      }
    }
    if (this._geminiQuotaWatcher) {
      if (visible && (activeId === 'gemini' || hasGeminiOauthCredentials())) {
        this._geminiQuotaWatcher.start();
      } else {
        this._geminiQuotaWatcher.stop();
      }
    }
    const agyCliAvailable = isAntigravityCliAvailable();
    if (
      visible &&
      !this._antigravityRefreshInFlight &&
      (activeId === 'antigravity' || agyCliAvailable || isAntigravityInstalled())
    ) {
      this._antigravityRefreshInFlight = true;
      void resolveQuota({
        providerId: 'antigravity',
        preferFresh: true,
        allowApi: agyCliAvailable,
      })
        .then((agQuota) => {
          if (agQuota.available || this._sessionMonitor.getProvider().id === 'antigravity') {
            this._lastQuotaByProvider.set('antigravity', agQuota);
            this._postQuotaMap();
            this._writeStateFile();
          }
        })
        .catch(() => {
          // Best-effort Antigravity quota refresh
        })
        .finally(() => {
          this._antigravityRefreshInFlight = false;
        });
    }
  }

  /**
   * The provider a quota sample describes. Samples from the resolver, the
   * Codex rate limits, z.ai, Gemini, Antigravity, and `QuotaService` are stamped;
   * an unstamped one is attributed to the session provider's quota provider.
   */
  private _quotaOrigin(quota: DashboardQuotaState): QuotaProviderId {
    if (quota.providerId) return quota.providerId;
    return this._expectedQuotaOrigin();
  }

  /**
   * Public `state.json` for external tools (tmux, menu bars): written on quota
   * updates and on the billing-block tick, only when something changed. Quota
   * is filed by the provider that produced each sample, keeping Claude, Codex,
   * Gemini CLI, and Antigravity side by side.
   */
  private _writeStateFile(): void {
    try {
      const providerId = this._sessionMonitor.getProvider().id;
      const accounts = getActiveAccountStatus(undefined, { selfHeal: false });
      const account =
        providerId === 'codex' && accounts.codex.present
          ? {
              providerId: 'codex' as const,
              id: accounts.codex.accountId ?? null,
              label: accounts.codex.label ?? null,
            }
          : providerId === 'gemini' && accounts.gemini?.present
            ? {
                providerId: 'gemini' as const,
                id: accounts.gemini.accountId ?? null,
                label: accounts.gemini.label ?? null,
              }
            : accounts.claude.present
              ? {
                  providerId: 'claude-code' as const,
                  id: accounts.claude.accountId ?? null,
                  label: accounts.claude.label ?? null,
                }
              : accounts.gemini?.present
                ? {
                    providerId: 'gemini' as const,
                    id: accounts.gemini.accountId ?? null,
                    label: accounts.gemini.label ?? null,
                  }
                : null;
      const geminiState = quotaToStateFile(this._lastQuotaByProvider.get('gemini') ?? null);
      const antigravityState = quotaToStateFile(
        this._lastQuotaByProvider.get('antigravity') ?? null,
      );
      writeStateFile({
        writer: 'vscode-dashboard',
        account,
        quota: {
          claude: quotaToStateFile(this._lastQuotaByProvider.get('claude-code') ?? null),
          codex: quotaToStateFile(this._lastQuotaByProvider.get('codex') ?? null),
          ...(geminiState ? { gemini: geminiState } : {}),
          ...(antigravityState ? { antigravity: antigravityState } : {}),
        },
        context: {
          usedPercentage: this._state.contextUsagePercent,
          contextWindowSize: this._getContextWindowLimit() || null,
          totalInputTokens:
            this._state.totalInputTokens +
            this._state.totalCacheReadTokens +
            this._state.totalCacheWriteTokens,
          totalOutputTokens: this._state.totalOutputTokens,
          totalTokens:
            summarizeTokens({
              inputTokens: this._state.totalInputTokens,
              outputTokens: this._state.totalOutputTokens,
              cacheWriteTokens: this._state.totalCacheWriteTokens,
              cacheReadTokens: this._state.totalCacheReadTokens,
            }).total + (this._state.subagentTokens?.total ?? 0),
        },
        session: {
          sessionId: this._sessionMonitor.getSessionId(),
          cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null,
          model: this._firstRawModelId(),
          // Nothing priced is unknown, not free.
          costUsd:
            this._state.unpricedModelIds?.length && !(this._state.totalCost > 0)
              ? null
              : this._state.totalCost,
          durationMs: null,
          linesAdded: this._state.fileChangeSummary?.totalAdditions ?? null,
          linesRemoved: this._state.fileChangeSummary?.totalDeletions ?? null,
          promptCacheHitRatio: null,
        },
        billingBlock: billingBlockToStateFile(this._lastBillingBlock),
      });
    } catch (error) {
      logError('Dashboard failed to write state.json', error);
    }
  }

  /** Minimum spacing between billing-block recomputations. */
  private static readonly BILLING_BLOCK_REFRESH_MS = 60_000;

  /**
   * Schedules a billing-block recomputation, at most once per minute. Token
   * usage arrives many times per minute; the collector caches sessions by
   * fingerprint, so a run that finds nothing changed is a few small reads.
   */
  private _scheduleBillingBlockUpdate(): void {
    if (this._billingBlockTimer || !this._view?.visible) return;
    const elapsed = Date.now() - this._billingBlockLastRunMs;
    const delay = Math.max(0, DashboardViewProvider.BILLING_BLOCK_REFRESH_MS - elapsed);
    this._billingBlockTimer = setTimeout(() => {
      this._billingBlockTimer = undefined;
      void this._sendBillingBlock();
    }, delay);
  }

  private _usageProviderFor(id: string): SessionProviderBase | null {
    const cached = this._usageProviders.get(id);
    if (cached) return cached;
    const created =
      id === 'codex'
        ? new CodexProvider({ includeCompressedRollouts: true })
        : id === 'opencode'
          ? new OpenCodeProvider()
          : id === 'gemini'
            ? new GeminiProvider()
            : id === 'antigravity'
              ? new AntigravityProvider()
              : id === 'claude-code'
                ? new ClaudeCodeProvider()
                : null;
    if (created) this._usageProviders.set(id, created);
    return created;
  }

  /**
   * Computes the active five-hour billing block from session logs (a local
   * estimate) and pairs it with the official status-line sample when one has
   * been persisted, then posts both to the webview.
   */
  private async _sendBillingBlock(): Promise<void> {
    const providerId = this._sessionMonitor.getProvider().id;
    // One run per provider at a time; a run for another provider (a switch
    // happened) is superseded, and its result is discarded when it lands.
    if (this._billingBlockInFlight === providerId) return;
    const generation = ++this._billingBlockGeneration;
    this._billingBlockInFlight = providerId;
    this._billingBlockLastRunMs = Date.now();
    const superseded = (): boolean =>
      generation !== this._billingBlockGeneration ||
      this._sessionMonitor.getProvider().id !== providerId;
    try {
      const provider = this._usageProviderFor(providerId);
      if (!provider) return;
      const now = new Date();
      const collected = await collectUsageEvents({
        providers: [provider],
        since: new Date(now.getTime() - 2 * BILLING_BLOCK_DURATION_MS),
        until: now,
      });
      const block = findActiveBillingBlock(computeBillingBlocks(collected.events, { now }));

      let official: BillingBlockOfficialSample | null = null;
      if (providerId === 'claude-code' || providerId === 'codex') {
        const quota = await resolveQuota({ providerId, allowApi: false, selfHeal: false });
        if (quota.available && quota.capturedSource === 'statusline') {
          official = {
            fiveHourUtilization: quota.fiveHour.utilization,
            fiveHourResetsAt: quota.fiveHour.resetsAt,
            sevenDayUtilization: quota.sevenDay.utilization,
            capturedAt: quota.capturedAt,
            ageMs: quota.ageMs,
            // Ultra has no five-hour window; the webview shows the weekly one instead.
            ...(quota.fiveHour.absent
              ? { fiveHourAbsent: true, sevenDayResetsAt: quota.sevenDay.resetsAt }
              : {}),
          };
        }
      }
      if (superseded()) return;
      this._lastBillingBlock = block;
      this._postMessage({ type: 'updateBillingBlock', block, official });
      this._writeStateFile();
    } catch (error) {
      logError('Dashboard failed to compute the billing block', error);
    } finally {
      if (generation === this._billingBlockGeneration) this._billingBlockInFlight = null;
    }
  }

  /**
   * First quota paint for the active session provider, through the shared
   * resolver so the card agrees with `sidekick quota` and the MCP facts server:
   * a fresh status-line, session, or API sample is shown without a network
   * round trip; otherwise the resolver falls through to the API and then to an
   * older snapshot labelled by age.
   */
  private async _sendProviderQuotaToWebview(): Promise<void> {
    const provider = this._sessionMonitor.getProvider();
    const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    try {
      if (provider.id === 'codex') {
        this._handleQuotaUpdate(await resolveQuota({ providerId: 'codex', workspacePath }));
        this._syncQuotaRefresh();
        return;
      }

      if (provider.id === 'gemini') {
        const geminiQuota = await Promise.resolve(provider.getQuotaFromSession?.() ?? null);
        this._handleQuotaUpdate(
          geminiQuota ?? (await resolveQuota({ providerId: 'gemini', workspacePath })),
        );
        this._syncQuotaRefresh();
        return;
      }

      if (provider.id === 'antigravity') {
        const agQuota = await Promise.resolve(provider.getQuotaFromSession?.() ?? null);
        this._handleQuotaUpdate(agQuota ?? resolveAntigravityQuota());
        this._syncQuotaRefresh();
        return;
      }

      const sessionQuota = await Promise.resolve(provider.getQuotaFromSession?.() ?? null);
      if (sessionQuota) {
        this._handleQuotaUpdate(sessionQuota);
        this._syncQuotaRefresh();
        return;
      }

      if (this._quotaService && provider.id === 'claude-code') {
        // The poller's first live fetch follows immediately, so this paint only
        // uses local samples (no API call) and never overwrites a cached value
        // with an "unavailable" placeholder.
        const local = await resolveQuota({
          providerId: 'claude-code',
          workspacePath,
          allowApi: false,
        });
        const cached = this._quotaService.getCachedQuota();
        if (local.available) {
          this._handleQuotaUpdate(local);
        } else if (cached) {
          this._handleQuotaUpdate(cached);
        }
        this._syncQuotaRefresh();
        return;
      }

      if (provider.id === 'claude-code') {
        // No poller (the extension started under another provider): one
        // resolver read still paints the card instead of leaving it empty.
        this._handleQuotaUpdate(await resolveQuota({ providerId: 'claude-code', workspacePath }));
        return;
      }

      // Hides the card (OpenCode without z.ai). Posted directly: it describes
      // no provider, so it must not be filed under one in state.json.
      this._postMessage({
        type: 'updateQuota',
        quota: {
          fiveHour: { utilization: 0, resetsAt: '' },
          sevenDay: { utilization: 0, resetsAt: '' },
          available: false,
        },
      });
    } catch (error) {
      logError('Dashboard failed to resolve provider quota', error);
    }
  }

  /**
   * Reads daily-bucket quota history for both providers in the current workspace
   * and posts a {@link QuotaHistoryPayload} to the webview heatmap.
   *
   * No-op when no workspace is open or when both providers have empty history.
   */
  private async _sendQuotaHistory(): Promise<void> {
    const workspaceId = getWorkspaceId();
    if (!workspaceId) return;
    const weeks = 13;
    const toMs = Date.now();
    // -1 because readQuotaHistoryDailyBuckets emits inclusive endpoints (start..end ⇒ end-start+1 buckets).
    const fromMs = toMs - (weeks * 7 - 1) * 86_400_000;
    const from = new Date(fromMs).toISOString();
    const to = new Date(toMs).toISOString();
    try {
      const [claude, codex, gemini, antigravity, zai] = await Promise.all([
        readQuotaHistoryDailyBuckets({ workspaceId, provider: 'claude', from, to }),
        readQuotaHistoryDailyBuckets({ workspaceId, provider: 'codex', from, to }),
        readQuotaHistoryDailyBuckets({ workspaceId, provider: 'gemini', from, to }),
        readQuotaHistoryDailyBuckets({ workspaceId, provider: 'antigravity', from, to }),
        readQuotaHistoryDailyBuckets({ workspaceId, provider: 'zai', from, to }),
      ]);
      const toCells = (
        buckets: Awaited<ReturnType<typeof readQuotaHistoryDailyBuckets>>,
      ): QuotaHistoryDailyCell[] =>
        buckets.map((b) => ({
          date: b.date,
          utilization: Math.max(b.maxUtilizationFiveHour, b.maxUtilizationSevenDay),
          unavailable: b.anyUnavailable,
          samples: b.samples,
        }));
      const claudeHasData = claude.some((b) => b.samples > 0);
      const codexHasData = codex.some((b) => b.samples > 0);
      const geminiHasData = gemini.some((b) => b.samples > 0);
      const antigravityHasData = antigravity.some((b) => b.samples > 0);
      const zaiHasData = zai.some((b) => b.samples > 0);
      const payload: QuotaHistoryPayload = {
        weeks,
        providers: {
          ...(claudeHasData ? { claude: { cells: toCells(claude) } } : {}),
          ...(codexHasData ? { codex: { cells: toCells(codex) } } : {}),
          ...(geminiHasData ? { gemini: { cells: toCells(gemini) } } : {}),
          ...(antigravityHasData ? { antigravity: { cells: toCells(antigravity) } } : {}),
          ...(zaiHasData ? { zai: { cells: toCells(zai) } } : {}),
        },
        generatedAt: new Date().toISOString(),
      };
      this._postMessage({ type: 'updateQuotaHistory', payload });
    } catch (err) {
      log(`Quota history read failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private _maybeEmitQuotaAlert(
    quota: DashboardQuotaState,
    quotaFailure?: QuotaFailureDisplay,
  ): void {
    const providerId = this._sessionMonitor.getProvider().id;
    // z.ai rides on OpenCode sessions, so an opencode session provider with
    // active z.ai routing also surfaces quota alerts.
    const supportsQuotaAlerts =
      providerId === 'claude-code' ||
      providerId === 'codex' ||
      providerId === 'gemini' ||
      providerId === 'antigravity' ||
      providerId === 'opencode';
    if (!supportsQuotaAlerts || quota.available || !quotaFailure) {
      this._lastQuotaAlertKey = null;
      return;
    }

    if (this._lastQuotaAlertKey === quotaFailure.alertKey) return;
    this._lastQuotaAlertKey = quotaFailure.alertKey;

    this._postMessage({
      type: 'notification',
      title: quotaFailure.title,
      body: [quotaFailure.message, quotaFailure.detail].filter(Boolean).join(' '),
      severity: quotaFailure.severity,
    });

    this._notificationPersistence?.addNotification({
      triggerId: `quota:${quotaFailure.alertKey}`,
      triggerName: 'Quota status',
      severity: quotaFailure.severity,
      title: quotaFailure.title,
      body: [quotaFailure.message, quotaFailure.detail].filter(Boolean).join(' '),
    });
  }

  /**
   * Handles latency updates from SessionMonitor.
   * @param stats - Updated latency statistics
   */
  private _handleLatencyUpdate(stats: LatencyStats): void {
    const display = this._formatLatencyDisplay(stats);
    this._state.latencyDisplay = display;
    this._postMessage({ type: 'updateLatency', latency: display });
  }

  /**
   * Handles compaction events from SessionMonitor.
   * Updates the compaction display list in the dashboard state.
   */
  private _handleCompaction(event: {
    contextBefore: number;
    contextAfter: number;
    tokensReclaimed: number;
    timestamp: Date;
    source: 'reported' | 'heuristic';
  }): void {
    const ledger = calculateCompactionLedger(
      [event],
      this._sessionMonitor.getStatsView().lastModelId,
    );
    const display: CompactionEventDisplay = {
      time: event.timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      contextBefore: event.contextBefore,
      contextAfter: event.contextAfter,
      tokensReclaimed: event.tokensReclaimed,
      reclaimedPercent:
        event.contextBefore > 0
          ? Math.round((event.tokensReclaimed / event.contextBefore) * 100)
          : 0,
      source: event.source,
      reestablishmentCostUsd: ledger.reestablishmentCostUsd,
    };

    if (!this._state.compactions) {
      this._state.compactions = [];
    }
    this._state.compactions.push(display);

    this._postMessage({
      type: 'updateCompactions',
      compactions: this._state.compactions,
    });

    // Also update context health after each compaction
    this._postContextHealth(this._sessionMonitor.getStatsView());
  }

  /** Context health chip (score and compaction count) for the current session. */
  private _postContextHealth(stats: Readonly<SessionStats>): void {
    this._postMessage({
      type: 'updateContextHealth',
      score: stats.contextHealth ?? 100,
      compactionCount: stats.compactionEvents?.length ?? 0,
    });
  }

  /**
   * Handles truncation events from SessionMonitor.
   * Posts truncation count and per-tool breakdown to the dashboard.
   */
  private _handleTruncation(): void {
    this._postTruncations(this._sessionMonitor.getStatsView());
  }

  /** Truncation count and per-tool breakdown for the current session (0 hides it). */
  private _postTruncations(stats: Readonly<SessionStats>): void {
    const byTool: Array<{ tool: string; count: number }> = [];
    if (stats.truncationEvents) {
      const toolCounts = new Map<string, number>();
      for (const te of stats.truncationEvents) {
        toolCounts.set(te.toolName, (toolCounts.get(te.toolName) || 0) + 1);
      }
      for (const [tool, count] of toolCounts) {
        byTool.push({ tool, count });
      }
    }
    this._postMessage({
      type: 'updateTruncations',
      count: stats.truncationCount ?? 0,
      byTool,
    });
  }

  /**
   * Formats latency statistics for display in the dashboard.
   * @param stats - Raw latency statistics
   * @returns Formatted display values
   */
  private _formatLatencyDisplay(stats: LatencyStats): LatencyDisplay {
    if (stats.completedCycles === 0) {
      return {
        avgFirstToken: '-',
        maxFirstToken: '-',
        lastFirstToken: '-',
        avgTotal: '-',
        cycleCount: 0,
        hasData: false,
      };
    }

    return {
      avgFirstToken: this._formatDuration(stats.avgFirstTokenLatencyMs),
      maxFirstToken: this._formatDuration(stats.maxFirstTokenLatencyMs),
      lastFirstToken:
        stats.lastFirstTokenLatencyMs !== null
          ? this._formatDuration(stats.lastFirstTokenLatencyMs)
          : '-',
      avgTotal: this._formatDuration(stats.avgTotalResponseTimeMs),
      cycleCount: stats.completedCycles,
      hasData: true,
    };
  }

  /**
   * Formats a duration in milliseconds for display.
   * < 1s -> "0.Xs"
   * 1-60s -> "Xs"
   * > 60s -> "Xm Ys"
   *
   * @param ms - Duration in milliseconds
   * @returns Formatted duration string
   */
  private _formatDuration(ms: number): string {
    return formatDurationMs(ms);
  }

  /**
   * Syncs state from SessionMonitor stats.
   */
  /**
   * Model breakdown, total cost, and unpriced models from the monitor's
   * per-model rows. Both the token hot path and a rebuild price through here
   * (and so does the session summary), so their totals agree. Unpriced usage
   * contributes 0 and marks its row `priced: false`, which the webview renders
   * as "—" rather than "$0".
   */
  private _applyModelCosts(modelUsage: ReadonlyMap<string, ModelUsageEntry>): void {
    const priced = priceSessionModelUsage(modelUsage);
    this._state.modelBreakdown = priced.rows.map((row) => ({
      model: row.model,
      calls: row.calls,
      tokens: row.tokens,
      cost: row.cost,
      priced: row.priced,
    }));
    this._state.totalCost = priced.totalCost;
    this._state.unpricedModelIds =
      priced.unpricedModelIds.length > 0 ? priced.unpricedModelIds : undefined;
  }

  /**
   * The session's first model as the provider reported it (`[1m]`, dates and
   * prefixes kept); model rows are keyed by `canonicalModelId`.
   */
  private _firstRawModelId(): string | null {
    const first = this._sessionMonitor.getStatsView().modelUsage.entries().next().value as
      | [string, ModelUsageEntry]
      | undefined;
    if (!first) return null;
    return Object.keys(first[1].pricing ?? {})[0] ?? first[0];
  }

  /** Re-price the session after a pricing change (catalog refresh, custom pricing). */
  refreshCosts(): void {
    this._applyModelCosts(this._sessionMonitor.getStatsView().modelUsage);
    this._scheduleFlush('stats');
  }

  private _syncFromSessionMonitor(): void {
    const stats: SessionStats = this._sessionMonitor.getStats();

    this._state.compactions = [];
    this._state.contextAttribution = [];
    this._state.contextTimeline = [];
    this._state.permissionMode = undefined;

    log(
      `Sync from SessionMonitor - input: ${stats.totalInputTokens}, output: ${stats.totalOutputTokens}, cacheWrite: ${stats.totalCacheWriteTokens}, cacheRead: ${stats.totalCacheReadTokens}, contextSize: ${stats.currentContextSize}, recentEvents: ${stats.recentUsageEvents.length}`,
    );

    this._state.totalInputTokens = stats.totalInputTokens;
    this._state.totalOutputTokens = stats.totalOutputTokens;
    this._state.totalCacheWriteTokens = stats.totalCacheWriteTokens;
    this._state.totalCacheReadTokens = stats.totalCacheReadTokens;
    this._state.lastUpdated = stats.lastUpdated.toISOString();
    this._state.sessionActive = this._sessionMonitor.isActive();

    if (stats.lastModelId) {
      this._lastModelId = stats.lastModelId;
    }

    // Sync context size from session BEFORE calculating usage percentage
    this._currentContextSize = stats.currentContextSize;
    this._refreshSubagentTokens(true);

    // Rebuild model breakdown with costs
    this._applyModelCosts(stats.modelUsage);

    // Calculate context window usage (uses _currentContextSize synced above)
    this._updateContextUsage();

    // Sync tool analytics
    this._toolAnalytics = new Map(stats.toolAnalytics);
    this._updateToolAnalyticsState();

    // Sync timeline
    this._timeline = [...stats.timeline].slice(0, MAX_DISPLAY_TIMELINE);
    this._updateTimelineState();

    // Re-seed the burn rate from this session's recent samples, so a webview
    // reload mid-session keeps tok/min (the monitor keeps no such samples).
    this._burnRateCalculator.reset();
    for (const event of this._recentUsage) {
      this._burnRateCalculator.addEvent(event.tokens, event.timestamp);
    }

    // Sync latency stats (none recorded hides the section rather than
    // leaving the previous session's numbers)
    this._state.latencyDisplay = stats.latencyStats
      ? this._formatLatencyDisplay(stats.latencyStats)
      : undefined;

    // Sync compaction events
    if (stats.compactionEvents && stats.compactionEvents.length > 0) {
      this._state.compactions = stats.compactionEvents.map((e) => ({
        time: e.timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        contextBefore: e.contextBefore,
        contextAfter: e.contextAfter,
        tokensReclaimed: e.tokensReclaimed,
        reclaimedPercent:
          e.contextBefore > 0 ? Math.round((e.tokensReclaimed / e.contextBefore) * 100) : 0,
        source: e.source,
        reestablishmentCostUsd: calculateCompactionLedger([e], stats.lastModelId)
          .reestablishmentCostUsd,
      }));
    }

    this._syncDerivedPanels(stats);
    this._postContextHealth(stats);
    this._postTruncations(stats);

    // Send richer panel updates (debounced)
    this._sendRicherPanelUpdates();
  }

  /**
   * The Session-tab panels derived from the whole session: errors, file
   * changes, context attribution, per-turn breakdown, context waterfall, and
   * the analytics charts. Run on attach/reset and, throttled, while live.
   */
  private _syncDerivedPanels(stats: Readonly<SessionStats>): void {
    // Sync error details (copied: a stats view's arrays belong to the monitor)
    this._state.errorDetails = Array.from(stats.errorDetails.entries()).map(([type, messages]) => ({
      type,
      count: messages.length,
      messages: [...messages],
    }));

    // Compute file change summary
    this._state.fileChangeSummary = this._computeFileChangeSummary(stats.toolCalls);

    // Sync context attribution
    this._state.contextAttribution = [];
    if (stats.contextAttribution) {
      const attr = stats.contextAttribution;
      const total =
        attr.systemPrompt +
        attr.userMessages +
        attr.assistantResponses +
        attr.toolInputs +
        attr.toolOutputs +
        attr.thinking +
        attr.other;

      if (total > 0) {
        this._state.contextAttribution = Object.entries(attr)
          .filter(([, tokens]) => tokens > 0)
          .map(([category, tokens]) => ({
            category: ATTRIBUTION_LABELS[category as AttributionCategory] || category,
            tokens,
            percent: Math.round((tokens / total) * 100),
            // Consumed only as CSS, so a var() reference re-themes for free.
            color: ATTRIBUTION_VARS[category as AttributionCategory]
              ? attributionVarRef(category as AttributionCategory)
              : attributionVarRef('other'),
          }))
          .sort((a, b) => b.tokens - a.tokens);
      }
    }

    // Sync turn attributions
    if (stats.turnAttributions && stats.turnAttributions.length > 0) {
      const turnDisplays = stats.turnAttributions.map((turn) => {
        const bd = turn.breakdown;
        const turnTotal =
          bd.systemPrompt +
          bd.userMessages +
          bd.assistantResponses +
          bd.toolInputs +
          bd.toolOutputs +
          bd.thinking +
          bd.other;
        const categories = Object.entries(bd)
          .filter(([, tokens]) => tokens > 0)
          .map(([cat, tokens]) => ({
            category: ATTRIBUTION_LABELS[cat as AttributionCategory] || cat,
            tokens,
            percent: turnTotal > 0 ? Math.round((tokens / turnTotal) * 100) : 0,
            // The webview re-derives this from the label for its canvas, so
            // this value only has to be a valid CSS color.
            color: ATTRIBUTION_VARS[cat as AttributionCategory]
              ? attributionVarRef(cat as AttributionCategory)
              : attributionVarRef('other'),
          }));

        return {
          turnIndex: turn.turnIndex,
          time: new Date(turn.timestamp).toLocaleTimeString([], {
            hour: 'numeric',
            minute: '2-digit',
          }),
          role: turn.role,
          inputTokens: turn.inputTokens,
          outputTokens: turn.outputTokens,
          categories,
        };
      });

      this._postMessage({ type: 'updateTurnAttributions', turns: turnDisplays });
    } else {
      this._postMessage({ type: 'updateTurnAttributions', turns: [] });
    }

    // Sync permission mode and context timeline into state
    const aggregatedMetrics = this._sessionMonitor.getAggregatedMetrics?.();
    if (aggregatedMetrics) {
      this._lastActivityMs = Math.max(
        this._lastActivityMs,
        aggregatedMetrics.lastEventTime ? Date.parse(aggregatedMetrics.lastEventTime) || 0 : 0,
      );
      this._state.permissionMode = aggregatedMetrics.permissionMode ?? undefined;
      this._state.contextTimeline = aggregatedMetrics.contextTimeline ?? [];
      if (aggregatedMetrics.errorRollup.totalFailures > 0) {
        this._state.errorDetails = aggregatedMetrics.errorRollup.byToolCategory.map((entry) => ({
          type: `${entry.tool} · ${entry.category}`,
          count: entry.count,
          messages: [`${entry.count} ${entry.category} failure${entry.count === 1 ? '' : 's'}`],
        }));
      }
    }

    // Sync context waterfall
    {
      const waterfallDisplay = {
        points: (stats.contextTimeline ?? []).map((p) => ({
          time: new Date(p.timestamp).toLocaleTimeString([], {
            hour: 'numeric',
            minute: '2-digit',
          }),
          tokens: p.inputTokens,
          turnIndex: p.turnIndex,
        })),
        compactions: (stats.compactionEvents || []).map((c) => ({
          time: c.timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          before: c.contextBefore,
          after: c.contextAfter,
        })),
      };

      this._postMessage({ type: 'updateContextWaterfall', waterfall: waterfallDisplay });
    }

    // Send analytics data (tool frequency, patterns, heatmap)
    if (aggregatedMetrics) {
      this._postMessage({
        type: 'updateAnalytics',
        analytics: {
          toolFrequency: aggregatedMetrics.toolFrequency ?? [],
          wordFrequency: aggregatedMetrics.wordFrequency ?? [],
          patterns: aggregatedMetrics.patterns ?? [],
          heatmapBuckets: aggregatedMetrics.heatmapBuckets ?? [],
        },
      });
    }
  }

  /**
   * Sends notification history to webview.
   */
  private _sendNotificationHistoryToWebview(): void {
    if (!this._notificationPersistence) return;

    const notifications = this._notificationPersistence.getNotifications(50);
    const unreadCount = this._notificationPersistence.getUnreadCount();

    const displays = notifications.map((n) => ({
      id: n.id,
      triggerId: n.triggerId,
      triggerName: n.triggerName,
      severity: n.severity,
      title: n.title,
      body: n.body,
      time: new Date(n.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      isRead: n.isRead,
    }));

    this._postMessage({ type: 'updateNotificationHistory', notifications: displays, unreadCount });
  }

  /**
   * Computes file change summary from tool calls.
   *
   * Aggregates additions and deletions across all Write, Edit, and MultiEdit
   * tool calls, counting unique files modified.
   */
  private _computeFileChangeSummary(toolCalls: ToolCall[]): {
    totalFilesChanged: number;
    totalAdditions: number;
    totalDeletions: number;
    costPerChangedLine: number | null;
  } {
    const FILE_TOOLS = ['Write', 'Edit', 'MultiEdit'];
    const filesModified = new Set<string>();
    let totalAdditions = 0;
    let totalDeletions = 0;

    for (const call of toolCalls) {
      if (FILE_TOOLS.includes(call.name)) {
        const filePath = call.input.file_path as string;
        if (filePath) {
          filesModified.add(filePath);
        }

        const changes = calculateLineChanges(call.name, call.input);
        totalAdditions += changes.additions;
        totalDeletions += changes.deletions;
      }
    }

    return {
      totalFilesChanged: filesModified.size,
      totalAdditions,
      totalDeletions,
      costPerChangedLine:
        totalAdditions + totalDeletions > 0
          ? this._state.totalCost / (totalAdditions + totalDeletions)
          : null,
    };
  }

  /**
   * Sends current state to the webview.
   */
  private _sendStateToWebview(): void {
    this._postMessage({ type: 'updateStats', state: statsPayload(this._state) });
  }

  /** Sends plan state only on initialization and plan-relevant events. */
  private _sendPlanState(): void {
    const plan = this._sessionMonitor.getStatsView().planState;
    this._postMessage({
      type: 'updatePlan',
      plan: plan
        ? {
            title: plan.title ?? 'Plan',
            active: plan.active,
            completionRate: plan.completionRate ?? 0,
            totalDurationMs: plan.totalDurationMs,
            steps: plan.steps.map((step) => ({
              id: step.id,
              description: step.description,
              status: step.status,
              phase: step.phase,
              complexity: step.complexity,
              durationMs: step.durationMs,
              tokensUsed: step.tokensUsed,
              toolCalls: step.toolCalls,
              errorMessage: step.errorMessage,
            })),
            rawMarkdown: plan.rawMarkdown,
          }
        : null,
    });
  }

  /**
   * Sends historical plan analytics to the webview.
   */
  private _sendPlanHistory(): void {
    if (!this._planPersistenceService) return;

    const plans = this._planPersistenceService.getPlans();
    if (plans.length === 0) return;

    const completedPlans = plans.filter((p) => p.status === 'completed').length;
    const failedPlans = plans.filter((p) => p.status === 'failed').length;
    const avgCompletionRate = plans.reduce((s, p) => s + p.completionRate, 0) / plans.length;

    const plansWithDuration = plans.filter(
      (p) => p.totalDurationMs != null && p.totalDurationMs > 0,
    );
    const avgDurationMs =
      plansWithDuration.length > 0
        ? plansWithDuration.reduce((s, p) => s + (p.totalDurationMs || 0), 0) /
          plansWithDuration.length
        : 0;

    const avgStepsPerPlan = plans.reduce((s, p) => s + p.steps.length, 0) / plans.length;

    const plansWithTokens = plans.filter((p) => p.totalTokensUsed != null && p.totalTokensUsed > 0);
    const avgTokensPerPlan =
      plansWithTokens.length > 0
        ? plansWithTokens.reduce((s, p) => s + (p.totalTokensUsed || 0), 0) / plansWithTokens.length
        : 0;

    const plansWithCost = plans.filter((p) => p.totalCostUsd != null && p.totalCostUsd > 0);
    const avgCostPerPlan =
      plansWithCost.length > 0
        ? plansWithCost.reduce((s, p) => s + (p.totalCostUsd || 0), 0) / plansWithCost.length
        : 0;

    const recentPlans = plans.slice(0, 10).map((p) => ({
      title: p.title,
      status: p.status,
      completionRate: p.completionRate,
      createdAt: p.createdAt,
      source: p.source,
      stepCount: p.steps.length,
    }));

    this._postMessage({
      type: 'updatePlanHistory',
      history: {
        totalPlans: plans.length,
        completedPlans,
        failedPlans,
        avgCompletionRate,
        avgDurationMs,
        avgStepsPerPlan,
        avgTokensPerPlan,
        avgCostPerPlan,
        recentPlans,
      },
    });
  }

  /**
   * Public method to generate and send session summary on demand.
   * Triggered by the sidekick.generateSessionSummary command.
   */
  generateSummaryOnDemand(): void {
    // Same rules as the Summary tab's own request (no zero summary when no
    // session is attached).
    this._handleRequestSessionSummary();
  }

  /**
   * Public method to refresh historical data display.
   *
   * Called after retroactive import completes to update the History tab.
   */
  refresh(): void {
    // Re-send historical data to the webview, back at the top level
    this._drillDownStack = [];
    this._sendHistoricalData(this._currentHistoricalRange);
  }

  /**
   * Public method to refresh session-related panels and provider info.
   */
  refreshSessionView(): void {
    this._suppressSessionListUpdates = false;
    // Reset timeline and tool analytics for the new provider/session
    this._timeline = [];
    this._toolAnalytics.clear();
    this._state.timeline = [];
    this._state.toolAnalytics = [];
    this._state.errorDetails = [];
    this._state.latencyDisplay = undefined;
    this._lastModelId = undefined;

    this._syncFromSessionMonitor();
    this._sendStateToWebview();
    this._sendPlanState();
    this._sendBurnRateUpdate();
    this._sendTimelineToWebview();
    this._sendToolAnalyticsToWebview();
    this._sendSessionList();
    this._sendProviderInfo();

    // The billing block and quota describe one provider: clear the old block
    // and recompute for the new provider, and run the Claude poller only for
    // Claude Code.
    this._lastBillingBlock = null;
    this._postMessage({ type: 'updateBillingBlock', block: null, official: null });
    void this._sendBillingBlock();
    this._syncQuotaRefresh();
    void this._sendProviderQuotaToWebview();
  }

  /**
   * Sends burn rate and session timing update to the webview.
   */
  private _sendBurnRateUpdate(): void {
    const stats = this._sessionMonitor.getStatsView();
    this._postMessage({
      type: 'updateBurnRate',
      burnRate: this._burnRateCalculator.calculateBurnRate(),
      sessionStartTime: stats.sessionStartTime?.toISOString() ?? null,
      lastActivityTime:
        this._lastActivityMs > 0 ? new Date(this._lastActivityMs).toISOString() : null,
    });
  }

  /** While visible, re-send Duration and tok/min every BURN_RATE_TICK_MS so they age when idle. */
  private _startBurnRateTicker(): void {
    if (this._burnRateTimer) return;
    this._burnRateTimer = setInterval(() => {
      if (this._view?.visible && this._sessionMonitor.isActive()) {
        this._sendBurnRateUpdate();
        // Live decays to Viewing once the session goes quiet.
        try {
          this._repostLivenessIfChanged();
        } catch (error) {
          logError('Dashboard: failed to re-check session liveness', error);
        }
      }
    }, BURN_RATE_TICK_MS);
  }

  private _stopBurnRateTicker(): void {
    if (this._burnRateTimer) {
      clearInterval(this._burnRateTimer);
      this._burnRateTimer = undefined;
    }
  }

  /**
   * Sends the list of available sessions to the webview.
   */
  private _sendSessionList(): void {
    if (this._suppressSessionListUpdates) {
      return;
    }
    const groups = this._sessionMonitor.getAllSessionsGrouped();
    const customPath = this._sessionMonitor.getCustomPath();
    this._sendSessionAvailability();
    this._postMessage({
      type: 'updateSessionList',
      groups,
      isPinned: this._sessionMonitor.isPinned(),
      isUsingCustomPath: this._sessionMonitor.isUsingCustomPath(),
      customPathDisplay: customPath ? this._getShortPath(customPath) : null,
    });
  }

  /** Whether the attached session counts as live (same rule as the other views). */
  private _isAttachedSessionLive(): boolean | undefined {
    if (!this._sessionMonitor.isActive()) return undefined;
    return getSessionLiveness(this._sessionMonitor) === 'live';
  }

  /**
   * The status pill only changes when availability is posted, which used to
   * happen only with the session list. Re-send it when Live/Viewing flips.
   */
  private _repostLivenessIfChanged(): void {
    if (this._suppressSessionListUpdates) return;
    if (this._isAttachedSessionLive() !== this._lastLivePosted) this._sendSessionAvailability();
  }

  /** Sends whether a session is attached, live, paused or unavailable. */
  private _sendSessionAvailability(): void {
    const customPath = this._sessionMonitor.getCustomPath();
    const provider = this._sessionMonitor.getProvider();
    const workspacePath =
      this._sessionMonitor.getWorkspacePath() ??
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ??
      null;
    const operation = provider.getLastOperationStatus?.();
    const runtime = provider.getRuntimeStatus?.();
    const issue = operation
      ? !operation.usable && operation.runtimeStatus
      : runtime && !runtime.available && runtime;
    // Attached is not live: the session file's own recency says which, by the
    // same rule as the other views (independent of the capped session list).
    const live = this._isAttachedSessionLive();
    this._lastLivePosted = live;
    this._postMessage({
      type: 'updateSessionAvailability',
      availability: {
        status: this._sessionMonitor.isStopped()
          ? 'paused'
          : this._sessionMonitor.isActive()
            ? 'active'
            : issue
              ? 'unavailable'
              : 'empty',
        live,
        providerName: provider.displayName,
        workspacePath,
        sessionDirectory:
          customPath ?? (workspacePath ? provider.getSessionDirectory(workspacePath) : null),
        message: issue ? issue.message : undefined,
      },
    });
  }

  /**
   * Sends the current session provider info to the webview.
   */
  private _sendProviderInfo(): void {
    const provider = this._sessionMonitor.getProvider();
    this._postMessage({
      type: 'updateSessionProvider',
      providerId: provider.id,
      displayName: provider.displayName,
    });
    this._syncProviderStatusCards();
    this._syncPeakHoursCard();
  }

  /**
   * The Event Log checkbox writes the setting where it is currently defined:
   * a workspace value overrides a global one, so writing Global under it
   * changed nothing while the box showed it on. The extension's settings
   * listener applies the logger once the write lands; a failed write puts
   * the box back.
   */
  private async _toggleEventLog(enabled: boolean): Promise<void> {
    log(`Dashboard: event log toggled: ${enabled}`);
    const config = vscode.workspace.getConfiguration('sidekick');
    const target =
      config.inspect<boolean>('enableEventLog')?.workspaceValue !== undefined
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;
    try {
      await config.update('enableEventLog', enabled, target);
    } catch (error) {
      logError('Dashboard: could not change the Event Log setting', error);
      this._sendEventLogState();
    }
  }

  /**
   * Sends the current event log enabled state to the webview.
   */
  private _sendEventLogState(): void {
    const enabled = vscode.workspace
      .getConfiguration('sidekick')
      .get<boolean>('enableEventLog', false);
    this._postMessage({ type: 'syncEventLogState', enabled });
  }

  /**
   * The custom session folder as it really is, `~`-abbreviated under home.
   * Decoding the folder name (`-Users-x-code-sidekick-agent-hub`) turned
   * every hyphen into a slash, so names with hyphens read as wrong paths.
   */
  private _getShortPath(fullPath: string): string {
    const home = os.homedir();
    return fullPath === home || fullPath.startsWith(home + path.sep)
      ? '~' + fullPath.slice(home.length)
      : fullPath;
  }

  /**
   * Serializes data to JSON that's safe to embed in an HTML <script> tag.
   * Escapes sequences that would break HTML parsing or template literals.
   */
  private _safeJsonForScript(data: unknown): string {
    return safeJsonForScript(data);
  }

  /**
   * Gets the context window limit from the session provider.
   */
  private _getContextWindowLimit(): number {
    const provider = this._sessionMonitor.getProvider();
    return provider.getContextWindowLimit?.(this._lastModelId) ?? DEFAULT_CONTEXT_WINDOW;
  }

  /**
   * Updates context window usage percentage.
   * Uses the actual context size from the most recent message, not cumulative tokens.
   */
  private _updateContextUsage(): void {
    // Context window = actual tokens in context from most recent message
    // This is input + cache_write + cache_read tokens
    this._state.contextUsagePercent =
      (this._currentContextSize / this._getContextWindowLimit()) * 100;
  }

  /**
   * Posts a message to the webview.
   *
   * @param message - Message to post
   */
  private _postMessage(message: DashboardMessage): void {
    this._view?.webview.postMessage(message);
  }

  /**
   * Sends provider-scoped status cards to the webview and clears stale cards.
   */
  private _syncProviderStatusCards(): void {
    const providerId = this._sessionMonitor.getProvider().id as DashboardSessionProviderId;
    const { claude, openai } = scopeProviderStatuses(
      providerId,
      this._providerStatusService?.getCachedStatus(),
      this._providerStatusService?.getCachedOpenAIStatus(),
    );

    this._postMessage({
      type: 'updateProviderStatus',
      display: formatProviderStatusDisplay('Claude', claude),
    });
    this._postMessage({
      type: 'updateOpenAIStatus',
      display: formatProviderStatusDisplay('OpenAI', openai),
    });
  }

  /**
   * Posts the current peak-hours state to the webview. Pushes `null` when
   * gated off (wrong provider, setting disabled, or fetch unavailable) so
   * the UI clears any stale pill.
   */
  private _syncPeakHoursCard(): void {
    const providerId = this._sessionMonitor.getProvider().id;
    const status = scopePeakHoursToSessionProvider(
      providerId,
      this._peakHoursService?.getCachedStatus() ?? null,
    );
    this._postMessage({ type: 'updatePeakHours', status });
  }

  /**
   * Generates HTML content for the webview.
   *
   * @param webview - The webview to generate HTML for
   * @returns HTML string for the webview
   */
  /** Parsed changelog, read once. */
  private _getChangelogEntries(): ChangelogEntry[] {
    if (this._changelogEntries) return this._changelogEntries;
    try {
      const raw = fs.readFileSync(path.join(this._extensionUri.fsPath, 'CHANGELOG.md'), 'utf-8');
      this._changelogEntries = parseChangelog(raw, 5);
    } catch {
      /* graceful fallback — no modal available */
      this._changelogEntries = [];
    }
    return this._changelogEntries;
  }

  private _getHtmlForWebview(webview: vscode.Webview): string {
    const nonce = getNonce();
    const webviewUri = (...segments: string[]): string =>
      String(webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, ...segments)));

    // Version badge + modal. Cached on the instance: this is a shipped
    // extension asset, immutable for the process lifetime, and the read was
    // happening on every resolve — including every collapse/expand cycle.
    const changelogEntries = this._getChangelogEntries();
    const extVersion =
      vscode.extensions.getExtension('CesarAndresLopez.sidekick-for-max')?.packageJSON?.version ||
      changelogEntries[0]?.version ||
      '?';
    const extDate = changelogEntries[0]?.date || '';

    // Cheap flags only: the session groups arrive through `updateSessionList`
    // once the webview posts `webviewReady`, so resolving the view no longer
    // walks the session corpus synchronously.
    const initialCustomPath = this._sessionMonitor.getCustomPath();
    const initialProvider = this._sessionMonitor.getProvider();
    const init: DashboardInit = {
      session: {
        groups: null,
        isPinned: this._sessionMonitor.isPinned(),
        isUsingCustomPath: this._sessionMonitor.isUsingCustomPath(),
        customPathDisplay: initialCustomPath ? this._getShortPath(initialCustomPath) : null,
        providerId: initialProvider.id,
        providerName: initialProvider.displayName,
      },
      changelog: changelogEntries,
      attributionVars: attributionVarsByLabel(),
    };

    return renderDashboardHtml({
      nonce,
      cspSource: webview.cspSource,
      chartjsUri: webviewUri('out', 'webview', 'chartjs-vendor.js'),
      scriptUri: webviewUri('out', 'webview', 'dashboard.js'),
      iconUri: webviewUri('images', 'icon.png'),
      extVersion,
      extDate,
      initJson: this._safeJsonForScript(init),
      eventLogDir: displayConfigPath('event-logs'),
    });
  }

  /**
   * Disposes of all resources.
   */
  dispose(): void {
    // Final extraction as safety net before teardown
    try {
      this._extractAndPersistDecisions();
    } catch {
      // Best-effort — don't block dispose
    }
    if (this._richerPanelTimer) {
      clearTimeout(this._richerPanelTimer);
    }
    if (this._panelsRefreshTimer) {
      clearTimeout(this._panelsRefreshTimer);
      this._panelsRefreshTimer = undefined;
    }
    this._stopBurnRateTicker();
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = undefined;
    }
    this._dirty.clear();
    if (this._billingBlockTimer) {
      clearTimeout(this._billingBlockTimer);
      this._billingBlockTimer = undefined;
    }
    for (const provider of this._usageProviders.values()) provider.dispose();
    this._usageProviders.clear();
    this._phrases.stop();
    this._disposeViewBindings();
    this._view = undefined;
    this._disposables.forEach((d) => d.dispose());
    this._disposables = [];
    log('DashboardViewProvider disposed');
  }
}
