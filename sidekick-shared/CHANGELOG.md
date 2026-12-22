# Changelog

All notable changes to sidekick-shared will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.36.0] - 2026-12-21

### Added

- Added `readAccountQuotas`, `getAccountQuotaReport`, comparison types and a separate cache for profile-verified readings. Scoped refresh uses existing access tokens and checks the profile again before saving.
- Optional HTTP v1 and CLIProxyAPI sources appear separately. Antigravity prefers `agy usage --json` with a fallback for older CLIs.

### Fixed

- Late Claude responses and cached failures no longer follow an account switch. Codex rollouts keep their observation time and cannot overwrite another login’s quota. Quota history throttles each account independently.

## [0.35.1] - 2026-12-21

Version aligned with the VS Code extension and CLI. The extension uses the Sonnet 5.6, Opus 5.6 and GPT-6.3 Astra support introduced in 0.35.0. The shared API and pricing tables are unchanged.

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

Adds live Antigravity CLI (`/usage`) quota resolution, preserves per-family bucket labels across all serializers and formatters, and fixes epoch-0 sentinel handling.

### Added

- **Live Antigravity CLI quota fetcher.** Added `fetchAntigravityQuotaFromCli()`, `parseAntigravityCliUsageJson()`, `findAntigravityCliBinary()`, and `isAntigravityCliAvailable()`, wired into `resolveQuota({ providerId: 'antigravity' })` (with `AGY_CLI_DISABLE_AUTO_UPDATE=true`).
- **`StateFileQuota` window labels.** Added optional `fiveHourLabel` and `sevenDayLabel` fields to `StateFileQuota` and `stateFileQuotaSchema`.

### Fixed

- **Antigravity bucket labels & epoch-0 sentinels.** Both `parseAntigravityCliUsageJson()` and `quotaFromAntigravityStatuslinePayload()` ignore epoch-0 reset sentinels (`1970-01-01T00:00:00Z` / `reset: 0`), rank active buckets first, and produce clear family labels (`5-Hour (Gemini)`, `Weekly (Gemini)`, `5-Hour (Claude/GPT)`, `Weekly (Claude/GPT)`).
- **`formatStatusline()` & `writeQuotaSnapshot()` / `quotaSampleExpired()`.** Preserved Antigravity family labels (`5h (Gemini)`, `7d (Gemini)`) and active extra buckets in `formatStatusline()`, kept richer snapshots on same-timestamp ties in `writeQuotaSnapshot()`, and made `quotaSampleExpired()` ignore epoch-0 sentinels and inspect `limits[]`.

## [0.34.1] - 2026-11-28

Improves Antigravity (`agy`) quota failure classification, adds `statusLine` configuration detection, and parses `plan_tier`.

### Added

- **`isAntigravityStatuslineConfigured()`.** Checks whether `~/.gemini/antigravity-cli/settings.json` (or configured Antigravity data dirs) has an enabled `statusLine.command` referencing `sidekick`.

### Fixed

- **`describeQuotaFailure()` for Antigravity.** Missing or expired Antigravity status-line snapshots now return `severity: 'info'` with clear setup or refresh guidance (`alertKey: 'antigravity:no-sample'` / `'antigravity:expired'`) instead of `"Unexpected quota response ... This failure is not classified as retryable."`.
- **Antigravity `statusLine` setup hint & payload parsing.** Updated `ANTIGRAVITY_STATUSLINE_SETUP_HINT` to include `"type": "command"` and `"stack_with_default": true`, and extended `parseAntigravityStatuslinePayload()` to read `plan_tier` and `account.plan_tier`.

## [0.34.0] - 2026-11-27

Adds canonical session providers, quota resolvers, status-line parsing, and multi-account profile management for Google Gemini CLI (`gemini`) and Google Antigravity (`antigravity`).

### Added

- **Provider catalogs & schemas.** Added `'gemini'` and `'antigravity'` to `SESSION_PROVIDER_IDS`, `QUOTA_PROVIDER_IDS`, and `RUNTIME_QUOTA_PROVIDER_IDS`, and `'gemini'` to `ACCOUNT_PROVIDER_IDS`. Extended `stateFile`, `quota`, `quotaHistory`, and `accountManager` Zod schemas accordingly (`sidekickStateFileSchema` now accepts optional `quota.gemini` and `quota.antigravity`; `activeAccountStatusSchema` includes `gemini`).
- **Gemini CLI auth, quota & watcher.** Added `geminiPaths`, `geminiAuth`, `geminiCredentials` (with locked OAuth refresh via env vars or locally discovered CLI client config), `geminiQuota` (`fetchGeminiQuotaFromApi`, `resolveGeminiQuota`, `quotaStateFromGeminiBuckets`, `geminiPlanLabel`), and `GeminiQuotaWatcher`.
- **Antigravity paths, statusline payload & quota.** Added `antigravityPaths`, `statusline/antigravityStatuslinePayload` (`parseAntigravityStatuslinePayload`, `quotaFromAntigravityStatuslinePayload`, `isAntigravityStatuslineObject` — zero runtime dependencies so `sidekick-shared/statusline/payload` stays lean), and `antigravityQuota` (`resolveAntigravityQuota`, `isAntigravityInstalled`).
- **Session parsers & providers.** Added `GeminiParser` / `GeminiProvider` (`geminiProviderFactory`) and `AntigravityParser` / `AntigravityProvider` (`antigravityProviderFactory`), wired into `createSessionProviders()`, `detectProvider()`, `getAllDetectedProviders()`, and `createWatcher()`.
- **Gemini CLI account profiles.** Added `geminiProfiles` (`addCurrentGeminiAccount`, `listGeminiAccounts`, `getActiveGeminiAccount`, `resolveActiveGeminiAccount`, `switchToGeminiAccount`, `removeGeminiAccount`) and wired `'gemini'` into `accountRegistry`, `accountStatus`, `accountManager`, `accountHealth`, `accountLaunch` (`GEMINI_CLI_HOME`), `accountSync`, `accountSwitch`, `autoSwitch`, and `processDetection`.
- **Model context baselines.** Added `gemini-4-neon` and `gemini-4-hydrogen` (`1_048_576` tokens).

### Changed

- **`fetchProviderServiceStatus` provider type.** Narrowed the accepted provider union to `ServiceStatusProviderId` (`'claude-code' | 'codex'`, exported with `SERVICE_STATUS_PROVIDER_IDS`) so providers without Atlassian Statuspage feeds are excluded at compile time.
- **`statusline/formatter`.** `formatStatusline()` now accepts `geminiQuota`, `antigravityQuota`, and `antigravityLive` inputs.

## [0.33.5] - 2026-11-19

No exported signature or type changed.

### Added

- **Offline baselines for `gpt-6.2-astra`, `gpt-6.2-astra-law` and `gpt-6.2-sol`,** each with its `openai/` form.
  - Pricing per million tokens: Astra and Astra Law cost $8 / $40, with $0.40 cache reads and $10 cache writes. Sol costs $2 / $10, with $0.10 cache reads and $2.50 cache writes.
  - Each has a 272K long-context tier.
  - Each has a 922K context window, the maximum input.

  Before, `resolveModelPricing()` returned `null` for them offline and `getModelContextWindowSize()` fell back to 200K. `openAiReasoningEffort()` returns `low` for them at `minimal`, because they reject `none`.

### Changed

- **`gpt-6-rosalind` uses OpenAI's promotional rates,** offered at least through December 31, 2026: $10 / $50, with $1.00 cache reads and $12.50 cache writes. Above 272K prompt tokens it bills $20 / $75. It was $15 / $75 and $30 / $112.50.
- **`gpt-6-astra-law` has a long-context tier:** $20 / $75 with $2.00 cache reads above 272K prompt tokens. It still has no cache-write rate. `resolveModelPricing('gpt-6-astra-law').pricing.tiers` is no longer `undefined`.

## [0.33.4] - 2026-11-17

A documentation release. No code, exported signature or type changed.

### Changed

- **README.** Opens with what the library is for and points to this changelog instead of repeating recent additions.
- **Package description** names the session providers, usage and pricing, quota, activity map, transcripts and schemas the library covers.

## [0.33.3] - 2026-11-17

No exported signature or type changed. The changes below alter values or behaviour that consumers can see.

### Fixed

- **Activity classification is total.** A shell program, MCP server, tool, model id, agent id or tool-use id named after an `Object.prototype` member used to break things:
  - `constructor` or `__proto__` made `classifyActivityShell()` throw (`…?.has is not a function`).
  - Station overrides could return a function.
  - Activity state dropped those agents and calls.
  - A model id of `__proto__` polluted `Object.prototype`.

  The classifier's tables are now `Map`s, override and state lookups check own properties, and the recorder falls back to the `shell` station if classification ever throws, keeping its sequence gap-free. `jsonlWatcher` and the provider reader watcher report an `onSessionEvent` failure to `onError` and still emit the line's events.

- **Claude Code session labels read what the user typed.** `extractSessionLabel()`, `extractSessionLabelsAsync()` and `firstUserPrompt` now:
  - skip harness text (`<local-command-caveat>`, `<system-reminder>`, meta, sidechain and compact-summary records)
  - render slash commands as typed (`/clear`)
  - unwrap `<pasted_content>`
  - retry once with a 64 KiB prefix when the first 8 KiB holds no prompt

  The 60-character cut is unchanged. A failed file close can no longer make `extractSessionLabel()` throw.

- **Session search** reports the real project path, walking up from the event's `cwd`, instead of decoding the folder name (every `-` became `/`). It skips `api-request-blob` lines.
- **`completeTask()`** resolves a reference in this order: exact store key, `<origin8>:<taskId>`, exact `taskId`, then a unique prefix. It writes back under the matched key, so session-derived tasks with short ids can be completed. An ambiguous reference lists its candidates.
- **`formatStatusline()`** renders Claude Code's official rate limits when no account is selected but a quota is available. It no longer says `quota unavailable` then.
- **Session previews** read a Codex rollout's `session_meta` when that line runs past the 16 KiB prefix, so `workspacePath` is no longer null. Usage events for those sessions now carry their project.
- **The watcher factory's "not found" error** lists session IDs instead of file names.
- **`sessionDump` tool averages** use `formatDurationMs()` (`1m 22s`) instead of raw milliseconds.

## [0.33.2] - 2026-11-15

### Changed

- **`formatTokenCount()`** uses a `B` suffix from one billion (`204,395,900,000` → `204.4B`, previously `204395.9M`). A value that rounds to `1000.0` of one unit is shown as `1.0` of the next (`999,950` → `1.0M`, previously `1000.0k`). Other outputs are unchanged.

### Fixed

- **`readClaudeCodePlanFiles()`** looked for the Claude Code project folder with Sidekick's config-store encoder. For workspace paths containing dots, spaces or other non-alphanumeric characters, that never found the folder. It now uses `encodeClaudeWorkspacePath()`. Paths the old encoder resolved still resolve to the same folder.

### Added

- **`readClaudeCodePlanFiles()` entries carry `sessionIds`.** This is every session whose transcript names the plan, sorted. `sessionId` keeps its meaning (the plan slug).

## [0.33.1] - 2026-11-13

### Fixed

- **Session reads no longer block the event loop for a whole file.** `ClaudeCodeReader` and `CodexReader` read the unread range in one `fs.readSync`, decoded it whole, and parsed every line synchronously. Async collectors therefore blocked their host for as long as one session took, and `collectUsageEvents()` checked `bounds.deadlineMs` only between sessions.
  - **Readers:** `readNew()` reads in slices of at most 1 MiB, so neither the whole-range buffer, the decoded string nor a line array is ever held. It is still synchronous, with bounded peak memory and GC.
  - **`collectUsageEvents()`** reads each session, and each Claude Code subagent transcript, in 1 MiB steps with a yield between them.
    - `bounds.deadlineMs` and `signal` are checked between steps, so either can stop a call inside a session.
    - With the cache on, the progress is kept in that session's cache file and the next call continues from it. Per transcript, it keeps the offset, the reader state, the file's identity and head digest, and the usage so far. A transcript that was truncated, rewritten or replaced in the meantime starts over.
    - These partial entries are `*.v4.json` files with fingerprint `partial:<fingerprint>`. No session ever has that fingerprint, so 0.32.1–0.33.0 readers treat them as a miss. `USAGE_CACHE_VERSION` stays 4.
    - Every call reads at least one complete line or finishes a session, so it always makes progress. The first session a call reads may read for `deadlineMs` from its own start, so a call whose listing used up the budget still moves forward by that much. A result or cursor never holds part of a session.
    - With `noCache`, the first session of a call is read to its end. A later session the deadline stops is read again by the next call.
    - An abort keeps progress the same way before it rejects, so a short `AbortSignal.timeout()` per call still gets through a large session.
    - A Codex resume state is stored with `session_meta` trimmed to its identity fields.
  - **`importSessionHistory()`** reads each session in steps and aggregates events as they arrive.
  - **The observed-session adapter:** `createProviderSessionAdapterV1().read()`, behind `ObservedSessionCollector`, reads in steps. `discover()` reads one session at a time, and the `watch` poll skips while a read is in flight.
  - **`searchSessions()`** streams each file through `searchInSessionAsync()` (Claude Code and Codex). Hits and their order are the same as before.
  - **`.jsonl.zst` decompression:** `readRolloutBufferAsync()`, and through it `openRolloutReadHandle()`, `collectPromptHistory()`, `collectSessionPromptHistory()` and `findToolCallOrigins()`, decompresses with `zlib.zstdDecompress` on the libuv thread pool. The compressed rollout reader parses its content in steps.
- **Parsing cost.** `extractSessionEvents()` parses a line with only the schema of its `type`, with results identical to `sessionEventSchema`. Lines no member accepts (`attachment`, `queue-operation`, `api-request-blob`, …) no longer fail every member first. `JsonlParser.processChunk()` scans only the new chunk, so a long line fed in pieces stays linear. On real history, `collectUsageEvents({ noCache: true })` took about 40% less time with identical totals.
- **`CodexReader` callbacks.** The reader hands context window, rate limits and last usage to its callbacks once per completed read.

### Added

- **`SessionReader.readNewBounded?(maxBytes)`** (optional; Claude Code, Codex and compressed Codex readers).
  - It reads at most `maxBytes` more, and consecutive calls form a drain that ends (`done: true`) at the size the drain started with.
  - Partial lines carry over, so a drain's events equal one `readNew()`.
  - Any step can restart on a truncated, rewritten or replaced file (check `wasTruncated()` after each step).
  - A missing file is `{ events: [], done: true }`. Other read errors throw when the step read nothing; a step that fails partway returns what it read (`done: true`), and the next drain retries from there.
- **`SessionProviderBase.searchInSessionAsync?()`** gives `searchInSession()`'s hits through a chunked, yielding scan. It takes `{ signal }` and resolves with the hits so far on abort.
- **`importSessionHistory({ signal })`** stops between sessions and between read steps. It resolves with the counts so far and `aborted: true`, and leaves the interrupted session unapplied and unmarked.

## [0.33.0] - 2026-11-13

### Fixed

- **Cache writes on OpenAI-family models.** `calculateNormalizedUsageCost()` and `priceProviderUsage()` bill a cache write at the input rate when the write rate is not positive and the model is OpenAI-family (GPT, o-series, Codex, with or without a provider prefix), as `openai-inclusive-cache` usage already was. Disjoint (`sidekick`) usage on such a model used to bill those writes at $0. Zero write rates for other providers (Gemini, DeepSeek, GLM) and Anthropic's rates are unchanged; the deprecated `calculateCostWithPricing()` keeps its old behaviour.
- **Codex `cache_write_input_tokens`.** The rollout parser (including call deltas and resume state), `providers/codex`, the compressed-rollout reader, the JSONL follow watcher and `normalizeRawProviderUsage('codex')` now take cache writes out of input and bill them at the model's write rate (GPT-6.x: 1.25× input), matching prompt history and the headless parser. A delta adds writes only when both totals carry the field. `USAGE_CACHE_VERSION` stays 4: sessions recorded so far report no writes, and a session that grows is re-read whole.
- **`decodeCodexErrorInfo()`** keeps a valid `httpStatusCode` on `{ kind: 'other', rawKind }`, and `diagnoseProviderFailure()` now classifies such an error by that status.

- **`readAgentVersion()`, `captureJsonlCheckpoint()` and `verifyJsonlCheckpoint()` refuse anything but a regular file.** They open non-blocking, so a FIFO at the path returns `null` / `false` instead of blocking until a writer appears.

### Added

- **Provider failures:** the `model_unavailable` code and `choose_model` recovery action (`retryable: false`), from Codex `modelNotFound`, `model_not_found` codes, Anthropic's `model: <id>` not-found message and "model … does not exist / not found / not supported" text. `PROVIDER_FAILURE_DIAGNOSIS_BOUNDS` is also exported from `sidekick-shared/providerFailure` (still one module), as the same object `/schemas` exports.
- **Runtime lists:** `COST_SOURCES` (`CostSource` derives from it), `PRICING_PROVENANCES`, and `MOVING_MODEL_ALIASES` (sorted, frozen, append-only: compare as a set; `isMovingModelAlias()` reads it). `CostComponent.tokensUnknown` marks an unpriced component whose token count is unknown, so `mergeCostComponents()` treats it as tainting without an `Infinity` count.
- **Agent homes and paths** (`sidekick-shared/agentPaths`, now six modules, still `fs` / `os` / `path` only):
  - `resolveAgentHomes({ agentCwds })` (`ResolveAgentHomesOptions`): an exactly empty `CLAUDE_CONFIG_DIR` gives `[<HOME>/.claude, ...agentCwds]`, since Claude Code 2.1.316 and later writes under its start folder while older versions treat empty as unset; a relative `CLAUDE_CONFIG_DIR` or `CODEX_HOME` resolves against each start folder. Without `agentCwds` nothing changes.
  - `classifyAgentTranscriptPath(path, { baseDirs, agentCwds })` accepts a relative transcript path only as a Claude Code session or subagent under a base's own `projects/`, and reports that base as `home`.
  - `readAgentVersion(path, { noFollow })` refuses a symbolic link; `readAgentModel()` returns the latest model of a Claude Code session or Codex rollout from bounded windows.
  - `findClaudeSessionFile()` (workspace folder first, then a bounded scan), `locateCodexRolloutFile()` and `codexRolloutDayCandidates()` (the dated folders a UUIDv7 thread id points to). `findCodexRolloutFile()` checks those folders in every home and the archive before its full walk, with the same result.
