/**
 * Antigravity (`agy`) quota resolution backed by:
 * 1. Fresh `sidekick statusline` / cached snapshots (zero latency when <5 min old), and
 * 2. Official `agy -p /usage --output-format json` CLI print mode (zero tokens,
 *    no conversation created, `AGY_CLI_DISABLE_AUTO_UPDATE=true`).
 *
 * This gives Antigravity the same out-of-the-box live quota experience as Claude
 * and Codex without probing undocumented local daemons or scraping OS keychains.
 */

import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getAntigravityDataDirs } from './antigravityPaths';
import type { ProviderQuotaState } from './providerQuota';
import {
  classifyQuotaFreshness,
  FIVE_HOUR_WINDOW_MS,
  quotaSampleExpired,
  SEVEN_DAY_WINDOW_MS,
  withQuotaProjections,
  type QuotaLimitRow,
  type QuotaState,
} from './quota';
import { readQuotaSnapshot } from './quotaSnapshots';

export const ANTIGRAVITY_DEFAULT_ACCOUNT_ID = 'default';

export const ANTIGRAVITY_STATUSLINE_SETUP_HINT =
  'Antigravity quota is unavailable. Install and sign in to `agy`, or add `"statusLine": { "type": "command", "command": "sidekick statusline", "stack_with_default": true }` to ~/.gemini/antigravity-cli/settings.json.';

const MIN_VALID_RESET_MS = 946_684_800_000; // 2000-01-01T00:00:00.000Z — ignores Unix epoch 0 sentinels
const DEFAULT_CLI_TIMEOUT_MS = 15_000;

export interface AntigravityQuotaResolveOptions {
  accountId?: string;
  now?: Date;
  readSnapshot?: (providerId: 'antigravity', accountId: string, now?: Date) => QuotaState | null;
}

export interface AntigravityCliExecResult {
  stdout: string;
  stderr: string;
}

export type AntigravityCliExecImpl = (
  binary: string,
  args: string[],
  options: { timeoutMs: number; env: NodeJS.ProcessEnv },
) => Promise<AntigravityCliExecResult>;

export interface AntigravityCliFetchOptions {
  binaryPath?: string;
  timeoutMs?: number;
  capturedAt?: string;
  now?: Date;
  env?: NodeJS.ProcessEnv;
  execImpl?: AntigravityCliExecImpl;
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

/**
 * True when an Antigravity `settings.json` explicitly configures `statusLine`
 * to invoke `sidekick` (and has not set `enabled: false`).
 */
export function isAntigravityStatuslineConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return getAntigravityDataDirs(env).some((dir) => {
    const settingsPath = path.join(dir, 'settings.json');
    try {
      if (!fs.existsSync(settingsPath)) return false;
      const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false;
      const statusLine = (parsed as Record<string, unknown>).statusLine;
      if (typeof statusLine !== 'object' || statusLine === null || Array.isArray(statusLine)) {
        return false;
      }
      const record = statusLine as Record<string, unknown>;
      if (record.enabled === false) return false;
      return (
        typeof record.command === 'string' && record.command.toLowerCase().includes('sidekick')
      );
    } catch {
      return false;
    }
  });
}

function isExecutableFile(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (process.platform !== 'win32') {
      fs.accessSync(filePath, fs.constants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Locate the `agy` CLI binary without spawning a shell. Honors
 * `ANTIGRAVITY_CLI_PATH`, then searches `PATH` and standard install directories.
 */
export function findAntigravityCliBinary(env: NodeJS.ProcessEnv = process.env): string | null {
  const override = env.ANTIGRAVITY_CLI_PATH?.trim();
  if (override) {
    return isExecutableFile(override) ? override : null;
  }

  const names = process.platform === 'win32' ? ['agy.exe', 'agy.cmd', 'agy.bat', 'agy'] : ['agy'];
  const pathDirs = (env.PATH ?? '')
    .split(path.delimiter)
    .map((dir) => dir.trim())
    .filter(Boolean);
  const home = os.homedir();
  const extraDirs =
    process.platform === 'win32'
      ? []
      : ['/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.local', 'bin')];

  const seen = new Set<string>();
  for (const dir of [...pathDirs, ...extraDirs]) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (isExecutableFile(candidate)) return candidate;
    }
  }
  return null;
}

/** True when the `agy` CLI binary is installed and executable. */
export function isAntigravityCliAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return findAntigravityCliBinary(env) !== null;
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

