/**
 * Per-account credential health. Health is derived from a secret-free sidecar
 * (`health.json`) next to each profile, written whenever sidekick stores a
 * credential, so reading health never spawns `security` or the provider CLI.
 */
import { accountQuotaSummary } from './quotaComparison';
import { readAccountQuotas } from './accountQuota';
import * as fs from 'fs';
import * as path from 'path';
import {
  getClaudeCredentialBackupPath,
  getClaudeProfileDir,
  getClaudeProfileHome,
  readLiveClaudeIdentity,
} from './claudeProfiles';
import {
  claudeCredentialFreshness,
  claudeRefreshFingerprint,
  parseClaudeCredentialBlob,
  resolveClaudeRefreshExpiry,
  type ClaudeOauthCredentials,
} from './claudeCredentials';
import { readActiveCredentials, readClaudeCredentialStore } from './credentialIO';
import {
  identitiesMatch,
  codexRefreshFingerprint,
  compareCodexAuthFreshness,
  readAccessTokenExpiry,
  readAuthIdentityFromRaw,
  readLastRefresh,
  STALE_AUTH_THRESHOLD_MS,
} from './codexAuth';
import {
  getCodexBackupPath,
  getCodexProfileDir,
  getCodexProfileHome,
  getSystemCodexHome,
  readFileOrNull,
} from './codexPaths';
import {
  getActiveSavedAccount,
  listSavedAccountProfiles,
  type AccountProviderId,
  type SavedAccountProfile,
} from './accountRegistry';
import { readCodexBackup, readCodexCredentialStore } from './codexCredentialStore';
import {
  geminiIdentitiesMatch,
  geminiRefreshFingerprint,
  parseGeminiAuthIdentity,
  parseGeminiGoogleAccounts,
  parseGeminiOauthCreds,
} from './geminiAuth';
import {
  getGeminiBackupPath,
  getGeminiProfileDir,
  getGeminiProfileDotDir,
  getSystemGeminiHome,
} from './geminiPaths';
import { atomicWriteJsonSync } from './writers/atomic';

export type AccountHealthState = 'fresh' | 'expiring' | 'expired' | 'unknown' | 'missing';

export type AccountHealthSource = 'live-sync' | 'login' | 'switch' | 'keepalive' | 'migration';

export interface AccountHealthSidecar {
  version: 1;
  capturedAt: number;
  accessExpiresAt?: number;
  refreshExpiresAt?: number;
  /** True when `refreshExpiresAt` was estimated rather than recorded by the CLI. */
  refreshExpiryEstimated?: boolean;
  lastRefreshAt?: number;
  hasRefreshToken?: boolean;
  authMode?: 'chatgpt' | 'api-key' | 'oauth';
  /**
   * sha256(refreshToken)[:16] of the stored provider credential: lets sync tell
   * whose chain the live store holds without keeping another token copy.
   */
  refreshFp?: string;
  /** Provenance of the stored credential; read-only probes preserve it. */
  source: AccountHealthSource;
}

export interface AccountHealth {
  providerId: AccountProviderId;
  accountId: string;
  state: AccountHealthState;
  accessExpiresAt?: number;
  refreshExpiresAt?: number;
  refreshExpiryEstimated?: boolean;
  lastRefreshAt?: number;
  checkedAt: number;
  /** True when this profile is the account the live home is logged in to. */
  isLive: boolean;
  reason?: string;
}

export interface AccountView {
  quotaSummary?: string;
  id: string;
  providerId: AccountProviderId;
  label?: string;
  email?: string;
  planType?: string;
  isActive: boolean;
  health: AccountHealth;
  /** `learned` = registered automatically from a login sidekick observed. */
  source: 'registered' | 'learned';
  addedAt: string;
}

export interface AccountHealthOptions {
  /**
   * `cache` (default for {@link getAccountHealth}) reads only the sidecar;
   * `store` re-reads the stored credential (a bounded Keychain call on macOS)
   * and rewrites the sidecar; `auto` (default for {@link listAccountsWithHealth})
   * probes the store only for profiles that have no sidecar yet, so the cost
   * is paid once per profile and never on a hot path that opts into `cache`.
   */
  probe?: 'cache' | 'store' | 'auto';
  /** Inspection-only callers must not persist health metadata. Default true. */
  persist?: boolean;
  now?: number;
}