- **Entries:** `sidekick-shared/tokenEstimation` (pure, one module) and `sidekick-shared/pricingHydration` (Node, 11 modules, no Zod: `hydratePricingCatalog()`, the LiteLLM normalizers, `getPricingCatalogInfo()` and the observed context-window store). A catalog hydrated through `/pricingHydration` is visible to `/pricing` in the same process.
- **Usage:** `bucketUsage()` accepts `groupBy: ['tag']` with `tagOf(event)`; rows carry `tag`, and rows split by session carry `rootSessionId` (a Codex spawned or forked rollout's root session).
- **Listings:** `collectPromptHistory()`, `collectSessionPromptHistory()` and `findToolCallOrigins()` accept `includeCompressedRollouts: false` with a shared `listing` and drop its compressed rollouts for that call. Passing the listing's own value is now accepted; widening still throws.
- **JSONL:** `captureJsonlCheckpoint()` and `verifyJsonlCheckpoint()` take `{ noFollow }` (`JsonlCheckpointFileOptions`). `JsonlTail.resumeFrom()` is documented as the rollback for a batch the caller could not take.
- **Auth status:** `parseClaudeAuthStatus()` and `parseCodexLoginStatus()` report `state: 'signed-in' | 'signed-out' | 'unknown'`; unreadable output is `unknown`, never signed out. The Claude result adds `apiProvider` and `apiKeySource`. `loggedIn` is unchanged.

### Changed

- `PROVIDER_FAILURE_CODES` and `PROVIDER_RECOVERY_ACTIONS` each gain one entry, so an exhaustive `Record<ProviderFailureCode, …>` or `Record<ProviderRecoveryAction, …>` map needs one more key.
- Docs: Codex `turn.completed.usage` is the thread's running total (Codex sends `usage.total`), and `priceProviderUsage()` should get `singleRequest: false` for merged totals such as Claude Code's headless `result.usage`.

## [0.32.2] - 2026-11-11

### Fixed

- **`appendErrorHistory()` keeps one record per session.** A new record replaces the session's earlier ones (each holds the session's whole rollup so far), and `getTopFailingTools()` counts each session once, including stores written before with repeats. Before, a session ended several times (a monitor switching back to it, every shutdown) was counted once per end.
- **`updateJsonStoreAtomic()` and `updateJsonStoreAtomicSync()` skip unchanged stores.** When the update's result serializes to what is already on disk, nothing is written, so `recordObservedContextWindow()` in a new process no longer rewrites a window the store already holds.
- **Stranded temp files.** The first atomic write to a directory inside the config directory, per process, removes `<file>.<pid>.<hex>.tmp` files older than a day. Directories outside it (Claude and Codex homes) are never swept.

### Added

- `waitForPendingAtomicWrites(timeoutMs?)` (root and `/node`): waits for this process's in-flight atomic writes, including ones started while waiting, and resolves `false` on timeout. Call it before a long-lived host exits.

## [0.32.1] - 2026-11-11

### Fixed

- **`collectUsageEvents()` tiers only single calls.** Cached usage events were priced with `requestPromptTokens` set to the event's own prompt for every event, so a Codex token count without `last_token_usage` (a difference of running totals, or the total after a restart, which `resolveCodexCallUsage()` does not mark `single`) could pass 272K over several calls and get long-context rates. Cached events now keep the prompt size only when the usage is one call's (`requestPromptTokens` from the parser), and a merged Claude Code correction takes its whole call's size. Events without it bill at base rates.
- `USAGE_CACHE_VERSION` is 4 (`*.v4.json`); the first collection after upgrading re-reads each session once.
- `UsageEventsCursor` gains `cacheVersion`. A cursor whose `pricing` is set but whose `cacheVersion` differs from `USAGE_CACHE_VERSION` (every cursor from 0.32.0) gets every session again, with `pricingChanged`; `parseUsageEventsCursor()` keeps the field and rejects a non-integer one.

## [0.32.0] - 2026-11-11

### Added

- **`sidekick-shared/activity`**, a pure entry (29 modules, no Zod or Node built-ins) for the activity map: what a coding agent is doing, station by station, live or replayed.
  - `createActivityRecorder()` turns canonical session events from Claude Code, Codex and OpenCode into content-free, classified `ActivityRecord`s across eleven stations (`ACTIVITY_STATIONS`: you, model, memory, files, shell, network, browser, agents, skills, hooks, plan). It handles each provider's quirks: Claude Code's per-block lines, OpenCode's end-only timing, Codex multi-file patches and code-mode cells, duplicate results, and synthetic calls that never get a result. `classifyActivityTool()` / `classifyActivityShell()` classify by tool and command name (wrappers unwrapped, `$(…)` included); `stationOverrides`, `memory` and `browserServers` options adapt it.
  - Labels carry names, never content: `cleanActivityLabel()`, `activityPathLabel()` (last two path parts), `activityHostLabel()` (host only, never userinfo, path or query). `labels: 'names'` is the default; `'descriptive'` adds the agent's own short descriptions; `'none'` uses a fixed, translatable vocabulary (`DEFAULT_ACTIVITY_STRINGS`, `resolveActivityStrings()`).
  - One reducer for live updates, replay and scrubbing: `createActivityState()`, `applyActivityRecord(s)()`, `cloneActivityState()`, `restoreActivityState()`; recorder `export()` / `import()` for checkpoints.
  - Views: `snapshotActivity()` (stations, running calls, route, subagents, model, context, turn, patterns) and `summarizeActivity()` (full-session busy time, errors, denials, cancellations, context weight and p95 per station, a transitions matrix, retry streaks and alternations, models, slowest calls).
  - `createActivityTimeline()` (checkpointed `snapshotAt()` in under a millisecond, `markers()`), `buildActivitySnapshot()`, `normalizeActivityRecords()`, `exportActivity()`.
  - Renderers: `renderActivityMapSvg()` (deterministic SVG; `dark` / `light` / `auto` / `css-vars` themes; `full` / `reduced` / `none` motion with animation offsets computed from `now`, so redraws never restart a pulse; `highlight`, `layout`, `speed`, `clockOffsetMs`), `layoutActivityMapText()` (tone-tagged terminal rows, ring or list), `foldActivityFeed()`, `describeActivityNow()`, `describeActivityInsights()`, `describeActivityPattern()`, palettes and `listActivityCssVariables()` / `activityMapStyles()`.
- `replayActivity()` on `/node` and the root replays a session file into records, a timeline, a snapshot and insights, merging Claude Code subagent transcripts and Codex child rollouts.
- Wire schemas on `/schemas`: `activityRecordSchema`, `activityRecordBatchSchema`, `activitySnapshotSchema`, `activityInsightsSchema`, `activityExportSchema` (`schemaVersion: 1`; labels validated free of control and bidirectional characters).
- **Session events keep more.**
  - `includeActivitySignals` on `extractSessionEvents()`, `createReader()` and `createWatcher()` turns Claude Code hook attachments (`hook_success`, `hook_additional_context`, errors, system messages) and `nested_memory` attachments into `system` events with content-free fields (`hookActivityFromEvent()`, `memoryAttachmentFromEvent()` and their `is…` / `describe…` helpers). A hook's command, output and added context are never kept. `EventAggregator`, transcripts, session context and follow events skip these events.
  - `SessionEvent` keeps `agentId`, `permissionDecision` (Claude Code permission decisions; Codex declined commands and patches; OpenCode rejections via `openCodeRefusalSource()`), `providerMetadata.contextWindowTokens` (Codex) and `compaction.trigger`. Claude Code `compact_boundary` events carry `compaction` token counts.
  - `SessionWatcherCallbacks.onSessionEvent` delivers every canonical event, including the replay at start, before the follow events derived from it.
  - `readSessionReportInputs()` returns `activity { snapshot, insights }`, and `generateHtmlReport(…, { activity })` draws an activity section (CSP-safe).
  - `parseSpawnResultAgentId()`, `isInjectedPromptText()`, and the shared shell helpers behind prompt signals.
- **Models:** Claude Fable 5.2 ($8/$40, $0.20 cache reads) and the Mythos family (`claude-mythos-5-2`, `-5-1`, `-5`, `-preview`; parsed, aliased as `mythos`, ordered with Fable); GPT-6 Cyber, Rosalind and Astra Law, GPT-5.6 and GPT-5.5 Cyber, o4-mini; `ParsedModelId.specialty`.
- **Long-context pricing:** `ModelPricing.tiers` and `resolvePricingTier()` (root, `/browser`, `/pricing`). A request whose prompt (uncached input plus cache reads and writes) is strictly above a tier's threshold is priced at that tier's rates. Usage carries `requestPromptTokens` (set for single requests; `singleRequest` on usage inputs, `priceProviderUsage({ singleRequest })`), and costs report `pricingTier`. Claude Code corrections carry their whole call's prompt size; totals that merge requests stay at base rates. LiteLLM `*_above_<N>k_tokens` prices are normalized into tiers.
- **Request tuning:** `anthropicRequestTuning(modelId, { effort, maxTokens })` and `openAiReasoningEffort(modelId, effort)` return request settings each model accepts (thinking off where allowed, effort otherwise; never sampling parameters or thinking budgets).

### Changed

- GPT-5.6, GPT-6 and GPT-6.1 context windows are 922K (maximum input), matching the LiteLLM catalog; offline lookups no longer return 1.05M.
- The pricing catalog cache gains `normalizerVersion: 2`; a cache without it is refreshed when online and still used offline or when the download fails.
- `classifyTool()` maps `ApplyPatch` to `file_edit`, `Subtask` to `subagent`, `Lsp` to `search` and `TaskGet` to `planning`.
- `zod` floor raised to 4.6.7.

### Fixed

- `claude-fable-5-2` inherited Fable 5's prices by prefix ($10/$50, $1.00 cache reads).
- `compareModelIds()` was not transitive once a GPT specialty id (`gpt-6-rosalind`) was present, so sorting depended on input order.
- Dotted `claude-opus-4.8` / `4.7` / `4.6` and `claude-sonnet-4.6` resolved to a 200K context window.
- `anthropic/claude-opus-5-5` had no offline price.
- The HTML report's light theme had no styles.

### Security

- `zod` 4.6.7 (memory exhaustion while validating oversized constrained collections).

## [0.31.0] - 2026-11-06

### Fixed

- **Stale usage on reused providers.** `listSessionPreviewsAsync()` and usage collection reused cached file sizes and times whenever a session's directory was unchanged, and appending to a file does not change its directory. A host that keeps its providers, as the VS Code and CLI billing blocks do, missed usage from a session that was still being written. Listings now re-stat every file (`ListSessionFilesOptions.revalidateAll`); only the directory read is saved.
- **Workspace-scoped usage counted other projects.** Codex sessions started in a parent folder matched a nested repository, and Claude Code project folders whose names only looked alike (`<project>-other`, any folder ending in `-<name>`) were counted. `collectUsageEvents({ workspacePaths })` now keeps only sessions whose recorded working directory resolves to a root or inside one, as prompt history already did. Use `scope: 'listed'` for the previous matching.
- **Worktrees of bare and `--separate-git-dir` repositories.** Workspace-root expansion, and with it prompt history, tool-call origins and multi-root usage, found no worktrees in these layouts. See `resolveGitWorktrees()` below.
- **Codex cache writes counted twice.** Codex counts cache writes inside `input_tokens`. Under `semantics: 'openai'`, `normalizeProviderUsage()` subtracted only cache reads and then added `cacheWriteTokens` back, and prompt-history usage for Codex reported both. Both now report disjoint buckets. A cache write with no positive write rate is priced at the input rate, so costs do not change.
- **Failed Codex commands lost their output.** The signal text `$ <command>\n<output>` was cut from the front to 1024 characters, so a long command (a here-doc, a multi-line script) left no output. Signals now keep the start of the command and the end of the output. Commands run without a shell wrapper are reported whole instead of as their last argument, and a command or patch the user declined is `toolRejected`, not `toolError`.
- **Codex sessions read as active after a turn ended.** The session activity detector never saw a Codex turn end; it now ends the turn on Codex `task_complete` and `turn_aborted`.
- **Model ordering.** `compareModelIds()` / `sortModelIds()` read `5.10` as `5.1` and `claude-opus-4-10` as `4.1`, ranked every Codex model alike, and let provider bands overlap (`gpt-5` sorted before `claude-haiku-4-5`). Versions now compare segment by segment, each provider has its own band (Anthropic, then OpenAI with Codex models first, then Google), and Codex models sort by version. `ModelDisplayInfo.rank` values change; only their order is meaningful.
- **Codex error kinds.** `flexUnavailable` and `policyCapacityUnavailable` diagnose as a retryable overload, and `tooManyDenials` (the approval-denial limit) as an execution-policy denial that is not retryable.

### Added

- **Explicit agent homes.** `homes: { claudeHomes, codexHomes, env, includeProfileHomes }` on `createSessionProviders()`, the Claude Code and Codex provider constructors, `collectPromptHistory()`, `collectSessionPromptHistory()`, `findToolCallOrigins()`, `collectUsageEvents()` and `listAgentSessions()`. An explicit list wins (`[]` turns that provider off), then `CLAUDE_CONFIG_DIR` / `CODEX_HOME`, then the user's home. A blank variable is still treated as unset, and a relative one is ignored and reported. `resolveAgentHomes()`, `resolveMonitoredHomes()`, and `getCodexMonitoringHomes({ includeProfileHomes: false })`, which leaves out Sidekick account-profile homes.
- **`resolveGitWorktrees(dir)`** reads a checkout's worktrees from git's own files (`.git` file, `commondir`, `worktrees/*/gitdir`) without running git. It handles bare repositories, worktrees of a bare repository, `--separate-git-dir` checkouts and relative worktree paths, skips worktrees whose directory is gone, and never expands a submodule to its parent.
- **`sidekick-shared/agentPaths`**, a dependency-free entry (five modules, Node built-ins only, about 6 KB minified) for small bundles such as hooks: home resolution from an injectable env, Claude Code project-directory encoding, `classifyAgentTranscriptPath()` (is this file a Claude Code or Codex transcript under a known home?), subagent transcript paths, and `readAgentVersion()`, which reads the agent's CLI version from the start and end of a transcript.
- Claude Code subagent paths: `getClaudeSubagentsDir()`, `getClaudeSubagentTranscriptPath()`, `parseClaudeSubagentFileName()`, `isClaudeAgentId()`.
- **Usage scope and filtering:** `scope: 'contained' | 'listed'` and `excludeSynthetic` on `collectUsageEvents()`; `workspacePaths`, `includeWorktrees` and `scope` on `listSessionPreviewsAsync()`; `pathWithinRoots()`.
- **Bounded, resumable usage collection.** `collectUsageEvents({ bounds: { maxSessions, maxTotalBytes, maxEvents, deadlineMs }, cursor })` returns `cursor`, `hasMore`, `boundsHit`, `changed` and `pricingChanged`. With a cursor, only sessions whose usage changed come back, each whole. `parseUsageEventsCursor()`, and `sessionKey` on usage events and sessions.
- **`listAgentSessions()`** lists Claude Code and Codex sessions once for several collectors (the new `listing` option on prompt history, session prompt history, tool-call origins, usage and previews) and reuses directory caches across passes through `previous`.
- **Subagent attribution.** Subagent usage events and tool-call origins carry `parentPromptOrdinal`, the prompt of the top-level session that was in effect when the subagent started, so per-prompt cost can include subagent spend (background agents that outlive their prompt, nested Codex subagents). `subagent` gains `rootSessionId` and `kind`. The usage cache stays at v3; entries without the new fields are re-read once.
- **`createSessionProvidersFrom(factories)`** with `claudeCodeProviderFactory`, `codexProviderFactory` and `openCodeProviderFactory`, so a bundle includes only the providers it constructs. `createSessionProviders()` behaves as before.
- **Prompt-ordinal contract.** `PROMPT_ORDINAL_SCHEME_VERSION` (1) names the rules prompt history, session prompt history, usage events' `promptOrdinal` and tool-call origins share. Results carry `ordinalScheme` (`promptOrdinalScheme` on usage), the prompt-history cursor records it, and golden Claude Code and Codex fixtures pin the rules. Ordinals are unchanged.
- **Structured tool-error signals.** Prompt-history signals for failed tool calls carry `command`, `output`, `exitCode` and `toolUseId`, with `commandTruncated` / `outputTruncated`. `collectSessionPromptHistory({ signalLimits })` sets character budgets and an optional UTF-8 byte cap that never splits a character. `SIGNAL_TEXT_CHARS`, `SIGNAL_COMMAND_CHARS`, `SIGNAL_OUTPUT_CHARS`.
- **Codex inherited history.** `codexInheritedHistoryBoundary()`, `isCodexInheritedRecord()`, `CodexRolloutParser.getInheritedHistoryBoundary()` and, on Node, `readCodexInheritedHistoryBoundary()` report whether a Codex fork or subagent rollout's inherited history has a provable end (`proven`, `unproven`, `none`, `pending`), the evidence, the first own ordinal and optionally the byte offset of the first own record. `getInheritedHistoryEnd()` is now documented.
- **JSONL tail gaps.** `createJsonlTail()` reports skipped oversized and malformed lines and every discontinuity (truncation, rewrite, replacement, rejected checkpoint) with byte offsets through `onGap` and `read().gaps`, in order with the events. Each `read()` result carries the `checkpoint` for exactly the events it returned.
- `CodexRolloutParser.getPendingStats()` also reports `trackedCallIds` and `sessionMetaBytes`, and `sessionMeta: 'identity'` keeps only identity fields of `session_meta` in memory and in exported state.
- **`sidekick-shared/headless`**: pure, incremental parsers for `claude -p --output-format stream-json` and `codex exec --json` output (`createClaudeStreamJsonParser()`, `createCodexExecJsonParser()`, `parseClaudeStreamMessage()`, `parseCodexExecEvent()`), normalized to session, text, tool, usage, result, error, compaction, hook and status events. Usage goes through `normalizeProviderUsage()`; Codex `turn.completed` usage is labelled as the thread's running total.
- **Turn state.** `classifyTurnState()` and `createTurnStateTracker()` classify a Claude Code or Codex session as `working`, `waiting`, `idle` or `ended` from its latest events, with `since` and a reason. The Codex parser's `includeTurnLifecycle` option emits turn starts, completions and aborts as `system` events (`turnLifecycleFromEvent()`, `isTurnLifecycleSystemEvent()`); the Codex provider turns it on, and transcripts, session context and aggregator counts skip them.
- **`priceProviderUsage({ provider, usage, model })`** prices a raw Anthropic, OpenAI (Responses or Chat Completions) or Codex usage object in one call, with that provider's cache and reasoning rules, and returns the cost, cost source, pricing provenance, catalog match and normalized usage. `normalizeRawProviderUsage()` and `RAW_USAGE_FORMATS` expose the normalization step. On the root, `/browser` and `/pricing`.
- `boundedProviderFailureDiagnosisSchema` and `PROVIDER_FAILURE_DIAGNOSIS_BOUNDS` on `sidekick-shared/schemas`: length, array and range limits for diagnoses that cross a process boundary. Unknown Codex error kinds in evidence are dropped rather than rejected.
- Single-module subpaths `sidekick-shared/providerIds` and `sidekick-shared/handoffUrl`.
- Codex error kinds as of Codex `rust-v0.167.0`: `flexUnavailable`, `policyCapacityUnavailable`, `tooManyDenials`, `modelNotFound`, `invalidPrompt`, `bioPolicy`, `misalignmentPolicyViolation`. `decodeCodexErrorInfo()` decodes an unknown variant to `{ kind: 'other', rawKind }` instead of `undefined`.

### Changed

