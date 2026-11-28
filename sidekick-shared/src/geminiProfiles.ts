/**
 * Multi-account management for Gemini CLI (`gemini`).
 *
 * Mirrors `codexProfiles.ts`:
 * - Live credentials live in `<geminiHome>/oauth_creds.json` + `google_accounts.json`.
 * - Each saved profile stores its credentials and isolated home under
 *   `<configDir>/accounts/gemini/profiles/<profileId>/home/.gemini/`.
 * - Interactive logins run inside an isolated `GEMINI_CLI_HOME` under
 *   `<configDir>/accounts/gemini/logins/<loginId>/home`.
 * - Live credential swaps are serialized under `gemini-auth-swap.lock` + the
 *   account registry lock, with backup and `undoLastSwitch()` support.
 */

import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import {
  getAccountsDir,
  getActiveSavedAccount,
  listSavedAccountProfiles,
  removeSavedAccountProfile,
  setActiveSavedAccount,
  upsertSavedAccountProfile,
  type ResolvedActiveAccount,
  type SavedAccountProfile,
} from './accountRegistry';
import {
  finishSwitchResult,
  switchFailure,
  writeLastSwitch,
  type SwitchAccountOptions,
  type SwitchAccountResult,
} from './accountSwitch';
import type { AccountManagerResult } from './accounts';
import { emptyProviderSyncReport, type ProviderSyncReport } from './accountSyncTypes';
import {
  geminiIdentitiesMatch,
  geminiRefreshFingerprint,
  parseGeminiAuthIdentity,
  parseGeminiGoogleAccounts,
  parseGeminiOauthCreds,
  type GeminiAuthIdentity,
} from './geminiAuth';
import { readGeminiOauthCredentials } from './geminiCredentials';
import {
  ensureGeminiLoginDirs,
  ensureGeminiProfileDirs,
  getGeminiBackupAccountsPath,
  getGeminiBackupPath,
  getGeminiLoginDir,
  getGeminiLoginDotDir,
  getGeminiLoginHome,
  getGeminiLoginsDir,
  getGeminiLoginStatePath,
  getGeminiProfileDir,
  getGeminiProfileDotDir,
  getGeminiProfileHome,
  getGeminiProfilesDir,
  getSystemGeminiHome,
  isSidekickGeminiHome,
} from './geminiPaths';
import {
  inspectRunningAccountConsumers,
  inspectRunningAccountConsumersSync,
  type AccountConsumerScan,
} from './processDetection';
import { atomicWriteFileSync, atomicWriteJsonSync, withFileLockSync } from './writers/atomic';

const ABANDONED_LOGIN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface PendingGeminiLogin {
  label: string;
  addedAt: string;
  existingAccountId?: string;
}

export interface GeminiAccountManagerResult extends AccountManagerResult {
  needsLogin?: boolean;
  profileId?: string;
  geminiHome?: string;
}

