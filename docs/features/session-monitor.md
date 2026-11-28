# Session Monitor

When your coding agent runs autonomously, you're flying blind — tokens burn silently, context fills up, and tool errors pile up without warning. The session monitor gives you a real-time dashboard so you can catch problems early and understand where your budget is going.

Monitor your coding agent sessions in real-time with a comprehensive analytics dashboard. Supports Claude Code, OpenCode, Codex CLI, Gemini CLI, and Antigravity (`agy`).

## Accessing the Dashboard

Click the **Agent Hub** icon in the activity bar (left sidebar) to access all monitoring views. Session Analytics is expanded on first run; Accounts, Mind Map, Activity Map, Kanban Board, [Plans](plans.md), Project Timeline, Latest Files Touched, Knowledge Notes, Subagents, and Event Stream start collapsed — click a section header to expand one, and VS Code remembers your layout from then on. With `sidekick.enableSessionMonitoring` set to `false`, the nine monitoring views from Mind Map to Event Stream are hidden entirely, Accounts stays available, and Session Analytics shows a placeholder that can turn monitoring back on.

## Session Analytics Dashboard

![Session tab: context window and 5-Hour / 7-Day quota gauges](../images/demo/v1/vscode-session.png)

The dashboard has four tabs: **Session** (the live session), **Summary**, **History**, and **Health**. The Session tab provides:

