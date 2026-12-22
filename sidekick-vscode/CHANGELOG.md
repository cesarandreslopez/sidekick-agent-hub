# Changelog

All notable changes to the Sidekick Agent Hub VS Code extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.36.0] - 2026-12-21

### Added

- Session Analytics shows saved accounts side by side, with used and remaining bars, pace markers, estimated capacity and reset countdowns. The Accounts view and quick pick show quota beside credential health.
- Optional HTTP v1 and CLIProxyAPI sources appear separately. Antigravity prefers `agy usage --json` with a fallback for older CLIs.

### Fixed

- Late Claude responses and cached failures no longer follow an account switch. Codex rollouts keep their observation time and cannot overwrite another login’s quota. Quota history throttles each account independently.

## [0.35.1] - 2026-12-21

### Changed

- The VS Code extension now uses Sonnet 5.6 for the `balanced` tier and Opus 5.6 for `powerful` on Claude API and OpenCode. Codex uses GPT-6.3 Astra for `powerful`.
- With `auto`, Claude API and OpenCode use Sonnet 5.6 for tasks such as reviews and commit messages. Code transforms use Opus 5.6 or GPT-6.3 Astra, depending on the provider.
- Explicit model IDs, Claude Max aliases, all `fast` tiers and Codex’s `balanced` tier are unchanged.

## [0.35.0] - 2026-12-21

The dashboard now estimates costs offline for Claude Opus and Sonnet 5.6, GPT-6.3 Astra (including Law and Healthcare), and Antigravity's Gemini Carbon, Neon, Helium and Hydrogen. Inference defaults are unchanged.

### Added

- Context limits, cache rates and model labels for the new IDs, including Antigravity effort suffixes. Astra switches to long-context rates above 272,000 prompt tokens.
- Antigravity Orchestrator labels for Neon and Carbon. Mixed runs use individual model usage when available. An Orchestrator ID alone carries no blended price.

### Fixed

- Dated and effort-suffixed models use the most specific available price and published context limit, even with an older downloaded catalog.
- Gemini CLI thinking tokens count once in cost estimates. The first usage report after upgrading reads each session once to rebuild the v5 cache. Gemini Argon uses its December standard rates.
- Explicit Claude API requests to Sonnet 5.6 use low effort for short tasks and omit the unsupported `between_tools` setting.

## [0.34.2] - 2026-11-28

Brings **Antigravity (`agy`)** quota to parity with Claude and Codex in the VS Code Session Analytics dashboard and notifications.

### Added

- **Out-of-the-box live Antigravity quota.** The Session Analytics dashboard now resolves live Antigravity quota via `agy -p /usage --output-format json` (`AGY_CLI_DISABLE_AUTO_UPDATE=true`) whenever `agy` is installed and no fresh (<5 min) snapshot exists—no `statusLine` configuration required.

### Fixed

- **Per-family bucket differentiation.** Renders distinct **Gemini** and **Claude/GPT** bucket labels (`5-Hour (Gemini)`, `Weekly (Gemini)`, `5-Hour (Claude/GPT)`, `Weekly (Claude/GPT)`), updates quota card hover tooltips dynamically, and includes the specific bucket label in quota threshold notifications.

## [0.34.1] - 2026-11-28

Cleans up Antigravity (`agy`) quota setup messaging in the Session Analytics dashboard.

### Fixed

- **Informational Antigravity quota guidance.** When Antigravity is selected before a `statusLine` sample has been recorded (or after a sample expires), the Subscription Quota card now surfaces informational setup/refresh guidance with the `"type": "command"` and `"stack_with_default": true` `settings.json` snippet instead of an `"Unexpected quota response"` error.

## [0.34.0] - 2026-11-27

Adds **Gemini CLI** and **Antigravity (`agy`)** subscription quota, session monitoring, and Gemini CLI multi-account support to the VS Code extension.

### Added

- **Gemini CLI & Antigravity session providers.** Added `"gemini"` (`Gemini CLI`) and `"antigravity"` (`Antigravity (agy)`) to `sidekick.sessionProvider` and the Session Analytics dashboard provider dropdown, with full session discovery, token/cost tracking, instruction-file targeting (`GEMINI.md` / `AGENTS.md`), and quota integration (`GeminiSessionProvider` and `AntigravitySessionProvider`).
- **Cross-provider quota switcher in Session Analytics.** When two or more providers have quota data (for example, monitoring Claude Code or Codex while also signed into Gemini CLI or Antigravity), the Subscription Quota tile displays compact provider pills (`Claude`, `Codex`, `Gemini`, `Antigravity`, `z.ai`) to inspect any subscription without switching the active session provider. Single-provider setups keep the clean, unchanged layout.
- **13-week Quota History heatmap.** Added `Gemini CLI` and `Antigravity` rows to the History tab quota heatmap and persisted `quota.gemini` / `quota.antigravity` in `state.json`.
- **Gemini CLI multi-account management.** The Accounts sidebar view, status bar badge, quick pick, Add Account flow, Undo, and Open Terminal as Account (`GEMINI_CLI_HOME`) now support Gemini CLI accounts alongside Claude Code and Codex.
- **Quota notifications.** Threshold alerts label `Gemini CLI` and `Antigravity` quota crossings cleanly.

### Changed

- **Inference auto-detection.** `detectInferenceProvider()` skips `gemini` and `antigravity` when choosing an inference provider (`claude-max`, `opencode`, `codex`), keeping inference configuration unchanged.

## [0.33.5] - 2026-11-19

### Added

- **GPT-6.2 Sol, Astra and Astra Law are priced offline.** Session costs and context gauges no longer need the online price catalog for them. Before, they showed as unpriced offline and their gauge assumed 200K tokens. Per million input / output tokens:
  - GPT-6.2 Astra: $8 / $40.
  - GPT-6.2 Sol: $2 / $10, the same as GPT-6.1 Sol.
  - GPT-6.2 Astra Law: the same as Astra for now.

  All three switch to long-context rates above 272K prompt tokens and take up to 922K input tokens.

### Changed

- **Codex tier defaults.** `balanced` is now GPT-6.2 Sol (was GPT-6.1 Sol) and `powerful` is GPT-6.2 Astra (was GPT-6 Astra). `fast` stays GPT-6 Luna. Both new models reject reasoning effort `none`, and Sidekick already sends `low` at the lowest. To keep the previous models, set `gpt-6.1-sol` or `gpt-6-astra` as a literal model ID. Do the same if your Codex CLI does not yet offer the GPT-6.2 models.
- **GPT-6 Rosalind and GPT-6 Astra Law follow OpenAI's promotional prices,** offered at least through December 31, 2026. Rosalind is $10 / $50 (was $15 / $75). Astra Law has a long-context rate above 272K prompt tokens.

## [0.33.4] - 2026-11-17

A documentation and media release. The extension behaves exactly as in 0.33.3.

### Changed

- **New Marketplace and Open VSX page.** The README opens with what Sidekick shows and why it helps, a new recording of Session Analytics and the Activity Map following a live session, and fresh screenshots grouped by what you see, what it costs and what you keep. Per-release notes stay on the Changelog tab.
- **Extension description and keywords** lead with monitoring, and the `claude-max` option of `sidekick.inferenceProvider` says it works on a Pro, Max or Ultra plan.
- **Docs.** New pages cover the Plans view and every command and keybinding; the session monitor, quick start, settings and provider pages match 0.33.x.

## [0.33.3] - 2026-11-17

A second UI and UX pass, made against 0.33.2. Fable checked each finding against the code before it was fixed, and reviewed the fixes before release.

### Changed

- **Command titles.**
  - **Refresh/Find Session** is now **Find Session**.
  - **Open Terminal as Account…** and **Remove Account…** gained the ellipsis their pickers call for.
- **Dashboard labels say what they measure.**
  - History's week range is **Last 7 Days**, a rolling week.
  - The cache card shows **Cache Reads** and **Est. Cost Saved**.

### Fixed

- **A shell command, MCP server, tool or model named `constructor` or `__proto__` no longer drops the rest of a read from the dashboard.** The shared activity classifier handles every name, and the session monitor keeps going if the activity recorder ever fails on an event.
- **Session Analytics dashboard**
  - **Switching or reloading:**
    - The Activity Timeline and Tool Analytics fill in on a cold open, after a reload, and after you pick another session. Before, they showed "No activity yet" next to "84 tool calls", or kept the previous session's events.
    - Response Times, the context-window model, the AI narrative and the guidance suggestions no longer carry over to the next session.
  - **Provider switches:**
    - After a runtime switch, the quota card and the billing block follow the session provider. Claude's quota no longer appears under Codex as "Primary/Secondary".
    - Switching to Claude Code shows its quota without a reload.
    - Codex-only and OpenCode-only users never poll Claude.
    - The Provider select sends one switch at a time, even when you arrow through it. A failed switch settles back on the current provider.
  - **Opening a tab from a command:** Doctor and Generate Session Summary open the Health and Summary tabs on a closed dashboard.
  - **Event Log checkbox:** it follows Settings edits and writes to the scope that holds the value.
  - **History:**
    - Deltas compare the same part of the previous period ("vs same time yesterday").
    - A note explains that the running session is added when it ends.
    - History and Plan History refresh when a session ends.
  - **Summary:**
    - It no longer marks every error category "(recovered)".
    - It refreshes while it is open during a live session.
    - It shows its empty state when no session is attached.
    - A timeout retry stays busy until it finishes.
  - **Keyboard and screen readers:**
    - Focus stays put when tool rows, the timeline, notifications and error groups update.
    - History drill-down works from the keyboard through a points list.
    - Charts have text labels.
    - Animations honour VS Code's reduce-motion setting.
  - **Formats and layout:**
    - Token counts, durations and relative times use one format throughout, for example compaction rows, plan steps and the cache card.
    - Duration stops counting at the same 2-minute mark as the Live pill.
    - The heatmap follows theme changes.
    - The timeline no longer re-animates every row on each update, and says when filters hide its events.
    - Notifications, Windows paths and Health diagnostics stay readable in a narrow sidebar.
- **Other views**
  - **Project Timeline:**
    - Message, token, task and error counts cover whole Claude Code sessions. They used to come from the first and last 16 KiB, so an 18 MB session read "2 msgs".
    - Sessions are read in the background, a few at a time, and older ones are skipped by date. The live session is re-read at most once a minute.
    - The timeline follows a live provider switch.
    - Expanded cards and keyboard focus survive refreshes.
  - **Live and Viewing:**
    - The Mind Map, Kanban, Plans, Timeline and the session status bar item turn **Viewing** once a session has been quiet for two minutes, as the dashboard already did.
    - The Activity Map no longer shows LIVE for a past session, and uses the same words.
  - **Explain:**
    - A new request cancels the one it replaces.
    - Closing the panel cancels its request.
    - Cancel shows a neutral Cancelled state.
    - The level tabs move focus with the arrow keys and select with Enter, so browsing them no longer starts a paid request.
  - **Error panel:**
    - Cancel, from the progress notification or from the panel's own new button, reaches the Cancelled state and Run Again.
    - The first answer is no longer lost when the panel loads slowly.
    - Fix mode says "Generating fix…".
  - **Mind Map:**
    - The circular layout keeps your zoom unless Follow is on.
    - The header no longer changes on every update.
  - **Kanban and Plans:**
    - Collapsing a column keeps focus.
    - Chips and Live pills are readable in light themes.
    - Plans reads "Completed" and names providers.
  - **Conversation and Tool Inspector:**
    - Refresh keeps your place.
    - A failed open says so.
    - Times show in your own time zone, with the date when it isn't today.
    - Tool rows announce errors.
    - Long edits say how many lines were cut.
- **Commands, editor actions and notifications**
  - **Cancelling an AI request reads as cancelled on every provider**, including Claude Max and the API key, whose abort errors weren't recognised. It no longer shows a "…failed" error or turns the status bar red. Quick Ask, Explain and Explain/Fix Error no longer report a declined retry as a second timeout.
  - **Timeout retries:**
    - Automatic timeout retries stop after two.
    - The retry button shows the timeout it will actually use.
    - The deprecated `inlineTimeout` no longer overrides `sidekick.timeouts.inlineCompletion`.
  - **Generate PR Description:** it compares a pushed branch with its base branch, not with its own upstream copy. A base that doesn't exist is reported as such.
  - **Review My Changes:** it puts its findings in the repository it reviewed.
  - **Generate Documentation:**
    - Python docstrings go inside the function or class body.
    - The docs, like Transform's result, land where the code is now, even if you edited the file while waiting. If the code can't be found, you're offered Copy.
  - **Explain Error and Fix Error with AI:** they appear in the lightbulb and the editor's Sidekick menu for every language, with or without a selection.
  - **Notices and failure buttons:**
    - "Nothing to do" cases, such as no changes or docs already present, are notices, not errors.
    - Provider failures offer the fix their message asks for: **Sign In Again**, **Set API Key**, **Open Settings**, **Run Doctor** or **View Logs**.
  - **Trigger Completion:** it says when inline completions are off, or when there was no suggestion.
  - **Completion shortcut reminder:** it no longer flashes the status bar in a warning colour, and stops once you have used the shortcut.
  - **Accounts:**
    - Escape in an account picker no longer says "No accounts saved yet".
    - The Accounts view has Switch and Sign In Again in its context menu.
    - Account states use one set of words.
  - **Knowledge notes:** Edit Knowledge Note keeps the note's type and importance unless you change them.
  - **Status bar:**
    - Status bar items say Live or Viewing.
    - Their screen-reader labels stay current.
    - Host-side token counts use the shared format.
  - **Search and session folders:**
    - Cross-session search says when it failed.
    - Browse Session Folders names sessions by their first prompt.
  - **Event Stream:** rows keep their identity as events arrive.
  - **Handoff notice:** it appears once per session.
  - **Decisions:** decisions taken from AskUserQuestion keep their option labels instead of `[nested value omitted]`.

## [0.33.2] - 2026-11-15

A UI and UX pass. Each audit finding was checked against the code before it was fixed.

### Changed

- **BREAKING: two default shortcuts moved off core VS Code shortcuts.** They shadowed **Trigger Parameter Hints** and **View: Toggle Problems**. Each new shortcut is the old one with a `Ctrl+K` / `Cmd+K` prefix. To keep the old shortcuts, rebind them in Keyboard Shortcuts (search "sidekick").

  | Command                             | Before                                 | Now                                                 |
  | ----------------------------------- | -------------------------------------- | --------------------------------------------------- |
  | `Sidekick: Trigger Completion`      | `Ctrl+Shift+Space` / `Cmd+Shift+Space` | `Ctrl+K Ctrl+Shift+Space` / `Cmd+K Cmd+Shift+Space` |
  | `Sidekick: Transform Selected Code` | `Ctrl+Shift+M` / `Cmd+Shift+M`         | `Ctrl+K Ctrl+Shift+M` / `Cmd+K Cmd+Shift+M`         |

  Transform and Generate Documentation no longer run in read-only editors.

- **Manual completions start at once.** `sidekick.debounceMs` now defaults to `0`. Completions only run when you ask for one, so the old one-second wait only delayed them.
- **One number format.** Token counts read `12.3k`, `4.5M` and `1.2B`, matching the CLI.

### Fixed

- **Session Analytics dashboard**
  - **Session tab:**
    - Most panels used to stop updating once the view loaded. They now refresh every few seconds while a session runs. Expanded tools, error groups and timeline rows stay open.
    - The status pill reads **Live**, **Viewing** or **No session**, by the same rule as the other views.
    - Chips and badges reset when you switch session.
    - Duration and tok/min stop at an idle or past session's last activity.
  - **Summary tab:** no longer keeps the previous session's numbers, and its peak, API calls and Tasks Done mean what they say.
  - **History tab:**
    - Health's Refresh no longer empties it.
    - Drill-down has a way back.
    - Days without activity appear on the axis.
    - "By tool" plots tool calls.
    - Stacked charts have a legend.
    - An empty range says so instead of offering to import history you already have.
  - **Keyboard and screen readers:** rows, toggles, the What's New dialog and the info tooltips work from the keyboard. Live numbers no longer re-announce constantly.
  - **Layout:** large numbers, long paths and MCP tool names fit a narrow sidebar, and long decision lists scroll.
  - **Display and wording:**
    - Charts follow theme changes.
    - The text is provider-neutral, and the word chart is labelled "Frequent Words".
    - z.ai quota history is drawn.
    - The dashboard remembers its tab and History choices.
