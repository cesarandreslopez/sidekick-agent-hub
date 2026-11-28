import { describeInferenceFailure } from '../../inference/providerFailure';
import { presentProviderStatus } from '../providerStatusPresentation';
/**
 * Sessions panel — consolidates MetricsPage + ProjectTimelinePage logic.
 * Shows active + historical sessions in the side list,
 * with detail tabs for Summary, Timeline, Tools, and Files.
 */

import type {
  SidePanel,
  PanelItem,
  PanelAction,
  DetailTab,
  DetailRenderContext,
  KeyBinding,
} from './types';
import type { DashboardMetrics, ContextAttribution, SubagentInfo } from '../DashboardState';
import {
  isSubagentRunning,
  subagentDisplayStateOf,
  subagentStateLabel,
  summarizeSubagentStates,
} from '../DashboardState';
import type { StaticData, SessionRecord } from '../StaticDataLoader';
import {
  fmtNum,
  formatDuration,
  formatElapsed,
  formatTime,
  makeColorBar,
  makeSparkline,
  sectionHeader,
  shortenPath,
  wordWrap,
  detailWidth,
  visibleLength,
  truncate,
  escapeBlessed,
} from '../formatters';
import {
  aggregateCostDisplay,
  blockCostCells,
  costSourceFromAggregate,
  formatCostDisplay,
} from '../../costDisplay';
import {
  calculateCompactionLedger,
  extraQuotaRows,
  formatCompactionLedger,
  formatCost,
  formatTokenCount,
  quotaWindowApplies,
  quotaWindowHasData,
  quotaWindowShortLabel,
} from 'sidekick-shared';

/** Green for a figure, yellow for "—" (nothing could be priced). */
function costMarkup(text: string): string {
  return text === '—' ? '{yellow-fg}—{/yellow-fg}' : `{green-fg}${text}{/green-fg}`;
}

function getUtilizationColor(percent: number): string {
  if (percent < 60) return 'green';
  if (percent < 80) return 'yellow';
  return 'red';
}
import { buildMindMapTree, renderMindMapBoxed, renderTreeToText } from '../MindMapBuilder';
import { GitDiffCache } from '../GitDiffCache';
import { CliInferenceClient } from '../../inference/CliInferenceClient';
import { buildNarrativePrompt } from '../../inference/narrativePrompt';
import type { ProviderId } from 'sidekick-shared';
import {
  describeQuotaFailure,
  highlightEvent,
  TOKEN_SESSION_TOTAL_LABEL,
  TOKEN_SUBAGENTS_LABEL,
  TOKEN_TOTAL_LABEL,
} from 'sidekick-shared';
import { localDateOnlyTimestamp } from '../dateFilterExpression';
import { truncateTagged, wrapTaggedLines } from '../blessedText';
import { isWithinLiveWindow } from '../sessionLiveness';
import { formatRelativeTime } from '../SessionPickerHelpers';

type MindMapView = 'tree' | 'boxed' | 'flow';
type MindMapFilter =
  | 'all'
  | 'file'
  | 'tool'
  | 'task'
  | 'subagent'
  | 'command'
  | 'plan'
  | 'knowledge-note';
const MINDMAP_FILTERS: MindMapFilter[] = [
  'all',
  'file',
  'tool',
  'task',
  'subagent',
  'command',
  'plan',
  'knowledge-note',
];

/** Which session a narrative belongs to: its id, or its start time before the id is known. */
function narrativeKeyFor(metrics: DashboardMetrics): string {
  return metrics.sessionId ?? metrics.sessionStartTime ?? '';
}

export class SessionsPanel implements SidePanel {
  readonly id = 'sessions';
  readonly title = 'Sessions';
  readonly shortTitle = 'Sess';
  readonly shortcutKey = 1;
  readonly emptyStateHint = 'Start an agent session in another terminal.';
  private mindMapView: MindMapView = 'tree';
  private mindMapFilter: MindMapFilter = 'all';
  private diffCache: GitDiffCache | null;
  private inferenceClient: CliInferenceClient | null = null;
  private narrativeText: string | null = null;
  private narrativeLoading = false;
  private narrativeError: string | null = null;
  /**
   * The failed request's `retryable` diagnosis; `false` hides the retry hint,
   * since sending the same request again cannot succeed until something changes.
   */
  private narrativeRetryable: boolean | undefined = undefined;
  /**
   * The session the narrative state belongs to. A narrative is about one
   * session, so it is shown only while that session is on screen; after a
   * switch the tab starts over instead of describing the previous session.
   */
  private narrativeSessionKey: string | null = null;
  /** Bumped per request; a reply for an older request is dropped. */
  private narrativeRequestSeq = 0;
  /** Set externally to trigger re-render after async narrative generation. */
  onNarrativeComplete?: () => void;

  constructor(workspacePath?: string, providerId?: ProviderId) {
    this.diffCache = workspacePath ? new GitDiffCache(workspacePath) : null;
    if (providerId) {
      this.inferenceClient = new CliInferenceClient(providerId);
      // Fire-and-forget availability check
      this.inferenceClient.checkAvailability().catch(() => {
        /* ignore */
      });
    }
  }
  /** Set by PanelLayout to track which detail tab is active. */
  activeDetailTabIndex = 0;

  /** Bumped whenever the mind-map view, its filter, or the narrative state changes. */
  viewVersion = 0;

  readonly detailTabs: DetailTab[] = [
    { label: 'Summary', render: (item, m, _sd, ctx) => this.renderSummary(item, m, ctx) },
    {
      label: 'Timeline',
      render: (item, m, _sd, ctx) => this.renderTimeline(item, m, ctx),
      autoScrollBottom: true,
    },
    { label: 'Mind Map', render: (item, m, sd, ctx) => this.renderMindMap(item, m, sd, ctx) },
    { label: 'Tools', render: (item, m) => this.renderTools(item, m) },
    { label: 'Files', render: (item, m, _sd, ctx) => this.renderFiles(item, m, ctx) },
    { label: 'Agents', render: (item, m, _sd, ctx) => this.renderAgents(item, m, ctx) },
    { label: 'AI Summary', render: (item, m, _sd, ctx) => this.renderAiSummary(item, m, ctx) },
  ];

