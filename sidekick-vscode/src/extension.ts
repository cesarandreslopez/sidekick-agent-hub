/**
 * @fileoverview VS Code extension providing Sidekick Agent Hub inline completions.
 *
 * This extension uses Claude via the Agent SDK (Max subscription), an API key,
 * OpenCode or Codex to provide code suggestions on request. It registers an
 * inline completion provider that sends code context to the model and displays
 * suggestions.
 *
 * Features:
 * - On-demand inline completions
 * - Code transformation via selection and instruction
 * - Configurable debounce delay
 * - Toggle enable/disable via command
 * - Manual trigger via keyboard shortcut (Ctrl+K Ctrl+Shift+Space)
 * - Model selection (haiku for speed, sonnet/opus for quality)
 *
 * @module extension
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { AuthService } from './services/AuthService';
import { CompletionService } from './services/CompletionService';
import { warmupSdk } from './services/MaxSubscriptionClient';
import { GitService } from './services/GitService';
import { CommitMessageService } from './services/CommitMessageService';
import { DocumentationService } from './services/DocumentationService';
import { ExplanationService } from './services/ExplanationService';
import { ErrorExplanationService } from './services/ErrorExplanationService';
import { InlineChatService } from './services/InlineChatService';
import { PreCommitReviewService } from './services/PreCommitReviewService';
import { PrDescriptionService } from './services/PrDescriptionService';
import { getTimeoutManager, type RetryAttempt } from './services/TimeoutManager';
import { SessionMonitor } from './services/SessionMonitor';
import { detectProvider } from './services/providers/ProviderDetector';
import { CodexSessionProvider } from './services/providers/CodexSessionProvider';
import { SessionFolderPicker } from './services/SessionFolderPicker';
import { MonitorStatusBar } from './services/MonitorStatusBar';
import { QuotaService } from './services/QuotaService';
import { ProviderStatusService } from './services/ProviderStatusService';
import { PeakHoursService } from './services/PeakHoursService';
import { HistoricalDataService } from './services/HistoricalDataService';
import { RetroactiveDataLoader } from './services/RetroactiveDataLoader';
import { SessionAnalyzer } from './services/SessionAnalyzer';
import { GuidanceAdvisor } from './services/GuidanceAdvisor';
import { HandoffService } from './services/HandoffService';
import { SessionSummaryService } from './services/SessionSummaryService';
import { ClaudeStatuslineInstaller } from './services/ClaudeStatuslineInstaller';
import { resolveInstructionTarget } from './types/instructionFile';
import { DEFAULT_CONTEXT_WINDOW } from './constants';
import { NotificationTriggerService } from './services/NotificationTriggerService';
import { SessionEventLogger } from './services/SessionEventLogger';
import { ConversationViewProvider } from './providers/ConversationViewProvider';
import { CrossSessionSearch } from './services/CrossSessionSearch';
import { ToolInspectorProvider } from './providers/ToolInspectorProvider';
import { InlineCompletionProvider } from './providers/InlineCompletionProvider';
import { InlineChatProvider } from './providers/InlineChatProvider';
import { ExplainViewProvider } from './providers/ExplainViewProvider';
import { ErrorExplanationProvider } from './providers/ErrorExplanationProvider';
import { ErrorViewProvider } from './providers/ErrorViewProvider';
import { DashboardViewProvider, displayConfigPath } from './providers/DashboardViewProvider';
import { MonitoringDisabledViewProvider } from './providers/MonitoringDisabledViewProvider';
import { registerLazyWebviewView } from './providers/lazyWebviewViewProvider';
import { collectDeprecatedSettings } from './services/deprecatedSettings';
import { MindMapViewProvider } from './providers/MindMapViewProvider';
import { ActivityMapViewProvider } from './providers/ActivityMapViewProvider';
import { ActivityMapPanel, parseActivityMapOpenRequest } from './providers/ActivityMapPanel';
import { exportActivityMapFile, readActivitySettingsFromConfig } from './providers/activityMapHost';
import { LiveActivitySource } from './providers/activityMapSources';
import { TaskBoardViewProvider } from './providers/TaskBoardViewProvider';
import { PlanBoardViewProvider } from './providers/PlanBoardViewProvider';
import { ProjectTimelineViewProvider } from './providers/ProjectTimelineViewProvider';
import { TaskPersistenceService } from './services/TaskPersistenceService';
import { PlanPersistenceService } from './services/PlanPersistenceService';
import { DecisionLogService } from './services/DecisionLogService';
import { NotificationPersistenceService } from './services/NotificationPersistenceService';
import { KnowledgeNoteService } from './services/KnowledgeNoteService';
import {
  appendErrorHistory,
  formatHealthReport,
  getPricingCatalogInfo,
  getProjectSlug,
  migrateLegacyProjectStores,
  renderHandoffUrlTemplate,
  runDoctor,
  waitForPendingAtomicWrites,
} from 'sidekick-shared';
import { TempFilesTreeProvider } from './providers/TempFilesTreeProvider';
import { KnowledgeNoteTreeProvider } from './providers/KnowledgeNoteTreeProvider';
import { KnowledgeNoteDecorationProvider } from './providers/KnowledgeNoteDecorationProvider';
import { SubagentTreeProvider } from './providers/SubagentTreeProvider';
import { EventStreamTreeProvider } from './providers/EventStreamTreeProvider';
import { StatusBarManager } from './services/StatusBarManager';
import { AccountService } from './services/AccountService';
import { AccountStatusBar } from './services/AccountStatusBar';
import { AccountTreeProvider } from './providers/AccountTreeProvider';
import { AccountLoginRunner } from './services/AccountLoginRunner';
import { AccountKeepAliveService } from './services/AccountKeepAliveService';
import { registerAccountCommands } from './commands/accountCommands';
import { buildCommandCatalog } from './utils/commandCatalog';
import { openCliDashboard, disposeDashboardTerminal } from './services/SidekickCliService';
import { ExtensionUpdateNotifier } from './services/ExtensionUpdateNotifier';
import { showExtractedSessionAssets } from './services/SessionAssetService';
import { initLogger, log, logError, showLog } from './services/Logger';
import {
  applyCustomModelPricing,
  getCustomModelPricingStatus,
} from './services/customModelPricing';
import { describePricingCatalog } from './utils/pricingCatalogLabel';
import { showProviderFailure } from './utils/providerRetryPrompt';
import {
  getTransformSystemPrompt,
  getTransformUserPrompt,
  cleanTransformResponse,
} from './utils/prompts';
import { resolveModel } from './services/ModelResolver';
import { featureEffort, PROVIDER_DISPLAY_NAMES } from './types/inferenceProvider';
import { getNonce } from './utils/nonce';
import { resolveDiagnosticAtSelection } from './utils/diagnosticAtSelection';
import { PROVIDER_LABELS, accountDisplayName } from './commands/accountQuickPick';
import { formatTimeoutSeconds } from './utils/formatTimeout';
import { currentFirst } from './utils/pickerOrder';
import { getSessionLiveness } from './utils/sessionLiveness';
import { locateEditRange, relocateInsertLine, type EditTarget } from './utils/editRange';
import { buildReportCsp } from './utils/reportCsp';
import type { AccountProviderId, SyncReport } from 'sidekick-shared';
import {
  AutoSwitchController,
  MultiProviderQuotaService,
  ensureDefaultAccounts,
} from 'sidekick-shared';
import { getRandomPhrase } from 'sidekick-shared/phrases';
import { hydratePricingCatalog, loadObservedContextWindows } from 'sidekick-shared/node';

/** Status bar manager for multi-state status display */
/** Set while sidekick.setSessionProvider updates the setting and switches live. */
/**
 * Live session-provider switches queued or running. While any is pending,
 * the settings listener must not offer a reload for the setting the switch
 * itself writes.
 */
let pendingProviderSwitches = 0;
/** Serializes live switches, so two never act on the monitor at once. */
let providerSwitchQueue: Promise<void> = Promise.resolve();

/** Whether Claude Code is the monitored session provider (quota polling is Claude-only). */
function isClaudeSessionProvider(): boolean {
  return sessionMonitor?.getProvider().id === 'claude-code';
}
let statusBarManager: StatusBarManager | undefined;

/** Auth service managing Claude API access */
let authService: AuthService | undefined;

/** Completion service managing completion requests */
let completionService: CompletionService | undefined;

/** Git service for repository access */
let gitService: GitService | undefined;

/** Commit message service for AI-powered commit generation */
let commitMessageService: CommitMessageService | undefined;

/** Documentation service for AI-powered doc generation */
let documentationService: DocumentationService | undefined;

/** Explain view provider for code explanations */
let explainProvider: ExplainViewProvider | undefined;

/** Inline chat provider for quick ask */
let inlineChatProvider: InlineChatProvider | undefined;

/** Pre-commit review service for AI code review */
let preCommitReviewService: PreCommitReviewService | undefined;

/** PR description service for AI-powered PR generation */
let prDescriptionService: PrDescriptionService | undefined;

/** Session monitor for Claude Code sessions */
let sessionMonitor: SessionMonitor | undefined;

/** Session folder picker for manual session selection */
let sessionFolderPicker: SessionFolderPicker | undefined;

/** Dashboard view provider for session analytics */
let dashboardProvider: DashboardViewProvider | undefined;

/** Quota service for Claude Max subscription limits */
let quotaService: QuotaService | undefined;

/** Provider status service for Claude API health */
let providerStatusService: ProviderStatusService | undefined;

/** Peak-hours service for Claude Max subscription (promoclock.co) */
let peakHoursService: PeakHoursService | undefined;

/** Historical data service for long-term analytics */
let historicalDataService: HistoricalDataService | undefined;

/**
 * Activates the extension.
 *
 * This function is called when the extension is activated. It sets up:
 * - Status bar item for toggling completions
 * - Inline completion provider
 * - Commands for toggling and manual triggering
 *
 * @param context - The extension context provided by VS Code
 */
