/**
 * Path helpers for Gemini CLI (`~/.gemini` and `GEMINI_CLI_HOME`) and
 * Sidekick-managed Gemini account profiles.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getAccountsDir, listSavedAccountProfiles } from './accountRegistry';

function assertGeminiAccountId(id: string): void {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)) {
    throw new Error('Invalid Gemini account id.');
  }
}

/**
 * Resolve the `.gemini` config directory for the live Gemini CLI install.
 *
 * Gemini CLI honors `GEMINI_CLI_HOME` as a replacement for `os.homedir()`,
 * storing its files in `<GEMINI_CLI_HOME>/.gemini`. Callers that pass a path
 * already ending in `.gemini` are also accepted transparently.
 */
export function getSystemGeminiHome(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.GEMINI_CLI_HOME?.trim();
  if (explicit) {
    const resolved = path.resolve(explicit);
    if (path.basename(resolved) === '.gemini') return resolved;
    return path.join(resolved, '.gemini');
  }
  return path.join(os.homedir(), '.gemini');
}

/**
 * The parent directory suitable for setting `GEMINI_CLI_HOME` so Gemini CLI
 * uses `dotDir` (its `.gemini` directory).
 */
export function geminiCliHomeForDotDir(dotDir: string): string {
  const resolved = path.resolve(dotDir);
  return path.basename(resolved) === '.gemini' ? path.dirname(resolved) : resolved;
}

export function getGeminiProfilesDir(): string {
  return path.join(getAccountsDir(), 'gemini', 'profiles');
}

export function getGeminiProfileDir(profileId: string): string {
  assertGeminiAccountId(profileId);
  return path.join(getGeminiProfilesDir(), profileId);
}

/** Parent directory passed as `GEMINI_CLI_HOME` for an isolated saved profile. */
export function getGeminiProfileHome(profileId: string): string {
  return path.join(getGeminiProfileDir(profileId), 'home');
}

/** The `.gemini` directory inside an isolated saved profile home. */
export function getGeminiProfileDotDir(profileId: string): string {
  return path.join(getGeminiProfileHome(profileId), '.gemini');
}

export function getGeminiProfileStatePath(profileId: string): string {
  return path.join(getGeminiProfileDir(profileId), 'profile.json');
}

export function getGeminiBackupPath(profileId: string): string {
  return path.join(getGeminiProfileDir(profileId), 'oauth_creds.backup.json');
}

export function getGeminiBackupAccountsPath(profileId: string): string {
  return path.join(getGeminiProfileDir(profileId), 'google_accounts.backup.json');
}

export function getGeminiLoginsDir(): string {
  return path.join(getAccountsDir(), 'gemini', 'logins');
}

export function getGeminiLoginDir(loginId: string): string {
  assertGeminiAccountId(loginId);
  return path.join(getGeminiLoginsDir(), loginId);
}

export function getGeminiLoginHome(loginId: string): string {
  return path.join(getGeminiLoginDir(loginId), 'home');
}

export function getGeminiLoginDotDir(loginId: string): string {
  return path.join(getGeminiLoginHome(loginId), '.gemini');
}

export function getGeminiLoginStatePath(loginId: string): string {
  return path.join(getGeminiLoginDir(loginId), 'login.json');
}

export function ensureGeminiProfileDirs(profileId: string): void {
  fs.mkdirSync(getGeminiProfileDotDir(profileId), { recursive: true, mode: 0o700 });
}

export function ensureGeminiLoginDirs(loginId: string): void {
  fs.mkdirSync(getGeminiLoginDotDir(loginId), { recursive: true, mode: 0o700 });
}

/** True when `dir` points inside Sidekick's own `accounts/gemini/` storage tree. */
export function isSidekickGeminiHome(dir: string): boolean {
  const root = path.resolve(path.join(getAccountsDir(), 'gemini'));
  const target = path.resolve(dir);
  return target === root || target.startsWith(`${root}${path.sep}`);
}

/**
 * All `.gemini` directories Sidekick should monitor for sessions: the live
 * system home plus every saved profile's isolated `.gemini` directory.
 */
export function getGeminiMonitoringHomes(env: NodeJS.ProcessEnv = process.env): string[] {
  const homes = new Set<string>();
  homes.add(path.resolve(getSystemGeminiHome(env)));
  try {
    for (const profile of listSavedAccountProfiles('gemini')) {
      try {
        homes.add(path.resolve(getGeminiProfileDotDir(profile.id)));
      } catch {
        // Ignore malformed profile ids.
      }
    }
  } catch {
    // Registry unreadable; keep the live home.
  }
  return Array.from(homes);
}

export function getGeminiExecutionEnv(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const requested = baseEnv.GEMINI_CLI_HOME?.trim();
  if (requested) return { ...baseEnv };
  return {
    ...baseEnv,
    GEMINI_CLI_HOME: geminiCliHomeForDotDir(getSystemGeminiHome(baseEnv)),
  };
}
