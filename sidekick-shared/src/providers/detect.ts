/**
 * Filesystem-based provider auto-detection.
 * Ported from sidekick-vscode/src/services/providers/ProviderDetector.ts
 * without VS Code dependency (no vscode.workspace.getConfiguration).
 */

import * as fs from 'fs';
import * as path from 'path';
import type { ProviderId } from './types';
import { getAntigravityBrainDirs } from '../antigravityPaths';
import { getCodexMonitoringHomes } from '../codexPaths';
import { getGeminiMonitoringHomes } from '../geminiPaths';
import { getOpenCodeDataDir } from './openCode';
import { getClaudeProjectsDir } from '../claudePaths';

function getCodexHomes(): string[] {
  return getCodexMonitoringHomes();
}

function hasCodexStateDb(codexHome: string): boolean {
  try {
    return fs.readdirSync(codexHome).some((entry) => /^state(?:_\d+)?\.sqlite$/.test(entry));
  } catch {
    return false;
  }
}

function getCodexStateDbMtime(codexHome: string): number {
  try {
    let latest = 0;
    for (const entry of fs.readdirSync(codexHome)) {
      if (!/^state(?:_\d+)?\.sqlite$/.test(entry)) continue;
      try {
        const mtime = fs.statSync(path.join(codexHome, entry)).mtime.getTime();
        if (mtime > latest) latest = mtime;
      } catch {
        // Skip inaccessible files.
      }
    }
    return latest;
  } catch {
    return 0;
  }
}

function getMostRecentMtime(dir: string): number {
  try {
    if (!fs.existsSync(dir)) return 0;
    let latest = 0;
    const entries = fs.readdirSync(dir);
    for (const entry of entries) {
      try {
        const stats = fs.statSync(path.join(dir, entry));
        if (stats.mtime.getTime() > latest) {
          latest = stats.mtime.getTime();
        }
      } catch {
        /* skip */
      }
    }
    return latest;
  } catch {
    return 0;
  }
}

function getMostRecentFileMtime(
  dir: string,
  isCandidate: (filePath: string) => boolean,
  depth: number,
): number {
  if (depth < 0) return 0;
  let latest = 0;
  try {
    for (const entry of fs.readdirSync(dir)) {
      const filePath = path.join(dir, entry);
      try {
        const stats = fs.statSync(filePath);
        if (stats.isDirectory?.()) {
          latest = Math.max(latest, getMostRecentFileMtime(filePath, isCandidate, depth - 1));
        } else if (isCandidate(filePath)) {
          latest = Math.max(latest, stats.mtime.getTime());
        }
      } catch {
        /* skip */
      }
    }
  } catch {
    return 0;
  }
  return latest;
}

function getClaudeActivityMtime(claudeBase: string): number {
  return getMostRecentFileMtime(claudeBase, (filePath) => filePath.endsWith('.jsonl'), 2);
}

function getOpenCodeActivityMtime(): number {
  const dataDir = getOpenCodeDataDir();
  const dbPath = path.join(dataDir, 'opencode.db');
  try {
    const dbMtime = fs.statSync(dbPath).mtime.getTime();
    if (dbMtime > 0) return dbMtime;
  } catch {
    /* no DB */
  }
  const storageDir = path.join(dataDir, 'storage');
  const sessionMtime = getMostRecentMtime(path.join(storageDir, 'session'));
  const messageMtime = getMostRecentMtime(path.join(storageDir, 'message'));
  const partMtime = getMostRecentMtime(path.join(storageDir, 'part'));
  return Math.max(sessionMtime, messageMtime, partMtime);
}

function getCodexActivityMtime(): number {
  let latest = 0;

  for (const codexHome of getCodexHomes()) {
    const dbMtime = getCodexStateDbMtime(codexHome);
    if (dbMtime > latest) latest = dbMtime;

    const sessionsMtime = getMostRecentFileMtime(
      path.join(codexHome, 'sessions'),
      (filePath) => path.basename(filePath).startsWith('rollout-') && filePath.endsWith('.jsonl'),
      4,
    );
    if (sessionsMtime > latest) latest = sessionsMtime;
  }

  return latest;
}