interface RawUsageBucket {
  id: string;
  groupName?: string;
  window?: string;
  remainingFraction: number;
  resetTime?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function normalizeGroupDisplayName(groupName?: string, bucketId?: string): string | undefined {
  if (groupName) {
    const lower = groupName.toLowerCase();
    if (lower.includes('gemini')) return 'Gemini';
    if (lower.includes('claude') && lower.includes('gpt')) return 'Claude/GPT';
    if (lower.includes('claude')) return 'Claude';
    const cleaned = groupName.replace(/\s+models?$/i, '').trim();
    if (cleaned) return cleaned;
  }
  if (bucketId) {
    const lower = bucketId.toLowerCase();
    if (lower.startsWith('gemini')) return 'Gemini';
    if (lower.startsWith('3p')) return 'Claude/GPT';
    if (lower.startsWith('claude')) return 'Claude';
  }
  return undefined;
}

function windowNameFromBucket(bucket: RawUsageBucket): { label: string; windowMs: number } {
  const w = (bucket.window ?? bucket.id).toLowerCase();
  if (w.includes('week') || w.includes('7d')) {
    return { label: 'Weekly', windowMs: SEVEN_DAY_WINDOW_MS };
  }
  if (w.includes('day') || w.includes('24h') || w.includes('daily')) {
    return { label: 'Daily', windowMs: 24 * 3_600_000 };
  }
  return { label: '5-Hour', windowMs: FIVE_HOUR_WINDOW_MS };
}

function parseValidResetIso(resetTime?: string): string {
  if (!resetTime) return '';
  const ms = Date.parse(resetTime);
  if (Number.isFinite(ms) && ms > MIN_VALID_RESET_MS) {
    return new Date(ms).toISOString();
  }
  return '';
}

function utilizationFromRemaining(remainingFraction: number): number {
  const frac = remainingFraction > 1 ? remainingFraction / 100 : remainingFraction;
  const clamped = Math.max(0, Math.min(1, frac));
  return Math.round((1 - clamped) * 1000) / 10;
}

function projectUsageWindow(
  utilization: number,
  resetsAt: string,
  windowMs: number,
  nowMs: number,
): number | undefined {
  if (!resetsAt || utilization <= 0 || !Number.isFinite(utilization) || windowMs <= 0) {
    return undefined;
  }
  const resetMs = Date.parse(resetsAt);
  if (!Number.isFinite(resetMs)) return undefined;
  const elapsed = windowMs - (resetMs - nowMs);
  if (elapsed <= 0) return undefined;
  return Math.min(Math.round(utilization * (windowMs / elapsed)), 200);
}

/**
 * Parse the JSON output of `agy -p /usage --output-format json` into Sidekick's
 * canonical `QuotaState`. Returns `null` when no usable buckets are present.
 */
export function parseAntigravityCliUsageJson(
  stdout: string,
  options: { now?: Date; capturedAt?: string } = {},
): QuotaState | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    // Some CLI invocations may emit a log line before the final JSON object.
    const lastLine = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .reverse()
      .find((l) => l.startsWith('{'));
    if (!lastLine) return null;
    try {
      parsed = JSON.parse(lastLine);
    } catch {
      return null;
    }
  }
  if (!isRecord(parsed)) return null;

  const command = isRecord(parsed.command) ? parsed.command : undefined;
  const data = isRecord(command?.data)
    ? command.data
    : isRecord(parsed.data)
      ? parsed.data
      : parsed;
  const rawGroups = Array.isArray(data.groups) ? data.groups : [];

  const buckets: RawUsageBucket[] = [];
  for (const group of rawGroups) {
    if (!isRecord(group) || !Array.isArray(group.buckets)) continue;
    const groupName = str(group.name);
    for (const rawBucket of group.buckets) {
      if (!isRecord(rawBucket)) continue;
      if (rawBucket.disabled === true) continue;
      const id = str(rawBucket.id);
      const remainingFraction =
        num(rawBucket.remaining_fraction) ?? num(rawBucket.remainingFraction);
      if (!id || remainingFraction === undefined) continue;
      buckets.push({
        id,
        groupName,
        window: str(rawBucket.window),
        remainingFraction,
        resetTime: str(rawBucket.reset_time) ?? str(rawBucket.resetTime),
      });
    }
  }

  if (buckets.length === 0) return null;

  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const capturedAt = options.capturedAt ?? now.toISOString();

  const resolved = buckets.map((bucket) => {
    const { label: baseLabel, windowMs } = windowNameFromBucket(bucket);
    const family = normalizeGroupDisplayName(bucket.groupName, bucket.id);
    const fullLabel = family ? `${baseLabel} (${family})` : baseLabel;
    const utilization = utilizationFromRemaining(bucket.remainingFraction);
    const resetsAt = parseValidResetIso(bucket.resetTime);
    const resetMs = resetsAt ? Date.parse(resetsAt) : NaN;
    const active = (Number.isFinite(resetMs) && resetMs > nowMs) || utilization > 0;
    const isShort = windowMs <= FIVE_HOUR_WINDOW_MS;
    const isLong = windowMs >= SEVEN_DAY_WINDOW_MS;
    return { bucket, family, fullLabel, windowMs, utilization, resetsAt, active, isShort, isLong };
  });

  // Prefer active 5-hour bucket (Gemini first if tied), then any active bucket, then first short bucket.
  const primary =
    resolved.find((e) => e.isShort && e.family === 'Gemini') ??
    resolved.find((e) => e.active && e.isShort) ??
    resolved.find((e) => e.active && e.family === 'Gemini') ??
    resolved.find((e) => e.active) ??
    resolved.find((e) => e.isShort && e.family === 'Gemini') ??
    resolved.find((e) => e.isShort) ??
    resolved[0];

  const remaining = resolved.filter((e) => e.bucket.id !== primary.bucket.id);
  const sameFamily = (e: (typeof resolved)[number]) =>
    primary.family !== undefined && e.family === primary.family;

  const secondary =
    remaining.find((e) => sameFamily(e) && e.isLong) ??
    remaining.find((e) => e.active && e.isLong) ??
    remaining.find((e) => sameFamily(e) && e.isLong) ??
    remaining.find((e) => e.isLong) ??
    remaining.find((e) => e.active && sameFamily(e)) ??
    remaining.find((e) => e.active) ??
    remaining[0];

  const extras = remaining
    .filter((e) => e.bucket.id !== secondary?.bucket.id)
    // Order each extra group cleanly: 5-Hour before Weekly.
    .sort((a, b) => {
      if (a.family !== b.family) return (a.family ?? '').localeCompare(b.family ?? '');
      return a.windowMs - b.windowMs;
    });

  const limits: QuotaLimitRow[] | undefined =
    extras.length > 0
      ? extras.map((entry) => {
          const projected = projectUsageWindow(
            entry.utilization,
            entry.resetsAt,
            entry.windowMs,
            nowMs,
          );
          return {
            kind: 'antigravity_bucket',
            group: 'bucket',
            label: entry.fullLabel,
            utilization: entry.utilization,
            resetsAt: entry.resetsAt,
            windowMs: entry.windowMs,
            ...(projected !== undefined ? { projected } : {}),
            scopeModel: entry.bucket.id,
          };
        })
      : undefined;

  const fiveHour = {
    utilization: primary.utilization,
    resetsAt: primary.resetsAt,
    windowMs: primary.windowMs,
  };
  const sevenDay = secondary
    ? {
        utilization: secondary.utilization,
        resetsAt: secondary.resetsAt,
        windowMs: secondary.windowMs,
      }
    : {
        utilization: 0,
        resetsAt: '',
        absent: true,
        windowMs: SEVEN_DAY_WINDOW_MS,
      };
  const projectedFiveHour = projectUsageWindow(
    fiveHour.utilization,
    fiveHour.resetsAt,
    primary.windowMs,
    nowMs,
  );
  const projectedSevenDay = secondary
    ? projectUsageWindow(sevenDay.utilization, sevenDay.resetsAt, secondary.windowMs, nowMs)
    : undefined;

  return {
    fiveHour,
    sevenDay,
    ...(projectedFiveHour !== undefined ? { projectedFiveHour } : {}),
    ...(projectedSevenDay !== undefined ? { projectedSevenDay } : {}),
    available: true,
    providerId: 'antigravity',
    source: 'api',
    capturedSource: 'api',
    capturedAt,
    stale: false,
    fiveHourLabel: primary.fullLabel,
    sevenDayLabel: secondary ? secondary.fullLabel : 'Weekly',
    ...(limits ? { limits } : {}),
  };
}

