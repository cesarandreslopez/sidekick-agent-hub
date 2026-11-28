/**
 * Antigravity (`agy`) quota resolution backed by official `sidekick statusline`
 * snapshots.
 *
 * Antigravity pipes live quota buckets to its configured `statusLine` command
 * on stdin. `sidekick statusline` persists those samples under
 * `quota-snapshots.json` (`providerId: 'antigravity', accountId: 'default'`),
 * so every Sidekick surface reads authoritative Antigravity quota with zero
 * network calls and without probing internal local services.
 */

import * as fs from 'fs';
import { getAntigravityDataDirs } from './antigravityPaths';
import type { ProviderQuotaState } from './providerQuota';
import {
  classifyQuotaFreshness,
  quotaSampleExpired,
  withQuotaProjections,
  type QuotaState,
} from './quota';
import { readQuotaSnapshot } from './quotaSnapshots';

export const ANTIGRAVITY_DEFAULT_ACCOUNT_ID = 'default';

export const ANTIGRAVITY_STATUSLINE_SETUP_HINT =
  'No Antigravity quota sample recorded yet. Configure `"statusLine": { "command": "sidekick statusline" }` in ~/.gemini/antigravity-cli/settings.json.';

export interface AntigravityQuotaResolveOptions {
  accountId?: string;
  now?: Date;
  readSnapshot?: (providerId: 'antigravity', accountId: string, now?: Date) => QuotaState | null;
}

/** True when an Antigravity CLI/App data directory exists on disk. */
export function isAntigravityInstalled(env: NodeJS.ProcessEnv = process.env): boolean {
  return getAntigravityDataDirs(env).some((dir) => {
    try {
      return fs.existsSync(dir);
    } catch {
      return false;
    }
  });
}

/** Stamp an Antigravity quota sample with its runtime provider, projections, and labels. */
export function enrichAntigravityQuota(state: QuotaState): ProviderQuotaState<'antigravity'> {
  const withProjections = withQuotaProjections(state);
  return {
    ...withProjections,
    runtimeProvider: 'antigravity',
    providerId: 'antigravity',
    fiveHourLabel: state.fiveHourLabel ?? '5-Hour',
    sevenDayLabel: state.sevenDayLabel ?? 'Weekly',
  };
}

/** Read the latest persisted Antigravity status-line quota snapshot. */
export function resolveAntigravityQuota(
  options: AntigravityQuotaResolveOptions = {},
): ProviderQuotaState<'antigravity'> {
  const now = options.now ?? new Date();
  const capturedAt = now.toISOString();
  const accountId = options.accountId ?? ANTIGRAVITY_DEFAULT_ACCOUNT_ID;
  const reader = options.readSnapshot ?? readQuotaSnapshot;
  const stored = reader('antigravity', accountId, now);

  if (stored?.available && !quotaSampleExpired(stored, now.getTime())) {
    return enrichAntigravityQuota(stored);
  }

  return enrichAntigravityQuota({
    fiveHour: { utilization: 0, resetsAt: '' },
    sevenDay: { utilization: 0, resetsAt: '', absent: true },
    available: false,
    error: stored?.available
      ? 'The last Antigravity quota sample has expired: every window has reset since. Run `agy` to record a fresh sample.'
      : ANTIGRAVITY_STATUSLINE_SETUP_HINT,
    failureKind: 'unknown',
    providerId: 'antigravity',
    source: 'cache',
    capturedAt,
    freshness: classifyQuotaFreshness(undefined),
  });
}