export async function activate(context: vscode.ExtensionContext) {
  // Initialize logger first
  const outputChannel = initLogger();
  context.subscriptions.push(outputChannel);
  log('Sidekick Agent Hub extension activated');

  // "A newer Sidekick is available" notification: first check 30 s after
  // activation, then twice a day; Sidekick: Check for Updates asks on demand.
  const updateNotifier = new ExtensionUpdateNotifier({
    currentVersion: String(context.extension.packageJSON.version ?? '0.0.0'),
    globalState: context.globalState,
    uriScheme: vscode.env.uriScheme,
    isEnabled: () =>
      vscode.workspace.getConfiguration('sidekick').get<boolean>('updateCheck.enabled', true),
  });
  updateNotifier.start();
  context.subscriptions.push(
    updateNotifier,
    vscode.commands.registerCommand('sidekick.checkForUpdates', () =>
      updateNotifier.check({ manual: true }),
    ),
  );

  // Seed the account registry from live credentials in the background: it
  // can read the keychain, and nothing on the activation path needs the
  // result. Surfaces that show accounts refresh when it settles.
  const accountsReady: Promise<SyncReport | undefined> = ensureDefaultAccounts({
    logger: (message, error) => logError(message, error),
  }).then(
    (result) => result.sync,
    (error) => {
      logError('Default account seeding failed', error);
      return undefined;
    },
  );

  // Custom model pricing (sidekick.customModelPricing) is its own pricing
  // layer, which catalog hydration never resets. Applied before session
  // monitoring starts and again when the setting changes; costs are priced on
  // read, so the dashboard re-prices the whole session in place.
  const applyCustomPricing = (): void => {
    const sidekickConfig = vscode.workspace.getConfiguration('sidekick');
    const status = applyCustomModelPricing(
      sidekickConfig.get<unknown>('customModelPricing', {}),
      sidekickConfig.get<boolean>('customModelPricingOnlyIfMissing', false),
    );
    if (status.applied.length > 0) {
      log(
        `Custom model pricing applied for ${status.applied.length} model(s)` +
          (status.onlyIfMissing ? ' (filling gaps only).' : ' (overriding other prices).'),
      );
    }
    if (status.invalid.length > 0) {
      log(
        `Custom model pricing ignored ${status.invalid.join(', ')}: each entry needs ` +
          'inputCostPerMillion and outputCostPerMillion (numbers ≥ 0).',
      );
    }
  };
  applyCustomPricing();
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        !event.affectsConfiguration('sidekick.customModelPricing') &&
        !event.affectsConfiguration('sidekick.customModelPricingOnlyIfMissing')
      ) {
        return;
      }
      applyCustomPricing();
      dashboardProvider?.refreshCosts();
    }),
  );

  // Fire-and-forget hydrate the pricing catalog from LiteLLM so Codex/GPT
  // sessions display correct USD costs. Falls back to the static baseline if
  // offline. Never blocks activation.
  const pricingConfig = vscode.workspace.getConfiguration('sidekick.pricing');
  if (pricingConfig.get<boolean>('hydrateFromLiteLLM', true)) {
    const ttlHours = pricingConfig.get<number>('cacheTtlHours', 24);
    // No cacheDir: it defaults to the shared config directory, which honors
    // SIDEKICK_CONFIG_DIR and uses %APPDATA% on Windows. Hardcoding
    // ~/.config/sidekick here gave the extension and the CLI two separate
    // caches on Windows, each refetching on its own TTL.
    hydratePricingCatalog({
      ttlMs: Math.max(1, ttlHours) * 60 * 60 * 1000,
      logger: (msg) => log(msg),
    })
      .then((result) => {
        log(
          `Pricing catalog ready (${result.source}, ${result.entries} price entries, ` +
            `${result.contextWindowEntries} context windows, ${result.digest}).`,
        );
        // A session replayed before the catalog loaded was priced from the
        // built-in table; re-price it now.
        dashboardProvider?.refreshCosts();
      })
      .catch((err) => {
        logError('pricing catalog hydration failed', err);
      });
  }

  // Apply context windows previously reported by providers (Codex reports its
  // tier-specific window per session). Outranks the LiteLLM catalog, which only
  // knows each model's published maximum. Cheap local read; offline-safe.
  loadObservedContextWindows({ logger: (msg) => log(msg) })
    .then((observed) => {
      const count = Object.keys(observed).length;
      if (count > 0) log(`Observed context windows applied (${count} models).`);
    })
    .catch((err) => {
      logError('observed context window load failed', err);
    });

  // Create status bar manager
  // Reads sidekick.enabled itself and follows later changes to it.
  statusBarManager = new StatusBarManager();
  context.subscriptions.push(statusBarManager);
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.walkthrough.sessionDetected', () => undefined),
    vscode.commands.registerCommand('sidekick.walkthrough.noteCaptured', () => undefined),
  );

  // Initialize status bar with configured model
  const config = vscode.workspace.getConfiguration('sidekick');
  const inlineModel = config.get<string>('inlineModel') ?? 'haiku';
  statusBarManager.setModel(inlineModel);

  // Update status bar when model configuration changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('sidekick.inlineModel')) {
        const config = vscode.workspace.getConfiguration('sidekick');
        const model = config.get<string>('inlineModel') ?? 'haiku';
        statusBarManager?.setModel(model);
      }
    }),
  );

  // Initialize auth service
  authService = new AuthService(context);
  context.subscriptions.push(authService);

  // Show active inference provider in status bar
  statusBarManager.setProvider(PROVIDER_DISPLAY_NAMES[authService.getProviderId()]);

  // Update status bar when inference provider changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration('sidekick.inferenceProvider') ||
        e.affectsConfiguration('sidekick.authMode')
      ) {
        if (authService && statusBarManager) {
          statusBarManager.setProvider(PROVIDER_DISPLAY_NAMES[authService.getProviderId()]);
        }
      }
    }),
  );

  // Migrate legacy authMode -> inferenceProvider (one-time)
  {
    const cfg = vscode.workspace.getConfiguration('sidekick');
    const inspected = cfg.inspect<string>('authMode');
    const authModeExplicit = inspected?.globalValue ?? inspected?.workspaceValue;
    const providerInspected = cfg.inspect<string>('inferenceProvider');
    const providerExplicit = providerInspected?.globalValue ?? providerInspected?.workspaceValue;

    if (authModeExplicit === 'api-key' && !providerExplicit) {
      cfg.update('inferenceProvider', 'claude-api', vscode.ConfigurationTarget.Global).then(() => {
        vscode.window.showInformationMessage(
          'Sidekick now supports multiple AI providers. Your Claude API key setup is unchanged.',
        );
      });
    }
  }

  // Pre-warm SDK in background (don't await - let activation continue)
  warmupSdk().catch((err) => logError('SDK pre-warm failed', err));

  // Initialize completion service (depends on authService)
  completionService = new CompletionService(authService);
  context.subscriptions.push(completionService);

  // Initialize documentation service (depends on authService)
  documentationService = new DocumentationService(authService);
  context.subscriptions.push(documentationService);

  // Initialize Git service. Its initialisation waits for the built-in git
  // extension to activate, so it runs off the awaited path; the git-backed
  // commands await `gitReady` before deciding whether git is available.
  gitService = new GitService();
  context.subscriptions.push(gitService);
  const git = gitService;
  const auth = authService;
  const gitReady: Promise<boolean> = git.initialize().then(
    (gitInitialized) => {
      if (!gitInitialized) {
        log('Git extension not available. Commit message features will be disabled.');
        return false;
      }
      // Commit message, pre-commit review, and PR description services
      // depend on gitService and authService.
      commitMessageService = new CommitMessageService(git, auth);
      context.subscriptions.push(commitMessageService);
      preCommitReviewService = new PreCommitReviewService(git, auth);
      context.subscriptions.push(preCommitReviewService);
      prDescriptionService = new PrDescriptionService(git, auth);
      context.subscriptions.push(prDescriptionService);
      return true;
    },
    (error) => {
      logError('Git service initialization failed', error);
      return false;
    },
  );

  // Initialize session monitor for Claude Code monitoring
  const monitoringConfig = vscode.workspace.getConfiguration('sidekick');
  const enableMonitoring = monitoringConfig.get<boolean>('enableSessionMonitoring') ?? true;

  if (enableMonitoring) {
    const sessionProvider = detectProvider();
    context.subscriptions.push(sessionProvider);
    sessionMonitor = new SessionMonitor(sessionProvider, context.workspaceState);
    context.subscriptions.push(sessionMonitor);

    // Create session folder picker
    sessionFolderPicker = new SessionFolderPicker(sessionMonitor, context.workspaceState);

    // Start monitoring in background (don't block activation per EXT-04)
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (workspaceFolder) {
      // Check if there's a saved custom path first
      const customPath = sessionMonitor.getCustomPath();
      if (customPath) {
        log(`Using saved custom session path: ${customPath}`);
        sessionMonitor
          .startWithCustomPath(customPath)
          .then((active) => {
            if (active) {
              log(
                `Claude Code session monitoring started (custom path): ${sessionMonitor!.getSessionPath()}`,
              );
            } else {
              log('No active Claude Code session in custom path, will poll...');
            }
          })
          .catch((error) => {
            logError('Failed to start session monitor with custom path', error);
          });
      } else {
        sessionMonitor
          .start(workspaceFolder.uri.fsPath)
          .then((active) => {
            if (active) {
              log(`Claude Code session monitoring started: ${sessionMonitor!.getSessionPath()}`);
            } else {
              log('No active Claude Code session detected');
            }
          })
          .catch((error) => {
            logError('Failed to start session monitor', error);
          });
      }
    }

    // Log token usage events for debugging
    sessionMonitor.onTokenUsage((usage) => {
      log(`Token usage: ${usage.inputTokens} in, ${usage.outputTokens} out, model: ${usage.model}`);
    });

    // Initialize historical data service for long-term analytics
    historicalDataService = new HistoricalDataService();
    historicalDataService
      .initialize()
      .then(async () => {
        log('HistoricalDataService initialized');

        // Auto-import historical data on first activation (if no historical data exists)
        const allTimeStats = historicalDataService!.getAllTimeStats();
        if (allTimeStats.sessionCount === 0) {
          log('No historical data found, triggering auto-import');
          vscode.commands.executeCommand('sidekick.importHistoricalData', { silent: true });
        }
      })
      .catch((error) => {
        logError('Failed to initialize HistoricalDataService', error);
      });
    context.subscriptions.push(historicalDataService);

    // Register import historical data command
    context.subscriptions.push(
      vscode.commands.registerCommand(
        'sidekick.importHistoricalData',
        async (options?: { silent?: boolean }) => {
          // Silent mode is for the unprompted first-activation import: it uses
          // the status-bar spinner and skips the completion toasts, so a fresh
          // install is not greeted with "No historical session data found".
          const silent = options?.silent === true;
          if (!historicalDataService) {
            if (!silent) vscode.window.showErrorMessage('Historical data service not initialized');
            return;
          }

          const loader = new RetroactiveDataLoader(historicalDataService);

          await vscode.window.withProgress(
            {
              location: silent
                ? vscode.ProgressLocation.Window
                : vscode.ProgressLocation.Notification,
              title: 'Importing historical session data...',
              cancellable: false,
            },
            async (progress) => {
              let lastPercent = 0;
              const result = await loader.loadHistoricalData((loaded, total) => {
                const percent = Math.round((loaded / total) * 100);
                const increment = percent - lastPercent;
                lastPercent = percent;
                if (increment > 0) {
                  progress.report({
                    increment,
                    message: `${loaded}/${total} session files`,
                  });
                }
              });

              if (result.sessionsCreated > 0) {
                if (!silent) {
                  vscode.window.showInformationMessage(
                    `Imported ${result.recordsImported.toLocaleString()} records from ${result.sessionsCreated} sessions`,
                  );
                }
                // Notify dashboard to refresh
                dashboardProvider?.refresh();
              } else if (!silent && result.filesSkipped > 0 && result.filesProcessed === 0) {
                vscode.window.showInformationMessage('All historical data already imported');
              } else if (!silent) {
                vscode.window.showInformationMessage('No historical session data found');
              }

              log(
                `Import complete: ${result.filesProcessed} files, ${result.recordsImported} records, ${result.sessionsCreated} sessions, ${result.filesSkipped} skipped`,
              );
            },
          );
        },
      ),
    );

    // Save session summary to historical data when session ends
    sessionMonitor.onSessionEnd(() => {
      const summary = sessionMonitor?.getSessionSummary();
      if (summary && historicalDataService) {
        const completedSessionPath = sessionMonitor?.getSessionPath();
        historicalDataService.saveSessionSummary(summary);
        if (completedSessionPath?.endsWith('.jsonl')) {
          historicalDataService.markFileImported(completedSessionPath);
        }
        log(`Session summary saved for ${summary.sessionId.slice(0, 8)}`);
        const metrics = sessionMonitor?.getAggregatedMetrics();
        const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (metrics && workspacePath) {
          appendErrorHistory(
            {
              sessionId: summary.sessionId,
              providerId: sessionMonitor!.getProvider().id,
              project: getProjectSlug(workspacePath),
              endedAt: summary.endTime,
            },
            metrics.errorRollup,
          ).catch((error) => logError('Failed to save error history', error));
        }
      }

      const stats = sessionMonitor?.getStats();
      if (stats?.planState && planPersistenceService) {
        sessionMonitor?.finalizePlanOnSessionEnd();
        const finalStats = sessionMonitor?.getStats();
        if (finalStats?.planState) {
          const sessionId = summary?.sessionId ?? `unknown-${Date.now()}`;
          planPersistenceService.savePlan(sessionId, finalStats.planState);
        }
      }
    });

    // Claude subscription limits. Created whatever the provider at activation,
    // so a live switch to Claude Code has quota alerts and a quota card. It
    // does not poll on its own: the dashboard starts its refresh only while
    // the session provider is Claude Code.
    quotaService = new QuotaService();
    context.subscriptions.push(quotaService);
    log('QuotaService initialized');

    // Create provider status service (public API — useful for all providers)
    providerStatusService = new ProviderStatusService();
    context.subscriptions.push(providerStatusService);
    log('ProviderStatusService initialized');

    // Peak-hours tracker (gated on claude-max + Claude Code session provider; silent no-op otherwise)
    peakHoursService = new PeakHoursService(
      authService,
      () => sessionMonitor?.getProvider().id ?? 'claude-code',
    );
    context.subscriptions.push(peakHoursService);
    log('PeakHoursService initialized');

    // Initialize session event logger for JSONL audit trail
    const eventLogger = new SessionEventLogger();
    eventLogger
      .initialize()
      .then(() => {
        log('SessionEventLogger initialized');
      })
      .catch((error) => {
        logError('Failed to initialize SessionEventLogger', error);
      });
    context.subscriptions.push(eventLogger);

    const config = vscode.workspace.getConfiguration('sidekick');
    if (config.get<boolean>('enableEventLog')) {
      sessionMonitor.setEventLogger(eventLogger);
    }
    // Apply Settings edits live. The dashboard's Event Log checkbox writes the
    // setting too, so this listener is the one place the logger is switched.
    const monitorForEventLog = sessionMonitor;
    context.subscriptions.push(
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (!event.affectsConfiguration('sidekick.enableEventLog')) return;
        const enabled = vscode.workspace
          .getConfiguration('sidekick')
          .get<boolean>('enableEventLog', false);
        monitorForEventLog.setEventLogger(enabled ? eventLogger : null);
      }),
    );

    // Create SessionAnalyzer and GuidanceAdvisor for instruction file suggestions
    const sessionAnalyzer = new SessionAnalyzer(sessionMonitor);
    const guidanceAdvisor = new GuidanceAdvisor(authService, sessionAnalyzer, sessionMonitor);
    // Knowledge note injection happens after knowledgeNoteService is created (below)
    log('SessionAnalyzer and GuidanceAdvisor initialized');

    // One-time migration of pre-0.23 raw-slug stores to the canonical slug,
    // so symlinked workspaces keep their tasks/decisions/notes/handoffs.
    const migrationWorkspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (migrationWorkspaceFolder) {
      try {
        const migrated = migrateLegacyProjectStores(migrationWorkspaceFolder.uri.fsPath);
        if (migrated.length > 0) {
          log(`Migrated ${migrated.length} legacy project store(s) to the canonical slug`);
        }
      } catch (error) {
        logError('Legacy project store migration failed', error);
      }
    }

    // Decision Log Service
    let decisionLogService: DecisionLogService | undefined;
    const decisionWorkspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (decisionWorkspaceFolder) {
      const decisionSlug = getProjectSlug(decisionWorkspaceFolder.uri.fsPath);
      decisionLogService = new DecisionLogService(decisionSlug);
      decisionLogService.initialize().catch((error) => {
        logError('Failed to initialize DecisionLogService', error);
      });
      context.subscriptions.push(decisionLogService);
    }

    // Notification Persistence Service
    let notificationPersistenceService: NotificationPersistenceService | undefined;
    const notificationWorkspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (notificationWorkspaceFolder) {
      const notificationSlug = getProjectSlug(notificationWorkspaceFolder.uri.fsPath);
      notificationPersistenceService = new NotificationPersistenceService(notificationSlug);
      notificationPersistenceService.initialize().catch((error) => {
        logError('Failed to initialize NotificationPersistenceService', error);
      });
      context.subscriptions.push(notificationPersistenceService);
    }

    // Knowledge Note Service
    let knowledgeNoteService: KnowledgeNoteService | undefined;
    const knowledgeWorkspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (knowledgeWorkspaceFolder) {
      const knowledgeSlug = getProjectSlug(knowledgeWorkspaceFolder.uri.fsPath);
      knowledgeNoteService = new KnowledgeNoteService(knowledgeSlug);
      knowledgeNoteService.initialize().catch((error) => {
        logError('Failed to initialize KnowledgeNoteService', error);
      });
      context.subscriptions.push(knowledgeNoteService);

      // Wire knowledge notes into GuidanceAdvisor for auto-surfacing in analysis prompts
      guidanceAdvisor.setKnowledgeNoteService(knowledgeNoteService);
    }

    // Handoff Service
    let handoffService: HandoffService | undefined;
    const handoffWorkspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (handoffWorkspaceFolder) {
      const handoffSlug = getProjectSlug(handoffWorkspaceFolder.uri.fsPath);
      handoffService = new HandoffService(handoffSlug);
      handoffService.initialize().catch((error) => {
        logError('Failed to initialize HandoffService', error);
      });
      context.subscriptions.push(handoffService);
    }

    // Auto-generate handoff on session end
    sessionMonitor.onSessionEnd(() => {
      const autoHandoff = vscode.workspace
        .getConfiguration('sidekick')
        .get<string>('autoHandoff', 'off');
      if (autoHandoff === 'off' || !handoffService || !sessionAnalyzer) return;

      const stats = sessionMonitor?.getStats();
      if (!stats) return;

      const summaryService = new SessionSummaryService();
      const analysisData = sessionAnalyzer.getCachedData();
      const provider = sessionMonitor!.getProvider();
      const contextLimit =
        provider.getContextWindowLimit?.(stats.lastModelId) ?? DEFAULT_CONTEXT_WINDOW;
      const summaryData = summaryService.generateSummary(stats, analysisData, contextLimit);

      handoffService
        .generateHandoff(summaryData, analysisData, stats)
        .then((handoffPath) => {
          log(`Handoff generated: ${handoffPath}`);
        })
        .catch((error) => {
          logError('Failed to generate handoff', error);
        });
    });

    // Notify on session start if a handoff exists: once per session, and only
    // for a session that is live (not one picked from the list to look at).
    let handoffNotifiedFor: string | null = null;
    sessionMonitor.onSessionStart((sessionPath) => {
      vscode.commands.executeCommand('sidekick.walkthrough.sessionDetected');
      // onCommand completion may not fire for a command the extension runs
      // itself; the context key completes the walkthrough step either way.
      void vscode.commands.executeCommand(
        'setContext',
        'sidekick.walkthrough.sessionDetected',
        true,
      );
      const autoHandoff = vscode.workspace
        .getConfiguration('sidekick')
        .get<string>('autoHandoff', 'off');
      if (autoHandoff !== 'generate-and-notify' || !handoffService) return;

      if (!sessionPath || sessionPath === handoffNotifiedFor) return;
      if (sessionMonitor && getSessionLiveness(sessionMonitor) !== 'live') return;

      const latestPath = handoffService.getLatestHandoffPath();
      if (latestPath) {
        handoffNotifiedFor = sessionPath;
        vscode.window
          .showInformationMessage('Previous session context available.', 'Open Handoff')
          .then((action) => {
            if (action === 'Open Handoff') {
              vscode.workspace.openTextDocument(latestPath).then((doc) => {
                vscode.window.showTextDocument(doc);
              });
            }
          });
      }
    });

    // Register "Sidekick: Setup Handoff" command
    context.subscriptions.push(
      vscode.commands.registerCommand('sidekick.setupHandoff', async () => {
        if (!sessionMonitor || !handoffService) {
          vscode.window.showWarningMessage('Session monitoring is not active.');
          return;
        }

        const providerId = sessionMonitor.getProvider().id;
        const target = resolveInstructionTarget(providerId);
        const wsFolder = vscode.workspace.workspaceFolders?.[0];
        if (!wsFolder) {
          vscode.window.showWarningMessage('No workspace folder open.');
          return;
        }

        const filePath = path.join(wsFolder.uri.fsPath, target.primaryFile);
        const handoffSlug = getProjectSlug(wsFolder.uri.fsPath);
        // The real handoff location (the config dir honours SIDEKICK_CONFIG_DIR and
        // %APPDATA% on Windows), shown as ~/… under the home directory so the
        // committed instruction file never carries the username.
        const shown = displayConfigPath('handoffs', `${handoffSlug}-latest.md`);
        const oneLiner = `\nIf resuming prior work or need context on previous sessions, read ${shown}\n`;

        // Check if file exists and if one-liner is already present
        let existingContent = '';
        try {
          existingContent = await fs.promises.readFile(filePath, 'utf-8');
        } catch {
          // File doesn't exist, will create it
        }

        // Separator-agnostic, and matches pointers written to any config dir.
        const normalized = existingContent.replace(/\\/g, '/');
        if (
          normalized.includes(`handoffs/${handoffSlug}-latest.md`) ||
          normalized.includes('sidekick/handoffs/')
        ) {
          vscode.window.showInformationMessage(
            `Handoff reference already set up in ${target.primaryFile}.`,
          );
          return;
        }

        await fs.promises.writeFile(filePath, existingContent + oneLiner, 'utf-8');
        vscode.window.showInformationMessage(`Added handoff reference to ${target.primaryFile}.`);
      }),
      vscode.commands.registerCommand('sidekick.openExternalHandoff', async () => {
        const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspacePath || !sessionMonitor) {
          vscode.window.showWarningMessage('No monitored workspace session is available.');
          return;
        }
        const template = vscode.workspace
          .getConfiguration('sidekick')
          .get<string>('handoffUrlTemplate', '');
        if (!template) {
          const action = await vscode.window.showWarningMessage(
            'Configure sidekick.handoffUrlTemplate before opening an external handoff.',
            'Open Settings',
          );
          if (action === 'Open Settings') {
            await vscode.commands.executeCommand(
              'workbench.action.openSettings',
              'sidekick.handoffUrlTemplate',
            );
          }
          return;
        }
        try {
          const url = renderHandoffUrlTemplate(template, {
            sessionId: sessionMonitor.getSessionId() ?? 'unknown',
            provider: sessionMonitor.getProvider().id,
            projectPath: workspacePath,
          });
          await vscode.env.openExternal(vscode.Uri.parse(url));
        } catch (error) {
          vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
        }
      }),
    );

    // Register dashboard view provider (depends on sessionMonitor, quotaService, historicalDataService, and guidanceAdvisor)
    dashboardProvider = new DashboardViewProvider(
      context.extensionUri,
      sessionMonitor,
      quotaService,
      historicalDataService,
      guidanceAdvisor,
      sessionAnalyzer,
      authService,
      decisionLogService,
      notificationPersistenceService,
    );
    dashboardProvider.setEventLogger(eventLogger);
    if (providerStatusService) {
      dashboardProvider.setProviderStatusService(providerStatusService);
    }
    if (peakHoursService) {
      dashboardProvider.setPeakHoursService(peakHoursService);
    }
    if (handoffService) {
      dashboardProvider.setHandoffService(handoffService);
    }
    context.subscriptions.push(dashboardProvider);
    context.subscriptions.push(
      // Retained: rebuilding this view re-renders a ~7,000-line document and
      // re-creates seven Chart.js instances, and it is the view users collapse
      // and re-expand most.
      vscode.window.registerWebviewViewProvider(DashboardViewProvider.viewType, dashboardProvider, {
        webviewOptions: { retainContextWhenHidden: true },
      }),
    );
    log('Dashboard view provider registered');

    // Initialize notification trigger service for session monitoring alerts
    const notificationTriggerService = new NotificationTriggerService(
      sessionMonitor,
      notificationPersistenceService,
      quotaService,
      context.globalState,
    );
    context.subscriptions.push(notificationTriggerService);
    log('NotificationTriggerService initialized');

    // Initialize conversation viewer for full-tab session inspection
    const conversationViewer = new ConversationViewProvider(context.extensionUri, sessionMonitor);
    context.subscriptions.push(conversationViewer);
    context.subscriptions.push(
      vscode.commands.registerCommand('sidekick.openConversation', (sessionPath?: string) => {
        return conversationViewer.open(sessionPath);
      }),
    );
    log('ConversationViewProvider initialized');

    // Initialize cross-session search
    const crossSessionSearch = new CrossSessionSearch(sessionMonitor);
    context.subscriptions.push(crossSessionSearch);
    context.subscriptions.push(
      vscode.commands.registerCommand('sidekick.searchSessions', () => {
        crossSessionSearch.search();
      }),
    );
    log('CrossSessionSearch initialized');

    // Initialize tool inspector for detailed tool call viewing
    const toolInspector = new ToolInspectorProvider(context.extensionUri, sessionMonitor);
    context.subscriptions.push(toolInspector);
    context.subscriptions.push(
      vscode.commands.registerCommand('sidekick.openToolInspector', () => {
        toolInspector.open();
      }),
    );
    log('ToolInspectorProvider initialized');

    // Register generate session summary command
    context.subscriptions.push(
      vscode.commands.registerCommand('sidekick.generateSessionSummary', async () => {
        if (!dashboardProvider) return;
        // The summary renders on the dashboard's Summary tab; posting it to a
        // closed view dropped it, so reveal the view and the tab first.
        try {
          await vscode.commands.executeCommand(`${DashboardViewProvider.viewType}.focus`);
        } catch {
          // The view container may be hidden; the tab still switches for the next show.
        }
        dashboardProvider.showTab('summary');
        dashboardProvider.generateSummaryOnDemand();
      }),
    );

    // Register mind map view provider (depends on sessionMonitor). Constructed
    // on first show: its behaviour is entirely view-driven. The monitor can be
    // replaced on provider re-detection, so factories read it at construction.
    const monitorAtActivation = sessionMonitor;
    const currentMonitor = (): SessionMonitor => sessionMonitor ?? monitorAtActivation;
    context.subscriptions.push(
      // Retained: the d3 force simulation's converged node positions are
      // user-meaningful spatial state, and destroying them re-scrambles the
      // graph on every collapse.
      registerLazyWebviewView(
        MindMapViewProvider.viewType,
        () => {
          const mindMapProvider = new MindMapViewProvider(context.extensionUri, currentMonitor());
          if (knowledgeNoteService) {
            mindMapProvider.setKnowledgeNoteService(knowledgeNoteService);
          }
          return mindMapProvider;
        },
        { webviewOptions: { retainContextWhenHidden: true } },
      ),
    );
    log('Mind map view provider registered');

    // Activity map: a lazy sidebar view (not retained — every animation offset
    // comes from the current time, so a rebuilt view continues seamlessly) and
    // a pop-out panel with the replay bar. Both read the monitor's activity log.
    const activityMapView = registerLazyWebviewView(
      ActivityMapViewProvider.viewType,
      () => new ActivityMapViewProvider(context.extensionUri, currentMonitor()),
    );
    const activityMapPanel = new ActivityMapPanel(context.extensionUri, currentMonitor);
    context.subscriptions.push(
      activityMapView,
      activityMapPanel,
      vscode.commands.registerCommand('sidekick.openActivityMap', (arg?: unknown) =>
        activityMapPanel.open(parseActivityMapOpenRequest(arg)),
      ),
      vscode.commands.registerCommand('sidekick.exportActivityMap', (arg?: unknown) => {
        const request =
          arg && typeof arg === 'object' ? (arg as { format?: 'svg' | 'json'; at?: number }) : {};
        const source = activityMapPanel.activeSource() ?? new LiveActivitySource(currentMonitor());
        return exportActivityMapFile(source, request);
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('sidekick.activityMap')) {
          currentMonitor().reconfigureActivity(readActivitySettingsFromConfig());
        }
        if (
          event.affectsConfiguration('sidekick.activityMap') ||
          event.affectsConfiguration('workbench.reduceMotion')
        ) {
          activityMapView.peek()?.updateOptions();
          activityMapPanel.updateOptions();
        }
      }),
    );
    log('Activity map view provider registered');

    // Initialize task persistence service for cross-session task carry-over
    let taskPersistenceService: TaskPersistenceService | undefined;
    let planPersistenceService: PlanPersistenceService | undefined;
    const taskWorkspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (taskWorkspaceFolder) {
      const projectSlug = getProjectSlug(taskWorkspaceFolder.uri.fsPath);
      taskPersistenceService = new TaskPersistenceService(projectSlug);
      taskPersistenceService.initialize().catch((error) => {
        logError('Failed to initialize TaskPersistenceService', error);
      });
      context.subscriptions.push(taskPersistenceService);

      planPersistenceService = new PlanPersistenceService(projectSlug);
      planPersistenceService.initialize().catch((error) => {
        logError('Failed to initialize PlanPersistenceService', error);
      });
      context.subscriptions.push(planPersistenceService);
      dashboardProvider.setPlanPersistenceService(planPersistenceService);
    }

    // Register task board view provider (depends on sessionMonitor + taskPersistenceService)
    const taskBoardProvider = new TaskBoardViewProvider(
      context.extensionUri,
      sessionMonitor,
      taskPersistenceService,
    );
    context.subscriptions.push(taskBoardProvider);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider(TaskBoardViewProvider.viewType, taskBoardProvider),
    );
    log('Task board view provider registered');

    // Plan board and project timeline are constructed on first show; plan
    // persistence happens in the session-end handler above, not in the view.
    context.subscriptions.push(
      registerLazyWebviewView(
        PlanBoardViewProvider.viewType,
        () =>
          new PlanBoardViewProvider(context.extensionUri, currentMonitor(), planPersistenceService),
      ),
    );
    log('Plan board view provider registered');

    context.subscriptions.push(
      registerLazyWebviewView(
        ProjectTimelineViewProvider.viewType,
        () => new ProjectTimelineViewProvider(context.extensionUri, currentMonitor()),
      ),
    );
    log('Project timeline view provider registered');

    // Register temp files tree provider (depends on sessionMonitor)
    const tempFilesProvider = new TempFilesTreeProvider(sessionMonitor);
    context.subscriptions.push(tempFilesProvider);
    context.subscriptions.push(
      vscode.window.registerTreeDataProvider('sidekick.tempFiles', tempFilesProvider),
    );
    log('Temp files tree provider registered');

    // Register subagent tree provider (depends on sessionMonitor)
    const subagentProvider = new SubagentTreeProvider(sessionMonitor);
    context.subscriptions.push(subagentProvider);
    context.subscriptions.push(
      vscode.window.registerTreeDataProvider('sidekick.subagents', subagentProvider),
    );
    log('Subagent tree provider registered');

    // Register event stream tree provider (depends on sessionMonitor)
    const eventStreamProvider = new EventStreamTreeProvider(sessionMonitor);
    context.subscriptions.push(eventStreamProvider);
    context.subscriptions.push(
      vscode.window.registerTreeDataProvider('sidekick.eventStream', eventStreamProvider),
    );
    log('Event stream tree provider registered');

    // Register knowledge notes tree provider + decoration provider (depends on knowledgeNoteService)
    if (knowledgeNoteService) {
      const knowledgeNoteTreeProvider = new KnowledgeNoteTreeProvider(knowledgeNoteService);
      context.subscriptions.push(knowledgeNoteTreeProvider);
      const knowledgeNoteTreeView = vscode.window.createTreeView('sidekick.knowledgeNotes', {
        treeDataProvider: knowledgeNoteTreeProvider,
      });
      knowledgeNoteTreeProvider.setTreeView(knowledgeNoteTreeView);
      context.subscriptions.push(knowledgeNoteTreeView);

      const knowledgeNoteDecorationProvider = new KnowledgeNoteDecorationProvider(
        knowledgeNoteService,
        context.extensionUri,
      );
      context.subscriptions.push(knowledgeNoteDecorationProvider);

      log('Knowledge notes tree + decoration providers registered');
    } else {
      // The view is revealed by `sidekick.monitoringActive`, which is set from
      // this branch regardless of whether a folder is open — but the service
      // needs a workspace folder, so without this the view would be contributed
      // with no data provider and sit on a spinner forever.
      context.subscriptions.push(
        vscode.window.registerTreeDataProvider('sidekick.knowledgeNotes', {
          getTreeItem: (element: vscode.TreeItem) => element,
          getChildren: () => [],
        }),
      );
      log('Knowledge notes view registered empty (no workspace folder)');
    }

    // Register addKnowledgeNote command
    context.subscriptions.push(
      vscode.commands.registerCommand('sidekick.addKnowledgeNote', async () => {
        if (!knowledgeNoteService) {
          vscode.window.showWarningMessage(
            'Knowledge notes are saved per project. Open a folder, then try again.',
          );
          return;
        }

        // From the walkthrough page the active editor is the walkthrough, not a
        // text editor, so fall back to a visible one.
        const editor =
          vscode.window.activeTextEditor ??
          vscode.window.visibleTextEditors.find(
            (e) => e.document.uri.scheme === 'file' || e.document.uri.scheme === 'untitled',
          );
        if (!editor) {
          vscode.window.showWarningMessage(
            'Open a file and put the cursor on the line, then run Sidekick: Add Knowledge Note.',
          );
          return;
        }

        // Pick note type
        const typeItems = [
          {
            label: '$(warning) Gotcha',
            description: 'Something that can trip you up',
            value: 'gotcha' as const,
          },
          {
            label: '$(symbol-misc) Pattern',
            description: 'A recurring code pattern to follow',
            value: 'pattern' as const,
          },
          {
            label: '$(law) Guideline',
            description: 'A rule or convention to adhere to',
            value: 'guideline' as const,
          },
          {
            label: '$(lightbulb) Tip',
            description: 'A helpful insight or shortcut',
            value: 'tip' as const,
          },
        ];

        const selectedType = await vscode.window.showQuickPick(typeItems, {
          placeHolder: 'Select note type',
        });
        if (!selectedType) return;

        // Get content
        const content = await vscode.window.showInputBox({
          prompt: 'Enter note content',
          placeHolder: 'e.g., This file requires manual cache invalidation after editing',
          ignoreFocusOut: true,
          validateInput: (value) =>
            value.trim().length === 0 ? 'A note needs some content' : undefined,
        });
        if (!content?.trim()) return;

        const relativePath = vscode.workspace.asRelativePath(editor.document.uri);
        const selection = editor.selection;
        const lineRange = selection.isEmpty
          ? undefined
          : { start: selection.start.line + 1, end: selection.end.line + 1 };
        const codeSnippet = selection.isEmpty
          ? undefined
          : editor.document.getText(selection).slice(0, 500);

        knowledgeNoteService.addNote({
          noteType: selectedType.value,
          content,
          filePath: relativePath,
          lineRange,
          codeSnippet,
        });

        vscode.commands.executeCommand('sidekick.walkthrough.noteCaptured');
        void vscode.commands.executeCommand(
          'setContext',
          'sidekick.walkthrough.noteCaptured',
          true,
        );

        vscode.window.showInformationMessage(`Knowledge note added to ${relativePath}`);
      }),
    );

    // Register injectKnowledgeNotes command
    context.subscriptions.push(
      vscode.commands.registerCommand('sidekick.injectKnowledgeNotes', async () => {
        if (!knowledgeNoteService) {
          vscode.window.showWarningMessage(
            'Knowledge notes are saved per project. Open a folder, then try again.',
          );
          return;
        }

        const activeNotes = knowledgeNoteService.getActiveNotes();
        if (activeNotes.length === 0) {
          vscode.window.showInformationMessage('No active knowledge notes to inject.');
          return;
        }

        // Build markdown section
        const notesByFile = new Map<string, typeof activeNotes>();
        for (const note of activeNotes) {
          const existing = notesByFile.get(note.filePath) || [];
          existing.push(note);
          notesByFile.set(note.filePath, existing);
        }

        let markdown = '\n## File-Specific Knowledge\n\n';
        for (const [filePath, notes] of notesByFile) {
          markdown += `### ${filePath}\n`;
          for (const note of notes) {
            const icon =
              note.noteType === 'gotcha'
                ? '⚠️'
                : note.noteType === 'pattern'
                  ? '🔄'
                  : note.noteType === 'guideline'
                    ? '📏'
                    : '💡';
            markdown += `- ${icon} **${note.noteType}**: ${note.content}\n`;
          }
          markdown += '\n';
        }

        // Resolve which instruction file to use
        const providerId = sessionMonitor!.getProvider().id;
        const target = resolveInstructionTarget(providerId);
        const wsFolder = vscode.workspace.workspaceFolders?.[0];
        if (!wsFolder) {
          vscode.window.showWarningMessage('No workspace folder open.');
          return;
        }

        const filePath = path.join(wsFolder.uri.fsPath, target.primaryFile);
        let existingContent = '';
        try {
          existingContent = await fs.promises.readFile(filePath, 'utf-8');
        } catch {
          // File doesn't exist, will create it
        }

        // Check if knowledge section already exists
        if (existingContent.includes('## File-Specific Knowledge')) {
          const action = await vscode.window.showWarningMessage(
            `${target.primaryFile} already has a "File-Specific Knowledge" section. Replace it?`,
            'Replace',
            'Cancel',
          );
          if (action !== 'Replace') return;

          // Remove existing section (from header to next ## or end)
          existingContent = existingContent.replace(
            /\n## File-Specific Knowledge\n[\s\S]*?(?=\n## |\n*$)/,
            '',
          );
        }

        await fs.promises.writeFile(filePath, existingContent + markdown, 'utf-8');
        vscode.window.showInformationMessage(
          `Injected ${activeNotes.length} knowledge note${activeNotes.length === 1 ? '' : 's'} into ${target.primaryFile}`,
        );
      }),
    );

    // Register knowledge note management commands (delete, edit, confirm)
    context.subscriptions.push(
      vscode.commands.registerCommand(
        'sidekick.deleteKnowledgeNote',
        async (item: { kind: string; note?: { id: string; content: string } }) => {
          if (!knowledgeNoteService || item?.kind !== 'note' || !item.note) return;

          const confirm = await vscode.window.showWarningMessage(
            `Delete this note?\n\n"${item.note.content.slice(0, 80)}"`,
            { modal: true },
            'Delete',
          );
          if (confirm !== 'Delete') return;

          knowledgeNoteService.deleteNote(item.note.id);
        },
      ),

      vscode.commands.registerCommand(
        'sidekick.editKnowledgeNote',
        async (item: {
          kind: string;
          note?: { id: string; content: string; noteType: string; importance: string };
        }) => {
          if (!knowledgeNoteService || item?.kind !== 'note' || !item.note) return;

          const content = await vscode.window.showInputBox({
            title: 'Edit Knowledge Note (1/3)',
            prompt: 'Edit note content',
            value: item.note.content,
            placeHolder: 'Enter updated note content',
            ignoreFocusOut: true,
            validateInput: (value) =>
              value.trim().length === 0 ? 'A note needs some content' : undefined,
          });
          if (content === undefined) return;

          const typeItems = [
            {
              label: 'Gotcha',
              value: 'gotcha' as const,
              description: 'Something surprising or error-prone',
            },
            {
              label: 'Pattern',
              value: 'pattern' as const,
              description: 'A recurring approach or convention',
            },
            {
              label: 'Guideline',
              value: 'guideline' as const,
              description: 'A rule or constraint',
            },
            { label: 'Tip', value: 'tip' as const, description: 'A useful shortcut or technique' },
          ];
          // The current value is listed first, so Enter keeps it; Escape still cancels.
          const selectedType = await vscode.window.showQuickPick(
            currentFirst(typeItems, item.note.noteType),
            {
              title: 'Edit Knowledge Note (2/3)',
              placeHolder: 'Note type',
              ignoreFocusOut: true,
            },
          );
          if (!selectedType) return;

          const importanceItems = [
            { label: 'Critical', value: 'critical' as const },
            { label: 'High', value: 'high' as const },
            { label: 'Medium', value: 'medium' as const },
            { label: 'Low', value: 'low' as const },
          ];
          const selectedImportance = await vscode.window.showQuickPick(
            currentFirst(importanceItems, item.note.importance),
            {
              title: 'Edit Knowledge Note (3/3)',
              placeHolder: 'Importance',
              ignoreFocusOut: true,
            },
          );
          if (!selectedImportance) return;

          knowledgeNoteService.updateNote(item.note.id, {
            content,
            noteType: selectedType.value,
            importance: selectedImportance.value,
          });
          vscode.window.showInformationMessage('Knowledge note updated.');
        },
      ),

      vscode.commands.registerCommand(
        'sidekick.confirmKnowledgeNote',
        async (item: { kind: string; note?: { id: string } }) => {
          if (!knowledgeNoteService || item?.kind !== 'note' || !item.note) return;

          knowledgeNoteService.confirmNote(item.note.id);
          vscode.window.showInformationMessage('Note confirmed — marked as reviewed and active.');
        },
      ),
    );

    // Create monitor status bar (depends on sessionMonitor)
    const monitorStatusBar = new MonitorStatusBar(sessionMonitor, peakHoursService);
    context.subscriptions.push(monitorStatusBar);

    // Gates the eight secondary views. Set from the branch that actually
    // registered the providers, not from the setting — a config-driven `when`
    // would reveal views whose providers were never registered, which is the
    // hang this replaces.
    void vscode.commands.executeCommand('setContext', 'sidekick.monitoringActive', true);
  } else {
    log('Session monitoring disabled by configuration');
    void vscode.commands.executeCommand('setContext', 'sidekick.monitoringActive', false);

    // The dashboard view stays contributed so the container does not vanish;
    // it hosts a placeholder that can turn monitoring back on.
    const disabledProvider = new MonitoringDisabledViewProvider(context.extensionUri);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider(
        MonitoringDisabledViewProvider.viewType,
        disabledProvider,
      ),
      { dispose: () => disabledProvider.dispose() },
    );

    // These commands only exist inside the monitoring branch, but they stay in
    // the Command Palette (and `sidekick.addKnowledgeNote` in the editor
    // context menu and a walkthrough link) either way, where invoking one
    // raised a raw "command 'x' not found" error. Explain the state instead.
    for (const id of [
      'sidekick.importHistoricalData',
      'sidekick.openConversation',
      'sidekick.searchSessions',
      'sidekick.openToolInspector',
      'sidekick.generateSessionSummary',
      'sidekick.addKnowledgeNote',
      'sidekick.injectKnowledgeNotes',
      'sidekick.setupHandoff',
      'sidekick.openExternalHandoff',
      'sidekick.openActivityMap',
      'sidekick.exportActivityMap',
    ]) {
      context.subscriptions.push(vscode.commands.registerCommand(id, showMonitoringRequired));
    }
  }

  // The setting is read once at activation, so a change needs a reload to take
  // effect. Previously it appeared to do nothing until the user happened to
  // reload for another reason.
  // sessionProvider is also read once at activation. A change made in Settings
  // (rather than through the dashboard's provider picker, which switches live)
  // needs a reload too. enableEventLog applies live (see the monitoring branch).
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      const providerChanged =
        event.affectsConfiguration('sidekick.sessionProvider') && pendingProviderSwitches === 0;
      if (!enableMonitoring || !providerChanged) return;
      const action = await vscode.window.showInformationMessage(
        'Session provider setting changed. Reload to apply.',
        'Reload Window',
      );
      if (action === 'Reload Window') {
        await vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (!event.affectsConfiguration('sidekick.enableSessionMonitoring')) return;
      const next =
        vscode.workspace.getConfiguration('sidekick').get<boolean>('enableSessionMonitoring') ??
        true;
      if (next === enableMonitoring) return;
      const action = await vscode.window.showInformationMessage(
        `Session monitoring ${next ? 'enabled' : 'disabled'}. Reload to apply.`,
        'Reload Window',
      );
      if (action === 'Reload Window') {
        await vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    }),
  );

  // ── Multi-account management ───────────────────────────────────────────
  const accountService = new AccountService();
  context.subscriptions.push(accountService);

  const accountStatusBar = new AccountStatusBar(accountService, authService!);
  context.subscriptions.push(accountStatusBar);

  const accountTreeProvider = new AccountTreeProvider(accountService);
  const accountTreeView = vscode.window.createTreeView('sidekick.accounts', {
    treeDataProvider: accountTreeProvider,
  });
  accountTreeProvider.setTreeView(accountTreeView);
  context.subscriptions.push(accountTreeProvider, accountTreeView);

  const accountLoginRunner = new AccountLoginRunner();
  context.subscriptions.push(accountLoginRunner);

  const restartCodexMonitoring = async (): Promise<void> => {
    if (!sessionMonitor || sessionMonitor.getProvider().id !== 'codex') return;
    await sessionMonitor.switchProvider(new CodexSessionProvider(), true);
    dashboardProvider?.refreshSessionView();
  };

  const handleAccountChange = async (providerId: AccountProviderId): Promise<void> => {
    // Only Sidekick's own inference client depends on which provider switched;
    // account management itself is provider-agnostic.
    const inference = authService?.getProviderId();
    const managed =
      inference === 'codex' ? 'codex' : inference === 'claude-max' ? 'claude-code' : null;
    if (managed === providerId) authService?.resetClient();
    accountStatusBar.refresh();

    if (providerId === 'codex') {
      try {
        await restartCodexMonitoring();
      } catch (err) {
        logError('Failed to restart Codex session monitoring after account change', err);
      }
    }

    if (isClaudeSessionProvider()) quotaService?.fetchQuota();
    dashboardProvider?.refreshSessionView();
  };

  accountService.onAccountChange((providerId) => {
    void handleAccountChange(providerId);
  });

  let accountSurfacesDisposed = false;
  context.subscriptions.push({
    dispose: () => {
      accountSurfacesDisposed = true;
    },
  });

  // The registry may have been seeded after these surfaces first rendered:
  // refresh them and tell the user once what the startup sync learned.
  void accountsReady.then(async (report) => {
    if (accountSurfacesDisposed) return;
    try {
      accountService.notifyUpdated();
      accountStatusBar.refresh();
      if (isClaudeSessionProvider()) quotaService?.fetchQuota();
      const registered = [report?.claude.registered, report?.codex.registered]
        .filter((entry): entry is { id: string; email?: string } => Boolean(entry))
        .map((entry) => entry.email ?? entry.id);
      if (registered.length > 0) {
        const action = await vscode.window.showInformationMessage(
          `Registered ${registered.join(' and ')} from your current login${registered.length > 1 ? 's' : ''}. Add another from the Accounts view.`,
          'Open Accounts',
        );
        if (action) await vscode.commands.executeCommand('sidekick.accounts.focus');
      }
    } catch (err) {
      logError('Account sync after activation failed', err);
    }
  });

  const accountKeepAlive = new AccountKeepAliveService(() => accountService.refreshInactive());
  context.subscriptions.push(accountKeepAlive);

  let autoSwitchQuotaService: MultiProviderQuotaService | null = null;
  let autoSwitchController: AutoSwitchController | null = null;
  const disposeAutoSwitch = (): void => {
    autoSwitchController?.dispose();
    autoSwitchQuotaService?.dispose();
    autoSwitchController = null;
    autoSwitchQuotaService = null;
  };
  const configureAutoSwitch = (): void => {
    disposeAutoSwitch();
    const thresholdPct = vscode.workspace
      .getConfiguration('sidekick')
      .get<number>('accounts.autoSwitchThreshold', 0);
    if (!thresholdPct || thresholdPct <= 0) return;

    const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    autoSwitchQuotaService = new MultiProviderQuotaService({ codexWorkspacePath: workspacePath });
    autoSwitchController = new AutoSwitchController({
      quotaService: autoSwitchQuotaService,
      config: { enabled: true, thresholdPct },
      switchAccount: (providerId, accountId) => accountService.switch(providerId, accountId),
      onTransition: (event) => {
        accountService.refresh();
        const accounts = accountService.listAccountsWithHealth(event.provider);
        const nameOf = (id: string) => {
          const view = accounts.find((v) => v.id === id);
          return view ? accountDisplayName(view) : id;
        };
        void vscode.window
          .showInformationMessage(
            `Sidekick switched ${PROVIDER_LABELS[event.provider]} from ${nameOf(event.from)} to ${nameOf(event.to)} after the quota threshold was reached.`,
            'Undo',
          )
          .then(async (choice) => {
            if (choice === 'Undo') await accountService.undo(event.provider);
          });
      },
      log: (message, error) => logError(message, error),
    });
    autoSwitchController.start();
    autoSwitchQuotaService.startPolling();
  };
  configureAutoSwitch();
  context.subscriptions.push(
    { dispose: disposeAutoSwitch },
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('sidekick.accounts.autoSwitchThreshold')) {
        configureAutoSwitch();
      }
    }),
  );

  registerAccountCommands(context, {
    accountService,
    loginRunner: accountLoginRunner,
    getInferenceProviderId: () => authService?.getProviderId() ?? null,
  });
  log('Multi-account service initialized');

  // Register inline completion provider using CompletionService
  const inlineProvider = new InlineCompletionProvider(completionService);
  const inlineDisposable = vscode.languages.registerInlineCompletionItemProvider(
    { pattern: '**' }, // All files
    inlineProvider,
  );
  context.subscriptions.push(inlineDisposable);

  // Create ExplanationService for explain provider
  const explanationService = new ExplanationService(authService);

  // Create Explain provider (creates panel on demand) with injected service
  explainProvider = new ExplainViewProvider(context.extensionUri, explanationService);
  context.subscriptions.push(explainProvider);

  // Create ErrorExplanationService for error explanations
  const errorExplanationService = new ErrorExplanationService(authService);

  // Create ErrorViewProvider for error explanation panel
  const errorViewProvider = new ErrorViewProvider(context.extensionUri, errorExplanationService);
  context.subscriptions.push(errorViewProvider);

  // Create InlineChatService for inline chat
  const inlineChatService = new InlineChatService(authService);

  // Create InlineChatProvider for quick ask
  inlineChatProvider = new InlineChatProvider(inlineChatService);
  context.subscriptions.push(inlineChatProvider);

  // Register error explanation code action provider
  const errorProvider = new ErrorExplanationProvider();
  context.subscriptions.push(
    // Any language with diagnostics: the explanation doesn't depend on it.
    vscode.languages.registerCodeActionsProvider(
      [{ scheme: 'file' }, { scheme: 'untitled' }],
      errorProvider,
      { providedCodeActionKinds: ErrorExplanationProvider.providedCodeActionKinds },
    ),
  );

  // Register commands
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.toggle', async () => {
      // Read the setting rather than a cached flag, so edits made in the
      // Settings UI are respected.
      const config = vscode.workspace.getConfiguration('sidekick');
      const next = !config.get<boolean>('enabled', true);
      await config.update('enabled', next, vscode.ConfigurationTarget.Global);
      statusBarManager?.setCompletionsEnabled(
        vscode.workspace.getConfiguration('sidekick').get<boolean>('enabled', true),
      );
      vscode.window.showInformationMessage(
        `Sidekick inline completions ${next ? 'enabled' : 'disabled'}.`,
      );
    }),
  );

  // Register show logs command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.showLogs', () => {
      showLog();
    }),
  );

  // Register open dashboard command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.openDashboard', () => {
      // Focus the dashboard view in the sidebar
      vscode.commands.executeCommand('sidekick.dashboard.focus');
    }),
  );

  // Register open CLI dashboard command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.openCliDashboard', () => {
      const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      const providerId = sessionMonitor?.getProvider().id;
      openCliDashboard({ workspacePath, providerId });
    }),
  );

  // Register native extracted session assets command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.extractAssets', async () => {
      const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      const providerId = sessionMonitor?.getProvider().id;
      await showExtractedSessionAssets({ workspacePath, providerId });
    }),
  );

  // Register start monitoring command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.startMonitoring', async () => {
      if (!sessionMonitor) {
        showMonitoringRequired();
        return;
      }

      if (sessionMonitor.isActive()) {
        vscode.window.showInformationMessage('Session monitoring is already active');
        return;
      }

      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      const customPath = sessionMonitor.getCustomPath();
      if (!workspaceFolder && !customPath) {
        vscode.window.showWarningMessage('Open a workspace folder or browse for a session folder.');
        return;
      }

      const active = workspaceFolder
        ? await sessionMonitor.start(workspaceFolder.uri.fsPath)
        : await sessionMonitor.startWithCustomPath(customPath!);
      if (active) {
        vscode.window.showInformationMessage('Session monitoring started');
        log(`Session monitoring started: ${sessionMonitor.getSessionPath()}`);
      } else if (sessionMonitor.isInDiscoveryMode()) {
        vscode.window.showInformationMessage(
          `No active session found. Waiting for ${sessionMonitor.getProvider().displayName} to start...`,
        );
        log('Session monitor in discovery mode, waiting for session');
      }
    }),
  );

  // Register stop monitoring command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.stopMonitoring', () => {
      if (!sessionMonitor) {
        showMonitoringRequired();
        return;
      }

      if (sessionMonitor.isStopped()) {
        vscode.window.showInformationMessage('Session monitoring is not active');
        return;
      }

      sessionMonitor.stop();

      vscode.window.showInformationMessage('Session monitoring stopped');
      log('Session monitoring stopped by user');
    }),
  );

  // Register refresh session command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.refreshSession', async () => {
      if (!sessionMonitor) {
        showMonitoringRequired();
        return;
      }

      const found = await sessionMonitor.refreshSession();
      if (found) {
        vscode.window.showInformationMessage(`Session found and attached — ${getRandomPhrase()}`);
        log(`Session refreshed: ${sessionMonitor.getSessionPath()}`);
      } else {
        vscode.window.showInformationMessage('No active session found. Still searching...');
      }
    }),
  );

  // Register session provider switch command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.setSessionProvider', (providerId: string) => {
      // Queue behind any switch still running: the dashboard's picker can
      // send several in quick succession, and overlapping switches acted on
      // one monitor at once.
      pendingProviderSwitches++;
      const run = providerSwitchQueue.then(() => switchSessionProvider(providerId));
      providerSwitchQueue = run.catch(() => undefined);
      return run.finally(() => {
        pendingProviderSwitches--;
      });
    }),
  );

  async function switchSessionProvider(providerId: string): Promise<void> {
    if (!sessionMonitor) {
      showMonitoringRequired();
      return;
    }

    if (
      providerId !== 'claude-code' &&
      providerId !== 'opencode' &&
      providerId !== 'codex' &&
      providerId !== 'gemini' &&
      providerId !== 'antigravity'
    ) {
      vscode.window.showErrorMessage(`Unknown session provider: ${providerId}`);
      return;
    }

    const currentProviderId = sessionMonitor.getProvider().id;
    if (currentProviderId === providerId) {
      return;
    }

    const config = vscode.workspace.getConfiguration('sidekick');
    const target = vscode.workspace.workspaceFolders?.length
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;
    // This command switches live; pendingProviderSwitches keeps the
    // settings listener from also asking for a reload.
    await config.update('sessionProvider', providerId, target);

    const newProvider = detectProvider();

    const switched = await sessionMonitor.switchProvider(newProvider);
    if (!switched) {
      log(`Switched session provider to ${providerId}, no active session found yet`);
    }

    peakHoursService?.reconcile();
    dashboardProvider?.refreshSessionView();
  }

  // Register session diagnostics command (helps debug path resolution issues)
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.doctor', async () => {
      const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspacePath) {
        vscode.window.showErrorMessage('No workspace folder open');
        return;
      }
      const deprecatedSettings = collectDeprecatedSettings(
        vscode.workspace.getConfiguration('sidekick'),
      );
      const report = await runDoctor({
        cwd: workspacePath,
        deprecatedSettings,
        provider: sessionMonitor?.getProvider().id,
      });
      log(formatHealthReport(report));
      log('Pricing:');
      for (const line of describePricingCatalog(
        getPricingCatalogInfo(),
        getCustomModelPricingStatus(),
      )) {
        log(`  ${line.warning ? '!' : '·'} ${line.label}: ${line.value}`);
      }
      showLog();
      const message = `Sidekick Doctor: ${report.status} (${report.checks.filter((check) => check.status === 'warning' || check.status === 'error').length} items need attention)`;
      if (report.status === 'healthy') vscode.window.showInformationMessage(message);
      else vscode.window.showWarningMessage(message);
      // The Health tab shows the same report with provider diagnostics and failing tools.
      if (dashboardProvider) {
        try {
          await vscode.commands.executeCommand(`${DashboardViewProvider.viewType}.focus`);
        } catch {
          // The view container may be hidden; the tab still switches for the next show.
        }
        dashboardProvider.showTab('health');
      }
    }),
    vscode.commands.registerCommand('sidekick.sessionDiagnostics', async () => {
      const { getSessionDiagnostics } = await import('./services/SessionPathResolver');

      const workspaceFolders = vscode.workspace.workspaceFolders;
      if (!workspaceFolders || workspaceFolders.length === 0) {
        vscode.window.showErrorMessage('No workspace folder open');
        return;
      }

      const workspacePath = workspaceFolders[0].uri.fsPath;
      const diag = getSessionDiagnostics(workspacePath);

      // Log detailed diagnostics
      // Path resolution is Claude Code's ~/.claude/projects layout.
      log('=== Session Diagnostics (Claude Code) ===');
      log(`Platform: ${diag.platform}`);
      log(`Workspace path: ${diag.workspacePath}`);
      log(`Encoded path: ${diag.encodedPath}`);
      log(`Expected session dir: ${diag.expectedSessionDir}`);
      log(`Expected dir exists: ${diag.expectedDirExists}`);
      log(`Discovered session dir: ${diag.discoveredSessionDir || '(not found)'}`);
      log(`Existing project dirs (${diag.existingProjectDirs.length}):`);
      diag.existingProjectDirs.forEach((dir) => log(`  - ${dir}`));
      if (diag.similarDirs.length > 0) {
        log(`Similar dirs (possible matches):`);
        diag.similarDirs.forEach((dir) => log(`  - ${dir}`));
      }
      log('=== End Diagnostics ===');

      // Show output channel
      showLog();

      // Show summary to user
      if (diag.discoveredSessionDir) {
        const message =
          diag.discoveredSessionDir === diag.expectedSessionDir
            ? `Session directory found: ${diag.discoveredSessionDir}`
            : `Session directory discovered (encoding differs): ${diag.discoveredSessionDir}`;
        vscode.window.showInformationMessage(message);
      } else if (diag.similarDirs.length > 0) {
        vscode.window.showWarningMessage(
          `Expected dir not found. Similar dirs exist: ${diag.similarDirs.join(', ')}. Check Sidekick logs for details.`,
        );
      } else {
        const providerId = sessionMonitor?.getProvider().id;
        const note =
          providerId && providerId !== 'claude-code'
            ? ' This check covers Claude Code only; the active session provider is ' +
              (providerId === 'codex' ? 'Codex' : 'OpenCode') +
              '.'
            : '';
        vscode.window.showWarningMessage(
          `No Claude Code session directory found. Expected: ${diag.expectedSessionDir}.${note} Check Sidekick logs for details.`,
        );
      }
    }),
  );

  // Register select session folder command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.selectSessionFolder', async () => {
      if (!sessionFolderPicker) {
        showMonitoringRequired();
        return;
      }

      await sessionFolderPicker.selectAndMonitorSession();
    }),
  );

  // Register clear custom session path command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.clearCustomSessionPath', async () => {
      if (!sessionMonitor) {
        showMonitoringRequired();
        return;
      }

      if (!sessionMonitor.isUsingCustomPath()) {
        vscode.window.showInformationMessage('Already using auto-detect mode');
        return;
      }

      await sessionMonitor.clearCustomPath();

      // Restart with workspace-based discovery
      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      if (workspaceFolder) {
        const active = await sessionMonitor.start(workspaceFolder.uri.fsPath);
        if (active) {
          vscode.window.showInformationMessage('Switched to auto-detect mode');
          log(`Reset to auto-detect, now monitoring: ${sessionMonitor.getSessionPath()}`);
        } else {
          vscode.window.showInformationMessage(
            'Switched to auto-detect mode. Waiting for session...',
          );
          log('Reset to auto-detect, no session found yet');
        }
      } else {
        vscode.window.showInformationMessage(
          'Custom path cleared. Open a workspace to auto-detect sessions.',
        );
      }
    }),
  );

  // Register dump session report command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.dumpSession', async () => {
      if (!sessionMonitor) {
        showMonitoringRequired();
        return;
      }

      const sessionPath = sessionMonitor.getSessionPath();
      if (!sessionPath) {
        vscode.window.showInformationMessage(
          'No session is attached, so there is nothing to dump. Pick one in Session Analytics first.',
        );
        return;
      }

      const formatPick = await vscode.window.showQuickPick(
        [
          {
            label: 'Markdown',
            description: 'Structured report with tables',
            value: 'markdown' as const,
          },
          { label: 'Text', description: 'Plain text timeline', value: 'text' as const },
          { label: 'JSON', description: 'Raw metrics object', value: 'json' as const },
          {
            label: 'HTML Report',
            description: 'Full transcript report in browser',
            value: 'html' as const,
          },
        ],
        { placeHolder: 'Select output format' },
      );

      if (!formatPick) return;

      // HTML report opens in browser instead of editor
      if (formatPick.value === 'html') {
        await vscode.commands.executeCommand('sidekick.generateReport');
        return;
      }

      const { formatSessionText, formatSessionMarkdown, formatSessionJson } =
        await import('sidekick-shared');
      const metrics = sessionMonitor.getAggregatedMetrics();
      const sessionFileName = path.basename(sessionPath);

      let content: string;
      let language: string;
      switch (formatPick.value) {
        case 'markdown':
          content = formatSessionMarkdown(metrics, { sessionFileName });
          language = 'markdown';
          break;
        case 'json':
          content = formatSessionJson(metrics);
          language = 'json';
          break;
        case 'text':
        default:
          content = formatSessionText(metrics, { width: 120 });
          language = 'plaintext';
          break;
      }

      const doc = await vscode.workspace.openTextDocument({ content, language });
      await vscode.window.showTextDocument(doc);
    }),
  );

  // Register HTML report generation command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.generateReport', async () => {
      if (!sessionMonitor) {
        showMonitoringRequired();
        return;
      }

      const sessionPath = sessionMonitor.getSessionPath();
      if (!sessionPath) {
        vscode.window.showErrorMessage('No active session to generate report from');
        return;
      }

      const { generateHtmlReport, parseTranscriptFromEvents } = await import('sidekick-shared');

      // Metrics come from the live monitor; the transcript is one read through
      // the provider's canonical reader (flushed so a trailing line counts).
      const metrics = sessionMonitor.getAggregatedMetrics();
      const provider = sessionMonitor.getProvider();
      const reader = provider.createReader(sessionPath);
      const events = reader.readAll();
      reader.flush();
      const transcript = parseTranscriptFromEvents(events);
      const sessionFileName = path.basename(sessionPath);
      // The activity section shows the same log as the Activity Map view.
      const activityStore = sessionMonitor.getActivityStore();
      const html = generateHtmlReport(metrics, transcript, {
        sessionFileName,
        subagents: sessionMonitor.getSubagentStats(),
        activity: { snapshot: activityStore.snapshot(), insights: activityStore.insights() },
      });

      const panel = vscode.window.createWebviewPanel(
        'sidekick.htmlReport',
        `Session Report — ${sessionFileName}`,
        vscode.ViewColumn.One,
        { enableScripts: true },
      );

      // Inject the CSP: nonce'd <style>/<script> blocks, the report's fixed
      // inline handlers allowed by hash, and inline style attributes.
      const nonce = getNonce();
      const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${buildReportCsp(panel.webview.cspSource, nonce)}">`;
      const securedHtml = html
        .replace('<head>', `<head>\n${cspMeta}`)
        .replace(/<style>/g, `<style nonce="${nonce}">`)
        .replace(/<script>/g, `<script nonce="${nonce}">`);
      panel.webview.html = securedHtml;
    }),
  );

  // Register status bar menu command
  const statuslineInstaller = new ClaudeStatuslineInstaller();
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.installStatusline', () => {
      try {
        const result = statuslineInstaller.install();
        vscode.window.showInformationMessage(
          result.changed
            ? 'Sidekick statusline installed for Claude Code.'
            : 'Sidekick statusline is already installed.',
        );
      } catch (error) {
        vscode.window.showErrorMessage(
          `Sidekick statusline was not installed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }),
    vscode.commands.registerCommand('sidekick.uninstallStatusline', () => {
      try {
        const result = statuslineInstaller.uninstall();
        vscode.window.showInformationMessage(
          result.restored
            ? 'Sidekick statusline removed and the previous statusline restored.'
            : 'Sidekick statusline removed.',
        );
      } catch (error) {
        vscode.window.showErrorMessage(
          `Sidekick statusline was not removed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }),
  );

  // Register status bar menu command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.showMenu', async () => {
      const items = buildCommandCatalog(
        context.extension.packageJSON,
        new Set(['sidekick.showMenu']),
      );
      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: `Sidekick commands (${items.length})`,
        matchOnDescription: true,
      });
      if (selected) await vscode.commands.executeCommand(selected.command);
    }),
  );

  // Register switch inference provider command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.setInferenceProvider', async () => {
      const current = authService?.getProviderId() ?? 'claude-max';
      const providers: Array<{ label: string; description: string; id: string }> = [
        {
          label: '$(sparkle) Claude (Max Subscription)',
          description: 'Uses Claude Code CLI — no extra API cost',
          id: 'claude-max',
        },
        {
          label: '$(key) Claude (API Key)',
          description: 'Direct Anthropic API — per-token billing',
          id: 'claude-api',
        },
        {
          label: '$(cloud) OpenCode',
          description: 'Uses your configured OpenCode model/provider',
          id: 'opencode',
        },
        { label: '$(terminal) Codex CLI', description: 'Uses OpenAI API', id: 'codex' },
        {
          label: '$(search) Auto-Detect',
          description: 'Detect most recently used agent',
          id: 'auto',
        },
      ];

      // Mark the setting's value as current. 'auto' is the contributed default,
      // so it is the current choice whenever the setting resolves to it; the
      // provider it resolved to is named rather than marked as a pinned choice.
      const configured =
        vscode.workspace.getConfiguration('sidekick').get<string>('inferenceProvider') ?? 'auto';
      for (const p of providers) {
        if (configured === 'auto' && p.id === 'auto') {
          const resolvedName = providers
            .find((q) => q.id === current)
            ?.label.replace(/^\$\([^)]*\)\s*/, '');
          p.description += resolvedName ? ` (current → ${resolvedName})` : ' (current)';
        } else if (configured !== 'auto' && p.id === current) {
          p.description += ' (current)';
        }
      }

      const selected = await vscode.window.showQuickPick(providers, {
        placeHolder: 'Select inference provider',
      });

      if (selected) {
        await vscode.workspace
          .getConfiguration('sidekick')
          .update('inferenceProvider', selected.id, vscode.ConfigurationTarget.Global);
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.triggerCompletion', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.setStatusBarMessage(
          '$(info) Sidekick: open a file to get a completion',
          3000,
        );
        return;
      }
      const scheme = editor.document.uri.scheme;
      if (scheme !== 'file' && scheme !== 'untitled') {
        vscode.window.setStatusBarMessage('$(info) Sidekick: completions work in files only', 3000);
        return;
      }
      // The provider answers nothing at all when completions are off, which
      // looked like the shortcut was broken.
      if (!vscode.workspace.getConfiguration('sidekick').get<boolean>('enabled')) {
        const turnOn = 'Turn On';
        const action = await vscode.window.showInformationMessage(
          'Sidekick inline completions are off.',
          turnOn,
        );
        if (action !== turnOn) return;
        await vscode.workspace
          .getConfiguration('sidekick')
          .update('enabled', true, vscode.ConfigurationTarget.Global);
        if (!vscode.workspace.getConfiguration('sidekick').get<boolean>('enabled')) {
          void vscode.window.showWarningMessage(
            'A workspace setting keeps Sidekick inline completions off (sidekick.enabled).',
          );
          return;
        }
      }
      // The user knows the shortcut now: clear the reminder and stop showing it.
      statusBarManager?.noteCompletionTriggered();
      // Trigger inline completion manually
      await vscode.commands.executeCommand('editor.action.inlineSuggest.trigger');
    }),
  );

  // Register set API key command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.setApiKey', async () => {
      const key = await vscode.window.showInputBox({
        prompt: 'Enter your Anthropic API Key',
        placeHolder: 'sk-ant-...',
        password: true,
        ignoreFocusOut: true,
      });

      if (key) {
        await authService?.getSecretsManager().setApiKey(key);
        vscode.window.showInformationMessage('API key saved securely.');
      }
    }),
  );

  // Register test connection command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.testConnection', async () => {
      if (!authService) {
        vscode.window.showErrorMessage('Auth service not initialized');
        return;
      }

      statusBarManager?.setLoading('Testing connection');

      const result = await Promise.resolve(
        vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: 'Testing connection...',
            cancellable: true,
          },
          async (_progress, token) => {
            const testResult = authService!.testConnection();
            return new Promise<Awaited<typeof testResult>>((resolve, reject) => {
              token.onCancellationRequested(() => {
                reject(new Error('Cancelled'));
              });
              testResult.then(resolve, reject);
            });
          },
        ),
      ).catch((error: Error) => {
        if (error.message === 'Cancelled') {
          return null;
        }
        throw error;
      });

      if (!result) {
        statusBarManager?.setConnected();
        return;
      }

      if (result.success) {
        statusBarManager?.setConnected();
        vscode.window.showInformationMessage(result.message);
      } else {
        statusBarManager?.setError(result.message);
        vscode.window.showErrorMessage(result.message);
      }
    }),
  );

  /**
   * Generates commit message with progress indicator and SCM input population.
   * @param guidance - Optional user guidance for regeneration (e.g., "focus on the API changes")
   */
  async function generateCommitMessageWithProgress(guidance?: string): Promise<void> {
    await gitReady;
    if (!commitMessageService || !gitService) {
      return;
    }

    const isRegenerate = guidance !== undefined;

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.SourceControl,
        title: isRegenerate ? 'Regenerating commit message' : 'Generating commit message',
        cancellable: true,
      },
      async (progress, token) => {
        // Wire VS Code CancellationToken to AbortController for the service
        const abortController = new AbortController();
        token.onCancellationRequested(() => abortController.abort());

        try {
          progress.report({ message: 'Reading changes...' });

          const result = await commitMessageService!.generateCommitMessage(
            guidance,
            abortController.signal,
          );

          if (result.cancelled || token.isCancellationRequested) {
            statusBarManager?.setConnected();
            return;
          }

          if (result.notice && result.error) {
            statusBarManager?.setConnected();
            void vscode.window.showWarningMessage(result.error);
            return;
          }

          if (result.error) {
            statusBarManager?.setError(result.error);
            // Not awaited, so the progress closes while the notification is open.
            void showProviderFailure(
              `Commit message generation failed: ${result.error}`,
              result.cause,
              () => generateCommitMessageWithProgress(guidance),
            );
            return;
          }

          if (result.message) {
            // Set message in SCM input box (skip confirmation if regenerating)
            // Pass repoPath to ensure message goes to the correct repository
            const success = await gitService!.setCommitMessage(
              result.message,
              !isRegenerate,
              result.repoPath,
            );

            if (success) {
              statusBarManager?.setConnected();

              // Show success with regenerate option (don't await - let progress complete)
              vscode.window
                .showInformationMessage(
                  `Commit message generated`,
                  'Regenerate',
                  'Regenerate with guidance',
                )
                .then(async (action) => {
                  if (action === 'Regenerate') {
                    generateCommitMessageWithProgress('');
                  } else if (action === 'Regenerate with guidance') {
                    const userGuidance = await vscode.window.showInputBox({
                      prompt: 'How should the commit message be different?',
                      placeHolder:
                        'e.g., focus on the bug fix, make it shorter, mention the refactoring',
                      ignoreFocusOut: true,
                    });
                    if (userGuidance) {
                      generateCommitMessageWithProgress(userGuidance);
                    }
                  }
                });
            } else {
              // User cancelled overwrite or no repo
              statusBarManager?.setConnected();
            }
          } else {
            statusBarManager?.setConnected();
            vscode.window.showWarningMessage(
              'Could not generate a valid commit message. Try with different changes.',
            );
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          statusBarManager?.setError(message);
          void showProviderFailure(`Commit message generation failed: ${message}`, error, () =>
            generateCommitMessageWithProgress(guidance),
          );
        }
      },
    );
  }

  // Register generate commit message command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.generateCommitMessage', async () => {
      await gitReady;
      if (!commitMessageService || !gitService) {
        vscode.window.showErrorMessage(
          'Git integration not available. Cannot generate commit message.',
        );
        return;
      }

      await generateCommitMessageWithProgress();
    }),
  );

  // Register review changes command
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'sidekick.reviewChanges',
      async (sourceControl?: { rootUri?: vscode.Uri }) => {
        await gitReady;
        if (!preCommitReviewService) {
          vscode.window.showErrorMessage('Git integration not available. Cannot review changes.');
          return;
        }
        // A Source Control title button passes its repository; review that one.
        const repoRoot = sourceControl?.rootUri?.fsPath;
        const retry = () => vscode.commands.executeCommand('sidekick.reviewChanges', sourceControl);

        // The service shows the one cancellable progress notification; an outer
        // one stacked a second toast whose Cancel did not stop the request.
        try {
          const result = await preCommitReviewService.reviewChanges(undefined, repoRoot);

          if (result.cancelled) {
            return;
          }

          if (result.notice && result.error) {
            void vscode.window.showWarningMessage(result.error);
            return;
          }

          if (result.error) {
            void showProviderFailure(`Review failed: ${result.error}`, result.cause, retry);
            return;
          }

          if (result.issueCount === 0) {
            vscode.window.showInformationMessage('AI Review complete: No issues found!');
          } else {
            vscode.window
              .showInformationMessage(
                `AI Review complete: ${result.issueCount} suggestion${result.issueCount === 1 ? '' : 's'}. Check Problems panel.`,
                'Clear Review',
              )
              .then((action) => {
                if (action === 'Clear Review') {
                  vscode.commands.executeCommand('sidekick.clearReview');
                }
              });
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          void showProviderFailure(`Review failed: ${message}`, error, retry);
        }
      },
    ),
  );

  // Register clear review command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.clearReview', () => {
      if (preCommitReviewService) {
        preCommitReviewService.clearReview();
        vscode.window.showInformationMessage('AI Review diagnostics cleared');
      }
    }),
  );

  /**
   * Generates a PR description with a progress notification.
   * @param baseBranch - Base to compare against; a retry passes the one the
   *   failed attempt used, so the user is not asked for it again
   */
  async function generatePrDescriptionWithProgress(baseBranch?: string): Promise<void> {
    // The service shows the one cancellable progress notification.
    try {
      const result = await prDescriptionService!.generatePrDescription(baseBranch);

      if (result.cancelled) {
        return;
      }

      if (result.notice && result.error) {
        void vscode.window.showWarningMessage(result.error);
        return;
      }

      if (result.noCommits) {
        // Nothing to describe against this base: offer another one rather
        // than reporting a failure.
        const choose = 'Choose Base Branch…';
        const action = await vscode.window.showWarningMessage(result.error ?? '', choose);
        if (action === choose) {
          const next = await prDescriptionService!.chooseBaseBranch(result.baseBranch);
          if (next) await generatePrDescriptionWithProgress(next);
        }
        return;
      }

      if (result.error) {
        void showProviderFailure(`PR description failed: ${result.error}`, result.cause, () =>
          generatePrDescriptionWithProgress(result.baseBranch ?? baseBranch),
        );
        return;
      }

      if (result.description) {
        const message = `PR description copied to clipboard! (${result.commitCount} commit${result.commitCount === 1 ? '' : 's'} analyzed)`;
        const compareUrl = result.compareUrl;
        if (compareUrl) {
          vscode.window.showInformationMessage(message, 'Open Pull Request').then((action) => {
            if (action === 'Open Pull Request') {
              vscode.env.openExternal(vscode.Uri.parse(compareUrl));
            }
          });
        } else {
          vscode.window.showInformationMessage(message);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      void showProviderFailure(`PR description failed: ${message}`, error, () =>
        generatePrDescriptionWithProgress(baseBranch),
      );
    }
  }

  // Register generate PR description command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.generatePrDescription', async () => {
      await gitReady;
      if (!prDescriptionService) {
        vscode.window.showErrorMessage(
          'Git integration not available. Cannot generate PR description.',
        );
        return;
      }

      await generatePrDescriptionWithProgress();
    }),
  );

  // Register transform selected code command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.transform', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.selection.isEmpty) {
        vscode.window.showWarningMessage('Select code to transform first');
        return;
      }
      // The keybinding's `!editorReadonly` doesn't cover the Command Palette.
      if (isReadonlyDocument(editor.document)) {
        vscode.window.showWarningMessage(
          'This editor is read-only, so code cannot be transformed.',
        );
        return;
      }

      const instruction = await vscode.window.showInputBox({
        prompt: 'How should this code be transformed?',
        placeHolder: 'e.g., Add error handling, Convert to async/await, Add types',
        ignoreFocusOut: true,
      });

      if (!instruction) {
        return; // User cancelled
      }

      const language = editor.document.languageId;
      const config = vscode.workspace.getConfiguration('sidekick');
      const model = resolveModel(
        config.get<string>('transformModel') ?? 'auto',
        authService!.getProviderId(),
        'transformModel',
      );
      const contextLines = config.get<number>('transformContextLines') ?? 50;

      // Get context before selection
      const selectionStart = editor.selection.start;
      const prefixStartLine = Math.max(0, selectionStart.line - contextLines);
      const prefixRange = new vscode.Range(new vscode.Position(prefixStartLine, 0), selectionStart);
      const prefix = editor.document.getText(prefixRange);

      // Get context after selection
      const selectionEnd = editor.selection.end;
      const suffixEndLine = Math.min(
        editor.document.lineCount - 1,
        selectionEnd.line + contextLines,
      );
      const suffixRange = new vscode.Range(
        selectionEnd,
        new vscode.Position(suffixEndLine, editor.document.lineAt(suffixEndLine).text.length),
      );
      const suffix = editor.document.getText(suffixRange);

      // Capture where the request was made: the user can move the cursor,
      // switch editors or keep typing while the transform runs.
      const originalSelection = editor.selection;
      const selectedText = editor.document.getText(originalSelection);
      const target: EditTarget = {
        document: editor.document,
        range: new vscode.Range(originalSelection.start, originalSelection.end),
        version: editor.document.version,
      };

      // One request; a retryable provider failure offers to run it again.
      const attempt = async (): Promise<void> => {
        statusBarManager?.setLoading('Transforming');

        try {
          log(`Transform starting: model=${model}, language=${language}`);

          // Build prompt using prompt templates
          const prompt =
            getTransformSystemPrompt() +
            '\n\n' +
            getTransformUserPrompt(selectedText, instruction, language, prefix, suffix);

          log(`Calling authService.complete...`);

          // Calculate context size for timeout scaling
          const contextSize = new TextEncoder().encode(prompt).length;
          const timeoutManager = getTimeoutManager();
          const timeoutConfig = timeoutManager.getTimeoutConfig('codeTransform');

          // Execute with timeout management and retry support
          const operationLabel = `Transforming code via ${authService!.getProviderDisplayName()} · ${model}`;
          const result = await timeoutManager.executeWithTimeout({
            operation: operationLabel,
            task: (signal: AbortSignal) =>
              authService!.complete(prompt, {
                model,
                effort: featureEffort('transformModel'),
                maxTokens: 4096,
                signal,
              }),
            config: timeoutConfig,
            contextSize,
            showProgress: true,
            cancellable: true,
            onTimeout: (timeoutMs: number, contextKb: number, retry?: RetryAttempt) =>
              timeoutManager.promptRetry(operationLabel, timeoutMs, contextKb, retry),
          });

          if (!result.success) {
            if (result.timedOut && result.retryDeclined) {
              // The user already saw the timeout and chose not to retry.
              statusBarManager?.setConnected();
              return;
            }
            if (result.timedOut) {
              statusBarManager?.setError('Timeout');
              vscode.window.showErrorMessage(
                `Transform timed out after ${formatTimeoutSeconds(result.timeoutMs)}. Try again or increase the timeout in settings.`,
              );
              return;
            }
            if (result.error?.name === 'AbortError') {
              statusBarManager?.setConnected();
              return; // User cancelled
            }
            throw result.error ?? new Error('Unknown error');
          }

          log(`Transform completed, result length: ${result.result!.length}`);

          // Clean the response
          const cleaned = cleanTransformResponse(result.result!);
          if (!cleaned) {
            vscode.window.showWarningMessage('No transformation returned');
            statusBarManager?.setConnected();
            return;
          }

          // Place the result where the code is now; a moved cursor doesn't
          // matter, but edited code means the result can't be placed safely.
          const range = locateEditRange(target, selectedText);
          if (!range) {
            statusBarManager?.setConnected();
            const copy = 'Copy Result';
            const action = await vscode.window.showWarningMessage(
              'The selected code changed while it was being transformed, so the result was not applied.',
              copy,
            );
            if (action === copy) await vscode.env.clipboard.writeText(cleaned);
            return;
          }

          const workspaceEdit = new vscode.WorkspaceEdit();
          workspaceEdit.replace(target.document.uri, range, cleaned);
          const success = await vscode.workspace.applyEdit(workspaceEdit);

          if (success) {
            statusBarManager?.setConnected();
          } else {
            statusBarManager?.setError('Edit failed');
            vscode.window.showErrorMessage('Failed to apply transformation');
          }
        } catch (error) {
          logError('Transform failed', error);
          const message = error instanceof Error ? error.message : 'Unknown error';
          statusBarManager?.setError(message);
          await showProviderFailure(`Transform failed: ${message}`, error, attempt);
        }
      };
      await attempt();
    }),
  );

  // Register generate documentation command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.generateDocs', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('No active editor');
        return;
      }

      if (!documentationService) {
        vscode.window.showErrorMessage('Documentation service not initialized');
        return;
      }

      // The keybinding's `!editorReadonly` doesn't cover the Command Palette.
      if (isReadonlyDocument(editor.document)) {
        vscode.window.showWarningMessage(
          'This editor is read-only, so documentation cannot be inserted.',
        );
        return;
      }

      // Capture editor state before async operation
      const originalEditor = editor;

      statusBarManager?.setLoading('Generating docs');

      // The service shows the one cancellable progress notification.
      try {
        const result = await documentationService.generateDocumentation(originalEditor);

        if (result.cancelled) {
          statusBarManager?.setConnected();
          return;
        }

        if (result.notice && result.error) {
          statusBarManager?.setConnected();
          void vscode.window.showWarningMessage(result.error);
          return;
        }

        if (result.error) {
          statusBarManager?.setError(result.error);
          // Retry re-runs the command on the editor active then.
          void showProviderFailure(
            `Documentation generation failed: ${result.error}`,
            result.cause,
            () => vscode.commands.executeCommand('sidekick.generateDocs'),
          );
          return;
        }

        if (result.documentation && result.insertLine !== undefined) {
          // The user may have switched editors or typed above the function
          // while the docs were generated: find the function again.
          const document = originalEditor.document;
          const insertLine = result.anchor
            ? relocateInsertLine(document, {
                version: result.anchor.version,
                anchorLine: result.anchor.line,
                anchorText: result.anchor.text,
                insertLine: result.insertLine,
              })
            : result.insertLine;
          if (insertLine === undefined) {
            statusBarManager?.setConnected();
            const copy = 'Copy Documentation';
            const action = await vscode.window.showWarningMessage(
              'The code changed while its documentation was generated, so it was not inserted.',
              copy,
            );
            if (action === copy) await vscode.env.clipboard.writeText(result.documentation);
            return;
          }

          const workspaceEdit = new vscode.WorkspaceEdit();
          if (insertLine >= document.lineCount) {
            // A Python body that doesn't exist yet, at the very end of the file.
            const lastLine = document.lineAt(document.lineCount - 1);
            workspaceEdit.insert(
              document.uri,
              lastLine.range.end,
              '\n' + result.documentation.replace(/\n$/, ''),
            );
          } else {
            workspaceEdit.insert(
              document.uri,
              new vscode.Position(insertLine, 0),
              result.documentation,
            );
          }
          const success = await vscode.workspace.applyEdit(workspaceEdit);

          if (success) {
            statusBarManager?.setConnected();
            log('Documentation generated and inserted successfully');
          } else {
            statusBarManager?.setError('Insert failed');
            vscode.window.showErrorMessage('Failed to insert documentation');
          }
        } else {
          statusBarManager?.setConnected();
          vscode.window.showWarningMessage(
            'Could not generate documentation. Try selecting the code to document.',
          );
        }
      } catch (error) {
        logError('Documentation generation failed', error);
        const message = error instanceof Error ? error.message : 'Unknown error';
        statusBarManager?.setError(message);
        void showProviderFailure(`Documentation generation failed: ${message}`, error, () =>
          vscode.commands.executeCommand('sidekick.generateDocs'),
        );
      }
    }),
  );

  // Helper for explain code with specific complexity
  const explainCodeWithComplexity = async (
    complexity: 'eli5' | 'curious-amateur' | 'imposter-syndrome' | 'senior' | 'phd',
  ) => {
    const editor = vscode.window.activeTextEditor;

    if (!editor || editor.selection.isEmpty) {
      vscode.window.showWarningMessage('Select code to explain');
      return;
    }

    if (!explainProvider) {
      vscode.window.showErrorMessage('Explain provider not initialized');
      return;
    }

    const selectedText = editor.document.getText(editor.selection);
    const fileName = editor.document.fileName.split(/[/\\]/).pop() || '';
    const languageId = editor.document.languageId;

    // The explanation webview owns the async request and renders its own
    // loading state. A cancellable VS Code progress wrapper here would close
    // immediately and advertise a Cancel action that cannot reach that request.
    explainProvider.showExplanation(selectedText, complexity, { fileName, languageId });
  };

  // Register explain code commands (base + complexity levels)
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.explainCode', () => {
      const config = vscode.workspace.getConfiguration('sidekick');
      const complexity = config.get<string>('explanationComplexity') ?? 'imposter-syndrome';
      return explainCodeWithComplexity(
        complexity as 'eli5' | 'curious-amateur' | 'imposter-syndrome' | 'senior' | 'phd',
      );
    }),
    vscode.commands.registerCommand('sidekick.explainCode.eli5', () =>
      explainCodeWithComplexity('eli5'),
    ),
    vscode.commands.registerCommand('sidekick.explainCode.curiousAmateur', () =>
      explainCodeWithComplexity('curious-amateur'),
    ),
    vscode.commands.registerCommand('sidekick.explainCode.imposterSyndrome', () =>
      explainCodeWithComplexity('imposter-syndrome'),
    ),
    vscode.commands.registerCommand('sidekick.explainCode.senior', () =>
      explainCodeWithComplexity('senior'),
    ),
    vscode.commands.registerCommand('sidekick.explainCode.phd', () =>
      explainCodeWithComplexity('phd'),
    ),
  );

  // Register inline chat command
  context.subscriptions.push(
    vscode.commands.registerCommand('sidekick.inlineChat', async () => {
      if (!inlineChatProvider) {
        vscode.window.showErrorMessage('Inline chat provider not initialized');
        return;
      }

      await inlineChatProvider.showInlineChat();
    }),
  );

  // Helper for explain error with specific complexity
  const explainErrorWithComplexity = async (
    uri: vscode.Uri | undefined,
    passedDiagnostic: vscode.Diagnostic | undefined,
    complexity?: 'eli5' | 'curious-amateur' | 'imposter-syndrome' | 'senior' | 'phd',
  ) => {
    // Editor context menus pass only the URI; the lightbulb passes the diagnostic.
    const resolved = await resolveDiagnosticAtSelection(uri, passedDiagnostic);
    if (!resolved) return;
    const { diagnostic } = resolved;
    const document = await vscode.workspace.openTextDocument(resolved.uri);
    // The explanation service shows the one cancellable progress notification.
    await errorViewProvider.showErrorExplanation(document, diagnostic, 'explain', complexity);
  };

  // Register explain error commands (base + complexity levels)
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'sidekick.explainError',
      async (uri?: vscode.Uri, diagnostic?: vscode.Diagnostic) => {
        return explainErrorWithComplexity(uri, diagnostic);
      },
    ),
    vscode.commands.registerCommand(
      'sidekick.explainError.eli5',
      async (uri?: vscode.Uri, diagnostic?: vscode.Diagnostic) => {
        return explainErrorWithComplexity(uri, diagnostic, 'eli5');
      },
    ),
    vscode.commands.registerCommand(
      'sidekick.explainError.curiousAmateur',
      async (uri?: vscode.Uri, diagnostic?: vscode.Diagnostic) => {
        return explainErrorWithComplexity(uri, diagnostic, 'curious-amateur');
      },
    ),
    vscode.commands.registerCommand(
      'sidekick.explainError.imposterSyndrome',
      async (uri?: vscode.Uri, diagnostic?: vscode.Diagnostic) => {
        return explainErrorWithComplexity(uri, diagnostic, 'imposter-syndrome');
      },
    ),
    vscode.commands.registerCommand(
      'sidekick.explainError.senior',
      async (uri?: vscode.Uri, diagnostic?: vscode.Diagnostic) => {
        return explainErrorWithComplexity(uri, diagnostic, 'senior');
      },
    ),
    vscode.commands.registerCommand(
      'sidekick.explainError.phd',
      async (uri?: vscode.Uri, diagnostic?: vscode.Diagnostic) => {
        return explainErrorWithComplexity(uri, diagnostic, 'phd');
      },
    ),
  );

  // Register fix error command
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'sidekick.fixError',
      async (uri: vscode.Uri | undefined, passedDiagnostic: vscode.Diagnostic | undefined) => {
        const resolved = await resolveDiagnosticAtSelection(uri, passedDiagnostic);
        if (!resolved) return;
        const { diagnostic } = resolved;
        const document = await vscode.workspace.openTextDocument(resolved.uri);
        // The explanation service shows the one cancellable progress notification.
        await errorViewProvider.showErrorExplanation(document, diagnostic, 'fix');
      },
    ),
  );
}