- **Other views**
  - **Conversation viewer and Tool Inspector:** tool rows start collapsed and toggle correctly under the views' content security policy. The Conversation viewer has a Refresh button and highlights search matches.
  - **Project Timeline:** cards expand, OpenCode sessions appear, and the range buttons match the data.
  - **Explain:** uses the complexity you pick.
  - **Error panel:** shows only the newest request, applies a fix once to the right document (including on Windows), and says why a fix failed.
  - **Plans:** stops rebuilding on every tool call, lists each Claude Code plan once, and finds plans for workspace paths with dots or spaces.
  - **Kanban:**
    - Keeps carried-over tasks.
    - Shows failed subagents.
    - Dates older timestamps.
    - **Archive All** is now **Clear Carried Over** and asks first.
  - **Mind Map:** subagent file and URL nodes open, a **Follow** toggle stops auto-panning, and the graph centres correctly.
  - **Accessibility:** clickable headers, chips and legend items work from the keyboard, and Plans status chips meet contrast.
  - **Monitoring-disabled placeholder:** shows one state at a time.
  - **Elements toggled with the `hidden` attribute** now hide in every view.
- **Commands, settings and status bar**
  - **Explain Error with AI** and **Fix Error with AI** from the editor context menu find the error at the selection instead of failing.
  - **Quick Ask:** applies its edit to the code it was asked about, asks before applying large edits, and writes plain output.
  - **Cancelling** a commit message, docs, review or PR description is quiet, with one progress notification.
  - **Status bar:**
    - The **Sidekick** item shows whether inline completions are on.
    - Each status bar item can be hidden separately and has a spoken label.
  - **Walkthrough:** steps complete, and its **Add Knowledge Note** link works.
  - **Monitoring turned off:** commands that need monitoring offer **Enable Monitoring** instead of failing.
  - **Paths:**
    - The handoff pointer uses your real config folder.
    - Knowledge-note gutter icons work on Windows and in multi-root workspaces.
    - Latest Files Touched lists only openable files.
  - **Settings:**
    - Changing `sidekick.sessionProvider` offers a reload.
    - `sidekick.enableEventLog` applies at once.
    - `sidekick.claudePath` and `sidekick.sidekickCliPath` are machine-scoped.
  - **Quota warnings:** fire once per provider and window, and stay quiet after a reload.
  - **Session reports:** the CLI HTML report's filters, copy buttons and styles work inside VS Code.
  - **Other commands:**
    - **Generate Session Summary** opens the Summary tab.
    - An expired active account can sign in again from the picker.
    - **Sign In Again to Account…** and **Open Terminal as Account** are in the Command Palette.

## [0.33.1] - 2026-11-13

### Fixed

- Attaching to a long session no longer freezes the extension host. Sidekick replays the session in steps and lets VS Code and other extensions run between them. The same goes for rebuilding after a session file is replaced, and for catching up on a large burst of new output.
- The dashboard's billing block, session search and the history backfill read sessions in steps too, and usage collection takes about 40% less time with the same totals.

## [0.33.0] - 2026-11-13

### Added

- A request for a model that doesn't exist, or that the account can't use, now says the model is unavailable and to choose another one in Sidekick's model settings. No retry is offered, since the same request would fail again.

### Fixed

- Codex cache writes are priced at the model's cache-write rate (GPT-6.x: 1.25× input) instead of as ordinary input on the dashboard. Sessions recorded so far report no cache writes, so existing totals don't change.
- Cache writes on OpenAI-family models whose price list has no write rate (for example in OpenCode sessions) are priced at the input rate instead of $0.
- A Codex error newer than Sidekick's list keeps its HTTP status, so it is diagnosed by that status: a 503 now offers a retry and a 401 asks you to sign in, instead of an unknown failure.

## [0.32.2] - 2026-11-11

### Fixed

- The dashboard's **Failing Tools** card counts each session once. The monitor ends a session again each time it switches back to it and whenever a window closes, and each end added another error-history record, so failures were counted several times (about 4× on real data). Older history is counted once per session too.
- Closing or reloading a window no longer leaves `*.tmp` files in the config folder: the extension finishes the session's history writes before it shuts down (up to 3 seconds), and leftovers older than a day are removed.

## [0.32.1] - 2026-11-11

### Fixed

- The dashboard's billing block no longer bills a Codex token count that spans several calls at long-context rates. Rollouts whose token counts carry only the running total (mostly older ones) could pass 272K tokens on GPT-5.4 and later across several calls; only one call's prompt selects a tier now. The usage cache moves to version 4, so each session is read once after upgrading.

## [0.32.0] - 2026-11-11

### Added

