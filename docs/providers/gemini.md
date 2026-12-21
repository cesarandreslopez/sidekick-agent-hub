# Gemini CLI & Antigravity

Sidekick monitors sessions and subscription quota for **both** Google coding agents as separate providers so their sessions, rate limits, and quota history never collide:

| Product                | Provider ID   | CLI alias    | Quota source                                                                                        | Session source                                                                   | Multi-account switching                |
| ---------------------- | ------------- | ------------ | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------- |
| **Google Gemini CLI**  | `gemini`      | `gemini-cli` | Google Cloud Code Assist API (`loadCodeAssist` + `retrieveUserQuota`)                               | `~/.gemini/tmp/<project>/chats/session-*.jsonl` (and legacy `.json`)             | Supported (`GEMINI_CLI_HOME` profiles) |
| **Google Antigravity** | `antigravity` | `agy`        | Official `agy -p /usage --output-format json` CLI probe (plus optional `sidekick statusline` cache) | `~/.gemini/antigravity[-cli]/brain/<id>/.system_generated/logs/transcript.jsonl` | Not supported (OS-keychain-managed)    |

!!! note "Monitoring and quota only"

    Gemini CLI and Antigravity are session and quota providers. Sidekick's own inline-completion and summary inference provider (`sidekick.inferenceProvider`) continues to use `claude-max`, `claude-api`, `opencode`, or `codex`, and auto-detection skips `gemini` and `antigravity`.

## Gemini CLI (`gemini` / `gemini-cli`)

### Subscription Quota

1. Sign in with `gemini` so `~/.gemini/oauth_creds.json` exists (Sidekick also honours `GEMINI_CLI_HOME`).
2. Run `sidekick quota --provider gemini` (or `sidekick quota --all`).

Sidekick calls Google Cloud Code Assist's `v1internal:loadCodeAssist` (to discover the Cloud AI Companion project and tier: `Free`, `Gemini Code Assist Standard`, or `Gemini Code Assist Enterprise`) and `v1internal:retrieveUserQuota` (for 24-hour per-model quota buckets):

- **Headline gauges**: `Pro (24h)` (most constrained Pro bucket, including Carbon, Neon, Helium, Hydrogen and Argon) and `Flash (24h)` (most constrained `gemini-*-flash*` bucket), with reset countdowns and end-of-window projections.
- **Per-model breakdown**: Every individual model bucket is preserved in `limits[]` (`kind: 'daily_model'`) and rendered beneath the headline gauges in the CLI and VS Code dashboard.
- **Automatic OAuth token refresh**: When the access token in `oauth_creds.json` has expired, Sidekick acquires a file lock and refreshes it if OAuth client credentials are configured (`GEMINI_OAUTH_CLIENT_ID` / `GEMINI_OAUTH_CLIENT_SECRET`) or discovered from your locally installed `gemini` CLI package. Sidekick never hardcodes Google OAuth secrets; if client credentials are unavailable, it falls back cleanly to any cached snapshot or prompts you to run `gemini` again.

### Session Monitoring

Set `sidekick.sessionProvider` to `gemini` (or leave on `auto`) in VS Code, or pass `--provider gemini` / `--provider gemini-cli` on the CLI. Sidekick reads both streaming `session-*.jsonl` and legacy monolithic `session-*.json` transcripts under `~/.gemini/tmp/`, normalizing inclusive `tokens.input` (subtracting cached tokens to avoid double-counting) and counting `thoughts` once in billable output. Version 0.35.0 rebuilds the usage cache on first use to correct earlier totals.

### Multi-Account Management

Manage multiple Gemini CLI accounts in VS Code (**Accounts** view / `Ctrl+K Ctrl+Shift+A`) or the CLI:

```bash
sidekick accounts add --provider gemini --label Work
sidekick accounts add --provider gemini --current --label Personal
sidekick accounts switch work
sidekick accounts shell work -- gemini
eval "$(sidekick accounts env work)"
sidekick accounts undo --provider gemini
```

Each saved profile stores an isolated `GEMINI_CLI_HOME` backup under `~/.config/sidekick/accounts/gemini/`. Switching swaps `oauth_creds.json` and `google_accounts.json` atomically into your live Gemini home.