/** Refresh tokens that expire within this window count as `expiring`. */
const REFRESH_EXPIRY_WARNING_MS = 3 * 24 * 60 * 60 * 1000;

export function getHealthSidecarPath(provider: AccountProviderId, accountId: string): string {
  const dir =
    provider === 'codex'
      ? getCodexProfileDir(accountId)
      : provider === 'gemini'
        ? getGeminiProfileDir(accountId)
        : getClaudeProfileDir(accountId);
  return path.join(dir, 'health.json');
}

export function readHealthSidecar(
  provider: AccountProviderId,
  accountId: string,
): AccountHealthSidecar | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(getHealthSidecarPath(provider, accountId), 'utf8'),
    ) as AccountHealthSidecar;
    return parsed?.version === 1 && typeof parsed.capturedAt === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function writeSidecar(
  provider: AccountProviderId,
  accountId: string,
  sidecar: AccountHealthSidecar,
): void {
  try {
    atomicWriteJsonSync(getHealthSidecarPath(provider, accountId), sidecar);
  } catch {
    // Health is advisory; a failed sidecar write must not fail the credential write.
  }
}

/** Build the sidecar for a Claude credential blob. */
export function claudeHealthSidecarFromBlob(
  blob: unknown,
  source: AccountHealthSource,
  now: number = Date.now(),
): AccountHealthSidecar | null {
  const credentials = parseClaudeCredentialBlob(blob);
  if (!credentials) return null;
  const refresh = resolveClaudeRefreshExpiry(credentials);
  return {
    version: 1,
    capturedAt: now,
    accessExpiresAt: credentials.expiresAt,
    refreshExpiresAt: refresh?.refreshExpiresAt,
    refreshExpiryEstimated: refresh?.estimated,
    hasRefreshToken: Boolean(credentials.refreshToken),
    authMode: 'oauth',
    refreshFp: claudeRefreshFingerprint(credentials) ?? undefined,
    source,
  };
}

/** Record the health of a Claude profile from the credential just stored. */
export function writeClaudeHealthSidecar(
  accountId: string,
  blob: unknown,
  source: AccountHealthSource,
  now: number = Date.now(),
): AccountHealthSidecar | null {
  const sidecar = claudeHealthSidecarFromBlob(blob, source, now);
  if (sidecar) writeSidecar('claude-code', accountId, sidecar);
  return sidecar;
}

/** Build the sidecar for a raw Codex `auth.json`. */
export function codexHealthSidecarFromAuth(
  authRaw: string | null,
  source: AccountHealthSource,
  now: number = Date.now(),
  fallbackPath?: string,
): AccountHealthSidecar | null {
  const identity = readAuthIdentityFromRaw(authRaw);
  if (!identity) return null;
  const lastRefreshAt = readLastRefresh(authRaw, fallbackPath) ?? undefined;
  return {
    version: 1,
    capturedAt: now,
    accessExpiresAt: readAccessTokenExpiry(authRaw) ?? undefined,
    lastRefreshAt,
    hasRefreshToken: codexRefreshFingerprint(authRaw) !== null,
    refreshFp: codexRefreshFingerprint(authRaw) ?? undefined,
    authMode: identity.authMode,
    source,
  };
}

/** Record the health of a Codex profile from the auth file just stored. */
export function writeCodexHealthSidecar(
  accountId: string,
  authRaw: string | null,
  source: AccountHealthSource,
  now: number = Date.now(),
): AccountHealthSidecar | null {
  const sidecar = codexHealthSidecarFromAuth(authRaw, source, now);
  if (sidecar) writeSidecar('codex', accountId, sidecar);
  return sidecar;
}

function stateFromClaudeSidecar(
  sidecar: AccountHealthSidecar,
  now: number,
): Pick<AccountHealth, 'state' | 'reason'> {
  const accessKnown = sidecar.accessExpiresAt !== undefined;
  const accessExpired = accessKnown && sidecar.accessExpiresAt! <= now;
  if (sidecar.refreshExpiresAt !== undefined) {
    if (sidecar.refreshExpiresAt <= now) {
      return {
        state: 'expired',
        reason: sidecar.refreshExpiryEstimated
          ? 'Refresh token has most likely expired (estimated from the snapshot age).'
          : 'Refresh token expired; sign in again.',
      };
    }
    if (sidecar.refreshExpiresAt - now <= REFRESH_EXPIRY_WARNING_MS) {
      return { state: 'expiring', reason: 'Refresh token expires within 3 days.' };
    }
  }
  if (sidecar.hasRefreshToken === false && accessExpired) {
    return { state: 'expired', reason: 'Access token expired and no refresh token is stored.' };
  }
  if (accessExpired) {
    return { state: 'expiring', reason: 'Access token expired; the CLI refreshes it on next use.' };
  }
  if (!accessKnown && sidecar.refreshExpiresAt === undefined) {
    return { state: 'unknown', reason: 'The stored credential carries no expiry.' };
  }
  return { state: 'fresh' };
}