- **Activity Map view.** A new view next to the Mind Map draws what the agent is doing: every tool call pulses from the agent to one of eleven stations (you, model, memory, files, shell, network, browser, agents, skills, hooks, plan), with the context window as a ring, faults until your next prompt, orbiting subagents, the agent's route, and marks for answers, model switches and compactions. It follows the current session live, including what was read before VS Code started, for Claude Code, Codex and OpenCode.
  - **Open Activity Map** opens it large in an editor tab with insights (each station's calls, busy time, errors, denials and context weight; retry streaks and edit ↔ test loops) and a replay bar: play and pause, 1×/10×/60×, a scrubber with prompt, fault, compaction and model-switch markers, and **Live**. With no live session, it offers a recent session to replay.
  - Hover a station for its numbers and top labels; click it to filter the feed and highlight it.
  - **Export Activity Map…** saves the map as SVG or the session's activity as JSON.
  - Settings: `sidekick.activityMap.motion` (follows VS Code's reduce-motion setting by default), `layout`, `coreName`, `labels` (`names` by default; `descriptive` adds the agent's own short descriptions, also to exports), `memory` and `stationOverrides`.
- The HTML session report includes the activity map, a station table and the detected patterns.
- Claude Fable 5.2 and the Mythos models are labelled and priced; a literal `fable` model setting selects Claude Fable 5.2 on the Claude API.
- Long prompts are priced at their long-context rates (GPT-5.4 and later above 272K tokens, Claude Haiku 5.5 above 100K), per request, in the dashboard's cost rows.

### Changed

- **Tier defaults:** `fast` is Claude Haiku 5.5 and `balanced` Claude Sonnet 5.5 on the Claude API and OpenCode; Codex `balanced` is GPT-6.1 Sol. Each request gets per-model thinking and effort settings so inline completions and commit messages stay fast (thinking off where the model allows it, low effort otherwise); review and transform use medium effort. Codex inference passes `model_reasoning_effort`, and Claude Max uses the Agent SDK's effort option.
- GPT-5.6, GPT-6 and GPT-6.1 context gauges use the models' 922K maximum input.
- The session checkpoint moves to revision 6 and now carries the activity log, so each session replays once after upgrading.
- Claude Code hook outcomes and pushed memory are read from session logs for the map; they do not appear in the timeline, event stream or message counts.
- Claude Agent SDK 0.2.141 and OpenCode SDK 1.19.5.

### Fixed

- Claude Fable 5.2 costs used Fable 5 rates; dotted Claude Opus 4.x and Sonnet 4.6 ids showed a 200K context window.
- A Claude API request the model refused returned an empty completion; the refusal is now reported.

### Security

- `dompurify` 3.4.17 (XSS advisories in HTML sanitizing for webviews).

## [0.31.0] - 2026-11-06

### Fixed

- The dashboard billing block no longer goes stale while an active session keeps writing; it could miss usage appended since the session's directory last changed.
- Codex flex-capacity and policy-capacity failures now offer **Retry**, and hitting Codex's approval-denial limit shows the review-policy message without Retry.

### Changed

- The Codex inference client reads `codex exec` output through the shared headless parser; behaviour is unchanged.
- Codex turn-lifecycle events are treated as bookkeeping: they do not change message counts, the timeline or the conversation view.
- The extension bundle is about 145 KB smaller: the shared schemas import Zod as a namespace, so its locales are no longer bundled (about 205 KB), partly offset by this release's additions.

## [0.30.3] - 2026-11-05

### Fixed

- The dashboard quota card no longer shows the monthly spend limit as the usage-credit amount. The `Extra usage: $0.00 of $40.00 used` note is replaced by `Usage credits: $100.00 available` (the prepaid balance) and `Spend limit: $0.00 of $40.00 used this month`.

## [0.30.2] - 2026-11-03

### Fixed

- Codex child-rollout tool origins retain their workspace when embedded ancestor metadata is present, and metadata headers larger than 256 KiB no longer hide sessions or parent links (#20).
- Codex completed-item IDs now resolve to their session and prompt, with optional enclosing-call metadata when matching turn and call boundaries establish the relationship (#19).

## [0.30.1] - 2026-11-02

### Added

- **Update notification.** The extension announces a newer version of itself 30 seconds after startup and then twice a day, with **Update** (installs it, then offers a window reload), **Release Notes**, and **Skip This Version**. It asks the registry the editor installs from: the Visual Studio Marketplace in VS Code, Open VSX in Cursor, VSCodium, Windsurf and other forks. The state is shared across windows, so a version is announced at most every 12 hours, and a failed check waits 12 hours before retrying.
- **Sidekick: Check for Updates** checks on demand, reports when you are up to date, and works with the automatic check turned off.
- **`sidekick.updateCheck.enabled`** (default `true`) turns the automatic check off.

## [0.30.0] - 2026-11-01

### Added

- **Codex subagents in the Subagents view.** Children started with `spawn_agent` appear with their nickname or task name, nested by depth, and open their rollout on click. They are followed from launch to completion, including follow-up tasks, interrupts and failed spawns, and show on the task board.
- **Agents that never report are settled.** Stop markers, post-compaction task status and the subagent's meta file settle background agents that never got a completion notification. An agent whose transcript ended cleanly and stayed quiet for 2 minutes shows "finished (no report)", and one in a session idle for more than 6 hours shows "ended"; both go back to running if the agent writes again. The view rechecks every 15 seconds while an agent is unresolved, and task-board agent cards show the same state.
- **`auto` and `dontAsk` permission modes** have their own status-bar icon and tooltip label.
- **Compressed Codex sessions** (`.jsonl.zst`) are read when VS Code's runtime has Node's built-in zstd; otherwise they are skipped as before.

### Fixed

- **Session files rewritten or replaced while monitored** are replayed from the start instead of being read from the old position, and the dashboard and event stream no longer count the replay twice.
- **Auto permission mode** no longer leaves the status bar showing the previous mode.
- **Codex subagent statistics** count only the child's own work, and session following no longer switches to a subagent's rollout.
- Saved session snapshots replay once after upgrading.

## [0.29.1] - 2026-11-01

### Fixed

- **The Subagents view works with current Claude Code.** Claude Code renamed its subagent tool from `Task` to `Agent`, so spawns were missed. The view now shows one row per spawn, with no `live-worker` placeholders or duplicate rows. Background agents stay running until Claude Code reports them finished, failed, killed or stopped, and clicking a row opens its transcript from the session's `subagents/` folder.
- **Mind map and task board** recognize `Agent` spawns and refresh when a background agent finishes; agent notifications appear in the timeline as a short entry instead of raw XML.
- **Sessions in Claude Code's `auto` permission mode keep their user lines.** Prompts, tool results and notifications on those lines were dropped.
- **Session resume after a reload is verified.** A saved snapshot is used only when the session file is the same file with the same opening content, a response split across the snapshot point is counted once, and a foreground subagent running at the snapshot completes afterwards. Existing snapshots replay once after upgrading.
- Model ids such as `constructor` no longer produce a nonsense price or context window.

### Added

- **Retry for more commands.** Generate Commit Message, Review My Changes, Generate PR Description, Generate Documentation and Quick Ask (Inline Chat) offer Retry, with the provider's suggested wait, when the failure is retryable. A retried PR description reuses the base branch it already chose.

## [0.29.0] - 2026-11-01

### Fixed

- **Codex reasoning is no longer priced twice.** Codex output tokens already include reasoning, but the dashboard's cost calculation added the reasoning tokens again at the output rate. One sample turn was $0.00964 before and is $0.00664 now. Every cost path uses one normalized calculation, so the live dashboard total and the rebuilt and summary totals agree.
- **Unpriced costs no longer read `$0.0000`.** The dashboard shows `—` when nothing was priced and `(partial)` when some calls had no price, with an "N model(s) unpriced" note. This covers the cost metric, model list, summary, history and billing block. The session narrative is told when costs are unknown.
- **OpenCode costs on the OpenAI provider are no longer under-counted.** Cached input was subtracted twice and reasoning was never billed.
- The conversation view escapes the model tag it shows.

### Added

- **Custom model pricing.** `sidekick.customModelPricing` sets per-model prices in USD per million tokens, for local models or negotiated rates. By default they win over the catalogs; `sidekick.customModelPricingOnlyIfMissing` makes them fill gaps only. Changes apply immediately.
- **Pricing basis.** The dashboard Health tab and `Sidekick: Run Doctor` show which catalog priced your costs: source, age, entry count, custom entries and digest.
- **Codex errors.** Codex structured errors are diagnosed, and the code-transform error notification offers Retry only when the failure is retryable, with the wait the provider asked for. Codex readiness also checks `codex login status`.
- **Tool Inspector** shows the raw tool name and MCP server and hides internal `_sidekick*` keys, which no longer count toward token attribution.
- **Model labels and rows.** Labels keep GPT tier variants (for example "GPT-6.1 Sol"), and model rows merge spellings of one model.

### Changed

- **Webview helpers.** The dashboard webview imports the shared quota, token-label and trend helpers instead of keeping copies.
- **Snapshots.** Older dashboard snapshots are replayed once after upgrading.

## [0.28.3] - 2026-10-31

### Fixed

- **Claude Ultra no longer shows a fake 5-hour gauge.** Anthropic renamed Max 20x to Ultra on 2026-10-30 and removed its 5-hour session limit. The dashboard drew that missing window as a 0% gauge with no reset. It now hides the 5-hour gauge, shows "No 5-hour limit on Ultra", and five-hour quota alerts stay quiet. The Billing block card's official status-line line shows the weekly window (`7d N% used · resets in … · no 5-hour limit`) instead of `5h 0% used`.
- **Cached Claude quota no longer freezes** at the last sample taken before a 5-hour window disappeared or reset, so the dashboard's first paint, `state.json`, and auto-switch see current numbers.
- **Codex windows are named by their length** (`5-Hour`, `Weekly`) instead of `Primary` / `Secondary`, and a missing second window is hidden.

### Added

- The quota section names your Claude plan (Pro, Max, or Ultra) in its tooltip. Extra meters the usage endpoint reports (such as the weekly Fable cap) appear as rows under the gauges, along with your extra-usage (usage credit) spend.

## [0.28.2] - 2026-10-30

### Fixed

- Bundle sidekick-shared 0.28.2 so costs and context gauges work offline for GPT-6.1 and current Claude, Gemini, DeepSeek, and GLM coding models, including corrected Sonnet 5.5 cache reads and DeepSeek context limits.

## [0.28.1] - 2026-10-18

### Changed

- Bundles `sidekick-shared` 0.28.1 (the test credential guard keeps `promisify(execFile)` returning `{ stdout, stderr }`); no extension-visible changes.

## [0.28.0] - 2026-10-18

### Fixed

- **Sessions under a custom Claude home are monitored** (bundled `sidekick-shared`). With `CLAUDE_CONFIG_DIR` set, the session monitor, dashboard, usage, and plan board read the sessions and plans Claude Code writes under that home instead of only `~/.claude`. Plan-mode Write and Edit calls to plan files there are recognized, and the discovery-mode tip names the directory actually searched.
- **Archived Codex sessions stay visible** (bundled `sidekick-shared`): sessions Codex moved to `archived_sessions/` are listed, found, and counted in usage.
- **Long-running session watching stays bounded** (bundled `sidekick-shared`): a large session backlog is read in chunks, a pathological line over 16 MiB is skipped, and a session file that is truncated, rewritten, or replaced is re-read from the start with its token de-duplication reset.

### Changed

- The extension bundle is about 230 KB smaller: it now bundles `sidekick-shared` from its tree-shakable ES-module build.

## [0.27.6] - 2026-09-26

### Fixed

- **Claude logins are no longer invalidated by Sidekick** (bundled `sidekick-shared`). Claude Code rotates the refresh token on every refresh, so every usable copy of a login but one dies with "Not logged in · Please run /login"; Sidekick now keeps exactly one.
  - Keychain writes larger than about 4 KB (several MCP servers with OAuth tokens) are no longer truncated into an unreadable credential, and every write is read back before it counts.
  - The live account no longer keeps a second usable copy in its profile directory; a leftover copy is removed on the next sync (and installed first when it is newer than live).
  - Switches save the outgoing login first, hold Claude Code's refresh lock, never overwrite a newer login, and keep the live MCP server tokens. Keep-alive never refreshes a copy of a live login.
  - **Open Terminal as Account** for the live account uses the normal Claude home.
  - An account sign-in that is cancelled, times out, or is interrupted by closing the window now closes its terminal and removes the temporary login home and its Keychain item.
- **Codex logins get the same protection** (bundled `sidekick-shared`): switches, including automatic ones, use verified private backups and wait until Codex CLI, app, and IDE sessions are closed; **Open Terminal as Account** for the live Codex account uses the normal home; keep-alive refreshes through `codex app-server`; and Codex sign-in terminals close before finalization, with temporary homes discarded on success, failure, cancellation, and timeout.

## [0.27.5] - 2026-09-23

### Changed

- Bundles `sidekick-shared` 0.27.5 (new `collectSessionPromptHistory()`, which returns human prompts grouped by session); no extension-visible changes.

## [0.27.4] - 2026-09-23

### Changed

- Bundles `sidekick-shared` 0.27.4 (new `sidekick-shared/node` exports and an optional abort signal for `collectUsageEvents()`); no extension-visible changes.

## [0.27.3] - 2026-09-23

### Fixed

- Session token totals and cost no longer double-count Claude Code split lines or repeated Codex `token_count` events (via `sidekick-shared` 0.27.3). Model rows count one call per response.
- The Subagents tree shows each subagent's cache-inclusive total instead of input + output counted per split line, and Codex spawned subagents are found again.
- The status-bar tooltip lists every token bucket so the parts add up to the total, and session analysis and the project timeline use cache-inclusive totals.

### Added

- The dashboard's Tokens metric shows "Session total (incl. subagents)" with the main thread's breakdown and the subagents' total; subagent transcripts are rescanned at most every 15 s. The HTML session report includes subagents too, and `state.json` gets `context.totalTokens`.

### Changed

- History recorded before 0.27.3 keeps its stored totals; new sessions are counted with the corrected rules.

## [0.27.2] - 2026-09-22

### Changed

- Bundles `sidekick-shared` 0.27.2 (streamed, resumable prompt history); no extension-visible changes.

## [0.27.1] - 2026-09-22

### Changed

- Bundles `sidekick-shared` 0.27.1 (prompt-history late answer metadata); no extension-visible changes.

## [0.27.0] - 2026-09-22

### Changed

- The `powerful` tier (code transforms and any setting set to `powerful` or `opus`) now resolves to Claude Opus 5.5 (`claude-opus-5-5`) on the Claude API, `anthropic/claude-opus-5-5` on OpenCode, and GPT-6 Astra (`gpt-6-astra`) on Codex. Claude Max still passes `opus` to the Claude CLI.
- Codex `fast` and `balanced` tiers resolve to GPT-6 Luna (`gpt-6-luna`) and GPT-6 Sol (`gpt-6-sol`) instead of GPT-5.6 Luna and Terra. They need a Codex CLI that offers the GPT-6 models; with an older CLI, set a literal `gpt-5.6-*` model ID.

### Fixed

- Dashboard model labels keep the minor version of dashed model IDs: `claude-opus-5-5` shows as "Opus 5.5" and `claude-fable-5-1` as "Fable 5.1" instead of "Opus 5" / "Fable 5". Date suffixes are still ignored.
- Cost estimates for Claude Opus 5.5 sessions use its own rates instead of Opus 5's.

## [0.26.6] - 2026-09-16

### Added

- **Accounts** view in the Agent Hub sidebar: every saved Claude Code and Codex account grouped by provider with label, email, plan, and credential health; inline actions to switch, sign in again, or open a terminal as that account; title actions to add, refresh, and undo.
- An always-visible status bar account badge coloured by credential health, opening a grouped quick pick (`Ctrl+K Ctrl+Shift+A`) with **Add account…**, **Open terminal as account…**, **Sign in again…**, and **Undo last switch**.
- One consolidated switch notification (`Switched to <label> ✓`) with **Undo**, **Details**, and, when the Claude Code extension is active, **Reload Window**; warnings about running apps that keep the previous login are folded into it and **Details** writes the full list to the output channel.
- **Open Terminal as Account** runs `claude` / `codex` in an isolated profile without changing the live login; **Sign In Again** re-authenticates an expired saved account in place; **Register Current Login** saves the account you are signed in to now.
- `sidekick.accounts.keepAlive` (default off) refreshes inactive saved accounts through the official CLIs after activation and every six hours; a walkthrough step introduces accounts.

### Fixed

- The startup "Registered <email> from your current login" notice uses the report from the startup sync instead of running a second sync (which could never see a newly registered login and cost an extra Keychain read on macOS).
- Keep-alive refreshes now re-render the Accounts view and status bar badge, so an account refreshed from `expiring` to `fresh` no longer keeps its stale state until an unrelated account event.
- The sign-in terminal quotes its command for the terminal's actual default shell on Windows (PowerShell, cmd.exe, or Git Bash) instead of always emitting PowerShell syntax; in-flight sign-ins settle as cancelled when the extension deactivates instead of leaving the progress notification open.
- **Open Terminal as Account** shows one warning toast instead of one per warning.

### Changed

- Logins made natively with `claude auth login` / `codex login` are registered automatically under their email; a switch is verified against the live credential store, refuses expired or missing credentials with a sign-in hint, and is undoable. Account commands no longer depend on the inference provider setting, and the login terminal runner is shared by every provider. The previous account commands remain as legacy aliases.

## [0.26.5] - 2026-09-15

### Fixed

- The high-token-usage warning fires once when a session's cache-inclusive total first crosses `sidekick.notifications.tokenThreshold`; later multiples warn at most every 30 minutes, and a new session starts from its own first crossing. The default threshold is now 5,000,000: totals have included cache reads since 0.26.0, so the previous 500,000 default warned within a step or two in most sessions.

### Changed

- Session discovery reconciles each watched-file event with one stat and re-walks the session directory only for unknown paths, catch-up polls, and the initial pass.

## [0.26.4] - 2026-09-09

### Fixed

- Terminal inference failures distinguish refresh-token rejection from expired conversations and recognize expired-login and reauthentication messages with guidance appropriate to the known credential kind.
- Policy-denial messages, including HTTP 403 responses, direct users to review execution permissions.

## [0.26.3] - 2026-09-09

### Added

- Public service-status cards show unavailable and partial evidence, multiple incidents with component associations, and separate check/provider-update timestamps. Status rendering now lives in a typed webview module.

### Fixed

- API connection checks preserve service and network errors instead of labeling every failure as rejected credentials. Local CLI readiness is distinguished from authenticated request success.
- Terminal inference failures use shared provider diagnoses with extension-specific guidance while preserving cancellation and timeout behavior. Codex reconnect items continue to permit successful completion.
- Status polling coalesces checks and cancels outstanding requests when the dashboard stops polling.

## [0.26.2] - 2026-09-06

### Fixed

- OpenCode dashboards replay history instead of restoring timestamp-only snapshots, preventing duplicate token totals on reopen.
- Stop and resume keep the same monitor, provider, custom folder, and event subscriptions; cancelled inline requests abort inference and dispose cancellation listeners.
- Cross-session search uses shared provider discovery, includes database-only sessions, and opens results in the conversation viewer.
- Dashboard snapshots use the current aggregation schema and validate their consumer format and checkpoint revision.

### Changed

- Empty, unavailable, and paused dashboards show the provider and session location with Refresh, Browse, Run Doctor, and Resume actions.
- Native session buttons and section toggles, arrow/Home/End tab navigation, and focus preservation make the dashboard usable by keyboard.
- Health diagnostics prioritize the selected session provider.

## [0.26.1] - 2026-09-05

### Changed

- Codex inference defaults use GPT-5.6 Luna for fast features, Terra for balanced features, and Sol for powerful features. Anthropic tiers retain Haiku 4.5, Sonnet 5, and Opus 5; Fable 5.1 and GPT-6 Astra remain explicit model choices.

### Fixed

- Shared pricing and context metadata verified on 2026-09-05 corrects fallback estimates for Fable 5.1, GPT-6 Astra, GPT-5.6, and GPT-5.4 mini/nano while preserving provider-reported context limits.
- Shared Codex quota failure descriptions identify Codex instead of Claude or Anthropic.

## [0.26.0] - 2026-09-05

### Added

- Quota threshold alerts: `sidekick.notifications.triggers.quota-threshold` (default on) warns when the five-hour window crosses `sidekick.notifications.quotaFiveHourThresholds` (default 80 and 95) or the seven-day window crosses `sidekick.notifications.quotaSevenDayThresholds` (default 90). Alerts fire once per threshold per reset window, name the reset time, and escalate the highest threshold to an error; they respect Snooze and Mute like the other triggers
- A **Billing block** card beneath the quota gauges shows the five-hour block that is open right now, computed from session logs (window, elapsed and remaining time, cache-inclusive tokens, cost, burn rate, projected end-of-block tokens and cost), labelled a local estimate, with the official status-line sample beneath it when one has been persisted; it recomputes at most once a minute while the view is visible
- The dashboard writes the public `state.json` (account, quota with freshness, context usage, session cost, active billing block) on quota updates and billing-block ticks, only when the content changed
- History tab depth: **Today** shows hourly buckets instead of one bar; a **Series** select stacks the chart by model or by tool (tool series plot calls); a **Project** select filters to one workspace over the last 500 session records; a dashed previous-period line (yesterday, the prior seven days, or the previous month) overlays the chart and the summary tiles show the change versus it. `requestHistoricalData` accepts `series` and `project`, and `HistoricalSummary` carries `series`, `seriesKeys`, `projects`, `project`, `previousPeriod`, and per-point `breakdown`
- A **Health** tab in the dashboard: the shared doctor report (status banner, checks with repair hints, deprecated settings), diagnostics the session providers emit when probed for the workspace, and a failing-tools table over the last 7 and 30 days with a trend arrow; `Sidekick: Doctor` keeps its Output-channel report and now also focuses the tab

### Changed

- Dashboard totals, per-model rows, burn rate, the history chart, the status bar, the session summary, imported history, and the `tokenThreshold` notification all count every billed bucket (input, output, cache writes, cache reads) through the shared `summarizeTokens()` vocabulary, so the status bar and the dashboard no longer disagree on the same session. `sidekick.notifications.tokenThreshold` now compares against that cache-inclusive total
- The D3 vendor bundle only includes the modules the mind map uses (611 KB → 133 KB) and Chart.js registers only the controllers the dashboard uses; the stale `out/webview/dashboard.js` (687 KB) is excluded from the package and `vscode:prepublish` cleans `out/` before building
- The dashboard's first quota paint goes through the shared `resolveQuota()` path: a status-line, session, or API sample younger than five minutes is shown immediately, Codex falls through session logs before the API instead of starting with an API call, and an older sample is labelled with its age while the poller fetches live data
- The project timeline's per-session token total counts every billed bucket through `summarizeTokens()` (it summed input and output only) and its cost reads the shared `costUsd`
- The first-activation history import (and **Sidekick: Import Historical Data**) reads Codex and OpenCode sessions as well as Claude Code through the shared importer, records provider, project, per-model cost, and tool usage on each session (Claude sessions used to import with `provider: 'unknown'` and no tool usage), and applies summaries with the same store mutation `sidekick import` uses
- The HTML report's transcript is read through the provider's canonical reader (flushed, so a trailing line counts) for every provider instead of a Claude-only file parse
- Codex session discovery and the session folder picker use the shared capped rollout walker and bounded cwd cache instead of re-reading the first line of every rollout on each refresh
- Activation no longer waits for account seeding or for the built-in git extension: both run in the background, account surfaces refresh when seeding settles, and the commit-message, review, and PR-description commands wait for git readiness before deciding whether git is available
- The mind map, plan board, and project timeline views are constructed on first show (`registerLazyWebviewView`); the dashboard and task board stay eager because they persist decisions, summaries, and tasks without a view
- The timeline, task board, and plan board views drop their webview reference on dispose and skip building or posting state while hidden; they refresh when shown again
- Dashboard messaging is coalesced: token-usage, timeline, and tool-analytics handlers mark a message kind dirty and one 250 ms trailing flush posts each kind once, so a burst of events costs one post per kind instead of one per event; the task board rebuilds once per 250 ms burst of tool calls
- The `updateStats` payload no longer carries the timeline (the webview never read it there; it travels only through `updateTimeline`), and resolving the dashboard view no longer walks the session corpus synchronously: the session list arrives through `updateSessionList` after `webviewReady`
- `SessionMonitor.getStatsView()` returns a read-only view of the live statistics without copying the collections; the dashboard's per-event senders, the status bar, notification checks, the mind map, and the task board use it, while `getStats()` remains the snapshot for callers that retain data
- The dashboard webview script is now an esbuild bundle (`out/webview/dashboard.js`, from `src/webview/dashboard/`) instead of a 3,500-line inline template literal: the document is rendered by `renderDashboardHtml()` (markup) and `dashboardStyles.ts` (CSS), the extension hands over its initial data through a `<script type="application/json">` block, and the document contains no inline executable script. The moved script stays untyped in `legacy.ts` for now; new webview features go in typed modules beside it

### Fixed

- `state.json` files each quota sample under the provider that produced it and keeps the latest Claude and Codex samples side by side; `QuotaService` stamps its samples `claude-code`. A Codex session with Claude credentials used to alternate Claude and Codex figures under the `codex` key
- History tab drill-downs keep the project and series filter and carry the project list, so a filtered day or month no longer shows cross-workspace totals and the Project select no longer resets (and silently drops the filter on the next range click) while drilled down
- The History chart applies its alpha to hex theme colours as well as `rgb()` values

## [0.25.0] - 2026-08-18

### Changed

- The extension advances in lockstep with `sidekick-shared` 0.25.0 and retains its existing extension commands and settings

## [0.24.5] - 2026-08-18

### Changed

- The extension's stores — tasks, decisions, knowledge notes, plans, notifications, historical data, handoffs, event logs — resolve their root through the same `getConfigDir()` seam as the CLI, so `SIDEKICK_CONFIG_DIR` now relocates the extension and the CLI together. Users who already export it for the CLI will see the extension read and write that root after upgrading; without the variable nothing moves

### Fixed

- The account login poll probed the codex CLI with synchronous child processes on the extension host thread, freezing the editor for up to 4s per tick, and account saves, switches, and finalizes blocked the same way. Polling is now single-flight and async, all account operations await the shared async variants, and a login finalize that resolves during deactivation no longer touches the disposed account service or status bar
- Repeated account logins accumulated dead close-terminal disposables in the extension's subscription list; live polls now deregister themselves
- The deactivation store flush went straight to disk with no lock, so it could clobber a concurrent CLI capture; it now goes through the locked sync writer and skips the flush rather than overwrite. When an async save is already in flight at dispose time the sync flush is skipped entirely — waiting synchronously would park the event loop on the very lock that save holds, freezing shutdown and then losing the data anyway
- `SessionMonitor` dropped two unused session-listing methods that read entire session directories unbounded

## [0.24.4] - 2026-07-25

### Fixed

- Every Chart.js axis, gridline, and legend in the dashboard was hardcoded to dark-theme greys (`#888`, `#ccc`, `rgba(100,100,100,0.15)`), leaving charts low-contrast to illegible on every light theme. The history chart had the mirror problem: it set no tick color at all and inherited Chart.js's light-biased default. All chart chrome now resolves from `--vscode-charts-*`, with the previous values kept as fallbacks, and charts re-resolve and redraw when the color theme changes
- The context-attribution palette was a One Dark set declared in three places, one of which was already dead. Mind-map node colors were hardcoded too, and set with an SVG presentation attribute that cannot resolve theme variables — they now use a CSS `fill` property, which can. `url` and the three plan-step complexity tints are mixed away from the plain chart colors so they stay distinct from `plan`, `command`, `TODO`, and `tool`, and the palette's distinctness test now compares resolved expressions — a `var()` fallback that never applies had made two identical colors look different
- The mind-map legend listed ten of the twelve node types. It is generated from the same map the graph reads, and each row carries its node type in `data-node-type`, so hover-to-highlight and click-to-lock read the type off the row rather than mapping DOM position through a second, separately maintained list
- Quick Ask created a new output channel on every invocation and never disposed it, so every long answer and every suggested-code preview left a permanent duplicate entry in the Output dropdown
- With `sidekick.enableSessionMonitoring` disabled, the Agent Hub container still showed nine views whose providers were never registered: trees spun forever and webviews stayed blank. The eight secondary views are now hidden in that state, and the dashboard hosts a placeholder that can turn monitoring back on
- Changing `sidekick.enableSessionMonitoring` appeared to do nothing, because the setting is read once at activation. It now offers a reload
- The Confirm action on a knowledge note appeared on every note, including already-confirmed ones: its `when` clause compared `viewItem` against a context value the extension never set, making the condition tautological
- The Subagents tree set context values that no menu entry matched, promising a right-click menu that did not exist
- Nine commands are registered only inside the monitoring branch but are contributed to the Command Palette unconditionally — `importHistoricalData`, `openConversation`, `searchSessions`, `openToolInspector`, `generateSessionSummary`, `addKnowledgeNote`, `injectKnowledgeNotes`, `setupHandoff`, and `openExternalHandoff`. With monitoring off, invoking any of them — or Add Knowledge Note in the editor context menu, or the walkthrough's command link — raised `command not found`. The disabled branch now registers a fallback for each that names the setting to change. This predates the view gating by many releases
- `sidekick.knowledgeNotes` is revealed by `sidekick.monitoringActive`, but `KnowledgeNoteService` requires a workspace folder, so a folderless window contributed the view with no data provider and it sat on a loading spinner. It now registers an empty provider instead
- Uncaught webview errors were written into the session list as "JS Error: ..." and "Init error: ...", rendering developer diagnostics as product copy. They now go to the extension log
- Failing to open a conversation produced "Failed to open conversation: Error: ENOENT..." by interpolating a raw error into the toast
- The pricing-catalog cache resolved a hardcoded `~/.config/sidekick`, the only one of the extension's four config-root resolutions without the `%APPDATA%` branch on Windows. Windows users got a cache at `%USERPROFILE%\.config\sidekick` while the CLI used `%APPDATA%\sidekick`, so each refetched the LiteLLM catalog on its own 24-hour TTL. It now falls through to the shared config directory
- The first-activation historical import opened a notification-level progress bar and always ended with a toast, so a fresh install could be greeted with "No historical session data found". It now runs quietly and reports only what it imported

### Changed

- The eight secondary Agent Hub views default to collapsed and carry a contextual title. `visibility` is a first-run default — VS Code persists per-user view layout, so existing users keep their current arrangement until they reset it; new installs and new machines get the collapsed default
- The dashboard and mind map retain their webview context when hidden. Collapsing the dashboard previously destroyed seven Chart.js instances and all client state, and re-expanding rebuilt a ~7,000-line document and re-read `CHANGELOG.md` from disk; the mind map lost its converged force-directed layout. The other three sidebar webviews are cheap to rebuild and are not retained
- The changelog read behind the version badge is cached for the process lifetime

## [0.24.3] - 2026-07-24

### Fixed

- Claude Sonnet 5 cost estimates ran 50% high — it was billed at $3/$15 rather than its actual $2/$10. Sonnet 5 is what the `balanced` tier resolves to on both the Claude API and OpenCode providers, so this affected most estimates shown before the pricing catalog was fetched
- Cost estimates for GPT-5.6 Luna ran about 5× high before the pricing catalog was fetched: with no rate of its own, it borrowed GPT-5.6 Sol's $5/$30 instead of its published $1/$6. GPT-5.5 Pro, GPT-5.4 Pro, and GPT-5.4 Nano were wrong for the same reason and now carry their published rates
- Twelve more models were priced from a similar model's rate instead of their own. The mini and nano tiers looked far too expensive — GPT-5 Nano was 25× high and GPT-4.1 Nano 20× — while the pro and deep-research tiers looked far too cheap, with GPT-5 Pro, GPT-5.2 Pro, o1-pro, o3-pro, and o3-deep-research all reporting their base model's rate
- GPT-5.3 Codex and o1-mini used outdated rates ($1.75/$14 and $1.10/$4.40 are current)
- GPT-5.6 Luna reports its 1,050,000-token context window explicitly; the window Codex reports for your account tier still takes precedence

## [0.24.2] - 2026-07-24

### Added

- Context windows previously reported by a provider are loaded at activation and applied to historical and static views, so a Codex session shows the window its account tier actually gets instead of the model's published maximum
- `sidekick.pricing.hydrateFromLiteLLM` now keeps context windows current too, not just prices. The activation log reports both counts

### Changed

- Inference tier defaults point at current models — `claude-sonnet-5` (balanced) and `claude-opus-5` (powerful) for the Claude API and OpenCode, `gpt-5.6-sol` for Codex, `gpt-5.4-mini` for the Codex fast tier. The Claude Max `sonnet`/`opus` aliases resolve to Sonnet 5 and Opus 5

### Fixed

- The context gauge read roughly eight times fuller than reality on Claude Sonnet 4.7, which resolved to a 128K window against its real 1M. Sonnet 4 was affected by the same cause
- The dashboard peak-hours banner spans the full width below the gauge row instead of collapsing into a narrow column that wrapped one word per line. It inherited `flex: 1` — a zero flex-basis — as a gauge-row item, so it only received whatever space the context and quota gauges left over

## [0.24.1] - 2026-07-22

### Changed

- Session reads inherit the shared transcript provenance surface: entrypoint, meta/sidechain flags, original roles, cwd, and git branch flow through Codex and Claude Code session parsing

## [0.24.0] - 2026-07-22

### Changed

- Diff/context token estimates use the shared `sidekick-fallback-v1` heuristic, and session aggregation consumes provider-normalized cache/reasoning totals
- A provider-reported $0 session cost now displays as $0 rather than a catalog estimate

## [0.23.1] - 2026-07-21

### Security

- Git operations spawn `git` without a shell, so branch names and paths are never shell-interpreted, and dashboard timeline expansion preserves HTML escaping

### Fixed

- **2026-07 review backlog (extension portion)**: historical session totals no longer double-count into all-time buckets on restart, session monitor and watcher lifecycles are hardened, and provider status, quota, and persistence services received crash and correctness fixes
- Session monitoring now accepts message-less summary/bookkeeping events from the shared observed-session pipeline without dropping unresolved user requests

### Changed

- The legacy dashboard webview bundle (dead code never loaded by a `<script>` tag) was deleted; the dashboard script is generated inline by `DashboardViewProvider`
- Historical data types and provider detection now delegate to `sidekick-shared` instead of maintaining duplicate copies

## [0.23.0] - 2026-07-18

### Added

- **Four-step first-run walkthrough** for live-session detection, dashboard discovery, status visibility, and first-note capture; the QuickPick command hub is generated from the extension manifest so it cannot drift
- **Claude Code status-line management** with install/uninstall commands that merge settings safely and restore the prior `statusLine` block
- **`Sidekick: Doctor`** using the same typed diagnostics as the CLI, plus external-handoff URLs through `sidekick.handoffUrlTemplate` and `Sidekick: Open External Handoff`
- Dashboard History and post-mortem views for categorized failures, beta quality trends/factors, code impact, per-model churn/cost, and compaction re-establishment estimates
- The Kanban board watches atomic task-store replacements, so terminal captures appear without an extension restart

### Changed

- The Plans board/history pipeline is enabled end to end again, with per-step timing, token, tool-call, and cost data
- Codex line-change totals prefer provider-reported additions/deletions; exact compaction deltas and provenance flow into dashboard events, and heuristic compactions are counted once with observed sizes
- Project stores saved under a pre-0.23 raw slug migrate automatically to the canonical slug on activation, and clear/archive actions persist durably alongside concurrent CLI captures
- Persistence saves atomically reconcile the latest task/decision store instead of overwriting concurrent CLI changes
- Historical data advances to schema v3 with capped session records and provider/project quality/impact dimensions

## [0.22.0] - 2026-07-02

### Added

- **Actionable trigger notifications**: session-monitoring toasts now carry action buttons instead of being dead ends. Security triggers (credential file access, destructive commands, sensitive path writes) offer **Open Dashboard** and **Mute This Trigger**; noisy mid-session triggers (tool-error bursts, context compaction, agent cycling) offer **Snooze 1h** and **Mute This Trigger**; the high-token-usage warning offers **Open Dashboard** and **Snooze 1h** (it has no boolean setting to mute — adjust `sidekick.notifications.tokenThreshold` instead). Mute persists `sidekick.notifications.triggers.<id>: false` to your settings; Snooze is in-memory and clears on window reload. Snoozed fires are still recorded in notification history as throttled
- **Welcome content for empty monitoring views**: the Event Stream, Subagents, and Latest Files Touched views no longer render as blank panes when no agent session is active. Each now explains what will appear there and offers a one-click action (Open Session Dashboard / Refresh Session)
- **`Sidekick: Import Historical Session Data` in the Command Palette**: the command was registered but never contributed to the manifest, so it could previously only be triggered from the dashboard

### Changed

- **BREAKING — three default keyboard shortcuts have moved.** The old chords shadowed core VS Code defaults (Explorer view, Debug view, and inline suggest / Copilot inline chat), so those built-ins were unreachable while Sidekick was installed. The features now live on `Ctrl+K` / `Cmd+K` chords; if the old shortcuts are in your muscle memory, rebind them in Keyboard Shortcuts (search "sidekick"):

  | Command                             | Old (Win/Linux / macOS)        | New (Win/Linux / macOS)         |
  | ----------------------------------- | ------------------------------ | ------------------------------- |
  | `Sidekick: Explain Selected Code`   | `Ctrl+Shift+E` / `Cmd+Shift+E` | `Ctrl+K Ctrl+E` / `Cmd+K Cmd+E` |
  | `Sidekick: Generate Documentation`  | `Ctrl+Shift+D` / `Cmd+Shift+D` | `Ctrl+K Ctrl+G` / `Cmd+K Cmd+G` |
  | `Sidekick: Quick Ask (Inline Chat)` | `Ctrl+I` / `Cmd+I`             | `Ctrl+K Ctrl+A` / `Cmd+K Cmd+A` |

  `Ctrl/Cmd+Shift+Space` (Trigger Completion) and `Ctrl/Cmd+Shift+M` (Transform Selected Code) are unchanged; note that with a selection `Ctrl/Cmd+Shift+M` still shadows the Problems-panel toggle, and `Ctrl+Shift+Space` still shadows Trigger Parameter Hints on Windows/Linux

- **Command Palette hygiene**: every command now declares the `Sidekick` category, so palette labels render as `Sidekick: <title>` and all commands still match a "sidekick" search. The five Explain Code and five Explain Error complexity levels now have distinct titles (`Explain Code: ELI5` vs `Explain Error: ELI5`, etc.) instead of five duplicated pairs. Sixteen context-only or argument-only commands (the ten explain-level variants, `Explain Error with AI`, `Fix Error with AI`, `Set Session Provider`, and the knowledge-note Edit/Delete/Confirm actions) are hidden from the palette because they require arguments or a tree-item/editor context and would error when invoked bare; they remain available from their context menus, code actions, and the dashboard

### Deprecated

- **`sidekick.zai.tier`**: now marked with a deprecation message in the Settings UI. Authoritative z.ai quota is read directly from z.ai's quota API; the setting has no effect and is kept only so previously stored values remain valid

## [0.21.6] - 2026-07-02

### Added

- **Dashboard Codex reset credits**: The Codex "Rate Limits" tile now shows a reset-credits panel — the number of available reset grants and each one's expiration. To populate it, the dashboard resolves Codex quota API-first (falling back to local rollouts and the cached snapshot on any error), and preserves the last API-fetched credits across session-sourced snapshot writes

### Changed

- **Bundled `sidekick-shared` 0.21.6**: Picks up `fetchCodexResetCreditsFromApi()` and the reset-credits snapshot on Codex quota state

## [0.21.5] - 2026-06-30

### Fixed

- **Dashboard Codex tile and status bar show the true plan quota**: Through the bundled `sidekick-shared` update, the Codex rate-limit tile, status bar, and Codex session provider now surface the aggregate plan quota (`limit_id` `codex`) instead of being masked by a trailing per-model family (e.g. `codex_bengalfox`) reporting 0%
- **Bundled `sidekick-shared` 0.21.5**: Picks up the aggregate Codex rate-limit selection

## [0.21.4] - 2026-06-30

### Fixed

- **Active account tracks the live login**: The Claude status bar, dashboard Codex tile, account status, and Codex session provider now follow the live logged-in account and self-heal the saved active pointer, so an external `claude /login` / `codex login` is detected as a change
- **Bundled `sidekick-shared` 0.21.4**: Picks up the live-first active-account resolvers

## [0.21.3] - 2026-06-23

### Fixed

- **Compact provider-outage status**: The dashboard's provider-status card is now rendered through a dedicated, testable display model (`providerStatusDisplay`) — severity, title, summary, an "N affected" component count, and an `http(s)`-validated incident link — instead of building markup from raw provider-status state. Incident text and links from the upstream status page are now inserted via `textContent` / `createElement` rather than `innerHTML`, removing an HTML-injection vector
- **Bundled `sidekick-shared` 0.21.3**: Picks up the quota projection helpers and the bounded synchronous CLI probes

### Security

- **npm audit**: Bumped `dompurify` to `^3.4.11` (the webview HTML sanitizer) and the `esbuild` (`^0.28.1`) and `vitest` (`^4.1.9`) dev dependencies to clear reported advisories

## [0.21.2] - 2026-06-22

### Changed

- **z.ai quota in the dashboard** now reflects authoritative quota from z.ai's API: the card is labeled "Live z.ai API" or "Cached z.ai API snapshot" (previously "Estimated from observed traffic"), and quota continues to flow through the snapshot/history pipeline so the 13-week heatmap and cross-session cache work automatically
- **`sidekick.zai.tier` setting** is now deprecated and inert; z.ai plan utilization is no longer estimated from observed traffic

## [0.21.1] - 2026-06-21

### Added

- **z.ai Coding Plan quota in the dashboard**: When OpenCode is the active session provider and z.ai routing is detected, the dashboard renders a third quota card (5-Hour / Weekly) labeled "Estimated from observed traffic". z.ai quota also flows through the existing snapshot/history pipeline so the 13-week heatmap and cross-session cache work automatically
- **`sidekick.zai.tier` setting**: New setting (`auto` | `lite` | `pro` | `max`, default `auto`) overrides the z.ai plan tier used for utilization math. `auto` falls back to `'max'` until sufficient volume accrues, giving a conservative (lower) utilization % until calibration
- **Quota alerts for OpenCode**: Quota-failure alerts now also fire when the active session provider is `opencode` (previously only Claude Code and Codex), so z.ai rate-limit errors surface as notifications

### Changed

- **Bundled `sidekick-shared` 0.21.1**: Picks up z.ai quota derivation and the OpenCode data directory resolution fix.

### Limitations

- z.ai quota is **estimated, not authoritative** — the dashboard card is labeled "Estimated from observed traffic" because z.ai exposes no usage API; utilization is derived only from OpenCode traffic seen in this workspace and compared against provisional per-tier prompt budgets. z.ai is observed-only (you cannot pick z.ai as an inference provider) and has no account management yet; `sidekick.zai.tier: auto` under-detects the tier early in a cycle (set the tier explicitly for accuracy); reset times are approximate unless a rate-limit error is trapped.

## [0.21.0] - 2026-06-21

### Added

- **Account sign-in command**: New account sign-in flow prompts for provider and label, opens the Claude/Codex login in an integrated terminal, polls for authentication, finalizes the saved profile, and refreshes the account UI
- **All-provider account switcher**: A provider-neutral QuickPick lists Claude and Codex accounts together with active markers. The account status bar now opens this all-provider switcher, and switch warnings are surfaced to the user
- **Quota auto-switch setting**: `sidekick.accounts.autoSwitchThreshold` enables the default-off shared auto-switch controller in the extension host

### Changed

- **Bundled `sidekick-shared` 0.21.0**: Picks up Account Management 2.0 acquisition, switching, terminal sync, quota auto-switch, and account schema exports.

## [0.20.0] - 2026-06-17

### Added

- **Native asset extraction command**: `Sidekick: Extract Session Assets` uses the shared Claude Code/Codex extractor in a searchable QuickPick. URLs open externally, file paths open in the editor at their line when available, commands copy to the clipboard, and plans open as Markdown scratch documents

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing the underlying shared/CLI feature in [#17](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/17), adapted from his MIT-licensed [`trawl`](https://github.com/B33pBeeps/trawl) project.

## [0.19.3] - 2026-06-17

### Changed

- **Bundled `sidekick-shared` projection contract**: The shared assistant-turn projection now exposes a v2 `timeline` array for interleaved reasoning, narration, and tool groups. This is a shared-library contract update for downstream consumers and does not change extension behavior by itself
- **Conversation view interleave**: The transcript rail now uses the shared assistant-turn timeline to render reasoning, tool calls, and narration in provider-normalized arrival order for Claude, Codex, and OpenCode sessions. Tool results remain separate transcript entries, and assistant turns now use a provider-neutral "Assistant" label. Tool calls render as concise rows with their summary inline, while tool results stay expandable to reveal their output

## [0.19.2] - 2026-06-15

### Changed

- **Bundled `sidekick-shared` 0.19.2**: The shared library gains a browser-safe assistant-turn projection module (`segmentAssistantTurn()`, `assistantTurnEventsFromSessionEvents()`, and mirrored Zod schemas) that segments an assistant turn into a compact Process + Answer shape, with Claude `Task` subagent refs surfaced without leaking prompt text — internal additions that don't change extension behavior

## [0.19.1] - 2026-06-09

### Changed

- **Bundled `sidekick-shared` 0.19.1**: Model-ID pricing and context-window lookups now tolerate padded or mixed-case IDs. The shared library also gains Zod boundary schemas, an `extractSessionEvents()` progress-unwrapping helper, and a `/schemas` subpath export for downstream consumers — internal additions that don't change extension behavior

## [0.19.0] - 2026-06-09

### Added

- **Claude Opus 4.8 & Fable 5 support**: Both new models are recognized across the dashboard, conversation view, and cost estimation — 1M-token context windows, pricing (Opus 4.8: $5/$25 per MTok; Fable 5: $10/$50 per MTok), and "Fable" display labels

### Changed

- **Refreshed Anthropic model tier defaults**: The `claude-api` and `opencode` inference providers now resolve fast/balanced/powerful to `claude-haiku-4-5` / `claude-sonnet-4-6` / `claude-opus-4-8`. The previous defaults were retired or retiring upstream — `claude-3-5-haiku-20241022` was retired in February 2026 (requests 404), and `claude-sonnet-4-20250514` / `claude-opus-4-20250514` retire June 15, 2026
- **Codex account switching now swaps `~/.codex/auth.json`**: Switching or adding a Codex account activates it by atomically swapping the profile's backed-up credentials into the system `~/.codex/` home (mirroring the Claude switch pattern), so codex terminals outside VS Code pick up the switch. Profile directories become pure credential backups; a one-time startup migration reconciles installs created under the old `CODEX_HOME`-redirection model, stashing unknown live credentials instead of dropping them
- **Bundled `sidekick-shared` 0.19.0**: Picks up the Codex `auth.json` swap machinery, the new model support, and the pricing fixes

### Fixed

- **Opus 4.6/4.7 cost over-estimation**: Dashed model IDs (`claude-opus-4-6`, `claude-opus-4-7`) fell back to the Opus 4.0 pricing tier ($15/$75 instead of $5/$25), inflating estimated costs 3×
- **Haiku 4.5 unpriced under dashed IDs**: Costs for `claude-haiku-4-5-*` sessions could render as "—" because no dashed static pricing key existed

## [0.18.5] - 2026-06-04

### Changed

- **Codex parsing parity**: `ProjectTimelineDataService` and related wiring now consume the canonical Codex parsing path (provider reader + `parseTranscriptFromEvents`), keeping the project timeline, dashboard, and reports consistent with the CLI
- **Bundled `sidekick-shared` 0.18.5**: Picks up the new session context evidence snapshot API (`buildSessionContextSnapshot`, `readSessionContextSnapshot`, `SessionContextSnapshot` and related types) and the Codex session evidence gap closures — `system` audit events, normalized `token_count` rate limits, per-file `apply_patch` expansion, tool-emission dedupe, MCP server attribution, and the new `ProviderReaderSessionWatcher`

## [0.18.4] - 2026-05-27

### Changed

- **Peak hours scoped to Claude Code sessions**: `PeakHoursService` now requires both the `claude-max` inference provider and the `claude-code` session provider before polling or rendering. The dashboard pill and status bar `🟠` glyph are hidden when the session provider is OpenCode or Codex, and switching session providers triggers an immediate reconcile
- **Bundled `sidekick-shared` 0.18.4**: Picks up `scopePeakHoursToSessionProvider()`, `isClaudeCodeSessionProvider()`, `createPeakHoursNotApplicableState()` for peak-hours scoping, the improved Codex quota snapshot selection logic (`isPreferredQuotaHit`, `findAccountRolloutFiles`, `shouldKeepExistingSnapshot`), and the `notApplicable` field on `PeakHoursState`

### Fixed

- **Codex quota fallback on dashboard open**: When no live Codex session provides rate-limit data, the dashboard now resolves quota from local rollout files and account-level sessions via `resolveCodexQuotaFromLocalSources()` before falling back to the snapshot cache — previously it only read the snapshot cache directly

## [0.18.3] - 2026-05-19

### Added

- **Quota History dashboard panel**: New "Quota History · Last 13 weeks · peak utilization per day" section under the quota readout. Per-provider SVG heatmap (Claude / Codex) with bucketed `var(--vscode-textLink-foreground)` shades, per-cell `<title>` tooltips (date · peak % · sample count), a red overlay for days that hit "unavailable", and a "Less / More" legend. The section auto-hides when no history exists for either provider
- **Workspace-scoped history sampling**: Every Claude quota refresh from `QuotaService` and every Codex quota update from `CodexSessionProvider` now appends a sample to the per-workspace history JSONL when a workspace is open and a saved account is active. A new `utils/workspaceId.ts` helper wraps `workspaceFolders[0]?.uri.fsPath → getWorkspaceIdFromPath` so the extension and the CLI hash the same path to the same opaque id

### Changed

- **Bundled `sidekick-shared` 0.18.3**: Picks up the new per-workspace quota history surface (`appendQuotaHistorySample`, `readQuotaHistoryRange`, `readQuotaHistoryDailyBuckets`, `pruneQuotaHistory`, `getWorkspaceIdFromPath`) and the optional `workspaceId` / `appendHistorySample` hooks on `CodexQuotaWatcher`

## [0.18.2] - 2026-05-19

### Changed

- **Bundled `sidekick-shared` 0.18.2**: Picks up the new Codex quota orchestrator (`resolveCodexQuota`, `resolveCodexQuotaFromLocalSources`, `readLatestCodexQuotaFromRollouts`, `fetchCodexQuotaFromApi`), relaxed `CodexRateLimits` types tolerating nullable `resets_at` / `window_minutes`, rate-limit-only `token_count` event emission in `JsonlSessionWatcher`, optional `limitId` / `limitName` / `credits` / `planType` / `rateLimitReachedType` fields on `QuotaState`, `state_N.sqlite` discovery in `CodexDatabase` and provider auto-detect, and a workspace + account-level rollout fallback in `CodexQuotaWatcher`
- **No extension runtime changes**: This release ships the shared library upgrade for downstream tooling alignment; the extension's quota polling, dashboard, and status bar continue to use the existing `QuotaPoller`. Wiring `resolveCodexQuota` into the extension host (and any UI for the new metadata fields) will land in a follow-up release

## [0.18.1] - 2026-05-08

### Changed

- **Public shared imports**: extension code now consumes supported `sidekick-shared` entrypoints (`sidekick-shared`, `sidekick-shared/browser`, `sidekick-shared/phrases`) instead of reaching into `dist/*`, and `services/JsonlParser.ts` is now a compatibility shim re-exporting `JsonlParser`, `extractTokenUsage`, and `extractToolCall` from `sidekick-shared` to remove the forked parser implementation
- **Shared display formatting**: status bar, session summary, analysis prompt, handoff document, and bundled dashboard webview formatting now reuse `formatTokenCount()`, `formatDurationMs()`, and `formatCost()` from `sidekick-shared` where the package import is safe — webview dashboard token cards now render compact `12.3k` / `1.2M` totals (was `12,345`); status bar, CLI, and tooltip helpers continue to use uppercase `K`/`M`

## [0.18.0] - 2026-05-08

### Changed

- **Bundled `sidekick-shared` 0.18.0**: Picks up the new provider-aware quota orchestration surface — `MultiProviderQuotaService`, `CodexQuotaWatcher`, `getActiveAccountStatus()`, `extractToolCall()`, cost-provenance helpers (`calculateCostWithProvenance`, `mergeCostSources`), and model display helpers (`shortModelName`, `getModelDisplayInfo`, `compareModelIds`, `sortModelIds`). `parseModelId()` also now recognizes legacy Claude IDs such as `claude-3-opus-20240229` and `claude-3-5-sonnet-20241022`
- **No extension runtime changes**: This release ships the shared library upgrade for downstream tooling alignment; the extension's quota polling, dashboard, and status bar continue to use the existing `QuotaPoller`. Wiring the new orchestrator into the extension host will land in a follow-up release

## [0.17.7] - 2026-04-28

### Fixed

- **Quota snapshot write race**: Updated the bundled `sidekick-shared` snapshot writer so concurrent Codex session quota updates no longer collide on `quota-snapshots.json.tmp` or throw `ENOENT`. Failed writes now also clean up their partial temp files instead of leaving orphans in `~/.config/sidekick/`

## [0.17.6] - 2026-04-19

### Added

- **Claude peak-hours indicator (Claude Max only)**: The Agent Hub dashboard now shows a subtle orange pill whenever Claude is in an active peak window (weekdays 13:00–19:00 UTC — when session limits drain faster on Free/Pro/Max/Team subscriptions), and the session status bar appends a `🟠` glyph with a tooltip countdown. Off-peak, unavailable, and wrong-provider states render nothing — no "all clear" chrome. Only activates when the inference provider is `claude-max`; OpenCode, Codex, and API-key users never see the pill and the extension never hits the upstream service on their behalf
- **`PeakHoursService`**: New service wired into `extension.ts` that polls `promoclock.co/api/status` (third-party, unaffiliated with Anthropic) every 15 minutes while the dashboard is open. Reacts to `sidekick.inferenceProvider` changes to start/stop polling without a reload. Graceful fallback — if the endpoint is unreachable, the service emits a `unavailable: true` state and the UI silently collapses
- **Settings**:
  - `sidekick.peakHours.enabled` (default `true`) — master toggle; when off, the service does not poll and no UI appears
  - `sidekick.peakHours.notifyOnTransition` (default `false`) — opt-in one-time VS Code toast when peak hours start or end

## [0.17.5] - 2026-04-18

### Added

- **Default account bootstrap on activation**: The extension now calls `ensureDefaultAccounts()` from `sidekick-shared` as part of `activate()`, auto-registering the active system Claude Code and Codex credentials as a "Default" saved account when none exist for that provider yet. Existing manually saved accounts are never overwritten. The call routes logging through the extension's own `logError()` channel, and all failures are non-fatal — activation never fails because of account bootstrap. Users who are already signed in to Claude Code or Codex no longer have to run **`Sidekick: Save Current Claude Account`** / **`Sidekick: Add Account`** before the quota and dashboard surfaces light up

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing this feature in [#16](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/16).

## [0.17.4] - 2026-04-17

### Changed

- **Pricing hydration import migrated to `sidekick-shared/node`**: `extension.ts` now imports `hydratePricingCatalog` from the new `sidekick-shared/node` subpath instead of the `sidekick-shared/dist/pricingCatalog` deep path. Runtime behavior unchanged; the import now self-documents its Node-only nature and rides on the shared library's new stable, versioned public API surface

### Added

- **Webview import guard**: New ESLint `no-restricted-imports` rule scoped to `src/webview/**` forbids `sidekick-shared` (root), `sidekick-shared/node`, and `sidekick-shared/dist/pricingCatalog`. Prevents future webview code from accidentally pulling `node:fs`/`node:path` into a browser bundle — an entire class of silent runtime crash that could previously slip through the build

## [0.17.3] - 2026-04-17

### Changed

- **Bundled changelog cleanup**: Republish of 0.17.2 after removing a stray empty `## [Unreleased]` heading from the packaged CHANGELOG. The Open VSX "Changes" tab and the VS Code extension Changelog panel for 0.17.2 displayed an orphan heading above the release notes. This release is otherwise functionally identical to 0.17.2

## [0.17.2] - 2026-04-17

### Added

- **LiteLLM pricing hydration on activation**: The extension now fires `hydratePricingCatalog()` on activate to fetch the latest model prices from LiteLLM, caching to `~/.config/sidekick/pricing-catalog.json` with a 24h TTL (3s timeout, stale-cache fallback). New model pricing lands between releases
- **Pricing settings**: `sidekick.pricing.hydrateFromLiteLLM` (default `true`) and `sidekick.pricing.cacheTtlHours` (default `24`) — disable or tune hydration from Settings
- **Expanded model coverage**: `PRICING_TABLE` recognizes Anthropic, OpenAI, and Google families — GPT-4o/4.1, GPT-5.x, o1/o3/o3-mini in addition to Claude entries
- **Reasoning-token billing**: OpenAI reasoning tokens are now priced at the output rate

### Fixed

- **Context-window gauge wrong for Opus 4.7 (1M) and other new models**: The dashboard gauge and status bar were showing inflated % (e.g. 72% when Claude Code's own statusline reported 14%) because the model → context-window map in `sidekick-shared` had no entry for Opus/Sonnet 4.7 and fell through to the 200K `claude-opus-4` prefix. Now routes Opus 4.7, Sonnet 4.7, GPT-5.4, and the GPT-5.3-Codex family to their correct windows, and honors Claude Code's `[1m]` suffix as an explicit 1M marker
- **Silent Sonnet-priced fallback for unknown models**: Codex, GPT-5.x, and o-series sessions were being billed at Sonnet rates, silently inflating the dashboard's cost number. `ModelPricingService` now returns `ModelPricing | null`; four cost sites handle `null` and track `unpricedModelIds`. Dashboard renders `—` per row, shows a footer warning listing unpriced models, and appends `*` to the total when priced and unpriced rows are mixed

### Changed

- **`historical-data.json` schema v2**: `ModelUsageRecord` gains an optional `priced` flag and `SessionSummary` gains an optional `unpricedModelIds` array. Fix-forward only — v1 records still read correctly, no migration

## [0.17.1] - 2026-04-13

### Fixed

- **Codex multi-home session discovery**: `ProviderDetector` now checks all candidate Codex home directories for activity, fixing missed session detection when the active managed profile has no sessions but the system `~/.codex/` does

## [0.17.0] - 2026-04-13

### Added

- **Multi-provider account management**: `Switch Account`, `Add Account`, and `Remove Account` commands now support both Claude Code and Codex providers — shows provider-specific quick picks with account metadata
- **Codex account onboarding**: `Add Account` for Codex prompts for a label, prepares an isolated profile, opens a terminal for `codex login`, and auto-finalizes on completion
- **Account status bar**: Shows the active account for each provider with auth-mode icons (API key vs ChatGPT for Codex)
- **Dashboard account actions**: Context menu entries for switching or saving accounts, scoped to the active provider

### Fixed

- **Account type safety**: `AccountService` now uses typed overloads and type guards — no more unsafe `as` casts in extension commands
- **Codex monitoring recovery**: `restartCodexMonitoring` failures are caught gracefully

## [0.16.1] - 2026-03-27

### Fixed

- **Dashboard provider status scoping**: Provider incident banners now follow the monitored session provider instead of the inference provider, so Codex sessions show OpenAI status, Claude Code sessions show Claude status, and OpenCode hides provider-status banners
- **Dashboard webview message typing**: Added the missing `updateOpenAIStatus` message type to match runtime behavior

## [0.16.0] - 2026-03-23

### Added

- **Tool result pairing in Inspector**: Tool Inspector now shows truncated outputs (file content, bash stdout, search results, edit status) paired with each tool call via `toolUseId` correlation
- **Recursive subagent tree**: Subagent tree view displays nested parent/child relationships using `scanSubagentTraces`, with collapsible nodes and child count indicators

### Changed

- **ModelPricingService** now delegates to `sidekick-shared/modelInfo` — reduced from ~256 lines to a thin wrapper

## [0.15.2] - 2026-03-18

_No VS Code extension changes — CLI-only patch._

## [0.15.0] - 2026-03-18

### Added

- **OpenAI status page monitoring**: Dashboard now shows OpenAI API status for Codex users alongside Claude API status
- **Codex rate limits in dashboard**: Quota section displays Codex rate-limit data with provider-aware labels ("Rate Limits" / "Limits" button) and supports quota alerts for Codex

## [0.14.2] - 2026-03-16

### Fixed

- **Quota polling interval**: Reduced quota refresh from every 30 seconds to every 5 minutes to avoid unnecessary API calls
- **Connection test typing**: Improved Promise typing and wrapped `withProgress` to fix `.catch()` type inference in the connection test flow
- **Session monitor null assertion**: Fixed potential null access on `sessionMonitor.getProvider()` in the session summary command

### Added

- **Provider status dashboard message**: New `updateProviderStatus` message type for pushing provider status updates to the dashboard webview

## [0.14.1] - 2026-03-14

### Fixed

- **Per-model context window sizes**: Context gauge, status bar, and session summaries now show correct utilization for Claude Opus 4.6 (1M context) instead of assuming 200K for all models
- **Hardcoded context limit in handoff generation**: Session-end handoff now uses the provider's model-aware context limit instead of a hardcoded 200K

## [0.14.0] - 2026-03-12

### Added

- **Multi-Account Switching**: Save, list, and switch between multiple Claude Code accounts without leaving VS Code. Three new commands: `Sidekick: Save Current Claude Account`, `Sidekick: Switch Claude Account`, and `Sidekick: Remove Claude Account`
- **Account Status Bar**: New status bar item (priority 98, between main status bar and monitor status bar) showing the active account. Only visible when 2+ accounts are managed. Click opens the account switcher QuickPick
- **Account Switching in Status Bar Menu**: The main **Sidekick · Claude** status bar menu now includes **Switch Account** (when 2+ accounts are saved) or **Save Current Account** (when fewer than 2). Only shown when the inference provider is Claude Code
- **Account File Watchers**: `AccountService` watches `~/.config/sidekick/accounts/accounts.json` and `~/.claude/` for external changes (CLI switches, `claude login` with a new account) and auto-refreshes the UI
- **Auth Client Reset on Switch**: Switching accounts automatically resets the inference client and refreshes quota data — no restart needed
- **macOS Keychain Support**: Account switching, saving, and quota checks now read and write credentials via the system Keychain on macOS. File watchers for `~/.claude/` only apply on Linux/Windows; on macOS, run **Save Current Claude Account** after an external `claude login`

## [0.13.8] - 2026-03-12

### Added

- **Dashboard quota failure alerts**: New Claude Code quota failure transitions now produce lightweight dashboard toasts and are recorded in dashboard notification history without triggering native VS Code popup notifications

### Changed

- **Structured quota unavailable states**: The dashboard quota section now shows structured title/message/detail states for auth expiry, missing credentials, rate limits, server failures, network failures, and unexpected API responses instead of displaying raw quota error strings

## [0.13.7] - 2026-03-11

_No extension-specific changes in this release._

## [0.13.6] - 2026-03-11

### Fixed

- **OpenCode manual folder browsing**: Session browsing now accepts synthetic OpenCode DB-backed project paths instead of rejecting them as missing directories
- **OpenCode runtime notices**: The extension now shows an OpenCode-only actionable notice when `opencode.db` exists but `sqlite3` is missing, blocked, or otherwise unusable in the VS Code runtime

## [0.13.5] - 2026-03-10

### Added

- **Provider Status Banner**: Dashboard shows a color-bordered banner when Claude API is degraded — displays indicator, affected components, and active incident link. Polls `status.claude.com` every 60s with visibility-gated refresh (pauses when dashboard is hidden)

## [0.13.4] - 2026-03-08

_No extension-specific changes in this release._

## [0.13.3] - 2026-03-04

### Changed

- **Task Tracking Delegated to Shared Library**: `SessionMonitor` no longer maintains its own task state — delegates to the shared `EventAggregator` for TaskCreate, TaskUpdate, TodoWrite, UpdatePlan, and Agent/Task tracking, reducing ~400 lines of duplicated logic

## [0.13.2] - 2026-03-04

_No extension-specific changes in this release._

## [0.13.1] - 2026-03-04

### Added

- **Quota Projections**: Dashboard quota section now shows elapsed-time projections alongside current utilization — projects end-of-window usage based on linear extrapolation

## [0.13.0] - 2026-03-03

### Added

- **Toast Notifications**: Dismissable toast notifications in the dashboard with `aria-live` for screen readers — copying a CLAUDE.md suggestion now shows "Copied to clipboard" feedback
- **Reduced Motion Support**: `prefers-reduced-motion` media queries across all webviews — animations and transitions disabled when OS-level setting is enabled
- **Keyboard Navigation for Explain Panel**: Complexity level selector is now a segmented control with `role="tablist"` and roving tabindex — Arrow, Home, and End keys navigate between levels
- **Improved Focus Indicators**: Focus-visible outlines upgraded to 2px with positive offset across all webviews
- **ARIA Landmarks**: Explain and Error panels use semantic `<main>`, `role="region"`, `aria-live`, `role="status"`, `role="alert"`, and `aria-label` attributes
- **Theme-Aware Gauge Colors**: Context usage gauge reads colors from VS Code theme CSS variables instead of hardcoded RGB values
- **Redesigned Explain Panel**: Complexity selector replaced with a unified segmented control (bordered pill-style bar) with smooth hover/active transitions
- **Redesigned Error Panel**: Explanation sections now have color-coded left borders (red/orange/green), section icons, padded card-like backgrounds, and staggered slide-in entrance animations
- **Three-Dot Pulse Loader**: Replaced spinning circle loader with a three-dot pulse animation in Explain and Error panels
- **Improved Empty States**: All 7 sidebar panels have rewritten empty-state copy with icons, titles, and clearer instructions
- **Card Entrance Animations**: Fade-in animations with stagger delay in Task Board, Plan Board, and Project Timeline
- **Custom Scrollbar and Selection Styling**: Themed 6px scrollbars and VS Code-matching text selection colors across all webviews
- **Apply Fix Button States**: Animated "Applying..." state, green "Applied" confirmation, hover lift, and active press effects
- **Narrow Viewport Support**: Responsive styles for sidebar panels narrower than 260px

### Changed

- **Pulse Animation Throttling**: Value pulse animations throttled to once per 800ms per element, reducing visual noise during rapid updates
- **Inline Styles Replaced**: Context health score and truncation warnings now use CSS classes instead of inline styles

### Fixed

- **Codex SQL Parameter Binding**: Fixed `string.replace('?', ...)` only replacing the first placeholder — now correctly maps each `?` to its corresponding parameter
- **Codex Double Filesystem Stat**: Collapsed redundant `existsSync` + `statSync` in `CodexDatabase.isAvailable()` to a single `statSync` in try/catch

### Security

- **XSS Prevention**: Added `escapeHtml()` across all innerHTML interpolations in Dashboard, MindMap, TaskBoard, and webview scripts
- **Cryptographic CSP Nonces**: Nonce generation now uses `crypto.getRandomValues()` instead of `Math.random()`
- **Command Injection Prevention**: CLI discovery and version checks now use `execFileSync`/`spawnSync` instead of `execSync` with string interpolation
- **URL Protocol Validation**: `openExternal` handler validates `^https?://` before opening URLs

## [0.12.10] - 2026-03-01

### Added

- **Analytics Charts**: Tool frequency bar chart, event distribution doughnut chart, activity heatmap grid, and event patterns section in the dashboard webview — uses Chart.js with runtime CSS variable resolution for full light/dark theme support
- **Event Stream Tree View**: New sidebar tree view showing live color-coded session events with type-specific icons, timestamps, and a ring buffer of 200 events

## [0.12.9] - 2026-02-28

### Added

- **Hourly Drill-Down**: Clicking a day bar in the dashboard historical chart now shows per-hour token/cost breakdown
- **Content Security Policy Nonce**: CSP nonce added to the Generate HTML Report webview (security hardening)
- **`setSessionProvider` in Command Palette**: `sidekick.setSessionProvider` command now discoverable in the Command Palette
- **Notification Trigger Toggles**: New toggles for `sensitive-path-write` and `cycle-detected` in Settings
- **Offline Chart Assets**: Chart.js and D3.js bundled locally — dashboard and mind map now work offline (no CDN dependency)
- **ARIA Accessibility**: ARIA attributes across 6 webview panels (Dashboard, MindMap, ToolInspector, TaskBoard, PlanBoard, ProjectTimeline) — tab roles, live regions, toggle states, and labeled icon buttons
- **17 tests for CompletionCache**
- **19 tests for BurnRateCalculator**
- **18 tests for tokenEstimator**
- **57 tests for diffFilter**

### Changed

- **Cancellable AI Operations**: Long-running AI operations (test connection, commit message, docs, explain, error analysis, inline completions) are now cancellable via the progress notification
- **`sidekick.inlineTimeout` deprecated**: Use `sidekick.timeouts.inlineCompletion` instead (legacy setting still honored as fallback)
- **Completion Hint Settings Wired**: `showCompletionHint` and `completionHintDelayMs` settings now properly wired (were previously ignored)

### Fixed

- **`stopMonitoring` disposable leak**: Fixed disposable leak on repeated stop/restart cycles
- **Production esbuild builds**: Now run in parallel (faster builds)

## [0.12.8] - 2026-02-28

### Added

- **Design Token System**: Shared design tokens (`getDesignTokenCSS()`, `getSharedStyles()`) providing consistent spacing, typography, radius, color, transition, and elevation variables across all 5 webview panels
  - Micro-interactions: tab fade-in, timeline slide-in, progress bar shimmer, active status pulse, value update flash animation
  - Dashboard: tier dividers, group summaries when collapsed, count badges, accent borders on expanded sections
  - Card hover micro-lift, active plan/session glow, section title opacity treatment
  - Skeleton loading states replacing text-only loading messages
  - Shared component tokens applied to headers, status badges, icon buttons, and cards across Dashboard, MindMap, TaskBoard, PlanBoard, and ProjectTimeline providers

## [0.12.7] - 2026-02-27

### Added

- **HTML Session Report**: `Sidekick: Generate HTML Report` command opens a self-contained HTML report in a webview panel with full transcript, token/cost stats, model breakdown, and tool-use summary
  - Also available as "HTML Report" format option in the existing `Dump Session` command
  - Report toolbar button added to the Dashboard view

### Changed

- **DashboardViewProvider and MindMapViewProvider refactored**: Simplified ternary expressions, replaced `var` with `const`/`let`, deduplicated repeated logic

## [0.12.6] - 2026-02-26

### Added

- **Session Dump Command**: `Sidekick: Dump Session` available from Command Palette, status bar menu, and Session Analytics toolbar — exports session data in text, markdown, or JSON
- **Plans Panel Re-enabled**: Plans sidebar panel restored with improved markdown parsing and plan file discovery from `~/.claude/plans/`
- **Session Introspection Views**: Enhanced Tool Inspector, Conversation View, Subagent Tree, and Temp Files views with introspection data
- **Enhanced Status Bar**: Monitor status bar now shows richer session summary information

### Fixed

- **Destructive command false positives**: Redirects to `/dev/null`, `/dev/stdout`, `/dev/stderr` no longer trigger the destructive command alert
- **Old snapshot format migration**: Restoring pre-0.12.3 session snapshots no longer shows empty timeline entries

## [0.12.5] - 2026-02-24

_No VS Code extension changes in this release._

## [0.12.4] - 2026-02-24

### Fixed

- **Session crash on upgrade**: Fixed `d.timestamp.getTime is not a function` error when restoring tool call data from session snapshots — `Date` objects were serialized to strings by JSON but not rehydrated on restore, causing the session monitor to crash on first run after upgrading from 0.12.2 to 0.12.3

## [0.12.3] - 2026-02-24

### Added

- **Loading indicator**: Status bar shows a loading spinner during initial session replay so it's clear the dashboard is catching up
- **Latest-node pulse**: The most recently added node in the D3 mind map now has a subtle pulse animation, making it easy to spot new activity
- **Plan Analytics — Mind Map**: Enriched plan visualization
  - Plan step nodes color-coded by complexity: red (high), yellow (medium), green (low)
  - Token-based node sizing — steps consuming more tokens render larger
  - Enriched tooltips showing complexity, duration, tokens, tool calls, and errors
  - Failed steps shown with red stroke; skipped steps with dashed faded stroke
  - Plan root node tooltip shows completion stats and total duration
- **Plan Analytics — Handoff**: Session handoff documents now include a "Plan Progress" section with completed/remaining steps and last active step with error context
- **Enriched plan data model**: `PlanStep` tracks complexity, timing, tokens, tool calls, cost, and error messages; `PlanState` tracks completion rate and total duration
- **Mind Map phase grouping**: Plan steps with phase assignments are grouped under intermediate phase nodes in the force-directed graph, with sequential links between phases
- **Mind Map legend interaction**: Legend items are now interactive
  - Hover a legend item to highlight all nodes of that category and fade everything else
  - Click to lock the highlight — stays visible after the mouse leaves; click again to clear

### Fixed

- **Kanban board regression**: Subagent and plan-step tasks now correctly appear in the kanban board — previously they were lost during the aggregation refactor
- **First-load performance**: Suppressed hundreds of wasteful VS Code event-firing calls during initial session replay, making the first load noticeably faster

### Changed

- **Plan UI surfaces temporarily disabled**: Dashboard Plan Progress/History sections, Plans sidebar panel, and plan persistence are disabled until plan-mode event capture is reliably working end-to-end. Plan nodes in the mind map remain active.
- Session providers now delegate to the shared aggregation layer (`sidekick-shared`) instead of maintaining independent parsing and aggregation logic

## [0.12.2] - 2026-02-23

### Added

- **CLI version check**: When opening the CLI dashboard, the extension now checks if the installed CLI version is outdated compared to the extension version and prompts with an "Update Now" button (once per session)

## [0.12.1] - 2026-02-23

### Fixed

- **CLI dashboard launch from VS Code**: Fixed exit code 127 when launching the CLI dashboard via the "Open CLI Dashboard" command on systems using nvm, volta, or other Node version managers. The terminal now injects the CLI's bin directory into `PATH` so the `node` binary is found when shell init is bypassed by `shellPath`.
- **CLI discovery for nvm users**: Added nvm installation paths (`~/.nvm/versions/node/*/bin/`) to the common path scan so the CLI is discovered without relying on `which`.

## [0.12.0] - 2026-02-22

### Added

- **Truncation Detection**: Detects when agent tool outputs are silently truncated by the runtime
  - Scans every tool result for 6 known truncation markers
  - Dashboard shows total truncation count and per-tool breakdown with warning indicator
  - Files with 3+ truncated outputs automatically surfaced as knowledge note candidates
- **Context Health Monitoring**: Tracks context fidelity as compactions degrade the conversation
  - Fidelity score starts at 100% and decreases with each compaction event
  - Color-coded dashboard gauge: green (70-100%), yellow (40-69%), red (below 40%)
  - Handoffs include a "Context Health Warning" section when fidelity drops below 50%
- **Goal Gates**: Automatic detection and visual flagging of critical tasks
  - Tasks flagged when matching critical keywords or blocking 3+ other tasks
  - Kanban board: red left border and warning badge on goal-gate cards
  - Incomplete goal gates get a dedicated section in handoff documents
- **Cycle Detection**: Identifies when agents enter repetitive tool-call loops
  - Sliding-window algorithm with configurable window size (default: 10 calls)
  - VS Code warning notification with affected file list when cycles are detected
  - Mind map marks cycling files with `isCycling` indicator
- **"Open CLI Dashboard" Command**: New command `Sidekick: Open CLI Dashboard` launches the Sidekick TUI dashboard in a VS Code terminal
  - Install the CLI separately with `npm install -g sidekick-agent-hub`

### Fixed

- **`retry_loop` inefficiency detection**: Now properly emits when consecutive fail-retry pairs are detected on the same tool and target
- **`command_failure` inefficiency detection**: Now correctly filters to only failed Bash calls and emits when the same base command fails 3+ times

## [0.11.0] - 2026-02-19

### Added

- **Knowledge Notes System**: Capture reusable knowledge (gotchas, patterns, guidelines, tips) attached to files with lifecycle tracking
  - **Manual Notes**: Select code, right-click → "Add Knowledge Note", choose type (gotcha, pattern, guideline, tip), enter content
  - **Gutter Icons**: Distinct SVG icons per note type appear in the editor gutter next to annotated lines
  - **Hover Tooltips**: Hover over gutter icons to see note content, type, status, and importance
  - **Tree View**: "Knowledge Notes" panel in the Session Monitor sidebar groups notes by file with click-to-navigate
  - **Staleness Lifecycle**: Notes transition through active → needs review (30 days) → stale (90 days) → obsolete (file deleted), with importance-weighted decay
  - **Auto-Extraction**: Repeated errors on the same file, recovery patterns, and file-specific guidance suggestions automatically generate candidate notes in the dashboard for review
  - **Auto-Surfacing**: Active knowledge notes for touched files are injected into GuidanceAdvisor analysis prompts to avoid duplicate suggestions
  - **Mind Map Integration**: Active notes appear as amber nodes linked to their file nodes (or session root if file not in graph)
  - **CLAUDE.md Injection**: New command `Sidekick: Inject Knowledge Notes` appends a `## File-Specific Knowledge` section to your instruction file
  - **Note Management**: Right-click notes in the tree view to edit (content, type, importance), delete, or confirm (reset staleness)
  - Persisted in `~/.config/sidekick/knowledge-notes/{projectSlug}.json`
  - New commands: `Sidekick: Add Knowledge Note`, `Edit Knowledge Note`, `Delete Knowledge Note`, `Confirm Knowledge Note`
- **Multi-Session Project Timeline**: Chronological view of all sessions in the current project
  - **Session Cards**: Each session displayed as a card with label, relative time, duration, and message count
  - **Duration Bars**: Visual bar proportional to session length relative to the longest session
  - **Metadata Badges**: Token count, task count, error count, and model name shown as color-coded badges
  - **Time Range Filtering**: Toggle between 24h, 7d, 30d, and All ranges
  - **Expandable Details**: Click a session card to load and display tool usage breakdown, task list, and error summaries
  - **Open in Dashboard**: Click the open button on any session to load it in the Session Analytics dashboard
  - **Auto-Refresh**: Timeline updates on session start/end and debounced (10s) on token usage events
  - Registered as "Project Timeline" webview in the Session Monitor sidebar

## [0.10.3] - 2026-02-19

### Added

- **Mind Map Circular Layout**: Toggle between the organic force-directed layout and a clean static circular layout
  - New "Circular" button in the mind map header to switch layout modes
  - Session node centered with peripheral nodes arranged on a circle, grouped by type and sorted alphabetically
  - Curved bezier links between peripheral nodes, straight radial spokes from session to peripherals
  - Smooth 600ms animated transitions when toggling between layouts
  - Drag disabled in circular mode; zoom and pan still work
  - "Reset Layout" recalculates circular positions when in circular mode
  - New data arriving in circular mode snaps to recalculated positions
  - Window resize recalculates layout in both modes

## [0.10.2] - 2026-02-19

### Fixed

- **Notification replay on session load**: Notification triggers (destructive command, credential access, compaction, token threshold) no longer fire for historical events when a session is first loaded — only live events trigger notifications
- **SubagentScanner log spam**: "Directory does not exist" message now logs once per path instead of every 2-second poll cycle

## [0.10.1] - 2026-02-19

### Fixed

- Fixed broken image references in Marketplace README (old asset filenames replaced with current ones)
- Updated Marketplace keywords to reflect multi-provider rebrand

## [0.10.0] - 2026-02-18

### Added

- **Multi-Provider Inference**: Support for OpenCode and Codex CLI as inference providers alongside Claude Max and Claude API
  - New `sidekick.inferenceProvider` setting with auto-detection based on installed CLI agents
  - Provider auto-detection picks the most recently active agent via filesystem timestamps
  - "Switch Inference Provider" command and status bar quick-pick
- **Multi-Provider Session Monitoring**: Monitor sessions from OpenCode (`~/.local/share/opencode/`) and Codex CLI (`~/.codex/sessions/`)
  - New `sidekick.sessionProvider` setting with auto-detection
  - Each provider normalizes raw data into a common `ClaudeSessionEvent` format
- **Model Resolver with Tier System**: Unified model selection via tiers (fast/balanced/powerful) with auto-detection per feature
  - `"auto"` resolves to a per-feature default tier (e.g., inline completions → fast, transforms → powerful)
  - Legacy names (haiku/sonnet/opus) map through `LEGACY_TIER_MAP`
  - Tiers map to provider-specific model IDs via `DEFAULT_MODEL_MAPPINGS`
- **Session Handoff System**: Provider-aware context handoff documents for seamless session continuation
  - Configurable via `sidekick.autoHandoff` setting: off, generate-only, generate-and-notify
  - Targets the correct instruction file per provider (CLAUDE.md, AGENTS.md, etc.)
  - Stored in `~/.config/sidekick/handoffs/`
- **Cross-Session Task Persistence**: Tasks from Kanban board persist across sessions in `~/.config/sidekick/tasks/{projectSlug}.json`
- **Decision Log Extraction**: Tracks and persists architectural decisions from sessions in `~/.config/sidekick/decisions/{projectSlug}.json`
- **Event Logging Audit Trail**: Optional JSONL event logging for debugging
  - New settings: `sidekick.enableEventLog`, `sidekick.eventLogMaxSizeMB`, `sidekick.eventLogMaxAgeDays`
  - Stored in `~/.config/sidekick/event-logs/`
- **Plan Visualization**: Step nodes with status indicators in mind map view
- **Documentation Site**: Material for MkDocs documentation with GitHub Pages deployment

### Changed

- Rebranded from "Sidekick for Max" to "Sidekick Agent Hub"
- Removed RSVP Speed Reader feature
- Deprecated `sidekick.authMode` in favor of `sidekick.inferenceProvider` (auto-migration on first activation)

### Fixed

- Codex CLI: replaced `@openai/codex-sdk` with direct CLI spawning for reliable inference
- Multiple provider parity fixes for OpenCode and Codex CLI

## [0.9.1] - 2026-02-15

### Added

- **Subagent Cards on Kanban Board**: Spawned subagents (via the `Task` tool) now appear as cards on the Kanban board
  - Each subagent spawn creates an "In Progress" card with the agent's description as the title
  - Cards show agent type chip (e.g. "Explore", "Plan", "Bash") with cyan accent
  - Cards move to "Completed" when the subagent finishes (or are removed on failure)
  - Visually distinguished from regular tasks with a cyan left border
  - Header summary shows separate counts (e.g. "3 tasks, 2 agents")

### Fixed

- **Kanban board refresh on subagent completion**: Board now updates immediately when a subagent finishes instead of waiting for the next tool call

## [0.9.0] - 2026-02-14

### Added

- **Context Token Attribution**: Stacked bar chart in the dashboard showing where your context window budget goes
  - Classifies tokens into 7 categories: System Prompt, CLAUDE.md, User Messages, Assistant Responses, Tool Inputs, Tool Outputs, Thinking
  - Helps identify what's consuming context (e.g., large tool outputs, verbose CLAUDE.md)
  - Updates in real-time as the session progresses
- **Notification Triggers**: Configurable alerts for concerning Claude Code activity
  - Built-in triggers: `.env`/credential file access, destructive commands (`rm -rf`, `git push --force`), tool error bursts, context compaction
  - Token threshold alerts when cumulative usage exceeds a configurable limit
  - Fires VS Code notifications so you can monitor autonomous sessions
  - New settings: `sidekick.notifications.enabled`, `sidekick.notifications.triggers.*`, `sidekick.notifications.tokenThreshold`
- **Compaction Detection**: Context compaction events (`summary` type) are now processed and visualized
  - Shows compaction markers in the activity timeline
  - Tracks context size deltas so you know how much was lost
- **Timeline Search & Filtering**: Full-text search within the activity timeline
  - Search input with instant client-side filtering across all events
  - Timeline cap removed during search so all events are searchable
  - Filter toggles for message noise classification (system reminders, sidechain detection)
- **Conversation Viewer**: Full editor tab showing the complete session conversation
  - Chat-style rendering with user (blue), assistant (green), tool (collapsible), and compaction chunks
  - Built-in search for finding content within the conversation
  - New command: `Sidekick: View Session Conversation`
- **Cross-Session Search**: Search across all Claude Code sessions in `~/.claude/projects/`
  - VS Code QuickPick interface with debounced search and context snippets
  - Icons per event type (user, assistant, tool_use)
  - Click results to open the session file
  - New command: `Sidekick: Search Across Sessions`
- **Rich Tool Call Inspector**: Full editor tab with specialized tool call rendering
  - Read: file path with range info
  - Edit: inline diff-style display (red deletions, green additions)
  - Bash: formatted command with description
  - Grep/Glob: search parameters
  - Filter buttons by tool type, expandable detail panels
  - New command: `Sidekick: Open Tool Inspector`

### Improved

- **Message Noise Classification**: Timeline now respects the `isSidechain` flag and filters system metadata
  - Heuristic detection for system reminders, permission checks, and noise events
  - Filter toggles in the dashboard to show/hide noise
- **Enhanced Subagent Visualization**: Subagent tree now shows richer metrics
  - Per-agent token usage (input + output) with "42K tok" display
  - Duration tracking ("1m 23s")
  - Parallel execution detection (agents with overlapping timestamps shown with layers icon)
  - Stats enriched from `SubagentFileScanner` token extraction
- **Tool Analytics Drill-Down**: Clicking a tool analytics row now shows individual tool calls with timing and metadata

## [0.8.5] - 2026-02-14

### Fixed

- **Accurate cost estimation**: Session costs now use actual per-model input/output/cache token breakdown instead of a 50/50 approximation — affects Dashboard, Session Summary, and historical exports
- **Toggle command persistence**: `Sidekick: Toggle` now updates the `sidekick.enabled` config so the inline completion provider respects the toggle state
- **XSS hardening in RSVP reader**: Replaced `innerHTML` with DOM API in the word display to prevent injection from user-selected text
- **Session re-initialization**: `Stop Monitoring` now passes `workspaceState` when re-creating the SessionMonitor, preserving custom session path persistence
- **Overly broad completion filter**: The `however` conversational pattern no longer rejects valid code completions containing the word "however" mid-line — now only matches conversational "However," at the start of a line
- **COLUMN_ORDER mismatch**: Removed stale `'deleted'` column from the Task Board inline script that never received data from the extension
- **SVG in binary filter**: Removed `.svg` from `BINARY_EXTENSIONS` in the diff filter — SVG is text-based XML and should be included in diffs
- **JSDoc default mismatch**: Corrected `truncateDiffIntelligently` docs from "defaults to 3500" to the actual default of 8000
- **Timer leak on dispose**: Dashboard now clears `_richerPanelTimer` timeout on dispose

### Improved

- **Shared utilities extraction**: Consolidated 6 duplicate `getNonce()` implementations, 2 duplicate `extractTaskIdFromResult()` implementations, and scattered markdown fence-stripping regexes into shared modules (`utils/nonce.ts`, `utils/taskHelpers.ts`, `utils/markdownUtils.ts`)
- **Type safety**: Replaced `(block as any)` casts with a proper `isTypedBlock()` type guard in SessionMonitor; typed `handleTokenUsage` parameter in MonitorStatusBar; resolved `WebviewMessage` name collision by renaming to `DashboardWebviewMessage` and `RsvpWebviewMessage`
- **Dead code removal**: Removed always-true ternary in TaskBoard, unused `_pendingMode`/`_pendingComplexity` fields in RsvpViewProvider, and identical `if (language === 'python')` branch in DocumentationService
- **Dependency direction**: Moved analysis types (`AnalyzedError`, `ToolPattern`, etc.) from `services/SessionAnalyzer` to `types/analysis.ts` so utility modules no longer import from services
- **Event deduplication**: `seenHashes` pruning now retains 75% of entries (was 50%) to reduce re-processing window during high-throughput sessions
- **Polling guard**: TempFilesTreeProvider 2-second subagent scan now skips when no session is active

## [0.8.4] - 2026-02-14

### Improved

- **Collapsible Session Navigator**: The Sessions panel in the dashboard sidebar is now collapsible
  - Click the header to expand/collapse the session list
  - Expanded by default; chevron rotates to indicate state
  - Pin, Refresh, and Browse buttons remain independently clickable

## [0.8.3] - 2026-02-10

### Improved

- **Dashboard UX polish**: Improved layout and feedback for the Session Summary and Session tabs
  - Moved "Generate AI Narrative" button to top of Summary tab, immediately after the metrics row, so it's visible without scrolling
  - Added progress notification with time estimate when generating narratives (VS Code notification + inline spinner with "~15-30s" message)
  - Reorganized Session tab from one monolithic "Session Details" section into three thematic groups:
    - **Session Activity** — Activity Timeline, File Changes, Errors
    - **Performance & Cost** — Model Breakdown, Tool Analytics, Tool Efficiency, Cache Effectiveness, Advanced Burn Rate
    - **Tasks & Recovery** — Task Performance, Recovery Patterns
  - Promoted richer panels (Task Performance, Cache, Recovery, etc.) from nested collapsibles to always-visible sections within their group — one click to expand, no double-expand needed

## [0.8.2] - 2026-02-07

### Added

- **Kanban Board**: TaskCreate/TaskUpdate activity now appears in a dedicated Kanban view
  - Groups tasks by status with real-time updates
  - Collapsible columns with hidden-task summaries

## [0.8.1] - 2026-02-07

### Fixed

- **Mind map layout recovery for dense subagent graphs** ([#8](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/8))
  - Added a **Reset Layout** control to rebuild the D3 simulation and recenter on the main session node without refreshing the view
  - Tuned force behavior to keep clusters compact and readable (localized many-body repulsion, adaptive link distance/collision spacing, gentle x/y centering)

## [0.8.0] - 2026-02-04

### Added

- **CLAUDE.md Suggestions**: AI-powered session analysis for optimizing Claude Code usage
  - Analyzes session patterns to detect recovery strategies (when Claude gets stuck and how it recovers)
  - Generates best practices and suggestions for your CLAUDE.md file
  - Progress UI with collapsible suggestion panels in the dashboard
  - Helps you learn from your own Claude Code sessions

### Changed

- Refactored prompts to use XML tags for better AI instruction structure

## [0.7.10] - 2026-02-03

### Added

- **Historical Analytics**: Retroactive data import from existing Claude Code sessions
  - Import token usage, costs, and tool statistics from completed sessions
  - Enables trend analysis across multiple sessions
- **Response Latency Tracking**: Real-time latency metrics in dashboard
  - Track request-to-response timing for Claude API calls
  - Visualize latency trends over the session
- **Task Nodes in Mind Map**: Task tool calls visualized as distinct nodes
  - Spawned Task agents appear as nodes with their descriptions
  - Shows task type and status in the mind map
- **Dashboard UX**: Improved metric button layout and sizing
  - Better visual hierarchy for metric controls
  - More consistent button sizing across the dashboard

## [0.7.9] - 2026-02-02

### Fixed

- **Custom folder session auto-discovery**: Fixed automatic detection of new sessions (e.g., after `/clean`) when monitoring a custom folder
  - `performNewSessionCheck()` now respects the custom session directory instead of always using the workspace path

## [0.7.8] - 2026-02-02

### Added

- **Mind Map: Directory & Command Nodes**: Grep/Glob and Bash tool calls now show their targets in the mind map
  - Directory nodes (brown) show paths searched by Grep/Glob tools
  - Command nodes (red) show command types executed by Bash (git, npm, docker, etc.)
  - Tooltips display detailed context:
    - Directory nodes show search patterns used (e.g., `*.ts`, `TODO`)
    - Command nodes show actual commands executed (e.g., `npm install`, `git status`)
  - Node sizes scale with usage frequency
- **Mind Map: Auto-Focus on Activity**: Mind map automatically pans to show new activity
  - Focuses on newly added nodes or the latest tool-to-file/URL connection
  - Preserves user's zoom level while adjusting pan position
  - Smooth easing animation for comfortable viewing

### Fixed

- **Custom folder new session detection**: Browsing to a custom folder now properly detects new sessions when Claude Code starts
  - Previously, discovery polling used the workspace path instead of the custom directory
  - Now correctly watches and polls the custom directory for new sessions
  - Entering discovery mode (waiting for session) works correctly with custom paths
- **Folder picker prioritization**: The "Browse Session Folders" list now prioritizes the current VS Code workspace
  - Exact workspace match appears first
  - Subdirectories of the workspace appear next
  - Other folders sorted by most recent activity
- **Session dropdown custom folder**: Session dropdown now correctly shows sessions from the selected custom folder instead of the workspace folder

## [0.7.7] - 2026-02-02

### Added

- **Browse Session Folders**: Manually select any Claude project folder to monitor, regardless of workspace path
  - New "Browse..." button in the Session Analytics dashboard next to the session dropdown
  - Command palette: "Sidekick: Browse Session Folders..." to browse all Claude project folders in `~/.claude/projects/`
  - Shows decoded human-readable paths, session counts, and last activity time
  - Selection persists across VS Code restarts (stored per-workspace)
  - Custom path indicator shows when using a manually selected folder
  - "Reset to Auto-Detect Session" command to clear custom selection and revert to workspace-based discovery
  - Useful when Claude Code is running in a subdirectory or different path than your VS Code workspace
- **Token Usage Tooltips**: Hover over token metrics to see quota projections and estimated time to exhaustion
- **Activity Timeline Enhancements**: Claude's text responses now visible in the activity timeline alongside tool calls
- **Mind Map Subagent Visibility**: Spawned Task agents now appear as distinct nodes in the mind map visualization
- **Dynamic Node Sizing**: Mind map nodes scale based on content length for better visual hierarchy
- **Latest Link Highlighting**: Most recent connections in the mind map are visually emphasized
- **Line Change Statistics**: Files Touched tree view and mind map now show +/- line change counts

### Fixed

- **Git Repository Detection**: Improved detection for nested git repositories

## [0.7.6] - 2026-01-31

### Added

- **Subscription Quota Display**: View Claude Max subscription usage limits directly in the Session Analytics dashboard
  - Two semi-circular gauges showing 5-hour and 7-day quota utilization
  - Color-coded thresholds: green (<50%), orange (50-79%), red (≥80%)
  - Countdown timers showing when each quota resets (e.g., "Resets in 2h 15m")
  - Reads OAuth token from Claude Code CLI credentials (`~/.claude/.credentials.json`)
  - Auto-refreshes every 30 seconds when dashboard is visible
  - Gracefully hidden when using API key mode or no OAuth token available

## [0.7.5] - 2026-01-30

### Fixed

- **Subdirectory session discovery**: Session monitoring now finds Claude Code sessions started from subdirectories of the workspace ([#7](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/7))
  - When VS Code workspace is `/project` but Claude Code starts from `/project/packages/app`, the extension now correctly discovers and monitors that session
  - Uses prefix-based matching with most-recently-active selection when multiple subdirectory sessions exist
  - Prevents false positives (e.g., `/project` won't match `/project-v2`)
  - Added `subdirectoryMatches` and `selectedSubdirectoryMatch` to session diagnostics for debugging

## [0.7.4] - 2026-01-30

### Added

- **Mind Map URL Nodes**: WebFetch and WebSearch calls now appear as clickable nodes in the session mind map
  - URLs display as cyan nodes showing the hostname (e.g., `example.com`)
  - Search queries display truncated query text
  - Click URL nodes to open in your default browser
  - Click search query nodes to search Google
  - File nodes remain clickable to open in VS Code editor
  - Visual feedback with pointer cursor and hover brightness effect

## [0.7.3] - 2026-01-29

### Added

- **Timeout Manager**: Centralized, context-aware timeout handling across all AI operations
  - Configurable timeouts per operation type (inline completion, transform, commit message, etc.)
  - Auto-adjustment based on context/prompt size
  - Progress indication with cancellation support
  - "Retry with longer timeout" option when requests timeout
- **New Settings**:
  - `sidekick.timeouts.inlineCompletion`: Timeout for inline completions (default: 15s)
  - `sidekick.timeouts.transform`: Timeout for code transforms (default: 60s)
  - `sidekick.timeouts.commitMessage`: Timeout for commit message generation (default: 30s)
  - `sidekick.timeouts.documentation`: Timeout for documentation generation (default: 30s)
  - `sidekick.timeouts.explanation`: Timeout for code explanations (default: 45s)
  - `sidekick.timeouts.errorExplanation`: Timeout for error explanations (default: 30s)
  - `sidekick.timeouts.inlineChat`: Timeout for inline chat (default: 60s)
  - `sidekick.timeouts.preCommitReview`: Timeout for pre-commit review (default: 60s)
  - `sidekick.timeouts.prDescription`: Timeout for PR description generation (default: 45s)

### Changed

- All AI services now use TimeoutManager for consistent timeout behavior
- Added AbortSignal support to completion options for proper request cancellation

## [0.7.2] - 2026-01-29

### Fixed

- **Session path encoding on Windows/Mac**: Fixed issue where session monitoring couldn't find Claude Code sessions on some systems ([#6](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/6))
  - Improved path encoding to handle colons, slashes, and underscores correctly
  - Added 3-strategy discovery fallback when computed path doesn't match
  - Added session directory to diagnostics command for debugging

## [0.7.1] - 2026-01-29

### Fixed

- **Silent timeout on inline completions**: Completions that timed out would silently fail with no user feedback ([#5](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/5))
  - Now shows a warning notification when requests timeout, with options to open settings or view logs
  - Added `TimeoutError` class that survives the error chain for proper identification
  - Other completion errors now also show user-friendly messages

### Added

- **New Setting**: `sidekick.inlineTimeout` - Configurable timeout for inline completions (default: 15s, was hardcoded 30s)
  - Increase if you frequently experience timeouts when Claude servers are slow
  - Range: 5-120 seconds

### Changed

- Reduced default inline completion timeout from 30s to 15s for faster feedback when servers are slow

## [0.7.0] - 2026-01-29

### Added

- **Claude Code Session Monitor**: A comprehensive real-time analytics dashboard for monitoring Claude Code sessions
  - **Session Analytics Dashboard**: Track token usage, costs, and session activity in a dedicated sidebar panel
    - Real-time token consumption and cost tracking with model-specific pricing
    - Context window gauge showing input/output token usage vs. limits
    - Session selector dropdown to switch between active and recent sessions
    - Activity timeline displaying user prompts, tool calls, errors, and subagent spawns
    - Tool analytics with categorization (file operations, search, bash commands, etc.)
    - Automatic session discovery when Claude Code starts new sessions
  - **Mind Map Visualization**: Interactive D3.js force-directed graph showing session structure
    - Visualizes conversation flow, tool usage, and file relationships
    - Interactive nodes for exploring how Claude navigates your codebase
    - Real-time updates as the session progresses
  - **Latest Files Touched**: Tree view showing files modified during Claude Code sessions
    - Quick access to recently edited files
    - Shows file status (created, modified, deleted)
  - **Subagents Tree**: Monitor spawned Task agents during complex operations
    - Track subagent status (running, completed, failed)
    - View subagent prompts and results
  - **Status Bar Metrics**: Real-time session status in the VS Code status bar
    - Shows active session indicator and quick access to dashboard
  - **New Commands**:
    - `Sidekick: Open Session Dashboard` - Open the analytics dashboard
    - `Sidekick: Start Session Monitoring` - Begin monitoring Claude Code sessions
    - `Sidekick: Stop Session Monitoring` - Pause monitoring
    - `Sidekick: Refresh/Find Session` - Discover new sessions
  - **Activity Bar Integration**: New "Session Monitor" icon in the activity bar with all monitoring views
- **New Setting**:
  - `sidekick.enableSessionMonitoring`: Enable/disable Claude Code session monitoring (default: true)

### Technical

- Added JSONL parser with line buffering for efficient session log parsing
- Added session path resolver for cross-platform Claude Code directory detection
- Added model pricing service with accurate per-token cost calculation
- Added burn rate calculator for token consumption tracking

## [0.6.0] - 2026-01-26

### Added

- **Generate Documentation**: Automatically generate JSDoc/docstrings for functions, classes, and methods

  - Press `Ctrl+Shift+D` (Cmd+Shift+D on Mac) with cursor in a function
  - Supports all major languages (TypeScript, JavaScript, Python, etc.)
  - Configurable model via `sidekick.docModel` (default: haiku)

- **Explain Code**: Get AI-powered explanations for selected code

  - Press `Ctrl+Shift+E` (Cmd+Shift+E on Mac) with code selected
  - Five complexity levels: ELI5, Curious Amateur, Imposter Syndrome, Senior, PhD Mode
  - Rich webview panel with markdown rendering
  - Regenerate with custom instructions
  - Configurable model via `sidekick.explainModel` (default: sonnet)

- **Error Explanations**: Understand and fix errors with AI assistance

  - Lightbulb quick action on diagnostics: "Explain Error with AI"
  - "Fix Error with AI" command applies suggested fixes directly
  - Five complexity levels for explanations
  - Configurable model via `sidekick.errorModel` (default: sonnet)

- **Quick Ask (Inline Chat)**: Ask questions about code without leaving the editor

  - Press `Ctrl+I` (Cmd+I on Mac) to open quick input
  - Ask questions or request code changes
  - Diff preview for proposed changes with Accept/Reject
  - Context-aware: uses selected code or cursor context
  - Configurable model via `sidekick.inlineChatModel` (default: sonnet)

- **Pre-commit AI Review**: Review your changes before committing

  - Click the eye icon in Source Control toolbar
  - AI analyzes staged/unstaged changes for issues
  - Highlights bugs, security concerns, code smells
  - Results shown as inline decorations in editor
  - Configurable model via `sidekick.reviewModel` (default: sonnet)

- **PR Description Generation**: Generate pull request descriptions automatically

  - Click the PR icon in Source Control toolbar
  - Analyzes all commits on your branch vs base branch
  - Generates summary, change list, and test plan
  - Copies to clipboard, ready to paste
  - Configurable model via `sidekick.prDescriptionModel` (default: sonnet)

- **Context Menu Submenu**: All Sidekick commands organized under "Sidekick" submenu

  - Quick Ask, Generate Docs, Explain Code, Explain Error, Fix Error, Transform, RSVP Reader
  - Complexity level submenus for Explain Code and RSVP Reader

- **Completion Hint**: Visual indicator suggesting AI completion shortcut

  - Shows hint at cursor after typing stops
  - Configurable delay via `sidekick.completionHintDelayMs` (default: 1500ms)
  - Toggle via `sidekick.showCompletionHint` (default: true)

### Fixed

- **Claude CLI path resolution**: Fixed "Claude Code native binary not found" error when Claude is in PATH but not in common installation directories ([#4](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/4))
  - Now uses `which` (Unix) or `where` (Windows) to resolve the absolute path
  - Better error messages with installation instructions

### Changed

- Shortened "Explain Code" command title for cleaner context menus
- Bidirectional integration between Explain Code and RSVP Reader (read explanations in RSVP mode)

## [0.5.0] - 2025-01-24

### Added

- **RSVP Reader**: Speed reading with AI-powered explanations for selected text
  - Select text and press `Ctrl+Shift+R` (Cmd+Shift+R on Mac) to open the RSVP Reader panel
  - Word-by-word display with ORP (Optimal Recognition Point) highlighting reduces eye movement and increases reading speed
  - Adjustable reading speed from 100-900 WPM with real-time controls
  - **Five AI explanation complexity levels**:
    - **ELI5** - Complete beginner explanations with simple analogies
    - **Curious Amateur** - Learning mode with defined technical terms
    - **Imposter Syndrome** - Fill knowledge gaps, assume basic familiarity (default)
    - **Senior** - High-level summary, skip basics, highlight key details
    - **PhD Mode** - Expert-level analysis without simplification
  - **Dual content modes**: Toggle between original text and AI-generated explanation
  - **Two reading modes**: RSVP (word-by-word) or full-text scrollable view
  - **Context menu integration**: Right-click selected text → "Sidekick: RSVP Reader" submenu
  - **Rich keyboard controls**:
    - Space: Play/Pause
    - Left/Right arrows: Navigate words
    - Up/Down arrows: Adjust speed (±50 WPM)
    - R: Restart from beginning
    - O: Toggle original/explanation
    - F: Toggle full-text mode
  - Regenerate explanations with custom instructions
  - Intelligent content classification (prose/technical/code) for tailored explanations
  - VS Code theme-aware UI with dark/light mode support
- **New Settings**:
  - `sidekick.rsvpMode`: Default reading mode (direct/explain-first)
  - `sidekick.explanationComplexity`: Default AI explanation level
  - `sidekick.explanationModel`: Model for explanations (haiku/sonnet/opus, default: sonnet)

## [0.4.0] - 2025-01-21

### Added

- **AI Commit Message Generation**: Generate commit messages from your staged changes with a single click
  - Sparkle button in Source Control toolbar triggers generation
  - Analyzes git diff to create contextual commit messages
  - Supports Conventional Commits format or simple descriptions (`sidekick.commitMessageStyle`)
  - Configurable model selection (`sidekick.commitMessageModel`, defaults to Sonnet)
  - Default guidance setting for consistent commit style (`sidekick.commitMessageGuidance`)
  - Regenerate with custom guidance (e.g., "focus on the bug fix", "make it shorter")
  - Automatically filters out binary files, lockfiles, and generated code from diff analysis
  - Intelligent diff truncation at file boundaries for large changesets
- **New Settings**:
  - `sidekick.commitMessageModel`: Model for commit messages (haiku/sonnet/opus, default: sonnet)
  - `sidekick.commitMessageStyle`: Format style (conventional/simple, default: conventional)
  - `sidekick.commitMessageGuidance`: Default guidance applied to all commit messages
  - `sidekick.showCommitButton`: Toggle visibility of the commit message button

## [0.3.2] - 2025-01-21

### Added

- **Custom Claude CLI path setting** (`sidekick.claudePath`): Specify a custom path to the Claude CLI executable for non-standard installations (pnpm, yarn, volta, etc.)
- **Auto-detection of common CLI paths**: Extension now checks common installation locations (pnpm, yarn, volta, npm global, Homebrew) before falling back to PATH

### Fixed

- Fixed "Claude Code CLI not found" error for users who installed Claude CLI via pnpm, yarn, or other package managers ([#3](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/3))
- Improved error message with instructions for setting custom CLI path

## [0.3.1] - 2025-01-21

### Added

- Demo GIFs in README for better feature visibility
- Social media preview image

### Fixed

- Minor documentation improvements

## [0.3.0] - 2025-01-21

### Added

- **Status Bar Menu**: Click the status bar to access all extension options
  - Enable/Disable completions
  - Configure Extension settings
  - View Logs
  - Test Connection
  - Set API Key
- **View Logs command**: Debug completion issues with the new output channel
- **Test Connection command**: Verify API connectivity before troubleshooting
- **Prose file support**: Markdown, plaintext, HTML, XML, LaTeX files now automatically use multiline mode with higher character limits
- **Model display**: Status bar now shows the current inline model (e.g., "Sidekick haiku")

### Changed

- **Debounce default**: Increased from 300ms to 1000ms for less aggressive completions
- **Improved prompts**: Better prompt engineering to reduce meta-responses and improve completion quality
- **Character limits**: Prose files allow up to 2000 chars (single-line) / 3000 chars (multiline); code files allow 500/800 chars

### Fixed

- Reduced "I'll complete this..." and other meta-commentary in completions
- Better handling of code fence removal in responses
- Improved truncation logic for long responses (truncates at logical boundaries)

## [0.2.0] - 2025-01-10

### Added

- **Code Transform feature**: Select code and press `Ctrl+Shift+M` / `Cmd+Shift+M` to transform it
- Independent model selection for inline completions and transforms
- Transform uses Opus by default for highest quality
- Context lines configuration for transforms (`sidekick.transformContextLines`)
- API key authentication mode as alternative to Max subscription

### Changed

- Rebranded from "Claude Code Max" to "Sidekick for Max"
- Inline completions use Haiku by default (fastest)
- Transforms use Opus by default (highest quality)

## [0.1.0] - 2025-01-09

### Added

- Initial release
- Inline code completions with ghost text
- Accept completions with Tab, dismiss with Escape
- Manual trigger: `Ctrl+Shift+Space` / `Cmd+Shift+Space`
- Toggle completions via status bar
- Support for Haiku, Sonnet, and Opus models
- Debounced completion requests
- Request cancellation for stale completions
- In-memory LRU cache for repeated contexts
- Claude Max subscription integration via Claude Code CLI