function defaultExecImpl(
  binary: string,
  args: string[],
  options: { timeoutMs: number; env: NodeJS.ProcessEnv },
): Promise<AntigravityCliExecResult> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      {
        timeout: options.timeoutMs,
        maxBuffer: 1024 * 1024,
        env: options.env,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (error) {
          const enriched = Object.assign(error, {
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? ''),
          });
          reject(enriched);
          return;
        }
        resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
      },
    );
  });
}

function makeUnavailableAntigravityQuota(
  error: string,
  failureKind: QuotaState['failureKind'],
  capturedAt: string,
): QuotaState {
  return {
    fiveHour: { utilization: 0, resetsAt: '' },
    sevenDay: { utilization: 0, resetsAt: '', absent: true },
    available: false,
    error,
    failureKind,
    providerId: 'antigravity',
    source: 'api',
    capturedAt,
    freshness: classifyQuotaFreshness(undefined),
  };
}

/**
 * Fetch live Antigravity quota by invoking the official `agy -p /usage --output-format json`
 * print command with `AGY_CLI_DISABLE_AUTO_UPDATE=true` (consumes 0 tokens and creates no
 * conversation).
 */
export async function fetchAntigravityQuotaFromCli(
  options: AntigravityCliFetchOptions = {},
): Promise<QuotaState> {
  const now = options.now ?? new Date();
  const capturedAt = options.capturedAt ?? now.toISOString();
  const env = options.env ?? process.env;
  const binary = options.binaryPath ?? findAntigravityCliBinary(env);

  if (!binary) {
    return makeUnavailableAntigravityQuota(
      ANTIGRAVITY_STATUSLINE_SETUP_HINT,
      'unknown',
      capturedAt,
    );
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS;
  const timeoutSec = Math.max(1, Math.ceil(timeoutMs / 1000));
  const execImpl = options.execImpl ?? defaultExecImpl;

  try {
    const execOptions = { timeoutMs, env: { ...env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' } };
    const { stdout, stderr } = await execImpl(binary, ['usage', '--json'], execOptions).catch(
      (error) => {
        const detail = [error?.message, error?.stderr, error?.stdout].join(' ');
        if (
          !/unknown (?:command|flag)|unrecognized (?:command|option)|flag provided but not defined/i.test(
            detail,
          )
        )
          throw error;
        return execImpl(
          binary,
          ['-p', '/usage', '--output-format', 'json', '--print-timeout', timeoutSec + 's'],
          execOptions,
        );
      },
    );
    const parsed = parseAntigravityCliUsageJson(stdout, { now, capturedAt });
    if (parsed) return parsed;

    const combined = `${stdout}\n${stderr}`.trim();
    if (/auth|login|sign\s*in|unauthenticated|credential/i.test(combined)) {
      return makeUnavailableAntigravityQuota(
        'Antigravity CLI is not signed in. Run `agy` to sign in with Google.',
        'auth',
        capturedAt,
      );
    }
    return makeUnavailableAntigravityQuota(
      'Antigravity CLI `/usage` returned no quota buckets.',
      'unknown',
      capturedAt,
    );
  } catch (err) {
    const record = err as NodeJS.ErrnoException & {
      killed?: boolean;
      stderr?: string;
      stdout?: string;
    };
    const combined = `${record.stdout ?? ''}\n${record.stderr ?? ''}\n${record.message ?? ''}`;
    if (record.code === 'ENOENT') {
      return makeUnavailableAntigravityQuota(
        ANTIGRAVITY_STATUSLINE_SETUP_HINT,
        'unknown',
        capturedAt,
      );
    }
    if (
      record.killed ||
      record.code === 'ETIMEDOUT' ||
      /timed?\s*out|network|econn|enotfound|unreachable/i.test(combined)
    ) {
      return makeUnavailableAntigravityQuota(
        'Timed out or could not reach Antigravity via `agy usage`.',
        'network',
        capturedAt,
      );
    }
    if (/auth|login|sign\s*in|unauthenticated|credential/i.test(combined)) {
      return makeUnavailableAntigravityQuota(
        'Antigravity CLI is not signed in. Run `agy` to sign in with Google.',
        'auth',
        capturedAt,
      );
    }
    return makeUnavailableAntigravityQuota(
      'Antigravity CLI usage failed. Check your agy version and sign-in.',
      'unknown',
      capturedAt,
    );
  }
}

/** Read the latest persisted Antigravity quota snapshot (synchronous, cache-only). */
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
      ? 'The last Antigravity quota sample has expired: every window has reset since. Refresh with `sidekick quota --provider agy --refresh` or run `agy`.'
      : ANTIGRAVITY_STATUSLINE_SETUP_HINT,
    failureKind: 'unknown',
    providerId: 'antigravity',
    source: 'cache',
    capturedAt,
    freshness: classifyQuotaFreshness(undefined),
  });
}