  getItems(metrics: DashboardMetrics, staticData: StaticData): PanelItem[] {
    const items: PanelItem[] = [];

    // Active session (always first)
    if (metrics.eventCount > 0) {
      const sessionId = (metrics.sessionId || metrics.sessionStartTime || 'active').substring(0, 8);
      const providerSuffix = metrics.providerName ? ` (${metrics.providerName})` : '';
      const runningAgents = metrics.subagents.filter(isSubagentRunning).length;
      const agentBadge =
        runningAgents > 0 ? ` {magenta-fg}[${runningAgents}\u229B]{/magenta-fg}` : '';
      // Filled and green only while the session is live (the picker's
      // meaning); a past session being viewed gets the hollow dot.
      const lastEventMs = metrics.lastEventTime ? Date.parse(metrics.lastEventTime) : NaN;
      const live = !Number.isFinite(lastEventMs) || isWithinLiveWindow(lastEventMs, Date.now());
      const dot = live ? '{green-fg}\u25CF{/green-fg}' : '\u25CB';
      items.push({
        id: 'active',
        label: `${dot} session-${sessionId}${providerSuffix}${agentBadge}`,
        sortKey: 0,
        data: { type: 'active', metrics },
      });
    }

    // Historical sessions from static data
    for (let i = staticData.sessions.length - 1; i >= 0; i--) {
      const s = staticData.sessions[i];
      items.push({
        id: `hist-${i}`,
        label: `  ${s.date} (${s.sessionCount})`,
        sortKey: i + 1,
        data: { type: 'historical', session: s },
      });
    }

    return items;
  }

  getItemTimestamp(item: PanelItem): number | null {
    const data = item.data as
      | { type: 'active'; metrics?: { sessionStartTime?: string } }
      | { type: 'historical'; session?: { date?: string } };
    const raw = data.type === 'active' ? data.metrics?.sessionStartTime : data.session?.date;
    if (!raw) return null;
    const dateOnly = localDateOnlyTimestamp(raw);
    if (dateOnly !== null) return dateOnly;
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? null : ms;
  }

  getActions(): PanelAction[] {
    return [];
  }

  getSearchableText(item: PanelItem): string {
    const d = item.data as { type: string; metrics?: DashboardMetrics; session?: SessionRecord };
    if (d.type === 'active' && d.metrics) {
      const parts = [
        ...d.metrics.toolStats.map((t) => t.name),
        ...d.metrics.fileTouches.map((f) => f.path),
        ...d.metrics.timeline.slice(-30).map((e) => e.summary || ''),
        d.metrics.currentModel || '',
      ];
      return parts.join(' ');
    }
    if (d.type === 'historical' && d.session) {
      const s = d.session;
      return [s.date, ...s.modelUsage.map((m) => m.model), ...s.toolUsage.map((t) => t.tool)].join(
        ' ',
      );
    }
    return '';
  }

  getKeybindings(): KeyBinding[] {
    return [
      {
        keys: ['v'],
        label: 'cycle view',
        context: 'Mind Map tab',
        handler: () => {
          const modes: MindMapView[] = ['tree', 'boxed', 'flow'];
          const idx = modes.indexOf(this.mindMapView);
          this.mindMapView = modes[(idx + 1) % modes.length];
          this.viewVersion++;
        },
        // Only active when Mind Map tab is selected (tab index 2)
        condition: () => this.activeDetailTabIndex === 2,
      },
      {
        // 'F', not 'f': lowercase f opens the global session filter, which is
        // the primary way to filter from a historical session and has no
        // alternative on this panel.
        keys: ['F'],
        label: 'filter nodes',
        context: 'Mind Map tab',
        handler: () => {
          const idx = MINDMAP_FILTERS.indexOf(this.mindMapFilter);
          this.mindMapFilter = MINDMAP_FILTERS[(idx + 1) % MINDMAP_FILTERS.length];
          this.viewVersion++;
        },
        // Only active when Mind Map tab is selected (tab index 2)
        condition: () => this.activeDetailTabIndex === 2,
      },
      {
        keys: ['n'],
        label: 'AI narrative',
        context: 'AI Summary tab',
        handler: (_item?: PanelItem) => {
          this.generateNarrative();
        },
        // Only active when AI Summary tab is selected (tab index 6)
        condition: () => this.activeDetailTabIndex === 6,
      },
    ];
  }

  /** Trigger async AI narrative generation. */
  private generateNarrative(): void {
    if (!this._lastMetrics) return;
    const sessionKey = narrativeKeyFor(this._lastMetrics);
    if (!this.inferenceClient || !this.inferenceClient.isAvailable) {
      this.narrativeRequestSeq++;
      this.narrativeSessionKey = sessionKey;
      this.narrativeLoading = false;
      this.narrativeText = null;
      this.narrativeError = this.inferenceClient
        ? this.inferenceClient.getEnableHint()
        : 'No inference client configured';
      this.viewVersion++;
      this.onNarrativeComplete?.();
      return;
    }
    // One request per session at a time; a request for a session that is no
    // longer on screen does not block one for the session that is.
    if (this.narrativeLoading && this.narrativeSessionKey === sessionKey) return;

    const requestSeq = ++this.narrativeRequestSeq;
    this.narrativeSessionKey = sessionKey;
    this.narrativeText = null;
    this.narrativeLoading = true;
    this.narrativeError = null;
    this.narrativeRetryable = undefined;
    this.viewVersion++;
    this.onNarrativeComplete?.();

    // We need metrics at generation time — store a reference via the last render
    const prompt = buildNarrativePrompt(this._lastMetrics, this.diffCache?.getStats());

    this.inferenceClient
      .complete(prompt)
      .then((result) => {
        if (requestSeq !== this.narrativeRequestSeq) return;
        this.narrativeLoading = false;
        if (result.error) {
          this.narrativeError =
            result.diagnosis && result.diagnosis.diagnosis !== 'unknown'
              ? describeInferenceFailure(result.diagnosis)
              : result.error;
          this.narrativeRetryable = result.diagnosis?.retryable;
        } else if (!result.text?.trim()) {
          // Otherwise the tab silently fell back to "Press n to generate".
          this.narrativeError = 'The provider returned an empty narrative';
        } else {
          this.narrativeText = result.text;
        }
        this.viewVersion++;
        this.onNarrativeComplete?.();
      })
      .catch((err) => {
        if (requestSeq !== this.narrativeRequestSeq) return;
        this.narrativeLoading = false;
        this.narrativeError = (err as Error).message;
        this.viewVersion++;
        this.onNarrativeComplete?.();
      });
  }

  /** Stored reference to last metrics for async narrative generation. */
  private _lastMetrics: DashboardMetrics | null = null;

  // ── Detail tab renderers ──

