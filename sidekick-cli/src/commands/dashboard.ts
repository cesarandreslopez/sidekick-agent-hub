/**
 * `sidekick dashboard` — Full-screen TUI dashboard with live session data.
 * Uses Ink (React for the terminal) for rendering.
 */

import React from 'react';
import * as path from 'path';
import * as os from 'os';
import type { Command } from 'commander';
import * as fs from 'fs';
import {
  createWatcher,
  getAllDetectedProviders,
  generateHtmlReport,
  readSessionReportInputs,
  scanSessionSubagents,
  openInBrowser,
  readPlans,
  writePlans,
  resolveProjectIdentity,
  DEFAULT_QUOTA_THRESHOLDS,
  describeQuotaThresholdAlert,
  evaluateQuotaThresholds,
  BILLING_BLOCK_DURATION_MS,
  ObservedSessionCollector,
  observedSessionSourceFromProvider,
  collectUsageEvents,
  computeBillingBlocks,
  findActiveBillingBlock,
  billingBlockToStateFile,
  getActiveAccountStatus,
  listAccountsWithHealth,
  onAccountsChanged,
  quotaToStateFile,
  refreshInactiveAccounts,
  switchAccountAsync,
  getLastSwitch,
  undoLastSwitch,
  writeStateFile,
  GeminiQuotaWatcher,
  hasGeminiOauthCredentials,
  isAntigravityCliAvailable,
  isAntigravityInstalled,
  resolveQuota,
} from 'sidekick-shared';
import { applyClaudeSubagentMeta } from '../dashboard/subagentEvidence';
import type {
  AccountView,
  FollowEvent,
  PersistedPlan,
  PersistedPlanStep,
  ProviderId,
  SessionEvent,
  SessionProviderBase,
} from 'sidekick-shared';
import {
  ClaudeCodeProvider,
  OpenCodeProvider,
  CodexProvider,
  GeminiProvider,
  AntigravityProvider,
} from 'sidekick-shared';
import { resolveProvider } from '../cli';
import { DashboardState } from '../dashboard/DashboardState';
import type { DashboardMetrics } from '../dashboard/DashboardState';
import { loadStaticData } from '../dashboard/StaticDataLoader';
import type { StaticData } from '../dashboard/StaticDataLoader';
import { QuotaService } from '../dashboard/QuotaService';
import { ProviderStatusService } from '../dashboard/ProviderStatusService';
import { scopeDashboardProviderStatuses } from '../dashboard/providerStatusScope';
import type { DashboardProviderId } from '../dashboard/providerStatusScope';
import { UpdateCheckService } from '../updateCheck';
import { SessionsPanel } from '../dashboard/panels/SessionsPanel';
import { TasksPanel } from '../dashboard/panels/TasksPanel';
import { KanbanPanel } from '../dashboard/panels/KanbanPanel';
import { NotesPanel } from '../dashboard/panels/NotesPanel';
import { DecisionsPanel } from '../dashboard/panels/DecisionsPanel';
import { PlansPanel } from '../dashboard/panels/PlansPanel';
import { EventStreamPanel } from '../dashboard/panels/EventStreamPanel';
import { ChartsPanel } from '../dashboard/panels/ChartsPanel';
import { MapPanel } from '../dashboard/panels/MapPanel';
import type { SidePanel } from '../dashboard/panels/types';
import { showSessionPicker } from '../dashboard/ink/SessionPickerInk';
import {
  DASHBOARD_EXIT_SIGNALS,
  createAltScreen,
  type AltScreenSession,
} from '../dashboard/altScreen';
import { Dashboard } from '../dashboard/ink/Dashboard';
import { disableMouse } from '../dashboard/ink/mouse';
import { checkInteractivePreflight, currentTerminalCapabilities } from './interactivePreflight';
import {
  readActivityMapConfig,
  readCliConfig,
  readDashboardConfig,
  updateDashboardConfig,
} from '../utils/cliConfig';
import { PROVIDER_NAMES, accountDisplayName, summarizeSwitch } from './accounts/format';
import { staticDataFingerprint } from '../dashboard/staticDataFingerprint';
import { decideSessionFollow } from '../dashboard/sessionFollow';
import { initialDataStatus, type DataStatus } from '../dashboard/ink/dataStatus';
import type { DashboardNotice } from '../dashboard/ink/notice';
import type { QuotaAlertMemory } from 'sidekick-shared';
import type { PlanInfo, PlanStep } from '../dashboard/DashboardState';
import {
  createDashboardSignalHandler,
  createTuiFatalGuard,
  selectSessionProvider,
  signalExitCode,
  writeToStderr,
} from './dashboardLifecycle';

function createProviderById(id: ProviderId) {
  switch (id) {
    case 'opencode':
      return new OpenCodeProvider();
    case 'codex':
      return new CodexProvider({ includeCompressedRollouts: true });
    case 'gemini':
      return new GeminiProvider();
    case 'antigravity':
      return new AntigravityProvider();
    case 'claude-code':
    default:
      return new ClaudeCodeProvider();
  }
}

export function getProviderRuntimeIssue(
  provider: Pick<SessionProviderBase, 'id' | 'displayName' | 'getRuntimeStatus'>,
): string | null {
  if (provider.id !== 'opencode') {
    return null;
  }

  const status = provider.getRuntimeStatus?.();
  if (!status || status.available || status.kind === 'db_missing') {
    return null;
  }
  const detail = status.message ? ` ${status.message}` : '';
  const recommendation =
    status.kind === 'sqlite_missing'
      ? ' Recommendation: install `sqlite3`, ensure it is on PATH for the current shell, then retry.'
      : status.kind === 'sqlite_blocked'
        ? ' Recommendation: ensure `sqlite3` is executable in the same environment as this shell, then retry.'
        : ' Recommendation: verify `sqlite3` can read `opencode.db` in the current environment, then retry.';
  return `${provider.displayName} session database is unavailable.${detail}${recommendation}`;
}

