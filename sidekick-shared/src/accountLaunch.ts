/**
 * Environment for running a provider CLI against a saved profile without
 * touching the live home: two accounts can run side by side, each with its
 * own refresh-token chain.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { AccountProviderId } from './accountRegistry';
import { listSavedAccountProfiles } from './accountRegistry';
import { getAccountHealth, type AccountHealth } from './accountHealth';
import {
  CLAUDE_SECURESTORAGE_CONFIG_DIR_ENV,
  getClaudeProfileHome,
  getLiveClaudeHome,
  isDefaultClaudeHome,
} from './claudeProfiles';
import { restoreClaudeProfileFromBackup } from './accounts';
import { isSidekickCodexHome } from './codexCredentialStore';
import { restoreCodexProfileFromBackup, isLiveCodexProfile } from './codexProfiles';
import {
  forceFileCredentialStore,
  getCodexCredentialStoreMode,
  getCodexProfileHome,
  getSystemCodexHome,
  readFileOrNull,
} from './codexPaths';
import {
  geminiCliHomeForDotDir,
  getGeminiProfileDotDir,
  getGeminiProfileHome,
  getSystemGeminiHome,
  isSidekickGeminiHome,
} from './geminiPaths';
import { isLiveGeminiProfile } from './geminiProfiles';
import { atomicWriteFileSync, atomicWriteJsonSync } from './writers/atomic';

export interface AccountLaunchEnv {
  provider: AccountProviderId;
  accountId: string;
  label?: string;
  email?: string;
  /** The isolated home the CLI will use. */
  home: string;
  /** Variables to set on the child. */
  env: Record<string, string>;
  /** Variables the host must remove from the child's environment. */
  envUnset: string[];
  command: 'claude' | 'codex' | 'gemini';
  health: AccountHealth;
  warnings: string[];
  /** Set when the account cannot be launched (expired or missing credentials). */
  error?: string;
}

export interface AccountLaunchOptions {
  /**
   * Copy the live `settings.json` / `config.toml` into the profile home once
   * so the isolated session behaves like the live one (default true). Never
   * touches credentials or `oauthAccount`.
   */
  materialize?: boolean;
  /** Launch even when the stored credential is reported expired. */
  force?: boolean;
  /**
   * Claude: when the profile home has no credential but its backup does,
   * restore it there first (default true). Keep-alive passes false: it never
   * restores backups.
   */
  restoreBackup?: boolean;
}

function materializeClaudeHome(home: string): void {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const liveHome = getLiveClaudeHome();
  const settingsTarget = path.join(home, 'settings.json');
  if (!fs.existsSync(settingsTarget)) {
    const settings = readFileOrNull(path.join(liveHome, 'settings.json'));
    if (settings) atomicWriteFileSync(settingsTarget, settings);
  }
  const configPath = path.join(home, '.claude.json');
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>;
  } catch {
    /* fresh */
  }
  if (config.hasCompletedOnboarding !== true) {
    atomicWriteJsonSync(configPath, { ...config, hasCompletedOnboarding: true });
  }
}

function materializeCodexHome(home: string): void {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const configTarget = path.join(home, 'config.toml');
  const current = readFileOrNull(configTarget);
  const source = current ?? readFileOrNull(path.join(getSystemCodexHome(), 'config.toml')) ?? '';
  const fileMode = forceFileCredentialStore(source);
  if (fileMode !== current) atomicWriteFileSync(configTarget, fileMode);
}

function materializeGeminiHome(accountId: string): void {
  const dotDir = getGeminiProfileDotDir(accountId);
  fs.mkdirSync(dotDir, { recursive: true, mode: 0o700 });
  const settingsTarget = path.join(dotDir, 'settings.json');
  if (!fs.existsSync(settingsTarget)) {
    const settings = readFileOrNull(path.join(getSystemGeminiHome(), 'settings.json'));
    if (settings) atomicWriteFileSync(settingsTarget, settings);
  }
}