function getGeminiActivityMtime(geminiHomes: string[]): number {
  let latest = 0;
  for (const geminiHome of geminiHomes) {
    const tmpMtime = getMostRecentFileMtime(
      path.join(geminiHome, 'tmp'),
      (filePath) => /^session-.*\.(?:jsonl|json)$/i.test(path.basename(filePath)),
      3,
    );
    if (tmpMtime > latest) latest = tmpMtime;
  }
  return latest;
}

function getAntigravityActivityMtime(brainDirs: string[]): number {
  let latest = 0;
  for (const brainDir of brainDirs) {
    const mtime = getMostRecentFileMtime(
      brainDir,
      (filePath) => path.basename(filePath) === 'transcript.jsonl',
      4,
    );
    if (mtime > latest) latest = mtime;
  }
  return latest;
}

function getProviderPaths() {
  const claudeBase = getClaudeProjectsDir();
  const openCodeDataDir = getOpenCodeDataDir();
  const codexHomes = getCodexHomes();
  const geminiHomes = getGeminiMonitoringHomes();
  const antigravityBrainDirs = getAntigravityBrainDirs();
  return {
    claudeBase,
    openCodeDbPath: path.join(openCodeDataDir, 'opencode.db'),
    openCodeStorageDir: path.join(openCodeDataDir, 'storage'),
    codexHomes,
    geminiHomes,
    antigravityBrainDirs,
  };
}

/** Ranked detection results are reused within a process for this long. */
const DETECTION_CACHE_TTL_MS = 5_000;
let detectionCache: { at: number; ranked: ProviderId[] } | null = null;

/** Forget the memoised ranking. Test-only. */
export function _resetProviderDetectionCache(): void {
  detectionCache = null;
}

/**
 * Providers with data on disk, most recently active first.
 *
 * Detection walks every provider's session corpus (a recursive stat over
 * `~/.claude/projects`, every Codex home, and the OpenCode data dir), so the
 * ranking is memoised briefly: the CLI resolves the provider several times per
 * command and the extension asks again on every settings-driven re-detect.
 */
function rankDetectedProviders(now: number = Date.now()): ProviderId[] {
  if (detectionCache && now - detectionCache.at < DETECTION_CACHE_TTL_MS) {
    return detectionCache.ranked;
  }

  const {
    claudeBase,
    openCodeDbPath,
    openCodeStorageDir,
    codexHomes,
    geminiHomes,
    antigravityBrainDirs,
  } = getProviderPaths();

  const hasClaude = fs.existsSync(claudeBase);
  const hasOpenCode = fs.existsSync(openCodeStorageDir) || fs.existsSync(openCodeDbPath);
  const hasCodex = codexHomes.some(
    (codexHome) => fs.existsSync(path.join(codexHome, 'sessions')) || hasCodexStateDb(codexHome),
  );
  const hasGemini = geminiHomes.some((geminiHome) => fs.existsSync(path.join(geminiHome, 'tmp')));
  const hasAntigravity = antigravityBrainDirs.some((brainDir) => fs.existsSync(brainDir));

  const available: Array<{ id: ProviderId; mtime: number }> = [];
  if (hasClaude) available.push({ id: 'claude-code', mtime: getClaudeActivityMtime(claudeBase) });
  if (hasOpenCode) available.push({ id: 'opencode', mtime: getOpenCodeActivityMtime() });
  if (hasCodex) available.push({ id: 'codex', mtime: getCodexActivityMtime() });
  if (hasGemini) {
    const mtime = getGeminiActivityMtime(geminiHomes);
    if (mtime > 0) available.push({ id: 'gemini', mtime });
  }
  if (hasAntigravity) {
    const mtime = getAntigravityActivityMtime(antigravityBrainDirs);
    if (mtime > 0) available.push({ id: 'antigravity', mtime });
  }

  available.sort((a, b) => b.mtime - a.mtime);
  const ranked = available.map((a) => a.id);
  detectionCache = { at: now, ranked };
  return ranked;
}

/**
 * Returns all provider IDs whose data directories exist on the filesystem.
 * Ordered by most-recent activity first.
 */
export function getAllDetectedProviders(): ProviderId[] {
  return [...rankDetectedProviders()];
}

/**
 * Detects the most appropriate provider based on filesystem presence and recency.
 * Pass an explicit provider ID to override auto-detection.
 */
export function detectProvider(override?: ProviderId | 'auto'): ProviderId {
  if (override && override !== 'auto') return override;
  return rankDetectedProviders()[0] ?? 'claude-code';
}