  private renderAiSummary(
    item: PanelItem,
    metrics: DashboardMetrics,
    ctx?: DetailRenderContext,
  ): string {
    const d = item.data as { type: string };
    if (d.type !== 'active') {
      return '{grey-fg}(AI summary only available for active session){/grey-fg}';
    }

    this._lastMetrics = metrics;
    // State from another session's request is not this session's narrative.
    const ownState = this.narrativeSessionKey === narrativeKeyFor(metrics);

    if (ownState && this.narrativeLoading) {
      return '{yellow-fg}Generating AI narrative...{/yellow-fg}';
    }

    if (ownState && this.narrativeError) {
      const error = `{red-fg}Error: ${this.narrativeError}{/red-fg}`;
      return this.narrativeRetryable === false
        ? error
        : `${error}\n\n{grey-fg}Press 'n' to retry{/grey-fg}`;
    }

    const wrapWidth = ctx?.width ?? detailWidth();
    if (ownState && this.narrativeText) {
      // Wrap to detail pane width (terminal minus side panel and borders)
      return '{bold}AI Session Narrative{/bold}\n\n' + wordWrap(this.narrativeText, wrapWidth);
    }

    const available = this.inferenceClient?.isAvailable ?? false;
    if (!available) {
      const hint = this.inferenceClient?.getEnableHint() ?? 'Configure inference provider';
      return `{grey-fg}AI narrative not available.\n\n${hint}{/grey-fg}`;
    }

    // One paragraph wrapped to the pane: hard-coded line breaks left orphan
    // words on alternate rows wherever the pane was narrower than the text.
    const intro =
      'Uses your active inference provider to generate a plain-English summary of this ' +
      'session — what was accomplished, patterns in tool and token usage, and suggestions ' +
      'for future sessions.';
    return [
      '{bold}AI Session Narrative{/bold}',
      '',
      `{grey-fg}${wordWrap(intro, wrapWidth)}{/grey-fg}`,
      '',
      'Press {bold}n{/bold} to generate.',
    ].join('\n');
  }