- **Smaller bundles.** The schema modules import Zod as a namespace (`import * as z from 'zod'`), which bundlers can tree-shake, so Zod's locales no longer ship: a `createSessionProviders()` bundle drops from 544 KB to about 330 KB minified (about 282 KB through `createSessionProvidersFrom()` with only the Claude Code and Codex factories), and a single schema import from 305 KB to about 74 KB. Bundle with `import`, not `require()`, so the `module` condition applies.
- `isMovingModelAlias()` also matches ids ending in `-latest`, `:latest` or `@latest`. Pricing does not consult it, so priced ids such as `gpt-5.3-chat-latest` stay priced.
- `providers` is optional in `collectUsageEvents()`; without it, Claude Code and Codex providers are built (and disposed) for the call.
- An embedded ancestor `session_meta` marks inherited Codex history only at ordinal 1, as Codex writes it, and only when it names the fork's or spawn's ancestor.
- Codex provider streams contain turn-lifecycle `system` events.
- `findToolCallOrigins()` searches only `agent-*.jsonl` subagent transcripts, like the other readers.
- Session previews with the same modification time sort by provider, then path.
- The `/codex` entry loads three more modules (inherited-history boundary, Codex layout helpers, bounded concurrency).
- Published with npm provenance: each version's attestation links the commit and workflow run that built it. Verify with `npm audit signatures`.

### Deprecated

- `resolveWorktreeMainRepo()` and `discoverWorktreeSiblings()`, in favour of `resolveGitWorktrees()`.

### Removed

- **Potentially breaking:** `calculateCost`, `calculateCostWithPricing`, `calculateCostWithProvenance`, `CostTokenUsage` and `CostProvenanceInput` are no longer exported from `sidekick-shared/pricing`. They stay, deprecated, on the root and `/browser`. They treat input as uncached and add reasoning on top of output, so OpenAI and Codex usage was charged twice for cached input and reasoning; use `priceProviderUsage()` or `calculateNormalizedUsageCost()`.

## [0.30.3] - 2026-11-05

### Fixed

- `formatExtraUsage()` no longer presents the monthly spend limit as the usage-credit pool: it leads with the balance when known and names the cap (`$100.00 available · $0.00 of $40.00 monthly spend limit used`; without a balance, `$0.00 of $40.00 monthly spend limit used`). `QuotaExtraUsage.monthlyLimit` is documented as the spend limit, not the balance.

### Added

- `QuotaExtraUsage.balance` (prepaid usage credits left, in minor units of `currency`) and `balanceExpiresAt`.
- `fetchQuota(token, { organizationUuid })`: when the usage reply includes `extra_usage`, one more request reads the organization's prepaid-credit balance into `extraUsage.balance`. Without an organization id, or if that request fails, the state is unchanged. `resolveQuota()` passes the live login's organization; a caller-supplied `getClaudeAccessToken` does not.
- `fetchClaudePrepaidCredits(token, organizationUuid)` (best effort, never throws) and the pure `parsePrepaidCredits()`; type `ClaudePrepaidCredits`.
- `readLiveClaudeOrganizationUuid(home?)` reads `oauthAccount.organizationUuid` from a Claude home's config.
- `formatUsageCreditBalance()` and `formatExtraUsageSpendLimit()`, also on `sidekick-shared/browser`.
- `QuotaPollerCredentials.organizationUuid`, forwarded to `fetchQuota()`.
- `quotaExtraUsageSchema` accepts `balance` and `balanceExpiresAt`; persisted snapshots carry them.

## [0.30.2] - 2026-11-03

### Fixed

