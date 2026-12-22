import * as fs from 'fs';
import * as path from 'path';
import { getConfigDir } from './paths';
import {
  readSavedAccountRegistry,
  type AccountProviderId,
  type SavedAccountProfile,
} from './accountRegistry';
import { atomicWriteJsonSync, withFileLockSync } from './writers/atomic';
import { profileKey, withQuotaLogin, ProfileError, type Login } from './quotaLogin';
import { readQuotaSnapshot, writeQuotaSnapshot } from './quotaSnapshots';
import { fetchQuota, type QuotaState } from './quota';
import { fetchCodexQuotaFromApi } from './codexQuota';
import { fetchGeminiQuotaFromApi } from './geminiQuota';
import { accountRow, poolCapacity, type AccountQuotaRow } from './quotaComparison';
import { externalQuotas } from './quotaSources';
import { quotaStateSchema } from './schemas/quota';

interface Entry {
  identity?: string;
  quota?: QuotaState;
  issue?: string;
  retryAt?: number;
  started?: number;
}
export interface AccountQuotaOptions {
  provider?: AccountProviderId;
  account?: string;
  model?: string;
  refresh?: boolean;
}
export type AccountQuotaReport = Awaited<ReturnType<typeof getAccountQuotaReport>>;
const fileFor = (p: SavedAccountProfile) =>
  path.join(getConfigDir(), 'account-quota', profileKey(p) + '.json');
function entry(p: SavedAccountProfile): Entry {
  try {
    const data = JSON.parse(fs.readFileSync(fileFor(p), 'utf8'));
    if (data.quota) data.quota = quotaStateSchema.parse(data.quota);
    return data ?? {};
  } catch {
    return {};
  }
}
function change(p: SavedAccountProfile, action: (e: Entry) => boolean) {
  const file = fileFor(p);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  return withFileLockSync(file + '.lock', () => {
    const e = entry(p);
    if (!action(e)) return false;
    atomicWriteJsonSync(file, e);
    return true;
  });
}

export function profilesForQuota(options: AccountQuotaOptions) {
  const registry = readSavedAccountRegistry();
  let profiles = (registry?.accounts ?? []).filter(
    (p) => !options.provider || p.providerId === options.provider,
  );
  if (options.account !== undefined) {
    const key = options.account.trim().toLowerCase();
    if (!key) throw new Error('Choose an account by ID or label.');
    profiles = profiles.filter((p) =>
      [p.id, p.label, p.email].some((x) => x?.toLowerCase() === key),
    );
    if (profiles.length !== 1)
      throw new Error('Account missing or ambiguous. Select a provider and a unique account ID.');
  }
  return profiles;
}

export function readAccountQuotas(options: AccountQuotaOptions = {}): AccountQuotaRow[] {
  const registry = readSavedAccountRegistry();
  const now = Date.now();
  const seen = new Set<string>();
  return profilesForQuota(options)
    .sort(
      (a, b) =>
        Number(registry?.activeByProvider[b.providerId] === b.id) -
        Number(registry?.activeByProvider[a.providerId] === a.id),
    )
    .map((p) => {
      const e = entry(p);
      const legacy = e.quota || e.issue ? null : readQuotaSnapshot(p.providerId, p.id);
      const busy = e.started && now - e.started < 60000;
      const duplicate = e.identity && seen.has(e.identity);
      if (e.identity) seen.add(e.identity);
      const row = accountRow(
        p,
        registry?.activeByProvider[p.providerId] === p.id,
        e.quota ?? legacy,
        now,
        options.model,
        duplicate
          ? 'Duplicate login'
          : busy
            ? 'Refreshing'
            : (e.issue ??
              (legacy || (!e.identity && e.quota)
                ? 'Unverified history. Refresh to confirm.'
                : undefined)),
        e.retryAt && e.retryAt > now ? new Date(e.retryAt).toISOString() : undefined,
      );
      return { ...row, identity: e.identity };
    });
}

