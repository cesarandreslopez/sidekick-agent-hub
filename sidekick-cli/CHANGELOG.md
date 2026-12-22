# Changelog

All notable changes to the Sidekick Agent Hub CLI will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.36.0] - 2026-12-21

### Added

- Compare saved Claude Code, Codex and Gemini CLI logins with `sidekick quota --accounts --refresh`. Read the cache with `--accounts --json` and inspect model limits with `--model`. Eligible Claude and Codex credits can be redeemed interactively with `--redeem` after confirmation.
- Optional HTTP v1 and CLIProxyAPI sources appear separately. Antigravity prefers `agy usage --json` with a fallback for older CLIs.

### Fixed

- Late Claude responses and cached failures no longer follow an account switch. Codex rollouts keep their observation time and cannot overwrite another login’s quota. Quota history throttles each account independently.

## [0.35.1] - 2026-12-21

Version aligned with the VS Code extension and shared library. The new inference defaults apply to the extension. CLI dashboard summaries keep their existing model settings.

## [0.35.0] - 2026-12-21

Sidekick now estimates costs offline for Claude Opus and Sonnet 5.6, GPT-6.3 Astra (including Law and Healthcare), and Antigravity's Gemini Carbon, Neon, Helium and Hydrogen. Inference defaults are unchanged.

### Added

- Context limits, cache rates and model labels for the new IDs, including Antigravity effort suffixes. Astra switches to long-context rates above 272,000 prompt tokens.
- Antigravity Orchestrator labels for Neon and Carbon. Mixed runs use individual model usage when available. An Orchestrator ID alone carries no blended price.

### Fixed

- Dated and effort-suffixed models use the most specific available price and published context limit, even with an older downloaded catalog.
- Gemini CLI thinking tokens count once in cost estimates. The first usage report after upgrading reads each session once to rebuild the v5 cache. Gemini Argon uses its December standard rates.

## [0.34.2] - 2026-11-28

Brings **Antigravity (`agy`)** quota to parity with Claude and Codex—working out of the box via `agy -p /usage`—and differentiates **Gemini** vs **Claude/GPT** buckets across every CLI view.

### Added

- **Out-of-the-box live Antigravity quota.** `sidekick quota --all`, `sidekick quota --provider agy` (with `--refresh`), and `sidekick dashboard` now fetch live quota directly via `agy -p /usage --output-format json` (`AGY_CLI_DISABLE_AUTO_UPDATE=true`) when no fresh (<5 min) snapshot exists—no `statusLine` setup required.

### Fixed

- **Clear bucket labels across CLI & TUI.** Fixed `SessionsPanel` primary extra rows (using `row.label` instead of raw bucket IDs), added extra buckets to the "Other Subscriptions" summary, fixed threshold notice provider/window labels in `dashboard.ts`, preserved Antigravity family labels in `sidekick statusline` / `sidekick today`, and fixed `statusline.ts` `sameWindows()` dedup checks.

## [0.34.1] - 2026-11-28

Cleans up Antigravity (`agy`) quota output in `sidekick quota --all` and `sidekick quota --provider agy`.

### Fixed

- **`sidekick quota --all` Antigravity visibility.** Only prints the Antigravity section in text output when a status-line sample exists or `~/.gemini/antigravity-cli/settings.json` configures `statusLine` for `sidekick` (preventing noisy errors when Antigravity is installed without `statusLine` wired up).
- **Informational Antigravity setup message.** `sidekick quota --provider agy` (and configured-but-empty `--all`) now prints calm cyan setup/refresh guidance instead of `"Unexpected quota response ... This failure is not classified as retryable."`.
- **`sidekick statusline --help`.** Updated the Antigravity `settings.json` snippet to include `"type": "command"` and `"stack_with_default": true`.

## [0.34.0] - 2026-11-27

Full CLI and TUI dashboard support for **Gemini CLI** (`gemini` / `gemini-cli`) and **Antigravity** (`antigravity` / `agy`).

### Added

- **`sidekick quota` for Gemini CLI and Antigravity.**
  - `sidekick quota --provider gemini` (or `gemini-cli`) queries Google Cloud Code Assist (`Pro (24h)`, `Flash (24h)`, per-model buckets, and subscription tier) with automatic OAuth token refresh and cached-snapshot fallback.
  - `sidekick quota --provider antigravity` (or `agy`) reads official Antigravity quota snapshots persisted by `sidekick statusline` with zero network calls.
  - `sidekick quota --all` (and `--all --json`) includes Gemini CLI when credentials or a snapshot exist and Antigravity when a snapshot exists or Antigravity is installed.
- **`sidekick statusline` Antigravity probe.** Auto-detects Antigravity's `statusLine` stdin JSON (`product: "antigravity"`), persists official quota buckets to `quota-snapshots.json` and `quota-history/`, records conversation workspace mappings, updates `state.json` (`quota.antigravity`), and prints a compact status line.
- **`sidekick quota history` & `sidekick today`.** Added `gemini` (`gemini-cli`) and `antigravity` (`agy`) to `--provider`, default stacked heatmaps, CSV/JSON payloads, and `today`'s quota summary.
- **Session commands & TUI dashboard.** `--provider gemini` / `gemini-cli` and `--provider antigravity` / `agy` work across `dashboard`, `dump`, `map`, `search`, `extract`, `report`, `blocks`, `daily`, `weekly`, `monthly`, `sessions`, `mcp`, and `doctor`. `sidekick dashboard` polls Gemini quota in the background when credentials exist, reads Antigravity snapshots, renders secondary subscriptions in the Sessions panel, and writes `quota.gemini` / `quota.antigravity` to `state.json`.
- **Gemini CLI account management.** `sidekick accounts` (`list`, `add`, `switch`, `login`, `remove`, `undo`, `env`, `shell`, `doctor`) now supports `--provider gemini` (`gemini-cli`) via `GEMINI_CLI_HOME`. Passing `--provider antigravity` / `agy` explains that Antigravity manages credentials via the OS keychain.

## [0.33.5] - 2026-11-19

### Added

- **GPT-6.2 Sol, Astra and Astra Law are priced offline.** The dashboard, usage reports, billing blocks and the status line no longer need the online price catalog for them. Before, they showed as unpriced offline and their context gauge assumed 200K tokens. Per million input / output tokens:
  - GPT-6.2 Astra: $8 / $40.
  - GPT-6.2 Sol: $2 / $10, the same as GPT-6.1 Sol.
  - GPT-6.2 Astra Law: the same as Astra for now.

  All three switch to long-context rates above 272K prompt tokens and take up to 922K input tokens.

### Changed

- **GPT-6 Rosalind and GPT-6 Astra Law follow OpenAI's promotional prices,** offered at least through December 31, 2026. Rosalind is $10 / $50 (was $15 / $75). Astra Law has a long-context rate above 272K prompt tokens. The CLI's own summary models are unchanged.

### Fixed

- **`sidekick accounts config auto-switch` says what it does.** The threshold is saved to `cli-config.json`, but nothing reads it yet: VS Code uses its own `sidekick.accounts.autoSwitchThreshold` setting. The confirmation used to say VS Code or the dashboard would act on it.
- **README:** `sidekick quota` shows the peak-hours line only on Claude plans with a 5-hour limit, not on Ultra.

## [0.33.4] - 2026-11-17

A documentation and media release. The CLI behaves exactly as in 0.33.3.

### Changed

- **New npm page.** The README opens with what `sidekick` shows and why it helps and a new recording of `sidekick dashboard` following a live session; the Activity Map, Quota, Account Management and HTML Report sections gain screenshots. Per-release notes stay in this changelog.
- **Package description and keywords** lead with monitoring.
- **Docs.** The CLI guide documents the `tasks add`, `note add` and `decision add` options, `tasks --limit`, the Plans panel tabs and every store in the Sidekick config folder, and counts eight MCP tools.

## [0.33.3] - 2026-11-17

A second UI and UX pass over the terminal dashboard and the one-shot commands, made against 0.33.2. The audit drove the dashboard for real in tmux and ran every command. Fable checked each finding against the code before it was fixed, and reviewed the fixes before release.

### Changed

- **`sidekick doctor` exits with code 1 when the report is unhealthy.** It used to exit 0 for every report. "Attention" still exits 0. Scripts that run `doctor` will now see the failure.
- **`sidekick dashboard --session <id>` starts pinned.** It follows the session you named and does not jump to a newer one. This matches `sidekick map --follow --session`. Without `--session`, the dashboard still switches to a session that starts, and now tells you when it does.
- **The dashboard and `sidekick map --follow` exit with `128 +` the signal number when a signal stops them** (143 for SIGTERM, 129 for SIGHUP). They used to exit 0.
- **Codex usage reports keep each session's project.** Per-project totals for Codex sessions will change: sessions whose first line runs past 16 KiB used to be counted under no project.
- **Option values are checked where you type them.** Unknown values for these options are now errors, where before they were silently accepted or ignored:
  - `context --fidelity`
  - `note add --type` / `--importance`
  - `notes --type` / `--status`
  - `dump --format` / `--width`
  - `quota history --window` / `--weeks`

  The window aliases `quota history` already accepted still work. `blocks --active` and `--recent` can no longer be combined with `--since`, which they used to silently ignore.

- **Impossible dates and backwards windows are errors.** `--since 2026-13-45`, `--since 2026-02-30` and a `--since` later than `--until` used to roll over silently, or return an empty report.

### Fixed

- **`sidekick report` and `sidekick map` no longer crash** with `…?.has is not a function` on a session whose shell commands, MCP servers, tools or models are named `constructor` or `__proto__`. The terminal dashboard no longer loses those lines' tool calls.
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

## [0.33.2] - 2026-11-15

A UI and UX pass over the terminal dashboard. Each audit finding was checked against the code before it was fixed.

### Changed

- **`sidekick dashboard` and `sidekick map --follow` use the alternate screen.** That includes the session picker. Your scrollback is no longer erased, and the terminal is restored when you quit or the terminal closes (SIGHUP) or is interrupted.
- **One number format.** Token counts read `12.3k`, `4.5M` and `1.2B` everywhere, matching the VS Code extension. Statuses read "In Progress".

### Fixed

- **Fits 80×24 and smaller terminals.**
  - The help overlay, changelog overlay, status bar and both tab bars fit.
  - The panel tab bar shortens to abbreviations, then digits, and marks the active panel with `▸`.
  - The side list keeps its width, so mouse clicks land where they are drawn.
- **Detail pane.**
  - Blank lines keep their height.
  - Long lines and JSON wrap into real rows.
  - Text in braces (`${HOME}`, JSON objects, agent text containing `{bold}`) is shown literally.
- **The default active-session filter** no longer hides tasks, notes and decisions that carry a session id, and it follows the live session.
- **Selection** stays on the same item as new events arrive.
- **Keys.**
  - Help opened from the splash screen is visible.
  - PgUp/PgDn/Home/End scroll.
  - Mouse escape codes are never typed into the filter.
  - The filter shows that `Tab` cycles its modes.
  - Help shows where each key applies.
  - The detail tab stays put between items.
  - Plans' `S` source filter responds.
