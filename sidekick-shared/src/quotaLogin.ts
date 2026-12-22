import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import {
  getAccountsDir,
  readSavedAccountRegistry,
  type SavedAccountProfile,
} from './accountRegistry';
import { isAccountLeaseHeld } from './accountLease';
import { withClaudeAuthSwapLock } from './accounts';
import {
  getClaudeProfileHome,
  readLiveClaudeIdentity,
  readLiveClaudeOrganizationUuid,
} from './claudeProfiles';
import { readClaudeCredentialStore } from './credentialIO';
import { parseClaudeCredentialBlob } from './claudeCredentials';
import { withCodexAuthSwapLock } from './codexProfiles';
import {
  getSystemCodexHome,
  getCodexProfileHome,
  getCodexCredentialStoreMode,
  readFileOrNull,
} from './codexPaths';
import { readAuthIdentityFromRaw, parseAuthJson, readAccessTokenExpiry } from './codexAuth';
import { withGeminiAuthSwapLock } from './geminiProfiles';
import { getSystemGeminiHome, getGeminiProfileDotDir } from './geminiPaths';
import { readGeminiOauthCredentials } from './geminiCredentials';
import type { ClaudePlanInfo } from './quota';

export const digest = (...parts: unknown[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');
export function profileKey(p: SavedAccountProfile) {
  return digest(
    p.providerId,
    p.id,
    p.addedAt,
    p.providerAccountId,
    p.metadata?.workspaceId,
    p.email ?? p.metadata?.email,
  );
}
export class ProfileError extends Error {}
export interface Login {
  token: string;
  identity: string;
  active: boolean;
  plan?: ClaudePlanInfo;
  workspace?: string;
  org?: string;
}
function readLogin(p: SavedAccountProfile): Login {
  const { id, providerId: provider } = p;
  const registry = readSavedAccountRegistry();
  if (
    !registry?.accounts.some((other) => profileKey(other) === profileKey(p)) ||
    !/^[\w-]+$/.test(id)
  )
    throw new ProfileError('Profile changed. Reload accounts.');
  const active = registry.activeByProvider[provider] === id;
  const email = (p.email ?? p.metadata?.email)?.toLowerCase();
  if (
    isAccountLeaseHeld(provider, id) ||
    fs.existsSync(
      path.join(
        getAccountsDir(),
        provider === 'claude-code' ? 'claude' : provider,
        'switch-journal.json',
      ),
    )
  )
    throw new ProfileError('Profile busy. Try again later.');
  const mismatch = new ProfileError('Cannot confirm this login. Check the saved profile.');
  const expired = new ProfileError('Token expired or unavailable. Sign in again.');
  if (provider === 'claude-code') {
    const home = active ? undefined : getClaudeProfileHome(id);
    const identity = readLiveClaudeIdentity(home);
    const org = readLiveClaudeOrganizationUuid(home) ?? undefined;
    if (
      !identity ||
      identity.uuid !== (p.providerAccountId ?? id) ||
      (email && identity.email.toLowerCase() !== email)
    )
      throw mismatch;
    const store = readClaudeCredentialStore(home);
    const creds = store.status === 'ok' ? parseClaudeCredentialBlob(store.blob) : null;
    if (!creds || (creds.expiresAt !== undefined && creds.expiresAt <= Date.now())) throw expired;
    if (
      readLiveClaudeIdentity(home)?.uuid !== identity.uuid ||
      org !== (readLiveClaudeOrganizationUuid(home) ?? undefined)
    )
      throw mismatch;
    return {
      active,
      org,
      identity: digest(provider, identity.uuid, org),
      token: creds.accessToken,
      plan: { subscriptionType: creds.subscriptionType, rateLimitTier: creds.rateLimitTier },
    };
  }
  if (provider === 'codex') {
    const home = active ? getSystemCodexHome() : getCodexProfileHome(id);
    if (!['unknown', 'file'].includes(getCodexCredentialStoreMode(home)))
      throw new ProfileError('Codex file-based sign-in required.');
    const raw = readFileOrNull(path.join(home, 'auth.json'));
    const who = readAuthIdentityFromRaw(raw);
    const tokens = parseAuthJson(raw)?.tokens;
    const workspace = p.metadata?.workspaceId ?? p.providerAccountId;
    if (
      !who ||
      who.authMode !== 'chatgpt' ||
      !workspace ||
      who.workspaceId !== workspace ||
      !email ||
      who.email?.toLowerCase() !== email ||
      (tokens?.account_id && tokens.account_id !== workspace)
    )
      throw mismatch;
    if (!tokens?.access_token || (readAccessTokenExpiry(raw) ?? Infinity) <= Date.now())
      throw expired;
    return {
      active,
      workspace,
      token: tokens.access_token,
      identity: digest(provider, workspace, email),
    };
  }
  const geminiHome = active ? getSystemGeminiHome() : getGeminiProfileDotDir(id);
  const { identity, creds } = readGeminiOauthCredentials({ geminiHome, allowKeychain: false });
  if (
    !p.providerAccountId ||
    identity.subject !== p.providerAccountId ||
    (email && identity.email?.toLowerCase() !== email)
  )
    throw mismatch;
  if (!creds?.access_token || (creds.expiry_date ?? Infinity) <= Date.now()) throw expired;
  return { active, token: creds.access_token, identity: digest(provider, identity.subject) };
}
// Synchronous critical sections only. No lock is held while contacting a provider.
export function withQuotaLogin<T>(
  p: SavedAccountProfile,
  fn: (login: Login) => T,
  expected?: Login,
): T {
  const lock =
    p.providerId === 'codex'
      ? withCodexAuthSwapLock
      : p.providerId === 'gemini'
        ? withGeminiAuthSwapLock
        : withClaudeAuthSwapLock;
  return lock(() => {
    const login = readLogin(p);
    if (
      expected &&
      (login.identity !== expected.identity ||
        login.token !== expected.token ||
        login.active !== expected.active)
    )
      throw new ProfileError('Login changed. Refresh again.');
    return fn(login);
  });
}
