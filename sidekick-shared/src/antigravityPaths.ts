/**
 * Path helpers for Antigravity CLI (`agy`), Antigravity IDE, and Antigravity App.
 *
 * Antigravity stores conversation transcripts at:
 * - `~/.gemini/antigravity-cli/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`
 * - `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`
 *
 * Sidekick also keeps a small `antigravity-workspaces.json` index populated by
 * `sidekick statusline` so conversations can be matched to workspaces cleanly.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getGlobalDataPath } from './paths';
import { atomicWriteJsonSync } from './writers/atomic';

export const ANTIGRAVITY_WORKSPACE_INDEX_FILE = 'antigravity-workspaces.json';

export interface AntigravityWorkspaceIndexEntry {
  cwd: string;
  transcriptPath?: string;
  updatedAt: string;
}

interface AntigravityWorkspaceIndex {
  version: 1;
  conversations: Record<string, AntigravityWorkspaceIndexEntry>;
}

const MAX_INDEX_ENTRIES = 500;

/**
 * Candidate Antigravity data directories (CLI first, then IDE/Desktop App).
 * Honors `SIDEKICK_ANTIGRAVITY_DIRS` (path-delimited) or `AGY_HOME` / `ANTIGRAVITY_DATA_DIR`.
 */
export function getAntigravityDataDirs(env: NodeJS.ProcessEnv = process.env): string[] {
  const dirs: string[] = [];
  const listOverride = env.SIDEKICK_ANTIGRAVITY_DIRS?.trim();
  if (listOverride) {
    for (const part of listOverride.split(path.delimiter)) {
      const trimmed = part.trim();
      if (trimmed) dirs.push(path.resolve(trimmed));
    }
    if (dirs.length > 0) return Array.from(new Set(dirs));
  }

  const agyHome = env.AGY_HOME?.trim() || env.ANTIGRAVITY_DATA_DIR?.trim();
  if (agyHome) dirs.push(path.resolve(agyHome));

  const home = os.homedir();
  dirs.push(path.join(home, '.gemini', 'antigravity-cli'));
  dirs.push(path.join(home, '.gemini', 'antigravity'));
  return Array.from(new Set(dirs));
}

/** Candidate `<dataDir>/brain` directories where Antigravity writes conversation trees. */
export function getAntigravityBrainDirs(env: NodeJS.ProcessEnv = process.env): string[] {
  return getAntigravityDataDirs(env).map((dir) => path.join(dir, 'brain'));
}

export function getAntigravityWorkspaceIndexPath(): string {
  return getGlobalDataPath(ANTIGRAVITY_WORKSPACE_INDEX_FILE);
}

/** Read the conversation-id → workspace index populated by `sidekick statusline`. */
export function readAntigravityWorkspaceIndex(
  filePath: string = getAntigravityWorkspaceIndexPath(),
): Record<string, AntigravityWorkspaceIndexEntry> {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as AntigravityWorkspaceIndex;
    if (
      parsed?.version === 1 &&
      parsed.conversations &&
      typeof parsed.conversations === 'object' &&
      !Array.isArray(parsed.conversations)
    ) {
      return parsed.conversations;
    }
  } catch {
    // Missing or malformed index.
  }
  return {};
}

/**
 * Record a conversation's workspace path from an official `statusLine` payload.
 * No-op when the existing entry already carries the same `cwd` and `transcriptPath`.
 * Never throws: indexing is best-effort on the status-line hot path.
 */
export function recordAntigravityConversationWorkspace(
  conversationId: string,
  cwd: string,
  options: { transcriptPath?: string; filePath?: string; now?: Date } = {},
): boolean {
  const id = conversationId.trim();
  const normalizedCwd = cwd.trim();
  if (!id || !normalizedCwd) return false;

  const filePath = options.filePath ?? getAntigravityWorkspaceIndexPath();
  try {
    const existing = readAntigravityWorkspaceIndex(filePath);
    const prev = existing[id];
    if (
      prev &&
      prev.cwd === normalizedCwd &&
      (options.transcriptPath === undefined || prev.transcriptPath === options.transcriptPath)
    ) {
      return false;
    }
    const next: Record<string, AntigravityWorkspaceIndexEntry> = {
      ...existing,
      [id]: {
        cwd: normalizedCwd,
        ...(options.transcriptPath ? { transcriptPath: options.transcriptPath } : {}),
        updatedAt: (options.now ?? new Date()).toISOString(),
      },
    };
    const keys = Object.keys(next);
    if (keys.length > MAX_INDEX_ENTRIES) {
      const sorted = keys.sort((a, b) =>
        (next[b]?.updatedAt ?? '').localeCompare(next[a]?.updatedAt ?? ''),
      );
      const bounded: Record<string, AntigravityWorkspaceIndexEntry> = {};
      for (const key of sorted.slice(0, MAX_INDEX_ENTRIES)) {
        bounded[key] = next[key];
      }
      atomicWriteJsonSync(filePath, { version: 1, conversations: bounded });
      return true;
    }
    atomicWriteJsonSync(filePath, { version: 1, conversations: next });
    return true;
  } catch {
    return false;
  }
}
