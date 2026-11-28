/**
 * Node-only Gemini CLI credential discovery and locked OAuth token refresh.
 *
 * Reads `~/.gemini/oauth_creds.json` (with optional macOS Keychain fallback for
 * HybridTokenStorage builds), `google_accounts.json`, and `settings.json`.
 * Never hardcodes Google OAuth client secrets: when refreshing an expired access
 * token, client credentials are discovered from `GEMINI_OAUTH_CLIENT_ID` /
 * `GEMINI_OAUTH_CLIENT_SECRET` or the locally installed `gemini` CLI package.
 */

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  isGeminiAccessTokenExpired,
  parseGeminiAuthIdentity,
  parseGeminiGoogleAccounts,
  parseGeminiOauthCreds,
  type GeminiAuthIdentity,
  type GeminiAuthMode,
  type GeminiOauthCreds,
} from './geminiAuth';
import { getSystemGeminiHome } from './geminiPaths';
import { atomicWriteFileSync, withFileLockSync } from './writers/atomic';

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const KEYCHAIN_SERVICE = 'gemini-cli-oauth';
const KEYCHAIN_ACCOUNT = 'main-account';
const DEFAULT_REFRESH_TIMEOUT_MS = 10_000;
const KEYCHAIN_TIMEOUT_MS = 3_000;

export type GeminiCredentialSource = 'file' | 'keychain' | 'none';

export interface GeminiCredentialsRead {
  creds: GeminiOauthCreds | null;
  identity: GeminiAuthIdentity;
  source: GeminiCredentialSource;
  geminiHome: string;
  credsPath: string;
}

export interface ReadGeminiCredentialsOptions {
  geminiHome?: string;
  env?: NodeJS.ProcessEnv;
  /** Read macOS Keychain fallback when `oauth_creds.json` is absent. Default true. */
  allowKeychain?: boolean;
  /** Override keychain reader (for tests). */
  readKeychain?: () => string | null;
}

export interface GeminiOauthClientCredentials {
  clientId: string;
  clientSecret: string;
  source: 'env' | 'gemini-cli';
}

export interface DiscoverGeminiOauthClientOptions {
  env?: NodeJS.ProcessEnv;
  geminiBinaryPath?: string | null;
}

export interface RefreshGeminiTokenOptions extends ReadGeminiCredentialsOptions {
  fetchImpl?: typeof fetch;
  tokenUrl?: string;
  timeoutMs?: number;
  now?: number;
  oauthClient?: GeminiOauthClientCredentials | null;
  geminiBinaryPath?: string | null;
  /** Persist refreshed credentials back to `oauth_creds.json` when source is file. Default true. */
  persist?: boolean;
}

export interface RefreshGeminiTokenResult {
  ok: boolean;
  creds?: GeminiOauthCreds;
  error?: string;
  failureKind?: 'auth' | 'network' | 'server' | 'unknown';
  httpStatus?: number;
  refreshed?: boolean;
}

let cachedCliOauthClient: GeminiOauthClientCredentials | null | undefined;

/** Test-only helper to clear the memoised local CLI client lookup. */
export function _resetGeminiOauthClientCache(): void {
  cachedCliOauthClient = undefined;
}

