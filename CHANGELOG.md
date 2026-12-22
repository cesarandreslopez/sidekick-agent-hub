# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.36.0] - 2026-12-21

### Added

- Compare saved Claude Code, Codex and Gemini CLI logins with `sidekick quota --accounts --refresh`. Read the cache with `--accounts --json` and inspect model limits with `--model`. Eligible Claude and Codex credits can be redeemed interactively with `--redeem` after confirmation.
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

Sidekick now estimates costs offline for Claude Opus and Sonnet 5.6, GPT-6.3 Astra (including Law and Healthcare), and Antigravity's Gemini Carbon, Neon, Helium and Hydrogen. Inference defaults are unchanged.

### Added

- Context limits, cache rates and model labels for the new IDs, including Antigravity effort suffixes. Astra switches to long-context rates above 272,000 prompt tokens.
- Antigravity Orchestrator labels for Neon and Carbon. Mixed runs use individual model usage when available. An Orchestrator ID alone carries no blended price.

### Fixed

- Dated and effort-suffixed models use the most specific available price and published context limit, even with an older downloaded catalog.
- Gemini CLI thinking tokens count once in cost estimates. The first usage report after upgrading reads each session once to rebuild the v5 cache. Gemini Argon uses its December standard rates.
- Explicit Claude API requests to Sonnet 5.6 use low effort for short tasks and omit the unsupported `between_tools` setting.

## [0.34.2] - 2026-11-28

Brings **Antigravity (`agy`)** quota to full parity with Claude and Codex—fetching live quota out of the box without requiring `statusLine` setup—and clearly differentiates **Gemini** vs **Claude/GPT** quota buckets across every surface.

### Added

- **Out-of-the-box live Antigravity quota via `agy -p /usage`.** `fetchAntigravityQuotaFromCli()` invokes the official `agy -p /usage --output-format json` print command with `AGY_CLI_DISABLE_AUTO_UPDATE=true` (0 tokens consumed, no conversation created, no background auto-update downloads) whenever no fresh (<5 min) snapshot exists or `--refresh` is passed. Works across `sidekick quota --all`, `sidekick quota --provider agy`, `sidekick dashboard`, `sidekick mcp`, and the VS Code Session Analytics dashboard without requiring `statusLine` setup (`sidekick statusline` remains an optional zero-latency cache).
- **Headline bucket labels in `state.json`.** Added optional `fiveHourLabel` and `sevenDayLabel` fields to `StateFileQuota` (`state.json` schema v1, strictly additive).

### Fixed

- **Clear per-family Antigravity bucket labels everywhere.** Renamed `3p` buckets to `Claude/GPT` (`5-Hour (Gemini)`, `Weekly (Gemini)`, `5-Hour (Claude/GPT)`, `Weekly (Claude/GPT)`) and fixed label preservation across every consumer: `sidekick statusline` (`formatter.ts`), `sidekick today`, `sidekick dashboard` (primary extra rows, "Other Subscriptions" secondary summary, and threshold notices), `state.json`, and VS Code (card hover tooltips and threshold notifications).
- **Antigravity epoch-0 sentinels & snapshot overwrite.** Rejected `1970-01-01T00:00:00Z` / `reset: 0` sentinel timestamps, ranked active buckets ahead of unused pools, prevented same-timestamp stripped history writes from clobbering snapshot labels/`windowMs`, updated `statusline`'s `sameWindows()` dedup check, and taught `quotaSampleExpired()` to ignore epoch-0 sentinels and check `limits[]`.

## [0.34.1] - 2026-11-28

Cleans up Antigravity (`agy`) quota output when `statusLine` is not yet configured and updates the `statusLine` setup snippet.

### Fixed

- **Antigravity quota presentation.** Unconfigured or expired Antigravity quota states now classify as informational setup/refresh guidance (`severity: 'info'`) in `describeQuotaFailure()` instead of falling through to a generic `"Unexpected quota response ... This failure is not classified as retryable."` error across CLI and VS Code surfaces.
- **`sidekick quota --all` noise.** `sidekick quota --all` now only renders the Antigravity section in text output when a status-line sample exists or `~/.gemini/antigravity-cli/settings.json` explicitly configures `statusLine` for `sidekick` (detected via `isAntigravityStatuslineConfigured()`). Running `sidekick quota --provider agy` (or `antigravity`) explicitly still displays the informational setup instructions.
- **Antigravity `statusLine` snippet & plan tier.** Updated the setup hint, `sidekick statusline --help`, and documentation to include `"type": "command"` and `"stack_with_default": true` so Sidekick's status line stacks cleanly underneath Antigravity's built-in bar. `parseAntigravityStatuslinePayload()` now also reads `plan_tier` and `account.plan_tier`.

## [0.34.0] - 2026-11-27

Subscription quota, session monitoring, and multi-account support for **Google Gemini CLI** (`gemini` / `gemini-cli`) and **Google Antigravity** (`antigravity` / `agy`).

### Added

- **Gemini CLI subscription quota (`--provider gemini` / `gemini-cli`).** Reads OAuth credentials from `~/.gemini/oauth_creds.json` (honouring `GEMINI_CLI_HOME`), calls Google Cloud Code Assist (`loadCodeAssist` + `retrieveUserQuota`), maps 24-hour Pro and Flash buckets onto the headline quota gauges (`Pro (24h)` / `Flash (24h)`), preserves per-model buckets in `limits[]`, and surfaces subscription tier labels (`Free`, `Gemini Code Assist Standard`, `Gemini Code Assist Enterprise`). Expired access tokens refresh automatically under a file lock when client credentials are provided (`GEMINI_OAUTH_CLIENT_ID` / `GEMINI_OAUTH_CLIENT_SECRET`) or discovered from a locally installed `gemini` CLI, falling back cleanly to cached snapshots when unavailable.
- **Antigravity (`antigravity` / `agy`) zero-network quota probe.** `sidekick statusline` now detects Antigravity's documented `statusLine` stdin JSON payload (`product: "antigravity"`, `quota` buckets, `rate_limits`, `context_window`, `model`, `conversation_id`, `cwd`), persists snapshots to `quota-snapshots.json` and `quota-history/`, updates `state.json` (`quota.antigravity`), and records conversation-to-workspace mappings. Configure `"statusLine": { "command": "sidekick statusline" }` in `~/.gemini/antigravity-cli/settings.json` to feed live Antigravity quota into `sidekick quota --provider antigravity` (or `agy`), `sidekick quota --all`, `sidekick quota history`, and both dashboards with zero network calls.
- **Gemini CLI & Antigravity session monitoring.**
  - `GeminiProvider` monitors `~/.gemini/tmp/<project>/chats/session-*.jsonl` and legacy `session-*.json` files (handling inclusive `tokens.input` with `cached` subtracted and `thoughts` tracked separately).
  - `AntigravityProvider` monitors `~/.gemini/antigravity[-cli]/brain/<id>/.system_generated/logs/transcript.jsonl` (`USER_INPUT`, `PLANNER_RESPONSE`, `GENERIC` tool outputs, thinking blocks, and additive token usage).
  - Both providers are selectable in VS Code (`sidekick.sessionProvider`: `gemini`, `antigravity`), the dashboard provider dropdown, and all CLI commands (`--provider gemini`, `--provider gemini-cli`, `--provider antigravity`, `--provider agy`).
- **Gemini CLI multi-account management.** `sidekick accounts` (`list`, `add`, `switch`, `login`, `remove`, `undo`, `env`, `shell`, `doctor`) and the VS Code Accounts view / status bar / quick pick now manage multiple Gemini CLI accounts using isolated `GEMINI_CLI_HOME` profiles and backed-up OAuth credentials. Antigravity remains monitored-only for accounts because its credentials are OS-keychain-managed.
- **Cross-provider quota visibility.**
  - **VS Code Dashboard**: Displays a compact provider pill switcher (`Claude`, `Codex`, `Gemini`, `Antigravity`, `z.ai`) inside the Subscription Quota tile whenever two or more providers have quota data, and adds `Gemini CLI` and `Antigravity` rows to the 13-week quota-history heatmap.
  - **CLI & TUI Dashboard**: `sidekick quota --all` auto-includes Gemini CLI (when credentials or a snapshot exist) and Antigravity (when a snapshot exists or Antigravity is installed); `sidekick dashboard` shows secondary subscriptions alongside the active session and writes `quota.gemini` / `quota.antigravity` to `state.json`.
- **Gemini 4 model context baselines.** Added `gemini-4-neon` and `gemini-4-hydrogen` (`1M` context window) to the offline model context table.

### Changed

- **Inference provider auto-detection.** `sidekick.inferenceProvider` remains `claude-max | claude-api | opencode | codex` in 0.34.0; automatic inference detection skips `gemini` and `antigravity` cleanly when those are the most recently active session providers.
- **Public service status checks.** Narrowed Statuspage polling (`fetchProviderServiceStatus`) to `claude-code` and `codex` (`ServiceStatusProviderId`) so Gemini CLI and Antigravity sessions do not issue invalid Statuspage requests.

## [0.33.5] - 2026-11-19

Support for OpenAI's GPT-6.2 models, which Codex now lists first.

### Added

- **GPT-6.2 Sol, Astra and Astra Law are priced offline.** Costs and context gauges no longer need the online price catalog for them. Before, they showed as unpriced offline and their context gauge assumed 200K tokens. Per million input / output tokens:
  - GPT-6.2 Astra: $8 / $40, with $0.40 cache reads and $10 cache writes.
  - GPT-6.2 Sol: $2 / $10, with $0.10 cache reads and $2.50 cache writes, the same as GPT-6.1 Sol.
  - GPT-6.2 Astra Law: the same as Astra for now.

  All three switch to long-context rates above 272K prompt tokens and take up to 922K input tokens. Codex sessions still show the smaller window Codex reports for the account.

### Changed

- **VS Code: Codex tier defaults.** `balanced` is now GPT-6.2 Sol (was GPT-6.1 Sol) and `powerful` is GPT-6.2 Astra (was GPT-6 Astra). `fast` stays GPT-6 Luna, because there is no GPT-6.2 Luna. Both new models reject reasoning effort `none`, and Sidekick already sends `low` at the lowest. To keep the previous models, set `gpt-6.1-sol` or `gpt-6-astra` as a literal model ID. Do the same if your Codex CLI does not yet offer the GPT-6.2 models.
- **GPT-6 Rosalind and GPT-6 Astra Law follow OpenAI's promotional prices,** which OpenAI offers at least through December 31, 2026. Rosalind is $10 / $50, with $1.00 cache reads and $12.50 cache writes (was $15 / $75). Astra Law now has a long-context rate above 272K prompt tokens, $20 / $75. When the online price catalog is available, its rates still come first.

### Fixed

- **CLI: `sidekick accounts config auto-switch` says what it does.** The threshold is saved to `cli-config.json`, but nothing reads it yet: VS Code uses its own `sidekick.accounts.autoSwitchThreshold` setting. The confirmation used to say VS Code or the dashboard would act on it. The npm README is corrected too, along with its claim that `sidekick quota` shows the peak-hours line on every Claude plan (Ultra has no 5-hour limit, so it shows none).

## [0.33.4] - 2026-11-17

A documentation and media release. The extension, the CLI and the library behave exactly as in 0.33.3.

### Changed

- **New demo recordings.** The README and docs GIFs are re-recorded from the current products: the terminal dashboard following a live session (quota and the billing block, the activity map and its insights, the accounts overlay), `sidekick map --follow`, and a VS Code tour (Session Analytics, the Activity Map, usage history and the Accounts view), with fresh screenshots for the docs. A script in `demo/` records them against an invented session in a sandbox, so they can be made again for a later release. The old GIFs stay where they were, because the published pages of earlier versions still load them.
- **The READMEs say what Sidekick is first.** The root, VS Code (Marketplace and Open VSX), CLI (npm) and library READMEs open with what Sidekick shows and why it helps, and no longer repeat per-release notes; those stay in the changelogs.
- **Docs refresh.** The home page, quick start, session monitor, CLI guide, account switcher, peak hours, settings, provider and architecture pages now match 0.33.x. Corrections include: the MCP server has eight tools; `[` and `]` switch dashboard tabs; completions are on demand; the Project Timeline is VS Code only; Ultra has no five-hour window and `sidekick quota` shows no peak-hours line on it; the full list of stores in the Sidekick config folder; and the `tasks add`, `note add` and `decision add` options. New pages cover the Plans view and every VS Code command and keybinding.
- **Package descriptions** lead with monitoring, and the `claude-max` provider setting says it works on a Pro, Max or Ultra plan.

## [0.33.3] - 2026-11-17

A second UI and UX pass over the VS Code extension, the terminal dashboard and the CLI, made against 0.33.2. The audit drove the terminal for real in tmux and ran every CLI command, as well as reading the code. Fable checked each finding against the code before it was fixed, and reviewed the fixes before release.

### Changed

- **CLI: `sidekick doctor` exits with code 1 when the report is unhealthy.** It used to exit 0 for every report. "Attention" still exits 0. Scripts that run `doctor` will now see the failure.
- **CLI: `sidekick dashboard --session <id>` starts pinned.** It follows the session you named and does not jump to a newer one. This matches `sidekick map --follow --session`. Without `--session`, the dashboard still switches to a session that starts, and now tells you when it does.
- **CLI: the dashboard and `sidekick map --follow` exit with `128 +` the signal number when a signal stops them** (143 for SIGTERM, 129 for SIGHUP). They used to exit 0.
- **CLI: Codex usage reports keep each session's project.** Per-project totals for Codex sessions will change: sessions whose first line runs past 16 KiB used to be counted under no project.
- **CLI: option values are checked where you type them.** Unknown values for these options are now errors, where before they were silently accepted or ignored:
  - `context --fidelity`
  - `note add --type` / `--importance`
  - `notes --type` / `--status`
  - `dump --format` / `--width`
  - `quota history --window` / `--weeks`

  The window aliases `quota history` already accepted still work. `blocks --active` and `--recent` can no longer be combined with `--since`, which they used to silently ignore.

- **CLI: impossible dates and backwards windows are errors.** `--since 2026-13-45`, `--since 2026-02-30` and a `--since` later than `--until` used to roll over silently, or return an empty report.
- **VS Code: command titles.**
  - **Refresh/Find Session** is now **Find Session**.
  - **Open Terminal as Account…** and **Remove Account…** gained the ellipsis their pickers call for.
- **VS Code: dashboard labels say what they measure.**
  - History's week range is **Last 7 Days**, a rolling week.
  - The cache card shows **Cache Reads** and **Est. Cost Saved**.

### Fixed

- **Activity classification no longer crashes.** A shell command, MCP server, tool, model or agent named `constructor` or `__proto__` broke `sidekick report` and `sidekick map` with `…?.has is not a function`. It also dropped the rest of that read from the VS Code dashboard, and lost tool calls in the terminal dashboard. The shared classifier now handles every name, and each host keeps going if the activity recorder ever fails on an event. A model id of `__proto__` can no longer pollute `Object.prototype`.
- **VS Code: Session Analytics dashboard**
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
- **VS Code: other views**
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
- **VS Code: commands, editor actions and notifications**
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
- **Terminal dashboard (`sidekick dashboard`)**
  - **It keeps the session you chose.** A session you pick is no longer silently replaced by whichever other session writes next. The dashboard switches only to a session that starts after it opened, and says so ("Following new session … — p pins").
  - **Codex sessions load.** Picking a Codex session in the picker used to leave the splash waiting forever.
  - **Agents tab:** subagent tasks wrap into readable rows. Before, they broke into hundreds of one-character rows.
  - **Session picker:**
    - It fits any terminal size and follows resizes.
    - It pages with PgUp/PgDn, Home/End and `g`/`G`.
    - Its LIVE badge uses the same 2-minute rule as everywhere else.
    - Codex session ids can be told apart.
  - **Without colour (`NO_COLOR`):** the selected row in the picker, the actions menu and the accounts overlay is marked with `▸`, and the active filter mode is shown in brackets.
  - **Overlays and toasts:**
    - Overlays are opaque.
    - Toasts wrap instead of cutting off, and stack by height.
    - The report toast shows its full path for 8 seconds.
    - The help overlay shows the last error.
  - **Keys and selection:**
    - Holding `j`/`k` moves by the number of presses.
    - Pasted tabs and control characters no longer break the filter.
    - The selection starts on the session you opened.
    - The Timeline keeps following new events after you leave the tab and come back.
  - **AI Summary (`n`):**
    - The narrative belongs to its session.
    - An empty reply is reported as an error.
    - The provider CLI runs outside the project, so the summary no longer creates a new session there for the dashboard to jump to.
  - **Past sessions** show how long they ran and when they ended, instead of a clock that keeps counting.
  - **Readable on small screens:**
    - What's New shows whole entries.
    - The splash fits short terminals.
    - Plans rows can be told apart.
    - Files, Mind Map and AI Summary rows keep their layout when wrapped.
    - Times are local, and plurals are right.
  - **Errors and exits:**
    - A fatal error after the dashboard starts restores the terminal and exits 1 with the error.
    - A signal now exits with `128 +` its number (143 for SIGTERM).
- **CLI commands**
  - **Pipes and help:**
    - Piping into `head` or `less` ends quietly, instead of with an EPIPE stack trace.
    - Every subcommand's help lists the global options.
    - Subcommand typos get a suggestion.
    - `sidekick statusline --help` shows help.
  - **Tasks:**
    - `sidekick tasks` shows a reference that `sidekick tasks done` accepts, and lists open work first.
    - `tasks done` can complete tasks recorded from sessions.
    - An ambiguous reference lists its candidates.
  - **`sidekick today`:** it lists In Progress tasks, and its JSON carries exact counts.
  - **`sidekick stats`:**
    - "Last 7 days" means the last seven days.
    - Columns line up.
    - Long tool lists are cut to the top 15.
  - **Session labels:** they show what you typed, not `<local-command-caveat>`, `<pasted_content …>` or "Untitled session".
  - **`sidekick search`:** it reports the real project path.
  - **`decisions`, `context` and `notes`:**
    - No more `[nested value omitted]` placeholders, raw status names, or "for .".
    - `context` labels its usage block as covering all projects.
  - **Status line:** it shows Claude Code's rate limits even without a saved account.
  - **Messages:** error and empty-state messages say what to do next. For example, an unknown session points to `sidekick dump --list`, and `history` points Claude Code users to `dump --prompts`.

**Deferred** (larger redesigns, not in this release):

- grouping thousands in costs
- one date format across every command
- a single JSON output contract
- a shared view header across the webviews
- an Ink fix for toasts over wide (CJK) characters
- reading Claude Code's `ai-title` for session names

## [0.33.2] - 2026-11-15

A UI and UX pass over the VS Code extension and the terminal dashboard. An audit found about 130 defects across the dashboard, the other views, the extension's commands and settings, and the terminal UI. Each finding was checked against the code before it was fixed.

### Changed

- **BREAKING (VS Code): two default shortcuts moved off core VS Code shortcuts.** They shadowed **Trigger Parameter Hints** and **View: Toggle Problems**. Each new shortcut is the old one with a `Ctrl+K` / `Cmd+K` prefix. To keep the old shortcuts, rebind them in Keyboard Shortcuts (search "sidekick").

  | Command                             | Before                                 | Now                                                 |
  | ----------------------------------- | -------------------------------------- | --------------------------------------------------- |
  | `Sidekick: Trigger Completion`      | `Ctrl+Shift+Space` / `Cmd+Shift+Space` | `Ctrl+K Ctrl+Shift+Space` / `Cmd+K Cmd+Shift+Space` |
  | `Sidekick: Transform Selected Code` | `Ctrl+Shift+M` / `Cmd+Shift+M`         | `Ctrl+K Ctrl+Shift+M` / `Cmd+K Cmd+Shift+M`         |

  Transform and Generate Documentation no longer run in read-only editors.

- **Manual completions start at once.** `sidekick.debounceMs` now defaults to `0`. Inline completions only run when you ask for one, so the old one-second wait only delayed them. The docs no longer describe completions as automatic.
- **The terminal dashboard and `sidekick map --follow` use the alternate screen.** Your scrollback is no longer erased while they run, including in the session picker, and the terminal comes back as it was when you quit, is closed (SIGHUP) or is interrupted.
- **One number format.** Token counts read `12.3k`, `4.5M` and `1.2B` in both products. `sidekick-shared`'s `formatTokenCount()` gained the `B` suffix, and a value that rounds to `1000.0` of one unit is shown as `1.0` of the next (for example `999,950` → `1.0M`).

### Fixed

- **VS Code: Session Analytics dashboard**
  - Most Session-tab panels used to stop updating once the view loaded. These were File Changes, Errors, Context Attribution, turn and context charts, Analytics, Task Performance, Cache, Recovery, Tool Efficiency and Decisions. They now refresh every few seconds while a session runs, and expanded tools, error groups and timeline rows stay open.
  - The Summary tab no longer keeps the previous session's numbers. It reports the real context peak and counts API calls the same way as the Session tab. It shows "—" for Tasks Done when a session had no tasks.
  - Duration and tok/min stop at the last activity of an idle or past session. The Advanced Burn Rate trend can change again.
  - History tab:
    - The Health tab's Refresh button no longer empties History.
    - Drill-down shows where you are, with a way back, and stops jumping to the top range.
    - Days without activity appear on the axis, so the previous-period line lines up.
    - "By tool" plots tool calls, not message counts, on a call-count axis.
    - Stacked charts have a legend and named tooltips.
    - An empty range says so instead of offering to import history you already have.
  - Status and badges:
    - The status pill reads **Live**, **Viewing** or **No session**, matching the session list.
    - Context-health and truncation chips and the Activity and Decisions badges reset when you switch session.
    - A failed provider switch no longer freezes the session list.
  - Keyboard and screen readers:
    - Tool and error rows, the plan toggle, the drill-down back button, the What's New dialog and the info tooltips work from the keyboard.
    - Live numbers no longer re-announce every few hundred milliseconds.
  - Layout and text:
    - Large numbers, long paths and MCP tool names no longer push the cards and tables wider than the sidebar. Long decision lists scroll.
    - Charts follow theme changes.
    - The text is provider-neutral, plurals are right, and task statuses read "In Progress".
    - The word chart is labelled "Frequent Words" and skips stopwords.
    - Timeline search highlighting no longer corrupts escaped characters.
    - z.ai quota history is drawn.
    - The dashboard remembers its tab and History choices.
- **VS Code: other views**
  - **Conversation viewer and Tool Inspector:** tool rows start collapsed and toggle correctly. The views' content security policy had been stripping inline styles. The Conversation viewer has a Refresh button, and search highlights and opens its matches.
  - **Project Timeline:**
    - Session cards expand. Their inline click handlers were blocked.
    - OpenCode sessions appear.
    - The range buttons match the data.
    - A past session no longer shows as "Active".
  - **Explain:** uses the complexity you pick.
  - **Error panel:**
    - A late answer can't land under a newer error.
    - Apply Fix targets the right document (including on Windows) and applies once.
    - A failed fix says why.
    - Cancelling shows "Cancelled".
  - **Plans:**
    - No longer rebuilds and re-animates on every tool call or collapses what you opened.
    - Lists each Claude Code plan once.
    - Finds plans for workspace paths with dots or spaces.
  - **Kanban:**
    - Keeps carried-over tasks whose ids repeat in a new session.
    - Shows failed subagents.
    - Counts what it shows, and dates timestamps from earlier days.
    - "Archive All" is now **Clear Carried Over** and asks before removing anything.
  - **Mind Map:**
    - Subagent file and URL nodes open.
    - A **Follow** toggle stops it panning away while you inspect.
    - The graph centres correctly.
  - **Accessibility:** clickable headers, chips and legend items work from the keyboard. Activity Map insight rows keep focus. Plans status chips meet contrast.
  - **Monitoring-disabled placeholder:** shows one state at a time and offers the reload after you enable monitoring. Elements toggled with the `hidden` attribute now hide in every view, so the Activity Map's replay controls no longer appear before a session exists.
  - **Activity Map replay picker:** names sessions.
- **VS Code: commands, settings and status bar**
  - **Explain Error with AI** and **Fix Error with AI** from the editor context menu no longer fail. They find the error or warning at the selection.
  - **Quick Ask:**
    - Applies its edit to the code it was asked about, even if you moved the cursor.
    - Asks before applying large edits.
    - Its Preview leads somewhere.
    - Output channels no longer prefix answers with log timestamps.
  - **Cancelling AI actions:** commit messages, docs, review and PR descriptions are cancelled quietly, with one progress notification.
  - **Status bar:**
    - The "Sidekick" item shows whether inline completions are actually on.
    - Each of the three status bar items can be hidden on its own and has a spoken label.
  - **Walkthrough:** steps complete, and its **Add Knowledge Note** link works.
  - **Monitoring turned off:** commands now explain how to turn monitoring on instead of failing.
  - **Paths:**
    - The handoff pointer written into `CLAUDE.md` / `AGENTS.md` uses your real config folder.
    - Knowledge-note gutter icons work on Windows and in multi-root workspaces.
    - Latest Files Touched no longer lists deleted files or folders and opens relative paths correctly.
  - **Settings:** changing `sidekick.sessionProvider` offers a reload, and `sidekick.enableEventLog` applies at once. `sidekick.claudePath` and `sidekick.sidekickCliPath` are machine-scoped.
  - **Other commands:**
    - **Generate Session Summary** from the palette opens the Summary tab.
    - An expired active account can sign in again from the account picker.
    - Escape on the PR base-branch prompt cancels.
  - **Quota warnings:** they fire once per provider and window. They no longer repeat after a reload or when two providers report quota.
  - **CLI HTML report:** its filters, copy buttons and styles work when it opens inside VS Code.
  - **Small fixes:** event-stream tooltips, Auto-Detect marked as current, auto-switch toast wording, path diagnostics, setting descriptions and command titles.
