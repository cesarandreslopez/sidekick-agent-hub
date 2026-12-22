/**
 * Append-only JSONL history of quota samples, scoped per workspace and per runtime provider.
 *
 * Sibling to `quotaSnapshots.ts`. Where snapshots persist a single most-recent sample per
 * (provider, account), this module accumulates time-series samples so consumers (the VS Code
 * dashboard, the `sidekick quota history` CLI, external consumers) can render heatmaps and
 * trend visualisations over a 13-week window.
 */

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { addLocalDays, formatLocalDateKey } from './formatting';
import { getConfigDir } from './paths';
import type { QuotaState } from './quota';
import { writeQuotaSnapshot } from './quotaSnapshots';
import type { RuntimeQuotaProviderId } from './providerIds';
import { atomicWriteFileSync, withFileLockSync } from './writers/atomic';

export type QuotaHistoryRuntimeProvider = RuntimeQuotaProviderId;

export interface QuotaHistorySample {
  timestamp: string;
  runtimeProvider: QuotaHistoryRuntimeProvider;
  providerId: string;
  workspaceId: string;
  /** `absent` marks a window the plan does not have (e.g. Ultra's five-hour limit). */
  fiveHour: { utilization: number; resetsAt: string; absent?: boolean };
  sevenDay: { utilization: number; resetsAt: string; absent?: boolean };
  available: boolean;
  error?: string;
  source?: 'session' | 'cache' | 'api' | 'statusline';
  stale?: boolean;
}

export interface QuotaHistoryAppendOptions {
  /** Drop the sample if the most recent in-store sample is younger than this many ms. Default: 60_000. */
  minIntervalMs?: number;
  /** Retention window in days. Default: 91 (13 weeks). */
  retentionDays?: number;
}

export interface QuotaHistoryRangeOptions {
  workspaceId: string;
  provider: QuotaHistoryRuntimeProvider;
  /** Inclusive ISO start. Default: 13 weeks ago. */
  from?: string;
  /** Inclusive ISO end. Default: now. */
  to?: string;
}

export interface QuotaHistoryDailyBucket {
  date: string;
  samples: number;
  maxUtilizationFiveHour: number;
  maxUtilizationSevenDay: number;
  avgUtilizationFiveHour: number;
  avgUtilizationSevenDay: number;
  anyUnavailable: boolean;
}

const DEFAULT_MIN_INTERVAL_MS = 60_000;
const DEFAULT_RETENTION_DAYS = 91;
const PRUNE_FILESIZE_THRESHOLD = 16 * 1024;
const MS_PER_DAY = 86_400_000;

/** Per-file append serialization across in-process callers. */
const appendChains = new Map<string, Promise<void>>();
export function getWorkspaceIdFromPath(workspacePath: string): string {
  let resolved: string;
  try {
    resolved = fs.realpathSync(workspacePath);
  } catch {
    resolved = path.resolve(workspacePath);
  }
  return crypto.createHash('sha256').update(resolved).digest('hex').slice(0, 16);
}

function getHistoryFilePath(workspaceId: string, provider: QuotaHistoryRuntimeProvider): string {
  return path.join(getConfigDir(), 'quota-history', workspaceId, `${provider}.jsonl`);
}

function ensureHistoryDir(workspaceId: string): void {
  fs.mkdirSync(path.join(getConfigDir(), 'quota-history', workspaceId), {
    recursive: true,
    mode: 0o700,
  });
}

function parseSampleLine(line: string): QuotaHistorySample | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof parsed.timestamp === 'string' &&
      parsed.fiveHour &&
      parsed.sevenDay
    ) {
      return parsed as QuotaHistorySample;
    }
    return null;
  } catch {
    return null;
  }
}

// Look backwards for this profile under the writer lock. The last line can
// belong to a different account or process, including immediately after restart.
function lastSampleTime(file: string, id: string): number | undefined {
  if (!fs.existsSync(file)) return;
  const fd = fs.openSync(file, 'r');
  try {
    let end = fs.fstatSync(fd).size;
    let tail = Buffer.alloc(0);
    while (end > 0) {
      const buf = Buffer.alloc(Math.min(end, 4096));
      end -= buf.length;
      fs.readSync(fd, buf, 0, buf.length, end);
      const block = Buffer.concat([buf, tail]);
      const start = end === 0 ? 0 : block.indexOf(10) + 1;
      if (!start && end > 0) {
        tail = block;
        continue;
      }
      for (const line of block.subarray(start).toString('utf8').split('\n').reverse()) {
        const s = parseSampleLine(line);
        if (s?.providerId === id && Number.isFinite(Date.parse(s.timestamp)))
          return Date.parse(s.timestamp);
      }
      tail = block.subarray(0, start);
    }
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Append-and-prune under the shared cross-process lock. Without it a prune
 * rewrite (rename over the file) could race another process's append, and
 * the appended line would land on the old, unlinked inode.
 */
function withHistoryFileLock<T>(filePath: string, operation: () => T): T {
  return withFileLockSync(`${filePath}.lock`, operation);
}

function atomicRewriteFile(filePath: string, contents: string): void {
  atomicWriteFileSync(filePath, contents, 0o600);
}

function pruneFileSync(filePath: string, retentionDays: number): { kept: number; pruned: number } {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return { kept: 0, pruned: 0 };
  }
  if (stat.size === 0) return { kept: 0, pruned: 0 };

  const cutoffMs = Date.now() - retentionDays * MS_PER_DAY;
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split('\n');
  const keptLines: string[] = [];
  let pruned = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    const sample = parseSampleLine(line);
    if (!sample) {
      // Drop malformed lines during prune so the file self-heals.
      pruned += 1;
      continue;
    }
    const ts = Date.parse(sample.timestamp);
    if (Number.isFinite(ts) && ts >= cutoffMs) {
      keptLines.push(line);
    } else {
      pruned += 1;
    }
  }
  if (pruned > 0) {
    atomicRewriteFile(filePath, keptLines.length > 0 ? keptLines.join('\n') + '\n' : '');
  }
  return { kept: keptLines.length, pruned };
}