  private renderSummary(
    item: PanelItem,
    metrics: DashboardMetrics,
    ctx?: DetailRenderContext,
  ): string {
    const d = item.data as { type: string; metrics?: DashboardMetrics; session?: SessionRecord };
    this._lastMetrics = metrics;

    if (d.type === 'active') {
      const m = metrics;
      const t = m.tokens;
      const c = m.context;
      const contextColor = getUtilizationColor(c.percent);
      const w = ctx?.width ?? detailWidth();

      // A past session's clock stops at its last event: counting to now made a
      // three-day-old session read "87:20:36 elapsed" and keep growing.
      const lastEventMs = m.lastEventTime ? Date.parse(m.lastEventTime) : NaN;
      const ended = Number.isFinite(lastEventMs) && !isWithinLiveWindow(lastEventMs, Date.now());
      const elapsed = m.sessionStartTime
        ? formatElapsed(m.sessionStartTime, ended ? lastEventMs : undefined)
        : '--:--:--';
      const elapsedLabel = ended
        ? ` ran{/grey-fg} {grey-fg}· ended ${formatRelativeTime(new Date(lastEventMs))}`
        : ' elapsed';

      // Most recent non-user, non-tool_result timeline event
      const recentEvent = [...m.timeline]
        .reverse()
        .find((e) => e.type !== 'user' && e.type !== 'tool_result');
      const recentLine = recentEvent
        ? (() => {
            const prefix = `[${formatTime(recentEvent.timestamp)}] ${recentEvent.type.padEnd(12)} `;
            const maxSummary = Math.max(20, w - prefix.length);
            return `{yellow-fg}${prefix}${escapeBlessed(truncate(recentEvent.summary || '', maxSummary))}{/yellow-fg}`;
          })()
        : '{grey-fg}(no events yet){/grey-fg}';

      // Compact top line: elapsed, events, compactions
      const compactionSuffix =
        m.compactionCount > 0
          ? `  {bold}${m.compactionCount}{/bold}{grey-fg} compaction${m.compactionCount !== 1 ? 's' : ''}{/grey-fg}`
          : '';
      const lines = [
        `{bold}${elapsed}{/bold}{grey-fg}${elapsedLabel}{/grey-fg}  {bold}${m.eventCount}{/bold}{grey-fg} events{/grey-fg}${compactionSuffix}`,
        `{grey-fg}Provider{/grey-fg} {bold}${m.providerName || 'unknown'}{/bold}  {grey-fg}Model{/grey-fg} {bold}${m.currentModel || 'unknown'}{/bold}`,
        recentLine,
      ];
      if (m.compactionEvents.length > 0) {
        const ledger = calculateCompactionLedger(
          m.compactionEvents.map((event) => ({ ...event, timestamp: new Date(event.timestamp) })),
          m.currentModel,
        );
        lines.push(`{grey-fg}${formatCompactionLedger(ledger)}{/grey-fg}`);
      }

      // Permission mode (inline)
      if (m.permissionMode && m.permissionMode !== 'default') {
        const modeColors: Record<string, string> = {
          bypassPermissions: 'red',
          acceptEdits: 'magenta',
          plan: 'green',
          auto: 'yellow',
          dontAsk: 'blue',
        };
        const modeLabels: Record<string, string> = {
          bypassPermissions: 'Bypass Permissions',
          acceptEdits: 'Accept Edits',
          plan: 'Plan Mode',
          auto: 'Auto (classifier)',
          dontAsk: "Don't Ask",
        };
        const modeColor = modeColors[m.permissionMode] || 'grey';
        const modeLabel = modeLabels[m.permissionMode] || m.permissionMode;
        lines.push(
          `{grey-fg}Permission{/grey-fg} {${modeColor}-fg}{bold}${modeLabel}{/bold}{/${modeColor}-fg}`,
        );
      }

      // Subagents (inline if present)
      if (m.subagents.length > 0) {
        const summary = summarizeSubagentStates(m.subagents);
        const other = summary.other.map(({ label, count }) => `, ${count} ${label}`).join('');
        lines.push(
          `{grey-fg}Subagents{/grey-fg} {bold}${m.subagents.length}{/bold} ({green-fg}${summary.running} running{/green-fg}, ${summary.done} done${other})`,
        );
      }

      // ── Tokens section (shared vocabulary: the total includes cache reads/writes)
      const main = m.sessionTokens.mainThread;
      const sessionCost = aggregateCostDisplay({
        costUsd: t.cost,
        costProvenance: t.costProvenance,
        unpricedCalls: t.unpricedCalls,
      });
      const cacheRate =
        main.cacheHitRatio !== null
          ? `{grey-fg}Cache hit{/grey-fg} {bold}${(main.cacheHitRatio * 100).toFixed(1)}%{/bold}`
          : '';
      lines.push(
        '',
        sectionHeader('Tokens', w),
        `{grey-fg}${TOKEN_TOTAL_LABEL}{/grey-fg} {bold}${fmtNum(main.total)}{/bold}  ${costMarkup(formatCostDisplay(sessionCost))}`,
        `{grey-fg}In{/grey-fg} {bold}${fmtNum(main.input)}{/bold}  {grey-fg}Cache read{/grey-fg} {bold}${fmtNum(main.cacheRead)}{/bold}  {grey-fg}Cache write{/grey-fg} {bold}${fmtNum(main.cacheWrite)}{/bold}  {grey-fg}Out{/grey-fg} {bold}${fmtNum(main.output)}{/bold}${
          main.billedOutsideBuckets > 0
            ? `  {grey-fg}Reasoning{/grey-fg} {bold}${fmtNum(main.billedOutsideBuckets)}{/bold}`
            : ''
        }  ${cacheRate}`,
      );
      if (m.sessionTokens.subagents.length > 0) {
        lines.push(
          `{grey-fg}${TOKEN_SUBAGENTS_LABEL} (${m.sessionTokens.subagents.length}){/grey-fg} {bold}${fmtNum(m.sessionTokens.subagentTotal.total)}{/bold}`,
          `{grey-fg}${TOKEN_SESSION_TOTAL_LABEL}{/grey-fg} {bold}${fmtNum(m.sessionTokens.combined.total)}{/bold}`,
        );
      }

      // ── Context section
      const contextBar = makeColorBar(c.percent, 30, contextColor);
      lines.push(
        '',
        sectionHeader('Context', w),
        `  ${contextBar} {bold}${c.percent}%{/bold}  ${fmtNum(c.used)} / ${fmtNum(c.limit)}`,
      );

      // Context history sparkline with metadata
      if (m.contextTimeline && m.contextTimeline.length > 1) {
        const ctxData = m.contextTimeline.slice(-25).map((p) => p.inputTokens);
        const ctxSpark = makeSparkline(ctxData);
        lines.push(
          `  {grey-fg}${ctxSpark.spark}{/grey-fg}  {grey-fg}peak ${fmtNum(ctxSpark.max)}{/grey-fg}`,
        );
      }

      // ── Burn Rate section
      const burnData = m.burnRate.length > 0 ? m.burnRate : [0];
      const burnSpark = makeSparkline(burnData);
      lines.push(
        '',
        sectionHeader('Burn Rate', w),
        `  {cyan-fg}${burnSpark.spark}{/cyan-fg}  {bold}${fmtNum(burnSpark.latest)}{/bold}{grey-fg} tok/min{/grey-fg}  {grey-fg}peak ${fmtNum(burnSpark.max)}{/grey-fg}`,
      );

      // ── Tasks section
      if (m.tasks.length > 0) {
        const completed = m.tasks.filter((t) => t.status === 'completed').length;
        const active = m.tasks.filter((t) => t.status === 'in_progress').length;
        const pending = m.tasks.filter((t) => t.status === 'pending').length;
        lines.push(
          '',
          sectionHeader('Tasks', w),
          `  {bold}${completed}{/bold}/${m.tasks.length}{grey-fg} completed{/grey-fg}  {bold}${active}{/bold}{grey-fg} active{/grey-fg}  {bold}${pending}{/bold}{grey-fg} pending{/grey-fg}`,
        );
      }

      // ── File Changes section
      const diffStats = this.diffCache?.getStats() ?? new Map();
      if (diffStats.size > 0) {
        let totalAdd = 0,
          totalDel = 0;
        for (const s of diffStats.values()) {
          totalAdd += s.additions;
          totalDel += s.deletions;
        }
        lines.push(
          '',
          sectionHeader('File Changes', w),
          `  {bold}${diffStats.size}{/bold}{grey-fg} files{/grey-fg}  {green-fg}+${totalAdd}{/green-fg} {red-fg}-${totalDel}{/red-fg}`,
        );
      }

      // ── Model Usage section
      if (m.modelStats.length > 0) {
        lines.push('', sectionHeader('Model Usage', w));
        // Per-model provenance is not tracked; the session's applies to every
        // priced row (mixed sessions read as estimated, least certain wins).
        const modelSource = costSourceFromAggregate(t.costProvenance);
        for (const ms of m.modelStats) {
          const modelName = ms.model.length > 20 ? ms.model.substring(0, 17) + '...' : ms.model;
          // priced === false means pricing is unknown — show "—" not "$0".
          const costDisplay = costMarkup(
            ms.priced === false
              ? '—'
              : formatCostDisplay({
                  cost: ms.cost,
                  source: modelSource === 'unpriced' ? undefined : modelSource,
                  partial: ms.partiallyPriced === true,
                }),
          );
          lines.push(
            `  ${modelName.padEnd(20)} {bold}${String(ms.calls).padStart(4)}{/bold}{grey-fg} ${ms.calls === 1 ? 'call ' : 'calls'}{/grey-fg}  ${costDisplay}`,
          );
        }
      }

      // ── Quota section
      const quotaLabel =
        m.providerId === 'codex'
          ? 'Rate Limits'
          : m.providerId === 'gemini'
            ? 'Gemini Quota'
            : m.providerId === 'antigravity'
              ? 'Antigravity Quota'
              : 'Quota';
      if (m.quota?.available) {
        const q = m.quota;
        lines.push('', sectionHeader(quotaLabel, w));
        // Only the windows the plan reports: Claude Ultra has no five-hour
        // window, and a weekly-only Codex plan has no second one. Labels follow
        // custom labels (e.g. Pro 24h / Flash 24h) or the reported window length.
        if (
          quotaWindowApplies(q.fiveHour) &&
          (m.providerId !== 'codex' || quotaWindowHasData(q.fiveHour))
        ) {
          const fiveLabel =
            q.fiveHourLabel && m.providerId !== 'claude-code'
              ? q.fiveHourLabel
              : quotaWindowShortLabel(q.fiveHour.windowMs, '5h');
          lines.push(quotaBarLine(fiveLabel, q.fiveHour.utilization, q.projectedFiveHour));
        }
        if (
          quotaWindowApplies(q.sevenDay) &&
          (m.providerId !== 'codex' || quotaWindowHasData(q.sevenDay))
        ) {
          const sevenLabel =
            q.sevenDayLabel && m.providerId !== 'claude-code'
              ? q.sevenDayLabel
              : quotaWindowShortLabel(q.sevenDay.windowMs, '7d');
          lines.push(quotaBarLine(sevenLabel, q.sevenDay.utilization, q.projectedSevenDay));
        }
        for (const row of extraQuotaRows(q)) {
          const label =
            row.kind === 'antigravity_bucket' || row.kind === 'daily_model'
              ? row.label
              : `${quotaWindowShortLabel(row.windowMs, row.group || row.kind)}${
                  (row.scopeModel ?? row.scopeSurface)
                    ? ` ${row.scopeModel ?? row.scopeSurface}`
                    : ''
                }`;
          lines.push(quotaBarLine(label, row.utilization, row.projected));
        }
        if (
          !quotaWindowApplies(q.fiveHour) &&
          m.providerId !== 'codex' &&
          m.providerId !== 'gemini' &&
          m.providerId !== 'antigravity'
        ) {
          lines.push(
            `  {grey-fg}no 5-hour limit${q.planLabel ? ` on ${q.planLabel}` : ''}{/grey-fg}`,
          );
        }
      } else if (
        (m.providerId === 'claude-code' ||
          m.providerId === 'codex' ||
          m.providerId === 'gemini' ||
          m.providerId === 'antigravity') &&
        m.quota
      ) {
        const descriptor = describeQuotaFailure(m.quota);
        if (descriptor) {
          const severityColor =
            descriptor.severity === 'warning'
              ? 'yellow'
              : descriptor.severity === 'info'
                ? 'cyan'
                : 'red';
          lines.push('', sectionHeader(quotaLabel, w));
          lines.push(`  {${severityColor}-fg}${descriptor.title}{/${severityColor}-fg}`);
          const failureText = [descriptor.message, descriptor.detail].filter(Boolean).join(' ');
          const quotaTextWidth = Math.max(20, w - 4);
          for (const line of wordWrap(failureText, quotaTextWidth).split('\n')) {
            lines.push(`  {grey-fg}${line}{/grey-fg}`);
          }
        }
      }

      // Secondary quotas (e.g. Gemini CLI / Antigravity alongside Claude/Codex)
      if (m.secondaryQuotas) {
        const secondaryEntries = Object.entries(m.secondaryQuotas).filter(
          ([pid, state]) => pid !== m.providerId && state?.available,
        );
        if (secondaryEntries.length > 0) {
          lines.push('', sectionHeader('Other Subscriptions', w));
          for (const [pid, sq] of secondaryEntries) {
            if (!sq) continue;
            const name =
              pid === 'gemini'
                ? 'Gemini'
                : pid === 'antigravity'
                  ? 'Antigravity'
                  : pid === 'codex'
                    ? 'Codex'
                    : 'Claude';
            const parts: string[] = [];
            if (quotaWindowApplies(sq.fiveHour)) {
              const l = sq.fiveHourLabel ?? quotaWindowShortLabel(sq.fiveHour.windowMs, '5h');
              parts.push(`${l} ${Math.round(sq.fiveHour.utilization)}%`);
            }
            if (quotaWindowApplies(sq.sevenDay)) {
              const l = sq.sevenDayLabel ?? quotaWindowShortLabel(sq.sevenDay.windowMs, '7d');
              parts.push(`${l} ${Math.round(sq.sevenDay.utilization)}%`);
            }
            for (const row of extraQuotaRows(sq)) {
              if (pid === 'antigravity' || row.utilization > 0) {
                parts.push(`${row.label} ${Math.round(row.utilization)}%`);
              }
            }
            if (parts.length > 0) {
              lines.push(`  {bold}${name}{/bold}  ${parts.join('  {grey-fg}·{/grey-fg}  ')}`);
            }
          }
        }
      }

      // ── Billing block (local estimate from session logs)
      if (m.billingBlock) {
        const block = m.billingBlock;
        const hhmm = (iso: string) =>
          new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const hm = (ms: number) => {
          const minutes = Math.max(0, Math.round(ms / 60_000));
          return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
        };
        lines.push('', sectionHeader('Billing Block (local estimate)', w));
        lines.push(
          `  {grey-fg}${hhmm(block.start)}–${hhmm(block.end)}{/grey-fg}  ${hm(block.elapsedMs)} elapsed  {grey-fg}${hm(block.remainingMs)} left{/grey-fg}`,
        );
        const cells = blockCostCells(block);
        lines.push(
          `  {bold}${formatTokenCount(block.tokens.total)}{/bold} tokens  ${costMarkup(cells.cost)}  {grey-fg}${formatTokenCount(Math.round(block.burnRatePerMinute))}/min{/grey-fg}`,
        );
        // An unpriced block has no cost to project; say so instead of "$0".
        lines.push(
          `  {grey-fg}→ by end:{/grey-fg} ${formatTokenCount(block.projectedTokens)} tokens  ${cells.projected === '—' ? '{yellow-fg}—{/yellow-fg}' : cells.projected}`,
        );
      }

      for (const status of [m.providerStatus, m.openaiStatus]) {
        if (!status) continue;
        const display = presentProviderStatus(status);
        if (!display.visible) continue;
        lines.push('', sectionHeader(display.label, w));
        for (const line of display.lines) lines.push(`  ${line}`);
      }

      // ── Context Attribution section
      const attrLines = renderContextAttribution(m.contextAttribution);
      if (attrLines.length > 0) {
        lines.push('', ...attrLines);
      }

      return lines.join('\n');
    }

    // Historical session
    const s = d.session!;
    const w = ctx?.width ?? detailWidth();
    const totalTokens = s.totalTokens;
    return [
      `{bold}${s.date}{/bold}  {bold}${s.sessionCount}{/bold}{grey-fg} ${s.sessionCount === 1 ? 'session' : 'sessions'}{/grey-fg}  {bold}${s.messageCount}{/bold}{grey-fg} ${s.messageCount === 1 ? 'message' : 'messages'}{/grey-fg}`,
      `{grey-fg}Tokens{/grey-fg} {bold}${fmtNum(totalTokens)}{/bold} ({grey-fg}In{/grey-fg} ${fmtNum(s.inputTokens)}  {grey-fg}Out{/grey-fg} ${fmtNum(s.outputTokens)}  {grey-fg}Cache{/grey-fg} ${fmtNum(s.cacheReadTokens + s.cacheWriteTokens)})  {green-fg}${formatCost(s.totalCost)}{/green-fg}`,
      '',
      sectionHeader('Models', w),
      ...s.modelUsage.map(
        (u) => `  ${u.model}: {bold}${u.calls}{/bold} ${u.calls === 1 ? 'call' : 'calls'}`,
      ),
      '',
      sectionHeader('Tools', w),
      ...s.toolUsage
        .sort((a, b) => b.calls - a.calls)
        .slice(0, 10)
        .map(
          (u) =>
            `  ${u.tool.padEnd(16)} {bold}${u.calls}{/bold} ${u.calls === 1 ? 'call' : 'calls'}`,
        ),
    ].join('\n');
  }