- **Terminal dashboard (`sidekick dashboard`)**
  - **Fits 80×24 and smaller terminals:**
    - The help overlay, changelog overlay, status bar and both tab bars fit.
    - The panel tab bar shortens to abbreviations, then digits, and marks the active panel with `▸`.
    - The side list keeps its width, so mouse clicks land where they are drawn.
  - **Detail pane:**
    - Blank lines keep their height.
    - Long lines and JSON wrap into real rows, so scrolling and borders stay right.
    - Text in braces (`${HOME}`, JSON objects, agent text that happens to contain `{bold}`) is no longer read as a style tag.
  - **Active-session filter:** the default filter no longer hides tasks, notes and decisions that carry a session id. It follows the live session.
  - **Selection** stays on the same item as new events arrive.
  - **Keys:**
    - Help opened from the splash screen is visible.
    - PgUp/PgDn/Home/End scroll.
    - Mouse escape codes are no longer typed into the filter.
    - The filter's mode hints are accurate.
    - Help shows where each key applies.
    - The detail tab stays put when you move between items.
  - **Notices:** pins, a new session waiting while pinned, and the `r` report (with its path or error) are announced.
  - **Colours:** `NO_COLOR` is honoured. Grey and white text no longer vanish on light or Solarized themes. The account badge spells out its state.
  - **Status bar:** a kept filter stays visible when the row is tight, and the splash screen only advertises keys that work.
  - **Wording:** statuses read "In Progress".
  - **Clipboard:** copy works over SSH (OSC 52) and on Windows.
- **CLI commands**
  - `sidekick tasks --status in_progress` works.
  - Plurals are right ("1 session").
  - `sidekick stats` marks a partial cost total and suggests `sidekick import` when there is no history.

### Added

- **`sidekick-shared`:** `readClaudeCodePlanFiles()` entries carry `sessionIds`, every session that wrote the plan. `sessionId` keeps its meaning.

## [0.33.1] - 2026-11-13

### Fixed

- **Reading a large session froze whatever shared its event loop.** The Claude Code and Codex session readers read a session's whole unread range, decoded it and parsed every line in one synchronous stretch. The CLI dashboard, the VS Code extension host, or any host using `sidekick-shared` stalled for as long as one session took: about 0.3 s for a 120 MB file, and up to about 0.8 s on real transcripts. Sessions are now read in 1 MiB steps, and every async path yields between steps:
  - **Usage:** `sidekick daily`, `weekly`, `monthly`, `sessions` and `blocks`, and the CLI and VS Code billing blocks. On a 240 MB session the longest stall drops from 568 ms to 24 ms; on this project's real history, from 676 ms to 15 ms, with identical totals.
  - **Deadlines stop inside a session.** `collectUsageEvents()`'s `bounds.deadlineMs` and `signal` used to be checked only between sessions, so one large session could run far past the deadline. They are now checked between steps. With the usage cache on, what was read is kept and the next call continues that session. Results and cursors still never contain part of a session.
  - **CLI:** `sidekick import`, `sidekick search`, and the session reads of the dashboard and `sidekick map --follow`. On real data, search's longest stall drops from about 830 ms to under 50 ms with the same hits.
  - **VS Code:** attaching to a long session, and rebuilding after a session file is replaced, replays it in steps, so the extension host no longer freezes. Session search and the history backfill stay responsive too.
  - **Compressed Codex rollouts** (`.jsonl.zst`) are decompressed off the main thread.
- **Faster session parsing.** Lines Sidekick doesn't keep (attachments, queue operations, request blobs) are no longer checked against every event schema. Collecting usage over real history took about 40% less time, with identical results.

### Added

- **`sidekick-shared`:**
  - `SessionReader.readNewBounded(maxBytes)` reads a session in bounded steps (Claude Code and Codex readers).
  - `SessionProviderBase.searchInSessionAsync()` streams a session search.
  - `importSessionHistory({ signal })`.

## [0.33.0] - 2026-11-13

### Fixed

- **Cache writes on OpenAI-family models were priced at $0.** When usage arrives already split into disjoint buckets, a cache write on a GPT, o-series or Codex model whose catalog lists no write rate cost nothing. OpenAI bills those tokens as ordinary input, so they now cost the input rate. Zero write rates for other providers (Gemini, DeepSeek, GLM) are unchanged.
- **Codex cache writes were folded into input.** Codex reports `cache_write_input_tokens` inside its input count. The rollout parser, the compressed-rollout reader and the follow watcher ignored the field, so GPT-6.x cache writes (billed at 1.25× input) were priced as ordinary input. Every Codex path now separates them and bills them at the model's write rate. Sessions recorded so far report no cache writes, so existing totals don't change.
- **Unknown Codex errors kept no status.** A Codex error variant newer than Sidekick's list now keeps its HTTP status, so it is diagnosed by that status (a 503 is retryable, a 401 asks you to sign in) instead of as unknown.
- **CLI `--provider` values for quota and accounts were refused.** `sidekick quota --provider zai`, `quota history --provider claude` or `z.ai`, and `accounts list --provider all` failed with an invalid-choice error, because the root option checked every `--provider` on the line against the session providers. The root option now admits every value a command takes, and each command checks its own.

### Added

- **Model unavailable.** A request for a model that doesn't exist, or that the account can't use, is diagnosed as `model_unavailable`. The CLI and VS Code tell you to choose another model instead of reporting an unknown failure, and VS Code offers no retry.
- **`sidekick-shared` for external hosts:**
  - Agent homes and paths: `resolveAgentHomes({ agentCwds })` covers Claude Code sessions started with an empty `CLAUDE_CONFIG_DIR` (Claude Code 2.1.316 and later writes them under its start folder) and relative home variables; `classifyAgentTranscriptPath(path, { baseDirs })` accepts the relative transcript paths those sessions report; `readAgentVersion(path, { noFollow })`, `readAgentModel()`, `findClaudeSessionFile()` and `locateCodexRolloutFile()` join `sidekick-shared/agentPaths`, and `findCodexRolloutFile()` looks in the dated folders a thread id points to before walking the whole history.
  - Lean entries: `sidekick-shared/tokenEstimation` (one module) and `sidekick-shared/pricingHydration` (pricing-catalog hydration and observed context windows without the `/node` graph or Zod).
  - Usage: `bucketUsage()` groups by a caller-supplied `tag`, session rows carry `rootSessionId`, and collectors can drop compressed rollouts from a shared listing for one call.
  - Runtime lists `COST_SOURCES`, `PRICING_PROVENANCES` and `MOVING_MODEL_ALIASES`; `PROVIDER_FAILURE_DIAGNOSIS_BOUNDS` on `/providerFailure`; `CostComponent.tokensUnknown`; `{ noFollow }` on JSONL checkpoint capture and verification; and an auth-status `state` that never reads unparseable output as signed out.

## [0.32.2] - 2026-11-11

### Fixed

- **Top failing tools counted sessions several times.** The VS Code monitor ends a session again each time it switches back to it and whenever a window closes, and each end added another error-history record holding the session's failures so far. The **Failing Tools** card and `sidekick stats` added them all up, so a session's failures were counted once per end (about 4× too high on real data). Error history now keeps one record per session, the latest, and history written before this release is counted once per session too.
- **Leftover `*.tmp` files in the config folder.** A store write cut off by a closing VS Code window or an exiting process left `<file>.<pid>.<hex>.tmp` files behind. VS Code now finishes the session's writes before it shuts down (up to 3 seconds), a store update that changes nothing is no longer rewritten (a new process no longer rewrites `observed-context-windows.json` for a window it already holds), and leftovers older than a day are removed the next time their folder is written.

## [0.32.1] - 2026-11-11

### Fixed

- **Long-context prices in usage reports.** `sidekick daily`/`weekly`/`monthly`/`sessions`, `sidekick blocks`, the per-prompt costs of `sidekick dump --prompts`, the CLI and VS Code billing blocks, and `collectUsageEvents()` in `sidekick-shared` priced any usage event whose prompt passed a long-context threshold at the long-context rates, even when the event spans several model calls. This hit Codex token counts that carry only the running total (mostly older rollouts): the difference of two totals, or the total itself after the counter restarted, could pass 272K tokens on GPT-5.4 and later and be billed at the higher rates. Only one call's prompt selects a tier now, as in the dashboards since 0.32.0.
- The usage cache moves to version 4 (`*.v4.json`), so the first run after upgrading reads each session once. A `collectUsageEvents()` cursor stored by 0.32.0 returns every session once more, with `pricingChanged`, so callers that keep events receive the corrected costs.

## [0.32.0] - 2026-11-11

### Added