function historyWindowToQuota(window: QuotaHistorySample['fiveHour']): QuotaState['fiveHour'] {
  return {
    utilization: window.utilization,
    resetsAt: window.resetsAt,
    ...(window.absent ? { absent: true } : {}),
  };
}

/**
 * Project a quota window onto the history-sample shape, keeping the `absent`
 * marker so summaries and the derived snapshot do not mistake "no such
 * window" for "0% used".
 */
export function quotaHistoryWindow(window: QuotaState['fiveHour']): QuotaHistorySample['fiveHour'] {
  return historyWindowToQuota(window);
}

function sampleToQuotaState(sample: QuotaHistorySample): QuotaState {
  const providerId = runtimeProviderToSnapshotProvider(sample.runtimeProvider);
  return {
    fiveHour: historyWindowToQuota(sample.fiveHour),
    sevenDay: historyWindowToQuota(sample.sevenDay),
    available: sample.available,
    error: sample.error,
    providerId,
    source: sample.source ?? 'session',
    capturedAt: sample.timestamp,
    stale: sample.stale,
  };
}

/**
 * Maps a runtime provider to the snapshot storage key.
 * Monitored-only providers (`'zai'`, `'antigravity'`) are allowed at the
 * storage layer even though they are not part of `AccountProviderId`.
 */
function runtimeProviderToSnapshotProvider(
  runtime: QuotaHistoryRuntimeProvider,
): 'claude-code' | 'codex' | 'zai' | 'gemini' | 'antigravity' {
  if (runtime === 'claude') return 'claude-code';
  if (runtime === 'zai') return 'zai';
  if (runtime === 'gemini') return 'gemini';
  if (runtime === 'antigravity') return 'antigravity';
  return 'codex';
}

async function runAppend(
  sample: QuotaHistorySample,
  filePath: string,
  options: Required<QuotaHistoryAppendOptions>,
): Promise<void> {
  if (sample.stale || sample.source === 'cache') return;
  if (sample.available && sample.providerId !== 'unattributed') {
    try {
      writeQuotaSnapshot(
        runtimeProviderToSnapshotProvider(sample.runtimeProvider),
        sample.providerId,
        sampleToQuotaState(sample),
      );
    } catch {
      /* History remains usable when the snapshot store is busy. */
    }
  }
  ensureHistoryDir(sample.workspaceId);
  const line = JSON.stringify(sample) + '\n';
  withHistoryFileLock(filePath, () => {
    if (options.minIntervalMs > 0) {
      const last = lastSampleTime(filePath, sample.providerId);
      if (last !== undefined && Date.parse(sample.timestamp) - last < options.minIntervalMs) return;
    }
    fs.appendFileSync(filePath, line, { encoding: 'utf8', mode: 0o600 });
    // Opportunistic prune. Skip when the file is small to avoid pointless rewrite churn.
    try {
      if (fs.statSync(filePath).size >= PRUNE_FILESIZE_THRESHOLD) {
        pruneFileSync(filePath, options.retentionDays);
      }
    } catch {
      // ignore
    }
  });
}

export async function appendQuotaHistorySample(
  sample: QuotaHistorySample,
  options: QuotaHistoryAppendOptions = {},
): Promise<void> {
  const resolved: Required<QuotaHistoryAppendOptions> = {
    minIntervalMs: options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS,
    retentionDays: options.retentionDays ?? DEFAULT_RETENTION_DAYS,
  };
  const filePath = getHistoryFilePath(sample.workspaceId, sample.runtimeProvider);

  const previous = appendChains.get(filePath) ?? Promise.resolve();
  const next = previous
    .then(() => runAppend(sample, filePath, resolved))
    .catch(() => {
      // Swallow chain-level errors so a single failure doesn't break subsequent appends.
    });
  appendChains.set(filePath, next);
  try {
    await next;
  } finally {
    if (appendChains.get(filePath) === next) {
      appendChains.delete(filePath);
    }
  }
}

