import * as fs from 'fs';
import {
  ANTIGRAVITY_DEFAULT_ACCOUNT_ID,
  appendQuotaHistorySample,
  formatStatusline,
  getActiveAccountStatus,
  getWorkspaceIdFromPath,
  parseAntigravityStatuslinePayload,
  parseClaudeStatuslinePayload,
  quotaFromAntigravityStatuslinePayload,
  quotaFromStatuslinePayload,
  quotaHistoryWindow,
  quotaToStateFile,
  readQuotaSnapshot,
  recordAntigravityConversationWorkspace,
  writeQuotaSnapshot,
  writeStateFile,
} from 'sidekick-shared/statusline';
import type {
  ActiveAccountStatus,
  AntigravityStatuslinePayload,
  ClaudeStatuslinePayload,
  QuotaState,
  SidekickStateInput,
} from 'sidekick-shared/statusline';

export interface StatuslineStdinPayload {
  claude: ClaudeStatuslinePayload | null;
  antigravity: AntigravityStatuslinePayload | null;
}

function readRawStatuslineStdin(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.SIDEKICK_STATUSLINE_STDIN === '0') return null;
  try {
    if (process.stdin.isTTY) return null;
    const stat = fs.fstatSync(0);
    if (!(stat.isFIFO() || stat.isFile() || stat.isSocket())) return null;
    return fs.readFileSync(0, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Read the JSON Claude Code or Antigravity (`agy`) pipes to a status-line
 * command, if any.
 */
export function readStatuslineStdinPayload(
  env: NodeJS.ProcessEnv = process.env,
): StatuslineStdinPayload {
  const raw = readRawStatuslineStdin(env);
  if (!raw) return { claude: null, antigravity: null };
  const antigravity = parseAntigravityStatuslinePayload(raw);
  if (antigravity) return { claude: null, antigravity };
  return { claude: parseClaudeStatuslinePayload(raw), antigravity: null };
}

/**
 * Read the JSON Claude Code pipes to a status-line command, if any.
 *
 * Only a pipe, file, or socket on stdin is read; a TTY or a character device
 * (`/dev/null`) is skipped so a manual `sidekick statusline` never blocks.
 * `SIDEKICK_STATUSLINE_STDIN=0` disables the read entirely.
 */
export function readStatuslineStdin(
  env: NodeJS.ProcessEnv = process.env,
): ClaudeStatuslinePayload | null {
  return readStatuslineStdinPayload(env).claude;
}

function sameWindows(left: QuotaState | null, right: QuotaState): boolean {
  if (!left) return false;
  const leftLimits = left.limits ?? [];
  const rightLimits = right.limits ?? [];
  if (leftLimits.length !== rightLimits.length) return false;
  for (let i = 0; i < leftLimits.length; i++) {
    if (
      leftLimits[i].label !== rightLimits[i].label ||
      leftLimits[i].utilization !== rightLimits[i].utilization ||
      leftLimits[i].resetsAt !== rightLimits[i].resetsAt
    ) {
      return false;
    }
  }
  return (
    Boolean(left.fiveHour.absent) === Boolean(right.fiveHour.absent) &&
    Boolean(left.sevenDay.absent) === Boolean(right.sevenDay.absent) &&
    left.fiveHour.utilization === right.fiveHour.utilization &&
    left.fiveHour.resetsAt === right.fiveHour.resetsAt &&
    left.sevenDay.utilization === right.sevenDay.utilization &&
    left.sevenDay.resetsAt === right.sevenDay.resetsAt &&
    left.fiveHourLabel === right.fiveHourLabel &&
    left.sevenDayLabel === right.sevenDayLabel
  );
}

/**
 * Persist the official rate limits so every other surface (dashboards,
 * `sidekick quota`, `sidekick today`, the MCP facts server) sees them without
 * a network call. Skipped when nothing changed since the last snapshot, which
 * is the common case between prompts.
 */
async function persistOfficialQuota(
  accountId: string,
  quota: QuotaState,
  previous: QuotaState | null,
  payload: ClaudeStatuslinePayload,
): Promise<void> {
  if (sameWindows(previous, quota)) return;
  try {
    writeQuotaSnapshot('claude-code', accountId, quota);
  } catch {
    // Best effort: the line still renders from the live payload.
  }
  try {
    const workspacePath = payload.workspace?.currentDir ?? payload.cwd ?? process.cwd();
    await appendQuotaHistorySample({
      timestamp: quota.capturedAt ?? new Date().toISOString(),
      runtimeProvider: 'claude',
      providerId: accountId,
      workspaceId: getWorkspaceIdFromPath(workspacePath),
      fiveHour: quotaHistoryWindow(quota.fiveHour),
      sevenDay: quotaHistoryWindow(quota.sevenDay),
      available: true,
      source: 'statusline',
      stale: false,
    });
  } catch {
    // History is a nice-to-have on this path.
  }
}

async function persistAntigravityQuota(
  quota: QuotaState,
  previous: QuotaState | null,
  payload: AntigravityStatuslinePayload,
): Promise<void> {
  if (payload.conversationId && payload.cwd) {
    try {
      recordAntigravityConversationWorkspace(payload.conversationId, payload.cwd);
    } catch {
      // Best effort: workspace association accelerates Antigravity session lookup.
    }
  }
  if (sameWindows(previous, quota)) return;
  try {
    writeQuotaSnapshot('antigravity', ANTIGRAVITY_DEFAULT_ACCOUNT_ID, quota);
  } catch {
    // Best effort: the line still renders from the live payload.
  }
  try {
    const workspacePath = payload.cwd ?? process.cwd();
    await appendQuotaHistorySample({
      timestamp: quota.capturedAt ?? new Date().toISOString(),
      runtimeProvider: 'antigravity',
      providerId: ANTIGRAVITY_DEFAULT_ACCOUNT_ID,
      workspaceId: getWorkspaceIdFromPath(workspacePath),
      fiveHour: quotaHistoryWindow(quota.fiveHour),
      sevenDay: quotaHistoryWindow(quota.sevenDay),
      available: true,
      source: 'statusline',
      stale: false,
    });
  } catch {
    // History is a nice-to-have on this path.
  }
}

/**
 * Project the status-line inputs onto the public `state.json` shape.
 * Exported for tests; the billing block is left null on this path because
 * computing it would break the fast-path budget.
 */
export function buildStatuslineState(
  accounts: ActiveAccountStatus,
  claudeQuota: QuotaState | null,
  codexQuota: QuotaState | null,
  live: ClaudeStatuslinePayload | null,
  extra: {
    geminiQuota?: QuotaState | null;
    antigravityQuota?: QuotaState | null;
    antigravityLive?: AntigravityStatuslinePayload | null;
  } = {},
): SidekickStateInput {
  const { geminiQuota = null, antigravityQuota = null, antigravityLive = null } = extra;
  const account = accounts.claude.present
    ? {
        providerId: 'claude-code' as const,
        id: accounts.claude.accountId ?? null,
        label: accounts.claude.label ?? null,
      }
    : accounts.codex.present
      ? {
          providerId: 'codex' as const,
          id: accounts.codex.accountId ?? null,
          label: accounts.codex.label ?? null,
        }
      : accounts.gemini?.present
        ? {
            providerId: 'gemini' as const,
            id: accounts.gemini.accountId ?? null,
            label: accounts.gemini.label ?? null,
          }
        : null;
  const activeContext = live?.contextWindow ?? antigravityLive?.contextWindow;
  const context = activeContext
    ? {
        usedPercentage: activeContext.usedPercentage ?? null,
        contextWindowSize: activeContext.contextWindowSize ?? null,
        totalInputTokens: activeContext.totalInputTokens ?? null,
        totalOutputTokens: activeContext.totalOutputTokens ?? null,
      }
    : null;
  const session = live
    ? {
        sessionId: live.sessionId ?? null,
        cwd: live.workspace?.currentDir ?? live.cwd ?? null,
        model: live.model?.id ?? null,
        costUsd: live.cost?.totalCostUsd ?? null,
        durationMs: live.cost?.totalDurationMs ?? null,
        linesAdded: live.cost?.totalLinesAdded ?? null,
        linesRemoved: live.cost?.totalLinesRemoved ?? null,
        promptCacheHitRatio: live.promptCache?.hitRatio ?? null,
      }
    : antigravityLive
      ? {
          sessionId: antigravityLive.conversationId ?? null,
          cwd: antigravityLive.cwd ?? null,
          model: antigravityLive.model?.id ?? null,
          costUsd: antigravityLive.cost?.totalCostUsd ?? null,
          durationMs: null,
          linesAdded: null,
          linesRemoved: null,
          promptCacheHitRatio: null,
        }
      : null;
  return {
    writer: 'statusline',
    account,
    quota: {
      claude: quotaToStateFile(claudeQuota),
      codex: quotaToStateFile(codexQuota),
      ...(geminiQuota ? { gemini: quotaToStateFile(geminiQuota) } : {}),
      ...(antigravityQuota ? { antigravity: quotaToStateFile(antigravityQuota) } : {}),
    },
    context,
    session,
    billingBlock: null,
  };
}

/**
 * Cache-only hot path used on every agent prompt.
 *
 * When Claude Code or Antigravity (`agy`) runs this as its status line it pipes
 * a JSON document with official rate limits / quota buckets, context usage, and
 * session metadata. Those official limits replace the cached snapshot for
 * display and are written back to the snapshot and history stores, so the
 * status line doubles as a zero-network quota probe.
 */
export async function statuslineAction(): Promise<void> {
  const { claude: live, antigravity: antigravityLive } = readStatuslineStdinPayload();
  // No self-heal writes here: this runs on every prompt.
  const accounts = getActiveAccountStatus(undefined, { selfHeal: false });
  const claudeAccountId = accounts.claude.accountId;
  const cachedClaudeQuota = claudeAccountId
    ? readQuotaSnapshot('claude-code', claudeAccountId)
    : null;
  let claudeQuota = cachedClaudeQuota;
  const codexQuota = accounts.codex.accountId
    ? readQuotaSnapshot('codex', accounts.codex.accountId)
    : null;
  const geminiAccountId = accounts.gemini?.accountId ?? 'default';
  const geminiQuota = readQuotaSnapshot('gemini', geminiAccountId);
  const cachedAntigravityQuota = readQuotaSnapshot('antigravity', ANTIGRAVITY_DEFAULT_ACCOUNT_ID);
  let antigravityQuota = cachedAntigravityQuota;

  let persist: Promise<void> | null = null;
  if (live) {
    const official = quotaFromStatuslinePayload(live, { fallback: cachedClaudeQuota });
    if (official) {
      claudeQuota = official;
      // Snapshots and history are keyed by account id: with no readable Claude
      // identity there is nothing to file these under, so they are shown but
      // not persisted (a made-up key would mix accounts for every reader).
      if (claudeAccountId) {
        persist = persistOfficialQuota(claudeAccountId, official, cachedClaudeQuota, live);
      }
    }
  } else if (antigravityLive) {
    const official = quotaFromAntigravityStatuslinePayload(antigravityLive);
    if (official) {
      antigravityQuota = official;
      persist = persistAntigravityQuota(official, cachedAntigravityQuota, antigravityLive);
    } else if (antigravityLive.conversationId && antigravityLive.cwd) {
      try {
        recordAntigravityConversationWorkspace(antigravityLive.conversationId, antigravityLive.cwd);
      } catch {
        // Best effort
      }
    }
  }

  process.stdout.write(
    `${formatStatusline({
      accounts,
      claudeQuota,
      codexQuota,
      geminiQuota,
      antigravityQuota,
      live,
      antigravityLive,
    })}\n`,
  );
  // The public state file for external tools: one small read on every prompt,
  // one atomic write only when something changed.
  writeStateFile(
    buildStatuslineState(accounts, claudeQuota, codexQuota, live, {
      geminiQuota,
      antigravityQuota,
      antigravityLive,
    }),
  );
  if (persist) await persist;
}