export function getAccountLaunchEnv(
  provider: AccountProviderId,
  accountId: string,
  options: AccountLaunchOptions = {},
): AccountLaunchEnv {
  const profile = listSavedAccountProfiles(provider).find((p) => p.id === accountId);
  const command = provider === 'codex' ? 'codex' : provider === 'gemini' ? 'gemini' : 'claude';
  const home =
    provider === 'codex'
      ? getCodexProfileHome(accountId)
      : provider === 'gemini'
        ? getGeminiProfileHome(accountId)
        : getClaudeProfileHome(profile?.providerAccountId ?? accountId);
  const health = getAccountHealth(provider, accountId);
  const warnings: string[] = [];
  const base: AccountLaunchEnv = {
    provider,
    accountId,
    label: profile?.label,
    email: profile?.email ?? profile?.metadata?.email,
    home,
    env:
      provider === 'codex'
        ? { CODEX_HOME: home }
        : provider === 'gemini'
          ? { GEMINI_CLI_HOME: home }
          : { CLAUDE_CONFIG_DIR: home },
    envUnset: provider === 'claude-code' ? [CLAUDE_SECURESTORAGE_CONFIG_DIR_ENV] : [],
    command,
    health,
    warnings,
  };
  if (!profile) {
    return { ...base, error: `${provider} account ${accountId} not found.` };
  }
  if (provider === 'gemini' && isSidekickGeminiHome(getSystemGeminiHome())) {
    return {
      ...base,
      error: 'Unset GEMINI_CLI_HOME before managing accounts; it names a Sidekick-owned home.',
    };
  }
  if (provider === 'gemini' && isLiveGeminiProfile(profile)) {
    const liveHome = geminiCliHomeForDotDir(getSystemGeminiHome());
    return {
      ...base,
      home: liveHome,
      env: { GEMINI_CLI_HOME: liveHome },
      warnings: ['This account is the live login, so the session uses the normal Gemini home.'],
    };
  }
  if (provider === 'codex' && isSidekickCodexHome(getSystemCodexHome())) {
    return {
      ...base,
      error: 'Unset CODEX_HOME before managing accounts; it names a Sidekick-owned home.',
    };
  }
  if (provider === 'codex' && !['file', 'unknown'].includes(getCodexCredentialStoreMode())) {
    return { ...base, error: 'Codex account launches require readable file-mode credentials.' };
  }
  if (provider === 'codex' && isLiveCodexProfile(profile)) {
    const liveHome = getSystemCodexHome();
    return {
      ...base,
      home: liveHome,
      env: { CODEX_HOME: liveHome },
      warnings: ['This account is the live login, so the session uses the normal Codex home.'],
    };
  }
  if (provider === 'claude-code' && health.isLive) {
    // The live account's only CLI-usable copy is the live store; a session in
    // its profile home would be a second copy racing it over the refresh
    // token. Point the session at the live home instead.
    const liveHome = getLiveClaudeHome();
    const customHome = !isDefaultClaudeHome();
    return {
      ...base,
      home: liveHome,
      env: customHome ? { CLAUDE_CONFIG_DIR: liveHome } : {},
      envUnset: customHome
        ? [CLAUDE_SECURESTORAGE_CONFIG_DIR_ENV]
        : ['CLAUDE_CONFIG_DIR', CLAUDE_SECURESTORAGE_CONFIG_DIR_ENV],
      warnings: ['This account is the live login, so the session uses the normal Claude home.'],
    };
  }
  if ((health.state === 'expired' || health.state === 'missing') && !options.force) {
    return {
      ...base,
      error: `Stored credentials for "${profile.label ?? profile.email ?? accountId}" have ${health.state === 'missing' ? 'not been saved' : 'expired'}; sign in again before launching.`,
    };
  }
  if (health.isLive) {
    warnings.push(
      'This account is also the live login. Two sessions refreshing the same login can invalidate each other; prefer switching instead.',
    );
  }
  if (health.state === 'expiring' && health.reason) warnings.push(health.reason);
  if (provider === 'claude-code' && options.restoreBackup !== false) {
    if (restoreClaudeProfileFromBackup(accountId) === 'restored') {
      warnings.push(
        "Restored this account's saved login into its profile home. If a session elsewhere still uses this login, close it first: two copies of one login invalidate each other.",
      );
    }
  }
  if (provider === 'codex') {
    const restored = restoreCodexProfileFromBackup(accountId, {
      restore: options.restoreBackup !== false,
    });
    if (restored === 'none')
      return { ...base, error: 'No safe inactive Codex credential is available; sign in again.' };
    if (restored === 'live')
      return { ...base, home: getSystemCodexHome(), env: { CODEX_HOME: getSystemCodexHome() } };
  }
  if (
    provider === 'codex' &&
    options.materialize === false &&
    !['file', 'unknown'].includes(getCodexCredentialStoreMode(home))
  ) {
    return { ...base, error: 'The isolated Codex home must use file credential storage.' };
  }
  if (options.materialize !== false) {
    try {
      if (provider === 'codex') materializeCodexHome(home);
      else if (provider === 'gemini') materializeGeminiHome(accountId);
      else materializeClaudeHome(home);
    } catch (err) {
      warnings.push(`Could not prepare the isolated home: ${err}`);
    }
  }
  return base;
}