function defaultRangeMs(): { fromMs: number; toMs: number } {
  const toMs = Date.now();
  const fromMs = toMs - DEFAULT_RETENTION_DAYS * MS_PER_DAY;
  return { fromMs, toMs };
}

export async function readQuotaHistoryRange(
  options: QuotaHistoryRangeOptions,
): Promise<QuotaHistorySample[]> {
  const filePath = getHistoryFilePath(options.workspaceId, options.provider);
  let raw: string;
  try {
    raw = await fs.promises.readFile(filePath, 'utf8');
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
    throw err;
  }

  const { fromMs: defaultFromMs, toMs: defaultToMs } = defaultRangeMs();
  const fromMs = options.from ? Date.parse(options.from) : defaultFromMs;
  const toMs = options.to ? Date.parse(options.to) : defaultToMs;

  const samples: QuotaHistorySample[] = [];
  for (const line of raw.split('\n')) {
    const sample = parseSampleLine(line);
    if (!sample) continue;
    const ts = Date.parse(sample.timestamp);
    if (!Number.isFinite(ts)) continue;
    if (ts < fromMs || ts > toMs) continue;
    samples.push(sample);
  }
  samples.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  return samples;
}

/**
 * Daily buckets are keyed by the machine's local calendar day, matching the
 * `today` brief, the historical-data store, and the dashboard date filters.
 */
function localDateString(ms: number): string {
  return formatLocalDateKey(ms);
}

export async function readQuotaHistoryDailyBuckets(
  options: QuotaHistoryRangeOptions,
): Promise<QuotaHistoryDailyBucket[]> {
  const samples = await readQuotaHistoryRange(options);

  const { fromMs: defaultFromMs, toMs: defaultToMs } = defaultRangeMs();
  const fromMs = options.from ? Date.parse(options.from) : defaultFromMs;
  const toMs = options.to ? Date.parse(options.to) : defaultToMs;

  const startDate = localDateString(fromMs);
  const endDate = localDateString(toMs);

  const grouped = new Map<string, QuotaHistorySample[]>();
  for (const sample of samples) {
    const sampleMs = Date.parse(sample.timestamp);
    if (!Number.isFinite(sampleMs)) continue;
    const day = localDateString(sampleMs);
    const bucket = grouped.get(day);
    if (bucket) {
      bucket.push(sample);
    } else {
      grouped.set(day, [sample]);
    }
  }

  const buckets: QuotaHistoryDailyBucket[] = [];
  let cursor = startDate;
  // Safety bound — 26 weeks worst case = 182 days; we cap iteration well above that.
  for (let i = 0; i <= 366 && cursor <= endDate; i += 1) {
    const daySamples = grouped.get(cursor);
    if (!daySamples || daySamples.length === 0) {
      buckets.push({
        date: cursor,
        samples: 0,
        maxUtilizationFiveHour: 0,
        maxUtilizationSevenDay: 0,
        avgUtilizationFiveHour: 0,
        avgUtilizationSevenDay: 0,
        anyUnavailable: false,
      });
    } else {
      let maxFive = 0;
      let maxSeven = 0;
      let sumFive = 0;
      let sumSeven = 0;
      // Averages count only samples where the window exists, so a plan without
      // a five-hour limit does not drag the five-hour average toward zero.
      let fiveCount = 0;
      let sevenCount = 0;
      let anyUnavailable = false;
      for (const s of daySamples) {
        if (!s.fiveHour.absent) {
          maxFive = Math.max(maxFive, s.fiveHour.utilization);
          sumFive += s.fiveHour.utilization;
          fiveCount += 1;
        }
        if (!s.sevenDay.absent) {
          maxSeven = Math.max(maxSeven, s.sevenDay.utilization);
          sumSeven += s.sevenDay.utilization;
          sevenCount += 1;
        }
        if (!s.available) anyUnavailable = true;
      }
      const n = daySamples.length;
      buckets.push({
        date: cursor,
        samples: n,
        maxUtilizationFiveHour: maxFive,
        maxUtilizationSevenDay: maxSeven,
        avgUtilizationFiveHour: fiveCount ? Math.round((sumFive / fiveCount) * 100) / 100 : 0,
        avgUtilizationSevenDay: sevenCount ? Math.round((sumSeven / sevenCount) * 100) / 100 : 0,
        anyUnavailable,
      });
    }
    cursor = addLocalDays(cursor, 1);
  }
  return buckets;
}

export async function pruneQuotaHistory(
  workspaceId: string,
  provider: QuotaHistoryRuntimeProvider,
  retentionDays: number = DEFAULT_RETENTION_DAYS,
): Promise<{ kept: number; pruned: number }> {
  const filePath = getHistoryFilePath(workspaceId, provider);
  if (!fs.existsSync(filePath)) return { kept: 0, pruned: 0 };
  return withHistoryFileLock(filePath, () => pruneFileSync(filePath, retentionDays));
}

/** Test-only: wipe the in-memory mutex/debounce state. Not exported from index.ts. */
export function _resetQuotaHistoryInMemoryStateForTests(): void {
  appendChains.clear();
}
