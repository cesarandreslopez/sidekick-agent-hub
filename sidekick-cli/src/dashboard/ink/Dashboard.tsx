/**
 * Root Ink dashboard component — lazydocker-style two-pane layout.
 * Replaces PanelLayout.ts with React/Ink rendering.
 */

import React, { useReducer, useCallback, useEffect, useRef, useMemo } from 'react';
import { Box, useApp, useInput, useStdin } from 'ink';
import type { DashboardMetrics } from '../DashboardState';
import type { StaticData } from '../StaticDataLoader';
import type { SidePanel, PanelItem, PanelAction } from '../panels/types';
// FocusStack logic is now handled by the useReducer state
import { getRandomPhraseBlessedTag } from '../../phraseFormatters';
import { useTerminalSize } from './useTerminalSize';
import { useWindowedScroll } from './useWindowedScroll';
import { maxDetailScroll, shouldAutoScrollDetail } from './detailScroll';
import {
  detailTabIndexAt,
  sideListItemIndexAt,
  sideListItemViewportHeight,
  topTabIndexAt,
} from './mouseHitTesting';
import { TabBar } from './TabBar';
import { SideList } from './SideList';
import { DetailTabBar } from './DetailTabBar';
import { DetailPane } from './DetailPane';
import { StatusBar, type StatusHint } from './StatusBar';
import { SplashOverlay } from './SplashOverlay';
import { HelpOverlay } from './HelpOverlay';
import { ContextMenuOverlay } from './ContextMenuOverlay';
import { AccountsOverlay } from './AccountsOverlay';
import { FilterOverlay } from './FilterOverlay';
import { ChangelogOverlay } from './ChangelogOverlay';
import { TooSmallOverlay } from './TooSmallOverlay';
import { ToastNotification } from './ToastNotification';
import { MouseProvider } from './mouse';
import type { TerminalMouseEvent } from './mouse';
import changelogMd from '../../../CHANGELOG.md';
import { describeQuotaFailure, parseChangelog } from 'sidekick-shared';
import type { AccountView } from 'sidekick-shared';
import { ACTIVE_SESSION_FILTER, initialState, reducer } from './dashboardReducer';
import { matchesSessionFilter, type SessionFilter } from '../sessionScope';
import { handleDashboardInput } from './inputDispatch';
import { itemTimestampMs, parseDateExpression } from '../dateFilterExpression';
import { newTimelineEntries } from './timelineAlerts';
import { getPanelItemsOnce } from './panelItems';
import { TOAST_DURATIONS_MS, toastOffsets, visibleToasts } from './toastStack';
import { describeDataStatus, lastDataError, type DataStatus } from './dataStatus';
import type { DashboardNotice } from './notice';
import { stripTagged, truncateTagged, wrapTaggedLines } from '../blessedText';
import { layoutDetailTabs, layoutTopTabs } from './tabLayout';

const changelogEntries = parseChangelog(changelogMd, 5);

// ── Constants ──

const SIDE_PANEL_WIDTH = 26;
const NARROW_SIDE_WIDTH = 22;
const MIN_SCREEN_WIDTH = 60;
const MIN_SCREEN_HEIGHT = 15;
const WIDE_SIDE_WIDTH = 40;

const LAYOUT_MODE_LABELS: Record<string, string> = {
  normal: 'Normal',
  expanded: 'Expanded',
  'wide-side': 'Wide Side',
};

// ── Props ──

interface DashboardProps {
  panels: SidePanel[];
  metrics: DashboardMetrics;
  staticData: StaticData;
  isPinned?: boolean;
  pendingSessionPath?: string | null;
  onSessionSwitch?: (sessionPath: string) => void;
  onTogglePin?: () => void;
  onGenerateReport?: () => void;
  /** Initial mouse-capture state (resolved from --no-mouse flag and cli-config). */
  mouseInitiallyEnabled?: boolean;
  /** Called when the user toggles mouse capture with 'M' (for persistence). */
  onMouseSettingChange?: (enabled: boolean) => void;
  /** Reload persisted project data from disk. Bound to 'R'. */
  onRefresh?: () => void;
  /** Health of the data sources, surfaced as a status-bar badge. */
  dataStatus?: DataStatus;
  /** One-shot host message to raise as a toast. */
  notice?: DashboardNotice | null;
  /** Saved accounts for the accounts overlay (A) and the status-bar badge. */
  accountViews?: AccountView[];
  onAccountSwitch?: (account: AccountView) => void;
  onAccountUndo?: () => void;
}