- **Notices.** Pins, a new session waiting while pinned, and the `r` report, with its path or error, are announced.
- **Colour.**
  - `NO_COLOR` is honoured.
  - Grey and white text no longer vanish on light or Solarized themes.
  - The account badge spells out its state.
  - A kept filter stays visible on a tight status bar.
- **Clipboard.** Copy works over SSH (OSC 52) and on Windows.
- **Commands.**
  - `sidekick tasks --status in_progress` works.
  - Plurals are right.
  - `sidekick stats` marks a partial cost total and suggests `sidekick import` when there is no history.

## [0.33.1] - 2026-11-13

### Fixed

- Reading a large session no longer freezes the dashboard. Sessions are read in 1 MiB steps with a pause for the event loop between them, so the dashboard keeps redrawing and taking keys while it reads.
- The same applies to `daily`, `weekly`, `monthly`, `sessions`, `blocks`, `dump --prompts`, `import`, `search` and `map --follow`. Usage totals and search hits are unchanged. Usage collection over real history also takes about 40% less time.
- Compressed Codex rollouts (`.jsonl.zst`) are decompressed off the main thread.

## [0.33.0] - 2026-11-13

### Added

- A request for a model that doesn't exist, or that the account can't use, now says the model is unavailable and to choose another one, instead of reporting an unknown failure.

### Fixed

- Codex cache writes are priced at the model's cache-write rate (GPT-6.x: 1.25× input) instead of as ordinary input, in `daily`, `weekly`, `monthly`, `sessions`, `blocks` and the dashboard. Sessions recorded so far report no cache writes, so existing totals don't change.
- Cache writes on OpenAI-family models whose price list has no write rate (for example in OpenCode sessions) are priced at the input rate instead of $0.
- A Codex error newer than Sidekick's list keeps its HTTP status, so it is diagnosed by that status (a 503 suggests retrying later, a 401 asks you to sign in) instead of as an unknown failure.
- `--provider` values that only some commands take were refused everywhere: `sidekick quota --provider zai`, `quota history --provider claude` or `z.ai`, and `accounts list --provider all` failed with an invalid-choice error, because the root option checked every `--provider` on the line against the session providers. The root option now admits every value a command takes, and each command checks its own (`sidekick daily --provider zai` explains that `zai` is not a session provider there).

## [0.32.2] - 2026-11-11

### Fixed

- `sidekick stats`' **Top Failing Tools** counts each session once. Error history written by the VS Code extension repeated a session each time its monitor ended it again, so failures were counted several times (about 4× on real data); the history now keeps one record per session, and older history is counted once per session too.
- Leftover `*.tmp` files from interrupted store writes are removed from the config folder once they are a day old, and a store update that changes nothing is no longer rewritten.

## [0.32.1] - 2026-11-11

### Fixed

- `daily`, `weekly`, `monthly`, `sessions`, `blocks`, the per-prompt costs of `dump --prompts` and the dashboard's billing block no longer bill a Codex token count that spans several calls at long-context rates. Rollouts whose token counts carry only the running total (mostly older ones) could pass 272K tokens on GPT-5.4 and later across several calls; only one call's prompt selects a tier now. The usage cache moves to version 4 (`*.v4.json`), so the first run after upgrading reads each session once.

## [0.32.0] - 2026-11-11

### Added

- **`sidekick map`**, the activity map of a session. Every tool call is drawn on one of eleven stations (you, model, memory, files, shell, network, browser, agents, skills, hooks, plan) around the agent, with the context window as a ring, faults, orbiting subagents and the agent's route, for Claude Code, Codex and OpenCode.
  - `--follow` draws it live, full screen, in any terminal split. It waits for a session to start and follows newer sessions unless `--session` is given. Keys: `f` feed, `i` insights, `p`/`Space` pause, `←`/`→` step, `l` live, `q` quit.
  - `--format text|svg|json` exports a session at any moment with `--at` (`end`, `start`, `+15m`, `-5m`, `50%`, `HH:MM[:SS]`, an ISO time); `--theme`, `--motion`, `--labels`, `--subagents`, `--core-name`, `-o`.
  - Insights: each station's calls, busy time, errors, denials and context weight; retry streaks and back-and-forth loops such as edit ↔ test.