## Antigravity (`antigravity` / `agy`)

### Model costs

Version 0.35.0 includes [offline rates](../configuration/model-resolution.md#offline-baseline) for Gemini Carbon, Neon, Helium and Hydrogen. Run `agy models` to see your available options. Effort variants such as `gemini-4-neon-xhigh` use the base model’s token rates.

Orchestrator can use different models for planning and execution. Sidekick estimates each call when the transcript identifies the model. When only the Orchestrator ID is available, the cost stays unknown.

### Subscription Quota (`agy -p /usage` + Optional `statusLine` Cache)

Sidekick fetches live Antigravity quota **out of the box** whenever the `agy` CLI is installed and signed in—no `statusLine` setup required:

1. **On-demand live fetch**: Sidekick runs the official `agy -p /usage --output-format json` print command with `AGY_CLI_DISABLE_AUTO_UPDATE=true` (zero tokens consumed, no conversation created, and no background auto-update downloads) and caches the snapshot in `~/.config/sidekick/quota-snapshots.json`.
2. **Clear per-family buckets everywhere**: Both **Gemini Models** (`5-Hour (Gemini)`, `Weekly (Gemini)`) and **Claude and GPT models** (`5-Hour (Claude/GPT)`, `Weekly (Claude/GPT)`) are labeled distinctly across `sidekick quota`, `sidekick dashboard`, `sidekick statusline`, `state.json`, notifications, and the VS Code Session Analytics dashboard.
3. **Optional zero-latency `statusLine` cache**: Just like Claude Code, you can optionally point Antigravity's `statusLine` at Sidekick in `~/.gemini/antigravity-cli/settings.json` so fresh (<5 minute) snapshots are already warm without spawning `agy`:

```json
{
  "statusLine": {
    "type": "command",
    "command": "sidekick statusline",
    "stack_with_default": true
  }
}
```

Setting `"stack_with_default": true` renders Sidekick's line cleanly underneath Antigravity's built-in status line instead of replacing it.

On every prompt, `sidekick statusline`:

1. Parses the documented Antigravity JSON payload (`product: "antigravity"`, `quota`, `rate_limits`, `context_window`, `model`, `conversation_id`, `cwd`).
2. Persists quota snapshots to `~/.config/sidekick/quota-snapshots.json` and daily history samples to `quota-history/<workspaceId>/antigravity.jsonl`.
3. Updates `~/.config/sidekick/state.json` (`quota.antigravity`) and records the conversation's workspace path.
4. Prints a compact one-line footer.

Every other Sidekick surface — `sidekick quota --provider antigravity` (or `agy`), `sidekick quota --all`, `sidekick quota history`, `sidekick dashboard`, and the VS Code Session Analytics dashboard — reads those snapshots with **zero network calls** and without probing any undocumented local services.

### Session Monitoring

Set `sidekick.sessionProvider` to `antigravity` (or leave on `auto`) in VS Code, or pass `--provider antigravity` / `--provider agy` on the CLI. Sidekick discovers conversations under `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl` and `~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl`, mapping `USER_INPUT`, `PLANNER_RESPONSE` (thinking, tool calls, additive token usage), and `GENERIC` tool outputs onto the canonical session timeline.

## Cross-Provider Quota Visibility

You do not need to switch your active session provider to keep an eye on Gemini CLI or Antigravity quota:

- **VS Code Dashboard**: Whenever two or more providers have quota data (for instance, monitoring a Claude Code or Codex session while signed into Gemini CLI or Antigravity), the Subscription Quota card shows compact provider pills (**Claude**, **Codex**, **Gemini**, **Antigravity**, **z.ai**) so you can toggle between them in place.
- **CLI Dashboard**: `sidekick dashboard` polls Gemini CLI quota in the background when credentials exist, reads Antigravity snapshots locally, and displays an **Other Subscriptions** summary in the Sessions panel.
- **One-shot CLI**: `sidekick quota --all` shows every detected provider side by side (Antigravity is included once a status-line sample exists or `statusLine` is configured for Sidekick; use `sidekick quota --provider agy` anytime to inspect or see setup instructions).