  private renderTimeline(
    item: PanelItem,
    metrics: DashboardMetrics,
    ctx?: DetailRenderContext,
  ): string {
    const d = item.data as { type: string };
    if (d.type !== 'active') {
      return '{grey-fg}(timeline only available for active session){/grey-fg}';
    }

    const events = metrics.timeline.slice(-50);
    if (events.length === 0) return '{grey-fg}(no events yet){/grey-fg}';

    const w = ctx?.width ?? detailWidth();
    return events
      .map((ev) => {
        const time = formatTime(ev.timestamp);
        // Unknown types use the terminal's default colour (white is invisible
        // on light backgrounds).
        const color = EVENT_COLORS[ev.type];
        const label = ev.type.padEnd(12);
        // Build suffix first so we know how much space is left for the summary
        let suffix = '';
        if (ev.tokens) {
          const total =
            ev.tokens.input +
            ev.tokens.output +
            (ev.cacheTokens?.read ?? 0) +
            (ev.cacheTokens?.write ?? 0);
          suffix = `  (${fmtNum(total)} tok · ${fmtNum(ev.tokens.output)} out)`;
          if (ev.cost) suffix += ` ${formatCost(ev.cost)}`;
        }
        // Prefix visible width: "[" + time + "] " + label(12) + " "
        const prefixLen = 1 + time.length + 2 + 12 + 1;
        const summaryMax = Math.max(10, w - prefixLen - suffix.length);
        const rawSummary = truncate(ev.summary || '', summaryMax);
        const summary = highlightEvent(escapeBlessed(rawSummary), 'blessed');
        const head = color ? `{${color}-fg}[${time}] ${label}{/${color}-fg}` : `[${time}] ${label}`;
        let line = `${head} ${summary}`;
        if (suffix) {
          line += `  {grey-fg}${suffix.trimStart()}{/grey-fg}`;
        }
        // Narrow panes: the summary floor can still overflow; cut at the edge.
        return truncateTagged(line, w);
      })
      .join('\n');
  }