- Dashboard panel **9**, **Map**, with Map and Insights tabs.
- `report` (and the dashboard's `r` key) includes the activity map, a station table and the detected patterns.
- MCP: `get_activity_map` returns the active session's activity snapshot and insights, optionally with the SVG.
- Claude Fable 5.2, the Mythos models, GPT-6 Cyber / Rosalind / Astra Law, GPT-5.6 / GPT-5.5 Cyber and o4-mini are priced; long prompts on GPT-5.4 and later (above 272K tokens) and Claude Haiku 5.5 (above 100K) are priced at their long-context rates, per request, in usage reports, billing blocks, `dump` and `report`.

### Changed

- Session summaries use Claude Haiku 5.5 with thinking off, and OpenAI summaries pick a reasoning effort each model accepts.
- GPT-5.6, GPT-6 and GPT-6.1 context gauges use the models' 922K maximum input.
- The dashboard checkpoint moves to revision 6 and now carries the activity log, so each session replays once after upgrading.
- `--output-file` is ignored for `map --follow`; `map` exports honor it.
- MCP SDK 1.32.2 and Zod 4.

### Fixed

- `report --theme light` rendered the dark theme.
- Claude Fable 5.2 was priced as Fable 5; dotted Claude Opus 4.x and Sonnet 4.6 ids showed a 200K context window.

### Security

- `@modelcontextprotocol/sdk` 1.32.2 and its HTTP dependencies (OAuth credential and request-handling advisories) and Zod 4.6.7 (memory-exhaustion advisory) in the bundle.

## [0.31.0] - 2026-11-06

### Fixed

- `daily`, `weekly`, `monthly`, `sessions` and `blocks` with `--project` resolve the path (a relative path works) and count only sessions recorded inside it. Projects whose folder name matches or starts with the same name, and Codex sessions started in a parent folder, are no longer included.
- The dashboard billing block keeps up with a session that is still being written; it could miss usage appended since the last directory change.
- Failed Codex commands keep their output in `dump --prompts --signals`: a long command no longer pushes the output out of the 1024-character signal, a command run without a shell wrapper is shown whole, and a command you declined is listed as rejected, not failed.

### Changed

- `dump --prompts` per-prompt usage counts a subagent's calls toward the prompt that started it, including background agents that outlive that prompt, and counts a Codex subagent's calls toward its root session.
- `dump --prompts --signals` shows the exit code of failed commands (`toolError (exec_command, exit 2)`).
- The follow timeline shows short "Turn started", "Turn complete" and "Turn aborted" rows for Codex sessions.
- The bundle is about 175 KB smaller: the shared schemas import Zod as a namespace, so its locales are no longer bundled (about 207 KB), partly offset by this release's additions.
- Published with npm provenance; `repository.directory` points npm at `sidekick-cli`.
- Model ids sort by numeric version (`5.10` above `5.9`), and Codex failures recognize the error kinds added through Codex `rust-v0.167.0` (see the shared library changelog).

## [0.30.3] - 2026-11-05

### Fixed

- `sidekick quota` no longer shows the monthly spend limit as the usage-credit amount. The `Extra usage $0.00 of $40.00 used` row is replaced by `Usage credits $100.00 available` (the prepaid balance, read from the organization's prepaid-credits endpoint) and `Spend limit $0.00 of $40.00 used this month`. `--json` adds `extraUsage.balance` (minor units). If the balance cannot be read, the usage-credits row shows only whether credits are on.

## [0.30.2] - 2026-11-03

### Fixed

- Codex child-rollout tool origins retain their workspace when embedded ancestor metadata is present, and metadata headers larger than 256 KiB no longer hide sessions or parent links (#20).
- Codex completed-item IDs now resolve to their session and prompt, with optional enclosing-call metadata when matching turn and call boundaries establish the relationship (#19).

## [0.30.1] - 2026-11-02

### Added

- **Update notice.** When a newer `sidekick-agent-hub` is on npm, one-shot commands such as `sidekick quota` end with `Update available: sidekick X → Y — run npm install -g sidekick-agent-hub` and a release-notes link on stderr. The same version is announced at most twice a day, and a newer one right away. The notice never appears with `--json`, with piped or redirected output, in CI, or from `statusline`, `mcp` or `dashboard`. `SIDEKICK_NO_UPDATE_NOTIFIER=1` (or `NO_UPDATE_NOTIFIER=1`) turns it off.
- npm is asked at most every 4 hours, and the request runs alongside the command with a 2-second cap, so most runs only read `update-check.json`. `today`, `history` and `--offline` runs show the cached answer without asking npm.

### Changed

- The dashboard's version badge uses the same cache and check, and a failed npm check is no longer retried until the 4-hour interval passes.

## [0.30.0] - 2026-11-01

### Added

- **Codex subagents** appear in the Agents tab, the mind map and the task list, linked to their spawn calls and followed to completion.
- **Agents that never report are settled.** Stop markers, post-compaction task status and the subagent's meta file settle background agents that never got a completion notification. An agent whose transcript ended cleanly and stayed quiet for 2 minutes shows "finished (no report)", and one in a session idle for more than 6 hours shows "ended". Stopped, killed and failed agents show distinctly.
- **Permission mode** is shown in the dashboard, including Claude Code's `auto` and `dontAsk` modes.
- **Compressed Codex sessions** (`.jsonl.zst`) are read by every command that reads Codex sessions except `extract` and `history --path`, when Node has built-in zstd (22.15 or later).

### Fixed

- **A Codex session file that was truncated is no longer counted twice**, and a Claude Code or Codex file rewritten or replaced while followed is replayed from the start. After such a replay the dashboard saves a fresh snapshot.
- **Codex subagent counts** no longer include the parent history a forked child embeds.
- The session-ended toast no longer fires for activity whose summary merely contains "ended".
- Saved dashboard snapshots replay once after upgrading.

## [0.29.1] - 2026-11-01

### Fixed

- **Subagents show up again for current Claude Code.** The dashboard and mind map counted only `Task` spawns, and Claude Code now names its subagent tool `Agent`. Background agents stay running until Claude Code reports them finished, failed, killed or stopped, and the timeline shows a short `Agent "…" finished` entry instead of raw notification XML.
- **Sessions in Claude Code's `auto` permission mode keep their user lines** in the dashboard and `dump`.
- **Dashboard resume is verified.** A saved snapshot is used only when the session file is the same file with the same opening content; a replaced or rewritten file is replayed instead of resumed mid-content. A response split across the snapshot point is no longer counted twice. Existing snapshots replay once after upgrading.
- Model ids such as `constructor` no longer produce a nonsense price or context window.

## [0.29.0] - 2026-11-01

### Fixed

- **Unpriced costs no longer read `$0.0000`.** The dashboard's session total and Model Usage showed `$0.0000` for a session whose models had no price, and the open billing block always showed a projected cost. Both now show `—`.
- **OpenCode costs on the OpenAI provider are no longer under-counted.** Cached input was subtracted twice and reasoning was never billed. Cache tokens from OpenCode's older file storage are counted too.

### Added

- **One cost rule in every report.** `—` when nothing was priced, `$x (est.)` for catalog estimates, and `$x (partial)` when some calls had no price (the figure covers only the priced calls). This covers the usage reports, `blocks` (including the projection), `stats`, the dashboard, the event stream and plans panels, and the narrative.
- **Pricing basis.** Usage reports and `blocks` name the pricing catalog in their footer (for example `Pricing: LiteLLM catalog, fetched 9h ago · fnv1a64:…`), and their `--json` output adds `pricingCatalog`. `doctor` checks the catalog and warns when only the built-in table or a stale cache is active.
- **Custom model prices.** `cli-config.json` `pricing.models` sets per-model prices in USD per million tokens. By default they win over the catalogs; `onlyIfMissing: true` uses them only to fill gaps. Invalid entries are skipped with a warning.
- **Reasoning tokens.** Usage reports add a Reasoning column when any row has reasoning tokens, and `--csv` appends a `reasoning` column last.
- **Sessions.** `sessions --breakdown` prints its per-model sub-rows. Codex subagent and fork sessions are tagged `↳ subagent of <parent>` (`sessionParents` in JSON).
- **Model spellings.** Dated, provider-prefixed and Bedrock ids of one model share a row in the usage reports, `stats` and the dashboard, and the `<synthetic>` placeholder is left out.
- **Per-prompt cost.** `dump --prompts` shows tokens and cost for each prompt (subagent calls included) and per session (`promptUsage` / `sessionUsage` in JSON). The lookup stops after 30 seconds with a notice, and `--no-usage` skips it.
- **Retry hints.** The narrative's retry hint is shown only for failures worth retrying, and rate-limit messages include the provider's retry-after.

### Changed

- **Usage cache v3.** Usage events now record the prompt they answered, reasoning tokens and subagent attribution. The first run after upgrading re-reads each session once. The new files are named `*.v3.json`, so an older Sidekick sharing `usage-cache/` keeps its own.
- **`state.json`** writes a `null` session cost when nothing in the session was priced. The schema already allowed it.
- **Blocks table:** a long start label no longer runs into the status column.

## [0.28.3] - 2026-10-31

### Fixed

- **Claude Ultra quota no longer shows a fake 5-hour window.** Anthropic renamed Max 20x to Ultra on 2026-10-30 and removed its 5-hour session limit. `sidekick quota` printed `5-Hour 0% — —` and the status line `5h 0% resets <now>`. `quota` now shows the 7-Day row with a `Session  no 5-hour limit on Ultra` note. The status line leads with the weekly window (`7d 17% resets Fri 01:00`), and the dashboard and `blocks` drop the 5-hour bar. `quota history` defaults to the 7-day window on such plans, and the peak-hours row is omitted (peak hours only drain the 5-hour session limit).
- **The cached Claude quota no longer freezes.** After the 5-hour window disappeared (or reset without restarting), every new sample lost to the old snapshot, so the status line, `today`, the dashboard, `state.json`, and the MCP server kept serving the pre-change numbers.
- **A months-old cached quota is reported as expired**, not printed as live percentages with "resets now"; `quota --all` hides a z.ai cache whose windows have all reset unless z.ai traffic is detected.
- **Codex windows are named by their length**: a weekly primary window reads `Weekly` (and `7d` in the status line) instead of `Primary`, and a missing second window is hidden.

### Added

- `sidekick quota` titles Claude quota with the plan (`Subscription Quota (plan: Ultra)`) and lists every extra meter the usage endpoint reports, such as `7-Day (Fable)` with a note on how much of the weekly limit Fable may use. An `Extra usage` row shows usage-credit spend. `--json` includes `fiveHour.absent`, `planLabel`, `limits`, and `extraUsage`.

## [0.28.2] - 2026-10-30

### Fixed

- Bundle sidekick-shared 0.28.2 so costs and context gauges work offline for GPT-6.1 and current Claude, Gemini, DeepSeek, and GLM coding models, including corrected Sonnet 5.5 cache reads and DeepSeek context limits.

## [0.28.1] - 2026-10-18

### Changed

- Bundles `sidekick-shared` 0.28.1 (the test credential guard keeps `promisify(execFile)` returning `{ stdout, stderr }`); no CLI-visible changes.

## [0.28.0] - 2026-10-18

### Fixed

- **Sessions under a custom Claude home are read** (bundled `sidekick-shared`). With `CLAUDE_CONFIG_DIR` set, `dashboard`, `dump`, `report`, `daily` / `weekly` / `monthly` / `sessions`, `blocks`, `search`, `doctor`, and plan reading follow the home Claude Code writes to instead of only `~/.claude`.
- **Archived Codex sessions stay visible** (bundled `sidekick-shared`): sessions Codex moved to `archived_sessions/` are listed, found by id, and counted in usage reports.
- **Long-running session watching stays bounded** (bundled `sidekick-shared`): `dashboard` and `dump` read a large backlog in chunks, skip a line over 16 MiB, and re-read a session file that is truncated, rewritten, or replaced from the start; the dashboard then drops the metrics built from the old content instead of counting the session twice.

### Changed

- The CLI's main bundle shrinks from 2.85 MB to 2.47 MB: it now bundles `sidekick-shared` from its tree-shakable ES-module build.

## [0.27.6] - 2026-09-26

### Added

- `sidekick accounts doctor` adds a "Claude credential stores" section: stored credentials Sidekick owns that no account uses, a second copy of the live login, and unreadable (truncated) credentials. `--fix` repairs them after asking; `--yes` skips the prompt, and `--json` output lists what was repaired. Ownership is proven by a ledger and a Keychain comment tag, never by the item name.

### Fixed

- **Claude logins are no longer invalidated by Sidekick** (bundled `sidekick-shared`). Claude Code rotates the refresh token on every refresh, so every usable copy of a login but one dies with "Not logged in · Please run /login"; Sidekick now keeps exactly one.
  - Keychain writes larger than about 4 KB are no longer truncated into an unreadable credential, and every write is read back before it counts.
  - The live account no longer keeps a second usable copy in its profile directory; `accounts switch` saves the outgoing login first (even with `--force`), holds Claude Code's refresh lock, never overwrites a newer login, and keeps the live MCP server tokens.
  - Keep-alive never refreshes a copy of a live login. `accounts shell` / `env` for the live account use the normal Claude home.
  - `sidekick account --launcher` scripts resolve the account's home when they run instead of pinning a profile directory.
  - In a shell from `sidekick accounts env` or `shell`, commands no longer remove that account's login as a supposed second copy of the live login.
- **Codex logins get the same protection** (bundled `sidekick-shared`): verified private backups replace runnable profile copies and timestamped stashes, `accounts switch` is refused while Codex CLI, app, or IDE sessions run (`--force` does not bypass it) and is journaled so an interrupted switch finishes or rolls back, and keep-alive refreshes through `codex app-server`.
- `accounts doctor` no longer syncs accounts or rewrites health metadata while inspecting, and `--fix` also repairs Codex duplicates, stale stashes, orphaned copies, and interrupted switches, honouring `--provider` and the confirmation prompt.

## [0.27.5] - 2026-09-23

### Added

- `sidekick dump --prompts` prints every human prompt of Claude Code and Codex sessions grouped by session, for reading or classifying a whole session. The default is the most recent session with prompts.
  - **Selecting sessions.** `--session <id-or-prefix>` picks one session. `--all` takes every session of the project and its git worktrees, optionally narrowed by `--since <time>` (sessions active since then, returned whole) and `--limit <n>`.
  - **Extra content.** `--replies` adds the agent's final reply to each prompt, and `--signals` adds interrupts, rejected and failed tool calls, compactions, API errors, and rollbacks.
  - **Output.** `--format` accepts `text`, `markdown`, `json` (the full result, with bounds and stats), or `jsonl` (one session per line). Bounded calls continue automatically until every session is read, and a reader that stops early (`| head`) ends the dump quietly.
  - **Providers.** Both are read unless `--provider claude-code` or `--provider codex` is given; OpenCode exits with an error.

## [0.27.4] - 2026-09-23

### Changed

- Bundles `sidekick-shared` 0.27.4 (new `sidekick-shared/node` exports and an optional abort signal for `collectUsageEvents()`); no CLI-visible changes.

## [0.27.3] - 2026-09-23

### Fixed

- Token totals no longer double-count Claude Code split lines or repeated Codex `token_count` events (via `sidekick-shared` 0.27.3). This corrects `dump`, `report`, the dashboard, `daily`/`weekly`/`monthly`/`sessions`, and `blocks`; the usage cache rebuilds itself on first run.

### Added

- `sidekick dump` shows the session's subagents: text and markdown add "Subagents (n)" and "Session total (incl. subagents)", and `--format json` adds a `tokenSummary` block (`mainThread`, `subagents`, `subagentTotal`, `combined`). `sidekick report` adds the same cards.
- The dashboard's Sessions panel leads its Tokens section with "Total (incl. cache)" and lists every bucket, then subagent and session totals (subagent transcripts are rescanned every 15 s). Its state file writes `context.totalTokens`.

### Changed

- Cache hit rate counts cache writes, per-event token suffixes and the event detail show cache-inclusive totals, and the dashboard's cost comes from `costUsd`. Claude subagent transcripts now count toward the usage reports under their parent session.

## [0.27.2] - 2026-09-22

### Changed

- Bundles `sidekick-shared` 0.27.2 (streamed, resumable prompt history); no CLI-visible changes.

## [0.27.1] - 2026-09-22

### Changed

- Bundles `sidekick-shared` 0.27.1 (prompt-history late answer metadata); no CLI-visible changes.

## [0.27.0] - 2026-09-22

### Changed

- Dashboard session summaries sent through the OpenAI API use GPT-6 Luna (`gpt-6-luna`) instead of GPT-5.6 Luna; GPT-6 Sol and Luna sessions get pricing and context-window metadata via `sidekick-shared` 0.27.0.

### Fixed

- Cost estimates for Claude Opus 5.5 (`claude-opus-5-5`) sessions use its own rates ($4 / $20 per 1M tokens, $0.20 cache reads) instead of Opus 5's, via `sidekick-shared` 0.27.0.

## [0.26.6] - 2026-09-16

### Added

- `sidekick accounts`: an interactive picker (arrow keys, `Enter` switch, `a` add, `l` sign in again, `r` remove, `s` shell, `u` undo) plus `list`, `add`, `switch`, `login`, `remove`, `shell`, `env`, `undo`, `doctor`, and `config` subcommands. Lists show credential health and expiry; switches print `✓ verified`, one line per running app that still holds the previous login, and the undo command; `env` renders bash/zsh/fish/PowerShell/cmd exports and `shell` opens a subshell or runs one command as a saved account on every platform.
- `sidekick accounts doctor` reports per-account expiry, running `claude`/`codex` processes and desktop apps, the Codex credential-store mode, and the keep-alive state; `accounts config keep-alive on` makes the dashboard refresh inactive accounts hourly through the official CLIs.
- Dashboard: `A` opens an accounts overlay (`Enter` switch, `u` undo) and the status bar shows the active account coloured by health.

### Changed

- Every `accounts` command first folds live logins into the registry and prints `Registered <email>` on stderr for logins it had never seen; `list` prints first-run guidance while all accounts were learned automatically.

### Fixed

- The dashboard status-bar account now follows the monitored provider (the Codex provider is displayed as `Codex CLI`, so the badge always showed the Claude account before), and the overlay's `u` undoes the provider that actually has a switch to revert instead of whichever provider has saved accounts.
- The interactive picker reports the real outcome of `u` and `r`: a failed undo or remove shows the error instead of `Undone.` / `Removed …`, and a successful undo shows the switch headline rather than the trailing hint.
- `accounts switch --next` with no saved accounts says so instead of claiming two providers have accounts.

### Deprecated

- `sidekick account --…` flags: still work, print the equivalent `sidekick accounts …` command on stderr, and now delegate to the same actions. `--launcher` remains POSIX-only; `accounts shell` / `accounts env` are the cross-platform replacements.

## [0.26.5] - 2026-09-15

### Changed

- `sidekick dashboard` newer-session detection reconciles each watched-file event with one stat, and catch-up polls cost one stat per unchanged directory instead of walking every session file.

## [0.26.4] - 2026-09-09

### Fixed

- AI summary failures distinguish refresh-token rejection from expired conversations and recognize expired-login and reauthentication messages with guidance appropriate to the known credential kind.
- Policy-denial messages, including HTTP 403 responses, direct users to review execution permissions.

## [0.26.3] - 2026-09-09

### Added

- `sidekick status --json` includes `serviceStatus` evidence alongside existing Claude, OpenAI, and peak-hour fields. Human-readable output and dashboard details include multiple incidents, component associations, and separate check/provider-update timestamps.

### Fixed

- Status displays distinguish unavailable and partial evidence, including omitted incident data. Dashboard polling coalesces overlapping checks and cancels outstanding checks when stopped.
- AI summary failures retain structured provider diagnoses and show appropriate authentication, session, service, connection, policy, runtime, and context guidance without automatic replay or provider switching.

## [0.26.2] - 2026-09-06

### Fixed

- CLI live-only sessions no longer overwrite complete-history checkpoints. Older CLI checkpoints are invalidated and replayed once.
- OpenCode dashboards replay history instead of restoring timestamp-only snapshots, preventing duplicate token totals on reopen.
- Dashboard checkpoints save after complete event batches, use the current snapshot schema, and reject obsolete or incompatible consumer formats.
- Project-scoped search passes the workspace path through shared provider discovery, including Codex and database-only OpenCode sessions.
- Doctor honors `--provider`; unused integrations and missing saved accounts are informational when monitoring existing sessions.
- Shared watchers preserve partial UTF-8 lines and use OpenCode's platform-specific data directory.

## [0.26.1] - 2026-09-05

### Changed

- Direct OpenAI API dashboard summaries use GPT-5.6 Luna with reasoning disabled and a 1,024-token `max_completion_tokens` limit. Anthropic API summaries retain Haiku 4.5; native CLI summaries retain the user's model configuration.

### Fixed

- Shared model metadata verified on 2026-09-05 corrects fallback costs and context gauges for Fable 5.1, GPT-6 Astra, GPT-5.6, and GPT-5.4 mini/nano.
- Codex `quota`, `quota --provider codex`, `quota --all`, and MCP quota queries fetch live utilization and reset credits on every call. Local samples no longer prevent API refreshes, including with `--refresh`.
- Codex fallback output shows sample age and the failed API refresh reason; older logs no longer hide newer cached data.

## [0.26.0] - 2026-09-05

### Added

- `sidekick statusline` reads the JSON Claude Code pipes to its status-line command (`SIDEKICK_STATUSLINE_STDIN=0` disables it), appends context %, session cost, and prompt-cache hit rate, and persists the official five-hour and seven-day limits to the quota snapshot and history stores, so every other command and dashboard sees them without a network call. Cached quota older than five minutes is labelled with its age
- Global `--offline` (or `SIDEKICK_OFFLINE=1`) prices from the cached catalog only; global `--output-file <path>` writes a command's stdout to a file (not for `dashboard` or `mcp`)
- `stats --csv` prints every recorded day; `dump --list --csv` and `quota history --csv` print their tables as CSV
- `quota history --window 5h|7d|max` selects which limit the heatmap shows (default `5h`); the header names the window
- The global `--json` flag applies to `tasks add`, `tasks done`, `note add`, `decision add` (returning the stored record) and to `report` (returning the output path)
- The dashboard raises a toast when the five-hour window crosses 80% or 95%, or the seven-day window crosses 90%, once per reset window
- `sidekick blocks [--active | --recent | --since <time>] [--csv] [--no-cache]` shows five-hour billing blocks computed from session logs (a block opens at the first usage event aligned to the UTC hour, lasts five hours, and a longer gap opens a new one) with cache-inclusive totals, cost provenance, burn rate, and — for the open block — projected end-of-block tokens and cost. Sessions are read once and cached by size and mtime; the table is labelled a local estimate and the official status-line sample is shown beneath it when present. `--since` accepts an ISO date, `YYYY-MM-DD`, or a relative window such as `7d`
- The dashboard's Sessions summary shows the active five-hour billing block (local estimate from session logs), refreshed every minute
- `sidekick daily`, `weekly`, `monthly`, and `sessions` report usage computed straight from session logs, so CLI-only users no longer see "No historical data found". Every provider with session data is read by default (the global `--provider` narrows to one); rows are bucketed by the time of each usage event on the local calendar (`--utc` for UTC), so a session crossing midnight is split across both days; weeks start on Monday. Options: `--since` / `--until` (ISO date, `YYYY-MM-DD`, or relative windows such as `30d`), `--breakdown` (per-model sub-rows), `--by-project`, `--csv`, `--no-cache`; the global `--json` prints the full report. Defaults: 30 days, 12 weeks, 12 calendar months, 30 days
- `sidekick stats` points at `sidekick daily` when the history store is empty
- `sidekick import [--since <time>]` folds finished sessions from every detected provider (or the global `--provider`) into `historical-data.json`, the store behind `stats`, `today`, and the VS Code History tab, using the same importer and store mutation as the extension. Files already imported, sessions already persisted by the live monitor, and files modified in the last minute are skipped; session logs are read without holding the store lock and the summaries are applied in one short locked write that re-checks the on-disk store
- `sidekick statusline` writes `~/.config/sidekick/state.json` on every prompt (only when something changed) and the dashboard writes it on quota updates and billing-block ticks: a public, versioned (`schemaVersion: 1`) document with the active account, quota windows with freshness, context usage, session cost, and the active billing block, for tmux status bars, menu-bar apps, and scripts

### Changed

- Startup awaits bounded pricing-catalog hydration, so two runs of the same command price identically; a fresh cache is a local read and a refresh is capped by the catalog's 3 s timeout
- Every token total (`stats`, `today`, the dashboard session panel, `dump`, `report`) includes cache reads and writes and is labelled "Total (incl. cache)"; cost figures carry their provenance
- `sidekick today` looks up yesterday by local calendar day (the history store has always been keyed that way) and takes its peak-hours line from the shared schedule, so it agrees with `sidekick peak`
- `sidekick quota` shows the age of a cached snapshot and only colours it as a warning when it is older than five minutes; `quota history` reads providers in parallel
- The global `--json` flag applies to `dump` (same as `--format json`)
- Commands set `process.exitCode` instead of calling `process.exit(1)` on errors, so piped output is never truncated
- The status line no longer writes to the account registry on its hot path
- `sidekick quota`, `quota --all`, and `mcp get_quota_status` resolve quota through the shared `resolveQuota()` precedence (fresh persisted sample, then session logs, then the provider API, then an older sample), so a fresh status-line sample is never outranked by an older session-derived value and `--all` no longer forces Codex API-first; `--refresh` asks the API first for every provider, not only Codex
- Every quota table prints a `Source` row naming where the numbers came from (`cached status-line sample from … (3m ago)`, `local session logs`, `Anthropic usage API`, …); JSON output adds `resolution`, `capturedSource`, `freshness`, and `ageMs`
- `sidekick report` and the dashboard's report action read the session once through its provider reader and derive both the metrics and the transcript from those events, instead of replaying the session through a watcher and then parsing the file again; report metrics now come from the canonical event path (the same one `readSessionStats()` uses)
- Codex session discovery, listings, and the local quota scan use the shared capped walker, so the dashboard's session poll and `sidekick quota` no longer enumerate and re-read the whole rollout history on every call
- The dashboard detects new sessions by subscribing to the provider's session root (`fs.watch` with a 30 s catch-up poll) instead of walking the session corpus every 10 s; the followed session's own writes no longer trigger a lookup
- `DashboardState.getMetrics()` returns the same object until the next mutation, and the dashboard memoises panel items and detail rendering on that identity (plus each panel's `viewVersion`), so key presses, scrolling, and toasts no longer rebuild every panel
- Provider status polling is scoped to the active provider: status.claude.com for Claude Code, status.openai.com for Codex, nothing for OpenCode
- `sidekick dump --list` and the multi-provider session picker read the bounded async preview index; `--list` prints enumeration diagnostics to stderr and shows the "raise --limit" footer only when more sessions exist beyond the limit
- `sidekick stats` text mode: the Top Failing Tools block shows the last 7 and 30 days side by side with a trend arrow; `--json` output is unchanged

### Fixed

- `--offline` and `--output-file` given before the command are recognised by the command-token scan: `sidekick --offline stats` used to skip catalog hydration entirely and price from the static table, and `sidekick --offline statusline` fell off the fast path
- `--output-file` writes plain text: chalk's colour level is reset when the redirect is installed, unless `FORCE_COLOR` is set
- The dashboard's `state.json` keys quota by the sample's `providerId` when one is stamped

## [0.25.0] - 2026-08-18

### Changed

- The CLI advances in lockstep with `sidekick-shared` 0.25.0 and retains its existing commands and synchronous compatibility surface

## [0.24.5] - 2026-08-18

### Added

- `sidekick history` lists recent Codex user prompts across every workspace from `~/.codex/history.jsonl`, newest first, as an AGE / SESSION / PROMPT table sized to the terminal. `--limit <n>` bounds the count (default 20) and the underlying tail read scales with the limit, so large limits are not silently truncated. `--path <id-or-prefix>` resolves a full session id or unique prefix to its rollout transcript path — `less "$(sidekick history --path 0198a3c2)"` — and the global `--json` emits full ids and ISO timestamps. Codex-only for now; not to be confused with `sidekick quota history`
- `sidekick dump --list` gains `--limit <n>` (default 50). The listing and the interactive session picker both read the shared session-preview index, which stats first and content-reads only the sessions actually shown — listing a project with a large session history no longer reads every file

### Changed

- `dump --list` prints provider-canonical session ids — for Codex, the bare session UUID rather than the `rollout-…` file basename. The listed id now round-trips into `dump --session <id>` (the old basename never matched exact or prefix); scripts parsing `--list --json` should expect the new `id` form

## [0.24.4] - 2026-07-25

### Fixed

- The dashboard loaded persisted project data exactly once at startup and never again, so tasks, notes, decisions, and plans written by the VS Code extension or a second terminal never appeared until the dashboard was restarted
- Load and watcher failures were swallowed into empty catch blocks. A failed load was replaced with an all-zero object and both watcher error handlers were empty, producing a dashboard indistinguishable from a genuinely quiet project
- `sidekick dashboard` without a TTY rendered Ink's "Raw mode is not supported" panel into the middle of a partial frame and exited 0, so callers read the failure as success. It now fails with a message naming which stream is not a TTY, suggests a command that works when piped, and exits 1
- Mouse tracking escape sequences were written to stdout with no TTY check, polluting redirected output
- A bare `sidekick` printed full help to stderr with exit 1, breaking `sidekick | less` and any script checking the exit code. It now writes to stdout and exits 0
- `sidekick --help` and `sidekick --version` made a network request and created `~/.config/sidekick/accounts/` before printing anything, because the startup side effects ran at module scope
- `sidekick --no-color` was rejected as an unknown option, even though chalk already honored it, `NO_COLOR`, and a non-TTY stdout
- Printing help for a bare invocation ran before Commander parsed the argv, which skipped its validation too: `sidekick --provider bogus` and `sidekick --project` (missing its value) exited 0 with help instead of reporting the error. Help for a bare or flag-only invocation is now a root action handler, so `sidekick | less` still works without disarming the option checks, and `sidekick bogus` still reports an unknown command
- Switching to a pending session was impossible from the Plans panel: it bound `s` with no condition, so the panel's handler fired whenever an item was selected, which on Plans is always. The Sessions panel shadowed the global session filter on its Mind Map tab the same way
- When the item list shrank under the cursor — live event churn, or typing into the filter — the detail tab and scroll position jumped back to the top of the first tab
- The detail tab bar could highlight a tab whose content was not being rendered
- The detail pane could render empty beneath a "▲ (N more)" indicator. The scroll offset survives a list shrinking under the cursor, so it can outlive the content it was measured against; it is now clamped to whatever content it lands on
- On the splash screen, panel digits 1 and 2 did nothing while 3 through 8 entered the dashboard
- Only the newest toast was rendered, so a quota alert landing next to a context compaction showed one message and silently dropped the other
- `parseBlessedTags.test.tsx` had never run: the vitest include glob was `*.test.ts`, which does not match `.test.tsx`. That is 15 tests covering the tag parser every rendered string flows through
- `vitest.config.ts` declared `define` nested under `test`, where Vitest ignores it, so the `__CLI_VERSION__` injection its comment describes was inert and the next test importing `cli.ts` or `StatusBar.tsx` would have failed on a `ReferenceError`
- `sidekick extract -i --json` silently ignored `--json`; it is now rejected, and `extract -i` degrades to plain output when not attached to a terminal

### Added

- `R` refreshes persisted project data on demand, and data auto-refreshes every 15 seconds. The refresh is gated by a content fingerprint, so an unchanged project schedules no re-render at all. Plan progress is part of that fingerprint: a plan record is replaced in place and keeps its `createdAt` with no `completedAt` while it runs, so a timestamp-only signature could not see steps advancing and `R` would report "Project data is up to date" against a stale Plans panel
- A status-bar badge for data health, covering load failures, watcher errors, in-flight refreshes, and staleness. A watcher error expires from the badge 60 seconds after the last failure, matching the watcher's own treatment of these errors as recoverable — it closes the handle and degrades to catch-up polling — so one transient hiccup cannot latch the badge for the life of the process and hide the staleness signal behind it
- Toasts stack up to three
- `R`, `p`, and `s` are listed in the help overlay; `p` and `s` were previously documented only in the README

### Changed

- The Plans panel's source filter moved from `s` to `S`, and the Sessions panel's mind-map node filter from `f` to `F`, so the reserved global session-switch and session-filter keys work from every panel
- The pricing cache follows `SIDEKICK_CONFIG_DIR` rather than a hardcoded `~/.config/sidekick`

### Removed

- The dead ANSI mind-map renderer and its helpers, and the unused `getRandomPhraseColored()`

## [0.24.3] - 2026-07-24

### Fixed

- Dashboard costs for Claude Sonnet 5 ran 50% high, billed at $3/$15 instead of its actual $2/$10. Sonnet 5 is the `balanced` tier for the Claude API and OpenCode providers, so this shifted most totals shown before the pricing catalog was fetched
- Dashboard costs for GPT-5.6 Luna ran about 5× high until the pricing catalog was fetched, because Luna had no rate of its own and fell back to GPT-5.6 Sol's $5/$30 rather than its published $1/$6. GPT-5.5 Pro, GPT-5.4 Pro, and GPT-5.4 Nano shared the cause and are corrected too
- Twelve more models drew their cost from a similar model's rate. Mini and nano tiers read far too expensive (GPT-5 Nano 25× high, GPT-4.1 Nano 20×) and pro tiers far too cheap (GPT-5 Pro, GPT-5.2 Pro, o1-pro, o3-pro, and o3-deep-research all showed their base model's rate). GPT-5.3 Codex and o1-mini were on outdated rates
- GPT-5.6 Luna sizes its context gauge from an explicit 1,050,000-token window, still superseded by the window Codex reports for your tier

## [0.24.2] - 2026-07-24

### Added

- Context windows previously reported by a provider are loaded at startup and applied to historical views, so a Codex session shows the window its account tier actually gets rather than the model's published maximum. Local read, offline-safe, non-blocking
- Context windows also hydrate from the LiteLLM catalog, so newly released models size correctly without a CLI update

### Fixed

- The context gauge read roughly eight times fuller than reality on Claude Sonnet 4.7, which resolved to a 128K window against its real 1M. Sonnet 4 was affected by the same cause

## [0.24.1] - 2026-07-22

### Changed

- Session reads inherit the shared transcript provenance surface: entrypoint, meta/sidechain flags, original roles, cwd, and git branch flow through canonical transcripts

## [0.24.0] - 2026-07-22

### Changed

- Session reads inherit the shared discriminated event contract, normalized usage pricing, canonical transcripts, and isolated observed-session collection surface
- A provider-reported $0 session cost now displays as $0 rather than a catalog estimate

## [0.23.1] - 2026-07-21

### Security

- Clipboard and URL-opening helpers spawn platform tools with argument arrays instead of interpolated shell strings

### Fixed

- **2026-07 review backlog (CLI portion)**: quota-failure text wraps instead of rendering one character per line, the `today` date filter includes today in UTC-negative timezones, mouse clicks land on the clicked row, and configured model IDs reach the inference clients instead of being squashed to `haiku`
- Shared observed-session reads tolerate message-less summary/bookkeeping rows and retain unresolved top-level tool requests with stable fallback IDs

### Changed

- `sidekick quota` now exits non-zero when a requested provider's quota is unavailable (including `--all` and `--json` failure payloads), so scripts can detect failures
- The deprecated `quota --tier` flag (part of the removed z.ai observed-traffic estimator) is no longer accepted

## [0.23.0] - 2026-07-18

### Added

- **`sidekick statusline`** renders a warm, cache-only account/quota/burn footer without account bootstrap, pricing hydration, or quota network access
- **Quick capture** with `tasks add`, `tasks done`, `note add`, and `decision add`, using the shared atomic merge writers
- **`sidekick doctor` and `sidekick today`** provide cross-provider health diagnostics and a cache-only daily brief
- **`sidekick mcp`** exposes seven read-only facts tools for quota, burn rate, context pressure, tasks, decisions, notes, and composed project context over stdio MCP
- **Generic handoff deep links** through `handoff open --url-template`, with identifier-only placeholders and a no-open mode
- Failure-history, quality trend, code-impact, per-model churn/cost, and compaction-ledger summaries in terminal views

### Changed

- The Plans pipeline is active again: live plans persist to the shared plan store and carry per-step time, token, tool, and cost analytics into the dashboard
- Static readers use canonical symlink-aware project identity, including legacy-store fallback

## [0.22.0] - 2026-07-02

### Added

- **Date filter mode now actually filters by date**: The dashboard's `[D]ate` filter previously fell through to plain substring matching. It now parses `today`, `yesterday`, relative windows (`12h`, `2d`, `1w`), ISO days (`YYYY-MM-DD`), and `>`/`<` prefixes (`<2d` = older than two days); unparseable expressions show the red filter error while leaving the list unfiltered, and the overlay shows a grammar hint while empty
- **Mouse-capture toggle**: Press `M` in the dashboard (works on the splash screen too) or launch with `--no-mouse` to disable mouse tracking so terminal click-drag text selection and copy work again. The status bar shows `MOUSE OFF` while disabled; the interactive toggle persists to `cli-config.json`, the flag is per-run
- **Scrollable help overlay**: `?` help now windows its content with `j`/`k` scrolling and ▲/▼ indicators, so nothing is clipped on short terminals
- **Examples in `--help`**: The root command plus `quota`, `extract`, and `dump` append real invocation examples showcasing `quota --all`, `quota history`, `extract -i`, `dump --list`, and the global `--json` flag
- **Strict option validation**: `--provider` (root, `quota`, `quota history`, `peak`), `report --theme`, `tasks --status`, and `quota --tier` now reject unknown values at parse time with the allowed choices, instead of silently coercing typos to a default. `quota history` keeps its legacy `claude-code`/`z.ai` aliases
- **Confirmation before `account --remove`**: Both the Claude and Codex remove paths now print the resolved account and require an interactive y/N answer (default No). `-y`/`--yes` (or `--force`) skips the prompt; `--json` and non-TTY contexts require the flag and exit 1 otherwise — **unattended automation that removes accounts must add `--yes`**

### Fixed

- **`q` is typable in the filter box**: The quit key no longer swallows `q` while the filter overlay is open, so queries like `query` or `sqlite` work; `q` still closes the help/changelog/context-menu overlays and quits the dashboard otherwise
- **Panel keybindings are reachable**: Panel-declared bindings now win over the shadowable global keys while their condition holds — the Sessions panel's Mind Map `f` (filter nodes) binding works when the Mind Map tab is active, falling back to the global session filter elsewhere. Reserved keys (`q ? / M j k g G h` and digits) can never be shadowed by a panel
- **Overlays track terminal resize**: Filter, toast, context-menu, and changelog overlays reposition on resize and clamp their widths to narrow terminals; the splash `jump` hint reflects the real panel count instead of `1-5`; the Sessions summary tasks line no longer renders as `3/ completed`
- **Detail pane wraps to the actual layout**: Word-wrap now derives from the live side-panel width (narrow/normal/wide-side/expanded) instead of assuming the default 26-column panel, fixing under-/over-wrapping in three of the four layout modes
- **Overlay scroll clamps to content**: The `?` help and `V` changelog overlays no longer accumulate scroll past their last line — over-scrolling then reversing responds immediately, and the changelog overlay no longer shows a blank box when scrolled past the end

### Changed

- **Ctrl+C always quits the dashboard**, even while an overlay is open (previously it only closed the overlay)
- **`V` (changelog) and `r` (report) are inactive on the splash screen**; `q`, `?`, `M`, and panel digits still work there

## [0.21.6] - 2026-07-02

### Added

- **Codex reset credits in `sidekick quota`**: When Codex quota is fetched from the API (`--refresh`, or the API-first `--all` view), the Rate Limits output now includes a `Reset Credits: N available` line plus a per-credit `Expires` row (expiry timestamp and title) for each available reset grant

### Changed

- **Bundled `sidekick-shared` 0.21.6**: Picks up `fetchCodexResetCreditsFromApi()` and the reset-credits snapshot on Codex quota state

## [0.21.5] - 2026-06-30

### Fixed

- **`sidekick quota --all` no longer shows Codex at 0%**: Codex emits multiple rate-limit families per session (the aggregate plan quota plus per-model families like `codex_bengalfox`). A per-model family at 0% with a later reset window could mask the real plan quota in the local-data path; the aggregate family is now always preferred, so `--all` matches `--provider codex --refresh`. `quota --all` also fetches Codex API-first (with automatic local fallback), matching the live Claude/z.ai legs; the single-provider `quota --provider codex` stays local-by-default (live via `--refresh`)

### Changed

- **Bundled `sidekick-shared` 0.21.5**: Picks up the aggregate Codex rate-limit selection

## [0.21.4] - 2026-06-30

### Fixed

- **`sidekick quota` shows the logged-in account**: The account line now reflects the currently logged-in Claude/Codex account even after a native `claude /login` or `codex login`, instead of the stale saved registry pointer. The live Codex account is resolved once per invocation and reused across the fetch and the printed output

### Changed

- **Bundled `sidekick-shared` 0.21.4**: Picks up the live-first active-account resolvers

## [0.21.3] - 2026-06-23

### Changed

- **`sidekick quota` projects every provider**: Quota output is now rendered as a unified table with aligned `now` / `projected` / `resets` columns, and projected end-of-window utilization is shown for **all** providers (Claude, Codex, z.ai) — previously only Claude displayed a projection. A `—` placeholder appears when a projection is unavailable, and utilization bars are clamped to 0–100% so over-limit projections render cleanly. `sidekick quota --all` uses the same table for each provider section
- **Bundled `sidekick-shared` 0.21.3**: Picks up the quota projection helpers and the bounded synchronous CLI probes

### Security

- **npm audit**: Bumped `esbuild` to `^0.28.1` and `vitest` to `^4.1.9` to clear reported dev-dependency advisories

## [0.21.2] - 2026-06-22

### Changed

- **`sidekick quota --provider zai`** now renders authoritative z.ai plan utilization from z.ai's quota API (5-Hour / Weekly windows with real reset times) instead of estimating from observed OpenCode traffic, falling back to a cached snapshot when the API is unavailable. `sidekick quota --all` and `sidekick quota history --provider zai` use the same authoritative source
- **`--tier lite|pro|max|auto`** is deprecated and no longer affects the displayed utilization

## [0.21.1] - 2026-06-21

### Added

- **z.ai Coding Plan quota**: `sidekick quota --provider zai` derives and renders z.ai plan utilization from OpenCode traffic already on disk (5-Hour / Weekly windows with per-tier prompt budgets). `--tier lite|pro|max|auto` overrides the assumed plan tier (default `auto`). `sidekick quota --provider opencode` now auto-routes to z.ai quota when z.ai traffic is detected. `sidekick quota --all` includes the z.ai section when active
- **z.ai quota history heatmap**: `sidekick quota history --provider zai` renders a 13-week z.ai utilization heatmap for the current workspace, alongside the existing Claude and Codex heatmaps (now also in `--all`)

### Changed

- **Bundled `sidekick-shared` 0.21.1**: Picks up z.ai quota derivation and the OpenCode data directory resolution fix.

### Limitations

- z.ai quota is **estimated, not authoritative** — it reflects only the OpenCode traffic Sidekick observed on this machine/workspace (z.ai exposes no usage API) compared against provisional per-tier prompt budgets. z.ai is observed-only (no z.ai inference provider) and has no account management yet; with `--tier auto`, the tier is under-detected early in a cycle (use an explicit `--tier`); reset times are approximate unless a rate-limit error is trapped.

## [0.21.0] - 2026-06-21

### Added

- **Account login**: `sidekick account --login` starts the provider-isolated login flow for Claude Max or Codex and saves the authenticated profile without disturbing the active account until finalization
- **All-provider account view**: `sidekick account --provider all` lists Claude and Codex saved accounts together, including active state. JSON output returns provider-keyed account arrays and active ids
- **Terminal account helpers**: `sidekick account --launcher <name>` creates opt-in launchers for the selected account, and `--auto-switch <pct|off>` persists the CLI auto-switch threshold preference
- **Multi-provider quota output**: `sidekick quota --all` shows Claude and Codex quota state together — each provider degrades independently, so one provider's quota still prints even when the other is unavailable; `--all --json` emits a provider-keyed payload for automation

### Changed

- **Bundled `sidekick-shared` 0.21.0**: Picks up Account Management 2.0 acquisition, switching, terminal sync, quota auto-switch, and account schema exports.

## [0.20.0] - 2026-06-17

### Added

- **`sidekick extract`**: New one-shot command for pulling actionable assets out of recent Claude Code and Codex chats for exactly the current cwd. It extracts URLs, filesystem-validated file paths, commands the agent suggested for the user to run, and plan-mode plans. Output is grouped and colored by default, labels each item with its source agent, validates invalid `--type` and `--limit` values, preserves `inChat` and per-item provenance in `--json`, and offers `-i/--interactive` for a picker that opens URLs or copies selected paths, commands, and plans. `--provider claude-code` and `--provider codex` scope extraction to one agent; OpenCode is reported as unsupported for now

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing this feature in [#17](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/17), adapted from his MIT-licensed [`trawl`](https://github.com/B33pBeeps/trawl) project.

## [0.19.3] - 2026-06-17

### Changed

- **Bundled `sidekick-shared` projection contract**: The shared assistant-turn projection now exposes a v2 `timeline` array for interleaved reasoning, narration, and tool groups. This is a shared-library contract update for downstream consumers and does not change CLI behavior by itself

## [0.19.2] - 2026-06-15

### Changed

- **Bundled `sidekick-shared` 0.19.2**: The shared library gains a browser-safe assistant-turn projection module (`segmentAssistantTurn()`, `assistantTurnEventsFromSessionEvents()`, and mirrored Zod schemas) that segments an assistant turn into a compact Process + Answer shape, with Claude `Task` subagent refs surfaced without leaking prompt text — internal additions that don't change CLI behavior

## [0.19.1] - 2026-06-09

### Changed

- **Bundled `sidekick-shared` 0.19.1**: Model-ID pricing and context-window lookups (behind the dashboard's cost and context gauges) now tolerate padded or mixed-case IDs. The shared library also gains Zod boundary schemas, an `extractSessionEvents()` progress-unwrapping helper, and a `/schemas` subpath export for downstream consumers — internal additions that don't change CLI behavior

## [0.19.0] - 2026-06-09

### Added

- **Claude Opus 4.8 & Fable 5 support**: The dashboard's context-window gauge and cost estimates recognize `claude-opus-4-8` and `claude-fable-5` (both 1M-token context; Opus 4.8: $5/$25 per MTok, Fable 5: $10/$50 per MTok) via the shared model catalog

### Changed

- **Codex account switching now swaps `~/.codex/auth.json`**: `sidekick account --provider codex --switch-to <id>` (and `--add`) activates the account by atomically swapping its backed-up credentials into the system `~/.codex/` home, mirroring the Claude switch pattern — codex terminals outside Sidekick pick up the switch. Profile directories become pure credential backups, with a one-time startup migration for installs created under the old `CODEX_HOME`-redirection model. The command surfaces swap warnings on add, switch, and remove: a running codex process that needs restarting, stale credentials, or OS-keyring credential storage that Sidekick cannot swap

### Fixed

- **Opus 4.6/4.7 cost over-estimation**: Dashed model IDs fell back to the Opus 4.0 pricing tier ($15/$75 instead of $5/$25), inflating estimated costs 3×
- **Haiku 4.5 unpriced under dashed IDs**: Costs for `claude-haiku-4-5-*` sessions could render as "—" because no dashed static pricing key existed

## [0.18.5] - 2026-06-04

### Changed

- **Consistent Codex transcripts**: `sidekick dashboard` and `sidekick report` now parse Codex sessions via `parseTranscriptFromEvents()`, matching the canonical `SessionEvent` pipeline used by the other providers
- **Bundled `sidekick-shared` 0.18.5**: Picks up the new session context evidence snapshot API (`buildSessionContextSnapshot`, `readSessionContextSnapshot`, `SessionContextSnapshot` and related types) and the Codex session evidence gap closures — `system` audit events, normalized `token_count` rate limits, per-file `apply_patch` expansion, tool-emission dedupe, MCP server attribution, and the new `ProviderReaderSessionWatcher`

## [0.18.4] - 2026-05-27

### Added

- **`sidekick peak --provider <id>`**: New flag gates peak-hours output on the session provider. When the resolved provider is not `claude-code`, the command prints a "not applicable" message instead of calling the upstream endpoint

### Changed

- **Bundled `sidekick-shared` 0.18.4**: Picks up `scopePeakHoursToSessionProvider()`, `isClaudeCodeSessionProvider()`, `createPeakHoursNotApplicableState()` for peak-hours scoping, the improved Codex quota snapshot selection logic (`isPreferredQuotaHit`, `findAccountRolloutFiles`, `shouldKeepExistingSnapshot`), and the `notApplicable` field on `PeakHoursState`

## [0.18.3] - 2026-05-19

### Added

- **`sidekick quota history`**: New subcommand that renders a 13-week GitHub-contributions-style heatmap of quota utilization for the current workspace. Flags: `--weeks <n>` (1-26, default 13), `--provider claude|codex` (default both), `--workspace <path>` (default cwd). Bucketed glyphs (`· ░ ▒ ▓ █`) are color-coded by utilization band (≤0 / <25 / <50 / <75 / ≥75), with per-provider rows and a peak / avg / unavailable-days / samples footer. Days that hit `available: false` render as a red `×`. With `--json`, emits a `{ workspaceId, weeks, providers: { claude?, codex? }, generatedAt }` payload — the same shape consumed by the VS Code dashboard

### Changed

- **Bundled `sidekick-shared` 0.18.3**: Picks up the new per-workspace quota history surface (`appendQuotaHistorySample`, `readQuotaHistoryRange`, `readQuotaHistoryDailyBuckets`, `pruneQuotaHistory`, `getWorkspaceIdFromPath`) and the optional `workspaceId` / `appendHistorySample` hooks on `CodexQuotaWatcher`

## [0.18.2] - 2026-05-19

### Added

- **`sidekick quota --refresh`**: New flag on the `quota` command that, for Codex, explicitly refreshes from the ChatGPT usage API before falling back to local rollout data and cached snapshots. Without the flag, the Codex quota path stays fully local and makes no upstream network call

### Changed

- **Codex quota is local-only by default**: `sidekick quota --provider codex` now delegates to the new `resolveCodexQuota` orchestrator in `sidekick-shared`. It checks the current workspace's most recent rollout, then recent account-level rollouts under `CODEX_HOME/sessions`, then the active account's cached snapshot — no upstream network call unless `--refresh` is passed. Failure output continues to include structured `failureKind` / `httpStatus` / `retryAfterMs` fields under `--json`
- **Bundled `sidekick-shared` 0.18.2**: Picks up the new Codex quota orchestrator (`resolveCodexQuota`, `resolveCodexQuotaFromLocalSources`, `readLatestCodexQuotaFromRollouts`, `fetchCodexQuotaFromApi`), the relaxed `CodexRateLimits` shape (nullable `resets_at` / `window_minutes`), the rate-limit-only `token_count` event emission in `JsonlSessionWatcher`, and `state_N.sqlite` discovery in `CodexDatabase` + provider auto-detect

## [0.18.1] - 2026-05-08

### Changed

- **Shared dashboard formatting**: terminal dashboard `fmtNum()` and `formatDuration()` now delegate to `formatTokenCount()` and `formatDurationMs()` from `sidekick-shared`, keeping the existing CLI surface (uppercase `K`/`M` suffix, compact `1m5s` style) while removing forked rounding logic

## [0.18.0] - 2026-05-08

### Changed

- **Bundled `sidekick-shared` 0.18.0**: Picks up the new provider-aware quota orchestration surface — `MultiProviderQuotaService`, `CodexQuotaWatcher`, `getActiveAccountStatus()`, `extractToolCall()`, cost-provenance helpers (`calculateCostWithProvenance`, `mergeCostSources`), and model display helpers (`shortModelName`, `getModelDisplayInfo`, `compareModelIds`, `sortModelIds`). `parseModelId()` also now recognizes legacy Claude IDs such as `claude-3-opus-20240229` and `claude-3-5-sonnet-20241022`
- **No CLI runtime changes**: This release ships the shared library upgrade for downstream tooling alignment; `sidekick quota`, `sidekick status`, and the live dashboard keep using the existing polling path. Wiring the new orchestrator into the CLI will land in a follow-up release

## [0.17.7] - 2026-04-28

### Fixed

- **Quota snapshot write race**: Updated the bundled `sidekick-shared` snapshot writer so concurrent `sidekick quota` / Codex session updates no longer collide on `quota-snapshots.json.tmp` or throw `ENOENT`. Failed writes now also clean up their partial temp files instead of leaving orphans in `~/.config/sidekick/`

## [0.17.6] - 2026-04-19

### Added

- **`sidekick peak` command**: One-shot check for Claude's current peak-hours state — weekdays 13:00–19:00 UTC, when session limits drain faster on Free/Pro/Max/Team subscriptions. Prints a color-coded status block with a countdown to the next transition. Data comes from the public `promoclock.co/api/status` endpoint (third-party, unaffiliated with Anthropic) with a graceful fallback when unreachable. `--json` emits the full raw state
- **Peak-hours block in `sidekick status`**: When the active provider is `claude-code`, the Claude + OpenAI health blocks are now followed by a **Claude Peak Hours** block (off-peak or in-peak, with countdown). Gated on the provider so OpenCode / Codex users don't trigger an unnecessary third-party fetch. `--json` output includes the new `peak` field
- **Peak-hours summary in `sidekick quota`**: Claude subscription quota output now shows a **Peak** line under the 5-hour / 7-day bars — green dot off-peak, orange dot during an active peak, with a countdown to the next transition. `--json` output includes the new `peak` field

## [0.17.5] - 2026-04-18

### Added

- **Default account bootstrap at CLI startup**: The CLI now calls `ensureDefaultAccounts()` from `sidekick-shared` at module load and awaits the result inside a Commander `preAction` hook, so the first real subcommand blocks briefly on the bootstrap while `--version` and `--help` stay instant. When a system Claude Code or Codex credential exists and no saved account is active for that provider yet, the CLI registers it as "Default" — `sidekick quota`, `sidekick account`, and `sidekick stats` now reflect the active account on first run without requiring an explicit `sidekick account --add` first. Idempotent, never overwrites manually saved accounts, and all errors are swallowed so startup is never blocked

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing this feature in [#16](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/16).

## [0.17.4] - 2026-04-17

### Changed

- **Pricing hydration import migrated to `sidekick-shared/node`**: `cli.ts` now imports `hydratePricingCatalog` from the new Node-only subpath and keeps `detectProvider` on the package root. Runtime behavior is unchanged; the split makes the CLI's import surface self-documenting (hydration is explicitly a Node API) and aligns the CLI with the shared library's new versioned public API contract

## [0.17.3] - 2026-04-17

### Changed

- **Version sync with the VS Code extension**: Republished to keep CLI, extension, and shared-library versions aligned after a cosmetic changelog fix in 0.17.3. No CLI code changes — functionally identical to 0.17.2

## [0.17.2] - 2026-04-17

### Added

- **LiteLLM pricing hydration on startup**: The CLI now fetches the LiteLLM pricing catalog on startup and caches to `~/.config/sidekick/pricing-catalog.json` with a 24-hour TTL, 3s timeout, and stale-cache fallback — new model prices are picked up without a CLI upgrade
- **Expanded pricing coverage**: GPT-4o, GPT-4.1, GPT-5.x, o1, o3, and o3-mini families are now priced alongside the existing Claude entries
- **Real-dollar Codex / Claude Code costs**: `EventAggregator` computes cost from the pricing table when the session provider doesn't report one, so `sidekick` live dashboards now show actual dollars for Codex and Claude Code sessions
- **`stats` footer lists unpriced models**: `sidekick stats` prints any models encountered with no pricing entry so missing coverage is visible

### Fixed

- **Context-gauge % wrong for Opus 4.7 (1M) and other new models**: The dashboard's context gauge was dividing by 200K for Claude Opus 4.7 (native 1M), inflating the displayed %. The shared model → context-window map now includes Opus/Sonnet 4.7 (1M), GPT-5.4 (1.05M), GPT-5.3-Codex (400K), and GPT-5.3-Codex-Spark (128K). Claude Code's `[1m]` suffix is now also honored as an explicit 1M marker
- **Silent Sonnet-priced fallback for unknown models**: Codex, GPT-5.x, and o-series rows were being rendered at Sonnet rates. Unknown-model rows now render as `—` in yellow instead of inventing a dollar figure

### Changed

- **`historical-data.json` schema v2**: reads `priced` flag and `unpricedModelIds` from records written by the latest VS Code extension; v1 records still read correctly

## [0.17.1] - 2026-04-13

### Fixed

- **Codex multi-home session discovery**: Provider detection now scans all candidate Codex home directories, fixing missed sessions when the managed profile home is empty but the system `~/.codex/` has activity

## [0.17.0] - 2026-04-13

### Added

- **Multi-provider account management**: `sidekick account` now supports `--provider codex` for Codex profile management alongside Claude Code accounts
- **Codex account lifecycle**: `--add` prepares a profile and spawns `codex login`; `--switch-to` and `--remove` accept email, label, or profile ID
- **Quota snapshot fallback**: `sidekick quota` for Codex shows cached rate-limit snapshots when no active session exists, with "cached from" timestamp

### Fixed

- **Email normalization**: Claude account lookup normalizes email case for reliable matching

## [0.16.1] - 2026-03-27

### Fixed

- **Dashboard provider status scoping**: The TUI now shows degraded-service notices only for the monitored provider — Claude for Claude Code sessions, OpenAI for Codex sessions, and no status banner for OpenCode

## [0.16.0] - 2026-03-23

### Changed

- **Consistent cost formatting**: All cost displays (`stats`, `context`, Sessions panel, narrative prompt) now use shared `formatCost()` with intelligent decimal precision (4 places for < $0.01, 2 otherwise)
- **QuotaService**: Rewritten to wrap shared `QuotaPoller` with exponential backoff instead of manual polling loop
- **modelContext**: Now re-exports `getModelInfo` from shared library alongside `getContextWindowSize`

## [0.15.2] - 2026-03-18

### Fixed

- **CLI help descriptions**: Updated `quota` and `status` command descriptions to reflect provider-aware behavior
- **`sidekick quota --provider`**: Added local `--provider` option so `sidekick quota --provider codex` works naturally

## [0.15.0] - 2026-03-18

### Added

- **OpenAI status page monitoring**: CLI dashboard now shows OpenAI API status alongside Claude API status
- **Codex rate limits in dashboard**: Sessions panel displays Codex rate-limit data with "Rate Limits" header instead of "Quota"
- **Provider-aware `sidekick quota` command**: Detects active provider and shows Codex rate limits, Claude subscription quota, or an informational message for OpenCode

### Fixed

- **QuotaService polling for Codex**: Dashboard no longer starts Claude OAuth quota polling when the active provider is Codex

## [0.14.2] - 2026-03-16

### Fixed

- **Quota polling interval**: Reduced quota refresh from every 30 seconds to every 5 minutes to avoid unnecessary API calls
- **SessionsPanel `detailWidth()` call**: Removed unused parameter from `detailWidth()` in the Sessions panel quota rendering

## [0.14.1] - 2026-03-14

### Fixed

- **Per-model context window sizes**: Dashboard context gauge now shows correct utilization for Claude Opus 4.6 (1M context) and other models with non-200K windows

### Changed

- **Shared model context lookup**: CLI dashboard now uses the centralized `getModelContextWindowSize()` from `sidekick-shared` instead of a local duplicate map

## [0.14.0] - 2026-03-12

### Added

- **`sidekick account` Command**: Manage Claude Code accounts from the terminal — list saved accounts, add the current account with an optional label, switch to the next or a specific account, and remove accounts. Supports `--json` output for scripting
- **Quota Account Label**: `sidekick quota` now shows the active account email and label above the quota bars when multi-account is enabled
- **macOS Keychain Support**: `sidekick account` and `sidekick quota` now read and write credentials via the system Keychain on macOS, fixing account switching and quota checks on Mac

## [0.13.8] - 2026-03-12

### Changed

- **Structured quota failure output**: `sidekick quota` now renders consistent auth, rate-limit, server, network, and unexpected-failure copy from shared quota failure descriptors while preserving `--json` machine-readable output
- **Dashboard unavailable quota rendering**: The Sessions panel now shows Claude Code quota failures inline instead of hiding the quota section whenever subscription data is unavailable
- **Quota transition toasts**: The Ink dashboard now fires low-noise toast notifications only when Claude Code quota failure state changes, avoiding repeated alerts every polling interval

## [0.13.7] - 2026-03-11

### Changed

- **npm README sync**: Updated the published CLI package README to reflect current OpenCode monitoring behavior, platform-specific data directories, and the `sqlite3` runtime requirement
- **README badge cleanup**: Removed the Ask DeepWiki badge from the published CLI package README; the repo root README still keeps it

## [0.13.6] - 2026-03-11

### Changed

- **Refreshed CLI Dashboard Wordmark**: Updated the dashboard wordmark/header styling for a cleaner splash and dashboard identity

### Fixed

- **OpenCode dashboard startup**: OpenCode DB-backed session discovery now resolves projects by worktree, sandboxes, and session directory instead of quietly behaving like no session exists
- **OpenCode runtime notices**: The CLI now prints an OpenCode-only actionable notice when `opencode.db` exists but `sqlite3` is missing, blocked, or otherwise unusable in the current shell environment

## [0.13.5] - 2026-03-10

### Added

- **`sidekick status` Command**: One-shot Claude API status check with color-coded text output and `--json` mode
- **Dashboard Status Banner**: Status bar shows a colored `● API minor/major/critical` indicator when Claude is degraded; Sessions panel Summary tab shows an "API Status" section with affected components and active incident details. Polls every 60s

## [0.13.4] - 2026-03-08

### Fixed

- **Onboarding Phrase Spam**: Splash screen and detail pane motivational phrases memoized — no longer flicker every render tick (fixes [#13](https://github.com/cesarandreslopez/sidekick-agent-hub/issues/13))

### Changed

- **Simplified Logo**: Replaced 6-line ASCII robot art with compact text header in splash, help, and changelog overlays
- **Removed Dead Code**: Removed unused `getSplashContent()` and `HELP_HEADER` exports from branding module

## [0.13.3] - 2026-03-04

_No CLI-specific changes in this release._

## [0.13.2] - 2026-03-04

_No CLI-specific changes in this release._

## [0.13.1] - 2026-03-04

### Added

- **`sidekick quota` Command**: One-shot subscription quota check showing 5-hour and 7-day utilization with color-coded progress bars and reset countdowns — supports `--json` for machine-readable output
- **Quota Projections**: Elapsed-time projections shown in `sidekick quota` output and TUI dashboard quota section — displays projected end-of-window utilization next to current value (e.g., `40% → 100%`), included in `--json` output as `projectedFiveHour` / `projectedSevenDay`

## [0.13.0] - 2026-03-03

_No CLI-specific changes in this release._

## [0.12.10] - 2026-03-01

### Added

- **Events Panel** (key 7): Scrollable live event stream with colored type badges (`[USR]`, `[AST]`, `[TOOL]`, `[RES]`), timestamps, and keyword-highlighted summaries; detail tabs for full event JSON and surrounding context
- **Charts Panel** (key 8): Tool frequency horizontal bars, event type distribution, 60-minute activity heatmap using `░▒▓█` intensity characters, and pattern analysis with frequency bars and template text
- **Multi-Mode Filter**: `/` filter overlay now supports four modes — substring, fuzzy, regex, and date range — Tab cycles modes, regex mode shows red validation errors
- **Search Term Highlighting**: Active filter terms highlighted in blue within side list items
- **Timeline Keyword Coloring**: Event summaries in the Sessions panel Timeline tab now use semantic keyword coloring — errors red, success green, tool names cyan, file paths magenta

### Removed

- **Search Panel**: Removed redundant Search panel (previously key 7) — the `/` filter with multi-mode support serves the same purpose

## [0.12.9] - 2026-02-28

### Added

- **Standalone Data Commands**: `sidekick tasks`, `sidekick decisions`, `sidekick notes`, `sidekick stats`, `sidekick handoff` for accessing project data without launching the TUI
- **`sidekick search <query>`**: Cross-session full-text search from the terminal
- **`sidekick context`**: Composite output of tasks, decisions, notes, and handoff for piping into other tools
- **`--list` flag on `sidekick dump`**: Discover available session IDs before requiring `--session <id>`
- **Search Panel**: Search panel (panel 7) wired into the TUI dashboard

### Changed

- **`taskMerger` utility**: Duplicate `mergeTasks` logic extracted into shared `taskMerger` utility
- **Model constants**: Hardcoded model IDs extracted to named constants

### Fixed

- **`convention` icon**: Notes panel icon replaced with valid `tip` type
- **Linux clipboard**: Now supports Wayland (`wl-copy`) and `xsel` fallbacks, with error messages instead of silent failure
- **`provider.dispose()`**: Added to `dump` and `report` commands (prevents SQLite connection leaks)

## [0.12.8] - 2026-02-28

### Changed

- **Dashboard UI/UX Polish**: Visual overhaul for better hierarchy, consistency, and readability
  - Splash screen and help overlay now display the robot ASCII logo
  - Toast notifications show severity icons (✘ error, ⚠ warning, ● info) with inner padding
  - Focused pane uses double-border for clear focus indication
  - Section dividers (`── Title ────`) replace bare bold headers in summary, agents, and context attribution
  - Tab bar: active tab underlined in magenta, inactive tabs dimmed, bracket syntax removed
  - Status bar: segmented layout with `│` separators; keys bold, labels dim
  - Summary metrics condensed: elapsed/events/compactions on one line, tokens on one line with cache rate and cost
  - Sparklines display peak metadata annotations
  - Progress bars use blessed color tags for consistent coloring
  - Help overlay uses dot-leader alignment for all keybinding rows
  - Empty state hints per panel (e.g. "Tasks appear as your agent works.")
  - Session picker groups sessions by provider with section headers when multiple providers are present

## [0.12.7] - 2026-02-27

### Added

- **HTML Session Report**: `sidekick report` command generates a self-contained HTML report and opens it in the default browser
  - Options: `--session`, `--output`, `--theme` (dark/light), `--no-open`, `--no-thinking`
  - TUI Dashboard: press `r` to generate and open an HTML report for the current session

## [0.12.6] - 2026-02-26

### Added

- **Session Dump Command**: `sidekick dump` exports session data in text, markdown, or JSON format with `--format`, `--width`, and `--expand` options
- **Plans Panel Re-enabled**: Plans panel restored in CLI dashboard with plan file discovery from `~/.claude/plans/`
- **Enhanced Status Bar**: Session info display improved with richer metadata

### Fixed

- **Old snapshot format migration**: Restoring pre-0.12.3 session snapshots no longer shows empty timeline entries

### Changed

- **Phrase library moved to shared**: CLI-specific phrase formatting kept local, all phrase content now from `sidekick-shared`

## [0.12.5] - 2026-02-24

### Fixed

- **Update check too slow to notice new versions**: Reduced npm registry cache TTL from 24 hours to 4 hours so upgrade notices appear sooner after a new release

## [0.12.4] - 2026-02-24

### Fixed

- **Session crash on upgrade**: Fixed `d.timestamp.getTime is not a function` error when restoring tool call data from session snapshots — `Date` objects were serialized to strings by JSON but not rehydrated on restore, causing the session monitor to crash on first run after upgrading from 0.12.2 to 0.12.3

## [0.12.3] - 2026-02-24

### Added

- **Latest-node indicator**: The most recently added node in tree and boxed mind map views is now marked with a yellow indicator
- **Plan analytics in mind map**: Tree and boxed views now display plan progress and per-step metrics
  - Tree view: plan header shows completion stats; steps show complexity, duration, tokens, tool calls, and errors in metadata brackets
  - Box view: progress bar with completion percentage; steps show right-aligned metrics; subtitle shows step count and total duration
- **Cross-provider plan extraction**: Shared `PlanExtractor` now handles Claude Code (EnterPlanMode/ExitPlanMode) and OpenCode (`<proposed_plan>` XML) plans — previously only Codex plans were shown
- **Enriched plan data model**: Plan steps include duration, token count, tool call count, and error messages
- **Phase-grouped plan display**: When a plan has phase structure, tree and boxed views group steps under phase headers with context lines from the original plan markdown
- **Node type filter**: Press `f` on the Mind Map tab to cycle through node type filters (file, tool, task, subagent, command, plan, knowledge-note) — non-matching sections render dimmed in grey

### Fixed

- **Kanban board regression**: Subagent and plan-step tasks now correctly appear in the kanban board

### Changed

- **Plans panel temporarily disabled**: The Plans panel in the CLI dashboard is disabled until plan-mode event capture is reliably working end-to-end. Plan nodes in the mind map remain active.
- `DashboardState` now delegates to shared `EventAggregator` instead of maintaining its own aggregation logic

## [0.12.2] - 2026-02-23

### Added

- **Update notifications**: The dashboard now checks the npm registry for newer versions on startup and shows a yellow banner in the status bar when an update is available (e.g., `v0.13.0 available — npm i -g sidekick-agent-hub`). Results are cached for 24 hours to avoid repeated network requests.

## [0.12.1] - 2026-02-23

### Fixed

- **VS Code integration**: Fixed exit code 127 when the extension launches the CLI dashboard on systems using nvm or volta (node binary not found when shell init is bypassed)

## [0.12.0] - 2026-02-22

### Added

- **"Open CLI Dashboard" VS Code Integration**: New VS Code command `Sidekick: Open CLI Dashboard` launches the TUI dashboard in an integrated terminal
  - Install the CLI with `npm install -g sidekick-agent-hub`

## [0.11.0] - 2026-02-19

### Added

- **Initial Release**: Full-screen TUI dashboard for monitoring agent sessions from the terminal
  - Ink-based terminal UI with panels for sessions, tasks, kanban, mind map, notes, decisions, search, files, and git diff
  - Multi-provider support: auto-detects Claude Code, OpenCode, and Codex sessions
  - Reads from `~/.config/sidekick/` — the same data files the VS Code extension writes
  - Usage: `sidekick dashboard [--project <path>] [--provider <id>]`