function stateFromCodexSidecar(
  sidecar: AccountHealthSidecar,
  now: number,
): Pick<AccountHealth, 'state' | 'reason'> {
  if (sidecar.authMode === 'api-key') {
    return { state: 'unknown', reason: 'API-key login; expiry is not observable locally.' };
  }
  if (sidecar.accessExpiresAt !== undefined && sidecar.accessExpiresAt > now) {
    return { state: 'fresh' };
  }
  if (
    sidecar.lastRefreshAt !== undefined &&
    now - sidecar.lastRefreshAt > STALE_AUTH_THRESHOLD_MS
  ) {
    const days = Math.floor((now - sidecar.lastRefreshAt) / (24 * 60 * 60 * 1000));
    return {
      state: 'expiring',
      reason: `Not refreshed in ${days} days; codex may ask you to log in again.`,
    };
  }
  if (sidecar.accessExpiresAt !== undefined) {
    return { state: 'expiring', reason: 'Access token expired; codex refreshes it on next use.' };
  }
  return { state: 'unknown', reason: 'The stored credential carries no expiry.' };
}

function isLiveClaudeAccount(accountId: string): boolean {
  return readLiveClaudeIdentity()?.uuid === accountId;
}

function isLiveCodexAccount(profile: SavedAccountProfile): boolean {
  const live = readAuthIdentityFromRaw(
    readFileOrNull(path.join(getSystemCodexHome(), 'auth.json')),
  );
  if (!live) return false;
  return identitiesMatch(live, {
    email: profile.email ?? profile.metadata?.email,
    workspaceId: profile.metadata?.workspaceId,
  });
}