  private renderMindMap(
    item: PanelItem,
    metrics: DashboardMetrics,
    staticData: StaticData,
    ctx?: DetailRenderContext,
  ): string {
    const d = item.data as { type: string };
    if (d.type !== 'active') {
      return '{grey-fg}(mind map only available for active session){/grey-fg}';
    }

    const diffStats = this.diffCache?.getStats() ?? new Map();
    const filterLabel =
      this.mindMapFilter !== 'all'
        ? ` {yellow-fg}[F: ${this.mindMapFilter}]{/yellow-fg}`
        : ' {grey-fg}[F: all]{/grey-fg}';
    const viewLabel = `{grey-fg}[v: ${this.mindMapView}]{/grey-fg}${filterLabel}`;

    if (this.mindMapView === 'boxed') {
      return (
        viewLabel +
        '\n' +
        renderMindMapBoxed(metrics, staticData, {
          blessedTags: true,
          center: false,
          filter: this.mindMapFilter !== 'all' ? this.mindMapFilter : undefined,
        }).join('\n')
      );
    }

    if (this.mindMapView === 'flow') {
      return viewLabel + '\n' + this.renderTimeFlow(metrics, ctx);
    }

    const tree = buildMindMapTree(
      metrics,
      staticData,
      diffStats,
      this.mindMapFilter !== 'all' ? this.mindMapFilter : undefined,
      (filePath) => this.diffCache?.toRelative(filePath) ?? filePath,
    );
    // The pane's width, not the terminal's: labels sized to the terminal
    // wrapped and lost their tree guides.
    return viewLabel + '\n' + renderTreeToText(tree, 0, ctx?.width ?? detailWidth()).join('\n');
  }

  /** Time-ordered flow view: recent events grouped by minute. */
  private renderTimeFlow(metrics: DashboardMetrics, ctx?: DetailRenderContext): string {
    const events = metrics.timeline.slice(-60);
    if (events.length === 0) return '{grey-fg}(no events yet){/grey-fg}';

    const lines: string[] = ['{bold}Time Flow{/bold}', ''];

    // Group events by minute
    const groups = new Map<string, typeof events>();
    for (const ev of events) {
      const time = formatTime(ev.timestamp);
      const minute = time.substring(0, 5); // HH:MM
      if (!groups.has(minute)) groups.set(minute, []);
      groups.get(minute)!.push(ev);
    }

    for (const [minute, evts] of groups) {
      lines.push(`{bold}{cyan-fg}── ${minute} ──{/cyan-fg}{/bold}`);
      for (const ev of evts) {
        const sec = formatTime(ev.timestamp).substring(6, 8);
        const color = EVENT_COLORS[ev.type];
        const toolAnnotation = ev.toolName ? ` [${ev.toolName}]` : '';
        // Prefix visible width: "  :SS type       [toolName] "
        const prefixLen = 2 + 1 + 2 + 1 + 10 + toolAnnotation.length + 1;
        const flowWidth = ctx?.width ?? detailWidth();
        const summaryMax = Math.max(10, flowWidth - prefixLen);
        const summary = escapeBlessed(truncate(ev.summary || '', summaryMax));
        const toolTag = ev.toolName ? ` {green-fg}[${ev.toolName}]{/green-fg}` : '';
        const typeLabel = color
          ? `{${color}-fg}${ev.type.padEnd(10)}{/${color}-fg}`
          : ev.type.padEnd(10);
        lines.push(
          truncateTagged(
            `  {grey-fg}:${sec}{/grey-fg} ${typeLabel}${toolTag} ${summary}`,
            flowWidth,
          ),
        );
      }
    }

    return lines.join('\n');
  }

  private renderTools(item: PanelItem, metrics: DashboardMetrics): string {
    const d = item.data as { type: string; session?: SessionRecord };
    if (d.type === 'active') {
      const tools = metrics.toolStats.slice().sort((a, b) => b.calls - a.calls);
      if (tools.length === 0) return '{grey-fg}(no tools used){/grey-fg}';
      return tools
        .map((t) => {
          const pending = t.pending > 0 ? `  {yellow-fg}(${t.pending} pending){/yellow-fg}` : '';
          return `{cyan-fg}${t.name.padEnd(18)}{/cyan-fg} ${String(t.calls).padStart(5)} ${t.calls === 1 ? 'call ' : 'calls'}${pending}`;
        })
        .join('\n');
    }

    // Historical
    const s = d.session!;
    if (s.toolUsage.length === 0) return '{grey-fg}(no tool data){/grey-fg}';
    return s.toolUsage
      .sort((a, b) => b.calls - a.calls)
      .map(
        (t) =>
          `{cyan-fg}${t.tool.padEnd(18)}{/cyan-fg} ${String(t.calls).padStart(5)} ${t.calls === 1 ? 'call' : 'calls'}`,
      )
      .join('\n');
  }