// ── Component ──

export function Dashboard({
  panels,
  metrics,
  staticData,
  isPinned,
  pendingSessionPath,
  onSessionSwitch,
  onTogglePin,
  onGenerateReport,
  mouseInitiallyEnabled,
  onMouseSettingChange,
  onRefresh,
  dataStatus,
  notice,
  accountViews,
  onAccountSwitch,
  onAccountUndo,
}: DashboardProps): React.ReactElement {
  const [state, dispatch] = useReducer(reducer, initialState, (base) => ({
    ...base,
    mouseEnabled: mouseInitiallyEnabled !== false,
  }));
  const { exit } = useApp();
  const { isRawModeSupported } = useStdin();
  const { columns, rows } = useTerminalSize();
  const toastIdRef = useRef(0);
  const lastTimelineAppendCountRef = useRef(0);
  const lastQuotaAlertKeyRef = useRef<string | null>(null);
  const alertsInitRef = useRef(false);
  const prevDetailLineCountRef = useRef(0);
  const prevDetailContentKeyRef = useRef<string | null>(null);
  const selectionRef = useRef<{ panelId: string; index: number; itemId: string | undefined }>({
    panelId: '',
    index: 0,
    itemId: undefined,
  });

  // ── First event detection ──
  useEffect(() => {
    if (!state.hasReceivedEvents && metrics.eventCount > 0) {
      dispatch({ type: 'FIRST_EVENT', activeFilter: true });
    }
  }, [metrics.eventCount, state.hasReceivedEvents]);

  // ── Alert detection ──
  useEffect(() => {
    if (!alertsInitRef.current) {
      lastTimelineAppendCountRef.current = metrics.timelineAppendCount;
      alertsInitRef.current = true;
      return;
    }
    if (metrics.timelineAppendCount === lastTimelineAppendCountRef.current) return;
    for (const e of newTimelineEntries(
      metrics.timeline,
      metrics.timelineAppendCount,
      lastTimelineAppendCountRef.current,
    )) {
      if (e.type === 'summary') {
        addToast(e.summary || 'Context compacted', 'warning');
      } else if (e.type === 'system' && e.summary === 'Session ended') {
        // Only the session's own end: other system summaries (subagent
        // activity, task notifications) carry names that may contain "ended".
        addToast(e.summary, 'info');
      }
    }
    lastTimelineAppendCountRef.current = metrics.timelineAppendCount;
  }, [metrics.timelineAppendCount, metrics.timeline]);

  // ── Toast management ──
  const addToast = useCallback(
    (message: string, severity: 'error' | 'warning' | 'info', durationMs?: number) => {
      const duration = durationMs ?? TOAST_DURATIONS_MS[severity];
      const id = ++toastIdRef.current;
      dispatch({
        type: 'ADD_TOAST',
        toast: { id, message, severity, expiresAt: Date.now() + duration },
      });
      setTimeout(() => {
        dispatch({ type: 'REMOVE_TOAST', id });
      }, duration);
    },
    [],
  );

  // ── Host notices ──
  // Keyed on the monotonic id, not the message: the host rebuilds props on
  // every render tick, so a message-keyed effect would re-toast continuously.
  const lastNoticeIdRef = useRef(0);
  useEffect(() => {
    if (notice && notice.id !== lastNoticeIdRef.current) {
      lastNoticeIdRef.current = notice.id;
      addToast(notice.message, notice.severity, notice.durationMs);
    }
  }, [notice, addToast]);

  // ── Quota alert detection ──
  useEffect(() => {
    if (
      metrics.providerId !== 'claude-code' &&
      metrics.providerId !== 'gemini' &&
      metrics.providerId !== 'antigravity'
    ) {
      lastQuotaAlertKeyRef.current = null;
      return;
    }

    const descriptor = describeQuotaFailure(metrics.quota);
    if (!descriptor) {
      lastQuotaAlertKeyRef.current = null;
      return;
    }

    if (lastQuotaAlertKeyRef.current === descriptor.alertKey) return;

    lastQuotaAlertKeyRef.current = descriptor.alertKey;
    addToast(`${descriptor.title}: ${descriptor.message}`, descriptor.severity);
  }, [addToast, metrics.providerId, metrics.quota]);

  // ── Derived values ──
  const panel = panels[state.activePanelIndex];
  const tooSmall = columns < MIN_SCREEN_WIDTH || rows < MIN_SCREEN_HEIGHT;

  // Side width based on layout mode
  const getSideWidth = () => {
    switch (state.layoutMode) {
      case 'expanded':
        return 0;
      case 'wide-side':
        return Math.min(WIDE_SIDE_WIDTH, columns - 30);
      default:
        return columns < 80 ? NARROW_SIDE_WIDTH : SIDE_PANEL_WIDTH;
    }
  };
  const sideWidth = getSideWidth();

  // Get items with filters applied
  const filterItems = useCallback(
    (sourceItems: PanelItem[]): PanelItem[] => {
      let items = sourceItems;

      // Session filter
      if (
        state.sessionFilter &&
        ['tasks', 'kanban', 'notes', 'decisions', 'plans'].includes(panel.id)
      ) {
        if (panel.id === 'kanban') {
          items = items.map((it) =>
            filterKanbanColumn(it, state.sessionFilter!, metrics.sessionId),
          );
        } else {
          items = items.filter((it) =>
            matchesSessionFilter(it, state.sessionFilter!, metrics.sessionId),
          );
        }
      }

      // Text filter (supports substring, fuzzy, regex, and date modes)
      if (state.filterString) {
        const f = state.filterString;
        const mode = state.filterMode;
        if (mode === 'date') {
          const parsed = parseDateExpression(f);
          // An invalid expression leaves the list unfiltered — the overlay
          // shows the parse error; transiently-invalid typing ("2026-")
          // must not blank the list.
          if (!('error' in parsed)) {
            const since = parsed.since ? Date.parse(parsed.since) : -Infinity;
            const until = parsed.until ? Date.parse(parsed.until) : Infinity;
            items = items.filter((it) => {
              const ts = panel.getItemTimestamp
                ? panel.getItemTimestamp(it)
                : itemTimestampMs(it.data);
              return ts !== null && ts >= since && ts < until;
            });
          }
        } else {
          items = items.filter((it) => {
            const searchText = panel.getSearchableText?.(it) ?? stripTagged(it.label);
            switch (mode) {
              case 'fuzzy': {
                const lower = searchText.toLowerCase();
                return f
                  .toLowerCase()
                  .split(/\s+/)
                  .filter((w) => w)
                  .every((w) => lower.includes(w));
              }
              case 'regex': {
                try {
                  return new RegExp(f).test(searchText);
                } catch {
                  return false;
                }
              }
              case 'substring':
              default:
                return searchText.toLowerCase().includes(f.toLowerCase());
            }
          });
        }
      }

      // Sort
      items.sort((a, b) => a.sortKey - b.sortKey);
      return items;
    },
    [panel, state.sessionFilter, state.filterString, state.filterMode, metrics.sessionId],
  );

  // Items are rebuilt only when the metrics identity, the static data, the
  // filters, or the panel's own view state change; key presses and scrolling
  // re-render without touching the panels.
  const panelViewVersion = panel.viewVersion ?? 0;
  const { allItems, currentItems } = useMemo(
    () => getPanelItemsOnce(() => panel.getItems(metrics, staticData), filterItems),
    [panel, panelViewVersion, metrics, staticData, filterItems],
  );

  // Keep the selection on the same item when the list changes under it (new
  // events shift the Events ring, a status change re-sorts Tasks, typing
  // narrows the filter): if the index did not move but the item at it did,
  // follow the item. A moved index means the user moved it.
  // Not before the first event: while the splash shows, the list holds only
  // history, and following a history row moved the selection off the session
  // row that the first event inserts at the top.
  let followedIndex = state.selectedItemIndex;
  const previousSelection = selectionRef.current;
  if (
    state.hasReceivedEvents &&
    previousSelection.panelId === panel.id &&
    previousSelection.itemId !== undefined &&
    previousSelection.index === state.selectedItemIndex &&
    currentItems[state.selectedItemIndex]?.id !== previousSelection.itemId
  ) {
    const found = currentItems.findIndex((it) => it.id === previousSelection.itemId);
    if (found >= 0) followedIndex = found;
  }

  // Clamp selection
  const clampedSelection = Math.min(followedIndex, Math.max(0, currentItems.length - 1));
  if (clampedSelection !== state.selectedItemIndex && currentItems.length > 0) {
    dispatch({ type: 'CLAMP_SELECTION', index: clampedSelection });
  }
  selectionRef.current = {
    panelId: panel.id,
    index: clampedSelection,
    itemId: currentItems[clampedSelection]?.id,
  };

  // Side list scrolling
  const sideContentHeight = Math.max(1, rows - 5); // tab bar + borders + title + status bar
  const sideViewportHeight = sideListItemViewportHeight(sideContentHeight, currentItems.length);
  const sideScroll = useWindowedScroll({
    totalItems: currentItems.length,
    viewportHeight: sideViewportHeight,
  });

  // Sync sideScroll selection with state
  useEffect(() => {
    if (sideScroll.selectedIndex !== state.selectedItemIndex) {
      sideScroll.setSelected(state.selectedItemIndex);
    }
  }, [state.selectedItemIndex]);

  // Detail content
  const selectedItem = currentItems[clampedSelection];
  const detailTabs = panel.detailTabs;
  const tabIdx = Math.min(state.detailTabIndex, detailTabs.length - 1);

  const detailPhrase = useMemo(() => getRandomPhraseBlessedTag(), [selectedItem?.id, tabIdx]);

  // Tab-bar layouts, shared by the renderers and the mouse hit-testing so a
  // click lands on the tab drawn under it at every width.
  const topTabLayout = useMemo(
    () =>
      layoutTopTabs(
        panels,
        state.activePanelIndex,
        columns,
        LAYOUT_MODE_LABELS[state.layoutMode] ?? state.layoutMode,
      ),
    [panels, state.activePanelIndex, columns, state.layoutMode],
  );
  const detailTabLayout = useMemo(
    () =>
      layoutDetailTabs(
        detailTabs.map((tab) => tab.label),
        tabIdx,
        Math.max(1, columns - sideWidth),
      ),
    [detailTabs, tabIdx, columns, sideWidth],
  );

  // Usable detail-pane columns for the current layout: total minus the side
  // panel minus the pane's border (2) and left padding (1). This is the real
  // width — renderers told a larger one wrap every line they size to it.
  const detailContentWidth = Math.max(10, columns - sideWidth - 3);
  // Visible detail rows; computed before the render so tabs that fill the
  // pane (the activity map) can size themselves to it.
  const detailViewportHeight = Math.max(1, rows - 5);

  const sessionFilterActive = Boolean(state.sessionFilter);
  const detailContent = useMemo(() => {
    if (selectedItem && detailTabs.length > 0 && tabIdx >= 0) {
      const tab = detailTabs[tabIdx];
      const tabLabel = tab.label;
      const skipPhrase = tabLabel === 'Timeline' || tabLabel === 'Mind Map' || tabLabel === 'Map';
      const prefix = skipPhrase ? '' : truncateTagged(detailPhrase, detailContentWidth) + '\n';
      return (
        prefix +
        tab.render(selectedItem, metrics, staticData, {
          width: detailContentWidth,
          height: detailViewportHeight,
        })
      );
    }
    if (!selectedItem) {
      const filterablePanel = ['tasks', 'kanban', 'notes', 'decisions', 'plans'].includes(panel.id);
      return sessionFilterActive && filterablePanel
        ? '{grey-fg}No items in this session — press {/grey-fg}{magenta-fg}f{/magenta-fg}{grey-fg} to see all{/grey-fg}'
        : '{grey-fg}(no item selected){/grey-fg}';
    }
    return '';
  }, [
    selectedItem,
    detailTabs,
    tabIdx,
    detailPhrase,
    metrics,
    staticData,
    detailContentWidth,
    detailViewportHeight,
    panel,
    panelViewVersion,
    sessionFilterActive,
  ]);

  // One entry per physical row: wrapping here keeps scrolling, indicators and
  // the pane height counting the same rows, whatever a renderer emitted.
  const detailLines = useMemo(
    () => wrapTaggedLines(detailContent, detailContentWidth),
    [detailContent, detailContentWidth],
  );

  // Auto-scroll for tabs that request it (e.g., Timeline)
  const activeTab = detailTabs[tabIdx];
  useEffect(() => {
    // Leaving the tab (or showing content that fits) forgets the previous key,
    // so coming back counts as new content and jumps to the bottom again.
    // Otherwise the stale key matched on return and the Timeline stopped
    // following new events.
    if (!activeTab?.autoScrollBottom) {
      prevDetailContentKeyRef.current = null;
      return;
    }
    const contentKey = `${panel.id}:${selectedItem?.id ?? 'none'}:${tabIdx}`;
    if (detailLines.length <= detailViewportHeight) {
      prevDetailContentKeyRef.current = null;
      prevDetailLineCountRef.current = detailLines.length;
      return;
    }
    const wasAtBottom =
      state.detailScrollOffset >=
      maxDetailScroll(prevDetailLineCountRef.current, detailViewportHeight);
    if (
      shouldAutoScrollDetail(
        contentKey,
        prevDetailContentKeyRef.current,
        detailLines.length,
        prevDetailLineCountRef.current,
        wasAtBottom,
      )
    ) {
      const bottomOffset = maxDetailScroll(detailLines.length, detailViewportHeight);
      dispatch({ type: 'SCROLL_DETAIL', offset: bottomOffset });
    }
    prevDetailContentKeyRef.current = contentKey;
    prevDetailLineCountRef.current = detailLines.length;
  }, [
    detailLines.length,
    activeTab?.autoScrollBottom,
    detailViewportHeight,
    panel.id,
    selectedItem?.id,
    tabIdx,
  ]);

  // Sync activeDetailTabIndex for panels that read it
  if ('activeDetailTabIndex' in panel) {
    (panel as Record<string, unknown>).activeDetailTabIndex = state.detailTabIndex;
  }

  // ── Context menu actions ──
  const getContextActions = useCallback((): PanelAction[] => {
    if (!selectedItem) return [];
    return panel.getActions().filter((a) => !a.condition || a.condition(selectedItem));
  }, [panel, selectedItem]);

  const contextActions = state.overlay === 'context-menu' ? getContextActions() : [];

  // ── Build panel hints ──
  const buildPanelHints = useCallback((): StatusHint[] => {
    const hints: StatusHint[] = [];
    const bindings = panel.getKeybindings?.() || [];
    for (const b of bindings) {
      if (!b.condition || b.condition(selectedItem)) {
        hints.push({ key: b.keys[0], label: b.label.toLowerCase().substring(0, 12) });
      }
    }
    if (panel.getActions().length > 0 && state.focusTarget === 'side') {
      hints.push({ key: 'x', label: 'actions' });
    }
    if (
      ['tasks', 'kanban', 'notes', 'decisions', 'plans'].includes(panel.id) &&
      state.focusTarget === 'side'
    ) {
      hints.push({ key: 'f', label: 'session' });
    }
    return hints;
  }, [panel, selectedItem, state.focusTarget]);

  // ── Session filter toggle ──
  const toggleSessionFilter = useCallback(() => {
    if (state.sessionFilter) {
      dispatch({ type: 'SET_SESSION_FILTER', filter: null });
      addToast('Session filter cleared', 'info');
      return;
    }

    let sessionData: unknown;
    if (panels[state.activePanelIndex].id === 'sessions') {
      sessionData = selectedItem?.data;
    } else {
      const sessPanel = panels.find((p) => p.id === 'sessions');
      if (sessPanel) {
        const sessItems = sessPanel.getItems(metrics, staticData);
        sessionData = sessItems.find((it) => it.id === 'active')?.data;
      }
    }

    if (!sessionData) {
      addToast('No session selected', 'info');
      return;
    }

    const d = sessionData as {
      type: string;
      metrics?: DashboardMetrics;
      session?: { date: string };
    };
    if (d.type === 'active') {
      dispatch({ type: 'SET_SESSION_FILTER', filter: ACTIVE_SESSION_FILTER });
      addToast(`Session filter: ${ACTIVE_SESSION_FILTER.label}`, 'info');
    } else if (d.type === 'historical' && d.session) {
      const filter = { date: d.session.date, label: `⊛ ${d.session.date}` };
      dispatch({ type: 'SET_SESSION_FILTER', filter });
      addToast(`Session filter: ${filter.label}`, 'info');
    } else {
      addToast('Cannot filter by this item', 'info');
    }
  }, [
    state.sessionFilter,
    state.activePanelIndex,
    selectedItem,
    panels,
    metrics,
    staticData,
    addToast,
  ]);

  // ── Mouse input ──
  const handleMouse = useCallback(
    (event: TerminalMouseEvent) => {
      // Overlays: click anywhere dismisses
      if (state.overlay) {
        if (event.type === 'click') {
          dispatch({ type: 'SET_OVERLAY', overlay: null });
        }
        return;
      }

      if (!state.hasReceivedEvents) return;

      const { x, y } = event;

      // Scroll wheel
      if (event.type === 'scroll') {
        if (x < sideWidth && sideWidth > 0) {
          const delta = event.scrollDirection === 'down' ? 3 : -3;
          dispatch({ type: 'SCROLL_SIDE', delta, itemCount: currentItems.length });
          const newIdx = Math.max(0, Math.min(clampedSelection + delta, currentItems.length - 1));
          sideScroll.setSelected(newIdx);
        } else {
          const delta = event.scrollDirection === 'down' ? 3 : -3;
          dispatch({
            type: 'SCROLL_DETAIL_DELTA',
            delta,
            totalLines: detailLines.length,
            viewportHeight: detailViewportHeight,
          });
        }
        return;
      }

      if (event.type !== 'click' || event.button !== 'left') return;

      // Row 0: TabBar
      if (y === 0) {
        const index = topTabIndexAt(x, topTabLayout);
        if (index !== null) {
          panels[state.activePanelIndex]?.onDeactivate?.();
          dispatch({ type: 'SWITCH_PANEL', index });
          panels[index]?.onActivate?.();
        }
        return;
      }

      // Last row: StatusBar (no action)
      if (y >= rows - 1) return;

      // Main content area
      if (x < sideWidth && sideWidth > 0) {
        // Click in side list
        dispatch({ type: 'SET_FOCUS', target: 'side' });
        const itemIndex = sideListItemIndexAt(y, sideScroll.scrollOffset, currentItems.length);
        if (itemIndex !== null) {
          dispatch({ type: 'SELECT_ITEM', index: itemIndex });
          sideScroll.setSelected(itemIndex);
        }
      } else {
        // Click in detail area
        dispatch({ type: 'SET_FOCUS', target: 'detail' });

        // Row 1 = DetailTabBar — check for tab click
        if (y === 1 && detailTabs.length > 1) {
          const index = detailTabIndexAt(x, sideWidth, detailTabLayout);
          if (index !== null) {
            dispatch({ type: 'SET_DETAIL_TAB', index });
            return;
          }
        }
      }
    },
    [
      state.overlay,
      state.hasReceivedEvents,
      state.activePanelIndex,
      sideWidth,
      currentItems.length,
      clampedSelection,
      sideScroll,
      detailLines.length,
      detailViewportHeight,
      panels,
      detailTabs,
      rows,
      topTabLayout,
      detailTabLayout,
    ],
  );

  // ── Keyboard input ──
  // isActive guards the hook, not the render: it sits above the too-small
  // early return, so it runs even on paths that render nothing.
  useInput(
    (input, key) =>
      handleDashboardInput(input, key, {
        state,
        dispatch,
        exit,
        panels,
        panel,
        selectedItem,
        contextActions,
        currentItemCount: currentItems.length,
        clampedSelection,
        sideScroll,
        detailTabCount: detailTabs.length,
        detailLineCount: detailLines.length,
        detailViewportHeight,
        sideViewportHeight,
        addToast,
        toggleSessionFilter,
        onMouseSettingChange,
        onRefresh,
        onGenerateReport,
        onTogglePin,
        isPinned,
        pendingSessionPath,
        onSessionSwitch,
        accountViews,
        onAccountSwitch,
        onAccountUndo,
      }),
    { isActive: isRawModeSupported },
  );

  const activeAccountBadge = useMemo(() => {
    const preferredProvider =
      metrics.providerId === 'codex' || /codex/i.test(metrics.providerName ?? '')
        ? 'codex'
        : metrics.providerId === 'gemini' || /gemini/i.test(metrics.providerName ?? '')
          ? 'gemini'
          : 'claude-code';
    const active =
      (accountViews ?? []).find((view) => view.isActive && view.providerId === preferredProvider) ??
      (accountViews ?? []).find((view) => view.isActive);
    if (!active) return null;
    const color =
      active.health.state === 'fresh'
        ? ('green' as const)
        : active.health.state === 'expiring'
          ? ('yellow' as const)
          : active.health.state === 'expired' || active.health.state === 'missing'
            ? ('red' as const)
            : ('gray' as const);
    return {
      label: active.label ?? active.email ?? active.id,
      color,
      state: active.health.state,
    };
  }, [accountViews, metrics.providerName]);

  // ── Render ──

  /** Visible toasts, each placed below the previous one's actual height. */
  function renderToasts(): React.ReactNode {
    if (state.toasts.length === 0) return null;
    const shown = visibleToasts(state.toasts);
    const tops = toastOffsets(
      shown.map((toast) => toast.message),
      columns,
    );
    return shown.map((toast, i) => (
      <ToastNotification key={toast.id} toast={toast} top={tops[i]} />
    ));
  }

  if (tooSmall) {
    return <TooSmallOverlay columns={columns} rows={rows} />;
  }

  if (!state.hasReceivedEvents) {
    return (
      <MouseProvider onMouse={handleMouse} enabled={state.mouseEnabled}>
        <Box flexDirection="column" height={rows} width={columns}>
          {state.overlay === 'help' ? (
            // Help opened from the splash replaces it (both fill the screen).
            <HelpOverlay
              panels={panels}
              activePanelIndex={state.activePanelIndex}
              scrollOffset={state.overlayScrollOffset}
              onClampScroll={(maxOffset) => dispatch({ type: 'CLAMP_OVERLAY_SCROLL', maxOffset })}
              lastError={dataStatus ? lastDataError(dataStatus) : null}
            />
          ) : (
            <Box flexGrow={1} justifyContent="center" alignItems="center">
              <SplashOverlay panelCount={panels.length} />
            </Box>
          )}
          <StatusBar
            columns={columns}
            splash
            eventCount={0}
            focusTarget="side"
            panelHints={[]}
            sessionFilter={null}
            filterString=""
            mouseEnabled={state.mouseEnabled}
            dataBadge={dataStatus ? describeDataStatus(dataStatus, Date.now()) : null}
            activeAccount={activeAccountBadge}
            isPinned={isPinned}
            hasPendingSession={Boolean(pendingSessionPath)}
          />
          {state.overlay === 'accounts' && (
            <AccountsOverlay views={accountViews ?? []} selectedIndex={state.contextMenuIndex} />
          )}
          {renderToasts()}
        </Box>
      </MouseProvider>
    );
  }

  return (
    <MouseProvider onMouse={handleMouse} enabled={state.mouseEnabled}>
      <Box flexDirection="column" height={rows} width={columns}>
        {/* Tab bar (hidden when full-screen overlay is active) */}
        {state.overlay !== 'help' && state.overlay !== 'changelog' && (
          <TabBar layout={topTabLayout} />
        )}

        {/* Main content area (hidden when full-screen overlay is active) */}
        {state.overlay !== 'help' && state.overlay !== 'changelog' && (
          <Box flexGrow={1} flexDirection="row">
            {/* Side list (hidden in expanded mode) */}
            {sideWidth > 0 && (
              <SideList
                items={currentItems}
                selectedIndex={clampedSelection}
                scrollOffset={sideScroll.scrollOffset}
                focused={state.focusTarget === 'side'}
                width={sideWidth}
                viewportHeight={sideViewportHeight}
                panelTitle={panel.title}
                sessionFilterActive={
                  !!state.sessionFilter &&
                  ['tasks', 'kanban', 'notes', 'decisions', 'plans'].includes(panel.id)
                }
                emptyStateHint={panel.emptyStateHint}
                filterString={state.filterString}
              />
            )}

            {/* Detail area */}
            <Box flexDirection="column" flexGrow={1} minWidth={0} overflow="hidden">
              <DetailTabBar layout={detailTabLayout} />
              <DetailPane
                rows={detailLines}
                scrollOffset={state.detailScrollOffset}
                viewportHeight={detailViewportHeight}
                focused={state.focusTarget === 'detail'}
              />
            </Box>
          </Box>
        )}

        {/* Full-screen overlays (replace main content) */}
        {state.overlay === 'help' && (
          <HelpOverlay
            panels={panels}
            activePanelIndex={state.activePanelIndex}
            scrollOffset={state.overlayScrollOffset}
            onClampScroll={(maxOffset) => dispatch({ type: 'CLAMP_OVERLAY_SCROLL', maxOffset })}
            lastError={dataStatus ? lastDataError(dataStatus) : null}
          />
        )}

        {state.overlay === 'changelog' && (
          <ChangelogOverlay
            entries={changelogEntries}
            scrollOffset={state.overlayScrollOffset}
            onClampScroll={(maxOffset) => dispatch({ type: 'CLAMP_OVERLAY_SCROLL', maxOffset })}
          />
        )}

        {/* Status bar — always visible */}
        <StatusBar
          columns={columns}
          eventCount={metrics.eventCount}
          providerName={metrics.providerName}
          permissionMode={metrics.permissionMode}
          focusTarget={state.focusTarget}
          panelHints={buildPanelHints()}
          sessionFilter={state.sessionFilter?.label ?? null}
          filterString={state.filterString}
          matchCount={currentItems.length}
          totalCount={allItems.length}
          updateInfo={metrics.updateInfo}
          providerStatus={metrics.providerStatus}
          openaiStatus={metrics.openaiStatus}
          dataBadge={dataStatus ? describeDataStatus(dataStatus, Date.now()) : null}
          mouseEnabled={state.mouseEnabled}
          activeAccount={activeAccountBadge}
          isPinned={isPinned}
          hasPendingSession={Boolean(pendingSessionPath)}
        />

        {/* Inline overlays (render on top of content) */}
        {state.overlay === 'context-menu' && (
          <ContextMenuOverlay actions={contextActions} selectedIndex={state.contextMenuIndex} />
        )}

        {state.overlay === 'accounts' && (
          <AccountsOverlay views={accountViews ?? []} selectedIndex={state.contextMenuIndex} />
        )}

        {state.overlay === 'filter' && (
          <FilterOverlay
            filterString={state.filterString}
            filterMode={state.filterMode}
            filterError={state.filterError}
          />
        )}

        {/* Toasts */}
        {renderToasts()}
      </Box>
    </MouseProvider>
  );
}

// ── Session filter helpers ──

function filterKanbanColumn(
  item: PanelItem,
  filter: SessionFilter,
  liveSessionId: string | undefined,
): PanelItem {
  const colData = item.data as { status: string; tasks: Array<Record<string, unknown>> };
  const filtered = colData.tasks.filter((t) =>
    matchesSessionFilter({ id: '', label: '', sortKey: 0, data: t }, filter, liveSessionId),
  );
  const statusIcons: Record<string, string> = {
    pending: '{yellow-fg}○{/yellow-fg}',
    in_progress: '{green-fg}→{/green-fg}',
    completed: '{cyan-fg}✓{/cyan-fg}',
  };
  const statusLabels: Record<string, string> = {
    pending: 'Pending',
    in_progress: 'In Progress',
    completed: 'Completed',
  };
  const icon = statusIcons[colData.status] || '';
  const label = statusLabels[colData.status] || colData.status;
  return {
    ...item,
    label: `${icon} ${label} (${filtered.length})`,
    data: { status: colData.status, tasks: filtered },
  };
}