- **Activity Map.** A live and replayable map of what a coding agent is doing, for Claude Code, Codex and OpenCode. Every tool call pulses from the agent to one of eleven stations (you, model, memory, files, shell, network, browser, agents, skills, hooks, plan). Spokes wear in with use, the context window is a ring around the core, errors and denials stay on their station until the next prompt, subagents orbit, the main loop's route is drawn, and answers, model switches and compactions each leave a mark. Insights show each station's busy time, errors, denials and context weight (the tool output it fed into the context window), and detect retry streaks and back-and-forth loops such as edit ↔ test.
  - **VS Code:** an **Activity Map** view next to the Mind Map, and **Open Activity Map** for a large editor tab with insights and a replay bar (play, 1×/10×/60×, a scrubber with prompt, fault, compaction and model-switch markers). **Export Activity Map…** saves SVG or JSON. Settings under `sidekick.activityMap.*`: motion, layout, core name, labels, memory sources and station overrides.
  - **CLI:** `sidekick map --follow` draws the live map in any terminal split; `sidekick map --format text|svg|json` exports any moment of a session with `--at` (`+15m`, `-5m`, `50%`, a time of day, an ISO time); the dashboard gains panel **9** with Map and Insights tabs.
  - The **HTML session report** (CLI `report`, the dashboard's `r` key, and VS Code) includes the map, a station table and the detected patterns.
  - **MCP:** `sidekick mcp` adds `get_activity_map`, the active session's snapshot and insights, optionally with the SVG.
  - **`sidekick-shared/activity`:** pure, content-free records, reducer, timeline, insights and SVG and terminal renderers; `replayActivity()` on `/node`; wire schemas on `/schemas`. Labels carry names (a file's last two path parts, a host, a command's name), never content.
- **Session events keep more.** Claude Code hook outcomes and pushed memory (opt-in `includeActivitySignals`), permission decisions, Codex declined commands and patches, subagent ids, Claude Code compaction token counts and Codex context windows now reach `SessionEvent`; watchers gain `onSessionEvent`.
- **Models.** Claude Fable 5.2 and the Mythos family (5.2, 5.1, 5, preview) are parsed, priced and ordered. GPT-6 Cyber, Rosalind and Astra Law, GPT-5.6 and GPT-5.5 Cyber, and o4-mini are priced. A literal `fable` model setting selects Claude Fable 5.2 on the Claude API.
- **Long-context prices.** A request whose prompt (input plus cache reads and writes) exceeds 272K tokens on GPT-5.4 and later, or 100K on Claude Haiku 5.5, is priced at the long-context rates. Tiers apply per request, so a long session is charged more only for its long requests. The LiteLLM catalog's `*_above_<N>k_tokens` prices are read.

### Changed

- **Tier defaults.** On the Claude API and OpenCode, `fast` is Claude Haiku 5.5 and `balanced` Claude Sonnet 5.5 (`powerful` stays Opus 5.5); on Codex, `balanced` is GPT-6.1 Sol. Claude Max keeps the `haiku` / `sonnet` / `opus` aliases. Requests get per-model thinking and effort settings: inline completions and commit messages turn thinking off where the model allows it and use low effort otherwise, review and transform use medium effort, Codex inference passes `model_reasoning_effort`, and Claude Max uses the Agent SDK's effort option. The CLI's summaries use Claude Haiku 5.5.
- GPT-5.6, GPT-6 and GPT-6.1 context windows are 922K tokens (the API's maximum input), as the LiteLLM catalog already reported online, so offline gauges for these models read slightly fuller. Context windows Codex reports still take precedence.
- The pricing catalog cache is refreshed once after upgrading; offline, the previous cache keeps working without long-context tiers.
- VS Code and CLI dashboard checkpoints move to revision 6 (they now carry the activity log), so each session is replayed once after upgrading.
- `classifyTool()` maps `ApplyPatch` to `file_edit`, `Subtask` to `subagent`, `Lsp` to `search` and `TaskGet` to `planning`.
- Dependencies: Claude Agent SDK 0.2.141, OpenCode SDK 1.19.5, MCP SDK 1.32.2; the CLI moves to Zod 4.

### Fixed

- Claude Fable 5.2 was priced as Fable 5 ($10/$50 per million tokens with $1.00 cache reads); it is $8/$40 with $0.20 cache reads.
- Model sorting could depend on input order once GPT-6 specialty models (`gpt-6-rosalind`) were present; the comparison is now transitive.
- Dotted Claude ids (`claude-opus-4.8`, `claude-opus-4.7`, `claude-opus-4.6`, `claude-sonnet-4.6`) showed a 200K context window instead of 1M.
- `anthropic/claude-opus-5-5`, the OpenCode `powerful` default, was unpriced offline.
- `sidekick report --theme light` rendered the dark theme.
- A Claude API request the model refused returned an empty completion; the refusal is now reported.

### Security

- `dompurify` 3.4.17 in the VS Code webviews (XSS advisories), `@modelcontextprotocol/sdk` 1.32.2 and its HTTP dependencies in the CLI bundle, and `zod` 4.6.7 or later in `sidekick-shared` and the CLI (memory-exhaustion advisory). `npm audit` reports no high or critical advisories in any package.

## [0.31.0] - 2026-11-06

### Fixed

- **Usage stays current while a session is written.** Hosts that reuse their session providers (the VS Code and CLI billing blocks) read cached file sizes whenever a session's directory was unchanged, and appending to a file does not change its directory. Listings now re-stat every file.
- **Project-scoped usage counts only that project.** CLI `daily` / `weekly` / `monthly` / `sessions` / `blocks --project` and `sidekick-shared` `collectUsageEvents({ workspacePaths })` no longer count Codex sessions started in a parent folder or Claude Code project folders whose names only look alike.
- **Worktrees of bare and `--separate-git-dir` repositories** are found, so prompt history, tool-call origins and multi-root usage cover them.
- **Codex cache writes are no longer counted twice** in OpenAI-semantics usage normalization and prompt-history usage. Costs do not change.
- **Failed Codex commands keep their output** in prompt-history signals and `dump --prompts`; commands run without a shell wrapper are reported whole, and declined commands count as rejected.
- **Codex turns end in `sidekick-shared`'s session-activity detection** (observed-session collection) once a turn completes, instead of staying active until the five-minute staleness.
- **Model ordering** compares versions numerically (`5.10` above `5.9`, `claude-opus-4-10` above `4-5`) and keeps provider groups apart.
- **Codex error kinds** through Codex `rust-v0.167.0`: flex- and policy-capacity failures offer Retry; the approval-denial limit does not.

### Added

- `sidekick-shared`:
  - explicit agent homes (`homes`, `resolveAgentHomes()`);
  - `resolveGitWorktrees()`;
  - the dependency-free `sidekick-shared/agentPaths` entry, which includes transcript classification and agent-version reading;
  - Claude Code subagent path helpers;
  - strict usage `scope` and `excludeSynthetic`;
  - bounded, cursor-based `collectUsageEvents()`;
  - `listAgentSessions()` and a shared `listing` option;
  - `parentPromptOrdinal` on subagent usage and tool-call origins;
  - `createSessionProvidersFrom()` with per-provider factories;
  - `PROMPT_ORDINAL_SCHEME_VERSION`, with golden ordinal fixtures;
  - structured tool-error signals (`command`, `output`, `exitCode`, `toolUseId`) and `signalLimits`;
  - the Codex inherited-history boundary (`codexInheritedHistoryBoundary()`, `readCodexInheritedHistoryBoundary()`);
  - JSONL tail gaps and per-read checkpoints;
  - the `sidekick-shared/headless` parsers for `claude -p` stream-json and `codex exec --json`;
  - `classifyTurnState()` and Codex turn-lifecycle events;
  - `priceProviderUsage()`;
  - `boundedProviderFailureDiagnosisSchema`;
  - the single-module `sidekick-shared/providerIds` and `sidekick-shared/handoffUrl` entries.
- CLI `dump --prompts`: exit codes for failed commands, and per-prompt usage that includes subagent spend.

### Changed

- **Smaller bundles.** The shared schemas import Zod as a namespace, so its locales no longer ship. Net of this release's additions, the CLI bundle is about 175 KB smaller and the VS Code extension bundle about 145 KB smaller, and a `createSessionProviders()` bundle drops from 544 KB to about 330 KB minified.
- The VS Code Codex inference client parses `codex exec` output with the shared headless parser.
- `isMovingModelAlias()` matches `-latest`, `:latest` and `@latest` ids.
- **Provenance.** `sidekick-shared` and `sidekick-agent-hub` are published with npm provenance.

### Removed

- `sidekick-shared/pricing` no longer exports the deprecated `calculateCost*` helpers (still on the root and `/browser`). They double-count cached input and reasoning for OpenAI and Codex usage; use `priceProviderUsage()`.

## [0.30.3] - 2026-11-05

### Fixed

- Claude usage credits now show the balance apart from the spend limit. Sidekick printed `Extra usage $0.00 of $40.00 used`, where $40 is the organization's monthly spend limit (`extra_usage.monthly_limit`), so a $100 credit purchase looked like $40. `sidekick quota` and the VS Code dashboard now show `Usage credits $100.00 available`, read from the organization's prepaid-credits endpoint (the one Claude Code uses), and `Spend limit $0.00 of $40.00 used this month` on separate lines. When the balance cannot be read, the usage-credits line shows only whether credits are on and never substitutes the cap. The balance request is made only for plans that report usage credits.

### Added

- `sidekick-shared`: `QuotaExtraUsage.balance` / `balanceExpiresAt`, `fetchQuota(token, { organizationUuid })`, `fetchClaudePrepaidCredits()`, `parsePrepaidCredits()`, `readLiveClaudeOrganizationUuid()`, `formatUsageCreditBalance()`, `formatExtraUsageSpendLimit()`, and `QuotaPollerCredentials.organizationUuid`.

## [0.30.2] - 2026-11-03

### Fixed

- Codex child-rollout tool origins retain their workspace when embedded ancestor metadata is present, and metadata headers larger than 256 KiB no longer hide sessions or parent links (#20).
- Codex completed-item IDs now resolve to their session and prompt, with optional enclosing-call metadata when matching turn and call boundaries establish the relationship (#19).

## [0.30.1] - 2026-11-02

### Added

- **CLI update notice.** When a newer `sidekick-agent-hub` is on npm, one-shot commands such as `sidekick quota` end with `Update available: sidekick X → Y — run npm install -g sidekick-agent-hub` and a release-notes link on stderr. npm is asked at most every 4 hours. The answer, including a failed attempt, is cached in `update-check.json`, and the request runs alongside the command with a 2-second cap. The same version is announced at most twice a day, and a newer one right away. The notice never appears with `--json`, with piped or redirected output, in CI, or from `statusline`, `mcp` or `dashboard`. `today`, `history` and `--offline` runs only read the cache. `SIDEKICK_NO_UPDATE_NOTIFIER=1` (or `NO_UPDATE_NOTIFIER=1`) turns it off.
- **VS Code extension update notification.** The extension announces a newer version of itself 30 seconds after startup and then twice a day, with **Update** (installs it, then offers a window reload), **Release Notes**, and **Skip This Version**. It asks the registry the editor installs from: the Marketplace in VS Code, Open VSX in Cursor, VSCodium and other forks. The state is shared across windows, so a version is announced at most every 12 hours. **Sidekick: Check for Updates** checks on demand, and `sidekick.updateCheck.enabled` turns the automatic check off.

### Changed

- The CLI dashboard's version badge uses the same cache and check as the one-shot notice, and a failed npm check is no longer retried until the 4-hour interval passes.

## [0.30.0] - 2026-11-01

### Added

- **Codex subagents in every view.** Children started with Codex's `spawn_agent` appear in the VS Code Subagents view (labelled by nickname or task name, nested by depth, click to open the child rollout), the CLI Agents tab and mind map, and both task boards. Each one is linked to its spawn call and followed from launch to completion, including follow-up tasks, interrupts and failed spawns.
- **Compressed Codex sessions.** Codex compresses older rollouts to `.jsonl.zst`; Sidekick reads them when the runtime has Node's built-in zstd (Node 22.15 or later) and skips them as before otherwise.
- **Background agents that never report are settled.** Claude Code's stop markers, post-compaction task status and the subagent's meta file settle agents that never got a completion notification. An agent whose transcript ended cleanly and stayed quiet for 2 minutes shows "finished (no report)", and one whose parent session has been idle for more than 6 hours shows "ended"; both go back to running if the agent writes again. The CLI shows stopped, killed and failed agents distinctly.
- **`auto` and `dontAsk` permission modes** are recognized and labelled in the VS Code status bar and the CLI. The CLI dashboard shows the session's permission mode for the first time.
- **`sidekick-shared`:**
  - **Codex subagents:** `CodexRolloutParserOptions.includeSubagentActivity` and `subagentActivityFromEvent()`, `isCodexSubagentSpawnTool()`, `parseCodexSpawnLaunch()`, recursive `scanSubagents()` with `SubagentStats.filePath` / `spawnToolUseId` / `agentNickname` / `agentPath` / `parentAgentId` / `depth`.
  - **Stale agents:** `EventAggregator.applySubagentEvidence()`, `resolveSubagentDisplayState()` and `subagentDisplayLabel()`, `parseAgentsStoppedNotice()`, `taskStatusFromEvent()`, `SubagentLifecycle.settledBy`, `SubagentTrace.lastActivityAt` / `endedCleanly`.
  - **Compressed rollouts (opt-in):** `includeCompressedRollouts` on `createSessionProviders()`, prompt history and `findToolCallOrigins()`, plus `readRolloutText()` and `isZstdDecompressionAvailable()`.
  - **Readers:** `SessionReader.lastReset()` reports why the last read restarted (`truncated`, `rewritten` or `replaced`).

### Fixed

- **Session files rewritten or replaced while followed.** The Claude Code and Codex readers now notice a file that was rewritten in place or replaced, not only one that shrank, and replay it from the start. The VS Code dashboard no longer counts that replay twice, and the CLI's Codex follower and the shared `SessionMonitor` no longer count a truncated file's events twice.
- **Codex subagent statistics count only the child's own work.** Forked children embed their parent's history, and its tool calls were counted as the child's (one child: 66 before, 12 now). A child's own session metadata is no longer replaced by its parent's.
- **Codex session following no longer switches to a subagent's rollout.**

### Changed

- `PermissionMode` adds `'auto'` and `'dontAsk'`.
- `SessionReader.wasTruncated()` is true whenever the last `readNew()` restarted from the beginning: after a truncation, a rewrite or a replacement.
- `isSubagentSpawnTool()` also matches Codex `spawn_agent`; `SUBAGENT_SPAWN_TOOL_NAMES` and `isAssistantTurnSubagentTool()` stay Claude Code-only.
- With `includeTaskNotifications`, extraction also emits `system` events for Claude Code's post-compaction task status and stop notices; the Claude Code provider's reader turns it on.
- Tool categories: `wait` (a Codex code-mode cell wait) is `other`, and `interrupt_agent` is `subagent`.
- Saved dashboard snapshots replay once after upgrading.

## [0.29.1] - 2026-11-01

### Fixed

- **Subagents show up again for current Claude Code.** Claude Code renamed its subagent tool from `Task` to `Agent`, and most subagent tracking still looked only for `Task`, so the CLI dashboard, both mind maps and the VS Code Subagents view showed no subagents. Both names are recognized.
- **Background agents are tracked until they finish.** A background agent's spawn returns at once, so it was marked completed at launch. It now stays running until Claude Code reports it finished, failed, killed or stopped, including reports delivered mid-turn.
- **The VS Code Subagents view shows one row per spawn.** Running agents no longer appear twice, each row is linked to its transcript through the spawning tool call in Claude Code's meta file, and click-to-open finds transcripts in the session's `subagents/` folder again.
- **Sessions in Claude Code's `auto` permission mode keep their user lines.** Lines carrying a permission mode Sidekick didn't know were dropped whole, losing prompts, tool results and agent notifications.
- **Model ids and tool names that match JavaScript object members** (`constructor`, `toString`, `__proto__`, …) no longer return a function as a price or context window, lose pricing provenance, or make tool summaries throw.
- **Dashboard resume after a restart is verified.** A saved snapshot is used only when the session file is the same file with the same opening content; otherwise the session is replayed. A response split across the snapshot point is no longer counted twice, and a foreground subagent still running at the snapshot completes when its result arrives. Existing snapshots replay once after upgrading.

### Added

- **VS Code Retry for more commands.** Generate Commit Message, Review My Changes, Generate PR Description, Generate Documentation and Quick Ask (Inline Chat) offer Retry when the provider failure is retryable, as Transform Selected Code already did.
- **`sidekick-shared`:**
  - **Subagents:** `isSubagentSpawnTool()`, `SUBAGENT_SPAWN_TOOL_NAMES`, `parseTaskNotification()`, `taskNotificationFromEvent()` and `isTaskNotificationSystemEvent()`. `SubagentLifecycle` gains `agentId`, `background` and `outcome`. `SubagentTrace` gains `filePath`, `spawnToolUseId`, `parentAgentId`, `background`, `finished` and `stoppedByUser`. `readAgentMeta()` returns the meta file's spawn link and state.
  - **Task notifications (opt-in):** `extractSessionEvents(raw, { includeTaskNotifications: true })` and `createWatcher({ includeTaskNotifications: true })` turn mid-turn task-notification attachments into `system` events.
  - **Verified resume:** `captureJsonlCheckpoint()`, `verifyJsonlCheckpoint()`, `SessionSnapshot.sourceCheckpoint` / `readerState`, `isSnapshotValid(snapshot, size, sourcePath)`, reader and watcher `getResumeState()` / `restoreResumeState()`, `ClaudeUsageDeduper.exportState()` / `importState()` and `CodexRolloutParser.exportResumeState()` / `importResumeState()`.

### Changed

- **`SubagentTrace.parentToolUseId` holds the spawning tool-use id**, as documented, when Claude Code's meta file records it. Heuristic links still store the parent's agent id there and now also set `parentAgentId`.

## [0.29.0] - 2026-11-01

### Fixed

- **Codex reasoning is no longer priced twice in VS Code.** Codex output tokens already include reasoning, but the dashboard added the reasoning tokens again at the output rate (one sample turn: $0.00964 before, $0.00664 now). Every cost path now uses one normalized calculation, so live and rebuilt totals agree.
- **Unpriced costs no longer read `$0.0000`** in the CLI dashboard or the VS Code dashboard. Both show `—` when nothing was priced and `(partial)` when some calls had no price; the CLI also marks catalog estimates `(est.)`.
- **OpenCode costs on the OpenAI provider are no longer under-counted.** Cached input was subtracted twice and reasoning was never billed. Cache tokens from OpenCode's older file storage are counted too.

### Added

- **Pricing basis and custom prices.**
  - Usage reports, `blocks`, `doctor`, the VS Code Health tab and `Sidekick: Run Doctor` name the pricing catalog behind every estimate.
  - Custom per-model prices can be set in `cli-config.json` `pricing.models` or `sidekick.customModelPricing`.
- **CLI.**
  - Usage reports gain a Reasoning column and a `reasoning` CSV column (appended last), and merge model spellings into one row.
  - `sessions --breakdown` prints its sub-rows and tags Codex subagent sessions.
  - `dump --prompts` shows the cost of each prompt.
- **VS Code.**
  - Codex structured errors are diagnosed, and a failed code transform offers Retry only when the failure is retryable.
  - The Tool Inspector shows raw tool and MCP server names.
  - Model labels keep GPT tier variants.
- **`sidekick-shared`:**
  - **Lean subpaths:** `sidekick-shared/pricing` (pure, 8 modules), `sidekick-shared/codex` (Node, no Zod), `sidekick-shared/providerFailure`, and `sidekick-shared/statusline/payload`.
  - **Usage attribution:** usage events record the prompt ordinal they answered, reasoning tokens, the provider message id, and subagent attribution. `bucketUsage()` gains a session dimension, `pricedCostUsd`, `excludeSynthetic` and `modelKey: 'canonical'`.
  - **Tool-call origins:** `findToolCallOrigins()` maps tool-call ids to their session, time and prompt.
  - **Pricing:** `canonicalModelId()`, `registerModelPricing()`, `getPricingCatalogInfo()`, `mergeCostComponents()`, and `formatCost(value, { source })`.
  - **Provider failures:** Codex `codexErrorInfo` decoding and `retryable`.
  - **Auth status:** `parseClaudeAuthStatus()` and `parseCodexLoginStatus()`.
  - **Prompt history:** `collectPromptHistory({ includeText: false })`.
  - **JSONL tail:** `createJsonlTail()` checkpoints, `onRewrite` and `noFollow`.
  - **Codex parser:** `maxPendingBytes` and `metadataOnly`.
  - **Transcripts:** projections expose `rawToolName` / `mcpServerName` without internal keys.
  - **Testing:** `installCredentialGuard({ preserveEnv })`.

### Changed

- **Usage cache v3.** The cache moved to version 3 (`*.v3.json` files, so older versions sharing the folder keep their own). The first run after upgrading re-reads each session once.

## [0.28.3] - 2026-10-31

### Fixed

- **Claude Ultra quota no longer shows a fake 5-hour window.** On 2026-10-30 Anthropic renamed Max 20x to Ultra and removed its 5-hour session limit, and the usage endpoint now reports `five_hour: null`. Sidekick turned that into a `5-Hour 0%` row with no reset, and the status line printed `5h 0% resets <now>`. The window is now marked absent: `sidekick quota`, the CLI dashboard, the VS Code dashboard and its Billing block card, `blocks`, and the status line show only the weekly window, plus a "no 5-hour limit" note. Five-hour alerts and the peak-hours row in `sidekick quota` stay quiet, and `quota history` defaults to the 7-day window. The status line leads with the weekly window and its reset day (`7d 17% resets Fri 01:00`).
- **The cached Claude quota no longer freezes.** The snapshot store kept the sample with the later 5-hour reset time, so after the 5-hour window disappeared (or had simply reset and not restarted), every newer sample lost to the old one. Status line, dashboards, `state.json`, `sidekick today`, and the MCP server kept serving the pre-change numbers. A window that had already reset no longer outranks a newer sample, and a newer sample wins when a window appears or disappears. The status line also stops copying an expired window from the cache into new samples.
- **A months-old cached quota is no longer shown as current.** When the API fails and the only cached sample has had every window reset since (for example a z.ai sample from three months ago), `sidekick quota` reports it as expired instead of printing old percentages with "resets now", and `quota --all` hides z.ai unless z.ai traffic is detected.
- **Codex windows are named by their length.** A Codex plan whose primary window is now weekly was labelled `Primary` (and `5h` in the status line); windows are now named `5-Hour` / `Weekly` from the reported window length, and a missing second window is hidden instead of drawn as 0%.

### Added

- **Plan names and every usage meter.** Quota views name the Claude plan (Pro, Max, or Ultra) from the Claude Code credentials, so `sidekick quota` reads `Subscription Quota (plan: Ultra)`. They also list every extra meter the usage endpoint reports, such as the weekly Fable cap ("Fable may use up to 50% of the weekly limit"), and show extra-usage (usage credit) spend.
- `sidekick-shared`: `QuotaWindow.absent` / `windowMs`, `QuotaState.limits` / `extraUsage` / `planLabel`, `quotaStateFromClaudeUsagePayload()`, `quotaWindowApplies()`, `quotaWindowHasData()`, `quotaWindowLabel()`, `quotaWindowShortLabel()`, `extraQuotaRows()`, `formatExtraUsage()`, `claudePlanLabel()`, `withClaudePlan()`, `quotaSampleExpired()`, and `quotaHistoryWindow()`; `fetchQuota(token, { plan })`; `QuotaPoller`'s `getAccessToken` may return the credentials record. `state.json` windows gain an optional `absent`, and quota entries an optional `planLabel` and `extraLimits` (schema version unchanged).

## [0.28.2] - 2026-10-30

### Fixed

- Offline pricing and context metadata now covers GPT-6.1 Sol/Terra, Claude Sonnet/Haiku 5.5, Gemini 4 Argon/3.8 Flash, DeepSeek Flash/V4 Pro, and GLM-5.3/Flash/FlashX, including direct-provider IDs. Sonnet 5.5 uses its own lower cache-read rate, and newer DeepSeek models use 1M context instead of the old 128K fallback. Fixes #18.

## [0.28.1] - 2026-10-18

### Fixed

- `sidekick-shared`: the `sidekick-shared/testing` credential guard no longer breaks `promisify(execFile)` and `promisify(exec)`. They resolve to `{ stdout, stderr }` again instead of a bare string, and a blocked binary on the promisified path is still caught.

## [0.28.0] - 2026-10-18

### Fixed

- **Sessions under a custom Claude home are found.** With `CLAUDE_CONFIG_DIR` set, including a shell from `sidekick accounts env` or `shell`, Claude Code writes sessions, plans, and debug logs under that home, but Sidekick looked only in `~/.claude`. Session monitoring, both dashboards, usage reports, prompt history, plans, debug logs, and `doctor` now follow the same home the CLI does, and the VS Code extension recognizes plan files written there.
- **Archived Codex sessions no longer vanish.** Codex moves an archived thread's rollout from `sessions/` to `archived_sessions/`. Sidekick now reads both, so archived sessions stay in session lists, usage reports, prompt history, and session lookups, and archiving a session no longer makes prompt history read it again as a new one.
- **Live session tails stay bounded.** The JSONL tail behind live session watching reads a large backlog in 1 MiB chunks instead of one buffer, skips lines over 16 MiB, and starts over cleanly when a session file is truncated, rewritten, or replaced, resetting its usage de-duplication; the CLI dashboard drops the metrics it built from the old content instead of counting the session twice. The Codex rollout parser keeps a bounded amount of per-call state on long sessions.
- `getCodexExecutionEnv()` keeps a `CODEX_HOME` the caller passes instead of replacing it with the live home.

### Changed

- **Smaller bundles.** `sidekick-shared` ships an ES-module build behind the `module` export condition that bundlers read, while Node keeps loading the CommonJS build. Session-file listing no longer pulls in the providers' stats code or the account-switching modules. The VS Code extension bundle shrinks from 2.38 MB to 2.15 MB and the CLI's main bundle from 2.85 MB to 2.47 MB.
- Token estimates for ASCII text are about 15× faster, with identical counts.

### Added

- `sidekick-shared`: `getClaudeProjectsDir()`, `getLiveClaudeHome()`, `getCodexSessionsDirs()`, and the Codex home helpers on `sidekick-shared/node`; `CodexRolloutParser`, the session-event and Codex rollout types, `isHumanPrompt()`, `renderHandoffUrlTemplate()`, and `classifyTool()` on `sidekick-shared/browser`; `providerFailureDiagnosisSchema` on `sidekick-shared/schemas`; prompt-history `changed` / `progressed` / `roots`, `sessionKey`, `sessionRefs`, `isPromptHistorySessionSettled()`, and `parsePromptHistoryCursor()`; tool-signal `toolCategory` and `mcpServer`; multi-root `collectUsageEvents({ workspacePaths })` with `resolveWorkspaceRoots()`; `createJsonlTail()` read and line bounds, line positions, and `onReset`; and a `sidekick-shared/testing` entry with the credential guard and session-log builders.

## [0.27.6] - 2026-09-26

### Fixed

- **Claude logins are no longer invalidated by Sidekick.** Claude Code rotates the refresh token on every refresh, so of several usable copies of one login only the first to refresh survives; the others report "Not logged in · Please run /login". Sidekick now keeps exactly one usable copy of every Claude login.
  - **Truncated Keychain writes.** Credentials larger than about 4 KB (several MCP servers with OAuth tokens) were cut off by `security -i` and stored as unreadable JSON, which in the live store is an immediate "Not logged in". Writes now use Claude Code's own method (hex payload, argv above 4032 bytes) and are read back before they count. A switch that cannot verify says whether the previous login was really restored.
  - **Second copy of the live login.** Sync mirrored the live login into its profile directory every fold. The live account now keeps only a private backup Claude Code never reads; the next sync removes a leftover copy, installing it first when it is newer than live.
  - **Guarded live writes.** A switch saves the outgoing login first (required even with `--force`), holds Claude Code's refresh lock, and journals itself so the next sync finishes or rolls back an interrupted switch. A re-login replaces live only with a fresher credential, and a rollback never overwrites a login that changed. MCP server tokens stay with the live store on a switch.
  - **Keep-alive** never refreshes a copy that could belong to a live chain, and a switch to an account waits while keep-alive refreshes it.
  - **Leftover Keychain items.** Running Sidekick against a throwaway `SIDEKICK_CONFIG_DIR` with the real home left one `Claude Code-credentials-<hash>` item per run; the live login no longer gets a Keychain copy at all. Temporary login homes release their item on every exit (cancel, timeout, spawn failure, failed finalize, VS Code closing mid-login), and authenticated logins nobody finalized are removed after a day.
  - **Launching the live account** in a terminal uses the normal Claude home, and launcher scripts resolve the account's home when they run.
  - **Profile-home shells.** In a shell where `CLAUDE_CONFIG_DIR` points at a Sidekick profile home (from `sidekick accounts env` or `shell`), sync, re-login, and `accounts doctor` leave that profile's login alone instead of treating it as a second copy of the live login.
- **Codex logins get the same protection.** Codex also rotates its refresh token, and Sidekick kept a runnable copy of the live Codex login in its profile directory.
  - **Private backups.** Every Codex account keeps a byte-preserved private backup that Codex never reads; the live account keeps no profile copy, and timestamped stash files are no longer used as backups.
  - **Guarded switches.** A switch saves and verifies the outgoing login first, re-checks both stores before writing, and journals itself so the next sync finishes or rolls back an interrupted switch; a live login that changed is never overwritten. Switches are refused while any Codex CLI, app, or IDE session is running, and `--force` does not bypass this.
  - **Keep-alive** refreshes an inactive account through the official `codex app-server` refresh request under a lease, and counts a run only when the stored credential verifiably advanced.
  - **Sign-in** starts in an empty temporary home that is cleaned up afterwards, and unrelated MCP credentials in the Codex home are preserved.

### Added

- `sidekick accounts doctor` is read-only unless `--fix` is given, and reports stored Claude credentials Sidekick owns that no account uses, second copies of the live login, and unreadable ones, plus Codex duplicates, stale stashes, orphaned copies, and interrupted switches; `--fix` repairs them after asking (`--yes` skips the prompt, `--json` lists the repairs). Claude ownership is proven by a ledger and a Keychain comment tag, never by the item name. `scripts/claude-keychain-orphans.sh` lists leftover items from older builds and deletes them only on request.
- `sidekick-shared`: `inspectClaudeCredentialStores()`, `repairClaudeCredentialStores()`, `readClaudeCredentialStore()`, `decideLiveClaudeWrite()`, `discardAccountLogin()`, `writeAccountLauncher()`, `readClaudeCredentialLedger()`, `claudeRefreshFingerprint()`, `claudeLoginOnly()`, `mergeClaudeLoginIntoLive()`, `ClaudeCredentialWriteError`, `inspectCodexCredentialStores()`, `repairCodexCredentialStores()`, `readStoredCodexAccount()`, and `syncCodexLiveStateAsync()`.

### Changed

- `writeActiveCredentials()` requires a config directory. `writeLauncher()`, `applyActiveClaudeToLiveHome()`, and `resolveActiveClaudeHome()` are deprecated.
- Tests in all three packages fail when they reach the real `security` binary or the developer's real Claude, Codex, or Sidekick homes.

## [0.27.5] - 2026-09-23

### Added

- `sidekick dump --prompts` prints every human prompt of Claude Code and Codex sessions grouped by session, so a whole session can be read or classified (intent, conflict, issues). The default is the most recent session with prompts. `--session <id-or-prefix>` picks one session, and `--all` takes every session of the project and its worktrees, optionally narrowed by `--since` (sessions active since then, returned whole) and `--limit`. `--replies` adds the agent's final reply to each prompt, and `--signals` adds interrupts, rejected and failed tool calls, compactions, API errors, and rollbacks. Output is text, markdown, JSON, or JSONL (one session per line). Both providers are read unless `--provider` names one.
- `collectSessionPromptHistory()` (`sidekick-shared/node` and the package root) returns whole sessions of human prompts. Text, scope, model and usage, and ordinals are the same as `collectPromptHistory()`. Each session carries its time span, working directories, branches, models, and a `complete` flag, and `include: { replies, signals }` is opt-in. A bound that stops a call lists the sessions it did not read in `unread`, and passing them back as `sessionIds` continues. A Claude tool rejection keeps the reason the person typed, and a rejection plus the interrupt Claude Code writes after it count as one signal.

## [0.27.4] - 2026-09-23

### Added

- `sidekick-shared/node` exports `createSessionProviders()`, `SYNTHETIC_MODEL`, and the provider types (`ProviderId`, `SessionProviderBase`, `SessionProviderDiagnostic`, `CreateSessionProvidersOptions`, `CreateSessionProvidersResult`), so Node consumers can call `collectUsageEvents()` without importing the package root. The root is a CommonJS barrel that bundlers cannot tree-shake; skipping it saves about 420 KB minified in an esbuild bundle. A packaging test keeps `dist/node.js` from ever reaching `dist/index.js`.
- `collectUsageEvents()` accepts an optional `signal` (`AbortSignal`). It is checked before listing sessions and between sessions; an abort rejects with `AbortError` and caches only the sessions that were fully read. Counting, pricing, and the usage cache format are unchanged.

## [0.27.3] - 2026-09-23

### Fixed

- Token totals for Claude Code sessions were roughly doubled. Claude Code writes one API response as several JSONL lines that each repeat the response's usage, and every line was counted. Each response now counts once, and when a later line reports more output tokens (streaming), the later value wins. On 40 real sessions the corrected totals match an independent last-copy-per-`message.id` sum exactly; the old figures were 2.2× too high. This affects session totals, cost, per-model rows, the usage reports (`sidekick daily`/`weekly`/`monthly`/`sessions`, `sidekick blocks`), `sidekick dump`/`report`, and both dashboards.
- Codex totals counted repeated `token_count` events. Codex resends an unchanged cumulative total (for example with rate-limit refreshes), and each resend added the last call again. A call now counts only when `total_token_usage` changes, and when `last_token_usage` is missing only the growth of the cumulative total is used, never the total itself. On 60 real rollouts the totals now equal Codex's own final `total_token_usage`.
- Claude assistant lines with `"stop_reason": null` failed validation and were dropped whole (text, tools, and usage).
- Claude `<synthetic>` placeholder messages no longer add a call, an unpriced model row, or a false compaction.
- Codex subagent discovery found no spawned subagents on current Codex versions (the `threads` table no longer has `forked_from_id`, and the file fallback only looked at the 50 newest rollouts). Spawned subagents are now found through `threads.source`.
- Subagent token counts (VS Code Subagents tree, `scanSubagents()`) counted every split line and left out cache tokens. They now use all four buckets, counted once, and read Claude's `agent-*.meta.json` for the agent type and description.

### Added

- Session totals now include subagents. `sidekick dump` (text, markdown, JSON `tokenSummary`), `sidekick report`, the CLI dashboard's Sessions panel, and the VS Code dashboard's Tokens metric show the main thread, the subagents, and "Session total (incl. subagents)". Claude Code subagent transcripts (`<session>/subagents/agent-*.jsonl`) also count toward the usage reports under their parent session.
- `state.json` gains an optional `context.totalTokens`: the session total, cache and subagents included, written by both dashboards.

### Changed

- One token vocabulary everywhere: "Total (incl. cache)" is every billed token (input, cache reads, cache writes, output), and every breakdown lists all four buckets so the parts add up to the headline. Surfaces that still showed input + output (VS Code status-bar tooltip, HTML report per-message counts, timeline token counts, session analysis, project timeline) now use the total, and the CLI dashboard's cache-hit rate counts cache writes.
- The usage cache (`usage-cache/`, version 2) and session snapshots rebuild automatically. Stored history in `historical-data.json` (`sidekick stats`, the dashboard History tab) is not rewritten: sessions recorded before 0.27.3 keep their old, inflated totals.

## [0.27.2] - 2026-09-22

### Fixed

- `sidekick-shared`: `collectPromptHistory()` no longer skips session logs whose unread part exceeds `maxFileBytes` (16 MiB by default). Files are now streamed in 1 MiB chunks and every pass stops after a complete line, so long Claude Code and Codex sessions return all their prompts across repeated calls with bounded memory, even when a file's size and mtime have not changed between calls. A deadline, abort, or byte budget no longer throws away a partly read file: its entries are returned and its cursor continues from the last complete line.
- `sidekick-shared`: a prompt collected before its answer no longer loses its model and usage when the answer is far away. The cursor keeps the prompt's answer state (first-answer message id, model, usage, status; never text) instead of a replay window, and only the prompt's own line is re-read when it has to be returned again. 0.27.1 cursors with a pending prompt are migrated by a resumable replay.

### Added

- `sidekick-shared`: `maxRecordBytes` (default 16 MiB) and `maxEntries` (default 10 000) prompt-history bounds; `PromptHistoryResult.hasMore` and `exclusions` (records over `maxRecordBytes` and malformed lines, the only permanent exclusions); new stats `sessionsWithBacklog`, `sessionsRewritten`, `recordsOverSizeLimit`, `recordsMalformed`; new types `PromptHistoryAnswerState` and `PromptHistoryExclusion`. Truncated or rewritten files are detected by a digest of their first 4 KiB and read again from the start.

### Changed

- `sidekick-shared`: the prompt-history cursor is now `version: 3` (versions 1 and 2 are still accepted). It adds per-file `backlog`, `skipping`, and `head`, a `pending.answer` / `lineBytes` / `timestamp`, and a top-level `next` that makes the next call start with the file a call-wide bound stopped, so no session is starved. `maxFileBytes` now limits what one file reads in one call instead of skipping the file, and `stats.filesOverSizeLimit` counts files that ran out of that budget and continue next call.

## [0.27.1] - 2026-09-22

### Fixed

- `sidekick-shared`: `collectPromptHistory()` no longer loses the model and usage of a prompt collected before its answer was written. While a file's last prompt is not final, the cursor keeps the byte offset of its line and a digest of what was returned (never prompt or answer text); the next call replays from that line and returns the same prompt again (same provider, sessionId, ordinal, timestamp, and text) once its first answering call's metadata changes, so consumers can upsert by identity. Later tool-loop calls still never replace the first answering call, split Claude records replace rather than add usage, Claude `<synthetic>` records no longer count as the answering call, and missing usage stays unknown.
- `sidekick-shared`: prompt-history documentation now says only cursor keys are path-free (Codex resume state holds the session's cwd, so the cursor is sensitive local state) and that a file over `maxFileBytes` is skipped again on every call with the same bounds.

### Added

- `sidekick-shared`: `PromptHistoryEntry.metadataStatus` (`pending`, `provisional`, `final`), plus the `PromptHistoryMetadataStatus` and `PromptHistoryPendingPrompt` types. The prompt-history cursor is now `version: 2` with an optional per-file `pending` replay point; 0.27.0 cursors are still accepted.

## [0.27.0] - 2026-09-22

### Added

- `sidekick-shared`: `collectPromptHistory()` (Node entry point and package root, not the browser entry) extracts the prompts a person typed from Claude Code and Codex session logs for a set of workspace roots, including git worktree siblings by default. Scope fails closed on the working directory recorded in the log (it must realpath-resolve inside a root; missing or unresolvable cwds are excluded, and Codex scope never comes from the rollout's location). Text is untruncated, and each entry carries a stable per-session ordinal, the log-line timestamp, cwd, branch, and the model and usage of the first answering call. A JSON-serializable cursor skips unchanged files and resumes appended ones after `lastOrdinal`; `maxSessions`, `maxFileBytes`, `maxTotalBytes`, deadline, and `AbortSignal` bounds stop cleanly and are reported in `boundsHit`. Parse-only: no redaction, no network I/O, and no session file paths in entries or cursor keys.
- `sidekick-shared`: GPT-6 Sol (`gpt-6-sol`, $2 / $10 per 1M tokens, $0.20 cached input) and GPT-6 Luna (`gpt-6-luna`, $0.10 / $0.50, $0.01 cached input) pricing and 1.05M context entries.
- `sidekick-shared`: `isHumanPrompt()` and `humanPromptText()` give consumers one definition of a human prompt, with `HUMAN_CLAUDE_ENTRYPOINTS` (`cli`, `claude-desktop`, `sdk-cli`) and `HUMAN_CODEX_SOURCES` (`cli`, `vscode`, `exec`). Canonical transcript provenance now carries Claude Code's `isCompactSummary`, `originKind` (`origin.kind`), and `promptSource`.

### Changed

- The `powerful` tier now resolves to Claude Opus 5.5 (`claude-opus-5-5`; `anthropic/claude-opus-5-5` on OpenCode), and the Claude API `opus` shorthand maps to Opus 5.5; Claude Max still passes `opus` to the CLI. Codex tiers move to GPT-6: `fast` → `gpt-6-luna`, `balanced` → `gpt-6-sol`, `powerful` → `gpt-6-astra` (a Codex CLI that offers them is required; older CLIs can set `gpt-5.6-*` IDs literally). CLI dashboard summaries through the OpenAI API use `gpt-6-luna`.

### Fixed

- `sidekick-shared`: Claude Opus 5.5 (`claude-opus-5-5` / `claude-opus-5.5`) has its own pricing ($4 input / $20 output / $0.20 cache read per 1M tokens) and 1M context entries; it previously inherited Opus 5 rates through prefix matching, and the LiteLLM catalog has no entry for it.
- VS Code: dashboard model labels keep the minor version of dashed IDs, so `claude-opus-5-5` shows as "Opus 5.5" and `claude-fable-5-1` as "Fable 5.1" instead of "Opus 5" / "Fable 5".

## [0.26.6] - 2026-09-16

### Added

- Verified cross-platform account switching for Claude Code and Codex. `sidekick-shared` gains `syncLiveAccountState()` (registers logins the registry has never seen under their email, folds rotated tokens back into their profile, merges duplicate Codex profiles, re-points the active pointer; runs at startup, on account-change events, and as phase one of every switch), secret-free per-account credential health (`fresh | expiring | expired | unknown | missing` with access and refresh expiry), a two-phase `SwitchAccountResult` that verifies the live store, refuses expired or missing credentials unless forced, names running apps that still hold the previous login (`claude` CLI, Claude Desktop, `codex` CLI, Codex app, extension host) with per-app reachability text, and returns an undo token for `undoLastSwitch()`; plus `detectRunningAccountConsumers()`, `getAccountLaunchEnv()` for isolated `CLAUDE_CONFIG_DIR` / `CODEX_HOME` launches, opt-in `refreshInactiveAccounts()` keep-alive through the official CLIs, and `getCodexCredentialStoreMode()` with keyring refusal.
- CLI: `sidekick accounts` interactive picker plus `list`, `add`, `switch`, `login`, `remove`, `shell`, `env`, `undo`, `doctor`, and `config` subcommands; verified switch output with per-consumer warnings; bash, zsh, fish, PowerShell, and cmd env exports; a dashboard accounts overlay (`A`) and a health-coloured status bar account.
- VS Code: an Accounts tree view, an always-visible health-coloured status bar badge with a grouped quick pick (`Ctrl+K Ctrl+Shift+A`), one consolidated switch notification with Undo / Details / Reload Window, **Open Terminal as Account**, **Sign In Again**, **Register Current Login**, a unified terminal login runner, a keep-alive service behind `sidekick.accounts.keepAlive`, and a walkthrough step. Account commands no longer depend on the inference provider setting.
- Docs: a new Account Switcher guide with the per-app reachability table, platform notes, and troubleshooting.

### Changed

- Claude logins run `claude auth login` instead of `claude /login`; isolated homes are seeded past first-run onboarding and abandoned isolated logins are cleaned up at startup. The Keychain service suffix hashes the NFC-normalised config directory and follows `CLAUDE_CONFIG_DIR`, matching Claude Code 2.1.x; macOS reads fall back to `.credentials.json`; atomic writes retry transient rename errors on Windows.
- Codex profiles get a `config.toml` forced to `cli_auth_credentials_store = "file"`; re-adding an already saved login folds into the existing profile instead of duplicating it.

### Fixed

- CLI: the dashboard status-bar account follows the monitored provider and the overlay's `u` undoes the provider that has a switch record; the interactive picker reports failed undo/remove actions as errors; `accounts switch --next` with no saved accounts says so.
- `sidekick-shared`: the forced Codex file credential store lands at the top level of `config.toml` instead of inside the last table (isolated Codex logins on ≥ 0.140 no longer fall back to the keyring); re-finalizing an already-saved Codex login activates it instead of failing; a Codex switch records the truly live account as previous so undo returns to it; switches refuse to run while `CLAUDE_CONFIG_DIR` / `CODEX_HOME` point inside sidekick's profile homes; finished or discarded isolated Claude logins delete their temporary Keychain item; keyring-mode Codex is reported as skipped, not an error; the sync process probe allows a 16 MiB listing; the Claude live-state fingerprint ignores `~/.claude.json` churn so watch syncs and Keychain reads stop running on every prompt.
- VS Code: the startup "Registered <email>" notice uses the startup sync report instead of a second sync; keep-alive refreshes re-render the Accounts view and badge; the sign-in terminal quotes for the actual Windows default shell (PowerShell, cmd.exe, or Git Bash); in-flight sign-ins settle on deactivate; **Open Terminal as Account** shows one warning toast.

### Deprecated

- `sidekick account --…` flags still work, print the equivalent `sidekick accounts …` command on stderr, and delegate to the same actions.

### Removed

- `sidekick-shared`: `setTerminalActiveProfile`, `installShellHook`, `uninstallShellHook`, and `isShellHookInstalled` (no consumers); use `getAccountLaunchEnv` and `writeLauncher`.

## [0.26.5] - 2026-09-15

### Added

- `sidekick-shared` bounds discovery and collection with `limit` and `since`, exposes a configurable reconcile gap and parse-cache limits, exports `DirectoryListingCache`, and emits an info-severity `provider-discovery-completed` diagnostic that reports what each discovery pass cost.

### Changed

- Observed-session watching reconciles each file event with one stat and re-walks session directories only for unknown paths, catch-up polls, and the initial pass. Claude Code and Codex enumerate through a directory-listing cache, so long-lived hosts over large histories no longer walk every session per event.

### Fixed

- The VS Code high-token-usage warning fires once per session on the first crossing, then at most every 30 minutes. The default threshold is 5,000,000 because totals have included cache reads since 0.26.0.
- A collector pass that joins an in-flight walk keeps changes observed while the walk ran instead of reverting them to the walk's older fingerprint.

## [0.26.4] - 2026-09-09

### Fixed

- Provider-failure guidance recognizes expired logins and explicit reauthentication requests. Rejected refresh tokens take precedence over conversation-expiry wording while preserving structured evidence and credential-aware recovery.
- Terminal errors stating `Permission denied by policy`, including HTTP 403 responses, now advise reviewing execution permissions in the CLI and VS Code extension.

## [0.26.3] - 2026-09-09

### Added

- Shared provider-failure diagnosis distinguishes authentication, provider sessions, execution policy, runtime readiness, context limits, service, rate-limit, timeout, and connection failures without triggering recovery.
- Explicit public service-status evidence preserves components, multiple incident associations, check/update timestamps, unavailable results, and partial results when incident data is omitted.

### Fixed

- CLI and VS Code status displays and Doctor show unavailable or partial evidence instead of implying normal operation after a failed status check.
- Terminal inference failures use provider-specific recovery guidance; VS Code connection checks preserve API failure evidence and distinguish local readiness from authenticated requests.

## [0.26.2] - 2026-09-06

### Fixed

- CLI live-only sessions no longer overwrite complete-history checkpoints. Older CLI checkpoints are invalidated and replayed once.
- OpenCode dashboards replay history instead of restoring timestamp-only snapshots, preventing duplicate token totals on reopen.
- Provider setup, settings examples, contribution instructions, and documentation callouts now match the current implementation.
- Monitoring can stop and resume without losing dashboard subscriptions or a selected session folder; cancelled inline completions abort inference.
- Session cursors and dashboard checkpoints preserve complete event batches, split UTF-8 characters, and parser context across restarts. Snapshots use the current schema and validate their dashboard format.
- Project-scoped search works across Claude Code, Codex, and database-only OpenCode sessions. Search results open the conversation viewer.
- OpenCode watchers use the canonical platform data directory. Doctor prioritizes the selected session provider and treats unused integrations as informational.

### Changed

- The VS Code dashboard shows provider and location details with Refresh, Browse, Run Doctor, and Resume actions when monitoring is empty, unavailable, or paused.
- Dashboard tabs, session cards, and section toggles support keyboard navigation; refreshing sessions preserves focus.

## [0.26.1] - 2026-09-05

### Changed

- **VS Code:** Codex inference tiers now use GPT-5.6 Luna (fast), Terra (balanced), and Sol (powerful). Anthropic tiers retain Haiku 4.5, Sonnet 5, and Opus 5; explicit model settings still pass through.
- **CLI:** Direct OpenAI API session summaries use GPT-5.6 Luna with reasoning disabled and `max_completion_tokens`. Native Claude/Codex CLI summaries retain the user's model configuration.

### Fixed

- **Shared:** Model metadata verified on 2026-09-05 adds exact Fable 5.1 and GPT-6 Astra pricing/context entries, updates GPT-5.6 rates, corrects GPT-5.4 mini cache pricing and mini/nano context limits, and documents Sonnet 5's permanent $2/$10 rate. Runtime catalog and observed-context precedence are preserved.
- **CLI:** Codex quota commands and MCP queries fetch live utilization and reset credits on every call, fixing the 0.26.0 regression that returned session logs even with `--refresh`; fallback output includes sample age and the API failure.
- **Shared:** `preferFresh: false` tries the API before local quota samples; failed live queries select the newer session or cached sample without persisting rejected candidates. Codex failure messages identify the correct provider.

## [0.26.0] - 2026-09-05

### Added

- **Shared:** `summarizeTokens()` defines one token vocabulary — `total` (input, output, cache writes, cache reads) and `context` (input plus cache) — and every CLI, report, dashboard, and status-bar total now goes through it; `TOKEN_TOTAL_LABEL` / `TOKEN_CONTEXT_LABEL` name the columns
- **Shared:** aggregated cost carries provenance: `AggregatedTokens.costUsd` with `costProvenance` (`reported`, `estimated`, `mixed`, `unpriced`, `none`), `reportedCostUsd` / `estimatedCostUsd`, and `unpricedCalls`; `describeCostProvenance()` renders the qualifier; transcripts add `pricedCostUsd` and `unpricedEvents`
- **Shared:** `parseClaudeStatuslinePayload()` and `quotaFromStatuslinePayload()` read the JSON Claude Code pipes to its status-line command, including the official five-hour and seven-day rate limits; `QuotaState.source` gains `statusline`
- **Shared:** `readQuotaSnapshot()` reports `ageMs` and a `freshness` tier (`classifyQuotaFreshness()`, `formatQuotaAge()`) so an hours-old snapshot can no longer read like a live figure
- **Shared:** `getScheduledPeakHoursState()` computes peak hours from the published weekday schedule; `fetchPeakHoursStatus()` caches promoclock.co answers for ten minutes and falls back to the schedule (`source: 'schedule'`) instead of reporting "unavailable"
- **Shared:** `evaluateQuotaThresholds()` and `describeQuotaThresholdAlert()` detect threshold crossings once per reset window, shared by both dashboards
- **Shared:** `formatLocalDateKey()`, `parseLocalDateKey()`, and `addLocalDays()` for local calendar-day keys; `hydratePricingCatalog({ offline })`; `pruneSnapshots()`; `getActiveAccountStatus(error, { selfHeal })`
- **CLI:** `sidekick statusline` reads Claude Code's status-line payload from stdin, appends context %, session cost, and prompt-cache hit rate to the line, and persists the official rate limits to the quota snapshot and history stores as a zero-network quota source; snapshot age is shown when older than five minutes
- **CLI:** `--offline` (or `SIDEKICK_OFFLINE=1`) prices from the cached catalog only; `--output-file <path>` writes a command's stdout to a file
- **CLI:** `stats --csv`, `dump --list --csv`, `quota history --csv`; `quota history --window 5h|7d|max` (default `5h`, so a maxed-out week and a maxed-out five-hour block no longer look the same); `--json` on `tasks add`, `tasks done`, `note add`, `decision add`, and `report`
- **VS Code:** quota threshold alerts — `sidekick.notifications.triggers.quota-threshold` with `quotaFiveHourThresholds` (default 80, 95) and `quotaSevenDayThresholds` (default 90), fired once per threshold per reset window with reset-aware text; the CLI dashboard raises the same toasts
- **Shared:** `resolveQuota()` is the one quota resolution path for every surface — a persisted sample younger than five minutes (status line, session, or API) wins, then session logs, then the provider API, then an older sample labelled by age — and every result carries `resolution`, `source`, `capturedSource`, `freshness`, and `ageMs`; `readQuotaSnapshot()` keeps a sample's origin as `capturedSource`
- **Shared:** `computeSessionFileStats()`, `readSessionFileStats()`, and `firstUserPrompt()` give every provider one `readSessionStats()` implementation over the shared aggregator; `SessionFileStats` gains `availability`, `unavailableReason`, `costUsd`, `costProvenance`, `unpricedCalls`, and `toolFailures`
- **Shared:** `collectUsageEvents()` collects priced usage events from session logs with a per-session cache, and `computeBillingBlocks()` / `findActiveBillingBlock()` group them into five-hour billing blocks with burn rate and end-of-block projections
- **CLI:** `sidekick blocks [--active | --recent | --since <time>] [--csv]` shows five-hour billing blocks computed from session logs, labelled as a local estimate, with the official status-line sample beneath the active block when one has been persisted; `--since` accepts relative windows such as `7d`
- **VS Code:** a Billing block card beneath the quota gauges shows the open five-hour block computed from session logs with burn rate and projections, next to the official status-line sample when present; the CLI dashboard's Sessions summary shows the same block
- **Shared:** `bucketUsage()` and `summarizeUsageRows()` bucket usage events by event time into day, week, month, or session rows
- **CLI:** `sidekick daily`, `weekly`, `monthly`, and `sessions` report usage computed straight from session logs for every detected provider (no extension history store needed), bucketed by usage-event time on the local calendar (`--utc` for UTC), with `--since`/`--until`, `--breakdown` (per-model sub-rows), `--by-project`, `--csv`, and `--json`; `stats` points at `daily` when its store is empty
- **Shared:** pure `historical-data.json` mutations (`applySessionSummary()` and friends) and `importSessionHistory()` shared by the CLI and the extension
- **CLI:** `sidekick import [--since <time>]` folds finished sessions from every provider into the history store behind `stats`, `today`, and the History tab, idempotently and under one short locked write
- **Shared:** `classifySessionActivity()` (event-based, works for every provider), `readSessionReportInputs()` (one read for metrics and transcript), `resolveSessionPath()`, and `getObservedActivityReason()`; `SessionMessage.stop_reason` survives normalization
- **Shared:** `walkRolloutFiles()` / `walkRolloutFilesAsync()`, one capped, newest-first walker for Codex rollouts, and `findSessionFilesWithStats()` for Claude session directories
- **Shared:** `writeStateFile()` and `sidekickStateFileSchema` define the public, versioned `state.json` contract (`schemaVersion: 1`, additive changes only)
- **CLI:** `sidekick statusline` and the dashboard write `state.json` (account, quota with freshness, context, session cost, active billing block) for tmux status bars, menu-bar apps, and scripts, only when the content changed
- **VS Code:** the dashboard writes the same `state.json` on quota updates and billing-block ticks
- **VS Code:** History tab gains hourly "Today", by-model and by-tool stacked series, a project filter, and a previous-period overlay with tile deltas
- **VS Code:** a Health tab in the dashboard (doctor checks, provider diagnostics, failing-tool trends); **CLI:** `stats` shows failing tools over 7 and 30 days with a trend; **Shared:** `mergeFailingToolWindows()` provides the common trend rule

### Changed

- **Shared:** cost figures are labelled by provenance in the HTML report and session dump ("estimated from catalog pricing", "provider-reported", "partly provider-reported, partly estimated"), and unpriced sessions show `—` with the unpriced call count instead of `$0`; the compaction ledger prices re-establishment through the normalized cost path
- **Shared:** Codex `readSessionStats()` uses the same context formula as `computeContextSize()` (uncached plus cached input)
- **Shared:** OpenCode workspace matching no longer treats a parent directory's sessions as belonging to a sub-package workspace
- **Shared:** quota-history daily buckets are keyed by local calendar day, matching the history store and the dashboards
- **Shared:** provider detection is memoised for five seconds per process (`_resetProviderDetectionCache()` for tests)
- **Shared:** observed context windows older than 30 days are ignored on load; session snapshots use the fsynced atomic writer and the directory is trimmed to the newest 200; quota-history appends and prunes run under the cross-process lock; the pricing catalog cache is written atomically
- **Shared:** the promoclock.co request budget drops from 10 s to 4 s; `listSessionPreviews({ since })` rejects an unparseable cutoff instead of silently listing everything
- **Shared:** `AggregatedTokens.reportedCost` is deprecated in favour of `costUsd`; aggregator snapshots bump to schema 5, so snapshots written by earlier versions are replaced by one replay
- **CLI:** startup awaits bounded pricing-catalog hydration so two runs of the same command price identically; the global `--json` flag applies to `dump` (same as `--format json`); commands set an exit code instead of calling `process.exit(1)`, so piped output is never truncated
- **CLI:** every token total (stats, today, dashboard session panel, dump, report) includes cache reads and writes and is labelled "Total (incl. cache)"; `sidekick today` looks up yesterday by local day and takes its peak-hours line from the shared schedule
- **VS Code:** dashboard totals, per-model rows, burn rate, history chart, status bar, session summary, imported history, and the `tokenThreshold` notification all count every billed bucket; `sidekick.notifications.tokenThreshold` now compares against the cache-inclusive total
- **VS Code:** the D3 vendor bundle only includes the modules the mind map uses (611 KB → 133 KB) and Chart.js registers only the controllers the dashboard uses; the stale `out/webview/dashboard.js` (687 KB) is excluded from the package and `vscode:prepublish` cleans `out/` first
- **CLI:** `sidekick quota`, `quota --all`, and `mcp get_quota_status` share `resolveQuota()`, so a fresh status-line sample is never outranked by an older session guess and `--all` no longer forces Codex API-first; `--refresh` asks the API first for every provider; every quota table prints a `Source` row naming the sample origin and age
- **VS Code:** the dashboard's first quota paint goes through `resolveQuota()`, so a fresh status-line or session sample shows immediately and Codex no longer starts with an API call
- **Shared:** Claude, Codex, and OpenCode session stats agree with the aggregator and the transcript projection (guarded by a cross-provider parity test): cache-inclusive per-model totals, cost with provenance for Claude sessions instead of `$0`, real OpenCode compaction and truncation counts, an explicit unavailable state instead of zeros, and no second file open for the label; OpenCode's file reader gains a real `seekTo()` and its database reader a real `exists()`
- **VS Code:** the project timeline's per-session token total is cache-inclusive and its cost uses `costUsd`
- **VS Code:** the first-activation history import covers Codex and OpenCode sessions as well as Claude Code, records provider, project, per-model cost, and tool usage on each session, and uses the same importer as `sidekick import`
- **Shared:** observed sessions are read once per discovery and only re-read when their fingerprint changes, with activity refreshed in place; Codex and OpenCode observed sessions get real activity classification
- **CLI:** `sidekick report` and the dashboard's report action read the session once instead of replaying it through a watcher and parsing the transcript again; the report's metrics now come from the canonical event path
- **VS Code:** the HTML report transcript is read through the provider's canonical reader for every provider
- **Shared:** every Codex discovery path (sessions, listings, id lookup, project folders, subagents, local quota) uses the capped walker and the bounded cwd cache; project-folder enumeration only opens rollouts newer than the SQLite index; the quota scan reads at most `maxSessionFiles` files; Claude session listings stat each file once
- **CLI:** the dashboard subscribes to session-root changes instead of polling every 10 s, memoises panel rendering on the metrics identity, polls only the active provider's status page, and lists sessions through the async preview index (with an accurate "raise --limit" footer)
- **Shared:** `listSessionPreviewsAsync()` results carry `hasMore`
- **VS Code:** activation defers account seeding and git initialisation off the awaited path, constructs the mind map, plan board, and timeline views on first show, and gates hidden or disposed views out of session-event work
- **VS Code:** dashboard messages are coalesced per 250 ms burst, the stats payload drops the timeline, resolving the view no longer walks sessions synchronously, and hot paths read `SessionMonitor.getStatsView()` instead of copying stats per event
- **VS Code:** the dashboard webview script moved out of the inline HTML template into an esbuild bundle (`out/webview/dashboard.js`) fed by an embedded JSON init block; the template shrank to markup and CSS modules

### Fixed

- **Shared:** `onAccountsChanged({ pollIntervalMs })` from a later subscriber is applied (fastest interval wins) instead of being ignored, and the interval resets after the last unsubscribe
- **Shared:** `OpenCodeProvider.dispose()` resets its database status; Codex `listSessionFilesAsync()` records its filesystem fallback so `getLastOperationStatus()` describes the right operation
- **Shared:** the status-line hot path no longer writes to the account registry (self-heal is deferred to ordinary commands)
- **Shared:** a session active only by grace period no longer stays active on collector cache hits for up to five minutes
- **Shared:** the legacy account facade's add/remove run under the registry lock, the self-heal write is silent, `maxPrefixBytes: 0` skips the preview prefix scan, the live `diagnostics` array is documented, and the packaging tests use the OS temp directory
- **VS Code:** `state.json` files each quota sample under the provider that produced it and keeps the latest Claude and Codex samples side by side (`QuotaService` samples are stamped `claude-code`), so a Codex session with Claude credentials no longer alternates Claude and Codex figures under the `codex` key
- **VS Code:** History tab drill-downs keep the project and series filter and carry the project list, so a filtered day or month no longer shows cross-workspace totals and the Project select no longer resets while drilled down; the chart applies its alpha to hex theme colours as well as `rgb()` values
- **CLI:** `--offline` and `--output-file` given before the command are recognised by the command-token scan, so `sidekick --offline stats` still prices from the cached catalog and `sidekick --offline statusline` takes the fast path; `--output-file` writes plain text (colour stays off unless `FORCE_COLOR` is set)

## [0.25.0] - 2026-08-18

### Added

- **Shared:** `listSessionPreviewsAsync()` and `readSessionPreviewAsync()` add bounded-concurrency, cooperative preview reads while keeping the synchronous APIs unchanged
- **Shared:** Codex and OpenCode preview labels are batch-resolved with at most one `sqlite3` subprocess per provider per few hundred sessions listed, with a bounded file-scan fallback when the binary is absent
- **Shared:** OpenCode now implements native all-session enumeration, completing async preview support across all three session providers
- **Shared:** `ObservedSessionCollector.subscribe()` and `SessionMonitor.subscribe()` emit debounced, coalesced changes with previous/current fingerprints and combine filesystem watching with catch-up polling
- **Shared:** `createSessionProviders({ onDiagnostic })` returns every usable provider and structured diagnostics for any provider that cannot operate in the current environment
- **Shared:** provider-neutral `findSessionById()` uses native directory/database indexes and returns `null` for misses instead of reading every transcript
- **Shared:** resolved model catalogs can be exported from one realm and imported into another, including published, observed, and tier-effective context windows plus pricing provenance
- **Shared:** model aliases are registerable, and prefix-inherited context/pricing resolutions identify that match in provenance
- **Shared:** provider-id unions now have stable exported const-array counterparts
- **Shared:** `onAccountsChanged()` notifies hosts of login, logout, and account switches without their own account-state polling loop

### Changed

- **Shared:** provider constructors perform no environment I/O or probing, deferring failures to first use as diagnostics so one unavailable provider cannot terminate a long-lived host at boot
- **Shared:** repeated identical provider degradations are coalesced so factory diagnostics remain bounded across long-lived polling and subscription cycles
- **Shared:** observed-session parses are cached by fingerprint; unchanged collections do zero content reads, refresh activity and observation time, and retain a separate content observation timestamp
- **Shared:** observed sessions expose structured `{ sizeBytes, mtimeMs }` fingerprint parts, and collector reads support bounded concurrency plus cooperative yielding
- **Shared:** observed-session diagnostics add `severity` and `phase` without changing existing diagnostic `kind` strings
- **Shared:** account and quota APIs guarantee same-release schema-valid results, and provider-id runtime values are used by the exported schemas
- **Shared:** all documented package subpaths declare per-condition types and resolve without consumer aliases under Vite and legacy TypeScript Node resolution
- **Shared:** Codex history entries add millisecond `tsMs` while retaining raw epoch-second `ts`, and the internal tail size now scales with `limit`
- **Shared:** `observationOnly: true` projects read-only transcript capabilities instead of requiring consumers to override `resume`
- **Shared:** quota pollers and watchers stay dormant without an account and wake through the account-change signal

### Fixed

- **Shared:** Codex and OpenCode surface missing-`sqlite3` diagnostics on affected results instead of making runtime unavailability look like an empty workspace
- **Shared:** exact model resolutions win before prefix inheritance across sources, and prefix-only pricing is never presented with exact provenance

## [0.24.5] - 2026-08-18

### Added

- **CLI:** `sidekick history` lists recent Codex prompts across every workspace from `~/.codex/history.jsonl`, newest first. `--limit <n>` bounds the count (default 20; the tail read scales with the limit), `--path <id-or-prefix>` resolves a session id or unique prefix to its rollout transcript path for composing with `less`/`jq`, and the global `--json` emits full ids and ISO timestamps. Codex-only for now — Claude Code and OpenCode keep prompts inside per-session files
- **CLI:** `sidekick dump --list` gains `--limit <n>` (default 50) and, together with the interactive session picker, reads a bounded session-preview index instead of labeling every session file — listing cost now tracks the size of the answer, not the size of the history
- **Shared:** session-preview index — `listSessionPreviews()` enumerates stat-first across providers, sorts by mtime, applies `since`/`limit`, and content-reads only the survivors; `readSessionPreview()` reads one file's bounded preview and degrades to `null` fields instead of throwing
- **Shared:** `readCodexHistory()` tail-reads `~/.codex/history.jsonl` with partial-line and multibyte-boundary handling, and `findCodexRolloutFile()` resolves a Codex session id to its `sessions/YYYY/MM/DD/rollout-*.jsonl` transcript, newest mtime winning across monitored Codex homes
- **Shared:** `parseMcpToolName()` splits `mcp__<server>__<tool>` identifiers and ships browser-safe; the session-context projector's MCP-server inference now delegates to it
- **Shared:** async account entry points — `getAccountLoginStatusAsync`, `finalizeAccountLoginAsync`, `switchAccountAsync`, `prepareCodexAccountAsync`, `finalizeCodexAccountAsync`, `switchToCodexAccountAsync` — run the codex CLI probes through `execFile` so a host's event loop stays free; probes resolve before any lock is taken, and the sync entry points keep their exact signatures for CLI callers
- **Shared:** synchronous locked writers — `withFileLockSync()`, `updateJsonStoreAtomicSync()`, `atomicWriteFileSync()` — share the async path's cross-process lock protocol, with an absolute 15s wait ceiling because a sync waiter blocks its event loop
- **Shared:** `AutoSwitchController.switchAccount` accepts a Promise-returning callback and defaults to `switchAccountAsync`; overlapping quota updates are skipped while a switch is in flight, a switch landing after `dispose()` records its cooldown without emitting a stale transition, and a throwing registry read or transition callback is logged instead of becoming an unhandled rejection

### Changed

- **CLI:** `dump --list` prints provider-canonical session ids — for Codex, the bare session UUID rather than the `rollout-…` file basename. The listed id now round-trips into `--session` (the old basename never matched); scripts parsing `--list --json` should expect the new `id` form
- **VS Code:** the extension's stores (tasks, decisions, knowledge notes, plans, notifications, historical data, handoffs, event logs) resolve their root through the same `getConfigDir()` seam as the CLI, so `SIDEKICK_CONFIG_DIR` relocates both together. Users who already export it for the CLI will see the extension read and write that root after upgrading

### Fixed

- **Shared:** the store lock's timeout is measured from the last lock handoff instead of a waiter's first attempt, so a burst of concurrent writers no longer manufactures "Timed out waiting for store lock" once the queue outlives the flat budget — a wedged holder still trips it. A lock whose heartbeat mtime froze more than two minutes ago is reclaimed even when its recorded PID probes alive, healing the permanent wedge a crashed owner with a recycled PID used to leave. The quota-snapshot store drops its private lock copy (which still had the flat-timeout bug) and delegates to the shared writer, keeping the same lock path so mixed-version processes still exclude each other
- **Shared:** four account modules each carried their own lock-free atomic writer with a fixed `.tmp` suffix, making cross-process account writes last-writer-wins. All account writes now go through the shared fsynced writers, registry read-modify-write cycles hold the registry lock, and live credential swaps hold a per-provider auth-swap lock so two switchers cannot interleave a stash/restore of a rotated Codex refresh token. The Claude swap entry points return a failed result on a held lock instead of throwing, matching the Codex twins
- **Shared:** codex login-status and `pgrep` probes no longer freeze the caller's event loop for up to 4s; `ensureDefaultAccounts` and `spawnAccountLogin` run on the async path
- **VS Code:** the account login poll probed the codex CLI on the extension host thread and account switches blocked it outright; polling is now single-flight and async, saves/switches/finalizes await the async account variants, and repeated logins no longer accumulate dead disposables
- **VS Code:** the deactivation store flush goes through the locked sync writer so it cannot clobber a concurrent CLI write, and is skipped while an async save is already in flight — a sync wait there would park the event loop on the very lock that save holds. The unused, unbounded session-listing methods were removed from `SessionMonitor`

## [0.24.4] - 2026-07-25

### Fixed

- **VS Code:** every Chart.js axis, gridline, and legend in the dashboard was hardcoded to dark-theme greys, leaving charts low-contrast to illegible on every light theme. The history chart had the mirror problem — it set no tick color at all and inherited Chart.js's light-biased default. All chart chrome, the context-attribution palette, and the mind-map node palette now resolve from `--vscode-charts-*`, with the previous values kept as fallbacks so themes that do not define chart colors render exactly as before. Charts re-theme live when the color theme changes
- **VS Code:** mind-map node colors are set with a CSS `fill` property rather than an SVG presentation attribute, which is what lets them resolve theme variables at all. The legend is generated from the same map the graph reads, fixing an existing drift where it listed ten of the twelve node types, and each row carries its own node type so hover-to-highlight and click-to-lock cannot fall out of step with the rows
- **VS Code:** Quick Ask created a new output channel on every invocation and never disposed it, permanently accumulating duplicate entries in the Output dropdown
- **VS Code:** with `sidekick.enableSessionMonitoring` disabled, the Agent Hub container still showed nine views whose providers were never registered — trees spun forever and webviews stayed blank. The eight secondary views are now hidden in that state, and the dashboard hosts a placeholder that can turn monitoring back on
- **VS Code:** changing `sidekick.enableSessionMonitoring` appeared to do nothing, because the setting is read once at activation. It now offers a reload
- **VS Code:** the Confirm action on a knowledge note showed on every note, including already-confirmed ones — its `when` clause compared against a context value the extension never set
- **VS Code:** with monitoring disabled, nine commands stayed in the Command Palette (and Add Knowledge Note in the editor context menu) while their handlers were registered only in the monitoring branch, so invoking one raised a raw `command 'sidekick.x' not found`. Each now explains that monitoring is off. Long-standing, not new in this release
- **VS Code:** in a window with no folder open, the Knowledge Notes view was revealed but its provider needs a workspace folder, leaving the view on a spinner. It now renders empty
- **VS Code:** uncaught webview errors were rendered into the session list as product copy; they now go to the extension log
- **VS Code:** the first-activation historical import no longer interrupts a fresh install with a notification about having found nothing
- **VS Code:** the pricing-catalog cache resolved a hardcoded `~/.config/sidekick` — the one config root in the extension missing the Windows branch every other store uses. On Windows the extension and the CLI therefore kept separate caches and each refetched on its own 24-hour TTL. It now resolves through the shared config directory, which also means `SIDEKICK_CONFIG_DIR` moves it with everything else
- **CLI:** the dashboard loaded persisted project data once at startup and never again, so tasks, notes, decisions, and plans written by the VS Code extension or another terminal never appeared until restart. `R` refreshes on demand and data also auto-refreshes every 15 seconds
- **CLI:** load and watcher failures were swallowed into empty catch blocks, leaving a dashboard indistinguishable from a genuinely quiet project. They now raise a toast and set a status-bar badge
- **CLI:** `sidekick dashboard` without a TTY rendered Ink's "Raw mode is not supported" panel into a partial frame and exited 0. It now fails cleanly with exit 1 and a message naming the problem
- **CLI:** a bare `sidekick` printed help to stderr with exit 1, breaking `sidekick | less` and any script checking the exit code
- **CLI:** `sidekick --help` and `sidekick --version` made a network request and created account files before printing anything
- **CLI:** `sidekick --no-color` was rejected as an unknown option, even though chalk already honored it
- **CLI:** switching to a pending session was impossible from the Plans panel, and the session filter was unreachable from the Sessions panel's Mind Map tab — both panels silently shadowed the global key
- **CLI:** when the item list shrank under the cursor, the detail tab and scroll position jumped back to the top of the first tab
- **CLI:** the detail tab bar could highlight a tab whose content was not being rendered
- **CLI:** on the splash screen, panel digits 1 and 2 did nothing while 3 through 8 worked
- **CLI:** only the newest toast was rendered, so concurrent notifications were silently dropped. Up to three now stack
- **CLI:** `sidekick extract -i --json` silently ignored `--json` and ran the interactive picker; the combination is now rejected with exit 1, and `extract -i` falls back to plain output when stdin or stdout is not a TTY
- **Shared:** `fetchPeakHoursStatus()` had no request timeout — the only network call in the package without one, against a third-party host, on a polling path
- **Shared:** `recordObservedContextWindow()` deduplicated its write against a process-global table rather than the target store, so a second `cacheDir` in the same process was never written and a failed write was never retried
- **Shared:** `parseModelId()` reported version `"4"` for every hyphenated Anthropic model ID, because the version pattern accepted dots but not hyphens. This also affects `getModelInfo().version` and model ordering, where 4.5 and 4.6 previously tied

### Added

- **Shared:** the config directory can be redirected with `setConfigDir()` or the `SIDEKICK_CONFIG_DIR` environment variable. Every reader and writer resolves it lazily, so this covers the whole package — previously consumers had no way to point the library anywhere but `~/.config/sidekick`
- **Shared:** the published package now ships its LICENSE and CHANGELOG, and declares `repository`, `homepage`, `bugs`, `keywords`, `author`, and `engines`. `typesVersions` covers every subpath for consumers whose tsconfig still uses Node10 module resolution
- **Shared:** the legacy z.ai estimator's exports are marked `@deprecated`, so editors surface it
- **CLI:** `R` refreshes project data; the help overlay now lists it alongside `p` and `s`, which were previously documented only in the README

### Changed

- **Shared:** `engines` declares Node >= 20, which will surface an `EBADENGINE` warning for anyone installing on Node 18
- **Shared:** `HydrateOptions.cacheDir` is optional and defaults to the config directory
- **CLI:** the Plans panel's source filter moved from `s` to `S`, and the Sessions panel's mind-map node filter from `f` to `F`, so the global session-switch and session-filter keys work everywhere
- **VS Code:** the eight secondary Agent Hub views default to collapsed. This is a first-run default — VS Code persists per-user view layout, so existing users keep their current arrangement until they reset it
- **VS Code:** the dashboard and mind map retain their webview context when hidden, so collapsing and re-expanding no longer rebuilds a 7,000-line document, seven charts, or a converged force-directed graph

### Removed

- **CLI:** the unused ANSI mind-map renderer and a dead colored-phrase helper

## [0.24.3] - 2026-07-24

### Fixed

- Claude Sonnet 5 was priced at $3/$15 instead of its actual $2/$10, overstating cost by 50% on the model both the Claude API and OpenCode providers resolve `balanced` to. Sonnet 5 broke the $3/$15 that every earlier Sonnet charged, and it carries no above-200K surcharge the way Sonnet 4.5 does
- GPT-5.6 Luna was priced at GPT-5.6 Sol's $5/$30 instead of its own $1/$6 — roughly a 5× overstatement. With no static entry of its own it longest-prefix-matched the shorter `gpt-5.6` key, which returns a well-formed but wrong number rather than nothing at all
- Three more GPT-5 tier variants had the same defect: `gpt-5.5-pro` and `gpt-5.4-pro` (both $30/$180, reading as $5/$30 and $2.50/$15 respectively) and `gpt-5.4-nano` ($0.20/$1.25, reading as $2.50/$15)
- A full sweep of the catalog found twelve more chat models inheriting a shorter key's rate. The largest overstatements were `gpt-5-nano` (25× — $1.25/$10 against its real $0.05/$0.40) and `gpt-4.1-nano` (20×); `gpt-5-mini`, `gpt-4.1-mini`, and `gpt-5.1-codex-mini` each read 5× high. The reasoning tiers erred the other way and billed far too little: `gpt-5.2-pro` ($21/$168) and `gpt-5-pro` ($15/$120) both reported $1.25/$10, and `o1-pro` ($150/$600), `o3-pro` ($20/$80), and `o3-deep-research` ($10/$40) reported their base model's rate
- Two entries that had their own key held a stale value: `gpt-5.3-codex` and `gpt-5.3-chat-latest` are $1.75/$14, not $1.25/$10, and `o1-mini` is $1.10/$4.40 rather than the $3/$12 it charged at launch
- Pinned legacy IDs keep their own rate — `gpt-4o-2024-05-13` stayed at $5/$15 when GPT-4o was cut to $2.50/$10
- The static table is the offline baseline behind catalog hydration, so these rates are what users saw before the first successful fetch — and permanently, with hydration disabled or unreachable

### Added

- An explicit 1,050,000-token context window for `gpt-5.6-luna`, matching its published maximum. A Codex-reported per-tier window still supersedes it
- The Codex tier mappings are documented in the model resolution reference, which previously listed only the Claude column

## [0.24.2] - 2026-07-24

### Added

- Model context windows resolve from the LiteLLM catalog's `max_input_tokens`, so a newly released model no longer reads as 200K until the static table is hand-edited. The catalog is the same feed already fetched for pricing
- Provider-reported context windows persist per model in `~/.config/sidekick/observed-context-windows.json` and apply at startup in both the extension and the CLI. Codex reports the window for the account's tier, which can sit well below a model's published maximum (258,400 observed for `gpt-5.6-sol` against a 1,050,000 catalog maximum)
- Static pricing for Claude Opus 5 and Sonnet 5, GPT-5.6 (including `sol` and `terra`), GPT-5.5, and GPT-5.4-mini, with GPT-5.4 corrected from a gpt-4o-anchored guess to its published rate

### Changed

- Inference tier defaults point at current models: Sonnet 5 (balanced) and Opus 5 (powerful) for Claude, `gpt-5.6-sol` for Codex

### Fixed

- Claude Sonnet 4.7 reported a 128K context window against its real 1M, making the context gauge read roughly eight times fuller than it was. Context lookup now tries every source for an exact match before any source's prefix match, so a curated entry is no longer shadowed by a catalog key that merely happens to be a prefix of it
- Catalog aliases derived from `provider/model` entries are dropped when providers disagree, instead of taking whichever value appeared first in the file. Sonnet 4 and Sonnet 4.7 were both inheriting a GitHub Copilot deployment's truncated 128K limit this way
- The dashboard peak-hours banner spans the full width below the gauges instead of collapsing into a one-word-per-line column

## [0.24.1] - 2026-07-22

### Added

- Canonical transcripts in `sidekick-shared` retain provider provenance — entrypoint, meta/sidechain flags, original message roles, cwd, and git branch — so consumers can filter human prompts without reparsing JSONL
- Provider-backed observed-session collection sources expose their adapter's `ProviderCapabilitiesV1` record

## [0.24.0] - 2026-07-22

### Added

- Browser-safe provider usage normalization, non-double-counting pricing with provenance, deterministic token estimation, and canonical transcript projection in `sidekick-shared`
- Node recent-session/transcript read helpers and a resilient observed-session collector with provider/session isolation, bounded backoff, fingerprint bypass, duplicate suppression, and recovery diagnostics

### Changed

- Session events now use a discriminated contract: user/assistant rows require messages while valid summary/system bookkeeping rows may omit them
- Shared provider parsers and `EventAggregator` use normalized cache/reasoning semantics; VS Code diff budgeting uses the shared token estimator
- Provider-reported costs — including zero — are authoritative, so sessions that report $0 display $0 instead of a catalog estimate; observed-session `costUsd` is nullable when unpriced

### Deprecated

- Ambiguous legacy cost APIs remain compatible but are superseded by `calculateNormalizedUsageCost()`

## [0.23.1] - 2026-07-21

### Security

- **Command injection and XSS hardening**: git operations spawn without a shell so branch names and paths are never shell-interpreted, browser-open and clipboard helpers use argument arrays instead of interpolated shell strings, dashboard timeline expansion preserves HTML escaping, and markdown report links refuse `javascript:`/`data:` URLs

### Fixed

- **2026-07 full-repository review backlog resolved**: 143 verified findings across all three packages — security and data integrity, crashes and hangs, CLI dashboard and terminal UX, session pipeline and webviews, cross-package consolidation, and release hygiene. The itemized worklist lives in `spec/`
- **Truthful numbers**: historical session totals no longer double-count into all-time buckets on VS Code restart, Codex cache tokens are counted once, and hyphenated `claude-opus-4-5` usage is priced at Opus 4.5 rates instead of falling back to legacy Opus pricing
- **Observed-session message-less events**: pending-request derivation tolerates summary and bookkeeping rows without a `message`, continues scanning unresolved requests, and retains top-level tool requests with stable fallback IDs
- **CLI dashboard**: quota-failure text wraps instead of rendering one character per line, the `today` date filter includes today in UTC-negative timezones, mouse clicks land on the clicked row, and configured model IDs reach the inference clients instead of being squashed to `haiku`

### Changed

- The legacy VS Code dashboard webview bundle (dead code never loaded by a `<script>` tag) was removed; the dashboard script is generated inline by `DashboardViewProvider`
- Token metric definitions are more truthful: Codex `input_tokens` excludes cached input, per-model totals include cache read/write tokens, and follow-event message counts include only user/assistant messages — dashboard numbers may shift after upgrade
- `sidekick quota` exits non-zero when a requested provider's quota is unavailable, and the deprecated `quota --tier` flag was removed
- Release CI pins `vsce`/`ovsx` versions and preflights Open VSX before publishing; CLI CI adds lint and typecheck gates

## [0.23.0] - 2026-07-18

### Added (sidekick-shared)

- **Versioned observed-session V1 contracts**: provider-neutral discover/read/watch adapters, observable session and capability records, pending-human requests, stable evidence references, provenance/confidence wrappers, and Zod boundary schemas
- **Reusable facts and analytics substrate**: shared status-line formatting and burn estimates, typed doctor reports, atomic task/decision/note writers, categorized error history, beta session-quality scores and trends, code-impact metrics, and an honest compaction ledger
- **Public API release contracts** covering quota, accounts, monitoring, assets, costs, turn/reasoning projections, and observed-session shapes

### Added (sidekick-cli)

- **Fast operator commands**: cache-only `statusline` and `today`, cross-provider `doctor`, atomic task/note/decision capture, generic external-handoff URLs, and the read-only `sidekick mcp` facts server
- **Failure and efficiency views**: top failing tools, session quality/churn/cost history, cost per changed line, per-model impact, and reported-vs-heuristic compaction accounting

### Added (sidekick-vscode)

- **First-run walkthrough and generated command hub**, Claude Code status-line install/uninstall with settings restoration, shared doctor diagnostics, live refresh after CLI task capture, and generic external handoff
- **Dashboard analytics** for error forensics, beta quality trends and factor breakdowns, code impact, and compaction re-establishment cost

### Changed

- **Plans pipeline restored end to end** across shared aggregation, CLI persistence/panels, and VS Code history/board controls, including per-step timing, tokens, tools, and cost
- **More truthful provider normalization**: exact Codex compaction deltas and diff churn are preserved, heuristic compactions are counted once with observed sizes, shared ingest assigns one error taxonomy, OpenCode retry/finish/provider errors enter rollups, project identity resolves symlinks canonically (with automatic migration of legacy raw-slug stores), SQL substitution is index-safe, and database row types have one owner
- **Historical schema v3** adds capped per-session provider/project quality and impact records; aggregator snapshots advance to v3

### Removed (sidekick-shared)

- **Deprecated z.ai observed-traffic estimator exports** are no longer part of the package root. Product quota continues through the authoritative z.ai quota API and cached-snapshot fallback

## [0.22.0] - 2026-07-02

### Added (sidekick-cli)

- **Working date filter mode**: The dashboard's `[D]ate` filter parses `today`, `yesterday`, `12h`/`2d`/`1w`, `YYYY-MM-DD`, and `>`/`<` prefixes instead of silently falling back to substring matching; invalid expressions show the filter error without blanking the list
- **Mouse-capture toggle**: `M` key and `--no-mouse` flag restore terminal text selection/copy; state shows in the status bar and persists via `cli-config.json`
- **Scrollable help overlay** with `j`/`k` and ▲/▼ indicators for short terminals
- **`--help` examples** on the root command, `quota`, `extract`, and `dump`; **strict `choices()` validation** for `--provider`, `report --theme`, `tasks --status`, and `quota --tier`
- **Confirmation before `account --remove`** (Claude and Codex paths): interactive y/N, or `--yes`/`--force` for automation; `--json`/non-TTY without the flag exits 1

### Fixed (sidekick-cli)

- `q` is typable in the dashboard filter box; panel keybindings (e.g. Mind Map `f`) win over shadowable global keys while active; overlays reposition on terminal resize and clamp to narrow screens; the help and changelog overlays clamp their scroll to content (no blank box or frozen scroll-up when over-scrolled); the Sessions summary tasks line renders its total again; detail-pane wrapping matches the active layout mode instead of assuming the default side-panel width

### Changed (sidekick-cli)

- Ctrl+C always quits the dashboard, even with an overlay open; `V`/`r` are inactive on the splash screen

### Added (sidekick-vscode)

- **Actionable trigger notifications**: session-monitoring toasts now carry action buttons. Security triggers (credential file access, destructive commands, sensitive path writes) offer **Open Dashboard** and **Mute This Trigger**; noisy mid-session triggers (tool-error bursts, context compaction, agent cycling) offer **Snooze 1h** and **Mute This Trigger**; the high-token-usage warning offers **Open Dashboard** and **Snooze 1h**. Mute persists `sidekick.notifications.triggers.<id>: false`; Snooze is in-memory and clears on window reload
- **Welcome content for empty monitoring views**: the Event Stream, Subagents, and Latest Files Touched views no longer render as blank panes when no agent session is active. Each now explains what will appear there and offers a one-click action (Open Session Dashboard / Refresh Session)
- **`Sidekick: Import Historical Session Data` in the Command Palette**: the command was registered but never contributed to the manifest, so it could previously only be triggered from the dashboard

### Changed (sidekick-vscode)

- **BREAKING — three default keyboard shortcuts have moved.** The old chords shadowed core VS Code defaults (Explorer view, Debug view, and inline suggest / Copilot inline chat). The features now live on `Ctrl+K` / `Cmd+K` chords; rebind in Keyboard Shortcuts (search "sidekick") if you prefer the old ones:

  | Command                             | Old (Win/Linux / macOS)        | New (Win/Linux / macOS)         |
  | ----------------------------------- | ------------------------------ | ------------------------------- |
  | `Sidekick: Explain Selected Code`   | `Ctrl+Shift+E` / `Cmd+Shift+E` | `Ctrl+K Ctrl+E` / `Cmd+K Cmd+E` |
  | `Sidekick: Generate Documentation`  | `Ctrl+Shift+D` / `Cmd+Shift+D` | `Ctrl+K Ctrl+G` / `Cmd+K Cmd+G` |
  | `Sidekick: Quick Ask (Inline Chat)` | `Ctrl+I` / `Cmd+I`             | `Ctrl+K Ctrl+A` / `Cmd+K Cmd+A` |

  `Ctrl/Cmd+Shift+Space` (Trigger Completion) and `Ctrl/Cmd+Shift+M` (Transform Selected Code) are unchanged

- **Command Palette hygiene**: every command now declares the `Sidekick` category, so palette labels render as `Sidekick: <title>` and all commands still match a "sidekick" search. The five Explain Code and five Explain Error complexity levels now have distinct titles (`Explain Code: ELI5` vs `Explain Error: ELI5`, etc.), and sixteen context-only or argument-only commands (explain-level variants, `Explain Error with AI`, `Fix Error with AI`, `Set Session Provider`, and the knowledge-note Edit/Delete/Confirm actions) are hidden from the palette because they would error when invoked bare; they remain available from their context menus, code actions, and the dashboard

### Deprecated (sidekick-vscode)

- **`sidekick.zai.tier`**: now marked with a deprecation message in the Settings UI. Authoritative z.ai quota is read directly from z.ai's quota API; the setting has no effect and is kept only so previously stored values remain valid

### Changed (sidekick-shared)

- **Version bump to 0.22.0**: No functional changes; published only to keep the shared library in lockstep with the VS Code extension and CLI. Behavior is identical to 0.21.6

## [0.21.6] - 2026-07-02

### Added (sidekick-shared)

- **Codex reset credits**: New `fetchCodexResetCreditsFromApi()` reads ChatGPT's `wham/rate-limit-reset-credits` endpoint and returns a `CodexResetCreditsSnapshot` (available count plus per-credit title/status/expiry), with the new `CodexResetCredit` / `CodexResetCreditsSnapshot` types and `codexResetCreditSchema` / `codexResetCreditsSnapshotSchema` validators. `fetchCodexQuotaFromApi()` now attaches this snapshot to the returned quota state, authenticating with the Codex `auth.json` `account_id` (sent as `ChatGPT-Account-ID`) when present. `writeQuotaSnapshot`, the `CodexQuotaWatcher`, and the Codex session provider preserve an existing reset-credits snapshot when a session-sourced write omits it (Codex-only), so local session updates never wipe API-fetched credits. Every reset-credit fetch failure is swallowed and leaves the quota otherwise intact

### Added (sidekick-cli)

- **Codex reset credits in `sidekick quota`**: When Codex quota is fetched from the API (`--refresh`, or the API-first `--all` view), the Rate Limits output now shows a `Reset Credits: N available` line plus a per-credit `Expires` row for each available reset grant

### Added (sidekick-vscode)

- **Dashboard Codex reset credits**: The Codex "Rate Limits" tile now shows a reset-credits panel — the number of available reset grants and each one's expiration. To populate it, the dashboard resolves Codex quota API-first (with automatic fallback to local rollouts and the cached snapshot), and preserves the last API-fetched credits across session-sourced snapshot writes

### Changed (sidekick-cli, sidekick-vscode)

- **Bundled `sidekick-shared` 0.21.6**: Both the CLI and the extension pick up `fetchCodexResetCreditsFromApi()` and the reset-credits snapshot on Codex quota state

## [0.21.5] - 2026-06-30

### Fixed (sidekick-shared)

- **Prefer the aggregate Codex rate-limit family over model-specific ones**: Codex emits multiple rate-limit families per session keyed by `limit_id` — the aggregate plan quota (`codex`, or absent on older payloads) plus per-model/feature families (e.g. `codex_bengalfox`, `premium`). Every local-data selector previously read "the latest `rate_limits`" without inspecting `limit_id`, so a freshly-used per-model family at 0% with a later-resetting window could win the newest-window comparison and mask the real plan quota. A new exported `isAggregateCodexLimit()` helper now ranks the aggregate family first in every selection site — the rollout reader, the live `CodexRolloutParser`, the cross-file quota ranker, and the snapshot-retention guard — falling back to a model-specific sample only when no aggregate one exists. No-op for Claude (no `limit_id`) and z.ai (`zai-*`)

### Fixed (sidekick-cli)

- **`sidekick quota --all` no longer shows Codex at 0%**: The aggregate plan quota is now always preferred over a per-model family that reads 0% with a later reset window, so `--all` matches `--provider codex --refresh`. `quota --all` also fetches Codex API-first (with automatic local fallback), matching the live Claude/z.ai legs; the single-provider `quota --provider codex` stays local-by-default (live via `--refresh`)

### Fixed (sidekick-vscode)

- **Dashboard Codex tile and status bar show the true plan quota**: Through the bundled `sidekick-shared` update, the Codex rate-limit tile, status bar, and Codex session provider now surface the aggregate plan quota instead of being masked by a trailing per-model family reporting 0%

## [0.21.4] - 2026-06-30

### Fixed (sidekick-shared)

- **Live-first active-account resolution**: New `resolveActiveClaudeAccount()` / `resolveActiveCodexAccount()` (and the `ResolvedActiveAccount` type) resolve the currently logged-in account from the live provider auth (`~/.claude/.claude.json` oauthAccount; the `~/.codex/auth.json` id_token JWT) and fall back to the saved registry, mirroring the live-first z.ai path. On an unambiguous match to a saved profile they self-heal the stale active pointer — best-effort, never throwing, never creating or deleting profiles — so registry-keyed data (quota history, auto-switch) tracks the real account. `getActiveAccountStatus()`, the multi-provider Claude quota path, and the Codex quota watcher now route through these resolvers

### Fixed (sidekick-cli)

- **`sidekick quota` shows the logged-in account**: The account line now reflects the currently logged-in Claude/Codex account even after a native `claude /login` or `codex login`, instead of the stale saved registry pointer

### Fixed (sidekick-vscode)

- **Status bar, dashboard, and session provider track the live account**: The Claude status bar, dashboard Codex tile, account status, and Codex session provider now follow the live logged-in account and self-heal the saved active pointer, so an external login is detected as a change

## [0.21.3] - 2026-06-23

### Added (sidekick-shared)

- **Quota projection helpers**: New exported `projectQuotaWindow()` / `withQuotaProjections()`, the `FIVE_HOUR_WINDOW_MS` / `SEVEN_DAY_WINDOW_MS` constants, and the `QuotaProjectionInput` type generalize the previously Claude-only end-of-window utilization projection, so Codex and z.ai quota states now populate `projectedFiveHour` / `projectedSevenDay`. Projection is idempotent and honors a `capturedAt` timestamp

### Changed (sidekick-cli)

- **`sidekick quota` projects every provider**: Quota output is now a unified table with aligned `now` / `projected` / `resets` columns, and projected end-of-window utilization is shown for all providers (Claude, Codex, z.ai) — previously Claude only. Bars are clamped to 0–100% and a `—` placeholder shows when a projection is unavailable; `sidekick quota --all` uses the same layout

### Fixed (sidekick-shared)

- **Bounded synchronous CLI probes**: Every synchronous `execFileSync` / `spawnSync` / `execSync` probe (keychain, Codex login / `pgrep`, `git rev-list`, `sqlite3`) now runs with `timeout: 4000` and `killSignal: 'SIGKILL'`, so a hung CLI, keychain prompt, or database can no longer block the caller indefinitely

### Fixed (sidekick-vscode)

- **Compact provider-outage status**: The dashboard's provider-status card now renders through a dedicated, testable display model (`providerStatusDisplay`) with severity, title, summary, an "N affected" count, and an `http(s)`-validated incident link, and inserts upstream status text/links via `textContent` / `createElement` instead of `innerHTML` (removing an HTML-injection vector)

### Security

- **npm audit**: Resolved reported dependency advisories across the monorepo — `dompurify` `^3.4.11` (VS Code webview sanitizer), `esbuild` `^0.28.1`, and `vitest` `^4.1.9`

### Changed (repo)

- **Repo-wide Prettier formatting**: Added a shared `prettier.config.cjs`, `format` / `format:check` scripts in all three packages, `scripts/format-all.sh` / `scripts/format-check-all.sh`, a `Format` CI workflow, and formatting gates in the release workflow

## [0.21.2] - 2026-06-22

### Changed (sidekick-shared)

- **Authoritative z.ai quota API**: z.ai Coding Plan quota is now read from z.ai's `api/monitor/usage/quota/limit` endpoint instead of being estimated from observed OpenCode traffic. New `zaiQuotaApi.ts` exports `resolveZaiQuota()`, `fetchZaiQuotaFromApi()`, `readZaiCredentials()`, and `quotaStateFromZaiQuotaLimitPayload()` — mapping the returned `TOKENS_LIMIT` percentages and `nextResetTime` values into Sidekick's 5-Hour / Weekly model, with credential discovery (OpenCode's stored `zai-coding-plan` → `zai` token, then `ANTHROPIC_BASE_URL` / `ANTHROPIC_AUTH_TOKEN`) and cached-snapshot fallback. The former observed-traffic estimator (`zaiQuota.ts` / `zaiQuotaWatcher.ts`) remains exported for compatibility but is deprecated and no longer used for product quota display

### Changed (sidekick-cli)

- **`sidekick quota --provider zai`** now renders authoritative z.ai plan utilization from z.ai's quota API (5-Hour / Weekly windows with real reset times), falling back to a cached snapshot when the API is unavailable. The `--tier lite|pro|max|auto` flag is deprecated and no longer affects the displayed utilization

### Changed (sidekick-vscode)

- **z.ai quota in the dashboard**: the z.ai card is now labeled "Live z.ai API" or "Cached z.ai API snapshot" (previously "Estimated from observed traffic"), reflecting authoritative quota from z.ai's API. The `sidekick.zai.tier` setting is deprecated and inert

## [0.21.1] - 2026-06-21

### Added (sidekick-shared)

- **z.ai Coding Plan quota derivation**: New `zaiQuota.ts` and `zaiQuotaWatcher.ts` modules derive an estimated `QuotaState` from OpenCode assistant turns tagged `providerID ∈ {zai, zai-coding-plan}`. Because z.ai exposes no quota/usage HTTP API (verified against `docs.z.ai/openapi.json`), utilization is computed by accumulating per-turn tokens into 5-hour and 7-day rolling windows and comparing against the published per-tier prompt budgets (Lite 80/400, Pro 400/2000, Max 1600/8000 prompts per 5h/week). Authoritative reset timestamps are extracted from trapped `1308`/`1310`/`1313`/`1309` business error codes when present

### Added (sidekick-cli)

- **z.ai quota on `sidekick quota`**: `sidekick quota --provider zai` derives and renders z.ai Coding Plan quota from observed OpenCode traffic; `--tier lite|pro|max|auto` overrides the plan tier used for utilization math (default `auto`). `sidekick quota --provider opencode` auto-routes to z.ai when z.ai traffic is detected. `sidekick quota --all` now includes the z.ai section when active, and `quota history --provider zai` renders a 13-week heatmap for the z.ai runtime

### Added (sidekick-vscode)

- **z.ai quota in the dashboard**: When OpenCode is the active session provider and z.ai routing is detected, the dashboard renders a third quota card (5-Hour / Weekly) labeled "Estimated from observed traffic". z.ai quota flows through the snapshot/history pipeline so the 13-week heatmap works automatically
- **`sidekick.zai.tier` setting**: New setting (`auto` | `lite` | `pro` | `max`, default `auto`) overrides the z.ai plan tier used for utilization math
- **Quota alerts for OpenCode**: Quota-failure alerts now also fire when the active session provider is `opencode`, so z.ai rate-limit errors surface as notifications

### Fixed

- **OpenCode data directory resolution**: `getOpenCodeDataDir()` now probes both the macOS (`~/Library/Application Support/opencode`) and Linux-style (`~/.local/share/opencode`) candidate paths and returns whichever actually contains `opencode.db`, matching where OpenCode's CLI writes on real installations. Previously, on macOS machines where OpenCode writes to `~/.local/share/opencode`, the dashboard and quota features failed to detect the DB

### Limitations

- The z.ai quota is **estimated, not authoritative**, and several capabilities are not yet delivered. z.ai exposes no usage API, so utilization is derived only from OpenCode traffic observed on this machine/workspace and compared against provisional per-tier prompt budgets. z.ai is **observed-only** (not selectable as an inference provider) and has **no account management** in this release; auto-tier detection under-reports early in a cycle; reset times are approximate unless a rate-limit error is trapped; OpenCode has no native (non-z.ai) quota. See the OpenCode provider guide for the full list of current limitations and planned work.

## [0.21.0] - 2026-06-21

### Added (sidekick-shared)

- **Account Management 2.0**: Provider-neutral account acquisition and switching APIs for Claude Max and Codex. `beginAccountLogin()`, `getAccountLoginStatus()`, `finalizeAccountLogin()`, and `spawnAccountLogin()` support isolated login profiles; `listAllAccounts()` and `switchAccount()` expose a shared account switcher surface for hosts
- **Claude profile homes**: Claude accounts now have canonical profile homes under Sidekick's account store, with account-specific macOS keychain service suffixes and startup migration from legacy flat backups. Switching applies the selected profile back to the live Claude home without destroying unrelated saved accounts
- **Terminal sync and quota auto-switch primitives**: New opt-in terminal profile pointers, shell hook/launcher helpers, and a default-off `AutoSwitchController` for switching to a healthier saved account when quota crosses a configured threshold
- **Account Zod schemas**: `sidekick-shared/schemas` and the package root now export account-management validators including `beginAccountLoginResultSchema`, `accountLoginStatusSchema`, `accountManagerResultSchema`, and `listAllAccountsResultSchema`

### Added (sidekick-cli)

- **Account login and all-provider views**: `sidekick account --login` starts provider-isolated login, `--provider all` lists Claude and Codex accounts together, `--launcher` creates opt-in terminal launchers, and `--auto-switch <pct|off>` persists the CLI auto-switch preference
- **Multi-provider quota output**: `sidekick quota --all` renders Claude and Codex quota state together — each provider degrades independently, so one provider's quota still prints when the other is unavailable; `--all --json` emits a provider-keyed payload suitable for dashboards and automation

### Added (sidekick-vscode)

- **Account sign-in and all-provider switching**: New commands for signing into Claude/Codex accounts from the integrated terminal and switching across all saved providers from one QuickPick. The account status bar now opens the all-provider switcher
- **Quota auto-switch setting**: `sidekick.accounts.autoSwitchThreshold` enables the default-off auto-switch controller in the extension host

### Documentation

- Added an Account Management provider guide covering the API contract, TTY-less login sequence, runtime schemas, and operational caveats for downstream desktop hosts.

## [0.20.0] - 2026-06-17

### Added (sidekick-shared)

- **Actionable session asset extraction**: New Node-only extraction APIs collect URLs, filesystem-validated file paths, commands the agent suggested for the user to run, and plan-mode plans from recent Claude Code and Codex sessions for exactly one cwd. `gatherAssetsForCwd()` merges supported agents with recency sorting, dedupe, and per-type caps; lower-level `extractUrls()`, `extractFilePaths()`, `extractCommands()`, `readClaudeAssets()`, and `readCodexAssets()` are exported for custom tooling. The API is safe for CLI and VS Code extension-host code, but intentionally not exported from `sidekick-shared/browser`
- **Session asset provenance**: Extracted assets now carry optional `agent`, `sessionPath`, and `source` metadata so CLI, VS Code, and custom tools can label where each URL, path, command, or plan came from without changing the stable `text`/`display` fields

### Added (sidekick-cli)

- **`sidekick extract`**: New one-shot command for pulling URLs, paths, commands, and plans out of recent Claude Code and Codex chats. Supports grouped colored text, `--json`, `--type url,path,command,plan`, `--limit`, and `-i/--interactive` picker actions that open URLs or copy selections. The command preserves exact-cwd scoping and reports OpenCode as unsupported instead of silently reading other providers
- **Extract output polish**: `sidekick extract` now validates invalid `--type` and `--limit` values, preserves `inChat` in JSON output, and labels text output with the source agent for each asset

### Added (sidekick-vscode)

- **Native asset extraction command**: `Sidekick: Extract Session Assets` opens a searchable VS Code QuickPick backed by the shared extractor. URLs open externally, file paths open in the editor at their line when available, commands copy to the clipboard, and plans open as Markdown scratch documents

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing the feature in [#17](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/17), adapted from his MIT-licensed [`trawl`](https://github.com/B33pBeeps/trawl) project.

## [0.19.3] - 2026-06-17

### Added (sidekick-shared)

- **Assistant turn timeline**: `segmentAssistantTurn()` now emits a required v2 `timeline` array that preserves reasoning, narration, and tool groups in original arrival order while keeping the final answer text excluded. The mirrored Zod schemas and public type exports include the new timeline contract for browser and IPC consumers

### Changed (sidekick-vscode)

- **Conversation view interleave**: The transcript rail now renders assistant reasoning, tool calls, and narration from the shared assistant-turn timeline, preserving provider-normalized arrival order for Claude, Codex, and OpenCode sessions while keeping the final answer separate. Tool calls render as concise rows with their summary inline, while tool results stay expandable to reveal their output

## [0.19.2] - 2026-06-15

### Added (sidekick-shared)

- **Assistant turn projection**: Browser-safe helpers that segment a provider-normalized assistant turn into a compact, UI-ready Process + Answer shape. `segmentAssistantTurn()` keeps only the final contiguous text run as `answer` and moves earlier narration, tool calls, and reasoning into `process.steps` / `reasoningBlocks` — adjacent tool calls collapse into grouped `toolGroup` steps, and process/reasoning are length-capped (with an "N omitted" marker) while the answer stays uncapped. `assistantTurnEventsFromSessionEvents()` adapts canonical `SessionEvent[]` into the turn-event stream the segmenter consumes, and `extractTurnSubagents()` / `reasoningSummary()` / `isAssistantTurnSubagentTool()` cover Claude `Task` subagent refs and bold-heading reasoning summaries. `Task` tool inputs are projected **without leaking the prompt** — only `subagent_type` and `description` survive. The mirrored Zod schemas (`assistantTurnProjectionSchema`, `assistantTurnEventSchema`, `assistantTurnProcessStepSchema`, `assistantTurnSubagentSchema`, and friends) validate the shape at UI/IPC boundaries, and the whole module is exposed fs-free via the `sidekick-shared/browser` and `sidekick-shared/schemas` subpaths

## [0.19.1] - 2026-06-09

### Added (sidekick-shared)

- **Zod boundary schemas**: Runtime validation for the data shapes that cross process/IPC boundaries — quota (`quotaStateSchema`, `quotaWindowSchema`, `providerQuotaStateSchema`, `claudeProviderQuotaStateSchema`, `codexProviderQuotaStateSchema`, `providerQuotaMapSchema`, `peakHoursStateSchema`, `quotaFailureDescriptorSchema`), quota history (`quotaHistorySampleSchema`, `quotaHistoryDailyBucketSchema`), and account status (`activeAccountStatusSchema`, `activeProviderAccountStatusSchema`). Each is exported alongside its mirrored TypeScript type
- **`extractSessionEvents()` helper**: Unwraps Claude Code's `{ type: 'progress', data: { message } }` envelopes — which `sessionEventSchema` alone rejects — into canonical `SessionEvent[]`. Recurses through nested envelopes (depth-bounded at 8), returns zero events for unrecognized input, and never throws
- **`sidekick-shared/schemas` subpath**: A dedicated entry point exposing the Zod boundary schemas without `node:fs` / `node:path` — lean enough to import into browser bundles or boundary-validation modules without dragging in the rest of the library

### Changed (sidekick-shared)

- **Forgiving model-ID lookups**: `getModelContextWindowSize()`, `parseModelId()`, and `getModelPricing()` now trim and lowercase their input, so padded or mixed-case IDs (e.g. `" Claude-Opus-4-8 "`) resolve without caller-side normalization. `getModelPricing()` still tries the verbatim ID first — preserving mixed-case LiteLLM override keys — before retrying normalized
- **`sideEffects: false`**: The package is now marked side-effect-free so downstream bundlers can tree-shake unused exports

## [0.19.0] - 2026-06-09

### Added (sidekick-shared)

- **Claude Opus 4.8 & Fable 5 support**: `claude-opus-4-8` and `claude-fable-5` (Anthropic's new Mythos-class flagship) are now recognized everywhere models are interpreted — 1M-token context windows in `getModelContextWindowSize()`, static pricing (Opus 4.8: $5/$25 per MTok; Fable 5: $10/$50 per MTok, with standard 1.25×/0.1× cache write/read multipliers), `parseModelId()` recognizes the `fable` family, `shortModelName()` renders "Fable", and model pickers rank Fable above Opus

### Changed (sidekick-shared)

- **Codex account switching now swaps `~/.codex/auth.json`**: Switching Codex accounts previously only updated the Sidekick registry pointer and relied on `CODEX_HOME` redirection, so codex terminals outside Sidekick never saw the switch. `switchToCodexAccount()` now mirrors the Claude switch pattern — it syncs the live (rotated) tokens back into the matching profile backup, then atomically swaps the target profile's `auth.json` into the system `~/.codex/` home, with rollback on failure. Live credentials are never overwritten by a staler copy of the same account (Codex rotates refresh tokens; resurrecting an old one permanently invalidates the login). Profile directories under `~/.config/sidekick/accounts/codex/profiles/` are now pure credential backups — `resolveSidekickCodexHome()` always returns the system home — and `finalizeCodexAccount()` activates freshly added accounts through the same swap. A one-time startup reconciliation migrates installs created under the old dual-home model; unknown live credentials are stashed, never dropped

### Fixed (sidekick-shared)

- **Opus 4.6/4.7 cost over-estimation**: Dashed model IDs (`claude-opus-4-6`, `claude-opus-4-7`) used to prefix-match the `claude-opus-4` pricing entry ($15/$75) instead of their actual $5/$25 rate, inflating estimated costs 3×. The static table now carries explicit dashed and dotted keys for Opus 4.6/4.7/4.8 and corrects the dotted `claude-opus-4.6` entry
- **Haiku 4.5 unpriced under dashed IDs**: `claude-haiku-4-5-20251001` matched no static pricing key (only the dotted `claude-haiku-4.5` existed), so costs rendered as "—" unless the LiteLLM catalog hydration rescued it. Dashed keys for Haiku 4.5 and Sonnet 4.5/4.6 are now in the static table
- **Temp-file cleanup in profile state writes**: `atomicWriteJson()` now removes its `.tmp` file when the write or rename fails instead of leaving it behind

### Changed (extension)

- **Refreshed Anthropic model tier defaults**: The `claude-api` and `opencode` inference providers now resolve fast/balanced/powerful to `claude-haiku-4-5` / `claude-sonnet-4-6` / `claude-opus-4-8`. The previous defaults were retired or retiring upstream — `claude-3-5-haiku-20241022` was retired in February 2026 (requests 404), and `claude-sonnet-4-20250514` / `claude-opus-4-20250514` retire June 15, 2026. `ApiKeyClient`'s availability probe and shorthand mapping were updated to match
- **Fable display names**: Dashboard, conversation view, and webview model labels recognize `claude-fable-5`; the dashboard context-window tooltip no longer claims a fixed 200K window
- **Bundled `sidekick-shared` 0.19.0**: Account switching from the extension activates Codex profiles via the `auth.json` swap

### Changed (CLI)

- **Codex account swap warnings**: `sidekick account --provider codex` surfaces swap warnings on add, switch, and remove — a running codex process that needs restarting, stale credentials, or OS-keyring credential storage that Sidekick cannot swap

## [0.18.5] - 2026-06-04

### Added (sidekick-shared)

- **Session context evidence snapshots**: New `sessionContext` module projects a provider-neutral view of what an assistant has "seen" in a session. `buildSessionContextSnapshot()` extracts layered evidence sources (system, user prompts, tool inputs/outputs, thinking) from canonical `SessionEvent` streams; `calculateSessionContextPressure()` maps token usage to a low/medium/high band (60% / 80% thresholds); `createSessionContextProjector()` builds snapshots incrementally; and `readSessionContextSnapshot()` reads them through a provider reader. New types `SessionContextSnapshot`, `SessionContextSource`, `SessionContextCapabilities` (observed tools, MCP servers, permission mode, rate limits), and `SessionContextPressure`. Exported from both `sidekick-shared` and `sidekick-shared/browser`; all three session providers (`claude-code`, `codex`, `opencode`) gain a `readSessionContextSnapshot()` method

### Fixed (sidekick-shared)

- **Codex session evidence gaps**: The Codex parser now emits `system` audit events for base instructions and developer/system messages, normalizes `token_count` records into `system` events that carry normalized rate limits, expands a single `apply_patch` into one `Edit` per file, dedupes repeated `exec_command` / `mcp_tool_call` emissions, and preserves MCP server attribution (`_sidekickMcpServerName`) on synthesized tool inputs. `EventAggregator` now understands the `system` event type — these events are excluded from message counts and from tool/task/plan/subagent extraction, but still contribute to system-prompt context attribution and token totals. A new `ProviderReaderSessionWatcher` plus `parseTranscriptFromEvents()` route Codex sessions through the canonical `SessionEvent` → transcript path for parity with the other providers
- **HTML report source labels**: Transcript source labels (e.g. "base instructions", "token count", "developer") now render with a dedicated `.message-source` style instead of reusing the model-name badge
- **Codex stats read failures**: `readSessionStats` now surfaces a malformed-rollout error under `DEBUG` instead of swallowing it silently

### Changed (extension)

- **Codex parsing parity**: `ProjectTimelineDataService` and the related extension wiring consume the canonical Codex parsing path (provider reader + `parseTranscriptFromEvents`), keeping the project timeline, dashboard, and reports consistent with the CLI
- **Bundled `sidekick-shared` 0.18.5**: Picks up session context evidence snapshots and the Codex evidence gap closures

### Changed (CLI)

- **Consistent Codex transcripts**: `sidekick dashboard` and `sidekick report` now parse Codex sessions via `parseTranscriptFromEvents()`, matching the canonical event pipeline used elsewhere
- **Bundled `sidekick-shared` 0.18.5**: Picks up session context evidence snapshots and the Codex evidence gap closures

## [0.18.4] - 2026-05-27

### Fixed (sidekick-shared)

- **Codex quota snapshot selection across multiple rollout files**: When multiple Codex sessions report rate-limit data, the resolver now picks the snapshot from the newest reset window and, within the same window, the highest observed utilization — instead of returning whichever rollout file happened to be scanned first. New helpers `isPreferredQuotaHit()` and `findAccountRolloutFiles()` (which searches across all configured Codex home directories) replace the previous first-match return. `shouldKeepExistingSnapshot()` in the snapshot cache prevents a stale rollout from overwriting a higher-fidelity cached snapshot for the same reset window

### Changed (sidekick-shared)

- **Peak hours scoped to Claude Code session provider**: New helpers `scopePeakHoursToSessionProvider()`, `isClaudeCodeSessionProvider()`, and `createPeakHoursNotApplicableState()` gate peak-hours state on both the `claude-max` inference provider and the `claude-code` session provider. `PeakHoursState` gains an optional `notApplicable` field for providers where peak hours are irrelevant

### Changed (sidekick-vscode)

- **Peak hours hidden for non-Claude Code sessions**: `PeakHoursService` now takes a `getSessionProviderId` callback and requires both `claude-max` inference and `claude-code` session provider before polling. The dashboard pill and status bar glyph are suppressed for OpenCode and Codex session providers, and switching session providers triggers an immediate reconcile

### Changed (sidekick-cli)

- **`sidekick peak --provider <id>`**: New flag gates peak-hours output on the session provider. When the resolved provider is not `claude-code`, the command prints a "not applicable" message instead of calling the upstream endpoint. `sidekick peak` without `--provider` continues to auto-detect

### Fixed (sidekick-vscode)

- **Codex quota fallback on dashboard open**: When no live Codex session provides quota and the dashboard is opened or the provider switches to Codex, the dashboard now calls `resolveCodexQuotaFromLocalSources()` (workspace rollouts → account rollouts → snapshot cache) instead of only reading the snapshot cache directly

## [0.18.3] - 2026-05-19

### Added (sidekick-shared)

- **Per-workspace quota history (`appendQuotaHistorySample`, `readQuotaHistoryRange`, `readQuotaHistoryDailyBuckets`, `pruneQuotaHistory`, `getWorkspaceIdFromPath`)**: New append-only JSONL store at `~/.config/sidekick/quota-history/<workspaceId>/<provider>.jsonl`. 60-second per-sample debounce, 91-day (13-week) retention, atomic prune above 16 KB, `0600` file mode and `0700` directory mode, and an in-process append chain that prevents interleaved writes from concurrent callers. Workspace ids are `sha256(realpath)[0..16]` so the CLI and extension agree on the same store for a given folder. Live append failures are swallowed so the quota emission path is never poisoned, and snapshot writes are mirrored so existing latest-snapshot consumers keep working unchanged
- **`CodexQuotaWatcher` history hook**: New optional `workspaceId` and `appendHistorySample` options; when `workspaceId` is provided, every live Codex quota emit also appends a sample to the per-workspace history

### Added (sidekick-cli)

- **`sidekick quota history`**: New subcommand that renders a 13-week GitHub-contributions-style heatmap of quota utilization for the current workspace. Flags: `--weeks <n>` (1-26, default 13), `--provider claude|codex` (default both), `--workspace <path>` (default cwd). Bucketed glyphs (`· ░ ▒ ▓ █`) are color-coded by utilization band (≤0 / <25 / <50 / <75 / ≥75), with per-provider rows and a peak / avg / unavailable-days / samples footer. Days that hit `available: false` render as a red `×`. With the inherited `--json` flag, emits a `{ workspaceId, weeks, providers: { claude?, codex? }, generatedAt }` payload — the same shape consumed by the VS Code dashboard

### Added (sidekick-vscode)

- **Quota History dashboard panel**: New "Quota History · Last 13 weeks · peak utilization per day" section under the quota readout. Per-provider SVG heatmap (Claude / Codex) using bucketed `var(--vscode-textLink-foreground)` shades, per-cell `<title>` tooltips (date · peak % · sample count), a red overlay for days that hit "unavailable", and a "Less / More" legend. The section auto-hides when no data exists for either provider
- **History sampling**: Every Claude quota refresh from `QuotaService` and every Codex quota update from `CodexSessionProvider` now writes a sample into the shared workspace history JSONL when a workspace is open and a saved account is active. New `utils/workspaceId.ts` wraps `vscode.workspace.workspaceFolders[0]?.uri.fsPath → getWorkspaceIdFromPath` so the extension and CLI hash the same path to the same id

## [0.18.2] - 2026-05-19

### Added (sidekick-shared)

- **Codex quota orchestrator (`resolveCodexQuota()`)**: New entry point that resolves Codex rate-limit data in a single call with a configurable `source: 'local' | 'api' | 'auto'`. The `local` path walks the workspace's most recent Codex rollout, then recent account-level rollouts under `CODEX_HOME/sessions`, then the account-scoped snapshot cache; `api` calls Codex's ChatGPT `wham/usage` endpoint first with a local fallback; `auto` tries local first and falls back to the API. Helpers `resolveCodexQuotaFromLocalSources()`, `readLatestCodexQuotaFromRollouts()`, and `fetchCodexQuotaFromApi()` are also exported for callers that need finer control
- **Codex quota types**: `CodexQuotaApiOptions`, `CodexQuotaCreditsSnapshot`, `CodexQuotaResolveOptions`, and `CodexQuotaResolveSource` are exported alongside the new functions
- **Provider-specific quota metadata on `QuotaState`**: Optional `limitId`, `limitName`, `credits`, `planType`, and `rateLimitReachedType` fields propagate through quota snapshots, so callers can render plan, limit, and "rate limit reached" reasons without re-parsing upstream payloads

### Added (sidekick-cli)

- **`sidekick quota --refresh`**: New flag on the `quota` command that, for Codex, explicitly refreshes from the ChatGPT usage API before falling back to local rollout data and cached snapshots. Without the flag, the Codex quota path stays fully local and makes no upstream network call

### Changed (sidekick-cli)

- **Codex quota is local-only by default**: `sidekick quota --provider codex` now uses the new `resolveCodexQuota` orchestrator and only consults local sources (current workspace rollout → account-level rollouts → cached snapshot) unless `--refresh` is passed. Failure output still includes structured `failureKind` / `httpStatus` / `retryAfterMs` fields under `--json`

### Changed (sidekick-shared)

- **`CodexRateLimits` accepts nullable reset fields**: `primary.resets_at`, `secondary.resets_at`, `primary.window_minutes`, and `secondary.window_minutes` are now `number | null | undefined`, matching the live Codex usage API payload. `quotaFromCodexRateLimits()` normalizes nullish percentages and timestamps and accepts an additional `'api'` source value alongside `'session'` / `'cache'`
- **`CodexQuotaWatcher` falls back to local rollouts**: When the active workspace has no live Codex rollout, the watcher now consults `resolveCodexQuotaFromLocalSources()` (workspace + account-level rollouts) before falling back to the account-scoped snapshot cache. New optional `maxTailBytes` / `maxSessionFiles` knobs cap the work done while scanning rollouts

### Fixed (sidekick-shared)

- **Codex `state_N.sqlite` discovery**: `CodexDatabase` and the provider auto-detector now match both `state.sqlite` and versioned `state_N.sqlite` filenames (preferring the most recently modified DB). Fresh Codex CLI installs that no longer write a plain `state.sqlite` are now detected and read correctly
- **`JsonlSessionWatcher` emits rate-limit-only `token_count` events**: When a Codex `token_count` payload carries `rate_limits` but no `last_token_usage` / `total_token_usage`, the watcher now still emits a `system` event with the rate limits attached (summary `Rate limits updated`). Quota updates can no longer be swallowed just because the same record has no token-usage delta

## [0.18.1] - 2026-05-08

### Added (sidekick-shared)

- **Shared display formatting (`formatTokenCount()`, `formatDurationMs()`)**: Single source of truth for compact token (`12.5k` / `1.2M`) and duration (`5m 30s`) rendering, exposed from the root, `sidekick-shared/browser`, and `sidekick-shared/formatting` entrypoints so CLI, webview, and downstream consumers no longer fork their own helpers
- **Raw JSONL tailing (`createJsonlTail()`)**: Offset-tracked incremental JSONL reads with optional Zod validation, debounced `fs.watch` plus catch-up polling, and a post-batch callback that lets aggregation-driven consumers defer expensive UI/metric updates until parsing for a chunk is complete

### Changed (sidekick-vscode)

- **Public shared imports**: Extension code now consumes supported `sidekick-shared` entrypoints (`sidekick-shared`, `sidekick-shared/browser`, `sidekick-shared/phrases`) instead of reaching into `dist/*`. `services/JsonlParser.ts` is now a compatibility shim re-exporting `JsonlParser`, `extractTokenUsage`, and `extractToolCall` from `sidekick-shared`, removing the forked parser implementation
- **Shared display formatting**: Status bar, session summary, analysis prompt, handoff document, and bundled dashboard webview now reuse `formatTokenCount()`, `formatDurationMs()`, and `formatCost()` from `sidekick-shared`. Webview dashboard token cards render compact `12.3k` / `1.2M` totals (previously `12,345`); status bar, CLI, and tooltip helpers continue to use uppercase `K`/`M`

### Changed (sidekick-cli)

- **Shared dashboard formatting**: Terminal dashboard `fmtNum()` and `formatDuration()` now delegate to `formatTokenCount()` and `formatDurationMs()` from `sidekick-shared`, preserving the existing CLI surface (uppercase `K`/`M` suffix, compact `1m5s` style) while removing forked rounding logic

## [0.18.0] - 2026-05-08

### Added (sidekick-shared)

- **Provider-aware quota orchestration (`MultiProviderQuotaService`)**: New service that coordinates Claude polling, peak-hours enrichment, account labels, transient-failure backoff, and optional Codex quota watcher updates behind one typed `{ claude?, codex? }` event stream. Designed to replace ad-hoc per-provider polling wiring in downstream consumers
- **Codex quota watcher (`CodexQuotaWatcher`)**: Discovers the active Codex rollout for a workspace, watches it for live rate-limit updates, persists account-scoped snapshots, and falls back to cached or unavailable states when no live data exists. Plugs directly into `MultiProviderQuotaService` or runs standalone
- **Account status helper (`getActiveAccountStatus()`)**: Single-pass read of active Claude Code and Codex account status, returning a consistent provider-shaped result for startup and setup flows
- **Tool-call extraction helper (`extractToolCall()`)**: Extracts a top-level `tool_use` event, complementing the existing `extractToolCalls()` assistant-content-block helper for providers that normalize tool calls as their own events
- **Cost provenance & model display helpers**: `calculateCostWithProvenance()` and `mergeCostSources()` preserve whether a cost was provider-reported, locally estimated, or unpriced — essential for honest UI rollups. `shortModelName()`, `getModelDisplayInfo()`, `compareModelIds()`, and `sortModelIds()` provide reusable display and ranking primitives next to pricing
- **Phrase categories (`PHRASE_CATEGORIES`)**: Exposes the category structure behind the existing flat `ALL_PHRASES` array, enabling category-aware UI without duplicating the phrase set

### Changed

- **Legacy Claude model parsing**: `parseModelId()` now recognizes legacy IDs such as `claude-3-opus-20240229` and `claude-3-5-sonnet-20241022` (version before family) in addition to the modern `claude-{family}-{version}-...` form
- **Version sync**: VS Code extension and CLI bumped to 0.18.0 in lockstep with the shared library to keep release tags aligned. No runtime behavior change in the extension or CLI; downstream wiring of `MultiProviderQuotaService` and `CodexQuotaWatcher` will land in a follow-up release

## [0.17.7] - 2026-04-28

### Fixed

- **Quota snapshot write race**: `sidekick-shared` now writes `quota-snapshots.json` through a unique temp file per write and cleans up partial writes on error, preventing concurrent Codex quota updates from colliding on `quota-snapshots.json.tmp` and surfacing `ENOENT` during active sessions when the VS Code extension and CLI update quota at the same time

## [0.17.6] - 2026-04-19

### Added

- **Claude peak-hours indicator**: Sidekick now surfaces Anthropic's peak-hours schedule (weekdays 13:00–19:00 UTC — when session limits drain faster for Free/Pro/Max/Team subscriptions) across all three surfaces, gated on the Claude Max inference provider so OpenCode / Codex / API-key users see nothing and make no upstream network calls
  - **Shared library**: new `fetchPeakHoursStatus()` and `PeakHoursState` exports from `sidekick-shared`, backed by the public `promoclock.co/api/status` endpoint (third-party, unaffiliated with Anthropic) with a graceful `unavailable: true` fallback on any network or parse error
  - **VS Code extension**: new `PeakHoursService` polls every 15 minutes while the dashboard is open and the active provider is Claude Max. A subtle orange pill appears in the dashboard only during an active peak window (off-peak renders nothing), and the session status bar appends a `🟠` glyph with a countdown in the tooltip. Optional opt-in transition notification via `sidekick.peakHours.notifyOnTransition`. Master toggle: `sidekick.peakHours.enabled` (default `true`)
  - **CLI**: new `sidekick peak` one-shot command; `sidekick status` now includes a **Claude Peak Hours** block when the active provider is `claude-code`; `sidekick quota` shows a one-line peak summary under the 5-hour / 7-day bars for Claude subscriptions. All three support `--json`
- **Documentation**: new `docs/features/peak-hours.md` explaining the schedule, who's affected, where the indicator shows up, and the privacy posture around the third-party data source. Linked from the settings reference and the CLI feature docs

## [0.17.5] - 2026-04-18

### Added

- **Default account auto-registration**: On first startup, Sidekick now auto-registers the active system Claude Code and Codex credentials as a "Default" account in the shared account registry — without overwriting accounts that were saved manually. Quota and analytics surfaces that read from the registry work out of the box instead of silently no-oping until someone ran `Save Current Account` / `sidekick account --add`. Exposed from `sidekick-shared` as `ensureDefaultAccounts()`, wired into CLI startup via a non-blocking Commander `preAction` hook (so `--version` / `--help` stay fast) and into VS Code extension activation. Idempotent — repeated calls never create duplicates, and per-provider errors are logged and swallowed rather than thrown

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing this feature in [#16](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/16).

## [0.17.4] - 2026-04-17

### Added

- **`sidekick-shared` packaging split**: `sidekick-shared` now ships supported, documented subpath entries — `sidekick-shared/browser` for pure, filesystem-free helpers safe in webview/browser bundles (context-window lookup, model parsing, cost math), and `sidekick-shared/node` for Node-only pricing hydration. Plus convenience subpaths `sidekick-shared/phrases`, `sidekick-shared/modelContext`, and `sidekick-shared/modelInfo`
- **Typed `exports` map on `sidekick-shared`**: Downstream consumers (including TypeScript) now resolve the new subpaths cleanly with per-entry `types` + `default` conditions. Existing `sidekick-shared/dist/*` deep imports keep working via a compat entry in the exports map, so nothing breaks in this release
- **Webview import guard (VS Code extension)**: New ESLint `no-restricted-imports` rule scoped to `sidekick-vscode/src/webview/**` forbids importing `sidekick-shared` (root), `sidekick-shared/node`, or `sidekick-shared/dist/pricingCatalog` — preventing Node-only code from ever being pulled into a browser bundle through a future refactor

### Changed

- **Pricing hydration call sites migrated to `/node`**: The VS Code extension host (`extension.ts`) and the CLI (`cli.ts`) now import `hydratePricingCatalog` from `sidekick-shared/node` instead of a `dist/*` deep path (extension) or the package root (CLI). Runtime behavior is unchanged; the import now self-documents that this code is Node-only

## [0.17.3] - 2026-04-17

### Changed

- **Changelog hygiene**: Republish of 0.17.2 after removing a stray empty `## [Unreleased]` heading that was bundled into the 0.17.2 VS Code extension `.vsix`. No behavioral or code changes — the extension, CLI, and shared library are functionally identical to 0.17.2

## [0.17.2] - 2026-04-17

### Added

- **LiteLLM pricing hydration**: On startup, the extension and CLI fetch the LiteLLM pricing catalog and cache it to `~/.config/sidekick/pricing-catalog.json` with a 24-hour TTL, 3s timeout, and stale-cache fallback. Fresh pricing lands automatically without needing a release
- **Expanded pricing coverage**: `PRICING_TABLE` now recognizes Anthropic, OpenAI, and Google model families — GPT-4o, GPT-4.1, GPT-5.x, o1, o3, and o3-mini in addition to the existing Claude entries
- **Reasoning-token billing**: `CostTokenUsage` now carries `reasoningTokens`, priced at the output rate (matches OpenAI billing)
- **Provider-omitted cost computation**: `EventAggregator` computes cost from the pricing table when the provider doesn't report one — Claude Code and Codex sessions now show real dollars in the CLI dashboard
- **New VS Code settings**: `sidekick.pricing.hydrateFromLiteLLM` (default `true`) and `sidekick.pricing.cacheTtlHours` (default `24`) — disable or tune the LiteLLM hydration from the UI

### Fixed

- **Context-window % wrong for Opus 4.7 (and other new models)**: The dashboard and status bar now report accurate context usage for Claude Opus 4.7, Sonnet 4.7, GPT-5.4, and GPT-5.3-Codex variants. The model → context-window map in `sidekick-shared` now includes these families (Opus 4.7 = 1M, Sonnet 4.7 = 1M, GPT-5.4 = 1.05M, GPT-5.3-Codex = 400K, GPT-5.3-Codex-Spark = 128K) instead of falling through to 200K via prefix match. Also honors Claude Code's `[1m]` suffix as an explicit 1M marker
- **Silent Sonnet-priced fallback for unknown models**: Unknown models (Codex, GPT-5.x, o-series) were previously billed at Sonnet rates, silently inventing a dollar figure. `getModelInfo()` now returns `null` cost for unknown models and `formatCost(null)` renders as `—` — in the VS Code dashboard as `—` per row with a footer warning and a `*` marker on totals when priced and unpriced rows mix; in the CLI dashboard in yellow

### Changed

- **`historical-data.json` schema v2**: `ModelUsageRecord` gains an optional `priced` flag and `SessionSummary` gains an optional `unpricedModelIds` array so historical data can distinguish real costs from unknown-model gaps. Fix-forward only — v1 records continue to read correctly, no migration required

## [0.17.1] - 2026-04-13

### Fixed

- **Codex multi-home session discovery**: Provider detection and session monitoring now scan all candidate Codex home directories (managed profile + system `~/.codex/`) instead of only the active managed profile, fixing missed sessions when the managed profile home has no activity

## [0.17.0] - 2026-04-13

### Added

- **Multi-provider account registry**: Account management is now provider-aware — each provider (Claude Code, Codex) maintains its own active account with independent switching, stored in a v2 registry format that auto-migrates from v1
- **Codex profile management**: Full lifecycle for Codex accounts — prepare, finalize, switch, and remove profiles with isolated `CODEX_HOME` directories per account
- **Quota snapshot caching**: Cached rate-limit snapshots per provider/account in `~/.config/sidekick/quota-snapshots.json` for offline fallback with "cached from" indicators
- **VS Code multi-provider account UI**: `Switch Account`, `Add Account`, and `Remove Account` commands now work for both Claude Code and Codex — with guided login flow for Codex profiles
- **CLI multi-provider account commands**: `sidekick account --provider codex` for Codex account management with `--add`, `--switch-to`, and `--remove` by email, label, or ID

### Fixed

- **Account type safety**: Added type guards and typed overloads to `AccountService`, removing unsafe type assertions from extension commands
- **Email normalization**: CLI Claude account lookup now normalizes email case for reliable matching
- **Codex monitoring recovery**: `restartCodexMonitoring` failures are now handled gracefully instead of propagating

## [0.16.1] - 2026-03-27

### Fixed

- **Provider status scoping**: VS Code and CLI dashboards now scope degraded-service notices to the monitored session provider — Claude status for Claude Code, OpenAI status for Codex, and no provider-status banner for OpenCode
- **Cross-platform account tests**: `sidekick-shared` account tests now mock credential I/O instead of depending on platform-specific credential stores, restoring green test runs on macOS

## [0.16.0] - 2026-03-23

### Added

- **Shared library: Zod schemas** for runtime JSONL event validation (`sessionEventSchema`, `messageUsageSchema`, `sessionMessageSchema`)
- **Shared library: Token usage & tool call extractors** — pure functions `extractTokenUsage()` and `extractToolCalls()` for single-event processing
- **Shared library: Model info & pricing** — `getModelInfo()`, `calculateCost()`, `formatCost()` ported from VS Code extension into shared module
- **Shared library: Typed JSONL parser** — optional `schema` parameter on `JsonlParser` for Zod-validated parsing
- **Shared library: QuotaPoller class** — reusable polling with exponential backoff, active/idle intervals, and cached fallback
- **VS Code: Tool result pairing** — Tool Inspector now shows truncated tool outputs (read content, bash stdout, search results) paired with each tool call
- **VS Code: Recursive subagent tree** — Subagent tree view now displays nested parent/child relationships using trace-based parsing
- **CLI: Consistent cost formatting** — all cost displays now use shared `formatCost()` with intelligent decimal precision

### Changed

- **VS Code: ModelPricingService** now delegates to `sidekick-shared/modelInfo` (reduced from 256 to ~50 lines)
- **CLI: QuotaService** rewritten to wrap shared `QuotaPoller` instead of manual polling loop
- **CLI: modelContext** now re-exports `getModelInfo` from shared library

## [0.15.2] - 2026-03-18

### Fixed

- **CLI help descriptions**: Updated `quota` and `status` command descriptions to reflect provider-aware behavior
- **`sidekick quota --provider`**: Added local `--provider` option so `sidekick quota --provider codex` works without requiring the flag before the subcommand

## [0.15.0] - 2026-03-18

### Added

- **OpenAI status page monitoring**: The CLI dashboard and VS Code extension now poll OpenAI's status page alongside Claude's, showing incidents and degraded components for Codex users
- **Codex rate limits as first-class quota**: Codex CLI rate-limit data (from token_count event streams) now displays in the VS Code dashboard quota section, CLI Sessions panel, and `sidekick quota` command — with provider-aware labels ("Rate Limits" vs "Subscription Quota") throughout

### Fixed

- **QuotaService polling for non-Claude providers**: `QuotaService.start()` no longer runs for Codex sessions, preventing failed OAuth calls from overwriting valid rate-limit data

## [0.14.2] - 2026-03-16

### Fixed

- **Quota polling interval**: Reduced quota refresh from every 30 seconds to every 5 minutes in both the VS Code extension and CLI dashboard to avoid unnecessary API calls
- **SessionsPanel `detailWidth()` call**: Removed unused parameter from `detailWidth()` in the CLI Sessions panel
- **Extension type fixes**: Fixed null assertion on `sessionMonitor` and improved Promise typing in the connection test flow

### Added

- **Provider status dashboard message**: New `updateProviderStatus` message type for pushing provider status updates to the dashboard webview

## [0.14.1] - 2026-03-14

### Fixed

- **Per-model context window sizes**: Claude Opus 4.6 and Sonnet 4.6 now correctly report 1M context windows instead of 200K. Context gauge, status bar, and session summaries show accurate utilization percentages for all models
- **Missing model**: Added `claude-haiku-4-5` to the context window lookup table

### Changed

- **Centralized model context map**: Consolidated three duplicate model-to-context-size maps (in `claudeCode.ts`, `openCode.ts`, `codex.ts`, and the CLI dashboard) into a single canonical `getModelContextWindowSize()` function in `sidekick-shared`
- **Dynamic context window override**: All three providers (Claude Code, OpenCode, Codex) now support runtime-reported context window limits via `setDynamicContextWindowLimit()`, allowing accurate context sizing when the same model has different limits per subscription tier or access method

## [0.14.0] - 2026-03-12

### Added

- **Native Multi-Account Switching**: Save, list, and switch between multiple Claude Code accounts from within Sidekick — no more manual `claude login` / logout cycles. Accounts are stored in `~/.config/sidekick/accounts/` with atomic writes, strict file permissions, and rollback-on-failure safety
- **Shared Account Manager** (`sidekick-shared`): New `accounts.ts` module with `addCurrentAccount()`, `switchToAccount()`, `removeAccount()`, `listAccounts()`, `getActiveAccount()`, and `readActiveClaudeAccount()` — consumed by both the VS Code extension and CLI
- **VS Code Account Commands**: Three new commands — `Sidekick: Save Current Claude Account`, `Sidekick: Switch Claude Account` (QuickPick), and `Sidekick: Remove Claude Account` — with automatic auth client reset and quota refresh on switch
- **Account Status Bar**: New status bar item (visible when 2+ accounts are managed) showing the active account label or email, with click-to-switch
- **Account Switching in Status Bar Menu**: The main Sidekick status bar menu now shows **Switch Account** or **Save Current Account** when the inference provider is Claude Code
- **CLI `sidekick account` Command**: Manage accounts from the terminal — `--add`, `--label`, `--switch`, `--switch-to <email>`, `--remove <email>`, and `--json` output
- **CLI Quota Account Label**: `sidekick quota` now shows the active account email above the quota bars when multi-account is enabled
- **macOS Keychain Support**: Credential I/O now reads and writes Claude Code's active credentials via the system Keychain on macOS (where Claude Code stores them), instead of assuming `~/.claude/.credentials.json` on all platforms. Fixes account switching, quota checks, and account saving on macOS

## [0.13.8] - 2026-03-12

### Added

- **Structured quota failure metadata**: `fetchQuota()` now classifies unavailable states with `failureKind`, `httpStatus`, and `retryAfterMs`, so first-party consumers and external callers can distinguish auth failures, network errors, rate limits, server failures, and unexpected API responses without parsing human-readable strings
- **Shared quota failure presentation helper**: First-party consumers now share a common `describeQuotaFailure()` helper for consistent quota error copy, severity mapping, retryability hints, and stable alert keys

### Changed

- **CLI quota UX**: `sidekick quota` and the CLI dashboard now render structured quota failure states with clearer auth/rate-limit/server copy, show unavailable quota inline in the Sessions panel, and fire low-noise transition-based quota toasts instead of relying on raw error strings
- **VS Code quota UX**: The dashboard now renders structured unavailable quota states, shows lightweight dashboard toasts on new quota failure transitions, and stores those alerts in dashboard notification history without using native VS Code popup notifications

## [0.13.7] - 2026-03-11

### Changed

- **CLI npm README sync**: Updated the published CLI package README to match the current OpenCode monitoring guidance, including platform-specific data directories and the `sqlite3` runtime requirement
- **DeepWiki badge cleanup**: Removed Ask DeepWiki badges from documentation pages and the published CLI package README while keeping the repo root README badge intact

## [0.13.6] - 2026-03-11

### Changed

- **Refreshed CLI Dashboard Wordmark**: Updated the CLI dashboard wordmark/header styling for a cleaner, more intentional branded splash experience

### Fixed

- **OpenCode DB-backed monitoring**: Manual selection now accepts synthetic `db-sessions/<projectId>` folders, and workspace discovery now resolves OpenCode projects by worktree, sandboxes, and session directory instead of silently falling back to legacy file paths
- **OpenCode runtime notices**: VS Code and CLI now show OpenCode-only actionable notices when `opencode.db` exists but `sqlite3` is missing, blocked, or otherwise unusable in the current environment

## [0.13.5] - 2026-03-10

### Added

- **Provider Status Monitoring**: New `fetchProviderStatus()` in sidekick-shared polls `status.claude.com` for API health — returns indicator, affected components, and active incidents with graceful fallback on network errors
- **CLI `sidekick status` Command**: One-shot command with color-coded text output and `--json` mode for checking Claude API status
- **CLI Dashboard Status Banner**: Status bar shows a colored `● API minor/major/critical` indicator when Claude is degraded; Sessions panel Summary tab shows affected components and active incident details
- **VS Code Dashboard Status Banner**: Dashboard gauge row shows a color-bordered banner with indicator, affected components, and incident link when Claude API is degraded; hidden when all systems are operational

## [0.13.4] - 2026-03-08

### Fixed

- **Onboarding Phrase Spam**: Motivational phrase on splash screen and detail pane no longer changes every render tick (~80ms) — memoized so it stays stable until a meaningful state change (fixes [#13](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/13))

### Changed

- **Simplified CLI Logo**: Replaced 6-line ASCII robot art with a compact 1–2 line text header across splash, help, and changelog overlays — renders cleanly in all terminals
- **Removed Dead Branding Exports**: Removed unused `getSplashContent()` and `HELP_HEADER` from branding module

## [0.13.3] - 2026-03-04

### Changed

- **Shared Task Tracking Consolidation**: Moved task lifecycle logic (TodoWrite, UpdatePlan, Agent/Task spawn, goal gate detection) from VS Code `SessionMonitor` into the shared `EventAggregator` — CLI and shared library consumers now get full task tracking out of the box
- **Shared `parseTodoDependencies` Export**: Dependency-parsing utility for OpenCode todos now exported from `sidekick-shared` for external use

### Fixed

- **Task Deduplication**: `addBlockedBy` and `addBlocks` arrays no longer accumulate duplicate entries on repeated TaskUpdate calls
- **Active Task Tracking**: Active task ID now correctly cleared when a task transitions from `in_progress` to another status (was only cleared on delete)
- **TaskCreate Error Handling**: Failed TaskCreate tool calls (error results) no longer create phantom tasks in the tracked state
- **Goal Gate Re-evaluation**: Goal gate status re-evaluated after every TaskUpdate, not just on initial creation
- **Task Timestamps**: TaskCreate timestamps now preserved from the tool_use event rather than always using the result timestamp

## [0.13.2] - 2026-03-04

### Added

- **Shared Library npm Publication**: `sidekick-shared` published to npm as a standalone package — provides types, parsers, providers, readers, formatters, aggregation, search, reporting, credentials, and quota for building tools on top of Sidekick session data
- **CI/CD Publish Shared Job**: Release workflow now includes a `publish-shared` job that lints, tests, builds, and publishes `sidekick-shared` to npm before the CLI publish step
- **Shared Library Issue Templates**: Bug report and feature request templates now include a "Shared Library (sidekick-shared)" component checkbox

## [0.13.1] - 2026-03-04

### Added

- **CLI `sidekick quota` Command**: One-shot subscription quota check showing 5-hour and 7-day utilization with color-coded progress bars and reset countdowns — supports `--json` for machine-readable output
- **Quota Projections**: Elapsed-time projections shown alongside current utilization in the CLI quota command, TUI dashboard, and VS Code dashboard — projects end-of-window usage based on linear extrapolation (e.g., `40% → 100%`)

## [0.13.0] - 2026-03-03

### Added

- **VS Code Toast Notifications**: Dismissable toast notifications in the dashboard webview with `aria-live` for screen readers — copying a CLAUDE.md suggestion now shows "Copied to clipboard" feedback
- **VS Code Reduced Motion Support**: `prefers-reduced-motion` media queries across all webviews — animations and transitions disabled when OS-level setting is enabled
- **VS Code Keyboard Navigation for Explain Panel**: Complexity level selector is now a proper segmented control with `role="tablist"` and roving tabindex — Arrow, Home, and End keys navigate between levels
- **VS Code Improved Focus Indicators**: Focus-visible outlines upgraded to 2px with positive offset across all webviews for better keyboard navigation visibility
- **VS Code ARIA Landmarks**: Explain and Error panels use semantic `<main>`, `role="region"`, `aria-live`, `role="status"`, `role="alert"`, and `aria-label` attributes throughout
- **VS Code Theme-Aware Gauge Colors**: Context usage gauge reads colors from VS Code theme CSS variables instead of hardcoded RGB values
- **VS Code Redesigned Explain Panel**: Complexity selector replaced with a unified segmented control (bordered pill-style bar) with smooth hover/active transitions
- **VS Code Redesigned Error Panel**: Explanation sections now have color-coded left borders (red/orange/green), section icons, padded card-like backgrounds, and staggered slide-in entrance animations
- **VS Code Three-Dot Pulse Loader**: Replaced spinning circle loader with a three-dot pulse animation in Explain and Error panels
- **VS Code Improved Empty States**: All 7 sidebar panels have rewritten empty-state copy with icons, titles, and clearer instructions
- **VS Code Card Entrance Animations**: Fade-in animations with stagger delay in Task Board, Plan Board, and Project Timeline
- **VS Code Custom Scrollbar and Selection Styling**: Themed 6px scrollbars and VS Code-matching text selection colors across all webviews
- **VS Code Apply Fix Button States**: Animated "Applying..." state, green "Applied" confirmation, hover lift, and active press effects
- **VS Code Narrow Viewport Support**: Responsive styles for sidebar panels narrower than 260px

### Changed

- **VS Code Pulse Animation Throttling**: Value pulse animations in the dashboard throttled to once per 800ms per element, reducing visual noise during rapid updates
- **VS Code Inline Styles Replaced**: Context health score and truncation warnings now use CSS classes instead of inline styles

### Fixed

- **Codex SQL Parameter Binding**: Fixed `string.replace('?', ...)` only replacing the first placeholder — now uses regex with sequential index counter so each `?` maps to the correct parameter
- **Codex Double Filesystem Stat**: Collapsed redundant `existsSync` + `statSync` calls in `CodexDatabase.isAvailable()` to a single `statSync` in try/catch

### Security

- **XSS Prevention**: Added `escapeHtml()` across all innerHTML interpolations in Dashboard, MindMap, TaskBoard, and webview scripts
- **Cryptographic CSP Nonces**: Nonce generation now uses `crypto.getRandomValues()` instead of `Math.random()`
- **Command Injection Prevention**: CLI discovery and version checks now use `execFileSync`/`spawnSync` instead of `execSync` with string interpolation
- **URL Protocol Validation**: `openExternal` handler validates `^https?://` before opening URLs, preventing `file://` and `javascript:` protocol attacks

## [0.12.10] - 2026-03-01

### Added

- **Shared FrequencyTracker**: Generic LRU-bounded frequency counter for tracking tool name, event type, and keyword frequency across sessions
- **Shared HeatmapTracker**: 60-minute rolling circular buffer tracking event activity intensity per minute
- **Shared PatternExtractor**: Simplified Drain-style algorithm that clusters event summaries into templates (e.g. `Read src/<*>.ts`) to surface repetitive tool patterns
- **Shared EventHighlighter**: Keyword-based semantic syntax highlighting for event content — errors red, success green, warnings yellow, actions cyan, file paths magenta, HTTP status/method coloring — with blessed, ANSI, and HTML output formats
- **Shared AdvancedFilter**: Four filter modes — substring (case-insensitive), fuzzy (space-separated multi-word), regex (with validation), and date range (since/until) — with search-term highlighting
- **CLI Events Panel** (key 7): Scrollable live event stream with type badges, timestamps, and highlighted summaries; detail tabs for full event JSON and surrounding context
- **CLI Charts Panel** (key 8): Tool frequency bars, event distribution, 60-minute activity heatmap (`░▒▓█`), and pattern analysis with frequency bars
- **CLI Multi-Mode Filter**: `/` filter overlay now supports substring, fuzzy, regex, and date modes — Tab cycles modes, regex mode shows validation errors
- **CLI Search Term Highlighting**: Active filter terms highlighted in side list items
- **VS Code Analytics Charts**: Tool frequency bar chart, event distribution doughnut chart, activity heatmap grid, and event patterns section in the dashboard webview — theme-safe with runtime CSS variable resolution
- **VS Code Event Stream Tree View**: Live sidebar tree showing color-coded session events with type icons, timestamps, and ring buffer of 200 events
- **Tests for FrequencyTracker, HeatmapTracker, PatternExtractor, EventHighlighter, and AdvancedFilter**

### Changed

- **Shared EventAggregator**: Now tracks tool frequency, word frequency, event patterns, and heatmap buckets via the new aggregation primitives
- **CLI Timeline Highlighting**: Event summaries in the Sessions panel Timeline tab now use semantic keyword coloring

### Removed

- **CLI Search Panel**: Removed redundant Search panel (previously key 7) — the `/` filter serves the same purpose with better multi-mode support

## [0.12.9] - 2026-02-28

### Added

- **VS Code Hourly Drill-Down**: Clicking a day bar in the dashboard historical chart now shows per-hour token/cost breakdown
- **VS Code Content Security Policy**: CSP nonce added to the Generate HTML Report webview (security hardening)
- **VS Code `setSessionProvider` Command**: `sidekick.setSessionProvider` now discoverable in the Command Palette
- **VS Code Notification Toggles**: New notification trigger toggles for `sensitive-path-write` and `cycle-detected` in Settings
- **VS Code Offline Assets**: Chart.js and D3.js bundled locally — dashboard and mind map now work offline (no CDN dependency)
- **VS Code ARIA Accessibility**: ARIA attributes across 6 webview panels (Dashboard, MindMap, ToolInspector, TaskBoard, PlanBoard, ProjectTimeline) — tab roles, live regions, toggle states, and labeled icon buttons
- **CLI Standalone Data Commands**: `sidekick tasks`, `sidekick decisions`, `sidekick notes`, `sidekick stats`, `sidekick handoff` for accessing project data without launching the TUI
- **CLI `sidekick search <query>`**: Cross-session full-text search from the terminal
- **CLI `sidekick context`**: Composite output of tasks, decisions, notes, and handoff for piping into other tools
- **CLI `--list` flag on `sidekick dump`**: Discover available session IDs before requiring `--session <id>`
- **CLI Search Panel**: Search panel (panel 7) wired into the TUI dashboard
- **Shared `HourlyData` type and `getHourlyData()`**: New method in HistoricalDataService for hourly breakdowns
- **125 tests for EventAggregator** (1,579 lines of core logic, previously 0 test coverage)
- **17 tests for CompletionCache**
- **19 tests for BurnRateCalculator**
- **18 tests for tokenEstimator**
- **57 tests for diffFilter**

### Changed

- **VS Code Cancellable AI Operations**: Long-running AI operations (test connection, commit message, docs, explain, error analysis, inline completions) are now cancellable via the progress notification
- **VS Code `sidekick.inlineTimeout` deprecated**: Use `sidekick.timeouts.inlineCompletion` instead (legacy setting still honored as fallback)
- **VS Code Completion Hint Settings**: `showCompletionHint` and `completionHintDelayMs` settings now properly wired (were previously ignored)
- **CLI `taskMerger` utility**: Duplicate `mergeTasks` logic extracted into shared `taskMerger` utility
- **CLI Model Constants**: Hardcoded model IDs extracted to named constants

### Fixed

- **VS Code `stopMonitoring` disposable leak**: Fixed disposable leak on repeated stop/restart cycles
- **VS Code Production Build**: esbuild production builds now run in parallel (faster builds)
- **CLI `convention` icon**: Notes panel icon replaced with valid `tip` type
- **CLI Linux Clipboard**: Now supports Wayland (`wl-copy`) and `xsel` fallbacks, with error messages instead of silent failure
- **CLI `provider.dispose()`**: Added to `dump` and `report` commands (prevents SQLite connection leaks)

## [0.12.8] - 2026-02-28

### Added

- **VS Code Design Token System**: Shared design tokens (`getDesignTokenCSS()`, `getSharedStyles()`) providing consistent spacing, typography, radius, color, transition, and elevation variables across all 5 webview panels
  - Micro-interactions: tab fade-in, timeline slide-in, progress bar shimmer, active status pulse, value update flash animation
  - Dashboard visual hierarchy: tier dividers, group summaries when collapsed, count badges, accent borders on expanded sections
  - Card hover micro-lift, active plan/session glow, section title opacity treatment
  - Skeleton loading states replacing text-only loading messages
  - Shared component tokens applied to headers, status badges, icon buttons, and cards across Dashboard, MindMap, TaskBoard, PlanBoard, and ProjectTimeline providers

### Changed

- **CLI Dashboard UI/UX Polish**: Visual overhaul of the TUI dashboard for better hierarchy, consistency, and readability
  - Splash screen and help overlay now display the robot ASCII logo (matching the changelog overlay)
  - Toast notifications show severity icons (✘ error, ⚠ warning, ● info) with inner padding
  - Focused pane uses double-border (`╔═╗║╚═╝`) for clear focus indication
  - Section dividers (`── Title ────`) replace bare bold headers throughout the summary, agents, and context attribution views
  - Tab bar: active tab underlined in magenta, inactive tabs dimmed, bracket syntax removed
  - Status bar: segmented layout with left (brand), center (provider/events), and right (keybindings) zones using `│` separators; keys bold, labels dim
  - Summary metrics condensed: elapsed/events/compactions on one line, tokens on one line with cache rate and cost, bold values with dim labels
  - Sparklines now display peak metadata annotations
  - Progress bars use blessed color tags for consistent coloring
  - Help overlay uses dot-leader alignment (`key ···· description`) for all keybinding rows
  - Empty state hints per panel (e.g. "Tasks appear as your agent works.")
  - Session picker groups sessions by provider with section headers when multiple providers are present

## [0.12.7] - 2026-02-27

### Added

- **HTML Session Report**: Self-contained HTML report with full transcript, token/cost stats, model breakdown, and tool-use summary — zero external dependencies
  - Transcript parser extracts user/assistant/system messages with thinking blocks, tool calls, and tool results from JSONL session files
  - Stats cards show total tokens, cost, duration, and model usage at a glance
  - Collapsible thinking blocks and tool detail sections for readability
  - Dark/light theme support
  - VS Code: `Sidekick: Generate HTML Report` command, also available as "HTML Report" option in `Dump Session`
  - CLI: `sidekick report` command with `--output`, `--theme`, `--no-open`, and `--no-thinking` flags
  - TUI Dashboard: press `r` to generate and open an HTML report for the current session

### Changed

- **Code quality pass**: Simplified ternary expressions, replaced `var` with `const`/`let`, deduplicated repeated logic across `DashboardViewProvider`, `MindMapViewProvider`, and shared library modules

## [0.12.6] - 2026-02-26

### Added

- **Session Introspection Pipeline**: New analysis layer for deep session inspection
  - Noise classifier filters irrelevant tool events (system reminders, sidechains) from analysis
  - Tool summarizer aggregates tool events into concise summaries
  - Debug log parser extracts structured data from Claude Code debug logs
  - Session activity detector classifies session state (active, idle, stalled)
  - Subagent trace parser for analyzing subagent execution chains
  - Session path resolver discovers related files (debug logs, plan files, JSONL) for a session
- **Session Dump Command**: Export session data in text, markdown, or JSON format
  - VS Code: `Sidekick: Dump Session` command (Command Palette, status bar, toolbar)
  - CLI: `sidekick dump` command with `--format`, `--width`, and `--expand` options
  - Shared formatters ensure identical output between VS Code and CLI
- **Plans Panel Re-enabled**: Plans UI restored in both VS Code and CLI
  - `parsePlanMarkdown()` now handles simple bullet points (`- Step`, `* Step`)
  - Plan file discovery reads from `~/.claude/plans/` via session slug cross-reference
  - Plans panel re-enabled in CLI dashboard as fallback data source
- **OpenCode & Codex Provider Improvements**:
  - OpenCode model tier mapping (tiers resolve to concrete model IDs instead of being dropped)
  - Codex subagent scanning via `forked_from_id` (database + filesystem)
  - `getCurrentUsageSnapshot()` for real-time token tracking on Codex and Claude Code
- **New Phrase Categories**: 3 new categories (25 phrases each) — Rubber Duck, Dependency Hell, Stack Overflow

### Fixed

- **Destructive command false positives**: `/dev/null`, `/dev/stdout`, `/dev/stderr` redirects no longer trigger destructive command alerts
- **Old snapshot format migration**: Restoring sessions from pre-0.12.3 snapshots no longer shows empty timeline entries — field names are now migrated from old format

### Changed

- **Phrase library deduplicated**: Moved ~1,300 lines of identical phrase content from CLI and VS Code into `sidekick-shared` as a single source of truth (net -1,231 lines of duplication)

## [0.12.5] - 2026-02-24

### Fixed

- **CLI update check too slow to notice new versions**: Reduced npm registry cache TTL from 24 hours to 4 hours so upgrade notices appear sooner after a new release

## [0.12.4] - 2026-02-24

### Fixed

- **Session crash on upgrade**: Fixed `d.timestamp.getTime is not a function` error when restoring tool call data from session snapshots — `Date` objects were serialized to strings by JSON but not rehydrated on restore, causing the session monitor to crash on first run after upgrading from 0.12.2 to 0.12.3

## [0.12.3] - 2026-02-24

### Added

- **Unified Session Aggregation Layer**: Types, parsers, DB wrappers, and aggregation logic extracted from the VS Code extension into `sidekick-shared`, so both the extension and CLI consume a single implementation
  - `EventAggregator` provides tokens, tools, tasks, subagents, plans, context attribution, compaction, burn rate, and latency tracking for any consumer
  - Snapshot sidecar persistence for fast session resume — avoids replaying the full event log on reconnect
  - `eventBridge` maps shared `SessionEvent` to the extension's legacy `FollowEvent` for backward compatibility
  - Net reduction of ~4,100 lines of duplicated code across the three packages
- **Loading Indicator**: Status bar shows a loading spinner during initial session replay so it's clear the dashboard is catching up
- **Latest-Node Indicator**: The most recently added node is visually marked
  - VS Code mind map: subtle pulse animation on the latest D3 node
  - CLI mind map: yellow marker on the latest tree/boxed node
- **Plan Analytics**: Agent plans are now a first-class, analytically-rich data type
  - **Enriched plan data model**: Plan steps track complexity (low/medium/high), timing, token usage, tool call counts, cost, and error messages
  - **Complexity detection**: Automatic complexity classification from explicit markers (`[high]`, `[low]`) and keyword heuristics (refactor → high, fix → low)
  - **Mind Map enrichments**: Plan step nodes color-coded by complexity (red=high, yellow=medium, green=low), sized by token usage, with enriched tooltips showing duration/tokens/errors
  - **Cross-provider plan extraction**: Shared `PlanExtractor` handles Claude Code (EnterPlanMode/ExitPlanMode), OpenCode (`<proposed_plan>` XML), and Codex (UpdatePlan tool) — CLI no longer ignores Claude Code and OpenCode plans
  - **Handoff integration**: Session handoff documents include a "Plan Progress" section with completed/remaining steps and last active step status
  - **Plan-to-cost attribution**: Per-step dollar cost computed via ModelPricingService, aggregated on plan totals
- **Mind Map Legend Interaction** (VS Code): Legend items are now interactive — hover to highlight all nodes of that category (fading everything else), click to lock the highlight in place
- **Mind Map Phase Grouping** (VS Code): Plan steps with phase assignments are grouped under intermediate phase nodes in the force-directed graph, with sequential links between phases
- **CLI Node Type Filter**: Press `f` on the Mind Map tab to cycle through node type filters (file, tool, task, subagent, command, plan, knowledge-note) — non-matching sections render dimmed in grey

### Fixed

- **Kanban board regression**: Subagent and plan-step tasks now correctly appear in the kanban board — previously they were lost during the aggregation refactor
- **First-load performance**: Suppressed hundreds of wasteful VS Code UI update events during initial session replay, making the first load noticeably faster

### Changed

- **Plan UI surfaces temporarily disabled**: Dashboard Plan Progress/History sections, Plans sidebar panel (VS Code), Plans panel (CLI), and plan persistence are disabled until plan-mode event capture is reliably working end-to-end. Plan nodes in the mind map remain active.
- CLI `DashboardState` now delegates to shared `EventAggregator` instead of maintaining its own aggregation logic

## [0.12.2] - 2026-02-23

### Added

- **CLI update notifications**: The CLI dashboard now checks npm for newer versions on startup (cached for 24h) and shows a yellow banner in the status bar when an update is available
- **Extension CLI version check**: When opening the CLI dashboard from VS Code, the extension checks if the installed CLI version is outdated and offers to update it via an info notification

## [0.12.1] - 2026-02-23

### Fixed

- **CLI dashboard launch from VS Code**: Fixed exit code 127 when launching the CLI dashboard via the extension button on systems using nvm, volta, or other Node version managers. The terminal now injects the CLI's directory into `PATH` so the node binary is found even when shell init is bypassed.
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
- **"Open CLI Dashboard" VS Code Command**: Launches the Sidekick TUI dashboard in a VS Code terminal — install the CLI with `npm install -g sidekick-agent-hub`

### Fixed

- **`retry_loop` inefficiency detection**: Now properly emits when consecutive fail-retry pairs are detected on the same tool and target
- **`command_failure` inefficiency detection**: Now correctly filters to only failed Bash calls and emits when the same base command fails 3+ times

## [0.11.0] - 2026-02-19

### Added

- **Knowledge Notes System**: Capture reusable knowledge (gotchas, patterns, guidelines, tips) attached to files
  - Manual note creation via editor context menu with four note types
  - Gutter icons per note type with hover tooltips showing content and status
  - Tree view in sidebar grouped by file
  - Lifecycle staleness tracking: active → needs review → stale → obsolete
  - Auto-extraction of candidates from repeated errors, recovery patterns, and guidance suggestions
  - Auto-surfacing in GuidanceAdvisor analysis and mind map visualization
  - "Inject Knowledge Notes" command to append notes to CLAUDE.md/AGENTS.md
  - Note management: right-click to edit, delete, or confirm notes in the tree view
  - Persisted in `~/.config/sidekick/knowledge-notes/`
- **Sidekick CLI**: Full-screen TUI dashboard for monitoring agent sessions from the terminal
  - Ink-based terminal UI with panels for sessions, tasks, kanban, mind map, notes, decisions, search, files, and git diff
  - Multi-provider support: auto-detects Claude Code, OpenCode, and Codex sessions
  - Usage: `sidekick dashboard [--project <path>] [--provider <id>]`
- **Shared Data Access Layer** (`sidekick-shared`): Pure TypeScript library extracting readers, types, and session providers from the extension — no VS Code dependencies
- **Multi-Session Project Timeline**: Chronological view of all sessions in the current project
  - Card-based layout with session labels, duration bars, and metadata badges (tokens, tasks, errors, model)
  - Time range filtering (24h, 7d, 30d, all)
  - Expandable detail panels showing tool usage breakdown, tasks, and error summaries
  - Click to open any past session in the dashboard
  - Auto-refreshes on session start/end and token usage
- **Mind Map Knowledge Note Nodes**: Active knowledge notes appear as amber nodes linked to their file nodes

## [0.10.3] - 2026-02-19

### Added

- Mind map circular layout toggle — switch between force-directed and static circular arrangement
  - Nodes grouped by type on a circle with curved bezier links
  - Smooth animated transitions between layouts

## [0.10.2] - 2026-02-19

### Fixed

- Notification triggers no longer replay historical events on session load
- SubagentScanner no longer spams logs when subagents directory doesn't exist

## [0.10.1] - 2026-02-19

### Fixed

- Fixed broken image references in Marketplace README
- Updated Marketplace keywords to reflect multi-provider rebrand
- Added Mermaid diagrams to architecture and configuration docs
- Added install/download count badges to READMEs and docs
- Added documentation links to all feature and provider mentions in READMEs
- Fixed broken icon reference in docs index and root README

## [0.10.0] - 2026-02-18

### Added

- **Multi-Provider Inference**: Support for OpenCode and Codex CLI as inference providers alongside Claude Max and Claude API
- **Multi-Provider Session Monitoring**: Monitor sessions from OpenCode and Codex CLI in addition to Claude Code
- **Model Resolver with Tier System**: Unified model selection via tiers (fast/balanced/powerful) with auto-detection per feature
- **Session Handoff System**: Provider-aware context handoff documents for seamless session continuation
- **Cross-Session Task Persistence**: Tasks persist across sessions in `~/.config/sidekick/tasks/`
- **Decision Log Extraction**: Tracks and persists architectural decisions from sessions
- **Event Logging Audit Trail**: Optional JSONL event logging for debugging (`~/.config/sidekick/event-logs/`)
- **Plan Visualization**: Step nodes with status indicators in mind map view
- **Documentation Site**: Material for MkDocs documentation with GitHub Pages deployment

### Changed

- Rebranded from "Sidekick for Max" to "Sidekick Agent Hub"
- Removed RSVP Speed Reader feature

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

- **Context Token Attribution**: Stacked bar chart showing token distribution across 7 categories (system prompt, CLAUDE.md, user messages, assistant responses, tool I/O, thinking)
- **Notification Triggers**: Configurable alerts for credential access, destructive commands, tool error bursts, compaction, and token thresholds
- **Compaction Detection**: `summary` events now processed with timeline markers and context size deltas
- **Timeline Search & Filtering**: Full-text search with noise classification and uncapped event display
- **Conversation Viewer**: Full editor tab with chat-style session rendering and built-in search
- **Cross-Session Search**: QuickPick-based search across all `~/.claude/projects/` sessions
- **Rich Tool Call Inspector**: Full editor tab with per-tool specialized rendering (diffs for Edit, commands for Bash, etc.)
- New commands: View Session Conversation, Search Across Sessions, Open Tool Inspector

### Improved

- **Message Noise Classification**: Sidechain detection and system reminder filtering with dashboard toggles
- **Enhanced Subagent Visualization**: Token metrics, duration tracking, and parallel execution detection
- **Tool Analytics Drill-Down**: Click analytics rows to see individual tool calls

## [0.8.5] - 2026-02-14

### Fixed

- **Accurate cost estimation**: Session costs now use actual per-model input/output/cache token breakdown instead of a 50/50 approximation
- **Toggle command persistence**: `Sidekick: Toggle` now updates config so inline completions actually stop
- **XSS hardening in RSVP reader**: Replaced `innerHTML` with DOM API in word display
- **Session re-initialization**: `Stop Monitoring` preserves `workspaceState` on re-create
- **Overly broad completion filter**: `however` pattern no longer rejects valid code containing the word mid-line
- **Task Board column mismatch**: Removed stale `'deleted'` column from inline script
- **SVG in binary filter**: `.svg` removed from `BINARY_EXTENSIONS` — it's text-based XML
- **JSDoc default mismatch**: `truncateDiffIntelligently` docs corrected from 3500 to 8000
- **Timer leak**: Dashboard clears `_richerPanelTimer` on dispose

### Improved

- Extracted shared utilities: `getNonce`, `extractTaskIdFromResult`, `stripMarkdownFences`
- Type safety: proper type guard replaces `as any` casts; typed `handleTokenUsage`; disambiguated `WebviewMessage` names
- Dead code removal: always-true ternary, unused fields, identical branches
- Moved analysis types to `types/analysis.ts` to fix inverted dependency direction
- `seenHashes` pruning retains 75% (was 50%) to reduce re-processing window
- TempFilesTreeProvider polling skips when no session is active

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
  - Added progress notification with time estimate when generating narratives (VS Code notification + inline spinner)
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
- **Response Latency Tracking**: Real-time latency metrics in dashboard
- **Task Nodes in Mind Map**: Task tool calls visualized as distinct nodes
- **Dashboard UX**: Improved metric button layout and sizing

## [0.7.9] - 2026-02-02

### Fixed

- **Custom folder session auto-discovery**: Fixed automatic detection of new sessions (e.g., after `/clean`) when monitoring a custom folder

## [0.7.8] - 2026-02-02

### Added

- **Mind Map: Directory & Command Nodes**: Grep/Glob and Bash tool calls now show their targets in the mind map

### Fixed

- **Custom folder new session detection**: Discovery polling now uses the custom directory instead of the workspace path
- **Folder picker prioritization**: VS Code workspace now appears first in the "Browse Session Folders" list
- **Session dropdown custom folder**: Correctly shows sessions from the selected custom folder

## [0.7.7] - 2026-02-02

### Added

- **Browse Session Folders**: Manually select any Claude project folder to monitor, regardless of workspace path
- **Token Usage Tooltips**: Hover over token metrics to see quota projections and estimated time to exhaustion
- **Activity Timeline Enhancements**: Claude's text responses now visible in the activity timeline
- **Mind Map Subagent Visibility**: Spawned Task agents appear as distinct nodes in the mind map
- **Dynamic Node Sizing**: Mind map nodes scale based on content length
- **Latest Link Highlighting**: Most recent connections in the mind map are visually emphasized
- **Line Change Statistics**: Files Touched tree view and mind map now show +/- line change counts

### Fixed

- **Git Repository Detection**: Improved detection for nested git repositories

## [0.7.6] - 2026-01-31

### Added

- **Subscription Quota Display**: View Claude Max 5-hour and 7-day usage limits in the Session Analytics dashboard
  - Color-coded gauges with reset countdown timers
  - Auto-refreshes every 30 seconds when visible
  - Uses OAuth token from Claude Code CLI credentials

## [0.7.5] - 2026-01-30

### Fixed

- **Subdirectory session discovery**: Session monitoring now finds Claude Code sessions started from subdirectories of the workspace
  - Discovers sessions when Claude Code starts from a subdirectory (e.g., `/project/packages/app`)
  - Prefix-based matching with most-recently-active selection
  - Enhanced diagnostics with `subdirectoryMatches` field

## [0.7.4] - 2026-01-30

### Added

- **Mind Map URL Nodes**: WebFetch and WebSearch calls now appear as clickable nodes
  - URLs display as cyan nodes showing hostname, click to open in browser
  - Search queries display truncated text, click to search Google
  - File nodes clickable to open in VS Code editor

## [0.7.3] - 2026-01-29

### Added

- **Timeout Manager**: Centralized, context-aware timeout handling across all AI operations
  - Configurable timeouts per operation type via settings
  - Auto-adjustment based on context/prompt size
  - Progress indication with cancellation support
  - "Retry with longer timeout" option on timeout

## [0.7.2] - 2026-01-29

### Fixed

- **Session path encoding**: Fixed session monitoring on Windows/Mac with 3-strategy discovery fallback

## [0.7.1] - 2026-01-29

### Fixed

- **Silent timeout on inline completions**: Now shows warning notification with options to open settings or view logs

### Added

- New setting `sidekick.inlineTimeout` for configurable timeout (default: 15s)

## [0.7.0] - 2026-01-29

### Added

- **Claude Code Session Monitor**: Real-time analytics dashboard for monitoring Claude Code sessions
  - Session analytics dashboard with token usage, costs, and activity timeline
  - Mind map visualization showing conversation flow and file relationships
  - Latest files touched tree view
  - Subagents tree view for monitoring spawned Task agents
  - Status bar metrics and activity bar integration
- New commands: Open Session Dashboard, Start/Stop Monitoring, Refresh/Find Session

## [0.6.0] - 2026-01-26

### Added

- **Generate Documentation**: Auto-generate JSDoc/docstrings (`Ctrl+Shift+D`)
- **Explain Code**: AI-powered explanations with 5 complexity levels (`Ctrl+Shift+E`)
- **Error Explanations**: Lightbulb quick actions for error diagnosis and fixes
- **Quick Ask (Inline Chat)**: Ask questions without leaving editor (`Ctrl+I`)
- **Pre-commit AI Review**: Review changes before committing (eye icon in Source Control)
- **PR Description Generation**: Auto-generate PR descriptions (PR icon in Source Control)
- Context menu submenu organizing all Sidekick commands
- Completion hint visual indicator

### Fixed

- Claude CLI path resolution for non-standard installations

## [0.5.0] - 2025-01-24

### Added

- **RSVP Reader**: Speed reading with AI-powered explanations
  - Word-by-word display with ORP (Optimal Recognition Point) highlighting for faster reading
  - Adjustable reading speed (100-900 WPM)
  - Five AI explanation complexity levels: ELI5, Curious Amateur, Imposter Syndrome, Senior, PhD Mode
  - Toggle between speed reading mode and full-text view
  - Dual-mode content: switch between original text and AI explanation
  - Context menu integration with submenu for quick access
  - Keyboard shortcut: `Ctrl+Shift+R` (Cmd+Shift+R on Mac)
  - Rich playback controls: Space (play/pause), arrows (navigate/speed), R (restart), F (full-text toggle)
- New settings: `rsvpMode`, `explanationComplexity`, `explanationModel`

## [0.4.0] - 2025-01-21

### Added

- **AI Commit Message Generation**: Generate commit messages from staged changes with one click
  - Sparkle button in Source Control toolbar
  - Analyzes git diff to create contextual messages
  - Conventional Commits or simple description format
  - Configurable model (defaults to Sonnet)
  - Default guidance setting for consistent commit style
  - Regenerate with custom guidance
  - Filters out lockfiles, binary files, and generated code
- New settings: `commitMessageModel`, `commitMessageStyle`, `commitMessageGuidance`, `showCommitButton`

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

- Status bar menu with quick access to all extension options
- View Logs command for debugging completion issues
- Test Connection command to verify API connectivity
- Prose file support with automatic multiline mode (Markdown, plaintext, HTML, XML, LaTeX)
- Model indicator in status bar

### Changed

- Increased default debounce from 300ms to 1000ms
- Improved prompt engineering to reduce meta-responses
- Higher character limits for prose files (2000/3000 chars vs 500/800 for code)
- Better truncation logic using logical boundaries

### Fixed

- Reduced meta-commentary in completions ("I'll complete this...")
- Better code fence removal from responses
- Improved handling of long responses

## [0.2.0] - 2025-01-10

### Added

- Code transform feature (`Ctrl+Shift+M` / `Cmd+Shift+M`)
- Independent model selection for inline completions and transforms
- Transform uses Opus by default for highest quality
- Context lines configuration for transforms

### Changed

- Rebranded from "Claude Code Max" to "Sidekick for Max"
- Optimized default context settings

## [0.1.0] - 2025-01-09

### Added

- Initial release
- Inline code completions with ghost text
- VS Code extension with status bar toggle
- FastAPI server using Claude Code CLI
- Support for Haiku and Sonnet models
- Debounced completion requests
- Request cancellation for stale completions
- In-memory LRU cache
- Rate limiting
- JSONL logging with metrics
- Health check endpoint with usage statistics