  private renderFiles(
    item: PanelItem,
    metrics: DashboardMetrics,
    ctx?: DetailRenderContext,
  ): string {
    const d = item.data as { type: string };
    if (d.type !== 'active') {
      return '{grey-fg}(file data only available for active session){/grey-fg}';
    }

    const files = metrics.fileTouches
      .slice()
      .sort((a, b) => b.reads + b.writes + b.edits - (a.reads + a.writes + a.edits));
    if (files.length === 0) return '{grey-fg}(no file touches){/grey-fg}';

    const diffStats = this.diffCache?.getStats() ?? new Map();

    // Build header summary if there are any diff stats
    const lines: string[] = [];
    if (diffStats.size > 0) {
      let totalAdd = 0,
        totalDel = 0;
      for (const s of diffStats.values()) {
        totalAdd += s.additions;
        totalDel += s.deletions;
      }
      lines.push(
        `{bold}${diffStats.size} files changed{/bold}, {green-fg}+${totalAdd}{/green-fg} {red-fg}-${totalDel}{/red-fg}`,
        '',
      );
    }

    const rows = files.slice(0, 40).map((f) => {
      const r = f.reads > 0 ? `{green-fg}R:${f.reads}{/green-fg}` : `{grey-fg}R:0{/grey-fg}`;
      const wr = f.writes > 0 ? `{yellow-fg}W:${f.writes}{/yellow-fg}` : `{grey-fg}W:0{/grey-fg}`;
      const e = f.edits > 0 ? `{red-fg}E:${f.edits}{/red-fg}` : `{grey-fg}E:0{/grey-fg}`;

      // Look up diff stats by repo-relative path
      const relPath = this.diffCache?.toRelative(f.path) ?? f.path;
      const ds = diffStats.get(relPath);
      const diffSuffix = ds
        ? `  {green-fg}+${ds.additions}{/green-fg} {red-fg}-${ds.deletions}{/red-fg}`
        : '';
      return { path: shortenPath(f.path), stats: `${r} ${wr} ${e}${diffSuffix}` };
    });

    // The path gives way, never the counts: a path that filled the row pushed
    // R/W/E onto a row of their own at column 0.
    const statsWidth = Math.max(...rows.map((row) => visibleLength(row.stats)));
    const pathColWidth = Math.max(8, (ctx?.width ?? detailWidth()) - statsWidth - 1);
    for (const row of rows) {
      const shown = fitPathToWidth(row.path, pathColWidth);
      const padding = ' '.repeat(Math.max(0, pathColWidth - visibleLength(shown)));
      lines.push(`{cyan-fg}${escapeBlessed(shown)}{/cyan-fg}${padding} ${row.stats}`);
    }

    return lines.join('\n');
  }
  private renderAgents(
    item: PanelItem,
    metrics: DashboardMetrics,
    ctx?: DetailRenderContext,
  ): string {
    const d = item.data as { type: string };
    if (d.type !== 'active') {
      return '{grey-fg}(agent data only available for active session){/grey-fg}';
    }

    const agents = metrics.subagents;
    if (agents.length === 0) return '{grey-fg}(no subagents spawned){/grey-fg}';

    const summary = summarizeSubagentStates(agents);
    const parallel = agents.filter((a) => a.isParallel).length;
    const w = ctx?.width ?? detailWidth();

    const lines: string[] = [
      sectionHeader('Subagents', w),
      `  {bold}${agents.length}{/bold}{grey-fg} total{/grey-fg}  {green-fg}{bold}${summary.running}{/bold} running{/green-fg}  {cyan-fg}{bold}${summary.done}{/bold} done{/cyan-fg}` +
        summary.other
          .map(({ label, count }) => `  {yellow-fg}{bold}${count}{/bold} ${label}{/yellow-fg}`)
          .join('') +
        (parallel > 0 ? `  {magenta-fg}{bold}${parallel}{/bold} parallel{/magenta-fg}` : ''),
      '',
    ];

    for (const a of agents) {
      const icon = agentStateIcon(a);

      const duration = a.durationMs !== undefined ? formatDuration(a.durationMs) : '';
      const durationSuffix = duration ? `  {grey-fg}${duration}{/grey-fg}` : '';
      const stateLabel = subagentStateLabel(a);
      const stateFlag = stateLabel ? ` {yellow-fg}[${stateLabel}]{/yellow-fg}` : '';
      const parallelFlag =
        (a.isParallel && a.status === 'completed' ? ' {magenta-fg}(parallel){/magenta-fg}' : '') +
        stateFlag;

      const prefix = `${icon} {magenta-fg}${a.subagentType}{/magenta-fg} `;
      const suffix = `${durationSuffix}${parallelFlag}`;
      const [first, ...rest] = hangingWrap(
        a.description,
        w,
        visibleLength(prefix),
        visibleLength(suffix),
      );
      lines.push(`${prefix}${first}${suffix}`, ...rest);
    }

    // Cross-reference: tasks created by subagents
    const subagentTasks = metrics.tasks.filter((t) => t.subagentType);
    if (subagentTasks.length > 0) {
      lines.push('', sectionHeader('Tasks from Subagents', w), '');
      for (const t of subagentTasks) {
        const statusIcon =
          t.status === 'completed' ? '\u2713' : t.status === 'in_progress' ? '\u2192' : '\u25CB';
        const prefix = `  ${statusIcon} {magenta-fg}${t.subagentType}{/magenta-fg} #${shortTaskId(t.taskId)}: `;
        const [first, ...rest] = hangingWrap(t.subject, w, visibleLength(prefix));
        lines.push(`${prefix}${first}`, ...rest);
      }
    }

    return lines.join('\n');
  }
}

/**
 * Fit a path into `width` columns by dropping its start: the file name at
 * the end is the part that identifies it.
 */
function fitPathToWidth(path: string, width: number): string {
  if (visibleLength(path) <= width) return path;
  const chars = Array.from(path);
  let tail = '';
  for (let i = chars.length - 1; i >= 0; i--) {
    if (visibleLength('\u2026' + chars[i] + tail) > width) break;
    tail = chars[i] + tail;
  }
  return '\u2026' + tail;
}

/** Below this many columns after a prefix, text moves to rows of its own. */
const MIN_HANGING_TEXT_WIDTH = 16;
const OWN_ROW_INDENT = '    ';

