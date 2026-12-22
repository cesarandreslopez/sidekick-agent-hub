# Compare account quota

When Work has 82% of its five-hour allowance left and its weekly allowance has run out, you need the weekly reset time. Open **Session Analytics → Account quota** or run the following command to see which other login has room.

```bash
sidekick quota --accounts --refresh
```

![Account quota in VS Code with two Claude logins and a Codex login](../images/demo/v2/vscode-quota.png)

## Read the comparison

- **Current** marks the saved active profile for each provider. **Available** means that fresh, verified readings show capacity in the applicable windows. A valid login can still be limited. The comparison cannot guarantee that a particular request will succeed.
- **Limit reached** shows when the last applicable blocking window is expected to reset. The summary shows the earliest such recovery across limited accounts. A reset that has already passed needs another reading.
- **Unconfirmed** includes expired credentials, failed refreshes, older data, and saved snapshots from before 0.36.0. A sample is fresh for five minutes, aging until one hour, then stale. Last readings can remain visible while unconfirmed.
- Switch between **Show used** and **Show remaining**. Vertical marks show even spending over the window. Hover a countdown for its local reset time.
- Enter a model name and press Enter to check its scoped limits. A Claude model-specific cap applies to that model. For Gemini CLI, choose the model to check its daily bucket.

**Refresh** checks the saved Claude Code, Codex and Gemini CLI profiles using their own current access tokens. It also checks any configured external sources. Opening the comparison reads the cache. Sidekick does not automatically renew inactive tokens, start sessions, or switch credentials for this report. A macOS credential read can require Keychain access. If the login has expired, open that profile or sign in again in **Accounts**. A profile that cannot be matched safely stays unconfirmed.

## Terminal

```bash
sidekick quota --accounts                            # Read the saved comparison
sidekick quota --accounts --provider codex --refresh # Check all saved Codex logins
sidekick quota --provider claude-code --account Work --refresh
sidekick quota --accounts --model claude-opus-5-6 --used
sidekick quota --accounts --json
sidekick quota --all                                 # Existing provider overview
```

Use a unique label or saved profile ID. The JSON report has `accounts`, `pools`, `available`, an optional `next` recovery time and `externalSources`. Its window percentages are always **used**. The terminal dashboard’s **A** overlay and the VS Code account picker show a compact summary beside credential health.

Antigravity and z.ai remain provider-level monitors. Use `sidekick quota --provider agy --refresh` to check the separate Gemini and Claude/GPT allowances. Use `sidekick quota --provider zai` for the z.ai Coding Plan.

## How pooled estimates work

Sidekick only combines comparable limits with at least two distinct, confirmed accounts. It weights Claude five-hour windows for Pro, Max and Ultra by 1, 5 and 20. Recognized Codex Plus, Pro 100 and Pro 200 windows use the same relative weights for five-hour and weekly limits. These are estimates modeled on T3 Code. They do not transfer quota between accounts. Unknown tiers and unconfirmed readings stay out of the estimate. An exhausted weekly allowance contributes zero usable session capacity until it resets. Individual bars retain the provider's actual percentages.

## Use a reset credit

When the provider reports eligible reset credits, the comparison shows the available count. A reset credit restores a particular allowance. Claude's prepaid spending balance is separate.

```bash
sidekick quota --provider codex --account Work --redeem
sidekick quota --provider claude-code --account Personal --redeem
```

Only an active, verified login in an interactive terminal can redeem a credit. Review the account and reset type, choose the credit number, then type `RESET` to spend one credit. Press Enter to cancel. There is no unattended confirmation flag. Sidekick checks the credit again before submitting it. If the result is uncertain, check the provider directly. Sidekick records the attempted claim locally and blocks duplicate submissions. Run `sidekick quota --accounts --refresh` after a confirmed reset.

## Optional external sources

Create `quota-sources.json` in your personal Sidekick configuration directory. This is normally `~/.config/sidekick` on Unix or `%APPDATA%/sidekick` on Windows. The directory also honors `SIDEKICK_CONFIG_DIR`. Only use a directory and endpoints you trust.

```json
[
  {
    "kind": "http",
    "label": "Team budget",
    "url": "https://usage.example.com/quota",
    "tokenEnv": "SIDEKICK_QUOTA_TEAM"
  },
  {
    "kind": "cliproxy",
    "label": "Local hub",
    "url": "http://127.0.0.1:8317",
    "tokenEnv": "SIDEKICK_QUOTA_HUB"
  }
]
```

Set each named environment variable in the process launching Sidekick. Keep secrets out of the file. Names must start with `SIDEKICK_QUOTA_`. HTTP sources can omit authentication. Use HTTPS except on loopback. Redirects, URL credentials, query strings and responses over 256 KiB are rejected.

An HTTP source returns the T3 Code version 1 JSON shape.

```json
{
  "version": 1,
  "accounts": [
    {
      "id": "team",
      "label": "Team",
      "windows": [{ "id": "monthly", "label": "Monthly", "kind": "monthly", "usedPercent": 32 }]
    }
  ]
}
```

A window can include an ISO `resetsAt` timestamp. Supported kinds are `session`, `weekly`, `monthly` and `other`. CLIProxyAPI uses its management key to list enabled accounts and request usage for up to 20 Claude and Codex entries. External readings are displayed separately and never enter local totals, switching or redemption. Remove a source from the file to stop displaying it.