export function inferPlanStatus(
  plan: PlanInfo,
): 'in_progress' | 'completed' | 'failed' | 'abandoned' {
  if (plan.steps.some((step) => step.status === 'failed')) return 'failed';
  if (plan.steps.some((step) => step.status === 'pending' || step.status === 'in_progress')) {
    return 'in_progress';
  }
  if (plan.steps.some((step) => step.status === 'completed')) return 'completed';
  return 'abandoned';
}

function toPersistedStep(step: PlanStep): PersistedPlanStep {
  return {
    id: step.id,
    description: step.description,
    status: step.status as PersistedPlanStep['status'],
    phase: step.phase,
    complexity: step.complexity,
    startedAt: step.startedAt,
    completedAt: step.completedAt,
    durationMs: step.durationMs,
    tokensUsed: step.tokensUsed,
    toolCalls: step.toolCalls,
    errorMessage: step.errorMessage,
    costUsd: step.costUsd,
  };
}

export async function persistPlan(state: DashboardState, workspacePath: string): Promise<void> {
  const metrics = state.getMetrics();
  const plan = metrics.plan;
  const sessionId = metrics.sessionId;
  if (!plan || !sessionId || (plan.steps.length === 0 && !plan.rawMarkdown)) return;

  const project = resolveProjectIdentity(workspacePath);
  const existing = await readPlans(project.canonicalSlug);
  const steps = plan.steps.map(toPersistedStep);
  const completed = steps.filter((step) => step.status === 'completed').length;
  const record: PersistedPlan = {
    id: `${sessionId}:${plan.title}`,
    projectSlug: project.canonicalSlug,
    sessionId,
    title: plan.title || 'Plan',
    source: plan.source ?? 'claude-code',
    createdAt: plan.enteredAt ?? new Date().toISOString(),
    completedAt: plan.exitedAt,
    status: inferPlanStatus(plan),
    steps,
    completionRate: steps.length > 0 ? completed / steps.length : 0,
    totalDurationMs: plan.totalDurationMs,
    totalTokensUsed: steps.reduce((sum, step) => sum + (step.tokensUsed ?? 0), 0) || undefined,
    totalToolCalls: steps.reduce((sum, step) => sum + (step.toolCalls ?? 0), 0) || undefined,
    totalCostUsd: steps.reduce((sum, step) => sum + (step.costUsd ?? 0), 0) || undefined,
    rawMarkdown: plan.rawMarkdown,
  };
  const withoutCurrent = existing.filter(
    (item) => !(item.sessionId === sessionId && item.title === record.title),
  );
  await writePlans(project.canonicalSlug, [record, ...withoutCurrent]);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** All-zero project data, used before the first load and after a failed one. */
function emptyStaticData(): StaticData {
  return {
    sessions: [],
    tasks: [],
    decisions: [],
    notes: [],
    plans: [],
    totalTokens: 0,
    totalCost: 0,
    totalSessions: 0,
  };
}

export async function dashboardAction(_opts: Record<string, unknown>, cmd: Command): Promise<void> {
  // Checked before anything is constructed, so a piped invocation allocates
  // nothing and has nothing to tear down. Without this, Ink renders its
  // "Raw mode is not supported" panel into the middle of a partial frame and
  // still exits 0, so callers read the failure as success.
  const preflight = checkInteractivePreflight(
    currentTerminalCapabilities(),
    'dashboard',
    'sidekick dump --format text   or   sidekick today',
  );
  if (preflight) {
    process.stderr.write(preflight.message);
    process.exitCode = preflight.exitCode;
    return;
  }

  const globalOpts = cmd.parent!.opts();
  const opts = cmd.opts();
  const provider = resolveProvider(globalOpts);
  const workspacePath = globalOpts.project || process.cwd();

  // ── Session picker (multi-provider) ──
  // The picker fills the terminal too, so it runs in the same alternate screen
  // as the dashboard; otherwise Ink's per-frame clear erases the scrollback.
  let altScreen: AltScreenSession | null = null;
  // Until the dashboard installs its own handlers, a signal must still restore
  // the main screen once the picker has entered the alternate one.
  const leaveOnEarlySignal = (signal?: NodeJS.Signals) => {
    altScreen?.leave();
    process.exit(signalExitCode(signal));
  };
  let sessionId: string | undefined = opts.session;
  let replay = !!opts.replay;
  let activeProvider = provider;
  const providerIssue = getProviderRuntimeIssue(provider);

  // Detect additional providers for the session picker
  const detectedIds = getAllDetectedProviders();
  const additionalProviders = detectedIds
    .filter((id: ProviderId) => id !== provider.id)
    .map((id: ProviderId) => createProviderById(id));

  if (!sessionId) {
    const sessions = providerIssue ? [] : provider.findAllSessions(workspacePath);
    const healthyAdditionalProviders = additionalProviders.filter(
      (p) => !getProviderRuntimeIssue(p),
    );
    const hasAnySessions =
      sessions.length > 0 ||
      healthyAdditionalProviders.some((p) => p.findAllSessions(workspacePath).length > 0);
    if (hasAnySessions) {
      try {
        const pickerProvider = providerIssue ? healthyAdditionalProviders[0] || provider : provider;
        const pickerAdditionalProviders = providerIssue
          ? healthyAdditionalProviders.slice(1)
          : healthyAdditionalProviders;
        altScreen = createAltScreen();
        altScreen.enter();
        for (const signal of DASHBOARD_EXIT_SIGNALS) process.once(signal, leaveOnEarlySignal);
        const result = await showSessionPicker(
          pickerProvider,
          workspacePath,
          pickerAdditionalProviders,
          { stdout: altScreen.stdout },
        );
        // Clear the picker's last frame while the dashboard loads.
        if (altScreen.active) altScreen.stdout.write('\x1b[2J\x1b[H');
        if (result.sessionPath) {
          replay = true;
          // Switch to the provider that owns the selected session
          if (result.providerId && result.providerId !== provider.id) {
            activeProvider = selectSessionProvider(
              provider,
              additionalProviders,
              result.providerId,
              createProviderById,
            );
          }
          // The owning provider's own id, which is what the watcher resolves:
          // a Codex rollout's file name is not its session id.
          sessionId = activeProvider.getSessionId(result.sessionPath);
        }
      } catch {
        // User quit the picker
        for (const p of additionalProviders) p.dispose();
        process.exit(0);
      }
    } else if (providerIssue) {
      for (const p of additionalProviders) p.dispose();
      console.error(providerIssue);
      process.exitCode = 1;
      return;
    }
  }

  // Dispose additional providers we won't use
  for (const p of additionalProviders) {
    if (p !== activeProvider) p.dispose();
  }

  const activeProviderIssue = getProviderRuntimeIssue(activeProvider);
  if (activeProviderIssue) {
    // Print on the main screen, not into the alternate one that is about to go.
    for (const signal of DASHBOARD_EXIT_SIGNALS) process.removeListener(signal, leaveOnEarlySignal);
    altScreen?.leave();
    console.error(activeProviderIssue);
    process.exitCode = 1;
    return;
  }

  // Set once the Ink instance exists; scheduleRender is a no-op before that,
  // since the initial load runs ahead of the first render.
  let renderReady = false;
  let stopped = false;

  // ── Persisted project data ──
  // Loaded once at startup used to be the whole story, so tasks, notes,
  // decisions, and plans written by the VS Code extension or another terminal
  // never appeared until the dashboard was restarted.
  let staticData: StaticData = emptyStaticData();
  let staticFingerprint = '';
  let refreshInFlight = false;
  const dataStatus: DataStatus = initialDataStatus();

  let noticeSeq = 0;
  let notice: DashboardNotice | null = null;
  function pushNotice(
    message: string,
    severity: 'error' | 'warning' | 'info',
    durationMs?: number,
  ): void {
    notice = { id: ++noticeSeq, message, severity, ...(durationMs ? { durationMs } : {}) };
    scheduleRender();
  }

  async function refreshStaticData(trigger: 'initial' | 'manual' | 'auto'): Promise<void> {
    if (refreshInFlight || stopped) return;
    refreshInFlight = true;
    dataStatus.refreshing = true;
    if (trigger !== 'auto') scheduleRender();
    try {
      const next = await loadStaticData(workspacePath);
      const nextFingerprint = staticDataFingerprint(next);
      dataStatus.error = null;
      dataStatus.loadedAt = Date.now();
      if (nextFingerprint !== staticFingerprint) {
        staticFingerprint = nextFingerprint;
        // New object identity only when the content actually moved, so a quiet
        // project costs a few JSON reads and no re-render at all.
        staticData = next;
        if (trigger === 'manual') pushNotice('Project data refreshed', 'info');
      } else if (trigger === 'manual') {
        pushNotice('Project data is up to date', 'info');
      }
    } catch (err) {
      dataStatus.error = err instanceof Error ? err.message : String(err);
      // Background polls stay silent; they would otherwise nag about a
      // condition the user has already been told about.
      if (trigger !== 'auto') {
        pushNotice(`Could not load project data: ${dataStatus.error}`, 'error');
      }
    } finally {
      refreshInFlight = false;
      dataStatus.refreshing = false;
      scheduleRender();
    }
  }

  // A malformed session file fires onError per line, so an unthrottled toast
  // would be a storm. The status badge still reflects the latest error.
  let lastWatcherErrorAt = 0;
  const WATCHER_ERROR_TOAST_MS = 60_000;
  function reportWatcherError(err: unknown, label = 'Session read error'): void {
    const message = err instanceof Error ? err.message : String(err);
    const now = Date.now();
    dataStatus.watcherError = `${label}: ${message}`;
    dataStatus.watcherErrorAt = now;
    if (now - lastWatcherErrorAt > WATCHER_ERROR_TOAST_MS) {
      lastWatcherErrorAt = now;
      pushNotice(`${label}: ${message}`, 'error');
    }
    scheduleRender();
  }

  // The activity map is an auxiliary reader of the same events: a failure in
  // it is reported, never allowed to cost the dashboard the line it came from.
  function observeActivity(event: SessionEvent): boolean {
    try {
      return state.observeSessionEvent(event);
    } catch (err) {
      reportWatcherError(err, 'Activity map error');
      return false;
    }
  }

  await refreshStaticData('initial');
  if (dataStatus.error) {
    // Non-fatal: open with the zeroed fallback, but say so rather than looking
    // like an empty project.
    pushNotice(`Project data unavailable: ${dataStatus.error}`, 'error');
  }

  // Create dashboard state and panels
  const state = new DashboardState();
  const activityConfig = readActivityMapConfig();
  // Local display: the agent's short descriptions make the best labels.
  state.configureActivity(activeProvider.id, {
    ...activityConfig.recorder,
    labels: activityConfig.recorder.labels ?? 'descriptive',
  });
  const sessionsPanel = new SessionsPanel(workspacePath, activeProvider.id);
  const panels: SidePanel[] = [
    sessionsPanel,
    new TasksPanel(),
    new KanbanPanel(),
    new NotesPanel(),
    new DecisionsPanel(),
    new PlansPanel(),
    new EventStreamPanel(),
    new ChartsPanel(),
    // scheduleRender is hoisted; it does nothing until the first render.
    new MapPanel(() => scheduleRender(), {
      ...(activityConfig.coreName ? { coreName: activityConfig.coreName } : {}),
    }),
  ];

  // Wire up narrative completion callback to trigger re-render
  sessionsPanel.onNarrativeComplete = () => scheduleRender();

  // Subscription quota polling
  const quotaService = new QuotaService();
  const geminiQuotaWatcher = new GeminiQuotaWatcher();

  // Provider status polling, scoped to the page that matters for this provider
  const providerStatusService = new ProviderStatusService(activeProvider.id as DashboardProviderId);

  // One-shot update check
  const updateCheckService = new UpdateCheckService();
  updateCheckService.onResult((info) => {
    if (info) {
      state.setUpdateInfo(info);
      scheduleRender();
    }
  });

  // ── New session detection + auto-switch ──
  // Only a session that did not exist yet counts as new. A session that was
  // already there and is merely written to again must not pull the dashboard
  // away from the one the user chose (or ping-pong between two live ones).
  const knownSessions = new Set<string>(activeProvider.findAllSessions(workspacePath));
  // `--session` names one session to follow, so it starts pinned, as
  // `sidekick map --follow --session` does. A picker choice still follows
  // sessions that start later, which is the documented default.
  let isPinned = Boolean(opts.session);
  let pendingSessionPath: string | null = null;

  function checkpointBatch(): void {
    if (stopped || !sessionPath || !watcher?.getPosition) return;
    const now = Date.now();
    // The batch that replayed a restarted file holds the whole session again:
    // checkpoint it at once, replacing the snapshot of the old content.
    const replayedAfterReset = state.completeResetReplay(activeProvider.id);
    if (!replayedAfterReset && now - lastSnapshotTime <= SNAPSHOT_INTERVAL_MS) return;
    state.persistSnapshot(watcher.getPosition(), sessionPath, watcher.getResumeState?.());
    lastSnapshotTime = now;
  }

  /** Follow another session; false when it could not be opened (already announced). */
  function switchToSession(newSessionPath: string): boolean {
    // Save snapshot for current session before switching
    if (watcher?.getPosition && sessionPath) {
      state.persistSnapshot(watcher.getPosition(), sessionPath, watcher.getResumeState?.());
    }

    // Stop current watcher
    try {
      watcher?.stop();
    } catch {
      /* ignore */
    }

    persistPlan(state, workspacePath).catch(() => {});

    // Reset state
    state.reset();
    pendingSessionPath = null;

    // Create new watcher for the new session
    const newSessionId = activeProvider.getSessionId(newSessionPath);
    state.setSessionId(newSessionId);
    let opened = true;
    try {
      const result = createWatcher({
        provider: activeProvider,
        workspacePath,
        sessionId: newSessionId,
        // Mid-turn task notifications finish background subagents.
        includeTaskNotifications: true,
        // Hooks and pushed memory reach the activity map.
        includeActivitySignals: true,
        callbacks: {
          onSessionEvent: (event: SessionEvent) => {
            if (stopped) return;
            if (observeActivity(event)) scheduleRender();
          },
          onEvent: (event: FollowEvent) => {
            if (stopped) return;
            state.processEvent(event);

            if (event.type === 'system' && event.summary === 'Session ended') {
              persistPlan(state, workspacePath).catch(() => {});
            }

            scheduleRender();
          },
          onError: (err: Error) => reportWatcherError(err),
          onBatchComplete: checkpointBatch,
          onReset: () => {
            if (stopped) return;
            // The file starts over: what follows replays the whole session.
            state.beginResetReplay();
            scheduleRender();
          },
        },
      });
      watcher = result.watcher;
      sessionPath = result.sessionPath;

      // Try snapshot restore
      let switchRestored = false;
      if (watcher.seekTo) {
        // Seeks the watcher and restores its reader state when the snapshot is usable.
        switchRestored =
          state.tryRestoreFromSnapshot(newSessionId, activeProvider.id, sessionPath, watcher) !==
          null;
      }

      watcher.start(true); // replay from current position (snapshot or start)
      state.markHistoryReplayed(activeProvider.id);

      // Save snapshot after catching up
      if (!switchRestored && watcher.getPosition) {
        state.persistSnapshot(watcher.getPosition(), sessionPath, watcher.getResumeState?.());
        lastSnapshotTime = Date.now();
      }
    } catch (err) {
      opened = false;
      pushNotice(
        `Could not open session ${newSessionId.slice(0, 8)}: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    }

    knownSessions.add(newSessionPath);
    refreshSubagentTokens();
    scheduleRender();
    return opened;
  }

  // Auto-refresh persisted project data. The fingerprint gate means an
  // unchanged project keeps the previous object identity and schedules no
  // render at all, so this costs a handful of JSON reads per tick.
  const STATIC_REFRESH_MS = 15_000;
  const SESSION_CHANGE_DEBOUNCE_MS = 2_000;
  const SESSION_CATCH_UP_POLL_MS = 30_000;
  const staticRefreshInterval = setInterval(() => {
    void refreshStaticData('auto');
    refreshSubagentTokens();
    refreshAntigravityQuota();
  }, STATIC_REFRESH_MS);

  // Subagents write their own transcripts, which the session watcher never
  // sees. Rescan them on the static cadence; unchanged files are a stat each.
  // Claude Code's meta flags settle background agents no notification
  // reports (a stop from the UI, a finish after an interim notice).
  function refreshSubagentTokens(): void {
    if (stopped || !sessionPath) return;
    const stats = scanSessionSubagents(activeProvider, sessionPath);
    state.setSubagentStats(stats);
    if (activeProvider.id === 'claude-code') applyClaudeSubagentMeta(state, sessionPath, stats);
    scheduleRender();
  }

  // New-session detection: subscribe to the provider's session root (fs.watch
  // with a 30 s catch-up poll) instead of walking the corpus every 10 s. The
  // followed session changes on every event, so only batches that touch some
  // other session trigger the (cheap, cached) newest-session lookup.
  function checkForNewerSession(): void {
    try {
      const decision = decideSessionFollow({
        sessions: activeProvider.findAllSessions(workspacePath),
        known: knownSessions,
        followed: sessionPath,
        pinned: isPinned,
      });
      if (decision.action === 'switch') {
        // Said out loud: a silent switch looked like the dashboard losing the
        // session the user was reading.
        if (switchToSession(decision.sessionPath)) {
          const shortId = activeProvider.getSessionId(decision.sessionPath).slice(0, 8);
          pushNotice(`Following new session ${shortId} \u2014 p pins`, 'info');
        }
      } else if (decision.action === 'pending') {
        // Store as pending and say so: the only other sign is the status
        // bar badge.
        pendingSessionPath = decision.sessionPath;
        pushNotice('New session detected \u2014 press s to switch to it', 'info');
        scheduleRender();
      }
    } catch {
      /* ignore */
    }
  }
  const sessionCollector = new ObservedSessionCollector({
    sources: [
      observedSessionSourceFromProvider(activeProvider, workspacePath, { observationOnly: true }),
    ],
  });
  const sessionSubscription = sessionCollector.subscribe(
    (batch) => {
      if (stopped) return;
      const touchesOtherSession = batch.changes.some(
        (change) => change.type !== 'removed' && change.reference.sourceKey !== sessionPath,
      );
      if (touchesOtherSession) checkForNewerSession();
    },
    { debounceMs: SESSION_CHANGE_DEBOUNCE_MS, pollIntervalMs: SESSION_CATCH_UP_POLL_MS },
  );

  // ── Render with Ink ──
  const { render } = await import('ink');

  // Mouse capture: --no-mouse flag > persisted preference > enabled.
  // The flag is per-run and never persisted; only the interactive 'M'
  // toggle writes the preference back.
  const mouseInitiallyEnabled =
    opts.mouse === false ? false : (readDashboardConfig().mouseEnabled ?? true);
  const persistMouseSetting = (enabled: boolean) => {
    try {
      updateDashboardConfig({ mouseEnabled: enabled });
    } catch {
      // Persistence is best-effort (read-only HOME, CI); the in-session
      // toggle must keep working regardless.
    }
  };

  // The report reads the whole session synchronously, so it says what it is
  // doing first, runs after that toast has painted, and reports where the
  // file went (over SSH no browser opens) or why it failed.
  let reportInFlight = false;
  const generateReport = () => {
    const target = sessionPath;
    if (!target) {
      pushNotice('No session to report on yet', 'info');
      scheduleRender();
      return;
    }
    if (reportInFlight) return;
    reportInFlight = true;
    pushNotice('Generating HTML report\u2026', 'info');
    scheduleRender();
    setTimeout(() => {
      try {
        // One read of the session feeds both the metrics and the transcript.
        const { metrics, transcript, subagents, activity } = readSessionReportInputs(
          activeProvider,
          target,
        );
        const html = generateHtmlReport(metrics, transcript, {
          subagents,
          ...(activity ? { activity } : {}),
          sessionFileName: path.basename(target),
          includeThinking: true,
          includeToolDetail: true,
          theme: 'dark',
        });
        const outFile = path.join(os.tmpdir(), `sidekick-report-${Date.now()}.html`);
        fs.writeFileSync(outFile, html, 'utf-8');
        openInBrowser(outFile);
        // Long enough to read (or copy) the whole path; over SSH no browser
        // opens and this is the only way to find the file.
        pushNotice(`Report: ${outFile}`, 'info', 8_000);
      } catch (err) {
        pushNotice(`Report failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
      } finally {
        reportInFlight = false;
        scheduleRender();
      }
    }, 150);
  };

  // The Dashboard memoises on the metrics identity, so the scoped copy is
  // rebuilt only when the state's own metrics object changes.
  let lastRawMetrics: DashboardMetrics | null = null;
  let lastScopedMetrics: DashboardMetrics | null = null;
  function scopedMetrics(): DashboardMetrics {
    const metrics = state.getMetrics();
    if (metrics !== lastRawMetrics || !lastScopedMetrics) {
      lastRawMetrics = metrics;
      lastScopedMetrics = {
        ...metrics,
        ...scopeDashboardProviderStatuses(
          activeProvider.id as DashboardProviderId,
          metrics.providerStatus,
          metrics.openaiStatus,
        ),
      };
    }
    return lastScopedMetrics;
  }

  // Saved accounts feed the A overlay and the status-bar badge; the shared
  // watcher keeps them current when another host or the CLI switches.
  let accountViews: AccountView[] = [];
  const refreshAccountViews = (): void => {
    try {
      accountViews = listAccountsWithHealth();
    } catch {
      accountViews = [];
    }
  };
  refreshAccountViews();
  const accountsSubscription = onAccountsChanged(() => {
    refreshAccountViews();
    scheduleRender();
  });
  const switchAccountFromDashboard = (account: AccountView): void => {
    void switchAccountAsync(account.providerId, account.id)
      .then((result) => {
        const summary = summarizeSwitch(result, accountDisplayName(account));
        pushNotice(summary.headline, summary.ok ? 'info' : 'error');
        for (const warning of summary.warnings.slice(0, 2)) pushNotice(warning, 'warning');
        refreshAccountViews();
        scheduleRender();
      })
      .catch((err: unknown) => pushNotice(`Account switch failed: ${errorText(err)}`, 'error'));
  };
  const undoAccountSwitch = (): void => {
    const withRecord = (['claude-code', 'codex', 'gemini'] as const).filter((p) =>
      getLastSwitch(p),
    );
    if (withRecord.length === 0) {
      pushNotice('There is no account switch to undo.', 'info');
      scheduleRender();
      return;
    }
    if (withRecord.length > 1) {
      pushNotice(
        'Multiple providers have a switch to undo; run `sidekick accounts undo --provider …`.',
        'info',
      );
      scheduleRender();
      return;
    }
    const provider = withRecord[0];
    void undoLastSwitch(provider)
      .then((result) => {
        const target = accountViews.find((view) => view.id === result.accountId);
        const summary = summarizeSwitch(
          result,
          target ? accountDisplayName(target) : result.accountId,
        );
        pushNotice(
          summary.ok ? `Undo: ${summary.headline}` : summary.headline,
          summary.ok ? 'info' : 'error',
        );
        refreshAccountViews();
        scheduleRender();
      })
      .catch((err: unknown) => pushNotice(`Undo failed: ${errorText(err)}`, 'error'));
  };
  // Opt-in keep-alive: refresh inactive accounts through the official CLIs
  // on start and hourly while the dashboard runs.
  let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  if (readCliConfig().accounts?.keepAlive) {
    const runKeepAlive = (): void => {
      void refreshInactiveAccounts()
        .then((result) => {
          if (result.refreshed.length) {
            pushNotice(
              `Keep-alive refreshed ${result.refreshed.length} inactive account${result.refreshed.length === 1 ? '' : 's'}.`,
              'info',
            );
          }
          for (const failed of result.failed) {
            pushNotice(
              `Keep-alive: ${PROVIDER_NAMES[failed.providerId]} ${failed.id} — ${failed.error}`,
              'warning',
            );
          }
          refreshAccountViews();
          scheduleRender();
        })
        .catch((err: unknown) => pushNotice(`Keep-alive failed: ${errorText(err)}`, 'warning'));
    };
    setTimeout(runKeepAlive, 5_000).unref?.();
    keepAliveTimer = setInterval(runKeepAlive, 60 * 60 * 1000);
    keepAliveTimer.unref?.();
  }

  const dashboardProps = () => ({
    panels,
    metrics: scopedMetrics(),
    staticData,
    isPinned,
    pendingSessionPath,
    onSessionSwitch: switchToSession,
    onTogglePin: () => {
      isPinned = !isPinned;
      pushNotice(
        isPinned
          ? 'Session pinned \u2014 newer sessions will not auto-switch'
          : 'Session unpinned \u2014 newer sessions auto-switch again',
        'info',
      );
      scheduleRender();
    },
    onGenerateReport: generateReport,
    onRefresh: () => {
      void refreshStaticData('manual');
    },
    // Snapshot: the mutable status object must not leak into React props.
    dataStatus: { ...dataStatus },
    notice,
    mouseInitiallyEnabled,
    onMouseSettingChange: persistMouseSetting,
    accountViews,
    onAccountSwitch: switchAccountFromDashboard,
    onAccountUndo: undoAccountSwitch,
  });

  // Full-screen in the alternate screen: the user's scrollback survives (Ink
  // would otherwise erase it on every frame) and is restored on exit.
  for (const signal of DASHBOARD_EXIT_SIGNALS) process.removeListener(signal, leaveOnEarlySignal);
  const screen = altScreen ?? createAltScreen();
  altScreen = screen;
  screen.enter();
  const instance = render(React.createElement(Dashboard, dashboardProps()), {
    stdout: screen.stdout,
  });
  renderReady = true;

  // Teardown in the order the signal path uses: stop the work, unmount Ink,
  // release the mouse, leave the alternate screen. Every step is idempotent.
  const teardownTui = (): void => {
    cleanup();
    try {
      instance.unmount();
    } catch {
      /* already unmounted */
    }
    disableMouse();
    screen.leave();
  };
  // An error nobody catches from here on tears the TUI down and exits 1,
  // instead of leaving raw mode and timers running with the message wiped
  // along with the alternate screen.
  const fatalGuard = createTuiFatalGuard({ teardown: teardownTui, write: writeToStderr });

  // Re-render bridge: throttled rerender with new props
  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleRender() {
    if (!renderReady || renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = null;
      instance.rerender(React.createElement(Dashboard, dashboardProps()));
    }, 100);
  }

  // Quota updates trigger rerender
  // Threshold crossings are announced once per reset window, through the same
  // shared evaluator the VS Code extension uses.
  let quotaAlertMemory: QuotaAlertMemory = {};
  function evaluateAndNotifyQuota(quota: Parameters<typeof evaluateQuotaThresholds>[0]): void {
    const evaluated = evaluateQuotaThresholds(quota, DEFAULT_QUOTA_THRESHOLDS, quotaAlertMemory);
    quotaAlertMemory = evaluated.memory;
    const providerLabel =
      quota.providerId === 'codex'
        ? 'Codex'
        : quota.providerId === 'zai'
          ? 'z.ai'
          : quota.providerId === 'gemini'
            ? 'Gemini CLI'
            : quota.providerId === 'antigravity'
              ? 'Antigravity'
              : 'Claude';
    for (const alert of evaluated.alerts) {
      const windowLabel = alert.window === 'fiveHour' ? quota.fiveHourLabel : quota.sevenDayLabel;
      pushNotice(
        describeQuotaThresholdAlert(alert, {
          providerLabel,
          ...(windowLabel ? { windowLabel } : {}),
        }),
        alert.severity === 'critical' ? 'error' : 'warning',
      );
    }
  }

  quotaService.onUpdate((quota) => {
    state.setQuota(quota);
    writeDashboardState();
    evaluateAndNotifyQuota(quota);
    scheduleRender();
  });

  geminiQuotaWatcher.onUpdate((quota) => {
    if (activeProvider.id === 'gemini') {
      state.setQuota(quota);
      evaluateAndNotifyQuota(quota);
    } else if (quota.available) {
      state.setSecondaryQuota('gemini', quota);
    }
    writeDashboardState();
    scheduleRender();
  });

  let antigravityRefreshInFlight = false;
  function refreshAntigravityQuota(): void {
    if (stopped || antigravityRefreshInFlight) return;
    const cliAvailable = isAntigravityCliAvailable();
    if (activeProvider.id !== 'antigravity' && !cliAvailable && !isAntigravityInstalled()) return;
    antigravityRefreshInFlight = true;
    void resolveQuota({
      providerId: 'antigravity',
      preferFresh: true,
      allowApi: cliAvailable,
    })
      .then((quota) => {
        if (stopped) return;
        if (activeProvider.id === 'antigravity') {
          state.setQuota(quota);
          if (quota.available) evaluateAndNotifyQuota(quota);
        } else if (quota.available) {
          state.setSecondaryQuota('antigravity', quota);
        }
        writeDashboardState();
        scheduleRender();
      })
      .catch(() => {
        // Best-effort quota refresh
      })
      .finally(() => {
        antigravityRefreshInFlight = false;
      });
  }

  // Public state.json for external tools (tmux, menu bars): written on the
  // billing-block tick and on quota updates, only when something changed.
  function writeDashboardState(): void {
    try {
      const metrics = state.getMetrics();
      const accounts = getActiveAccountStatus(undefined, { selfHeal: false });
      const providerId = activeProvider.id;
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
      const quota = quotaToStateFile(metrics.quota);
      const secondaryGemini = metrics.secondaryQuotas?.gemini
        ? quotaToStateFile(metrics.secondaryQuotas.gemini)
        : null;
      const secondaryAntigravity = metrics.secondaryQuotas?.antigravity
        ? quotaToStateFile(metrics.secondaryQuotas.antigravity)
        : null;
      const quotaProviderId = metrics.quota?.providerId ?? providerId;
      const startedMs = metrics.sessionStartTime ? Date.parse(metrics.sessionStartTime) : NaN;
      writeStateFile({
        writer: 'cli-dashboard',
        account,
        quota: {
          claude: quotaProviderId === 'claude-code' ? quota : null,
          codex: quotaProviderId === 'codex' ? quota : null,
          ...(quotaProviderId === 'gemini'
            ? { gemini: quota }
            : secondaryGemini
              ? { gemini: secondaryGemini }
              : {}),
          ...(quotaProviderId === 'antigravity'
            ? { antigravity: quota }
            : secondaryAntigravity
              ? { antigravity: secondaryAntigravity }
              : {}),
        },
        context: {
          usedPercentage: metrics.context.percent,
          contextWindowSize: metrics.context.limit || null,
          totalInputTokens:
            metrics.tokens.input + metrics.tokens.cacheRead + metrics.tokens.cacheWrite,
          totalOutputTokens: metrics.tokens.output,
          totalTokens: metrics.sessionTokens.combined.total,
        },
        session: {
          sessionId: metrics.sessionId ?? null,
          cwd: workspacePath,
          model: metrics.currentModel ?? null,
          // null, not 0, when nothing in the session could be priced.
          costUsd: metrics.tokens.costProvenance === 'unpriced' ? null : metrics.tokens.cost,
          durationMs: Number.isFinite(startedMs) ? Math.max(0, Date.now() - startedMs) : null,
          linesAdded: null,
          linesRemoved: null,
          promptCacheHitRatio: null,
        },
        billingBlock: billingBlockToStateFile(metrics.billingBlock),
      });
    } catch {
      // The state file is a convenience for other tools; never disturb the TUI.
    }
  }

  // Active billing block (local estimate from session logs), refreshed every
  // minute. The collector caches each session by fingerprint, so a tick that
  // finds nothing changed is a handful of small JSON reads.
  const BILLING_BLOCK_REFRESH_MS = 60_000;
  let billingBlockInFlight = false;
  async function refreshBillingBlock(): Promise<void> {
    if (billingBlockInFlight) return;
    billingBlockInFlight = true;
    try {
      const now = new Date();
      const collected = await collectUsageEvents({
        providers: [activeProvider],
        since: new Date(now.getTime() - 2 * BILLING_BLOCK_DURATION_MS),
        until: now,
      });
      state.setBillingBlock(
        findActiveBillingBlock(computeBillingBlocks(collected.events, { now })),
      );
      writeDashboardState();
      scheduleRender();
    } catch {
      // The block is an estimate; a failed refresh keeps the last one.
    } finally {
      billingBlockInFlight = false;
    }
  }
  void refreshBillingBlock();
  const billingBlockInterval = setInterval(
    () => void refreshBillingBlock(),
    BILLING_BLOCK_REFRESH_MS,
  );
  billingBlockInterval.unref?.();

  // Provider status updates trigger rerender
  providerStatusService.onUpdate((status) => {
    state.setProviderStatus(status);
    scheduleRender();
  });
  providerStatusService.onOpenAIUpdate((status) => {
    state.setOpenAIStatus(status);
    scheduleRender();
  });

  // Cleanup handler
  function cleanup() {
    if (stopped) return;
    stopped = true;
    persistPlan(state, workspacePath).catch(() => {});
    try {
      sessionSubscription.dispose();
      sessionCollector.dispose();
    } catch {
      /* ignore */
    }
    try {
      clearInterval(staticRefreshInterval);
    } catch {
      /* ignore */
    }
    try {
      clearInterval(billingBlockInterval);
    } catch {
      /* ignore */
    }
    try {
      quotaService.stop();
      geminiQuotaWatcher.dispose();
    } catch {
      /* ignore */
    }
    try {
      accountsSubscription.dispose();
      if (keepAliveTimer) clearInterval(keepAliveTimer);
    } catch {
      /* ignore */
    }
    try {
      providerStatusService.stop();
    } catch {
      /* ignore */
    }
    try {
      watcher?.stop();
    } catch {
      /* ignore */
    }
    try {
      activeProvider.dispose();
    } catch {
      /* ignore */
    }
    for (const panel of panels) {
      panel.dispose?.();
    }
  }

  // Safety net: ensure mouse tracking is disabled even on unclean exit.
  // Wrapped because 'exit' passes the exit code as the first argument, which
  // disableMouse would otherwise take as its stream.
  process.on('exit', () => disableMouse());
  const onSignal = createDashboardSignalHandler(cleanup, () => {
    instance.unmount();
    screen.leave();
  });
  // SIGHUP (terminal closed) and SIGQUIT must restore the main screen too.
  for (const signal of DASHBOARD_EXIT_SIGNALS) process.once(signal, onSignal);

  // Create watcher
  let watcher: ReturnType<typeof createWatcher>['watcher'] | null = null;
  let sessionPath: string | undefined;
  let restoredFromSnapshot = false;

  // Set session ID for plan persistence
  if (sessionId) {
    state.setSessionId(sessionId);
  }

  // Snapshot-based throttled save (every 30s during live events)
  let lastSnapshotTime = 0;
  const SNAPSHOT_INTERVAL_MS = 30_000;

  try {
    const result = createWatcher({
      provider: activeProvider,
      workspacePath,
      sessionId,
      // Mid-turn task notifications finish background subagents.
      includeTaskNotifications: true,
      // Hooks and pushed memory reach the activity map.
      includeActivitySignals: true,
      callbacks: {
        onSessionEvent: (event: SessionEvent) => {
          if (stopped) return;
          if (observeActivity(event)) scheduleRender();
        },
        onEvent: (event: FollowEvent) => {
          if (stopped) return;
          state.processEvent(event);

          if (event.type === 'system' && event.summary === 'Session ended') {
            persistPlan(state, workspacePath).catch(() => {});
          }

          scheduleRender();
        },
        onError: (err: Error) => reportWatcherError(err),
        onBatchComplete: checkpointBatch,
        onReset: () => {
          if (stopped) return;
          // The file starts over: what follows replays the whole session.
          state.beginResetReplay();
          scheduleRender();
        },
      },
    });
    watcher = result.watcher;
    sessionPath = result.sessionPath;
    knownSessions.add(sessionPath);
    if (!sessionId && sessionPath) {
      sessionId = activeProvider.getSessionId(sessionPath);
      state.setSessionId(sessionId);
    }

    // Try snapshot restore before starting the watcher
    if (sessionId && replay && watcher.seekTo) {
      // Seeks the watcher and restores its reader state when the snapshot is usable.
      restoredFromSnapshot =
        state.tryRestoreFromSnapshot(sessionId, activeProvider.id, sessionPath, watcher) !== null;
    }
  } catch (err) {
    // No session yet: the dashboard still opens on project data. A session
    // the user named (picker or --session) that cannot be opened is said out
    // loud instead of leaving the splash waiting for events that never come.
    if (sessionId) {
      pushNotice(
        `Could not open session ${sessionId.slice(0, 8)}: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    }
  }

  try {
    // Start quota polling + provider status polling + update check
    // Poll Claude OAuth quota for claude-code; Codex quota arrives via event stream;
    // Gemini CLI quota polls when active or when Gemini OAuth credentials exist;
    // Antigravity reads its local status-line snapshot with zero network calls.
    if (activeProvider.id === 'claude-code') {
      quotaService.start();
    }
    if (activeProvider.id === 'gemini' || hasGeminiOauthCredentials()) {
      geminiQuotaWatcher.start();
    }
    refreshAntigravityQuota();
    providerStatusService.start();
    updateCheckService.check();

    // Initial render
    scheduleRender();

    // Start the watcher
    if (watcher) {
      if (restoredFromSnapshot) {
        // Start with replay=true to pick up events after the snapshot position
        watcher.start(true);
        // Save updated snapshot after catching up
        if (watcher.getPosition && sessionPath) {
          state.persistSnapshot(watcher.getPosition(), sessionPath, watcher.getResumeState?.());
          lastSnapshotTime = Date.now();
        }
      } else {
        watcher.start(replay);
        if (replay) state.markHistoryReplayed(activeProvider.id);
        // Save initial snapshot after full replay
        if (replay && watcher.getPosition && sessionPath) {
          state.persistSnapshot(watcher.getPosition(), sessionPath, watcher.getResumeState?.());
          lastSnapshotTime = Date.now();
        }
      }
      refreshSubagentTokens();
    }

    // Wait for exit. A render error makes Ink unmount and this reject.
    await instance.waitUntilExit();
  } catch (err) {
    // Tear down first so the message lands on the main screen, then exit
    // nonzero once it is flushed; the open timers would otherwise keep the
    // process alive after the error.
    for (const signal of DASHBOARD_EXIT_SIGNALS) process.removeListener(signal, onSignal);
    fatalGuard.fail(err);
    return;
  }
  // A fatal error's teardown unmounts Ink, which resolves the wait above; that
  // run exits 1 from the fatal path, never 0 from here.
  fatalGuard.finish(() => {
    screen.leave();
    for (const signal of DASHBOARD_EXIT_SIGNALS) process.removeListener(signal, onSignal);
    cleanup();
    process.exit(0);
  });
}