/**
 * Wrap `text` to follow a `prefixWidth`-column prefix: the first row also
 * leaves `firstRowReserve` columns for a suffix, and the rest hang under the
 * text at the full remaining width. When a long prefix (a subagent task id)
 * leaves too little room, the text starts on its own indented row instead;
 * wrapping it into the sliver left over produced one character per row.
 * The first entry is what follows the prefix ('' when the text moved down).
 */
export function hangingWrap(
  text: string,
  width: number,
  prefixWidth: number,
  firstRowReserve = 0,
): string[] {
  const textWidth = width - prefixWidth;
  if (textWidth - firstRowReserve < MIN_HANGING_TEXT_WIDTH) {
    const ownWidth = Math.max(1, width - OWN_ROW_INDENT.length);
    const rows = fillRows(text, ownWidth, ownWidth);
    return ['', ...rows.map((row) => OWN_ROW_INDENT + row)];
  }
  const [first = '', ...rest] = fillRows(
    text,
    Math.max(1, textWidth - firstRowReserve),
    Math.max(1, textWidth),
  );
  const indent = ' '.repeat(prefixWidth);
  return [first, ...rest.map((row) => indent + row)];
}

/**
 * Greedy word wrap with a first row of `firstWidth` columns and the rest of
 * `restWidth`. A word wider than its row is split across rows with nothing
 * inserted: re-joining wrapped rows with a space used to put one in the
 * middle of a hard-broken path.
 */
function fillRows(text: string, firstWidth: number, restWidth: number): string[] {
  const rows: string[] = [];
  let row = '';
  const capacity = () => (rows.length === 0 ? firstWidth : restWidth);
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const wordWidth = visibleLength(word);
    if (row && visibleLength(row) + 1 + wordWidth <= capacity()) {
      row += ` ${word}`;
      continue;
    }
    if (row) {
      rows.push(row);
      row = '';
    }
    if (wordWidth <= capacity()) {
      row = word;
      continue;
    }
    let pieces = wrapTaggedLines(word, capacity());
    if (rows.length === 0 && firstWidth !== restWidth && pieces.length > 1) {
      // The first piece fills the narrower first row; the rest of the word
      // (its pieces joined back with nothing between) wraps at the full width.
      rows.push(pieces[0]);
      pieces = wrapTaggedLines(pieces.slice(1).join(''), restWidth);
    }
    rows.push(...pieces.slice(0, -1));
    row = pieces[pieces.length - 1] ?? '';
  }
  if (row || rows.length === 0) rows.push(row);
  return rows;
}

/**
 * A task id short enough to read: Claude's subagent tasks carry the tool-use
 * id (`agent-toolu_01AaF9aPPWXcsumffvSpkwbo`), which alone filled the row.
 */
function shortTaskId(taskId: string): string {
  const bare = taskId.replace(/^agent-/, '').replace(/^toolu_/, '');
  return bare.length > 8 ? bare.slice(-6) : bare;
}

// ── Helpers ──

const EVENT_COLORS: Record<string, string> = {
  user: 'cyan',
  assistant: 'green',
  tool_use: 'yellow',
  tool_result: 'grey',
  summary: 'magenta',
  system: 'grey',
};

function renderContextAttribution(attr: ContextAttribution): string[] {
  const categories: Array<{ label: string; tokens: number; color: string; char: string }> = [
    { label: 'System Prompt', tokens: attr.systemPrompt, color: 'magenta', char: '\u2588' },
    { label: 'User Messages', tokens: attr.userMessages, color: 'cyan', char: '\u2588' },
    { label: 'Assistant', tokens: attr.assistantResponses, color: 'green', char: '\u2588' },
    { label: 'Tool Inputs', tokens: attr.toolInputs, color: 'yellow', char: '\u2588' },
    { label: 'Tool Outputs', tokens: attr.toolOutputs, color: 'grey', char: '\u2588' },
    { label: 'Thinking', tokens: attr.thinking, color: 'blue', char: '\u2588' },
    // '' = the terminal's default colour (white vanishes on light themes).
    { label: 'Other', tokens: attr.other, color: '', char: '\u2588' },
  ];

  const total = categories.reduce((sum, c) => sum + c.tokens, 0);
  if (total === 0) return [];

  const barWidth = 30;
  const lines: string[] = [sectionHeader('Context Attribution', 40), ''];

  // Stacked bar
  let bar = '  ';
  for (const cat of categories) {
    if (cat.tokens === 0) continue;
    const width = Math.max(1, Math.round((cat.tokens / total) * barWidth));
    bar += colorize(cat.color, cat.char.repeat(width));
  }
  lines.push(bar);
  lines.push('');

  // Legend with token counts and percentages
  for (const cat of categories) {
    if (cat.tokens === 0) continue;
    const pct = ((cat.tokens / total) * 100).toFixed(0);
    lines.push(
      `  ${colorize(cat.color, cat.char)} ${cat.label.padEnd(16)} ${fmtNum(cat.tokens).padStart(7)}  ${pct.padStart(3)}%`,
    );
  }

  return lines;
}

/** Wrap text in a colour tag; an empty colour leaves the default foreground. */
function colorize(color: string, text: string): string {
  return color ? `{${color}-fg}${text}{/${color}-fg}` : text;
}

/** One quota bar row: `  7d  ████░░░░ 17% → 136%`. */
function quotaBarLine(label: string, utilization: number, projected: number | undefined): string {
  const color = getUtilizationColor(utilization);
  const bar = makeColorBar(utilization, 18, color);
  const projection =
    projected != null
      ? (() => {
          const pc = getUtilizationColor(projected);
          return ` {grey-fg}\u2192{/grey-fg} {${pc}-fg}${projected.toFixed(0)}%{/${pc}-fg}`;
        })()
      : '';
  return `  {grey-fg}${label}{/grey-fg}  ${bar} {bold}${utilization.toFixed(0)}%{/bold}${projection}`;
}

/** Agents-tab icon for how an agent reads now. */
function agentStateIcon(agent: SubagentInfo): string {
  switch (subagentDisplayStateOf(agent)) {
    case 'running':
      return '{green-fg}\u21BB{/green-fg}'; // ↻
    case 'finished-unreported':
      return '{yellow-fg}\u2713{/yellow-fg}'; // ✓
    case 'ended':
      return '{grey-fg}\u25CC{/grey-fg}'; // ◌
    case 'stopped':
      return '{yellow-fg}\u25A0{/yellow-fg}'; // ■
    case 'killed':
    case 'failed':
      return '{red-fg}\u2717{/red-fg}'; // ✗
    default:
      return agent.isParallel
        ? '{magenta-fg}\u229A{/magenta-fg}' // ⊚
        : '{cyan-fg}\u2713{/cyan-fg}'; // ✓
  }
}