- Codex child-rollout tool origins retain their workspace when embedded ancestor metadata is present, and metadata headers larger than 256 KiB no longer hide sessions or parent links (#20).
- Codex completed-item IDs now resolve to their session and prompt, with optional enclosing-call metadata when matching turn and call boundaries establish the relationship (#19).

## [0.30.1] - 2026-11-02

### Changed

- **Version bump to 0.30.1**: No functional changes. This release only keeps the shared library in lockstep with the VS Code extension and CLI (which add update notifications this cycle); the published API and behavior are identical to 0.30.0.

## [0.30.0] - 2026-11-01

### Added

- **Codex subagent activity (opt-in).** `CodexRolloutParserOptions.includeSubagentActivity` turns Codex's `SubAgentActivity` records (`started`, `completed`, `interacted`, `interrupted`) and `FINAL_ANSWER` agent messages into `system` events with `origin: { kind: 'subagent-activity' }`. Read them with `subagentActivityFromEvent()` / `isSubagentActivitySystemEvent()`; `describeSubagentActivity()` and `parseCodexAgentMessageText()` help display them. The Codex reader turns the option on; transcripts, context sources and the aggregator's counters skip these events.
- **Codex subagent lifecycles.** `EventAggregator` follows `spawn_agent` from its `{"task_name"}` launch to `completed` or `FINAL_ANSWER` (matched by agent path); `followup_task` reopens a child, `interrupt_agent` stops it, and a failed spawn is `failed`. `isCodexSubagentSpawnTool()` and `parseCodexSpawnLaunch()` are exported.
- **Codex child discovery.** `scanSubagents()` recurses to every depth and reports `SubagentStats.filePath`, `spawnToolUseId`, `agentNickname`, `agentPath`, `parentAgentId`, `depth` and `endedCleanly`, with stats from the child's own records. `CodexDatabase.getSpawnedDescendantThreads()` and `isCodexSubagentThread()` are exported.
- **Settling agents that never report.** `EventAggregator.applySubagentEvidence({ agentId?, toolUseId?, finished?, stoppedByUser? }, timestamp)` lets a host apply meta-file evidence. In-stream evidence settles running agents too: `agents_killed` system lines (`SystemSessionEvent.subtype` is kept), stop notices (`parseAgentsStoppedNotice()`, `agentsStoppedNoticeFromEvent()`) and post-compaction task status (`taskStatusFromAttachment()`, `taskStatusFromEvent()`, `isTaskStatusSystemEvent()`). `SubagentLifecycle` gains `settledBy` and `agentPath`. `resolveSubagentDisplayState(lifecycle, trace?, { now, parentLastActivity })` adds the reversible display states `finished-unreported` (clean end, quiet for `SUBAGENT_UNREPORTED_QUIET_MS`) and `ended` (parent idle for `SUBAGENT_PARENT_IDLE_ENDED_MS`); `subagentDisplayLabel()` names them. `SubagentTrace` gains `lastActivityAt` and `endedCleanly`. `EventAggregator.getLastEventTime()` is a cheap getter.
- **Compressed Codex rollouts (opt-in).** `includeCompressedRollouts` on `createSessionProviders()` / `CodexProviderOptions`, `collectPromptHistory()`, `collectSessionPromptHistory()` and `findToolCallOrigins()` reads `.jsonl.zst` rollouts when `zlib.zstdDecompressSync` exists (`isZstdDecompressionAvailable()`), and skips them with a diagnostic otherwise. `readRolloutText()`, `readRolloutBuffer()`, `resolveRolloutPath()`, `isCompressedRolloutPath()` and `COMPRESSED_ROLLOUT_SUFFIX` are exported; `walkRolloutFiles()` and `findCodexRolloutFile()` take `includeCompressed`. Live tailing stays `.jsonl`-only, and a `.jsonl` is preferred over its `.zst` twin.
- **Reader resets.** Optional `SessionReader.lastReset()` returns `{ reason: 'truncated' | 'rewritten' | 'replaced', previousPosition }` for the last restart.

### Fixed

- **Rewritten or replaced session files.** The Claude Code and Codex readers check the open file's identity and first 4 KiB on every changed read, as `createJsonlTail()` does, and restart from 0 when the file was rewritten or replaced, not only when it shrank. `ProviderReaderSessionWatcher` and `SessionMonitor.poll()` checked `wasTruncated()` before reading, which counted a truncated file's events twice (and left `SessionMonitor`'s aggregator wrong); both now read first and reset before delivering the replay.
- **Codex child rollouts.** Records a forked child inherits from its parent (before `subagent_history_start_ordinal`, after an embedded ancestor `session_meta`) are no longer parsed as the child's, and the child's own first `session_meta` is kept. Inherited tool calls were counted in subagent stats; token totals were unaffected.
- **Codex active-session detection** skips subagent threads.

### Changed

- `PermissionMode` (and `permissionModeSchema`) add `'auto'` and `'dontAsk'`; unknown future modes are still dropped rather than rejected. `EventAggregator` now tracks the mode from followed events too.
- `SessionReader.wasTruncated()` is true whenever the last `readNew()` restarted from offset 0: after a truncation, a rewrite or a replacement.
- `isSubagentSpawnTool()` also matches Codex `spawn_agent`. `SUBAGENT_SPAWN_TOOL_NAMES` and `isAssistantTurnSubagentTool()` stay Claude Code-only.
- With `includeTaskNotifications`, `extractSessionEvents()` and the JSONL watcher also emit `system` events for post-compaction `task_status` attachments and stop notices. The Claude Code provider's reader turns it on, so its consumers can see these rare events.
- `classifyTool()`: `wait` is `other` (Codex code-mode cell waits) and `interrupt_agent` is `subagent`.
- `SNAPSHOT_SCHEMA_VERSION` is 7, so saved aggregator snapshots replay once.

## [0.29.1] - 2026-11-01

### Fixed

- **Claude Code `Agent` spawns are tracked.** Claude Code renamed its subagent tool from `Task` to `Agent`. `EventAggregator`, the subagent trace parser and scanner, the `Agent` tool summary and `isAssistantTurnSubagentTool()` recognize both names (OpenCode's `task` still maps to `Task`).
- **Background agents complete when they finish, not at launch.** An `Async agent launched` result keeps the lifecycle running and records the agent id; a `<task-notification>` completes it with `outcome: 'completed' | 'failed' | 'killed' | 'stopped'`. An interim notification keeps or puts the agent back to running. A foreground spawn still running at a snapshot completes after `restore()`.
- **Unknown permission modes no longer drop events.** `extractSessionEvents` rejected every line whose `permissionMode` it didn't know, such as Claude Code's `auto`, losing prompts, tool results and notifications. The unknown mode is now dropped and the line kept; `PermissionMode` is unchanged.
- **Lookups keyed by ids that match `Object.prototype` members.** `getModelPricing`, `resolveModelPricing` (which returned no `provenance` for `constructor` and `__proto__`), `getModelContextWindowSize` / `resolveModelContextWindow`, `getModelInfo`, `normalizeToolName`, `formatToolSummary` and `parseZaiQuotaError` read only own keys, and catalog, observed-window and LiteLLM tables store a `__proto__` id as data.
- **Snapshot resume can verify the source file.** `isSnapshotValid(snapshot, size, sourcePath)` also checks the file's identity, the digest of its first 4 KiB and the newline before the offset, and rejects a snapshot without `sourceCheckpoint`; without `sourcePath` it behaves as before. Restoring `readerState` keeps the Claude usage deduper and the Codex parser state, so a response split across the snapshot point is counted once.

### Added

- `isSubagentSpawnTool()`, `SUBAGENT_SPAWN_TOOL_NAMES`, `parseTaskNotification()`, `taskNotificationFromEvent()`, `isTaskNotificationSystemEvent()` and the `TaskNotification` / `SubagentOutcome` types (root and `browser`).
- `extractSessionEvents(raw, { includeTaskNotifications })` (`ExtractSessionEventsOptions`, also from `sidekick-shared/schemas`) and `CreateWatcherOptions.includeTaskNotifications`. When enabled, Claude Code's mid-turn `queued_command` task-notification attachments become one `system` event with `origin: { kind: 'task-notification' }`. The Claude Code provider's reader enables it; the default is off.
- `SubagentLifecycle.agentId` / `background` / `outcome`; `SubagentTrace.filePath` / `spawnToolUseId` / `parentAgentId` / `background` / `finished` / `stoppedByUser`. `readAgentMeta()` (type `AgentMeta`) also returns `toolUseId`, `parentAgentId`, `requestShape`, `finished` and `stoppedByUser`. `scanSubagentTraces` links traces exactly by meta `parentAgentId` and spawn id before falling back to heuristics.
- `captureJsonlCheckpoint(filePath, offset)` and `verifyJsonlCheckpoint(filePath, checkpoint)` (root and `node`); `SessionSnapshot.sourceCheckpoint` and `readerState`.
- Optional `getResumeState()` / `restoreResumeState(state)` on `SessionReader` and `SessionWatcher`, implemented by the Claude Code and Codex readers and the JSONL and reader-backed watchers. `ClaudeUsageDeduper.exportState()` / `importState()` (`ClaudeUsageDedupeState`) and `CodexRolloutParser.exportResumeState()` / `importResumeState()` (`CodexRolloutResumeState`). `CodexReader.seekTo()` defers its re-parse to the first read, which a successful `restoreResumeState()` makes unnecessary.

### Changed

- `SubagentTrace.parentToolUseId` holds the spawning tool-use id from Claude Code's meta file when present, as its documentation says. Heuristic links keep storing the parent's agent id there and also set `parentAgentId`; top-level traces are those without a parent agent.

## [0.29.0] - 2026-11-01

### Fixed

- **OpenCode usage on the OpenAI provider is no longer under-counted.** OpenCode stores every token bucket separately for every provider: input without cached tokens since 2025-11, output without reasoning since 2026-04. The parser still treated `openai` messages as cache-inclusive with reasoning inside output, so it subtracted cache reads from input a second time and never billed reasoning. It now reads the layout from the message's stored `total` (older layouts are still recognized) and defaults to the current one.
- **Cache tokens from OpenCode's older file storage are now counted.** Messages in that storage keep cache counts under `tokens.cache`, and the parser had ignored them.

### Added

- **Lean subpaths.** Every new subpath has types, a CommonJS build and a tree-shakable ES-module build, and a contract test pins each one's module set to the root's bindings.
  - `sidekick-shared/pricing`: pure, 8 modules, no Zod. Model pricing and identity, usage normalization and cost, cost provenance, cost/token/duration formatting, and text token estimates.
  - `sidekick-shared/codex`: Node only, 13 modules, no Zod. Codex homes and child-process env, `auth.json` helpers, credential-store mode, `findCodexRolloutFile()`, `codexRolloutOrigin()`, auth-status parsers and atomic JSON writers.
  - `sidekick-shared/providerFailure`: pure, 1 module.
  - `sidekick-shared/statusline/payload`: pure, 2 modules. The status-line stdin parser without the account, credential and snapshot code the full `statusline` entry loads.
- **Usage events.** `collectUsageEvents()` events gain:
  - `tokens.reasoningTokens`
  - `promptOrdinal`: the prompt the call answered, using the same ordinals as `collectPromptHistory()` with default bounds
  - `requestId`: the provider message id; Codex has none
  - `subagent: { agentId, parentSessionId }`: Claude Code subagent transcripts, and Codex forks and spawned subagents

  Priced cost is unchanged.

- **`bucketUsage()`:**
  - a `session` group dimension
  - `pricedCostUsd`, null when no call in the row was priced
  - `reasoningTokens`
  - `excludeSynthetic`
  - `modelKey: 'canonical'`, which merges model spellings into one row
- **`findToolCallOrigins({ ids, workspacePaths, since })`** (Node) maps Claude Code `tool_use` ids and Codex `call_id`s to their session, file, time, tool name and the prompt ordinal they answered. Subagents and forks count against the parent's prompts.
  - Workspace scoping and session keys match prompt history.
  - Only lines containing a wanted id are parsed, and the walk stops once every id is found.
- **Model identity and pricing:**
  - `canonicalModelId()` strips provider/region prefixes, Bedrock and Vertex forms, date suffixes, `-latest` and `[1m]`.
  - `isMovingModelAlias()`.
  - `parseModelId().variant` for GPT tier names, and `compareModelIds()` ranks astra > sol > terra > luna within a version.
  - `registerModelPricing(entries, { onlyIfMissing })` / `clearRegisteredModelPricing()` add a local price layer (provenance `source: 'registered'`). It survives LiteLLM hydration and imported catalogs and is never exported in catalog snapshots.
  - `getPricingCatalogInfo()` reports the active catalog source (`static`, `litellm`, `stale-cache`, `imported`), when it was fetched, and a stable `digest`. `HydrateResult` gains `digest`.
- **Cost provenance:** `costSourceFromPricingProvenance()`, and `mergeCostComponents()`, which ignores components not seen yet and zero-token unpriced parts. `formatCost(value, { source })` renders null or unpriced as "—" and estimates with " (est.)"; numeric output is unchanged.
- **Provider failures:** `diagnoseProviderFailure()` decodes Codex `codexErrorInfo` in string or object form (`decodeCodexErrorInfo()`, `CODEX_ERROR_INFO_KINDS`). Every diagnosis gains `retryable`, optional in the type and schema. Evidence for inputs without `codexErrorInfo` is unchanged.
- **Auth status parsers:** pure `parseClaudeAuthStatus()` for `claude auth status --json` and `parseCodexLoginStatus()` for `codex login status`. The Codex profile code now uses the latter.
- **Prompt history:**
  - `collectPromptHistory({ includeText: false })` returns metadata only. Ordinals, cursors and exclusions are identical in both modes, and cursors resume across modes.
  - `PROMPT_HISTORY_ORDINAL_MAX_RECORD_BYTES` documents that ordinals are only comparable with the default record bound.
- **`codexRolloutOrigin()` / `codexSpawnParentFromSource()`:** pure fork and subagent detection from a rollout's `session_meta`.
- **`createJsonlTail()`:**
  - `onRewrite: 'restart' | 'end'`
  - `noFollow` (`JsonlTailSymlinkError`)
  - `checkpoint()` / `resumeFrom()`, which survive a restart
  - an async `read()`
- **`CodexRolloutParser`:** `maxPendingBytes`, `metadataOnly`, and `getPendingStats()`.
- **`installCredentialGuard({ preserveEnv })`** keeps listed variables when they point at safe locations, and throws when one points at a real home.
- **More exports:** `ProviderId` on `sidekick-shared/browser`. On `sidekick-shared/node`: `codexRefreshFingerprint()`, `compareCodexAuthFreshness()`, `getCodexCredentialStoreMode()`, `forceFileCredentialStore()` and the atomic JSON writers.

### Changed

- **Usage cache v3.** `USAGE_CACHE_VERSION` is 3, and files are named `*.v3.json`, so a 0.28 reader sharing `usage-cache/` and this version never overwrite each other. The first collection after upgrading re-reads each session once, and old files age out through the existing LRU pruning.
- **Transcript projections.**
  - Tool items gain `rawToolName` / `mcpServerName`, and projected `input` no longer carries internal `_sidekick*` keys. Raw `SessionEvent`s are unchanged.
  - HTML reports show the raw tool and MCP server instead of those keys.
  - The transcript schemas accept the new fields.
- **Lighter bundles.** `formatCost()` moved to the `formatting` module (still exported from `modelInfo`), and table-derived pricing lookups are lazy. A tree-shaken bundle that imports only `formatCost()`, `shortModelName()` and `parseModelId()` drops from 12.7 KB to 2.1 KB minified.
- `shortModelName()` / `getModelDisplayInfo()` use `canonicalModelId()`, so date-suffixed and provider-prefixed ids show their family label.
- `findCodexRolloutFile()` lives in the light rollout-helpers module; it is still exported from the provider.

## [0.28.3] - 2026-10-31

### Fixed

- **`fetchQuota()` marks a missing window instead of reporting 0%.** Claude Ultra (formerly Max 20x) has no 5-hour limit since 2026-10-30, and the usage endpoint returns `five_hour: null`. `fetchQuota()` read that as `{ utilization: 0, resetsAt: '' }`, the same as an idle window. Null or missing windows are now `{ utilization: 0, resetsAt: '', absent: true }`, with no projection; consumers that ignore `absent` see the old values.
- **`writeQuotaSnapshot()` no longer freezes a provider's snapshot.** It kept the sample with the later first-window reset, so once that window disappeared or reset without restarting, every newer sample (empty reset) lost and readers kept the pre-change numbers. An existing window that had already reset at the newer sample's capture time now yields. A newer capture wins when a window appears or disappears (`absent` changes). Status-line and history writes keep an API sample's `planLabel`, `planType`, `extraUsage`, and still-running extra meters.
- **`quotaFromStatuslinePayload()` no longer resurrects expired windows.** It copies a missing window from the fallback only when the fallback is `absent` or has not reset yet.
- **`resolveQuota()` and `resolveZaiQuota()` report an expired cache.** A snapshot whose every window has reset since is returned as unavailable, with an error naming its date and age, instead of as live numbers.
- `evaluateQuotaThresholds()` never alerts on an absent window. Quota-history daily averages count only samples where the window exists, and history samples keep `absent`.
- `formatStatusline()` leads with the second window when the first is absent, shows its reset day when more than a day away, never prints the current time for an empty reset, and labels windows from `windowMs`.
- Codex quota from `quotaFromCodexRateLimits()` names windows by `window_minutes` (`5-Hour`, `Weekly`), falling back to `Primary` / `Secondary`. It sets `windowMs` and marks a null window `absent`.

### Added

- `quotaStateFromClaudeUsagePayload()` parses the usage endpoint's server-driven `limits[]` meters into `QuotaState.limits`: `QuotaLimitRow` with kind, group, a derived label such as `7-Day (Fable)`, utilization, reset, window length, projection, scope, severity, the headline pick, and `weekly_scoped_shares` allowances. Older servers' `seven_day_opus` / `seven_day_sonnet` / `seven_day_overage_included` fill it instead. It also parses `extra_usage` into `QuotaState.extraUsage`, and a missing headline window is filled from its `session` / `weekly_all` meter.
- `fetchQuota(token, { plan })` and `withClaudePlan()` stamp `planType` and `planLabel` from credential plan facts. `claudePlanLabel()` maps `default_claude_max_20x` to Ultra and `default_claude_max_5x` to Max. `resolveQuota()` passes the plan automatically, and `QuotaPoller`'s `getAccessToken` may return the credentials record (`QuotaPollerCredentials`) to do the same.
- Pure helpers on the root and `sidekick-shared/browser`: `quotaWindowApplies()`, `quotaWindowHasData()`, `quotaWindowLabel()`, `quotaWindowShortLabel()`, `extraQuotaRows()`, `formatExtraUsage()`, and `claudePlanLabel()`. Also `quotaSampleExpired()`, plus `quotaHistoryWindow()` on the root and statusline entries.
- Schemas: `quotaWindowSchema` gains `absent` / `windowMs`, `quotaStateSchema` gains `limits` / `extraUsage` / `planLabel` (`quotaLimitRowSchema`, `quotaExtraUsageSchema`), history samples gain `absent`, and `state.json` gains window `absent` plus quota `planLabel` / `extraLimits` (`stateFileQuotaLimitSchema`; `schemaVersion` stays 1).

## [0.28.2] - 2026-10-30

### Fixed

- Add verified offline pricing and context baselines for GPT-6.1 Sol/Terra, Claude Sonnet/Haiku 5.5 (dashed and dotted), Gemini 4 Argon/3.8 Flash, DeepSeek Flash/V4 Pro (including accepted Flash aliases), and GLM-5.3/Flash/FlashX. Direct-provider IDs resolve offline too. Preserve runtime overrides and observed account limits; document standard/short-context rates, DeepSeek peak rates, and Gemini promotions. Fixes #18.

## [0.28.1] - 2026-10-18

### Fixed

- **`installCredentialGuard()` keeps `promisify(execFile)` working.** The guard replaced `child_process.execFile` and `exec` without Node's `util.promisify.custom`, so `promisify(execFile)(...)` resolved to the bare stdout string and `const { stdout } = await promisify(execFile)(...)` read `undefined`. The guarded functions now carry a guarded `promisify.custom` that delegates to Node's own, so it resolves to `{ stdout, stderr }` again, rejects with an error carrying `stdout` / `stderr`, and keeps `.child`; a blocked binary on the promisified path is recorded and rejects.

## [0.28.0] - 2026-10-18

### Added

- **Tree-shakable ES modules for bundlers.** Every exports subpath gains a `module` condition pointing at an ES-module build in `dist/esm/` (esbuild, Vite, Rollup, and webpack read it ahead of `import`/`require`). Node never reads `module` and keeps loading CommonJS, so a process cannot hold two copies of module state; `./dist/esm/*` is blocked from the `dist/*` wildcard. One helper from `/node` now bundles in hundreds of bytes instead of about 366 KB.
- **Narrow-entry exports.** `sidekick-shared/browser`: `CodexRolloutParser` (with `DEFAULT_MAX_TRACKED_TOOL_CALLS` and `CodexRolloutParserOptions`), the Codex tool-name helpers, the session-event and Codex rollout types (including `CompactionEvent` and `ContextAttribution`), `isAggregateCodexLimit()`, `isHumanPrompt()` / `humanPromptText()` and the human entrypoint lists, `renderHandoffUrlTemplate()`, the provider-failure identifier arrays, `ASCII_CHARS_PER_TOKEN`, and `classifyTool()`. `sidekick-shared/node`: `getLiveClaudeHome()`, `getDefaultClaudeHome()`, `isDefaultClaudeHome()`, `getClaudeProjectsDir()`, `getSystemCodexHome()`, `getCodexMonitoringHomes()`, `resolveSidekickCodexHome()`, `getCodexExecutionEnv()`, `getCodexSessionsDirs()`, `getConfigDir()` / `CONFIG_DIR_ENV_VAR`, `encodeClaudeWorkspacePath()` / `getClaudeSessionDirectory()`, `resolveWorkspaceRoots()`, `resolveWorktreeMainRepo()` / `discoverWorktreeSiblings()`, and `createJsonlTail()`.
- **`sidekick-shared/testing`.** `installCredentialGuard()` keeps a test process away from the real `security` / `claude` / `codex` binaries and the real Claude, Codex, and Sidekick homes (framework-free; Node 20.16+, or CommonJS on older Node; temp home removed on exit; `SIDEKICK_CONFIG_DIR` cleared), plus the Claude Code and Codex session-log builders. The internal vitest setup is now a thin shim over it.
- **Provider-failure schema.** `PROVIDER_FAILURE_CODES`, `PROVIDER_RECOVERY_ACTIONS`, `PROVIDER_CREDENTIAL_KINDS`, `PROVIDER_AUTHENTICATION_STATES`, `PROVIDER_AUTHENTICATION_SOURCES`, and `PROVIDER_FAILURE_EVIDENCE_SOURCES` define the existing union types, and `providerFailureDiagnosisSchema` (plus the evidence, authentication, and retry-after schemas) on `sidekick-shared/schemas` is built from them.
- **Prompt-history change reporting.** `collectPromptHistory()` results add `changed`, `progressed`, and `roots`; entries, whole sessions, `unread`, and `changed` carry an opaque `sessionKey`; `collectSessionPromptHistory()` accepts `sessionRefs` matched on (provider, sessionId) or one file; `isPromptHistorySessionSettled()` and `parsePromptHistoryCursor()` are exported.
- **Tool categories on signals.** `classifyTool(name, { mcpServer })` and `TOOL_CATEGORIES`; prompt-history signals that name a tool carry `toolCategory` and, for MCP calls, `mcpServer` (Codex's `invocation.server` / `server` was dropped before).
- **Multi-root usage.** `collectUsageEvents({ workspacePaths, includeWorktrees })` lists several roots in one call and counts each session file once; results add `roots`, and events add `filePath`.
- **Bounded JSONL tail.** `createJsonlTail()` gains `maxReadBytes` (1 MiB chunks), `maxLineBytes` (16 MiB, longer lines skipped and reported), each line's `{ offset, length }` as `onEvent`'s second argument, and `onReset({ reason, previousOffset })` for `truncated`, `rewritten` (first 4 KiB or the byte before the resume point changed), and `replaced` (another inode) files.
- `SessionWatcherCallbacks.onReset`: the JSONL and provider-reader watchers call it when the session file is truncated, rewritten, or replaced and its events are delivered again from the start.
- `getCodexSessionsDirs()`, `CODEX_SESSIONS_SUBDIR`, `CODEX_ARCHIVED_SESSIONS_SUBDIR`, and `CodexDbThread.archived` / `archived_at`.

### Fixed

- **`CLAUDE_CONFIG_DIR`.** Claude session discovery, path resolution, provider detection, doctor, plans, and debug logs hard-coded `~/.claude`; they now use the live Claude home, as every credential and identity read already did.
- **Archived Codex rollouts.** Rollout lookup, listings, and watch roots include each home's `archived_sessions/`, and a prompt-history cursor entry follows a session whose file moved there (when the new file starts with the recorded head) instead of re-reading it as new. An `archived_sessions/` directory created after a watcher starts is picked up by its catch-up poll.
- `getCodexExecutionEnv(baseEnv)` keeps a non-blank `CODEX_HOME` from `baseEnv`.
- `CodexRolloutParser` bounds its emitted-tool, expanded-patch, and pending exec/MCP tables (`maxTrackedToolCalls`, default 4096).
- The session watcher resets its Claude usage de-duplication and Codex state when its tail starts over.

### Changed

- `sidekick-shared/node` no longer reaches the account-switching modules: Codex home resolution moved to `codexPaths` (re-exported from `codexProfiles`), and prompt history lists files through standalone `listClaudeSessionFilesAsync()` / `listCodexSessionFilesAsync()` instead of constructing providers (`collectPromptHistory` bundles in 30 KB instead of 170 KB).
- `estimateTextTokens()` counts a leading ASCII run without regex tests (about 15× faster, identical results).

## [0.27.6] - 2026-09-26

### Fixed

- **One usable copy per Claude refresh-token chain.** Claude Code rotates the refresh token on every refresh, so a second usable copy of a login invalidates the first ("Not logged in · Please run /login").
  - **Keychain writes** use Claude Code's method: `-X <hex>` through `security -i` up to 4032 bytes, argv beyond. The old `-w '<json>'` line was silently truncated at 4095 bytes once `mcpOAuth` grew. Every write is read back; a mismatch or an unverifiable read-back throws `ClaudeCredentialWriteError`. Reads and deletes pass the account name like Claude Code, and profile items carry a `sidekick-agent-hub:<dir>` comment.
  - **The live account keeps no profile-home credential.** `storeClaudeProfileCredentials()` is the chokepoint: for the live account it writes only the private backup and the sidecar. `syncLiveAccountState()` removes a leftover copy (`report.claude.demoted`) and installs it first when it is strictly newer than live (`repaired`). It also refuses to fold when the live credential's fingerprint belongs to another profile.
  - **Guarded live writes.** Only `installIntoLiveClaudeStore` writes the live store, after `decideLiveClaudeWrite()`: a switch requires the outgoing login captured (mandatory even with `force`), a re-login requires a strictly fresher credential of the same account, and a rollback never clobbers a store that changed. The installed blob keeps live's `mcpOAuth` and swaps `claudeAiOauth`; profile copies hold `claudeAiOauth` only.
  - **Switch.** Holds Claude Code's refresh locks (`<home>/.oauth_refresh.lock` plus the legacy lock), re-checks the live fingerprint before installing, and writes `accounts/claude/switch-journal.json`. The next sync finishes or rolls back an interrupted switch from the live fingerprint (`report.claude.journal`). Sidecars record `refreshFp`, and read-only probes keep the recorded `source`.
  - **`readStoredClaudeAccount()`** is read-only and returns the fresher of the profile store and the backup. `reconcileClaudeAuthState()` skips the live account.
  - **Keep-alive** skips the live account, a copy with the live refresh token, `live-sync` provenance, a profile without its own copy, and a copy older than its backup. It takes a lease under the swap lock that makes a switch to that account refuse until it is done.
  - **Login homes** are recorded in the ledger before the CLI runs, and `finalizeAccountLogin`, `spawnAccountLogin`, and `cleanupAbandonedClaudeLogins` (authenticated logins after 24 h) delete their Keychain item on every exit.
  - **`getAccountLaunchEnv()`** points the live Claude account at the live home and restores an inactive profile from its backup (skip with `restoreBackup: false`).
  - **Leftover Keychain items.** Running against a throwaway `SIDEKICK_CONFIG_DIR` with the real `HOME` no longer creates a Keychain item for the live login.
  - **Profile-home shells.** When `CLAUDE_CONFIG_DIR` points at a Sidekick profile home (a shell from `sidekick accounts env` or `shell`), `syncLiveAccountState()` reports `claude.skipped: 'managed-home'` as it does for Codex, `applyClaudeProfileToLiveHome()` refuses, and `inspectClaudeCredentialStores()` reports no live duplicate, so that profile's only usable copy is never demoted.
- **Codex OAuth credential safety:** private byte-preserved backups, shared live-write guard policy, verified outgoing capture, journal recovery, and non-bypassable consumer/lease checks replace duplicate profile credentials and timestamped stashes. Live launches use the live home. Codex keep-alive uses the official app-server refresh request and requires a verified credential advance. Sign-in homes are separate and cleaned up after use. Added `inspectCodexCredentialStores`, `repairCodexCredentialStores`, `readStoredCodexAccount`, `syncCodexLiveStateAsync`, and non-persisting health inspection (`persist: false`). File storage is required, and unrelated MCP data is preserved.

### Added

- `readClaudeCredentialStore()` (`ok` / `absent` / `corrupt` / `error`), `decideLiveClaudeWrite()`, `claudeRefreshFingerprint()`, `claudeLoginOnly()`, `mergeClaudeLoginIntoLive()`, and `ClaudeCredentialWriteError`.
- A ledger of credential homes (`accounts/claude/credential-homes.json`, `readClaudeCredentialLedger()`), plus `inspectClaudeCredentialStores()` and `repairClaudeCredentialStores({ dryRun })`: `orphan`, `live-duplicate`, `corrupt`, and `stale-entry` findings. Ownership is proven by the ledger, the comment tag, or the profile directory, never by name.
- `discardAccountLogin(provider, loginId)` and `writeAccountLauncher(name, provider, accountId)`.
- `ProviderSyncReport` gains `demoted`, `repaired`, and `journal`, and the sidecar gains `refreshFp`; the schemas are updated.

### Changed

- `writeActiveCredentials()` throws without a config directory. `deleteStoredCredentials()` returns whether the store is gone.
- Deprecated: `writeLauncher()`, `applyActiveClaudeToLiveHome()` (now a guarded re-login that refuses another account), and `resolveActiveClaudeHome()` (the live home for the live account).
- A global test guard (`src/testing/credentialGuard.setup.ts`, also used by the CLI and extension suites) fails any test that reaches the real `security`, `claude`, or `codex` binaries or real homes.

## [0.27.5] - 2026-09-23

### Added

- `collectSessionPromptHistory()` (`sidekick-shared/node` and the package root, not the browser entry) returns every human prompt of each matching Claude Code or Codex session, grouped by session.
  - **Consistency.** Sessions are read from the start with the scanners of `collectPromptHistory()`, so text, fail-closed scope, first-call model and usage, and ordinals are identical.
  - **Selection.** `sessionIds`, `since` (file modification time only; returned sessions are whole), and `limit` (most recent sessions with prompts).
  - **Session fields.** `startedAt`, `lastActivityAt`, `cwds`, `gitBranches`, `models`, and completeness (`complete`, `truncated`, `droppedPrompts`, `excludedRecords`).
  - **Opt-in content.** `include.replies` adds the agent's last text for each prompt's turn (for Codex, `task_complete.last_agent_message` first). `include.signals` adds `interrupt`, `toolRejected` (Claude only, with the typed rejection reason in full), `toolError` (tool name plus error text cut to 1024 characters), `compaction`, `apiError`, and `rollback`, each with the ordinal of the prompt it followed.
  - **Scope.** Replies and signals that follow an out-of-scope prompt are dropped.
  - **Bounds.** `maxSessions`, `maxSessionBytes` (default 256 MiB), `maxTotalBytes` (default 256 MiB), `maxRecordBytes`, `deadlineMs`, and `signal`. A session that `maxSessions`, `maxTotalBytes`, `deadlineMs`, or `signal` interrupts, or that changes while it is read, is listed in `unread`, never returned partially; a session over `maxSessionBytes` is returned with `truncated: true`.
- New exported types: `CollectSessionPromptHistoryOptions`, `PromptHistorySession`, `PromptHistorySessionPrompt`, `PromptHistorySessionRef`, `PromptHistoryReply`, `PromptHistorySignal`, `PromptHistorySignalKind`, `SessionPromptHistoryBound`, `SessionPromptHistoryBounds`, `SessionPromptHistoryInclude`, `SessionPromptHistoryResult`, and `SessionPromptHistoryStats`.

## [0.27.4] - 2026-09-23

### Added

- `sidekick-shared/node` exports `createSessionProviders()`, the `CreateSessionProvidersOptions` / `CreateSessionProvidersResult` types, `SYNTHETIC_MODEL`, and the `ProviderId` / `SessionProviderBase` / `SessionProviderDiagnostic` types, re-exported from their own modules. `collectUsageEvents()` callers no longer need the package root, a CommonJS barrel that bundlers cannot tree-shake (about 420 KB minified saved in one esbuild consumer). Root exports are unchanged.
- `CollectUsageEventsOptions.signal` (optional `AbortSignal`): `collectUsageEvents()` checks it before listing sessions and between sessions, and rejects with the signal's reason (`AbortError` by default). Only fully read sessions are cached. Without a signal nothing changes; counting, pricing, and the cache format (`USAGE_CACHE_VERSION` 2) are the same.
- A packaging test walks every relative `require` reachable from `dist/node.js` and fails if it reaches `dist/index.js`.

## [0.27.3] - 2026-09-23

### Fixed

- Claude Code split lines are counted once. `ClaudeCodeReader` runs every event through the new `ClaudeUsageDeduper`: the first line of a `message.id` carries its usage, identical repeats lose `usage`/`normalizedUsage`, and a repeat that grew (streamed `output_tokens`) carries only the growth with `message.usageKind: 'correction'`. `EventAggregator` adds corrections to tokens, cost, and per-model tokens without counting a call, context sample, or compaction; the usage cache merges them into their message's record. The CLI follow watcher (`JsonlSessionWatcher`) and `eventBridge` apply the same rule and carry `FollowEvent.usageKind`.
- Codex duplicate `token_count` events are counted once. New `resolveCodexCallUsage(info, previousTotal)`: an unchanged `total_token_usage` yields no usage (rate limits still pass through), a missing `last_token_usage` yields the growth of the cumulative total instead of the total, and a total that drops re-baselines. Used by `CodexRolloutParser` and the Codex branch of `JsonlSessionWatcher`, which also splits cached input into `cacheTokens` now.
- `sessionMessageSchema` accepts `stop_reason: null` (normalized to absent); such lines used to fail validation and drop the whole event.
- `<synthetic>` Claude messages carry no usage, so they add no call, unpriced model row, or heuristic compaction.
- Codex `scanSubagents()` finds spawned subagents through the new `CodexDatabase.getSpawnedChildThreads()` (`threads.source`), and `getThreadsByForkedFromId()` only queries when the column exists. The filesystem fallback also matches `source.subagent.thread_spawn.parent_thread_id`.
- `SubagentStats` from every provider (Claude scanners, Codex, OpenCode) now fill `cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens`, and `totalTokens` from normalized, deduplicated usage. Claude scanners read `agent-*.meta.json` (`readAgentMeta()`). Parsed subagent transcripts are cached by size and mtime.
- Timeline `metadata.tokenCount` and the HTML report's per-message tokens are cache-inclusive totals instead of input + output.

### Added

- `sessionTokenTotals`: `collectSessionTokenTotals(provider, sessionPath, { mainThread? })`, `combineSessionTokenTotals()`, `readMainThreadTokenTotals()`, `scanSessionSubagents()`, `subagentTokenTotals()`, and the `SessionTokenTotals` / `SubagentTokenSummary` types: main thread, per-subagent, subagent total, and combined, in the `summarizeTokens` vocabulary.
- `formatTokenBreakdown(summary, fmt?)`; `TokenSummary.reasoning` and `billedOutsideBuckets`; `TokenTotalsLike.reasoningTokens`; labels `TOKEN_MAIN_THREAD_LABEL`, `TOKEN_SUBAGENTS_LABEL`, `TOKEN_SESSION_TOTAL_LABEL`. `sumTokenTotals()` sums `reasoningTokens`, and `totalTokens` when every record has one.
- `formatSessionText`/`formatSessionMarkdown`/`formatSessionJson` and `HtmlReportOptions` accept `subagents`; the JSON dump adds `tokenSummary` (`mainThread`, `subagents`, `subagentTotal`, `combined`). `readSessionReportInputs()` returns `subagents`.
- `usageKind` on `SessionMessage`, `TokenUsage` (from `extractTokenUsage`), and `FollowEvent`; `StateFileContext.totalTokens` (optional); `CodexDbThread.source`, `agent_nickname`, `agent_role`.
- Exports: `ClaudeUsageDeduper`, `SYNTHETIC_MODEL`, `dedupedRawClaudeUsage`, `normalizeClaudeUsage`, `addUsageToSubagent`, `resolveCodexCallUsage`, `readAgentMeta` (root); the session-total helpers also from `sidekick-shared/node`; `ClaudeUsageDeduper` and `SYNTHETIC_MODEL` from `sidekick-shared/browser`.

### Changed

- `collectUsageEvents()` reads Claude Code subagent transcripts (`<sessionId>/subagents/agent-*.jsonl`) with their parent session, and their sizes and mtimes join the fingerprint. Codex subagents are separate rollouts and are not added twice.
- `USAGE_CACHE_VERSION` is 2 and `SNAPSHOT_SCHEMA_VERSION` is 6, so caches built with the old counting are re-read.
- The text dump's compaction line reads "Context management:" and per-model token columns use "Total (incl. cache)"; the HTML report's "Cache" card is now "Cache hit".

## [0.27.2] - 2026-09-22

### Fixed

- `collectPromptHistory()` streams session files instead of reading each unread range into one buffer. A file whose unread part exceeded `maxFileBytes` used to be skipped on every call; now it is read in 1 MiB chunks up to `maxFileBytes` per call, stops after a complete line, keeps what it returned, and continues on the next call (cursor `backlog: true`), even if its size and mtime are unchanged. Memory stays near one chunk plus one record. Deadline, abort, `maxSessions`, `maxTotalBytes`, and the new `maxEntries` stop at the last complete line the same way instead of discarding the partly read file. The first file of a call always finishes its first record, so a record larger than the budget cannot stall. Lines split only at `\n`, so UTF-8 characters across chunk edges decode exactly; half-written final lines and bytes appended during a call wait for the next call.
- Late answer metadata no longer depends on a replay window. `pending` now keeps `lineBytes`, `timestamp`, and `answer: { status, id?, model?, usage? }` (answer state, never text), the scan continues from the file's offset however far the answer is, and only the prompt's own line is re-read (and verified against its length and timestamp) when the prompt must be returned again. Replays that 0.27.1 dropped for exceeding `maxFileBytes` no longer happen.

### Added

- Bounds `maxRecordBytes` (default 16 MiB; a longer record is skipped as it streams past, without buffering, even across calls while it is still being written) and `maxEntries` (default 10 000), and bound name `'maxEntries'`.
- `PromptHistoryResult.hasMore` (a bound left bytes or files unread) and `exclusions: PromptHistoryExclusion[]` (`{ provider, sessionId, reason: 'oversizedRecord' | 'malformedRecord', offset }`, up to 1000 per call). These are the only permanent exclusions; a prompt inside such a record is lost and consumes no ordinal.
- Stats `sessionsWithBacklog`, `sessionsRewritten`, `recordsOverSizeLimit`, and `recordsMalformed`; types `PromptHistoryAnswerState` and `PromptHistoryExclusion`.
- Rewrite detection: a file that shrank below its offset, whose first 4 KiB digest (`head`) changed, whose resume point no longer follows a newline, or whose pending prompt line no longer matches is read again from the start with fresh ordinals.

### Changed

- The cursor is `version: 3`: sessions gain optional `backlog`, `skipping`, and `head`; `pending` gains `lineBytes`, `timestamp`, and `answer`; the cursor gains `next`, the key of the file a call-wide stop left off at, where the next call starts. Version 1 and 2 cursors are accepted: each file is re-verified once, and a version 2 `pending` prompt is replayed from its line in resumable passes. Files 0.27.1 skipped for size were never in its cursor and are read in full; metadata 0.27.1 already abandoned is not recoverable. A session carried unchanged from an older cursor and not visited keeps its old shape (for example `pending` without `answer`).
- `maxFileBytes` is now a per-file, per-call read budget instead of a skip threshold, and `stats.filesOverSizeLimit` counts files that used it up and continue on the next call.
- The Claude first-answer fallback id for assistant records without `message.id` is the line's byte offset instead of a per-scan line index, so it stays stable across calls.

## [0.27.1] - 2026-09-22

### Fixed

- `collectPromptHistory()` returns a prompt again when its first answering call is written after the prompt was collected. Previously the cursor moved past the prompt and a resumed scan could never attach the answer's `model` / `usage`. Now, while a file's last emitted prompt is not final, the cursor keeps `pending: { ordinal, offset, emitted, state? }`: the byte offset of the prompt's line, a 16-hex digest of the model, usage, and status last returned, and (Codex) the parse state from just before that line. The next call replays from that offset, so the prompt's `provider`, `sessionId`, `ordinal`, `timestamp`, and `text` come from the log again and are never synthesized or renumbered, and returns it only if its metadata digest changed. No prompt or assistant text is stored in the cursor. A replay that would exceed `maxFileBytes` is dropped in favour of the committed offset, and that prompt is not revisited.
- First-answer attribution: Claude split records of the first call replace usage rather than adding it, a later assistant message id, a `tool_result`, or a non-null `stop_reason` closes the first call, later tool-loop calls never replace it, and `<synthetic>` records (API errors, interrupts) are ignored instead of contributing zero usage. Codex closes on the first `token_count` with `last_token_usage`; a `token_count` without usage (rate-limit only) does not. Missing usage stays `undefined`.
- Documentation: cursor keys are path-free, but values are not (Codex `state.cwd` / `gitBranch`), so the cursor is sensitive, local-only state; a file over `maxFileBytes` is skipped and calling again with the same bounds skips it again.

### Added

- `PromptHistoryEntry.metadataStatus`: `pending` (no answering call yet), `provisional` (Claude call seen with `stop_reason: null`), or `final` (complete, or closed without an answer). A prompt closed by the next prompt without an answer is returned once more as `final`. New exported types `PromptHistoryMetadataStatus` and `PromptHistoryPendingPrompt`.

### Changed

- `PromptHistoryCursor.version` is now `2` and sessions may carry `pending`. Version 1 cursors are accepted as input and upgraded; prompts they already returned without metadata cannot be recovered. Unknown versions are ignored (full rescan, same identities).

## [0.27.0] - 2026-09-22

### Added

- `collectPromptHistory(options)` (Node-only; exported from `sidekick-shared/node` and the package root, not `sidekick-shared/browser`) returns the prompts a person typed in Claude Code and Codex sessions whose recorded working directory lies inside `workspacePaths` (realpath-normalized; git worktree siblings are added unless `includeWorktrees: false`). Scope fails closed: each prompt's cwd (Claude: the line's `cwd`; Codex: `session_meta` / `turn_context`) must realpath-resolve to a root or inside one. Entries hold `provider`, `sessionId`, a stable per-session `ordinal` (every human prompt consumes one, in or out of scope), the log-line `timestamp` (lines without one are skipped and counted), full `text`, realpath `cwd`, `gitBranch`, and the `model` / `usage` of the first answering model call. Codex subagent sessions and forked sessions (whose replayed parent history cannot be separated) are skipped. `cursor` is JSON-serializable, keyed without paths, and records `size`, `mtimeMs`, `lastOrdinal`, and a byte `offset` per file; unchanged files are skipped, appended files resume after `lastOrdinal`, and rewritten (shrunk) files are rescanned. `bounds` (`maxSessions` 1000, `maxFileBytes` 16 MiB, `maxTotalBytes` 256 MiB, `deadlineMs` 30 000) and `signal` never throw: hits are listed in `boundsHit`, an interrupted file contributes no entries, and the cursor covers only fully processed files. `stats` reports sessions scanned, skipped unchanged, out of scope, non-interactive, and over the size limit, plus prompts dropped for missing timestamps or scope.
- `isHumanPrompt(message, provider)` and `humanPromptText(message, provider)` classify `CanonicalTranscriptMessage`s. Claude Code: user role, entrypoint in `HUMAN_CLAUDE_ENTRYPOINTS` (`cli`, `claude-desktop`, `sdk-cli`), not meta, sidechain, or compaction summary, `origin.kind` absent or `human`, `promptSource` not `system`, and not tool-result-only, local-command output or caveat, task notification, system reminder, or interrupt marker; slash commands come back as typed (`/review foo`). Codex: user role with injected `AGENTS.md`, `<environment_context>`, `<user_instructions>`, turn-aborted, skill, subagent-notification, and internal-context blocks and `<image>` wrappers dropped. `HUMAN_CODEX_SOURCES` (`cli`, `vscode`, `exec`) is the session-level Codex rule applied by `collectPromptHistory()`.
- `TranscriptSourceProvenance` gains optional `isCompactSummary`, `originKind`, and `promptSource`, and `SessionEventBase` gains `isCompactSummary`, `origin`, and `promptSource`, all preserved from Claude Code JSONL so `readSessionTranscript()` output can be classified without reparsing.

- GPT-6 Sol (`gpt-6-sol`: $2 input / $10 output / $0.20 cached input per 1M tokens) and GPT-6 Luna (`gpt-6-luna`: $0.10 / $0.50 / $0.01) pricing and 1.05M context-window entries.

### Fixed

- Claude Opus 5.5 (`claude-opus-5-5` / `claude-opus-5.5`) is priced at $4 input / $20 output / $5 cache write / $0.20 cache read per 1M tokens with a 1M context window. It previously prefix-matched `claude-opus-5` ($5 / $25 / $0.50), and the LiteLLM catalog has no entry for it.

## [0.26.6] - 2026-09-16

### Added

- `syncLiveAccountState()` reconciles the live Claude Code and Codex logins with the saved profiles: it registers logins the registry has never seen (label = email, `metadata.origin: 'live-sync'`), folds rotated tokens back into their profile when newer, merges duplicate Codex profiles for one workspace (oldest keeps id and label; losers are stashed), and re-points the active pointer. `ensureDefaultAccounts()` runs it at startup after `cleanupAbandonedLogins()`, and `onAccountsChanged()` runs it on filesystem and poll events.
- Per-account credential health: `getAccountHealth()` and `listAccountsWithHealth()` report `fresh | expiring | expired | unknown | missing` with access/refresh expiry from a secret-free `health.json` sidecar written by every credential store; `AccountView` and `AccountHealth` types and schemas.
- `SwitchAccountResult`: switches are two-phase (fold the outgoing login, install, verify by re-reading the store, then move the pointer), refuse targets whose stored credential is `expired`/`missing` (`needsLogin`, `--force` to override), report `runningConsumers` (`claude-cli`, `claude-desktop`, `codex-cli`, `codex-app`, `vscode-extension-host`) with reachability text, and return an `undoToken`; `undoLastSwitch()` and `getLastSwitch()` revert the last switch per provider.
- `detectRunningAccountConsumers()` / `findRunningProcesses()` detect running CLIs and desktop apps on macOS, Linux (`ps`), and Windows (`tasklist`), including npm-installed `claude` under `node`.
- `getAccountLaunchEnv()` builds an isolated `CLAUDE_CONFIG_DIR` / `CODEX_HOME` environment for running a CLI as a saved account without switching; `refreshInactiveAccounts()` is an opt-in keep-alive that refreshes inactive profiles through the official CLIs.
- `getCodexCredentialStoreMode()`; Codex profiles get a `config.toml` forced to `cli_auth_credentials_store = "file"`, and adding an account in keyring mode is refused with the fix.
- `beginAccountLogin()` accepts `existingAccountId` to re-authenticate a saved profile in place and defaults an empty label to the signed-in email; `readClaudeMaxCredentialsRaw()`, `getLiveClaudeHome()`, `claudeKeychainAccountName()`, `deleteStoredCredentials()`, pure `parseClaudeCredentialBlob()` / Codex auth helpers.

### Changed

- Claude logins run `claude auth login` instead of `claude /login` (override with `SIDEKICK_CLAUDE_LOGIN_ARGS`); the isolated home is seeded past first-run onboarding; `spawnAccountLogin` treats `timeoutMs` as an inactivity budget with a 900 s `maxTimeoutMs` ceiling and removes the pending profile on failure.
- The Claude Keychain service suffix hashes the NFC-normalised config directory and the no-argument form follows `CLAUDE_CONFIG_DIR`, matching Claude Code 2.1.x; macOS reads fall back to `.credentials.json` when the Keychain item is missing; the Keychain account name is sanitised like the CLI does.
- Atomic writes retry transient `EPERM`/`EBUSY`/`EACCES` renames on Windows; `credentialIO` file writes go through the atomic writer.
- `prepareCodexAccount` folds a re-add of an already saved login into the existing profile instead of creating a duplicate; the switch preflight warns on stale Codex backups and refuses dead ones.
- `addCurrentAccount` / `removeAccount` keep their read-modify-write in one registry lock through new `*Unlocked` registry helpers.

### Fixed

- Codex profile `config.toml` files get `cli_auth_credentials_store = "file"` at the top level; it was appended after the last `[table]`, where Codex ignored it, so isolated logins on Codex ≥ 0.140 still went to the OS keyring.
- Adding a Codex account whose login is already saved no longer fails with "was not prepared": finalizing an already-finalized profile activates it (or reports success with `activate: false`).
- A Codex switch records the account that was really live as `previousAccountId` (read after the phase-one sync, as the Claude path already did), so undo and rollback return to it instead of to a stale pointer.
- Switching refuses to run while `CLAUDE_CONFIG_DIR` / `CODEX_HOME` point inside sidekick's own profile homes (for example a shell that ran `eval "$(sidekick accounts env …)"`), instead of overwriting that profile with the target's credentials.
- A finished or discarded isolated Claude login deletes its temporary Keychain item instead of orphaning live tokens (macOS).
- `ensureDefaultAccounts()` reports a keyring-mode Codex login as `skipped` rather than `error` and no longer logs it as a failure at every startup.
- `findRunningProcessesSync()` allows a 16 MiB process listing like its async twin, so busy hosts do not silently report no running consumers.
- The Claude live-state fingerprint no longer includes the mtime of `~/.claude.json`, which Claude Code rewrites on nearly every prompt; watch-triggered syncs (and the macOS Keychain read behind them) now run only when the identity or credential file changes, or when the Keychain fold interval elapses.

### Removed

- `setTerminalActiveProfile`, `installShellHook`, `uninstallShellHook`, and `isShellHookInstalled` (no consumers; a global export would silently move the live home). `writeLauncher` / `removeLauncher` remain and now unset `CLAUDE_SECURESTORAGE_CONFIG_DIR`.

## [0.26.5] - 2026-09-15

### Added

- `ObservedSessionCollector` accepts `discover({ limit, since })` and `collect({ limit, since })` bounds, a `minReconcileGapMs` option, and parse-cache bounds `maxCacheEntries` (default 20,000) and `maxCacheBytes` (default 128 MiB).
- `DirectoryListingCache` and `splitWatchedPath()` are exported from the root and Node entry points with their option and counter types. Session providers may implement `statWatchedSessionFile()`; `ListSessionFilesOptions`, `WatchedSessionFile`, and `SessionEnumerationCounters` describe bounded enumeration and per-file stat results.
- `provider-discovery-completed` is a new info-severity `ObservedSessionDiagnostic` emitted after every discovery pass with `trigger`, `durationMs`, `referenceCount`, `directoriesListed`, `directoriesStatted`, `filesStatted`, and `partial`.

### Changed

- `ObservedSessionCollector.subscribe()` reconciles each recursive-watch event with one stat through `statWatchedSessionFile()` and runs a full `discover()` only for unknown paths, catch-up polls, and the initial pass, at most once per `minReconcileGapMs` (2 s ceiling, scaled down to four times the last walk's duration for cheap sources). Claude Code and Codex enumerate through a per-instance directory-listing cache, so a full pass costs one stat per unchanged directory. The parse cache is bounded and evicts the least recently observed entries.
- Hosts that treat every `onDiagnostic` call as a problem should branch on `severity`: the new diagnostic is `info` and emitted per pass. Consumers that switch exhaustively over `ObservedSessionDiagnosticKind` must handle the new member.

### Fixed

- A reconcile pass that joins a full walk started earlier by a concurrent `collect()` compares scoped watch results against the walk's start, so a change observed while the walk ran is no longer reported back as the walk's older fingerprint.

## [0.26.4] - 2026-09-09

### Fixed

- `diagnoseProviderFailure()` recognizes explicit login expiry and reauthentication requests, and gives refresh-token rejection precedence over conversation-expiry wording while preserving structured evidence and credential-aware recovery.
- `Permission denied by policy` is classified as execution-policy denial, including HTTP 403 responses. Ambiguous session and permission messages retain their existing classifications.

## [0.26.3] - 2026-09-09

### Added

- `diagnoseProviderFailure()` and its pure types are available from the root and browser entry points. Results contain bounded diagnosis/recovery identifiers, evidence provenance, and optional HTTP/retry-after data without raw errors or credentials.
- `fetchProviderServiceStatus()` is available from the root and Node entry points, with pure result types also exported through browser. Stateless official-feed checks support cancellation and a ten-second deadline, preserve component/incident associations and independent timestamps, and distinguish observed, unavailable, and omitted incident evidence.
- `HealthReport.serviceStatus` and `DoctorOptions.fetchServiceStatuses` add explicit service evidence while retaining legacy status output and injection. `toLegacyProviderStatus()` supports compatibility projections.

### Changed

- Doctor reports unavailable and partial public evidence explicitly. Existing `ErrorCategory`, quota guidance, and legacy status functions/types remain compatible; consumers needing availability semantics should adopt the new API.

## [0.26.2] - 2026-09-06

### Added

- `DoctorOptions.provider` selects the session provider to diagnose; `HealthReport.sessionProvider` records it.
- Optional watcher `onBatchComplete` callback for persisting state after all events in a read have been delivered.
- `SessionSearchOptions.projectPath` and `signal` for provider-aware workspace filtering and cancellation; legacy `projectSlug` remains supported.

### Fixed

- JSONL watcher and provider reader checkpoints end at complete lines, retaining partial UTF-8 characters across reads and restarts. Codex restores parser context when seeking.
- Watcher failures retain polling fallback; OpenCode watchers share the canonical data-directory resolver.
- Session search enumerates through providers, includes database-only sessions, and deduplicates paths.
- Doctor checks the selected session provider, treats unrelated integrations as informational, and reads account status without changing account selection.

## [0.26.1] - 2026-09-05

### Fixed

- Static model metadata verified on 2026-09-05 adds exact Fable 5.1 pricing/context entries in dashed and dotted forms, with its $0.25/M cache-read rate, and GPT-6 Astra pricing with a 1.05M context window. GPT-5.6 Sol/Terra/Luna rates and the Sol alias are current; GPT-5.4 mini cache reads cost $0.075/M and mini/nano context windows are 400K. Sonnet 5's permanent $2/$10 rate is documented. Catalog overrides, observed limits, and historical models are preserved.
- `resolveQuota({ preferFresh: false })` tries the API before local samples when API access is allowed. Failed live queries select the newer session or cached sample by capture time, prefer the cache on ties, and retain the API failure. Only a selected session sample is persisted.
- Codex quota failures name Codex instead of Claude or Anthropic. Default cache preferences and API-disabled resolution are unchanged.

## [0.26.0] - 2026-09-05

### Added

- `summarizeTokens()`, `sumTokenTotals()`, `TOKEN_TOTAL_LABEL`, and `TOKEN_CONTEXT_LABEL` define the one token vocabulary every Sidekick surface uses: `total` is input + output + cache writes + cache reads, `context` is input + cache; browser-safe
- `AggregatedTokens` gains `costUsd`, `costProvenance` (`reported` | `estimated` | `mixed` | `unpriced` | `none`), `reportedCostUsd`, `estimatedCostUsd`, and `unpricedCalls`; `describeCostProvenance()` and `classifyCostProvenance()` are exported; `CanonicalSessionTranscript.usage` adds `pricedCostUsd` and `unpricedEvents` (schema updated)
- `parseClaudeStatuslinePayload()` and `quotaFromStatuslinePayload()` (also on the `sidekick-shared/statusline` subpath, which now exports `writeQuotaSnapshot`, `appendQuotaHistorySample`, and `getWorkspaceIdFromPath`) read the JSON Claude Code pipes to a status-line command; `QuotaState.source` and quota-history samples accept `statusline`
- `formatStatusline({ live })` renders context %, session cost, prompt-cache hit rate, the seven-day window, and the snapshot age when it is older than five minutes
- `readQuotaSnapshot()` reports `ageMs` and `freshness`; `classifyQuotaFreshness()`, `formatQuotaAge()`, `QUOTA_FRESH_MAX_AGE_MS`, and `QUOTA_AGING_MAX_AGE_MS` are exported and the quota schema accepts the new fields
- `getScheduledPeakHoursState()`, `PEAK_HOURS_DESCRIPTION`, `PEAK_HOURS_CACHE_MS`, and `PeakHoursState.source` (`promoclock` | `schedule`); `fetchPeakHoursStatus({ force })` bypasses the ten-minute cache
- `evaluateQuotaThresholds()`, `describeQuotaThresholdAlert()`, and `DEFAULT_QUOTA_THRESHOLDS` for once-per-reset-window threshold alerts
- `formatLocalDateKey()`, `parseLocalDateKey()`, and `addLocalDays()` (root and browser entry points); `hydratePricingCatalog({ offline })`; `pruneSnapshots()` and `MAX_SNAPSHOT_FILES`; `getActiveAccountStatus(error, { selfHeal })`, mirrored on `resolveActiveClaudeAccount()` and `resolveActiveCodexAccount()`; `_resetProviderDetectionCache()` and `_resetPeakHoursCache()` for tests
- `resolveQuota({ providerId, workspacePath, preferFresh, allowApi, … })` resolves Claude, Codex, or z.ai quota with one precedence — a persisted sample younger than `QUOTA_FRESH_MAX_AGE_MS` (any origin), then session logs, then the provider API (persisted on success), then an aging or stale sample with the API failure attached — returning `ResolvedQuota` with `resolution`, `source`, `capturedSource`, `freshness`, and `ageMs`; every side effect is injectable
- `QuotaState.capturedSource` (`api` | `session` | `statusline`) records where a cached sample came from; `readQuotaSnapshot()` fills it and `writeQuotaSnapshot()` preserves it instead of storing `cache`; the quota schema accepts it; `QuotaSnapshotRecord`, `enrichCodexQuota()`, and `enrichZaiQuota()` are exported; `fetchQuota(token, { fetchImpl })` accepts an injected fetch
- `computeSessionFileStats(events, options)` and `readSessionFileStats(provider, sessionPath, { resolveLabel })` compute `SessionFileStats` for every provider over the shared `EventAggregator`; `firstUserPrompt(events)` derives a session label from events already in memory. `SessionFileStats` gains `availability` (`full` | `partial` | `unavailable`), `unavailableReason`, `costUsd`, `costProvenance`, `unpricedCalls`, and `toolFailures`; `reportedCost` is deprecated (same value as `costUsd`)
- `collectUsageEvents({ providers, since, until, workspacePath })` reads every session touched in a window once through its provider reader and returns priced usage events, caching raw token counts per session under `<configDir>/usage-cache/` keyed by size and mtime (priced at load, so a catalog refresh never leaves stale costs); `pruneUsageCache()`, `getUsageCacheDir()`, `USAGE_CACHE_VERSION`, and `MAX_USAGE_CACHE_FILES` are exported
- `computeBillingBlocks(events, { now })` and `findActiveBillingBlock()` (root and browser entry points) group usage events into ccusage-style five-hour blocks aligned to the UTC hour, with cache-inclusive totals, cost provenance, per-model usage, burn rate, remaining time, and end-of-block projections; `BILLING_BLOCK_DURATION_MS` is exported
- `bucketUsage(events, { granularity, utc, weekStartsOn, groupBy })`, `summarizeUsageRows()`, `usageBucketKey()`, and `weekKey()` (root and browser entry points) bucket usage events by event time into day, week, month, or session rows with provider, project, and model dimensions, cache-inclusive totals, and cost provenance
- `applySessionSummary(store, summary)`, `removeSessionSummary()`, `markFileImported()`, `isFileImported()`, and `sessionSummaryFromStats()` (root and browser entry points) are the pure `historical-data.json` mutations ported from the VS Code extension, so the CLI and the extension credit sessions identically; `importSessionHistory({ providers, since, isImported, applySummary, markImported })` reads every finished session once through `readSessionFileStats()` and hands summaries to the caller's store, skipping files modified within `ACTIVE_SESSION_MTIME_THRESHOLD_MS`
- `SessionFileStats.modelUsage` entries gain `costUsd` and `priced`
- `classifySessionActivity({ events, mtimeMs })` classifies a session from events already in memory with the same states, reasons, grace period, and staleness rule as `detectSessionActivity()`; `refreshSessionActivityState()` accepts the previous reason so a session that was active only by grace period ends once the grace period lapses; `getObservedActivityReason()` exposes the reason behind an observed session's activity; `SESSION_ACTIVITY_GRACE_PERIOD_MS` and `SESSION_ACTIVITY_STALENESS_MS` are exported
- `readSessionReportInputs(provider, sessionPath)` reads a session once and returns its events, aggregator metrics, and report transcript; `resolveSessionPath(provider, workspacePath, sessionId?)` is the session lookup `createWatcher()` uses (exact id, unique prefix, or most recent); `sessionFingerprintParts()` and `fingerprintString()` are exported alongside `fileFingerprintParts()`; `SessionMessage.stop_reason` is preserved by the event schema
- `walkRolloutFiles(roots, { maxDepth, maxFiles, limit, sessionId })` and `walkRolloutFilesAsync()` are the one capped walker for Codex rollout files: newest-dated directories first, each file stat'ed once, results newest first with size and session id, an early exit for `limit`, and defaults of six levels and 20 000 files; `findSessionFilesWithStats()` returns a Claude Code session directory's files with the stat the listing already paid for
- `writeStateFile()`, `readStateFile()`, `getStateFilePath()`, `quotaToStateFile()`, `billingBlockToStateFile()`, `STATE_FILE_SCHEMA_VERSION`, and the `SidekickStateFile` types (root, node, and `statusline` entry points) maintain the public, versioned `<configDir>/state.json` for external tools — account, quota windows with freshness, context usage, session cost, active billing block — writing atomically only when the content changed; `sidekickStateFileSchema` and its sub-schemas are exported from `sidekick-shared/schemas`
- `SessionPreviewListResult.hasMore` reports whether `listSessionPreviewsAsync()` left candidates beyond `limit`, so callers can offer a larger limit only when one would show more
- `mergeFailingToolWindows()`, `failingToolTrend()`, and `FAILING_TOOL_TREND_ARROWS` (root and `browser` entry points) merge the 7-day and 30-day `getTopFailingTools()` windows into per-tool rows with a trend, shared by `sidekick stats` and the VS Code Health tab

### Changed

- The HTML report and session dump label cost by provenance and render unpriced sessions as `—` with the unpriced call count; their "Total" row is cache-inclusive and labelled "Total (incl. cache)"
- `calculateCompactionLedger()` prices re-establishment through `calculateNormalizedUsageCost()` instead of the deprecated additive-reasoning path
- Codex `readSessionStats()` computes context as uncached + cached input, matching `CodexProvider.computeContextSize()`
- OpenCode `workspaceMatches` only matches sessions started in the workspace or a subdirectory of it
- `readQuotaHistoryDailyBuckets()` keys buckets by local calendar day
- `detectProvider()` and `getAllDetectedProviders()` share one implementation memoised for five seconds
- `loadObservedContextWindows()` ignores entries older than `OBSERVED_CONTEXT_WINDOW_TTL_MS` (30 days)
- `saveSnapshot()` writes through the fsynced atomic writer and prunes the directory to the newest 200 files every 25 saves; quota-history append and prune run under a per-file cross-process lock with fsync; the pricing catalog cache is written atomically
- `DEFAULT_PEAK_HOURS_TIMEOUT_MS` is 4 000 ms; `fetchPeakHoursStatus()` falls back to the schedule rather than returning `unavailable: true`
- `listSessionPreviews({ since })` throws `RangeError` on an unparseable cutoff
- `AggregatedTokens.reportedCost` is deprecated (same value as `costUsd`); `SNAPSHOT_SCHEMA_VERSION` is 5
- Claude Code, Codex, and OpenCode `readSessionStats()` share one implementation: per-model `tokens` are cache-inclusive (`summarizeTokens().total`) for every provider, Claude sessions report catalog-estimated cost and a tool success/failure split instead of `reportedCost: 0`, OpenCode compaction and truncation counts come from the aggregator instead of hardcoded zeros, a missing or unreadable source reports `availability: 'unavailable'` with a reason instead of silent zeros, and the label is taken from the events already read (Codex and OpenCode still prefer their database title) so the file is never opened twice
- OpenCode's file-backed reader implements `seekTo()` by message count (its `getPosition()` unit), so a reader restored from a snapshot emits only newer messages instead of replaying the whole session; the database-backed reader's `exists()` checks the session row (memoised for 30 s, treating a transient query failure as present) instead of always returning true
- `createProviderSessionAdapterV1().read()` reads a session once: stats, transcript, activity, and the pending request all come from one flushed reader pass instead of three separate file reads, and activity is classified from the events, which also fixes Codex sessions (whose raw lines never matched the Claude-only tail patterns) and database-backed OpenCode sessions (which always read as ended). `watch()` checks the size/mtime fingerprint before re-reading and refreshes only the activity in place while the content is unchanged, so a 2 s poll on an idle session costs a `stat`
- `ObservedSessionCollector` cache refreshes demote a session that was active only by grace period to ended after five seconds, matching a fresh classification
- The Codex provider's six recursive walkers (session discovery, listing, id lookup, project folders, subagent scan) and the quota resolver's separate copy all use the capped walker; `getAllProjectFolders()` reads `session_meta` only for rollouts newer than the SQLite index's mtime when the index answered, and every discovery path uses the per-path cwd cache (now bounded to 5 000 entries) instead of re-reading the first line of every rollout; `scanSubagents()` stops after the 50 newest-dated rollouts instead of enumerating the whole history; the local Codex quota scan walks at most `maxSessionFiles` rollouts and no longer stats every path a second time to sort it; `ClaudeCodeProvider.listAllSessionFiles()` no longer stats every session twice

### Fixed

- `onAccountsChanged()` applies a later subscriber's faster `pollIntervalMs` and resets the interval after the last unsubscribe
- `OpenCodeProvider.dispose()` resets `dbStatus`; `CodexProvider.listSessionFilesAsync()` records its filesystem fallback for `getLastOperationStatus()`
- Observed-session cache hits could report a session as active for up to five minutes when a fresh parse would have said ended (the 0.25.0 grace-period drift note)
- `addCurrentAccount()` and `removeAccount()` hold the registry lock across their whole read-modify-write (new `withSavedAccountRegistryLock()` and `replaceSavedAccountProfilesUnlocked()`), so a concurrent add from another process is no longer dropped when the Claude profile set is replaced
- `resolveActiveClaudeAccount()`'s self-heal of the active pointer no longer fires an accounts-changed notification from a read path (`setActiveSavedAccount(..., { silent: true })`)
- `readSessionPreview()` / `readSessionPreviewAsync()` honour `maxPrefixBytes: 0` as "skip the prefix scan" (`firstTimestamp` and `workspacePath` come back null, the file is not opened) instead of flooring the budget to one byte
- `createSessionProviders()` documents that `diagnostics` is live (updated in place as providers run) and should be copied for a snapshot
- The packaging contract tests create their scratch projects under the OS temp directory instead of inside the package, so an interrupted run cannot leave a recursive `node_modules/sidekick-shared` link behind

## [0.25.0] - 2026-08-18

### Added

- `listSessionPreviewsAsync()` and `readSessionPreviewAsync()` provide bounded-concurrency, cooperative session preview reads while preserving the synchronous APIs and their signatures
- Async preview labeling batches Codex and OpenCode database work into at most one `sqlite3` subprocess per provider per few hundred sessions listed (ids are chunked clear of argv limits); when `sqlite3` is absent, the same bounded file-scan fallback remains available
- `OpenCodeProvider.listAllSessionFiles()` completes native preview enumeration across Claude Code, Codex, and OpenCode
- `ObservedSessionCollector.subscribe()` and `SessionMonitor.subscribe()` emit debounced, coalesced session changes with the previous and current fingerprints, backed by filesystem watching plus a documented catch-up poll for unreliable filesystems
- `createSessionProviders({ onDiagnostic })` constructs every usable provider independently and reports unavailable providers without aborting the host
- `SessionProviderBase.findSessionById()` has provider-native implementations: filename lookup for Claude Code and Codex, and a database lookup with a bounded file-scan fallback for OpenCode
- `exportResolvedModelCatalog()` and `importResolvedModelCatalog()` transfer serializable context-window and pricing resolutions between Node and browser realms without private hooks
- `registerModelAlias()` lets hosts resolve short model names to canonical ids, and catalog provenance marks prefix-inherited context and pricing matches so callers can reject them
- Stable provider-id arrays are exported as runtime values alongside their derived TypeScript unions
- `onAccountsChanged()` reports process-local and filesystem-observed login, logout, and account-switch changes without account-state polling in each host

### Changed

- Provider constructors are environment-independent and perform no filesystem, configuration, database, or binary probing; environmental failures are deferred to first use and returned as structured diagnostics
- Repeated identical provider degradations are coalesced in the factory diagnostic result, keeping first-use reporting bounded in long-lived hosts
- `ObservedSessionCollector.collect()` caches parsed sessions by fingerprint, so a second collection over unchanged files performs no content reads
- Observed sessions expose `fingerprintParts: { sizeBytes, mtimeMs }` alongside the compatible opaque fingerprint string
- Collector reads accept bounded-concurrency and cooperative-yield hooks; cached observations refresh `observedAt` and activity state while retaining `contentObservedAt` to make the age of cached usage/model data explicit
- `ObservedSessionDiagnostic` now includes `severity` and `phase` while retaining every existing `kind` value
- Account and quota entry points guarantee results that validate against the same-release exported schemas, including additive schema fields, and their contract tests enforce the boundary
- Every documented package subpath now declares explicit `types`, `import`, `require`, and `default` export conditions and resolves in both Vite and TypeScript's legacy `moduleResolution: node` mode without aliases
- `readCodexHistory()` retains raw epoch-second `ts`, adds normalized `tsMs`, and sizes its tail read from `limit` unless an explicit byte bound is supplied
- Observed-session projection accepts `observationOnly: true`, which reports transcripts as read-only observations with `capabilities.resume` disabled
- `QuotaPoller`, `MultiProviderQuotaService`, and `CodexQuotaWatcher` stay dormant when their account is absent and wake on account changes instead of issuing empty polls

### Fixed

- Codex and OpenCode database-backed operations attach an availability diagnostic when the external `sqlite3` binary is missing, so an unavailable runtime is distinguishable from an empty workspace
- A wrong session id resolves to `null` through every provider instead of surfacing discovery or environment errors
- Exact model pricing/context entries are considered before prefix inheritance across all sources, and prefix-only matches are explicit in provenance rather than silently trusted as exact

## [0.24.5] - 2026-08-18

### Added

- Session-preview index: `listSessionPreviews()` enumerates session files stat-first across providers, sorts by mtime, applies `since`/`limit`, and content-reads only the post-limit survivors — so cost tracks the size of the answer, not the size of the history. `readSessionPreview()` reads one file's bounded preview (label, first prompt, first timestamp, workspace path) and degrades to `null` fields instead of throwing. Both are exported from the root and `sidekick-shared/node`
- `readCodexHistory()` returns the newest entries of `~/.codex/history.jsonl` from a bounded tail read, dropping the leading partial line and tolerating multibyte characters straddling the boundary. `findCodexRolloutFile()` resolves a Codex session id to its `sessions/YYYY/MM/DD/rollout-*.jsonl` transcript by filename only, newest mtime winning across monitored Codex homes
- `parseMcpToolName()` is the canonical splitter for `mcp__<server>__<tool>` identifiers, exported browser-safe; the session-context projector's MCP-server inference delegates to it. The degenerate `mcp__server__` shape (empty tool part) now parses as `null` rather than yielding a server name
- Async account entry points: `getAccountLoginStatusAsync`, `finalizeAccountLoginAsync`, `switchAccountAsync`, `prepareCodexAccountAsync`, `finalizeCodexAccountAsync`, `switchToCodexAccountAsync`. Each runs the codex CLI probes through `execFile` so the caller's event loop stays free, and probes are resolved before any lock is taken — never while holding one. Sync entry points keep their exact signatures for CLI callers
- Synchronous locked writers: `withFileLockSync()`, `updateJsonStoreAtomicSync()`, and `atomicWriteFileSync()` share the async path's cross-process lock-file protocol (sync and async waiters exclude each other), with an absolute 15s wait ceiling because a sync waiter blocks its event loop
- `AutoSwitchController.switchAccount` accepts a Promise-returning callback and defaults to `switchAccountAsync`, so a threshold crossing no longer runs blocking codex probes on the caller's loop. Overlapping quota updates are skipped while a switch is in flight, and a switch that lands after `dispose()` records its cooldown state without emitting a stale transition
- `SessionProviderBase` gains an optional `listAllSessionFiles()` so providers can expose native session-file enumeration to the preview index

### Fixed

- The store lock's timeout is measured from the last time the lock changed hands rather than from a waiter's first attempt, so a burst of concurrent writers no longer manufactures "Timed out waiting for store lock" once the queue outlives the flat budget — a wedged holder still trips it in 3s
- A lock whose heartbeat mtime has been frozen past two minutes is reclaimed even when its recorded PID probes alive: PID recycling made `process.kill(pid, 0)` an unreliable liveness signal, and a crashed owner with a recycled PID used to wedge the store until a human deleted the lock
- The quota-snapshot store drops its private copy of the lock — which still had the flat 15s-from-first-attempt bug — and delegates to the shared one, keeping the same lock path so mixed-version processes still exclude each other. Snapshot writes pick up the shared writer's fsync and directory sync
- Four account modules each carried their own lock-free atomic writer with a fixed `.tmp` suffix, so cross-process account writes were last-writer-wins and two processes could interleave the same temp file. All account writes go through the shared fsynced writers, registry read-modify-write cycles hold the registry lock, and live credential swaps hold a per-provider auth-swap lock so two switchers cannot interleave a stash/restore of a rotated Codex refresh token
- `switchToAccount()` and `applyActiveClaudeToLiveHome()` threw on a held auth-swap lock where the Codex twins return a failed `AccountManagerResult`; they now keep the non-throwing contract their callers rely on
- Codex login-status and `pgrep` probes no longer freeze the caller's event loop for up to 4s; `ensureDefaultAccounts` and `spawnAccountLogin` run on the async path
- `AutoSwitchController`'s fire-and-forget update handler could surface a throwing registry read, snapshot read, or consumer `onTransition` as an unhandled promise rejection — process-fatal on modern Node. Those errors are now caught and logged
- `readCodexHistory()` rejects entries whose `ts` is not a finite number — `JSON.parse` yields `Infinity` for out-of-range literals, which later RangeErrored out of `Date` serialization in consumers. `readSessionPreview()` likewise returns `null` for a file whose mtime cannot be serialized, per its degrade-don't-throw contract
- `listRecentSessions()` sorts before labeling, so per-file content reads no longer scale with total session count, and a corrupt session beyond the limit no longer poisons the whole call

## [0.24.4] - 2026-07-25

### Fixed

- `fetchPeakHoursStatus()` had no request timeout. It was the only network call in the package without one, it targets a third-party host (promoclock.co), and `MultiProviderQuotaService` calls it on every poll, so a hung host stalled the caller indefinitely and repeatedly. It now uses the same abort-timeout shape as every other fetch here, configurable via `FetchPeakHoursOptions.timeoutMs` (default 10s)
- `recordObservedContextWindow()` deduplicated its write against the process-global override table from `modelContext`, which is not keyed by `cacheDir`. Two cache directories in one process — two temp dirs in a test suite, a multi-tenant host, a CLI and extension host sharing a process — meant the second store was silently never written. The same early return also swallowed retries: because the global was updated before the write was attempted, a transient `EACCES` left the value marked as recorded and no later call tried again. The persistence dedupe is now keyed by resolved store path and recorded only after a successful write
- `parseModelId()` reported version `"4"` for every hyphenated Anthropic model ID (`claude-sonnet-4-6-20260321`, `claude-sonnet-4-5-20250929`, `claude-opus-4-1-20250805`). The version pattern accepted dots but not hyphens, while the adjacent legacy pattern already normalized both. Pricing and context windows are unaffected — both resolve from the full ID by longest-prefix match — but `parseModelId().version`, `getModelInfo().version`, and the version ordering behind model comparison all change, where 4.5 and 4.6 previously tied at `"4"`

### Added

- The config directory is now overridable. `setConfigDir()` redirects it for the process and `SIDEKICK_CONFIG_DIR` does the same from the environment, with `getDefaultConfigDir()` exposing the unmodified platform default. Both routes trim their input, so a padded value resolves to the same root rather than to a relative path under the current directory. Every reader, writer, account-registry path, quota snapshot, and migration resolves the root lazily through `getConfigDir()`, so a single seam covers the whole package. Consumers previously had no way to point the library anywhere but `~/.config/sidekick`, which blocked test isolation, sandboxing, and multi-tenant use
- The published tarball ships `LICENSE` and `CHANGELOG.md`. `files: ["dist"]` excluded both, and npm only auto-includes a LICENSE from the package directory — so the MIT declaration in `package.json` shipped with nothing behind it
- `repository` (with `directory`, so npm's source link lands on this package), `homepage`, `bugs`, `keywords`, `author`, and `engines` are declared
- `typesVersions` maps every non-wildcard `exports` subpath for consumers whose tsconfig still uses `moduleResolution: "node"`, which cannot read `exports` maps at all. Modern resolvers ignore it entirely
- Every export of the legacy z.ai estimator (`zaiQuota`, `zaiQuotaWatcher`) is marked `@deprecated`. The deprecation was previously recorded in module prose only, so consumers reaching it through the `./dist/*` wildcard got no editor signal

### Changed

- `engines` declares Node >= 20, driven by zod 4 and matching the sibling CLI. It is advisory unless a consumer sets `engine-strict`, but it will surface an `EBADENGINE` warning on Node 18
- `HydrateOptions.cacheDir` is optional and defaults to the config directory, so pricing hydration follows the same override seam

### Documentation

- Four README examples were wrong and are corrected: `readTasks` was shown with the wrong first argument and no `await`; `readClaudeMaxCredentials` was shown without `await`, so the always-truthy Promise made `accessToken` undefined and surfaced later as an auth failure; the documented context window was 200000 rather than 1000000; and the documented cost output was never reachable from the stated inputs
- The headline cost example uses `normalizeProviderUsage` and `calculateNormalizedUsageCost` instead of the deprecated `calculateCost`
- The external `sqlite3` requirement is documented. `OpenCodeProvider` and `CodexProvider` shell out to it and return empty results rather than an error when it is missing, which is indistinguishable from an empty workspace unless the consumer knows to call `getRuntimeStatus()`

## [0.24.3] - 2026-07-24

### Fixed

- Static pricing for `gpt-5.6-luna` ($1/$6 in/out, $1.25/$0.10 cache write/read). Without an entry of its own, `getModelPricing('gpt-5.6-luna')` longest-prefix-matched `gpt-5.6` and returned `gpt-5.6-sol`'s $5/$30 — roughly 5× too high, and indistinguishable from a correct result at the call site
- Static pricing for `gpt-5.5-pro` and `gpt-5.4-pro` ($30/$180 each) and `gpt-5.4-nano` ($0.20/$1.25), which inherited `gpt-5.5` and `gpt-5.4` the same way. Rates verified against the LiteLLM catalog's bare top-level keys
- `getModelPricing('claude-sonnet-5')` returned $3/$15 against its actual $2/$10 (cache write $2.50, cache read $0.20). The entry assumed the $3/$15 shared by every earlier Sonnet; all eleven Sonnet 5 rows in the catalog agree on $2/$10
- A sweep of every bare catalog key against the static table found twelve more chat models resolving through a shorter prefix. New entries: `gpt-5-mini`, `gpt-5-nano`, `gpt-5-pro`, `gpt-5.1-codex-mini`, `gpt-5.2`, `gpt-5.2-pro`, `gpt-5.3-chat-latest`, `gpt-4.1-mini`, `gpt-4.1-nano`, `gpt-4o-2024-05-13`, `o1-pro`, `o3-pro`, and `o3-deep-research`. Overstatements reached 25× (`gpt-5-nano`) and understatements 17× (`gpt-5.2-pro`)
- Corrected values on two keys that already existed: `gpt-5.3-codex` to $1.75/$14 and `o1-mini` to $1.10/$4.40. No bare catalog key settles `o1-mini` — Azure's $1.21/$4.84 is its standard 1.1× uplift on that rate, and Replicate's OpenAI passthrough reports it directly
- Because keys are matched longest-first, each new entry also captures its own dated and fine-tuned variants — `gpt-5.6-luna-20260501` now resolves to Luna rather than to `gpt-5.6`, and one `gpt-5.2` entry covers `gpt-5.2-codex` and the `gpt-5.2-chat*` ids, which bill at the same rate

### Added

- `MODEL_CONTEXT_SIZES` entry for `gpt-5.6-luna` at its published 1,050,000 maximum. The value equals what the `gpt-5.6` prefix already returned; it is pinned so a later edit to that entry cannot silently move Luna. Observed per-tier windows still outrank it

### Notes

- The `-tts`, `-transcribe`, and `-realtime-preview` variants of `gpt-4o`/`gpt-4o-mini` also bill above the key they inherit and are deliberately not carried in the static table: no coding agent routes to them, and catalog hydration prices them correctly. `gpt-5.3` keeps an estimated rate because the catalog ships no bare key for it

## [0.24.2] - 2026-07-24

### Added

- `hydratePricingCatalog()` also builds a context-window override map from the LiteLLM catalog's `max_input_tokens`, so new models resolve without a code change. `HydrateResult` gains `contextWindowEntries`
- `normalizeLiteLlmContextWindows()` — catalog payload to model → context-window map, exported alongside `normalizeLiteLlmCatalog()`
- `loadObservedContextWindows()`, `recordObservedContextWindow()`, and `getObservedContextWindowPath()` on `sidekick-shared/node` — a persisted record of the context window a provider actually reported, which outranks the catalog's published maximum. The Codex provider records it from `model_context_window` on `token_count` events
- Static pricing for `claude-opus-5`, `claude-sonnet-5`, `gpt-5.6`, `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.5`, and `gpt-5.4-mini`. Sonnet 5 carries the standard $3/$15 rather than the introductory rate, which arrives via hydration

### Changed

- `getModelContextWindowSize()` resolution is `[1m]` marker → observed → catalog → static, and tries every layer for an exact match before any layer's prefix match. `GPT-5.4` pricing is corrected to its published $2.50/$15
- Cache files written before this release have no `contextWindows` key and still load; they contribute no context overrides until the next refresh

### Fixed

- An exact entry in the static table is no longer shadowed by a catalog key that happens to be a prefix of the model ID. The catalog has no `claude-sonnet-4-7`, so Sonnet 4.7 was resolving through `claude-sonnet-4` to 128K instead of its real 1,000,000
- `normalizeLiteLlmContextWindows()` drops a bare-model alias when the `provider/model` entries behind it disagree, rather than taking whichever appeared first in the JSON. A `provider/model` entry describes that provider's deployment window — often a truncation — and the live catalog carries five conflicting windows for `claude-sonnet-4`, from GitHub Copilot's 128K to Vertex's 1M. A top-level catalog entry always wins over a derived alias

## [0.24.1] - 2026-07-22

### Added

- Canonical transcripts retain provider/session provenance for safe human-prompt filtering, including entrypoint, meta/sidechain flags, original message roles, cwd, and git branch
- Provider-backed observed-session collection sources expose their adapter's `ProviderCapabilitiesV1` record

## [0.24.0] - 2026-07-22

### Added

- `normalizeProviderUsage()`, `extractNormalizedUsage()`, and `calculateNormalizedUsageCost()` with explicit cache/reasoning semantics and pricing provenance
- `estimateTextTokens()` / `estimateSerializedTokens()`, canonical transcript/history APIs, transcript schemas, and `ObservedSessionCollector`

### Changed

- `SessionEvent` and its Zod schema are discriminated; valid message-less summaries and nested progress envelopes parse directly
- Claude Code, Codex, OpenCode, report transcripts, observed sessions, and EventAggregator share normalized usage and canonical projection paths
- Aggregator snapshots advance to schema v4 so older ambiguous-cost snapshots are replayed from source events
- Provider-reported session costs — including zero — are authoritative and skip catalog pricing, so subscription sessions that report $0 display $0 instead of a catalog estimate
- `ObservedAgentSessionV1` `usage.costUsd` is now nullable for unpriced usage (still `schemaVersion: 1`); validators built against the earlier number-only shape should accept `null`

### Deprecated

- `calculateCost()`, `calculateCostWithPricing()`, `calculateCostWithProvenance()`, `CostTokenUsage`, and `CostProvenanceInput` retain their legacy reasoning-additive behavior for compatibility

## [0.23.1] - 2026-07-21

### Security

- Markdown report links refuse `javascript:`/`data:` URLs, and browser opening spawns the platform opener with argument arrays instead of an interpolated shell string

### Fixed

- **2026-07 review backlog (shared portion)**: crash guards across parsers, watchers, and readers for malformed rows; index-safe SQL substitution; hardened atomic writers and quota snapshot persistence; and hardened quota polling and provider watchers
- **Observed-session message-less events**: `derivePendingUserRequestV1()` now tolerates Claude Code summary and other bookkeeping rows without a `message`, continues scanning for unresolved requests, and retains top-level tool requests with a stable event-index fallback ID
- Hyphenated `claude-opus-4-5` model IDs price at Opus 4.5 rates instead of falling back to legacy Opus pricing, and Codex cache tokens are counted once in usage rollups
- macOS keychain credential writes escape the secret correctly for the `security -i` tokenizer (single quotes and backslashes in stored JSON no longer corrupt the entry), and the secret is passed over stdin instead of argv

### Changed

- Token metric definitions are more truthful: Codex `input_tokens` excludes cached input, per-model totals include cache read/write tokens, and follow-event message counts include only user/assistant messages — dashboard numbers may shift after upgrade

## [0.23.0] - 2026-07-18

### Added

- **Observed-session V1 public API**: `ProviderSessionAdapterV1`, `ObservedAgentSessionV1`, `ProviderCapabilitiesV1`, `PendingUserRequestV1`, `SessionEvidenceRefV1`, provenance/confidence values, adapters for all session providers, and corresponding Zod schemas
- **Shared operational primitives**: atomic and lock-coordinated task/decision/note writers, canonical project identity, typed doctor reports, status-line and burn-rate formatting, identifier-only external-handoff URL rendering, and a public `SessionMonitor`
- **Analytics engines**: categorized per-tool/hour/model failure rollups and append-only error history, beta quality scoring with weekly trends, historical schema v3 session records, code-impact and per-model churn/cost metrics, and compaction-ledger estimates
- **Consumer contract tests** for quota, accounts, sessions, assets, costs, turn/reasoning, and observed-session APIs

### Changed

- Codex compaction events retain exact before/after counts with reported/heuristic provenance; aggregator snapshots advance to v3; heuristic compactions are recorded once and completed with the next observed context size instead of double-counting
- Shared ingest owns tool-error taxonomy across Claude Code, OpenCode, and Codex; OpenCode provider errors, retries, and finish reasons are normalized for analytics
- Canonical symlink-aware project identity replaces duplicated slug probing; OpenCode SQL substitution is index-safe; Codex/OpenCode database row shapes have one source
- Legacy raw-slug project stores migrate automatically to the canonical slug on first write (`migrateLegacyProjectStores`), so symlinked workspaces keep their existing tasks, decisions, notes, and handoffs
- Plan aggregation now records per-step start/completion time, duration, tokens, tool calls, and cost

### Removed

- **Potentially breaking**: deprecated observed-traffic z.ai estimator exports were removed from the package root. Use `resolveZaiQuota()` and the authoritative quota API surface instead

## [0.22.0] - 2026-07-02

### Changed

- **Version bump to 0.22.0**: No functional changes. This release only keeps the shared library in lockstep with the VS Code extension and CLI (which ship user-facing changes this cycle); the published API and behavior are identical to 0.21.6

## [0.21.6] - 2026-07-02

### Added

- **Codex reset credits**: New `fetchCodexResetCreditsFromApi()` reads ChatGPT's `wham/rate-limit-reset-credits` endpoint and returns a `CodexResetCreditsSnapshot` (available count plus per-credit title/status/expiry), with the new `CodexResetCredit` / `CodexResetCreditsSnapshot` types and `codexResetCreditSchema` / `codexResetCreditsSnapshotSchema` Zod validators. `fetchCodexQuotaFromApi()` now attaches this snapshot to the returned `QuotaState` (`resetCredits`), authenticating with the Codex `auth.json` `account_id` (sent as `ChatGPT-Account-ID`) when present. `writeQuotaSnapshot`, the `CodexQuotaWatcher`, and the Codex session provider preserve an existing reset-credits snapshot when a session-sourced write omits it (Codex-only), so local session updates never wipe API-fetched credits. Degrades gracefully — every reset-credit fetch failure is swallowed and leaves the quota otherwise intact

## [0.21.5] - 2026-06-30

### Added

- **`isAggregateCodexLimit(limitId)`**: Exported helper that identifies the aggregate Codex plan-quota family (`limit_id` `codex`, or absent on older payloads) versus model/feature-specific families (e.g. `codex_bengalfox`, `premium`)

### Fixed

- **Prefer the aggregate Codex rate-limit family over model-specific ones**: Codex emits multiple rate-limit families per session keyed by `limit_id` — the aggregate plan quota plus per-model/feature families that can read 0% while the plan is busy. Every local-data selector previously read "the latest `rate_limits`" without inspecting `limit_id`, so a freshly-used per-model family at 0% with a later-resetting window could win the newest-window comparison and mask the real plan quota. The aggregate family is now ranked first in every selection site — `readLatestQuotaFromRollout`, the live `CodexRolloutParser`, the cross-file `isPreferredQuotaHit` ranker, and the `shouldKeepExistingSnapshot` retention guard — falling back to a model-specific sample only when no aggregate one exists. No-op for Claude (no `limit_id`) and z.ai (`zai-*`), where every sample shares the same aggregate-ness

## [0.21.4] - 2026-06-30

### Fixed

- **Live-first active-account resolution**: New `resolveActiveClaudeAccount()` / `resolveActiveCodexAccount()` and the `ResolvedActiveAccount` type resolve the currently logged-in account from the live provider auth (`~/.claude/.claude.json` oauthAccount; the `~/.codex/auth.json` id_token JWT — a cheap JWT decode, never the slow `codex login status` subprocess) and fall back to the saved registry. On an unambiguous match they self-heal the stale active pointer (best-effort, never throwing, never creating or deleting profiles) so quota history and auto-switch track the real account. `getActiveAccountStatus()`, the multi-provider Claude path, and the Codex quota watcher now route through them

## [0.21.3] - 2026-06-23

### Added

- **Quota projection helpers**: New exported `projectQuotaWindow()` and `withQuotaProjections()`, plus the `FIVE_HOUR_WINDOW_MS` / `SEVEN_DAY_WINDOW_MS` constants and the `QuotaProjectionInput` type, generalize the previously Claude-only end-of-window utilization projection. Codex (`quotaFromCodexRateLimits`, using each window's real `window_minutes`) and z.ai (`quotaStateFromZaiQuotaLimitPayload`) quota states now populate `projectedFiveHour` / `projectedSevenDay`. Projection is idempotent (it only fills fields that are still null, so it never double-counts) and honors a `capturedAt` timestamp so cached snapshots project from capture time

### Fixed

- **Bounded synchronous CLI probes**: Every synchronous `execFileSync` / `spawnSync` / `execSync` probe — keychain reads/writes (`credentialIO`, `claudeProfiles`), Codex login status and `pgrep` (`codexProfiles`), `git rev-list` (`providers/openCode`), and `sqlite3` (`providers/codexDatabase`, `providers/openCodeDatabase`) — now runs with `timeout: 4000` and `killSignal: 'SIGKILL'`, so a hung CLI, keychain prompt, or database can no longer block the caller indefinitely

### Security

- **npm audit**: Bumped `vitest` to `^4.1.9` to clear reported dev-dependency advisories

## [0.21.2] - 2026-06-22

### Changed

- **Authoritative z.ai quota API**: new `zaiQuotaApi.ts` reads z.ai's `api/monitor/usage/quota/limit` endpoint and exports `resolveZaiQuota()`, `fetchZaiQuotaFromApi()`, `readZaiCredentials()`, and `quotaStateFromZaiQuotaLimitPayload()`, mapping the returned `TOKENS_LIMIT` percentages and `nextResetTime` values into the 5-Hour / Weekly `QuotaState` model. Credentials are discovered from OpenCode's stored `zai-coding-plan` → `zai` token, then `ANTHROPIC_BASE_URL` / `ANTHROPIC_AUTH_TOKEN`; API failures fall back to a cached snapshot
- **Deprecated observed-traffic estimator**: `zaiQuota.ts` and `zaiQuotaWatcher.ts` (and their exports — `accumulateZaiUsage`, `inferZaiQuotaState`, `resolveZaiTier`, `ZaiQuotaWatcher`, `ZAI_TIER_BUDGETS`, …) remain available for compatibility but are no longer used for product quota display

## [0.21.1] - 2026-06-21

### Added

- **z.ai Coding Plan quota derivation**: New `zaiQuota.ts` and `zaiQuotaWatcher.ts` modules derive an estimated `QuotaState` for z.ai coding plans from OpenCode assistant turns tagged `providerID ∈ {zai, zai-coding-plan}`. Because z.ai exposes no quota/usage HTTP API (verified against `docs.z.ai/openapi.json`), utilization is computed by accumulating per-turn tokens into 5-hour and 7-day rolling windows and comparing against the published per-tier prompt budgets (Lite 80/400, Pro 400/2000, Max 1600/8000 prompts per 5h/week). Authoritative reset timestamps are extracted from trapped `1308`/`1310`/`1313`/`1309` business error codes when present. Exports include `accumulateZaiUsage()`, `inferZaiQuotaState()`, `parseZaiQuotaError()`, `resolveZaiTier()`, `ZaiQuotaWatcher`, `ZAI_TIER_BUDGETS`, and `ZAI_PROMPT_INVOCATIONS`
- **`OpenCodeProvider.getZaiQuotaState()`**: The shared OpenCode provider now derives z.ai quota on demand from the on-disk `opencode.db`. `OpenCodeSessionProvider.getQuotaFromSession()` (VS Code wrapper) wires the derived state into the existing session-based quota pipeline so the dashboard, snapshot, and history see z.ai samples automatically
- **`OpenCodeDatabase.getAssistantMessagesByProviderId()`**: New query method returns assistant rows tagged with the given providerID(s), used by the z.ai accumulator to walk per-turn token records
- **Runtime quota provider `'zai'`**: `RuntimeQuotaProvider`, `QuotaHistoryRuntimeProvider`, `QuotaState.providerId`, `ProviderQuotaMap`, and the corresponding Zod schemas all accept `'zai'`. `MultiProviderQuotaService` accepts an optional `zaiWatcher` and a new `updateProviderQuota('zai', …)` overload. `QuotaSnapshotProviderId` widens the snapshot store key to `AccountProviderId | 'zai'` so the derived z.ai quota persists across sessions
- **`getOpenCodeDataDir()` exported**: Now a public helper

### Fixed

- **OpenCode data directory resolution**: `getOpenCodeDataDir()` (now exported) probes both the macOS-default `~/Library/Application Support/opencode` and Linux-style `~/.local/share/opencode` candidate paths and returns whichever actually contains `opencode.db`. Previously it returned the platform default unconditionally, which failed on machines where OpenCode writes to the Linux-style path even on macOS

### Limitations

- z.ai quota is **estimated, not authoritative**: it is derived only from OpenCode traffic observed on this machine (z.ai exposes no usage API) and compared against provisional per-tier prompt budgets (`ZAI_PROMPT_INVOCATIONS` is a midpoint estimate, not validated). z.ai is **observed-only** — there is no z.ai inference provider and no z.ai account management in this release (`zaiQuotaWatcher.ts`: "z.ai has no full account management in v1"). Auto-tier resolution under-reports early in a weekly cycle; reset times are approximate unless a `1308`/`1310`/`1313`/`1309` error is trapped

## [0.21.0] - 2026-06-21

### Added

- **Account Management 2.0 acquisition facade**: New provider-neutral helpers `beginAccountLogin()`, `getAccountLoginStatus()`, `finalizeAccountLogin()`, and `spawnAccountLogin()` let hosts acquire Claude Max and Codex accounts through isolated profile directories before activating them
- **Provider-neutral account switching**: `listAllAccounts()` and `switchAccount()` expose a single surface over Claude saved accounts and Codex saved profiles. Claude switching now applies canonical profile homes back to the live Claude home, with legacy flat-backup migration handled by `reconcileClaudeAuthState()`
- **Claude profile primitives**: `getClaudeProfilesDir()`, `getClaudeProfileHome()`, `claudeKeychainSuffix()`, `claudeKeychainService()`, `isClaudeProfileAuthenticated()`, and `readClaudeProfileIdentity()` are exported for hosts that need lower-level profile inspection
- **Terminal sync helpers**: Opt-in terminal account pointers, shell hook installation/removal, and launcher creation/removal are available through `setTerminalActiveProfile()`, `installShellHook()`, `uninstallShellHook()`, `isShellHookInstalled()`, `writeLauncher()`, and `removeLauncher()`
- **Quota auto-switch primitives**: `decideAutoSwitch()` and `AutoSwitchController` provide a default-off policy for switching to a healthier saved account after quota crosses a configured threshold
- **Account Zod schemas**: `sidekick-shared/schemas` and the package root now export `accountProviderIdSchema`, `beginAccountLoginResultSchema`, `accountLoginStatusSchema`, `accountManagerResultSchema`, `accountEntrySchema`, `savedAccountProfileSchema`, and `listAllAccountsResultSchema`

## [0.20.0] - 2026-06-17

### Added

- **Actionable session asset extraction**: New Node-only APIs for extracting URLs, filesystem-validated file paths, commands the agent suggested for the user to run, and plan-mode plans from recent Claude Code and Codex sessions for exactly one cwd. `gatherAssetsForCwd()` merges supported agents with recency sorting, dedupe, and per-type caps; `readClaudeAssets()`, `readCodexAssets()`, `claudeSessions()`, `codexSessions()`, `extractUrls()`, `extractFilePaths()`, and `extractCommands()` are exported for lower-level use. These APIs are safe for CLI and VS Code extension-host code, but not for browser/webview bundles
- **Session asset provenance**: `ExtractedAsset` now includes optional `agent`, `sessionPath`, and `source` metadata while keeping `type`, `text`, `display`, and `timestamp` stable for existing consumers
- **Test coverage**: Added extractor tests for command parsing, URL cleanup, filesystem-validated paths, message-text file paths, exact-cwd isolation, Codex `CODEX_HOME` discovery, merge caps, and packaging-contract exports

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing this feature in [#17](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/17), adapted from his MIT-licensed [`trawl`](https://github.com/B33pBeeps/trawl) project.

## [0.19.3] - 2026-06-17

### Added

- **Assistant turn timeline**: `segmentAssistantTurn()` now emits a required v2 `timeline` array that preserves reasoning, narration, and tool groups in original arrival order while keeping the final answer text excluded. The mirrored Zod schemas and public type exports include the new timeline contract for browser and IPC consumers

## [0.18.1] - 2026-05-08

### Added

- **Shared display formatting**: `formatTokenCount()` and `formatDurationMs()` are now public from the root, browser, and `formatting` entrypoints, giving CLI, webview, and downstream consumers a single source of truth for compact token and duration rendering
- **Raw JSONL tailing (`createJsonlTail()`)**: offset-tracked incremental JSONL reads with optional Zod validation, debounced `fs.watch` plus catch-up polling, and a post-batch callback for aggregation-driven consumers that need to defer expensive work until parsing for a chunk is complete

## [0.18.0] - 2026-05-08

### Added

- **Provider-aware quota orchestration**: `MultiProviderQuotaService` coordinates Claude polling, peak-hours enrichment, account labels, transient-failure fallback, and optional Codex quota watcher updates behind one typed `{ claude?, codex? }` event stream
- **Codex quota watcher**: `CodexQuotaWatcher` discovers the active Codex rollout for a workspace, watches it for live rate-limit updates, persists account-scoped snapshots, and falls back to cached or unavailable states when no live data exists
- **Account status helper**: `getActiveAccountStatus()` returns a single Claude/Codex account status shape for startup and setup flows
- **Tool-call extraction helper**: `extractToolCall()` extracts top-level `tool_use` events, complementing the existing `extractToolCalls()` assistant-content-block helper
- **Cost/model helpers**: `calculateCostWithProvenance()`, `mergeCostSources()`, `shortModelName()`, `getModelDisplayInfo()`, `compareModelIds()`, and `sortModelIds()` provide reusable UI and accounting primitives next to pricing
- **Phrase categories**: `PHRASE_CATEGORIES` exposes the category structure behind the existing flat `ALL_PHRASES`

### Changed

- **Model parsing**: `parseModelId()` now recognizes legacy Claude IDs such as `claude-3-opus-20240229` and `claude-3-5-sonnet-20241022`

## [0.17.7] - 2026-04-28

### Fixed

- **Quota snapshot write race**: `writeQuotaSnapshot()` now writes through a per-process unique temp suffix (PID + timestamp + 8 bytes from `crypto.randomBytes`) before atomically renaming to `quota-snapshots.json`, and best-effort removes the temp file if the rename fails. This eliminates fixed-temp collisions and `ENOENT` when multiple Node processes (e.g., the VS Code extension and the CLI) write cached Codex quota snapshots at the same time, and prevents partial writes from leaking orphan `.tmp` files into the config directory

## [0.17.6] - 2026-04-19

### Added

- **`fetchPeakHoursStatus()` API**: New top-level export from `sidekick-shared` that fetches Claude's current peak-hours state from the public `promoclock.co/api/status` endpoint (third-party, unaffiliated with Anthropic). Single-shot fetcher — callers own polling. Returns a fully-normalized `PeakHoursState` with a `unavailable: true` fallback on network errors, HTTP non-2xx, or parse failures, so call sites never need try/catch
- **`PeakHoursState` type**: Exported type covering `status` (`'peak' | 'off_peak' | 'unknown'`), `isPeak`, `sessionLimitSpeed` (`'normal' | 'faster' | 'unknown'`), `label`, `peakHoursDescription`, `nextChange`, `minutesUntilChange`, `note`, `updatedAt`, and `unavailable`. Unexpected upstream values collapse to `'unknown'` rather than widening the union
- **Test coverage**: `peakHours.test.ts` adds five vitest cases — peak, off-peak, HTTP 500, network error, and unexpected-enum-value handling — mirroring the existing `providerStatus.test.ts` pattern with `vi.stubGlobal('fetch', …)`

## [0.17.5] - 2026-04-18

### Added

- **`ensureDefaultAccounts()` API**: New top-level export from `sidekick-shared` that auto-registers the first system Claude Code and Codex credentials as a "Default" saved account when no active account exists for that provider. Idempotent across repeated calls; never overwrites accounts that were manually saved; cleans up orphaned Codex profile directories if `prepareCodexAccount` succeeds but still reports `needsLogin`. Accepts an optional `{ logger }` for diagnostic output — every failure path returns a `'error'` status and is routed through the logger rather than thrown
- **Account bootstrap types**: `EnsureDefaultAccountsResult`, `EnsureDefaultAccountStatus` (`'registered' | 'skipped' | 'error'`), and `EnsureDefaultAccountsOptions` exported from the package root
- **Packaging contract coverage**: `packagingContract.test.ts` now asserts `ensureDefaultAccounts` is reachable from the built `dist/index.js`, so the API can't silently drop out of the published artifact
- **Test coverage**: `ensureDefaultAccounts.test.ts` adds six vitest cases covering happy path, idempotency, Claude-only, Codex-only, respect-existing-accounts, and error-swallowing — using the existing `credentialIO` mock pattern so the suite stays portable across macOS and file-based platforms

Thanks to [@B33pBeeps](https://github.com/B33pBeeps) (Juan Fourie) for contributing this feature in [#16](https://github.com/cesarandreslopez/sidekick-agent-hub/pull/16).

## [0.16.1] - 2026-03-27

### Fixed

- **Account test portability**: `accounts.test.ts` now mocks credential storage through `credentialIO`, so the shared test suite passes consistently on macOS and file-based platforms

## [0.16.0] - 2026-03-23

### Added

- **Zod schemas for session events**: `sessionEventSchema`, `messageUsageSchema`, `sessionMessageSchema`, and `permissionModeSchema` for runtime JSONL validation
- **Token usage extractor**: Pure function `extractTokenUsage()` normalizes snake_case API usage fields from a single event
- **Tool call extractor**: Pure function `extractToolCalls()` extracts tool_use content blocks with `toolUseId` from a single event
- **Model info & pricing module**: `getModelInfo()`, `parseModelId()`, `getModelPricing()`, `calculateCost()`, `calculateCostWithPricing()`, and `formatCost()` — ported from VS Code extension with zero VS Code dependencies
- **Typed JSONL parser**: Optional `schema` parameter on `JsonlParser` for Zod-validated event parsing; invalid events route to `onError()`
- **QuotaPoller class**: Reusable polling service with exponential backoff, active/idle interval switching, cached fallback on transient errors, and automatic stop on auth failures

### Changed

- **ToolCall type**: Added optional `toolUseId` and `output` fields for tool result correlation

## [0.13.8] - 2026-03-12

### Added

- **Structured quota failure metadata**: `QuotaState` unavailable results now optionally include `failureKind`, `httpStatus`, and `retryAfterMs`, and `fetchQuota()` classifies `401`, `429`, `5xx`, other non-OK responses, and transport failures without changing its non-throwing contract
- **Quota failure presentation helper**: New `describeQuotaFailure()` export maps unavailable quota states to consistent first-party severity, title/message/detail copy, retryability hints, and stable alert keys for CLI and VS Code consumers

## [0.13.7] - 2026-03-11

_No shared-specific changes in this release._

## [0.13.6] - 2026-03-11

### Fixed

- **OpenCode DB-backed resolution**: OpenCode project discovery now matches DB projects by worktree, sandboxes, and session directory, and synthetic `db-sessions/<projectId>` folders are treated as monitorable paths
- **OpenCode runtime status**: DB-backed consumers can now distinguish `db_missing` from `sqlite_missing`, `sqlite_blocked`, and `query_failed`, enabling OpenCode-only actionable runtime notices instead of silent fallback to legacy file scanning

## [0.13.5] - 2026-03-10

### Added

- **Provider Status module**: `fetchProviderStatus()` for checking Claude API health via `status.claude.com` — returns indicator, affected components, active incidents, with graceful fallback on errors

## [0.13.4] - 2026-03-08

_No shared-specific changes in this release._

## [0.13.2] - 2026-03-04

### Added

- **Credentials module**: `readClaudeMaxCredentials()` and `readClaudeMaxAccessTokenSync()` for reading Claude Max OAuth credentials from `~/.claude/.credentials.json`
- **Quota module**: `fetchQuota()` for fetching Claude Max subscription quota (5-hour and 7-day windows)
- **Vitest config**: Added vitest configuration for shared library tests

## [0.13.1] - 2026-03-04

### Added

- **Quota types**: `QuotaWindow` and `QuotaState` types exported for CLI and extension consumption

## [0.13.0] - 2026-03-03

### Changed

- **Refactoring**: Removed dead code, cached hot paths, centralized constants across shared modules

## [0.12.10] - 2026-03-01

### Added

- **Event aggregation**: `EventAggregator` with frequency tracking, activity heatmaps, and pattern extraction
- **Analytics engines**: `FrequencyTracker`, `HeatmapTracker`, `PatternExtractor` for session analytics
- **Snapshot persistence**: `saveSnapshot` / `loadSnapshot` for aggregator state serialization

## [0.12.9] - 2026-02-28

### Added

- **Cross-session search**: `searchSessions()` for full-text search across session data
- **Advanced filter**: `FilterEngine` with substring, fuzzy, regex, and date range modes
- **Context composer**: `composeContext()` for assembling tasks, decisions, notes, and handoff into a single output

## [0.12.8] - 2026-02-28

_No shared-specific changes in this release._

## [0.12.7] - 2026-02-27

### Added

- **HTML report generation**: `generateHtmlReport()` produces self-contained HTML session reports with transcript, stats, and tool summaries
- **Plan extraction**: `PlanExtractor` for cross-provider plan capture (Claude Code, OpenCode, Codex)
- **Changelog parser**: `parseChangelog()` for reading Keep a Changelog formatted files

## [0.12.6] - 2026-02-26

### Added

- **Session dump formatters**: `formatSessionText`, `formatSessionMarkdown`, `formatSessionJson` for exporting session data
- **Noise classifier**: Event classification for filtering noise from session streams
- **Event highlighter**: Keyword coloring for session event summaries
- **Plans reader**: `readPlans`, `readClaudeCodePlanFiles` for plan file discovery
- **Phrase library**: Shared phrase content moved from CLI to shared library

## [0.12.5] - 2026-02-24

_No shared-specific changes in this release._

## [0.12.4] - 2026-02-24

_No shared-specific changes in this release._

## [0.12.3] - 2026-02-24

### Added

- **Subagent trace parser**: `scanSubagentTraces()` for parsing agent trace files
- **Session activity detector**: `detectSessionActivity()` for determining session state
- **Debug log parser**: `parseDebugLog`, `filterByLevel`, `discoverDebugLogs` for Claude Code debug log analysis

## [0.11.0] - 2026-02-19

### Added

- **Initial release**: Shared data access library extracted from the VS Code extension
  - Session event types and persistence schemas
  - JSONL, OpenCode, and Codex parsers
  - Claude Code, OpenCode, and Codex session providers
  - Task, decision, note, history, and handoff readers
  - Session path resolution and subagent scanning
  - Watcher framework for live session file monitoring
  - Tool summary formatter