/**
 * Explains that a command needs session monitoring and offers to turn it on.
 * Enabling it triggers the existing reload prompt for that setting.
 */
function showMonitoringRequired(): void {
  void vscode.window
    .showInformationMessage(
      'This command needs session monitoring, which is turned off (sidekick.enableSessionMonitoring).',
      'Enable Monitoring',
    )
    .then(async (choice) => {
      if (choice === 'Enable Monitoring') {
        await vscode.workspace
          .getConfiguration('sidekick')
          .update('enableSessionMonitoring', true, vscode.ConfigurationTarget.Global);
      }
    });
}

/**
 * True when the document's file system refuses writes (a `git:` diff side, a
 * read-only provider). Untitled and unknown schemes count as writable.
 */
function isReadonlyDocument(document: vscode.TextDocument): boolean {
  return vscode.workspace.fs.isWritableFileSystem(document.uri.scheme) === false;
}

/**
 * Deactivates the extension.
 *
 * Called when the extension is deactivated.
 * Cleanup handled via context.subscriptions (AuthService, CompletionService).
 */
/** How long shutdown waits for store writes; VS Code allows deactivate a few seconds. */
const DEACTIVATE_WRITE_BUDGET_MS = 3_000;

export async function deactivate(): Promise<void> {
  // Cleanup handled via context.subscriptions (AuthService, CompletionService)
  disposeDashboardTerminal();
  // Ending the session here rather than at subscription disposal starts its
  // history writes (error history, snapshot) while VS Code still waits for
  // this promise; a write cut off mid-way leaves a temp file behind. `stop()`
  // is idempotent, so the later dispose does not end the session again.
  sessionMonitor?.stop();
  await waitForPendingAtomicWrites(DEACTIVATE_WRITE_BUDGET_MS);
}