function readTextOrNull(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function readMacKeychainGeminiOauth(): string | null {
  if (process.platform !== 'darwin') return null;
  try {
    const out = execFileSync(
      'security',
      ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', KEYCHAIN_ACCOUNT, '-w'],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: KEYCHAIN_TIMEOUT_MS,
      },
    );
    return out.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Read Gemini CLI OAuth credentials and identity metadata without performing
 * any network calls.
 */
export function readGeminiOauthCredentials(
  options: ReadGeminiCredentialsOptions = {},
): GeminiCredentialsRead {
  const geminiHome = options.geminiHome
    ? path.resolve(options.geminiHome)
    : getSystemGeminiHome(options.env);
  const credsPath = path.join(geminiHome, 'oauth_creds.json');
  const accountsRaw = readTextOrNull(path.join(geminiHome, 'google_accounts.json'));
  const settingsRaw = readTextOrNull(path.join(geminiHome, 'settings.json'));
  const accounts = parseGeminiGoogleAccounts(accountsRaw);

  const fileRaw = readTextOrNull(credsPath);
  const fileCreds = parseGeminiOauthCreds(fileRaw);
  if (fileCreds) {
    return {
      creds: fileCreds,
      identity: parseGeminiAuthIdentity(fileCreds, accounts, settingsRaw),
      source: 'file',
      geminiHome,
      credsPath,
    };
  }

  if (options.allowKeychain !== false) {
    const keychainRaw = options.readKeychain
      ? options.readKeychain()
      : readMacKeychainGeminiOauth();
    const keychainCreds = parseGeminiOauthCreds(keychainRaw);
    if (keychainCreds) {
      return {
        creds: keychainCreds,
        identity: parseGeminiAuthIdentity(keychainCreds, accounts, settingsRaw),
        source: 'keychain',
        geminiHome,
        credsPath,
      };
    }
  }

  return {
    creds: null,
    identity: parseGeminiAuthIdentity(null, accounts, settingsRaw),
    source: 'none',
    geminiHome,
    credsPath,
  };
}

/** Quick check for whether Gemini CLI OAuth credentials appear configured on disk. */
export function hasGeminiOauthCredentials(options: ReadGeminiCredentialsOptions = {}): boolean {
  const read = readGeminiOauthCredentials({ ...options, allowKeychain: false });
  return Boolean(read.creds?.access_token || read.creds?.refresh_token);
}

function findGeminiBinary(env: NodeJS.ProcessEnv = process.env): string | null {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, ['gemini'], {
      encoding: 'utf8',
      env,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2_000,
    });
    const first = out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    // Fall through to common install locations.
  }

  const home = os.homedir();
  const candidates = [
    '/opt/homebrew/bin/gemini',
    '/usr/local/bin/gemini',
    path.join(home, '.npm-global', 'bin', 'gemini'),
    path.join(home, '.local', 'bin', 'gemini'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

const CLIENT_ID_RE =
  /OAUTH_CLIENT_ID\s*=\s*['"]([0-9A-Za-z._-]+\.apps\.googleusercontent\.com)['"]/;
const CLIENT_SECRET_RE = /OAUTH_CLIENT_SECRET\s*=\s*['"]([A-Za-z0-9_-]{12,})['"]/;

function extractOauthClientFromJs(source: string): GeminiOauthClientCredentials | null {
  const idMatch = source.match(CLIENT_ID_RE);
  const secretMatch = source.match(CLIENT_SECRET_RE);
  if (!idMatch?.[1] || !secretMatch?.[1]) return null;
  return {
    clientId: idMatch[1],
    clientSecret: secretMatch[1],
    source: 'gemini-cli',
  };
}

function oauth2CandidatePaths(realBinaryPath: string): string[] {
  const binDir = path.dirname(realBinaryPath);
  const pkgRoot = path.resolve(binDir, '..');
  const grandParent = path.resolve(pkgRoot, '..');
  const relPaths = [
    path.join(
      pkgRoot,
      'node_modules',
      '@google',
      'gemini-cli-core',
      'dist',
      'src',
      'code_assist',
      'oauth2.js',
    ),
    path.join(
      grandParent,
      'node_modules',
      '@google',
      'gemini-cli-core',
      'dist',
      'src',
      'code_assist',
      'oauth2.js',
    ),
    path.join(pkgRoot, 'dist', 'src', 'code_assist', 'oauth2.js'),
    path.join(grandParent, 'gemini-cli-core', 'dist', 'src', 'code_assist', 'oauth2.js'),
  ];
  return Array.from(new Set(relPaths));
}

/**
 * Discover OAuth client credentials for refreshing Gemini CLI tokens.
 * Checks `GEMINI_OAUTH_CLIENT_ID` / `GEMINI_OAUTH_CLIENT_SECRET` first, then
 * inspects the locally installed `gemini` CLI package. Never uses hardcoded secrets.
 */
export function discoverGeminiOauthClient(
  options: DiscoverGeminiOauthClientOptions = {},
): GeminiOauthClientCredentials | null {
  const env = options.env ?? process.env;
  const envId = env.GEMINI_OAUTH_CLIENT_ID?.trim();
  const envSecret = env.GEMINI_OAUTH_CLIENT_SECRET?.trim();
  if (envId && envSecret) {
    return { clientId: envId, clientSecret: envSecret, source: 'env' };
  }

  if (options.geminiBinaryPath === undefined && cachedCliOauthClient !== undefined) {
    return cachedCliOauthClient;
  }

  const binPath =
    options.geminiBinaryPath !== undefined ? options.geminiBinaryPath : findGeminiBinary(env);
  if (!binPath) {
    if (options.geminiBinaryPath === undefined) cachedCliOauthClient = null;
    return null;
  }

  let realBin = binPath;
  try {
    realBin = fs.realpathSync(binPath);
  } catch {
    // Keep original path.
  }

  for (const candidate of oauth2CandidatePaths(realBin)) {
    const content = readTextOrNull(candidate);
    if (!content) continue;
    const found = extractOauthClientFromJs(content);
    if (found) {
      if (options.geminiBinaryPath === undefined) cachedCliOauthClient = found;
      return found;
    }
  }

  if (options.geminiBinaryPath === undefined) cachedCliOauthClient = null;
  return null;
}

function sanitizeSecrets(message: string, secrets: Array<string | undefined>): string {
  let out = message;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) out = out.split(secret).join('<redacted>');
  }
  return out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <redacted>');
}

/**
 * Refresh an expired Gemini CLI OAuth access token using `refresh_token`.
 * Uses a cross-process file lock on `<geminiHome>/.oauth_refresh.lock` when
 * persisting back to `oauth_creds.json`.
 */
export async function refreshGeminiAccessToken(
  creds: GeminiOauthCreds,
  options: RefreshGeminiTokenOptions = {},
): Promise<RefreshGeminiTokenResult> {
  const refreshToken = creds.refresh_token?.trim();
  if (!refreshToken) {
    return {
      ok: false,
      error:
        'Gemini OAuth token expired and no refresh token is available. Run `gemini` to sign in again.',
      failureKind: 'auth',
    };
  }

  const nowMs = options.now ?? Date.now();
  const geminiHome = options.geminiHome
    ? path.resolve(options.geminiHome)
    : getSystemGeminiHome(options.env);
  const credsPath = path.join(geminiHome, 'oauth_creds.json');
  const shouldPersist = options.persist !== false && fs.existsSync(credsPath);

  const client =
    options.oauthClient !== undefined
      ? options.oauthClient
      : discoverGeminiOauthClient({
          env: options.env,
          geminiBinaryPath: options.geminiBinaryPath,
        });
  if (!client) {
    return {
      ok: false,
      error:
        'Gemini OAuth token expired and local Gemini CLI OAuth client credentials could not be discovered. Run `gemini` to refresh your login.',
      failureKind: 'auth',
    };
  }

  // Re-check disk before hitting the network in case another process already refreshed.
  if (shouldPersist) {
    const latest = parseGeminiOauthCreds(readTextOrNull(credsPath));
    if (latest?.access_token && !isGeminiAccessTokenExpired(latest, nowMs)) {
      return { ok: true, creds: latest, refreshed: false };
    }
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const tokenUrl = options.tokenUrl ?? GOOGLE_OAUTH_TOKEN_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_REFRESH_TIMEOUT_MS;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  timeout.unref?.();

  try {
    const body = new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });
    const response = await fetchImpl(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: controller.signal,
    });

    const text = await response.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      const json: unknown = JSON.parse(text);
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        parsed = json as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const errCode = typeof parsed?.error === 'string' ? parsed.error : '';
      const errDesc = typeof parsed?.error_description === 'string' ? parsed.error_description : '';
      const isAuth =
        response.status === 400 ||
        response.status === 401 ||
        response.status === 403 ||
        errCode === 'invalid_grant' ||
        errCode === 'unauthorized_client';
      const failureKind = isAuth ? 'auth' : response.status >= 500 ? 'server' : 'unknown';
      const rawMsg = isAuth
        ? `Gemini OAuth token refresh failed (HTTP ${response.status}${errCode ? `: ${errCode}` : ''}). Run \`gemini\` to sign in again.`
        : `Google OAuth token endpoint error (HTTP ${response.status}).`;
      return {
        ok: false,
        error: sanitizeSecrets([rawMsg, errDesc].filter(Boolean).join(' '), [
          refreshToken,
          client.clientSecret,
          creds.access_token,
        ]),
        failureKind,
        httpStatus: response.status,
      };
    }

    const accessToken = typeof parsed?.access_token === 'string' ? parsed.access_token.trim() : '';
    if (!accessToken) {
      return {
        ok: false,
        error: 'Google OAuth token endpoint returned no access_token.',
        failureKind: 'unknown',
      };
    }

    const expiresIn =
      typeof parsed?.expires_in === 'number' && Number.isFinite(parsed.expires_in)
        ? parsed.expires_in
        : 3600;
    const nextCreds: GeminiOauthCreds = {
      ...creds,
      access_token: accessToken,
      expiry_date: nowMs + expiresIn * 1000,
      ...(typeof parsed?.id_token === 'string' && parsed.id_token
        ? { id_token: parsed.id_token }
        : {}),
      ...(typeof parsed?.refresh_token === 'string' && parsed.refresh_token
        ? { refresh_token: parsed.refresh_token }
        : {}),
      ...(typeof parsed?.token_type === 'string' && parsed.token_type
        ? { token_type: parsed.token_type }
        : {}),
      ...(typeof parsed?.scope === 'string' && parsed.scope ? { scope: parsed.scope } : {}),
    };

    if (shouldPersist) {
      try {
        fs.mkdirSync(geminiHome, { recursive: true, mode: 0o700 });
        withFileLockSync(path.join(geminiHome, '.oauth_refresh.lock'), () => {
          const currentDisk = parseGeminiOauthCreds(readTextOrNull(credsPath));
          const merged: GeminiOauthCreds = {
            ...(currentDisk ?? {}),
            ...nextCreds,
          };
          atomicWriteFileSync(credsPath, JSON.stringify(merged, null, 2) + '\n', 0o600);
        });
      } catch {
        // Best effort: still return the valid in-memory token.
      }
    }

    return { ok: true, creds: nextCreds, refreshed: true };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      error: isAbort
        ? 'Google OAuth token refresh timed out.'
        : 'Google OAuth token refresh network error.',
      failureKind: 'network',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface ReadGeminiAccessTokenResult {
  accessToken: string | null;
  creds: GeminiOauthCreds | null;
  identity: GeminiAuthIdentity;
  authMode: GeminiAuthMode;
  refreshed: boolean;
  error?: string;
  failureKind?: 'auth' | 'network' | 'server' | 'unknown';
  httpStatus?: number;
}

/**
 * Read a usable Gemini OAuth access token, refreshing automatically when
 * expired and `allowRefresh !== false`.
 */
export async function readGeminiAccessToken(
  options: RefreshGeminiTokenOptions & { allowRefresh?: boolean; forceRefresh?: boolean } = {},
): Promise<ReadGeminiAccessTokenResult> {
  const read = readGeminiOauthCredentials(options);
  const { creds, identity } = read;
  const authMode = identity.authMode;

  if (!creds) {
    const error =
      authMode === 'gemini-api-key' || authMode === 'vertex-ai'
        ? `Gemini CLI is configured for ${authMode} authentication; subscription quota requires Google OAuth sign-in.`
        : 'No Gemini CLI OAuth credentials found. Sign in with `gemini` first.';
    return {
      accessToken: null,
      creds: null,
      identity,
      authMode,
      refreshed: false,
      error,
      failureKind: 'auth',
    };
  }

  const nowMs = options.now ?? Date.now();
  const needsRefresh =
    options.forceRefresh === true ||
    !creds.access_token ||
    isGeminiAccessTokenExpired(creds, nowMs);

  if (!needsRefresh && creds.access_token) {
    return {
      accessToken: creds.access_token,
      creds,
      identity,
      authMode,
      refreshed: false,
    };
  }

  if (options.allowRefresh === false) {
    return {
      accessToken: null,
      creds,
      identity,
      authMode,
      refreshed: false,
      error: 'Gemini OAuth access token has expired. Run `gemini` to refresh your login.',
      failureKind: 'auth',
    };
  }

  const refreshed = await refreshGeminiAccessToken(creds, options);
  if (refreshed.ok && refreshed.creds?.access_token) {
    return {
      accessToken: refreshed.creds.access_token,
      creds: refreshed.creds,
      identity: parseGeminiAuthIdentity(refreshed.creds, null),
      authMode,
      refreshed: refreshed.refreshed === true,
    };
  }

  return {
    accessToken: null,
    creds,
    identity,
    authMode,
    refreshed: false,
    error: refreshed.error ?? 'Gemini OAuth access token could not be refreshed.',
    failureKind: refreshed.failureKind ?? 'auth',
    httpStatus: refreshed.httpStatus,
  };
}
