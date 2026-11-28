/**
 * Pure identity and JWT parsing helpers for Gemini CLI OAuth credentials.
 *
 * No filesystem I/O: callers pass the raw JSON strings or parsed objects read
 * from `~/.gemini/oauth_creds.json`, `google_accounts.json`, and `settings.json`.
 */

import * as crypto from 'crypto';

export type GeminiAuthMode =
  | 'oauth-personal'
  | 'gemini-api-key'
  | 'vertex-ai'
  | 'cloud-shell'
  | 'unknown';

export interface GeminiOauthCreds {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  token_type?: string;
  scope?: string;
  expiry_date?: number;
  [key: string]: unknown;
}

export interface GeminiGoogleAccountsJson {
  active?: string | null;
  old?: string[];
}

export interface GeminiAuthIdentity {
  email?: string;
  subject?: string;
  hostedDomain?: string;
  authMode: GeminiAuthMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Decode the payload of a JWT (`header.payload.signature`) without verifying
 * the signature. Used strictly for identity/display claims (`email`, `sub`, `hd`).
 */
export function decodeGeminiJwtPayload(token: string | undefined): Record<string, unknown> | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const json = Buffer.from(base64 + pad, 'base64').toString('utf8');
    const parsed: unknown = JSON.parse(json);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Parse `~/.gemini/oauth_creds.json` contents. Returns null on invalid input. */
export function parseGeminiOauthCreds(raw: string | null | undefined): GeminiOauthCreds | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    // Some keychain wrappers nest under `{ token: { accessToken, ... } }` or snake_case.
    const candidate = isRecord(parsed.token) ? parsed.token : parsed;
    const accessToken =
      nonEmptyString(candidate.access_token) ?? nonEmptyString(candidate.accessToken);
    const refreshToken =
      nonEmptyString(candidate.refresh_token) ?? nonEmptyString(candidate.refreshToken);
    const idToken = nonEmptyString(candidate.id_token) ?? nonEmptyString(candidate.idToken);
    const expiryRaw = candidate.expiry_date ?? candidate.expiresAt ?? candidate.expiryDate;
    const expiryDate =
      typeof expiryRaw === 'number' && Number.isFinite(expiryRaw)
        ? expiryRaw
        : typeof expiryRaw === 'string' && Number.isFinite(Number(expiryRaw))
          ? Number(expiryRaw)
          : undefined;
    if (!accessToken && !refreshToken && !idToken) return null;
    return {
      ...candidate,
      ...(accessToken ? { access_token: accessToken } : {}),
      ...(refreshToken ? { refresh_token: refreshToken } : {}),
      ...(idToken ? { id_token: idToken } : {}),
      ...(expiryDate !== undefined ? { expiry_date: expiryDate } : {}),
    };
  } catch {
    return null;
  }
}

/** Parse `~/.gemini/google_accounts.json`. */
export function parseGeminiGoogleAccounts(
  raw: string | null | undefined,
): GeminiGoogleAccountsJson | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const active = nonEmptyString(parsed.active) ?? null;
    const old = Array.isArray(parsed.old)
      ? parsed.old.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
      : undefined;
    return { active, ...(old ? { old } : {}) };
  } catch {
    return null;
  }
}

/** Extract the configured Gemini CLI authentication mode from `~/.gemini/settings.json`. */
export function parseGeminiAuthModeFromSettings(raw: string | null | undefined): GeminiAuthMode {
  if (!raw || typeof raw !== 'string') return 'unknown';
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return 'unknown';
    const security = isRecord(parsed.security) ? parsed.security : undefined;
    const auth = security && isRecord(security.auth) ? security.auth : undefined;
    const selected =
      nonEmptyString(auth?.selectedType) ??
      nonEmptyString(parsed.selectedAuthType) ??
      nonEmptyString(parsed.authType);
    if (!selected) return 'unknown';
    const lower = selected.toLowerCase();
    if (lower.includes('oauth') || lower === 'login-with-google') return 'oauth-personal';
    if (lower.includes('api-key') || lower === 'gemini-api-key') return 'gemini-api-key';
    if (lower.includes('vertex')) return 'vertex-ai';
    if (lower.includes('cloud-shell') || lower.includes('compute')) return 'cloud-shell';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Derive user email, Google subject ID, hosted domain, and auth mode from Gemini CLI files. */
export function parseGeminiAuthIdentity(
  creds: GeminiOauthCreds | null,
  accounts: GeminiGoogleAccountsJson | null = null,
  settingsRaw?: string | null,
): GeminiAuthIdentity {
  const jwt = decodeGeminiJwtPayload(creds?.id_token);
  const email = nonEmptyString(jwt?.email) ?? nonEmptyString(accounts?.active);
  const subject = nonEmptyString(jwt?.sub);
  const hostedDomain = nonEmptyString(jwt?.hd);
  let authMode = parseGeminiAuthModeFromSettings(settingsRaw);
  if (authMode === 'unknown' && (creds?.access_token || creds?.refresh_token)) {
    authMode = 'oauth-personal';
  }
  return {
    ...(email ? { email } : {}),
    ...(subject ? { subject } : {}),
    ...(hostedDomain ? { hostedDomain } : {}),
    authMode,
  };
}

/** Stable secret-free fingerprint (`sha256(refreshToken).slice(0, 16)`) for rotation checks. */
export function geminiRefreshFingerprint(refreshToken: string | undefined): string | undefined {
  const trimmed = nonEmptyString(refreshToken);
  if (!trimmed) return undefined;
  return crypto.createHash('sha256').update(trimmed).digest('hex').slice(0, 16);
}

/** Compare two Gemini identities for profile matching (subject preferred, then case-insensitive email). */
export function geminiIdentitiesMatch(
  left: Pick<GeminiAuthIdentity, 'email' | 'subject'> | null | undefined,
  right: Pick<GeminiAuthIdentity, 'email' | 'subject'> | null | undefined,
): boolean {
  if (!left || !right) return false;
  if (left.subject && right.subject) return left.subject === right.subject;
  if (left.email && right.email) return left.email.toLowerCase() === right.email.toLowerCase();
  return false;
}

/** Return true when an OAuth access token is expired (or within `skewMs` of expiry). */
export function isGeminiAccessTokenExpired(
  creds: Pick<GeminiOauthCreds, 'expiry_date'> | null | undefined,
  nowMs: number = Date.now(),
  skewMs: number = 60_000,
): boolean {
  if (!creds || typeof creds.expiry_date !== 'number' || !Number.isFinite(creds.expiry_date)) {
    return false;
  }
  return creds.expiry_date <= nowMs + skewMs;
}
