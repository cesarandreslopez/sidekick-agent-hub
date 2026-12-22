# Provider Setup

Sidekick Agent Hub supports four inference providers. You only need to set up one.

## Claude Max (Recommended)

Uses your Claude subscription (Pro, Max, or Ultra) via the Claude Code CLI — no extra API cost. The provider is named after the original Max plan, but any Claude plan that includes Claude Code works.

1. Install and authenticate Claude Code CLI:
   ```bash
   npm install -g @anthropic-ai/claude-code
   claude auth login
   ```
2. Follow the prompts to sign in with your Claude account
3. Start coding — Sidekick auto-detects Claude Code and uses it for inference

!!! tip "Why Claude Max is recommended"

    Sidekick's AI features (completions on request, explanations, commit messages, reviews) all send requests. With an API key, per-token costs add up quickly. Through Claude Code, they count against your existing subscription's usage limits instead.

## Claude API

Direct Anthropic API access with per-token billing.

1. Run **"Sidekick: Set API Key"** from the Command Palette (`Ctrl+Shift+P`)
2. Enter your Anthropic API key
3. Switch provider in settings:
   - Open Settings (`Ctrl+,`) → search `sidekick.inferenceProvider` → select `claude-api`
   - Or: status bar → "Switch Inference Provider" → Claude (API Key)

## OpenCode

Uses your configured OpenCode provider and model.

1. Ensure OpenCode is installed and running (`opencode` in a terminal)
2. Ensure `sqlite3` is installed and available on `PATH` if you want Sidekick to monitor OpenCode sessions
3. Sidekick connects to the local server on port 4096
4. Switch provider:
   - Settings → `sidekick.inferenceProvider` → `opencode`
   - Or: status bar → "Switch Inference Provider" → OpenCode

!!! note

    Sidekick resolves model tiers to explicit `provider/model` IDs and sends them with each request. An explicit `provider/model` setting overrides OpenCode's default; a bare model ID is not sent, so OpenCode uses its configured default.

## Codex CLI

Uses your authenticated Codex CLI.

1. Install Codex CLI globally:
   ```bash
   npm install -g @openai/codex
   ```
2. Authenticate with `codex login`, or provide `OPENAI_API_KEY` / `CODEX_API_KEY`. Sidekick recognizes `auth.json` in the resolved Codex home (`CODEX_HOME` or `~/.codex/`), with legacy `.credentials.json` support.
3. Switch provider:
   - Settings → `sidekick.inferenceProvider` → `codex`
   - Or: status bar → "Switch Inference Provider" → Codex CLI

## Auto-Detection

When `sidekick.inferenceProvider` is set to `auto` (the default), Sidekick detects the most recently used coding agent based on filesystem timestamps and uses it for inference.

## Session Monitoring Providers

Session monitoring uses a separate `sidekick.sessionProvider` setting. It also defaults to `auto` and supports:

- **Claude Code** — monitors `~/.claude/projects/` (`$CLAUDE_CONFIG_DIR/projects/` when set)
- **OpenCode** — monitors OpenCode's data directory:
  Linux `~/.local/share/opencode/`, macOS `~/Library/Application Support/opencode/`, Windows `%LOCALAPPDATA%\opencode\` (falls back to `%APPDATA%`)
- **Codex CLI** — monitors `~/.codex/sessions/` and `~/.codex/archived_sessions/`
- **Gemini CLI** — monitors `~/.gemini/tmp/` (honouring `GEMINI_CLI_HOME`) and reads 24-hour Pro/Flash quota from Google Cloud Code Assist; see [Gemini CLI & Antigravity](../providers/gemini.md)
- **Antigravity (`agy`)** — monitors `~/.gemini/antigravity[-cli]/brain/` transcripts and reads quota from `agy usage --json` or an optional `sidekick statusline` snapshot. See [Gemini CLI & Antigravity](../providers/gemini.md)

For OpenCode session monitoring, Sidekick reads `opencode.db` via `sqlite3`. If `sqlite3` is unavailable, the extension and CLI show an actionable OpenCode-specific notice.