function readTextOrNull(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

export function withGeminiAuthSwapLock<T>(operation: () => T): T {
  const dir = path.join(getAccountsDir(), 'gemini');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return withFileLockSync(path.join(dir, 'auth-swap.lock'), operation);
}

function writeGeminiHealthSidecar(
  profileId: string,
  credsRaw: string | null,
  source: 'live-sync' | 'login' | 'switch' | 'keepalive' | 'migration',
): void {
  const creds = parseGeminiOauthCreds(credsRaw);
  const sidecarPath = path.join(getGeminiProfileDir(profileId), 'health.json');
  try {
    fs.mkdirSync(getGeminiProfileDir(profileId), { recursive: true, mode: 0o700 });
    atomicWriteJsonSync(sidecarPath, {
      version: 1,
      capturedAt: Date.now(),
      ...(creds?.expiry_date !== undefined ? { accessExpiresAt: creds.expiry_date } : {}),
      hasRefreshToken: Boolean(creds?.refresh_token),
      authMode: 'oauth',
      ...(creds?.refresh_token ? { refreshFp: geminiRefreshFingerprint(creds.refresh_token) } : {}),
      source,
    });
  } catch {
    // Best-effort health sidecar.
  }
}

function readLiveGeminiFiles(geminiHome: string = getSystemGeminiHome()): {
  credsRaw: string | null;
  accountsRaw: string | null;
  settingsRaw: string | null;
  identity: GeminiAuthIdentity;
} {
  const credsRaw = readTextOrNull(path.join(geminiHome, 'oauth_creds.json'));
  const accountsRaw = readTextOrNull(path.join(geminiHome, 'google_accounts.json'));
  const settingsRaw = readTextOrNull(path.join(geminiHome, 'settings.json'));
  const creds = parseGeminiOauthCreds(credsRaw);
  const accounts = parseGeminiGoogleAccounts(accountsRaw);
  return {
    credsRaw,
    accountsRaw,
    settingsRaw,
    identity: parseGeminiAuthIdentity(creds, accounts, settingsRaw),
  };
}

export function listGeminiAccounts(): SavedAccountProfile[] {
  return listSavedAccountProfiles('gemini');
}

export function getActiveGeminiAccount(): SavedAccountProfile | null {
  return getActiveSavedAccount('gemini');
}

/**
 * Resolve the currently active Gemini CLI account from the live `~/.gemini`
 * login, self-healing the saved registry pointer when it disagrees.
 */
export function resolveActiveGeminiAccount(
  options: { selfHeal?: boolean; geminiHome?: string } = {},
): ResolvedActiveAccount {
  const read = readGeminiOauthCredentials({
    geminiHome: options.geminiHome,
    allowKeychain: false,
  });
  const savedProfiles = listGeminiAccounts();
  const activeSaved = getActiveGeminiAccount();

  if (read.creds && (read.identity.email || read.identity.subject)) {
    const matched = savedProfiles.find((profile) =>
      geminiIdentitiesMatch(
        { email: profile.email ?? profile.metadata?.email, subject: profile.providerAccountId },
        read.identity,
      ),
    );
    if (matched && options.selfHeal !== false && activeSaved?.id !== matched.id) {
      try {
        setActiveSavedAccount('gemini', matched.id, { silent: true });
      } catch {
        // Non-fatal self-heal.
      }
    }
    return {
      email: read.identity.email ?? matched?.email,
      label: matched?.label,
      providerAccountId: read.identity.subject ?? matched?.providerAccountId,
      registryAccountId: matched?.id ?? read.identity.subject ?? read.identity.email ?? 'default',
      source: 'live',
    };
  }

  if (activeSaved) {
    return {
      email: activeSaved.email ?? activeSaved.metadata?.email,
      label: activeSaved.label,
      providerAccountId: activeSaved.providerAccountId,
      registryAccountId: activeSaved.id,
      source: 'registry',
    };
  }

  return { source: 'none' };
}

/** Save the currently logged-in `~/.gemini` credentials as a named profile. */
export function addCurrentGeminiAccount(
  label?: string,
  options: { geminiHome?: string } = {},
): GeminiAccountManagerResult {
  const liveHome = options.geminiHome ? path.resolve(options.geminiHome) : getSystemGeminiHome();
  if (isSidekickGeminiHome(liveHome)) {
    return {
      success: false,
      error: 'Unset GEMINI_CLI_HOME before managing accounts; it points to a Sidekick-owned home.',
    };
  }

  const live = readLiveGeminiFiles(liveHome);
  if (!live.credsRaw || !parseGeminiOauthCreds(live.credsRaw)) {
    return {
      success: false,
      error:
        'No Gemini CLI OAuth credentials found in ~/.gemini/oauth_creds.json. Sign in with `gemini` first.',
    };
  }

  const existing = listGeminiAccounts().find((p) =>
    geminiIdentitiesMatch(
      { email: p.email ?? p.metadata?.email, subject: p.providerAccountId },
      live.identity,
    ),
  );
  const profileId = existing?.id ?? randomUUID();
  ensureGeminiProfileDirs(profileId);
  const profileDotDir = getGeminiProfileDotDir(profileId);

  atomicWriteFileSync(path.join(profileDotDir, 'oauth_creds.json'), live.credsRaw, 0o600);
  atomicWriteFileSync(getGeminiBackupPath(profileId), live.credsRaw, 0o600);
  if (live.accountsRaw) {
    atomicWriteFileSync(path.join(profileDotDir, 'google_accounts.json'), live.accountsRaw, 0o600);
    atomicWriteFileSync(getGeminiBackupAccountsPath(profileId), live.accountsRaw, 0o600);
  }
  writeGeminiHealthSidecar(profileId, live.credsRaw, 'live-sync');

  const profile: SavedAccountProfile = {
    id: profileId,
    providerId: 'gemini',
    addedAt: existing?.addedAt ?? new Date().toISOString(),
    label: label?.trim() || existing?.label || live.identity.email || 'gemini',
    email: live.identity.email ?? existing?.email,
    providerAccountId: live.identity.subject ?? existing?.providerAccountId,
    metadata: {
      ...(existing?.metadata ?? {}),
      ...(live.identity.email ? { email: live.identity.email } : {}),
      authMode: 'oauth',
      origin: existing?.metadata?.origin ?? 'manual',
    },
  };
  upsertSavedAccountProfile(profile);
  setActiveSavedAccount('gemini', profileId);

  return {
    success: true,
    profileId,
    geminiHome: getGeminiProfileHome(profileId),
  };
}

/** Create an isolated `GEMINI_CLI_HOME` staging directory for an interactive `gemini` login. */
export function prepareGeminiLogin(
  label: string,
  options: { existingAccountId?: string } = {},
): { loginId: string; loginHome: string; loginDotDir: string } {
  const loginId = randomUUID();
  ensureGeminiLoginDirs(loginId);
  const pending: PendingGeminiLogin = {
    label: label.trim(),
    addedAt: new Date().toISOString(),
    ...(options.existingAccountId ? { existingAccountId: options.existingAccountId } : {}),
  };
  atomicWriteJsonSync(getGeminiLoginStatePath(loginId), pending);
  return {
    loginId,
    loginHome: getGeminiLoginHome(loginId),
    loginDotDir: getGeminiLoginDotDir(loginId),
  };
}

export function isGeminiLoginAuthenticated(loginId: string): {
  authenticated: boolean;
  email?: string;
} {
  try {
    const dotDir = getGeminiLoginDotDir(loginId);
    const live = readLiveGeminiFiles(dotDir);
    const parsed = parseGeminiOauthCreds(live.credsRaw);
    if (!parsed?.access_token && !parsed?.refresh_token) return { authenticated: false };
    return { authenticated: true, email: live.identity.email };
  } catch {
    return { authenticated: false };
  }
}

export function discardGeminiLogin(loginId: string): void {
  try {
    fs.rmSync(getGeminiLoginDir(loginId), { recursive: true, force: true });
  } catch {
    // Best effort.
  }
}

export function finalizeGeminiLogin(
  loginId: string,
  options: { activate?: boolean } = {},
): GeminiAccountManagerResult {
  let pending: PendingGeminiLogin | null = null;
  try {
    pending = JSON.parse(
      fs.readFileSync(getGeminiLoginStatePath(loginId), 'utf8'),
    ) as PendingGeminiLogin;
  } catch {
    return { success: false, error: `Pending Gemini login ${loginId} not found.` };
  }

  const loginDotDir = getGeminiLoginDotDir(loginId);
  const staged = readLiveGeminiFiles(loginDotDir);
  if (!staged.credsRaw || !parseGeminiOauthCreds(staged.credsRaw)) {
    return {
      success: false,
      error: 'Gemini sign-in did not produce oauth_creds.json. Complete login in `gemini` first.',
    };
  }

  const existing =
    (pending.existingAccountId
      ? listGeminiAccounts().find((p) => p.id === pending!.existingAccountId)
      : undefined) ??
    listGeminiAccounts().find((p) =>
      geminiIdentitiesMatch(
        { email: p.email ?? p.metadata?.email, subject: p.providerAccountId },
        staged.identity,
      ),
    );

  const profileId = existing?.id ?? randomUUID();
  ensureGeminiProfileDirs(profileId);
  const profileDotDir = getGeminiProfileDotDir(profileId);
  atomicWriteFileSync(path.join(profileDotDir, 'oauth_creds.json'), staged.credsRaw, 0o600);
  atomicWriteFileSync(getGeminiBackupPath(profileId), staged.credsRaw, 0o600);
  if (staged.accountsRaw) {
    atomicWriteFileSync(
      path.join(profileDotDir, 'google_accounts.json'),
      staged.accountsRaw,
      0o600,
    );
    atomicWriteFileSync(getGeminiBackupAccountsPath(profileId), staged.accountsRaw, 0o600);
  }
  writeGeminiHealthSidecar(profileId, staged.credsRaw, 'login');

  const profile: SavedAccountProfile = {
    id: profileId,
    providerId: 'gemini',
    addedAt: existing?.addedAt ?? pending.addedAt,
    label: pending.label || existing?.label || staged.identity.email || 'gemini',
    email: staged.identity.email ?? existing?.email,
    providerAccountId: staged.identity.subject ?? existing?.providerAccountId,
    metadata: {
      ...(existing?.metadata ?? {}),
      ...(staged.identity.email ? { email: staged.identity.email } : {}),
      authMode: 'oauth',
      origin: 'login',
    },
  };
  upsertSavedAccountProfile(profile);
  discardGeminiLogin(loginId);

  if (options.activate) {
    const sw = switchToGeminiAccount(profileId);
    if (!sw.success) {
      return { success: false, error: sw.error, profileId };
    }
  }

  return { success: true, profileId, geminiHome: getGeminiProfileHome(profileId) };
}

export function isLiveGeminiProfile(
  profile: SavedAccountProfile,
  geminiHome: string = getSystemGeminiHome(),
): boolean {
  const live = readLiveGeminiFiles(geminiHome);
  if (!live.credsRaw) return false;
  return geminiIdentitiesMatch(
    { email: profile.email ?? profile.metadata?.email, subject: profile.providerAccountId },
    live.identity,
  );
}

function readProfileGeminiCreds(profileId: string): {
  credsRaw: string | null;
  accountsRaw: string | null;
} {
  const dotDir = getGeminiProfileDotDir(profileId);
  const credsRaw =
    readTextOrNull(path.join(dotDir, 'oauth_creds.json')) ??
    readTextOrNull(getGeminiBackupPath(profileId));
  const accountsRaw =
    readTextOrNull(path.join(dotDir, 'google_accounts.json')) ??
    readTextOrNull(getGeminiBackupAccountsPath(profileId));
  return { credsRaw, accountsRaw };
}

function executeGeminiSwitch(
  profileId: string,
  scan: AccountConsumerScan,
  options: SwitchAccountOptions & { geminiHome?: string } = {},
): SwitchAccountResult {
  const liveHome = options.geminiHome ? path.resolve(options.geminiHome) : getSystemGeminiHome();
  if (isSidekickGeminiHome(liveHome)) {
    return switchFailure(
      'gemini',
      profileId,
      'Unset GEMINI_CLI_HOME before switching accounts; it points to a Sidekick-owned home.',
      { runningConsumers: scan.consumers },
    );
  }

  const target = listGeminiAccounts().find((p) => p.id === profileId);
  if (!target) {
    return switchFailure('gemini', profileId, `Gemini account ${profileId} not found.`, {
      runningConsumers: scan.consumers,
    });
  }

  return withGeminiAuthSwapLock(() => {
    const live = readLiveGeminiFiles(liveHome);
    const previousActive = getActiveGeminiAccount();
    const alreadyLive =
      Boolean(live.credsRaw) &&
      geminiIdentitiesMatch(
        { email: target.email ?? target.metadata?.email, subject: target.providerAccountId },
        live.identity,
      );

    if (alreadyLive && previousActive?.id === profileId) {
      return finishSwitchResult({
        success: true,
        provider: 'gemini',
        accountId: profileId,
        previousAccountId: previousActive?.id ?? null,
        alreadyActive: true,
        verified: true,
        verification: 'store',
        runningConsumers: scan.consumers,
        warnings: [],
        hints: [],
        email: target.email,
      });
    }

    const incoming = readProfileGeminiCreds(profileId);
    if (!incoming.credsRaw || !parseGeminiOauthCreds(incoming.credsRaw)) {
      return switchFailure(
        'gemini',
        profileId,
        `Saved Gemini credentials for "${target.label ?? target.email ?? profileId}" are missing or unreadable. Sign in again.`,
        { runningConsumers: scan.consumers },
      );
    }

    // Back up current live credentials into the outgoing profile before overwriting.
    if (live.credsRaw && previousActive && previousActive.id !== profileId) {
      try {
        ensureGeminiProfileDirs(previousActive.id);
        const outDot = getGeminiProfileDotDir(previousActive.id);
        atomicWriteFileSync(path.join(outDot, 'oauth_creds.json'), live.credsRaw, 0o600);
        atomicWriteFileSync(getGeminiBackupPath(previousActive.id), live.credsRaw, 0o600);
        if (live.accountsRaw) {
          atomicWriteFileSync(path.join(outDot, 'google_accounts.json'), live.accountsRaw, 0o600);
          atomicWriteFileSync(
            getGeminiBackupAccountsPath(previousActive.id),
            live.accountsRaw,
            0o600,
          );
        }
        writeGeminiHealthSidecar(previousActive.id, live.credsRaw, 'switch');
      } catch {
        // Non-fatal outgoing backup failure.
      }
    }

    fs.mkdirSync(liveHome, { recursive: true, mode: 0o700 });
    atomicWriteFileSync(path.join(liveHome, 'oauth_creds.json'), incoming.credsRaw, 0o600);
    if (incoming.accountsRaw) {
      atomicWriteFileSync(path.join(liveHome, 'google_accounts.json'), incoming.accountsRaw, 0o600);
    } else if (target.email) {
      atomicWriteJsonSync(path.join(liveHome, 'google_accounts.json'), {
        active: target.email,
        old: [],
      });
    }

    setActiveSavedAccount('gemini', profileId);
    writeGeminiHealthSidecar(profileId, incoming.credsRaw, 'switch');

    const lastSwitch =
      previousActive && previousActive.id !== profileId
        ? writeLastSwitch('gemini', previousActive.id, profileId)
        : undefined;

    return finishSwitchResult({
      success: true,
      provider: 'gemini',
      accountId: profileId,
      previousAccountId: previousActive?.id ?? null,
      alreadyActive: false,
      verified: true,
      verification: 'store',
      runningConsumers: scan.consumers,
      warnings: [],
      hints: [],
      email: target.email,
      ...(lastSwitch ? { undoToken: lastSwitch.token } : {}),
    });
  });
}

export function switchToGeminiAccount(
  profileId: string,
  options: SwitchAccountOptions & { geminiHome?: string } = {},
): SwitchAccountResult {
  const scan = inspectRunningAccountConsumersSync('gemini');
  return executeGeminiSwitch(profileId, scan, options);
}

export async function switchToGeminiAccountAsync(
  profileId: string,
  options: SwitchAccountOptions & { geminiHome?: string } = {},
): Promise<SwitchAccountResult> {
  const scan = await inspectRunningAccountConsumers('gemini');
  return executeGeminiSwitch(profileId, scan, options);
}

export function removeGeminiAccount(profileId: string): AccountManagerResult {
  const removed = removeSavedAccountProfile('gemini', profileId);
  if (!removed) {
    return { success: false, error: `Gemini account ${profileId} not found.` };
  }
  try {
    fs.rmSync(getGeminiProfileDir(profileId), { recursive: true, force: true });
  } catch {
    // Best effort cleanup.
  }
  return { success: true };
}

/**
 * Reconcile the live `~/.gemini/oauth_creds.json` with saved profiles: register
 * an unknown live login as a learned profile, fold rotated tokens into the
 * matching profile, and align `activeByProvider.gemini`.
 */
export function syncGeminiLiveStateUnlocked(
  options: {
    source?: 'live-sync' | 'switch';
    geminiHome?: string;
  } = {},
): ProviderSyncReport {
  const report = emptyProviderSyncReport();
  const liveHome = options.geminiHome ? path.resolve(options.geminiHome) : getSystemGeminiHome();
  if (isSidekickGeminiHome(liveHome)) return report;

  const live = readLiveGeminiFiles(liveHome);
  if (!live.credsRaw || !parseGeminiOauthCreds(live.credsRaw)) return report;
  if (!live.identity.email && !live.identity.subject) return report;

  const profiles = listGeminiAccounts();
  const matched = profiles.find((p) =>
    geminiIdentitiesMatch(
      { email: p.email ?? p.metadata?.email, subject: p.providerAccountId },
      live.identity,
    ),
  );

  const source = options.source ?? 'live-sync';
  if (!matched) {
    const profileId = randomUUID();
    ensureGeminiProfileDirs(profileId);
    const dotDir = getGeminiProfileDotDir(profileId);
    atomicWriteFileSync(path.join(dotDir, 'oauth_creds.json'), live.credsRaw, 0o600);
    atomicWriteFileSync(getGeminiBackupPath(profileId), live.credsRaw, 0o600);
    if (live.accountsRaw) {
      atomicWriteFileSync(path.join(dotDir, 'google_accounts.json'), live.accountsRaw, 0o600);
      atomicWriteFileSync(getGeminiBackupAccountsPath(profileId), live.accountsRaw, 0o600);
    }
    writeGeminiHealthSidecar(profileId, live.credsRaw, source);
    upsertSavedAccountProfile({
      id: profileId,
      providerId: 'gemini',
      addedAt: new Date().toISOString(),
      label: live.identity.email ?? 'gemini',
      email: live.identity.email,
      providerAccountId: live.identity.subject,
      metadata: {
        ...(live.identity.email ? { email: live.identity.email } : {}),
        authMode: 'oauth',
        origin: 'live-sync',
      },
    });
    setActiveSavedAccount('gemini', profileId);
    report.registered = { id: profileId, email: live.identity.email };
    return report;
  }

  const dotDir = getGeminiProfileDotDir(matched.id);
  const storedRaw = readTextOrNull(path.join(dotDir, 'oauth_creds.json'));
  if (storedRaw !== live.credsRaw) {
    ensureGeminiProfileDirs(matched.id);
    atomicWriteFileSync(path.join(dotDir, 'oauth_creds.json'), live.credsRaw, 0o600);
    atomicWriteFileSync(getGeminiBackupPath(matched.id), live.credsRaw, 0o600);
    if (live.accountsRaw) {
      atomicWriteFileSync(path.join(dotDir, 'google_accounts.json'), live.accountsRaw, 0o600);
      atomicWriteFileSync(getGeminiBackupAccountsPath(matched.id), live.accountsRaw, 0o600);
    }
    writeGeminiHealthSidecar(matched.id, live.credsRaw, source);
    report.folded = matched.id;
  }

  if (getActiveGeminiAccount()?.id !== matched.id) {
    setActiveSavedAccount('gemini', matched.id, { silent: true });
    report.repointed = matched.id;
  }
  return report;
}

export function cleanupAbandonedGeminiLogins(nowMs: number = Date.now()): number {
  let removed = 0;
  const dir = getGeminiLoginsDir();
  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry);
    try {
      const stat = fs.statSync(full);
      if (nowMs - stat.mtimeMs > ABANDONED_LOGIN_MAX_AGE_MS) {
        fs.rmSync(full, { recursive: true, force: true });
        removed += 1;
      }
    } catch {
      // Skip.
    }
  }
  return removed;
}

export { getGeminiProfileHome, getGeminiProfileDotDir, getGeminiProfilesDir };