export function verifiedQuota(provider: AccountProviderId, id: string) {
  const profile = readSavedAccountRegistry()?.accounts.find(
    (p) => p.providerId === provider && p.id === id,
  );
  if (!profile) return null;
  const e = entry(profile);
  return e.identity && !e.issue && !e.started ? (e.quota ?? null) : null;
}

async function fetchFor(p: SavedAccountProfile, l: Login): Promise<QuotaState> {
  const fetchImpl: typeof fetch = (url, init) => fetch(url, { ...init, redirect: 'error' });
  const params = { accessToken: l.token, fetchImpl };
  switch (p.providerId) {
    case 'claude-code':
      return fetchQuota(l.token, {
        organizationUuid: l.org,
        plan: l.plan,
        fetchImpl,
        includeResets: true,
      });
    case 'codex':
      return fetchCodexQuotaFromApi({ ...params, accountId: l.workspace });
    case 'gemini':
      return fetchGeminiQuotaFromApi({
        ...params,
        allowRefresh: false,
        allowKeychain: false,
        env: {},
      });
  }
}
const inFlight = new Map<string, Promise<void>>();
async function refreshOne(p: SavedAccountProfile) {
  const started = Date.now();
  if (
    !change(p, (e) => {
      if ((e.started ?? 0) > started - 60000 || (e.retryAt ?? 0) > started) return false;
      e.started = started;
      return true;
    })
  )
    return;
  try {
    const login = withQuotaLogin(p, (l) => l);
    const q = await fetchFor(p, login);
    withQuotaLogin(
      p,
      () => {
        change(p, (e) => {
          if (e.started !== started) return false;
          delete e.started;
          const valid =
            q.available && (!q.fiveHour.absent || !q.sevenDay.absent || q.limits?.length);
          e.retryAt = Date.now() + Math.max(5000, q.retryAfterMs ?? 0);
          if (!valid) {
            e.issue =
              q.failureKind === 'auth'
                ? 'Sign in again'
                : q.failureKind === 'rate_limit'
                  ? 'Rate limited'
                  : 'Refresh failed';
            return true;
          }
          e.identity = login.identity;
          e.quota = {
            ...q,
            source: 'api',
            capturedAt: new Date(started).toISOString(),
            providerId: p.providerId,
          };
          delete e.issue;
          try {
            writeQuotaSnapshot(p.providerId, p.id, e.quota);
          } catch {
            /* The separate verified store is authoritative. */
          }
          return true;
        });
      },
      login,
    );
  } catch (err) {
    change(p, (e) => {
      if (e.started !== started) return false;
      delete e.started;
      e.issue = err instanceof ProfileError ? err.message : 'Refresh unavailable';
      return true;
    });
  }
}
export function invalidateAccountQuota(p: SavedAccountProfile) {
  change(p, (e) => {
    delete e.quota;
    delete e.retryAt;
    delete e.started;
    e.issue = 'Reset attempted. Refresh quota.';
    return true;
  });
}
export async function getAccountQuotaReport(options: AccountQuotaOptions = {}) {
  const queue = profilesForQuota(options);
  if (options.refresh) {
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const key = fileFor(p);
        const running = inFlight.get(key) ?? refreshOne(p).finally(() => inFlight.delete(key));
        inFlight.set(key, running);
        await running;
      }
    };
    await Promise.all([worker(), worker()]);
  }
  const rows = readAccountQuotas(options);
  const externalSources =
    options.account || options.provider ? [] : await externalQuotas(!!options.refresh);
  const next = rows
    .flatMap((row) => (row.reopensAt ? [row.reopensAt] : []))
    .sort()
    .at(0);
  return {
    version: 1,
    accounts: rows.map(({ identity: _identity, ...row }) => row),
    pools: poolCapacity(rows),
    available: rows.filter((r) => r.status === 'available').length,
    next,
    externalSources,
  };
}