function readClaudeBackupBlob(accountId: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(getClaudeCredentialBackupPath(accountId), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The credential a Claude profile would use right now: the live store for the
 * live account (its profile home is empty by design), otherwise the fresher of
 * the profile-home store and Sidekick's backup.
 */
export function readEffectiveClaudeCredential(accountId: string): unknown {
  if (isLiveClaudeAccount(accountId)) return readActiveCredentials();
  const store = readClaudeCredentialStore(getClaudeProfileHome(accountId));
  const fromStore = store.status === 'ok' ? store.blob : null;
  const backup = readClaudeBackupBlob(accountId);
  const storeFreshness = claudeCredentialFreshness(parseClaudeCredentialBlob(fromStore));
  const backupFreshness = claudeCredentialFreshness(parseClaudeCredentialBlob(backup));
  if (parseClaudeCredentialBlob(backup) && backupFreshness > storeFreshness) return backup;
  return parseClaudeCredentialBlob(fromStore) ? fromStore : null;
}

function probeClaudeStore(
  accountId: string,
  now: number,
  persist = true,
): AccountHealthSidecar | null {
  const blob = readEffectiveClaudeCredential(accountId);
  if (!blob) return null;
  // A probe reads; it must not rewrite provenance (keep-alive relies on it).
  const source =
    readHealthSidecar('claude-code', accountId)?.source ??
    (isLiveClaudeAccount(accountId) ? 'live-sync' : 'migration');
  return persist
    ? writeClaudeHealthSidecar(accountId, blob, source, now)
    : claudeHealthSidecarFromBlob(blob, source, now);
}

function probeCodexStore(
  accountId: string,
  now: number,
  persist = true,
): AccountHealthSidecar | null {
  const profile = listSavedAccountProfiles('codex').find((p) => p.id === accountId);
  const live = profile !== undefined && isLiveCodexAccount(profile);
  const home = readCodexCredentialStore(
    live ? getSystemCodexHome() : getCodexProfileHome(accountId),
  );
  const backup = live ? null : readCodexBackup(accountId);
  let raw = home.status === 'ok' ? home.snapshot.authRaw : null;
  if (
    backup?.status === 'ok' &&
    (!raw || compareCodexAuthFreshness(backup.snapshot.authRaw, raw) > 0)
  )
    raw = backup.snapshot.authRaw;
  const source =
    readHealthSidecar('codex', accountId)?.source ?? (live ? 'live-sync' : 'migration');
  const sidecar = codexHealthSidecarFromAuth(raw, source, now);
  if (sidecar && persist) writeSidecar('codex', accountId, sidecar);
  return sidecar;
}

function hasStoredClaudeCredential(accountId: string): boolean {
  const home = getClaudeProfileHome(accountId);
  return (
    fs.existsSync(path.join(home, '.credentials.json')) ||
    fs.existsSync(path.join(getClaudeProfileDir(accountId), 'health.json')) ||
    fs.existsSync(getClaudeCredentialBackupPath(accountId)) ||
    (process.platform === 'darwin' && fs.existsSync(path.join(home, '.claude.json')))
  );
}

function isLiveGeminiAccount(profile: SavedAccountProfile): boolean {
  const liveHome = getSystemGeminiHome();
  const creds = parseGeminiOauthCreds(readFileOrNull(path.join(liveHome, 'oauth_creds.json')));
  if (!creds) return false;
  const accounts = parseGeminiGoogleAccounts(
    readFileOrNull(path.join(liveHome, 'google_accounts.json')),
  );
  const identity = parseGeminiAuthIdentity(creds, accounts);
  return geminiIdentitiesMatch(
    { email: profile.email ?? profile.metadata?.email, subject: profile.providerAccountId },
    identity,
  );
}

function probeGeminiStore(
  accountId: string,
  now: number,
  persist = true,
): AccountHealthSidecar | null {
  const profile = listSavedAccountProfiles('gemini').find((p) => p.id === accountId);
  const live = profile !== undefined && isLiveGeminiAccount(profile);
  const dotDir = live ? getSystemGeminiHome() : getGeminiProfileDotDir(accountId);
  const raw =
    readFileOrNull(path.join(dotDir, 'oauth_creds.json')) ??
    (live ? null : readFileOrNull(getGeminiBackupPath(accountId)));
  const creds = parseGeminiOauthCreds(raw);
  if (!creds) return null;
  const source =
    readHealthSidecar('gemini', accountId)?.source ?? (live ? 'live-sync' : 'migration');
  const sidecar: AccountHealthSidecar = {
    version: 1,
    capturedAt: now,
    ...(creds.expiry_date !== undefined ? { accessExpiresAt: creds.expiry_date } : {}),
    hasRefreshToken: Boolean(creds.refresh_token),
    authMode: 'oauth',
    ...(creds.refresh_token ? { refreshFp: geminiRefreshFingerprint(creds.refresh_token) } : {}),
    source,
  };
  if (persist) writeSidecar('gemini', accountId, sidecar);
  return sidecar;
}

function stateFromGeminiSidecar(
  sidecar: AccountHealthSidecar,
  now: number,
): { state: AccountHealthState; reason?: string } {
  if (sidecar.accessExpiresAt !== undefined && sidecar.accessExpiresAt > now) {
    return { state: 'fresh' };
  }
  if (sidecar.hasRefreshToken) {
    return { state: 'fresh', reason: 'Access token expired; refreshes automatically on next use.' };
  }
  if (sidecar.accessExpiresAt !== undefined) {
    return { state: 'expired', reason: 'Access token expired with no refresh token.' };
  }
  return { state: 'unknown', reason: 'The stored Gemini credential carries no expiry.' };
}

function hasStoredGeminiCredential(accountId: string): boolean {
  const dotDir = getGeminiProfileDotDir(accountId);
  return (
    fs.existsSync(path.join(dotDir, 'oauth_creds.json')) ||
    fs.existsSync(getGeminiBackupPath(accountId))
  );
}

function hasStoredCodexCredential(accountId: string): boolean {
  const home = getCodexProfileHome(accountId);
  return (
    fs.existsSync(getCodexBackupPath(accountId)) ||
    fs.existsSync(getCodexBackupPath(accountId, true)) ||
    fs.existsSync(path.join(home, 'auth.json')) ||
    fs.existsSync(path.join(home, '.credentials.json'))
  );
}

/**
 * Health of one saved account. `probe: 'cache'` never spawns anything; a
 * missing sidecar on a profile that has credentials is reported as `unknown`
 * (never `expired`) until a store probe or the next sync rewrites it.
 */
export function getAccountHealth(
  provider: AccountProviderId,
  accountId: string,
  options: AccountHealthOptions = {},
): AccountHealth {
  const now = options.now ?? Date.now();
  const probe = options.probe ?? 'cache';
  const profile = listSavedAccountProfiles(provider).find((p) => p.id === accountId);
  const isLive =
    provider === 'codex'
      ? profile !== undefined && isLiveCodexAccount(profile)
      : provider === 'gemini'
        ? profile !== undefined && isLiveGeminiAccount(profile)
        : isLiveClaudeAccount(accountId);

  let sidecar: AccountHealthSidecar | null = null;
  if (probe === 'store') {
    sidecar =
      provider === 'codex'
        ? probeCodexStore(accountId, now, options.persist)
        : provider === 'gemini'
          ? probeGeminiStore(accountId, now, options.persist)
          : probeClaudeStore(accountId, now, options.persist);
  }
  sidecar ??= readHealthSidecar(provider, accountId);
  if (!sidecar && provider === 'codex') {
    // Codex sidecars are cheap to derive from the plaintext file.
    sidecar = probeCodexStore(accountId, now, options.persist);
  }
  if (!sidecar && provider === 'gemini') {
    sidecar = probeGeminiStore(accountId, now, options.persist);
  }
  if (!sidecar && probe === 'auto' && hasStoredClaudeCredential(accountId)) {
    // First look at a profile that predates the health model: read its store
    // once and record the sidecar so later reads are cache hits.
    sidecar = probeClaudeStore(accountId, now, options.persist);
  }

  const base = { providerId: provider, accountId, checkedAt: now, isLive };
  if (!sidecar) {
    const stored =
      provider === 'codex'
        ? hasStoredCodexCredential(accountId)
        : provider === 'gemini'
          ? hasStoredGeminiCredential(accountId)
          : hasStoredClaudeCredential(accountId);
    return stored
      ? { ...base, state: 'unknown', reason: 'Credential health has not been recorded yet.' }
      : { ...base, state: 'missing', reason: 'No stored credentials; sign in again.' };
  }

  const verdict =
    provider === 'codex'
      ? stateFromCodexSidecar(sidecar, now)
      : provider === 'gemini'
        ? stateFromGeminiSidecar(sidecar, now)
        : stateFromClaudeSidecar(sidecar, now);
  return {
    ...base,
    ...verdict,
    accessExpiresAt: sidecar.accessExpiresAt,
    refreshExpiresAt: sidecar.refreshExpiresAt,
    refreshExpiryEstimated: sidecar.refreshExpiryEstimated,
    lastRefreshAt: sidecar.lastRefreshAt,
  };
}

/** Saved accounts with their health, in registry order, grouped by provider. */
export function listAccountsWithHealth(
  provider?: AccountProviderId,
  options: AccountHealthOptions = {},
): AccountView[] {
  const resolved: AccountHealthOptions = { probe: 'auto', ...options };
  const providers: AccountProviderId[] = provider ? [provider] : ['claude-code', 'codex', 'gemini'];
  const views: AccountView[] = [];
  const quotas = readAccountQuotas({ provider });
  for (const providerId of providers) {
    const active = getActiveSavedAccount(providerId);
    for (const profile of listSavedAccountProfiles(providerId)) {
      const row = quotas.find((q) => q.provider === providerId && q.id === profile.id);
      views.push({
        ...(row?.checkedAt ? { quotaSummary: accountQuotaSummary(row) } : {}),
        id: profile.id,
        providerId,
        label: profile.label,
        email: profile.email ?? profile.metadata?.email,
        planType: profile.metadata?.planType,
        isActive: active?.id === profile.id,
        health: getAccountHealth(providerId, profile.id, resolved),
        source: profile.metadata?.origin === 'live-sync' ? 'learned' : 'registered',
        addedAt: profile.addedAt,
      });
    }
  }
  return views;
}

/** Sidecar helper shared by the credential chokepoints: extracts the Claude credential shape. */
export function describeClaudeCredential(blob: unknown): ClaudeOauthCredentials | null {
  return parseClaudeCredentialBlob(blob);
}