- **Token Usage** — real-time "Total (incl. cache)" with an input, cache read, cache write, and output breakdown and model-specific pricing; when subagents ran, the Tokens metric shows the **Session total (incl. subagents)** with the main thread and **Subagents (n)** beneath it
- **Cost Tracking** — per-model cost breakdown with accurate pricing; unknown models render as `—` with a dashboard footer warning (hydrated on startup from LiteLLM, cached to `~/.config/sidekick/pricing-catalog.json`)
- **Context Token Attribution** — stacked bar chart showing where your context budget goes (system prompt, CLAUDE.md, user messages, assistant responses, tool I/O, thinking)
- **Token Usage Tooltips** — hover for quota projections and estimated time to exhaustion
- **Context Window Gauge** — the latest request's context size (input plus cache read and cache write tokens) vs. the model's context window, with theme-aware colors that adapt to light, dark, and high-contrast themes. The window size comes from the LiteLLM catalog, or from the window your provider reports for itself when it offers one (Codex does), so it reflects your account tier rather than a published maximum
- **Compaction Detection** — timeline markers showing when context was compressed and how much was lost
- **Context Health** — real-time fidelity score showing how much context degradation has occurred from compactions, with a color-coded gauge (green/yellow/red)
- **Truncation Tracking** — detects when tool outputs are truncated by the agent, with per-tool breakdown and total count
- **Cycle Detection** — alerts when your agent enters repetitive loops (e.g., Read → Edit → Read → Edit on the same file)
- **Activity Timeline** — user prompts, tool calls, errors, and subagent spawns with full-text search
- **Timeline Search & Filtering** — filter by event type, noise classification (system reminders, sidechains)
- **Session Navigator** — collapsible panel to switch between active and recent sessions
- **Tool Analytics** — categorized tool usage with drill-down to individual calls
- **Toast Notifications** — dismissable feedback toasts (e.g. "Copied to clipboard") with `aria-live` for screen readers
- **Plan Progress** — the plan the agent is working through, step by step (see [Plan Progress and Plan History](#plan-progress-and-plan-history))
- **Session Summary** — metrics, tasks, files, cost, and errors on the [Summary tab](#summary-tab), with an optional AI narrative
- **Session Dump** — export the current session as text, markdown, JSON, or HTML via `Sidekick: Dump Session Report` (Command Palette, status bar menu, or Session Analytics toolbar)
- **HTML Session Report** — self-contained HTML report with full transcript, token/cost stats, model breakdown, and tool-use summary via `Sidekick: Generate HTML Report` (Command Palette or Session Analytics toolbar). Also available in the [CLI](cli.md#html-report) as `sidekick report` or by pressing `r` in the TUI dashboard

### Dashboard Sections

The dashboard organizes information into five collapsible groups:

![Session Activity — Context Attribution, Compactions, and Activity Timeline](../images/session-activity-timeline.png)

- **Session Activity** — Context Attribution, Per-Turn Token Breakdown, Context Size Over Time, Notification History, Activity Timeline, File Changes (with the cost per changed line), Errors with categorized per-tool error forensics, and a compaction ledger summarizing tokens evicted and the estimated cost of re-establishing context (reported vs. heuristic source)
- **Performance & Cost** — Model Breakdown, Tool Analytics, Tool Efficiency, Cache Effectiveness (Cache Hit Rate, Cache Reads, and Est. Cost Saved), and Advanced Burn Rate

![Performance & Cost — Model Breakdown, Tool Analytics, Tool Efficiency, Cache Effectiveness](../images/performance-and-cost.png)

- **Analytics** — Tool Frequency chart, Frequent Words doughnut (common words in event summaries), Activity Heatmap grid, and Event Patterns with template clustering

![Analytics — Tool Frequency, Frequent Words, Activity Heatmap, Event Patterns](../images/analytics_vscode_extension.png)

- **Tasks & Recovery** — Task Performance, Recovery Patterns
- **Decisions** — searchable list of decisions extracted from the session

![Tasks & Recovery — Task Performance and Completion Tracking](../images/tasks-and-recovery.png)

### Plan Progress and Plan History

When the agent is working through a plan (Claude Code plan mode, an OpenCode proposed plan, or Codex plan updates), the Session tab shows a **Plan Progress** card: the plan's title, a progress bar, completed and total steps with the plan's duration and tokens, and each step with its status and, once known, its duration, tokens, tool calls, and complexity. When the plan has markdown, **Show Details** switches to it and **Show Steps** switches back.

**Plan History** summarizes the plans saved for this project (how many, how many completed, average completion, average duration and tokens) and lists the ten most recent with their completion, step count, and date. A plan is saved when its session ends. The [Plans](plans.md) view shows the same plans with search and filters.

### Summary Tab

The Summary tab rolls the session up: **Duration**, **Tokens**, **Cost**, **API Calls**, **Context Peak**, and **Tasks Done**, followed by the session's Tasks, Files Changed, Cost Breakdown (per model, with the cost per changed line), and Errors & Recovery. **Generate AI Narrative** asks your inference provider for a written account of the session; it usually takes 15–30 seconds.

A summary is built when you open the tab during a session, when you run **Sidekick: Generate Session Summary** (which also opens the tab), and when a session ends.

### History Tab

![History tab](../images/demo/v1/vscode-history.png)

The History tab charts the persisted usage store (`historical-data.json`) over **Today** (hourly buckets), **Last 7 Days** (a rolling week) and **This Month** (daily), and **All Time** (monthly), with drill-down from months to days and days to hours. Sessions recorded before 0.27.3 keep their old, inflated Claude Code and Codex totals; the store is not rewritten. Three controls shape the chart:

- **Metric** — tokens (cache-inclusive), cost, or messages.
- **Series** — _Total_, _By model_ (stacked bars per model from the daily and monthly records), or _By tool_ (stacked tool calls; the metric select is disabled because tools carry no token attribution). Hourly buckets record no breakdown, so _Today_ shows totals.
- **Project** — filter to one workspace. Filtered views aggregate the durable per-session records, which are capped at the last 500 sessions.

A dashed line overlays the previous period (yesterday, the seven days before, or the previous calendar month), and the summary tiles (Total Tokens, Total Cost, Sessions, Messages) show the change versus it. Below them, a **Session Quality** score (beta) shows its trend and factor breakdown.

### Health Tab

The Health tab runs the same checks as **Sidekick: Run Doctor** (which now also focuses this tab) and shows them in place:

- a status banner (healthy, attention, unhealthy) with the number of items needing attention;
- the check list — project slug, session discovery, OpenCode sqlite, accounts, public provider service status, deprecated settings — each with a repair hint when there is one. The service-status check reports degraded, unavailable, and partial (incidents omitted) evidence separately and notes that public status does not establish request connectivity or authentication;
- **Session Providers** — diagnostics the Claude Code, Codex, and OpenCode providers emit when probed for the current workspace (missing directories, an unavailable `sqlite3`, enumeration failures);
- **Failing Tools** — the tools with the most failures over the last 7 and 30 days, with a trend arrow comparing the week to the 30-day weekly average (the same rule `sidekick stats` prints);
- **Pricing** — the basis for cost estimates: the price catalog's source, any custom prices and ignored entries, and the catalog digest.

Press **Refresh** to run the checks again.

## HTML Session Report

![HTML Session Report](../images/demo/v1/html-report.png)

Generate a self-contained HTML report for any session — full transcript with collapsible thinking blocks and tool detail, token/cost stats, model breakdown, and tool-use summary. The output file has zero external dependencies and can be shared or archived as a single `.html` file.

- **VS Code**: Run `Sidekick: Generate HTML Report` from the Command Palette or the Session Analytics toolbar. The report opens in a webview panel. Also available as the "HTML Report" format option in `Sidekick: Dump Session Report`.
- **CLI**: Run `sidekick report` to generate and open in the default browser, or press `r` in the TUI dashboard. See the [CLI HTML Report docs](cli.md#html-report) for flags and examples.

## Subagent Tree

The **Subagents** view lists the subagents a session spawned, one row per spawn, for Claude Code and Codex. Agents spawned by a subagent appear as nested children, with collapsible nodes showing the child count. Each row shows the agent's state, its cache-inclusive token total (counted once per response), its duration, and whether it ran in parallel with another agent. A spawn whose transcript has not been found yet still gets a row from its spawn call.

- **Claude Code** — the subagent tool is recognized under both its current name, `Agent`, and its earlier name, `Task`. Each row is linked to its transcript through the spawning tool call recorded in `agent-*.meta.json`, which also supplies the agent type and description, and clicking it opens the transcript from the session's `subagents/` folder (older sessions that kept `agent-*.jsonl` beside the session file are read from there).
- **Codex** — children started with `spawn_agent` are found through the Codex state database's `threads.source` (or, without it, the rollouts' own `session_meta`), including children of children, and nested under the thread that spawned them. Rows are labelled with the child's nickname or task name, since Codex ids share a prefix, and each is linked to its parent's spawn call. Clicking a row opens the child's rollout, except one Codex has compressed to `.jsonl.zst`. A forked child's tokens and tool calls count only its own work, not the parent history it embeds. Codex children also appear in the dashboard and mind map.

### Subagent states

A background agent stays running until something reports its outcome. For Claude Code that is its completion notification (including one delivered mid-turn), a stop marker, its post-compaction task status, or its meta file (`finished`, `stoppedByUser`). For Codex it is a child's completed turn or final report, or `interrupt_agent` (stopped); a `followup_task` puts a finished child back to running. A spawn that fails reads as failed. When nothing reports, the transcript decides:

| State                              | Shown when                                                                                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| running                            | The agent is working, or nothing shows it has stopped                                                                                                                               |
| finished (no report)               | The transcript ended cleanly (Claude Code: last turn `end_turn` or `stop_sequence` with no tool call unanswered; Codex: last turn `task_complete`) and has been quiet for 2 minutes |
| ended                              | Neither the parent session nor the transcript has been active for more than 6 hours                                                                                                 |
| completed, failed, stopped, killed | The reported outcome                                                                                                                                                                |

Neither "finished (no report)" nor "ended" is stored: an agent that writes again reads as running. While any agent reads as running or finished (no report), the view rescans transcripts every 15 seconds; agents that read as ended stop the polling. The [Kanban Board](kanban-board.md) labels subagent cards with the same states, and the Agents tab of the [CLI dashboard](cli.md) uses the same rule.

## Event Stream

![Event Stream](../images/event_stream_vscode_extension.png)

A sidebar tree view showing live session events as they happen. Each event displays a color-coded icon by type (user prompt, assistant response, tool use, tool result), a summary, and a timestamp. The view maintains a ring buffer of the 200 most recent events and updates in real-time as your agent works.

## Session Intelligence

Three detection systems run continuously during a session to surface problems that are otherwise invisible.

### Context Health

As your agent's context window fills up, the runtime compresses (compacts) the conversation to make room. Each compaction loses information. The context health gauge tracks this degradation as a percentage — starting at 100% and dropping with each compaction event.

- **Green (70-100%)** — context is mostly intact, decisions and earlier work are reliable
- **Yellow (40-69%)** — noticeable degradation, earlier decisions may have been lost
- **Red (below 40%)** — significant information loss, consider starting a fresh session

The gauge appears in the dashboard's Session Activity section. If context health drops below 50%, session handoffs automatically include a warning so the next session knows to re-verify earlier decisions.

### Truncation Detection

When tool outputs exceed size limits, the agent runtime silently truncates them — your agent sees partial results but keeps going as if nothing happened. Sidekick scans every tool result for truncation markers and tracks which tools are affected.

The dashboard shows the total truncation count and a per-tool breakdown. Files that produce repeated truncated output are automatically surfaced as knowledge note candidates, since they likely contain gotchas worth capturing.

### Cycle Detection

Sometimes agents get stuck in loops — reading a file, editing it, reading it again, editing it again — burning tokens without making progress. Sidekick uses a sliding-window algorithm to detect repeating patterns of tool calls.

When a cycle is detected, a VS Code notification fires with the affected files so you can intervene. The mind map also highlights cycling files with a distinct visual indicator.

## Provider Status

The dashboard polls the public status pages for both Claude (status.claude.com) and OpenAI (status.openai.com), then shows the card only for the monitored provider. When the relevant service is degraded or experiencing an outage, a card appears in the gauge row showing:

- Color-coded indicator (yellow for minor or maintenance, red for major/critical)
- Affected components and their status
- Every unresolved incident with its component associations and a link to the status page
- Separate timestamps for when Sidekick checked and when the provider last updated the page

Evidence is shown explicitly rather than assumed: a check that fails shows **Status unavailable**, and a feed that omits incident data shows **Incident information unavailable**. A public incident does not establish the cause of a failed request, and an operational status page does not prove your connection works.

The relevant status page is shown based on the monitored provider — Claude status for Claude Code, OpenAI status for Codex, and no provider-status card for OpenCode. The card is hidden when all systems are operational and the check succeeded. Polls every 60 seconds, pausing when the dashboard is not visible; overlapping checks are coalesced and outstanding requests are cancelled when polling stops. Also available as a standalone CLI command: `sidekick status`, which checks both endpoints directly.

## Historical Import

On first activation with an empty history store, the extension imports every finished session it can find — Claude Code, Codex, and OpenCode — through the shared importer that `sidekick import` also uses, with a status-bar spinner and no toast. Run **Sidekick: Import Historical Session Data** to import again later; files already imported, sessions the live monitor persisted, and files modified in the last minute are skipped, so re-running never double counts.

## Quota & Rate Limits Display

The dashboard shows quota or rate-limit data depending on the active provider:

- **Claude Code** ("Subscription Quota"): 5-hour and 7-day utilization from the Anthropic OAuth usage API, with color-coded gauges, elapsed-time projections (e.g., `40% → 100%`), countdown timers, and auto-refresh every 5 minutes. Hover the section for the plan it describes, e.g. "Claude Ultra subscription usage limits".
- **Codex** ("Rate Limits"): Primary and secondary rate-limit windows extracted from token_count events in the Codex event stream. Data arrives automatically during active sessions — no separate polling needed. A plan that reports only one window gets one gauge. When the tile refreshes from Codex's API, it also lists available **reset credits** (rate-limit reset grants) and their expirations.
- **OpenCode** ("z.ai Quota"): the 5-Hour and Weekly windows of a z.ai Coding Plan when OpenCode is routed through z.ai; otherwise no quota display, since OpenCode itself reports no rate-limit data.

The gauges follow the plan (Pro, Max, or Ultra for Claude). Claude Ultra has no five-hour window, so its 5-Hour gauge is hidden and a "No 5-hour limit on Ultra" note takes its place, rather than a gauge stuck at 0%. Limits beyond the two headline windows appear as extra meters beneath the gauges, each with its own bar, percentage, and reset time, such as a weekly Fable cap labelled `7-Day (Fable)`. When the plan reports it, hovering a meter scoped to one model shows how much of the weekly limit that model may use. When your Claude account has usage credits, notes show the prepaid balance and the monthly spend limit on it.

![Cost view: the Billing block card above the Peak Hours pill](../images/demo/v1/vscode-cost.png)

Beneath the quota gauges, a **Billing block** card shows the five-hour block that is open right now, computed from session logs the way `sidekick blocks` does: the block window, elapsed and remaining time, cache-inclusive tokens, cost, burn rate, and the projected end-of-block tokens and cost. It is labelled a local estimate; when `sidekick statusline` has persisted an official Claude Code rate-limit sample, the card shows it beneath the estimate for comparison. The card recomputes at most once a minute while the view is visible.

Below it, a **Quota History** heatmap covers the last 13 weeks for the current workspace: one row per provider with recorded history (Claude, Codex, z.ai), one cell per day, shaded by that day's peak utilization across the five-hour and weekly windows. Hover a cell for the date, the peak, and the number of samples; days when quota could not be read are marked unavailable. The card stays hidden until there is history. In the terminal, `sidekick quota history` draws the same history.

When quota cannot be fetched, the dashboard keeps the section visible and shows a structured unavailable state for missing credentials, expired sign-in, rate limits, network/server failures, or unexpected API responses. Quota failure transitions appear as lightweight dashboard toasts and are recorded in notification history, without triggering native VS Code popup notifications.

## Project Timeline

![Project Timeline](../images/demo/v1/vscode-timeline.png)

See every session your agent has run in the current project at a glance. Each session appears as a card showing its label, duration, token usage, task and error counts, and which model was used. Filter by time range (24h, 7d, 30d, or all) and click any card to expand tool breakdowns, task lists, and error summaries. See the [Project Timeline](project-timeline.md) page for full details.

## Knowledge Notes

Capture reusable knowledge — gotchas, patterns, guidelines, and tips — attached to specific files in your codebase. Notes appear as gutter icons in the editor and in a dedicated tree view. Right-click notes to edit, confirm, or delete them. Use "Inject Knowledge Notes" to append them to your instruction file so your agent benefits from what you've learned. See the [Knowledge Notes](knowledge-notes.md) page for full details.

## Session Discovery

The monitor automatically discovers sessions based on your configured provider. If the session is in a different directory:

- Use **"Sidekick: Browse Session Folders…"** to manually select a session folder
- Selection persists across VS Code restarts
- **"Sidekick: Reset to Auto-Detect Session"** clears manual selection
- **"Sidekick: Find Session"** looks for the active session again and attaches to it
- Codex sessions that Codex compressed (`.jsonl.zst`) are listed and read whole when VS Code's Node runtime has built-in Zstandard (Node 22.15 or later), and skipped otherwise

## When no session is visible

The dashboard distinguishes an empty session list, an unavailable provider, and paused monitoring. It shows the selected provider, workspace, and session location so you can check where Sidekick is looking.

- **Refresh** retries discovery and updates the session list.
- **Browse** lets you select an existing session folder.
- **Run Doctor** opens diagnostics for the selected session provider.
- **Resume** restarts paused monitoring, preserving your provider and custom folder. Refreshing the list while paused keeps monitoring paused.

Use **Sidekick: Stop Session Monitoring** to pause and **Sidekick: Start Session Monitoring** to resume. Views continue updating after resume without a window reload.

## Session Status Bar

The session item in the status bar shows the cache-inclusive token total and context usage and opens the dashboard on click. It turns yellow at 50% context and red at 80%. When the session is not in the default permission mode, an icon follows: a warning icon for Bypass Permissions (which also colours the item), a note for Plan Mode, a sparkle for Auto (a classifier approves or denies prompts), and a slashed circle for Don't Ask (anything not pre-approved is denied). The tooltip names the mode, including Accept Edits, which has no icon.

## Configuration

| Setting                            | Default | Description                                                        |
| ---------------------------------- | ------- | ------------------------------------------------------------------ |
| `sidekick.enableSessionMonitoring` | `true`  | Enable/disable session monitoring (requires a window reload)       |
| `sidekick.sessionProvider`         | `auto`  | Which agent to monitor: `auto`, `claude-code`, `opencode`, `codex` |

## Accessibility

In the dashboard, use **Left/Right Arrow**, **Home**, and **End** to move between tabs. Session cards and section headings are buttons: use **Tab** to reach them and **Enter** or **Space** to activate them. Collapsed content is removed from keyboard navigation, and session-list updates preserve focus on the same session when it is still available.

All webview panels include:

- `prefers-reduced-motion` support — animations and transitions disabled when the OS-level setting is enabled
- Focus-visible outlines (2px) on all interactive elements for keyboard navigation
- Custom scrollbar styling (6px, themed) and text selection colors matching the VS Code editor
- Responsive layout adjustments for narrow sidebar panels (under 260px)
- Card entrance animations with stagger delay in Task Board, Plan Board, and Project Timeline (respects reduced motion)

## Reopening Sessions

Claude Code and Codex restore compatible dashboard checkpoints and catch up with complete events written since the checkpoint. Older or incompatible snapshots are replaced after replay. OpenCode reloads its history on reopen so boundary rows are not counted twice. Stopping and resuming monitoring preserves subscriptions and your selected session folder. Snapshots saved before 0.30.0 replay once after upgrading. While a session is followed, a Claude Code or Codex session file that shrinks, is rewritten in place, or is replaced by another file is replayed from the start: the dashboard rebuilds its totals, timeline, and tool analytics from that replay without counting it twice, the Event Stream starts over, and the checkpoint is replaced with one of the new content.
