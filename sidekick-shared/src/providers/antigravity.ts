/**
 * Antigravity (`agy` CLI / IDE / App) session provider (`SessionProviderBase`).
 *
 * Reads documented `transcript.jsonl` conversation logs from:
 * - `~/.gemini/antigravity-cli/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`
 * - `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`
 *
 * Matches conversations to workspaces via the `antigravity-workspaces.json`
 * index populated by `sidekick statusline`, with a lightweight head-scan
 * fallback over tool file paths referenced in the transcript. Constructor
 * performs zero filesystem probing.
 */

import * as fs from 'fs';
import * as path from 'path';
import { getAntigravityBrainDirs, readAntigravityWorkspaceIndex } from '../antigravityPaths';
import { readSessionContextSnapshot } from '../context/sessionContext';
import type {
  ReadSessionContextSnapshotOptions,
  SessionContextSnapshot,
} from '../context/sessionContext';
import { getModelContextWindowSize } from '../modelContext';
import {
  AntigravityJsonlReader,
  extractAntigravityUserText,
  parseAntigravityTranscriptHead,
} from '../parsers/antigravityParser';
import { forEachLineAsync, searchSnippet } from '../search/searchLines';
import { readSessionFileStats } from '../sessionStats';
import type { AntigravityTranscriptStep } from '../types/antigravity';
import type { SubagentStats, TokenUsage } from '../types/sessionEvent';
import { ProviderDiagnosticTracker } from './diagnostics';
import type { SessionProviderFactory } from './sessionProviderRegistry';
import type {
  ListSessionFilesOptions,
  ProjectFolderInfo,
  ProviderId,
  ProviderOperationStatus,
  ProviderRuntimeStatus,
  SearchHit,
  SessionFileInfo,
  SessionFileStats,
  SessionProviderBase,
  SessionProviderOptions,
  SessionReader,
  SessionReaderOptions,
  WatchedSessionFile,
} from './types';

export interface AntigravityProviderOptions extends SessionProviderOptions {
  /** Override candidate Antigravity `<dataDir>/brain` directories (for tests). */
  brainDirs?: string[];
  /** Override path to `antigravity-workspaces.json` index (for tests). */
  workspaceIndexPath?: string;
}

const TRANSCRIPT_SUBPATH = path.join('.system_generated', 'logs', 'transcript.jsonl');

function conversationIdFromTranscriptPath(transcriptPath: string): string {
  // <brainDir>/<conversationId>/.system_generated/logs/transcript.jsonl
  const logsDir = path.dirname(transcriptPath);
  const sysDir = path.dirname(logsDir);
  const convDir = path.dirname(sysDir);
  if (path.basename(logsDir) === 'logs' && path.basename(sysDir) === '.system_generated') {
    return path.basename(convDir);
  }
  return path.basename(transcriptPath, path.extname(transcriptPath));
}

function normalizedWorkspaceVariants(workspacePath: string): string[] {
  const variants = new Set<string>();
  const resolved = path.resolve(workspacePath);
  variants.add(resolved);
  try {
    variants.add(fs.realpathSync(resolved));
  } catch {
    // Workspace may not exist.
  }
  return Array.from(variants);
}

function pathMatchesWorkspace(candidatePath: string, workspaceVariants: string[]): boolean {
  const resolved = path.resolve(candidatePath);
  for (const ws of workspaceVariants) {
    if (resolved === ws || resolved.startsWith(`${ws}${path.sep}`)) return true;
  }
  return false;
}

export class AntigravityProvider implements SessionProviderBase {
  readonly id: ProviderId = 'antigravity';
  readonly displayName = 'Antigravity';

  private readonly explicitBrainDirs?: string[];
  private readonly workspaceIndexPath?: string;
  private readonly diagnostics: ProviderDiagnosticTracker;

  constructor(options: AntigravityProviderOptions = {}) {
    this.explicitBrainDirs = options.brainDirs?.map((d) => path.resolve(d));
    this.workspaceIndexPath = options.workspaceIndexPath;
    this.diagnostics = new ProviderDiagnosticTracker('antigravity', options);
  }

  private getBrainDirs(): string[] {
    return this.explicitBrainDirs ?? getAntigravityBrainDirs();
  }

  encodeWorkspacePath(workspacePath: string): string {
    return path.resolve(workspacePath);
  }

  getProjectsBaseDir(): string {
    return this.getBrainDirs()[0];
  }

  getSessionDirectory(_workspacePath: string): string {
    return this.getProjectsBaseDir();
  }

  discoverSessionDirectory(_workspacePath: string): string | null {
    for (const dir of this.getBrainDirs()) {
      if (fs.existsSync(dir)) return dir;
    }
    return null;
  }

  isSessionFile(filename: string): boolean {
    return path.basename(filename) === 'transcript.jsonl';
  }

  getSessionId(sessionPath: string): string {
    return conversationIdFromTranscriptPath(sessionPath);
  }

  extractSessionLabel(sessionPath: string): string | null {
    return parseAntigravityTranscriptHead(sessionPath).label ?? null;
  }

  private enumerateTranscripts(): SessionFileInfo[] {
    const files: SessionFileInfo[] = [];
    const seen = new Set<string>();
    const index = readAntigravityWorkspaceIndex(this.workspaceIndexPath);

    for (const brainDir of this.getBrainDirs()) {
      let entries: string[];
      try {
        entries = fs.readdirSync(brainDir);
      } catch {
        continue;
      }
      for (const convId of entries) {
        const transcriptPath = path.join(brainDir, convId, TRANSCRIPT_SUBPATH);
        if (seen.has(transcriptPath)) continue;
        try {
          const stat = fs.statSync(transcriptPath);
          if (!stat.isFile() || stat.size === 0) continue;
          seen.add(transcriptPath);
          const indexed = index[convId];
          files.push({
            path: transcriptPath,
            mtime: stat.mtime,
            sizeBytes: stat.size,
            sessionId: convId,
            ...(indexed?.cwd ? { workspacePath: indexed.cwd } : {}),
          });
        } catch {
          // Conversation without a transcript yet.
        }
      }
    }

    return files.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
  }

  private filterForWorkspace(files: SessionFileInfo[], workspacePath: string): SessionFileInfo[] {
    const variants = normalizedWorkspaceVariants(workspacePath);
    const matched: SessionFileInfo[] = [];

    for (const file of files) {
      if (file.workspacePath && pathMatchesWorkspace(file.workspacePath, variants)) {
        matched.push(file);
        continue;
      }
      if (!file.workspacePath) {
        const head = parseAntigravityTranscriptHead(file.path);
        if (head.mentionedPaths.some((p) => pathMatchesWorkspace(p, variants))) {
          matched.push({ ...file, workspacePath });
        }
      }
    }

    return matched;
  }

  findSessionsInDirectory(dir: string): string[] {
    const resolved = path.resolve(dir);
    const direct = path.join(resolved, TRANSCRIPT_SUBPATH);
    if (fs.existsSync(direct)) return [direct];
    const files: SessionFileInfo[] = [];
    try {
      for (const entry of fs.readdirSync(resolved)) {
        const candidate = path.join(resolved, entry, TRANSCRIPT_SUBPATH);
        try {
          const stat = fs.statSync(candidate);
          if (stat.isFile() && stat.size > 0) {
            files.push({ path: candidate, mtime: stat.mtime, sizeBytes: stat.size });
          }
        } catch {
          // Skip.
        }
      }
    } catch {
      // Unreadable dir.
    }
    return files.sort((a, b) => b.mtime.getTime() - a.mtime.getTime()).map((f) => f.path);
  }

  findAllSessions(workspacePath: string): string[] {
    const all = this.enumerateTranscripts();
    const matched = this.filterForWorkspace(all, workspacePath);
    return (matched.length > 0 ? matched : all).map((f) => f.path);
  }

  findActiveSession(workspacePath: string): string | null {
    return this.findAllSessions(workspacePath)[0] ?? null;
  }

  findSessionById(_workspacePath: string, sessionId: string): string | null {
    for (const brainDir of this.getBrainDirs()) {
      const candidate = path.join(brainDir, sessionId, TRANSCRIPT_SUBPATH);
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  }

  getAllProjectFolders(_workspacePath?: string): ProjectFolderInfo[] {
    const all = this.enumerateTranscripts();
    if (all.length === 0) return [];
    const byBrain = new Map<string, SessionFileInfo[]>();
    for (const file of all) {
      const brainDir = path.dirname(path.dirname(path.dirname(path.dirname(file.path))));
      const bucket = byBrain.get(brainDir) ?? [];
      bucket.push(file);
      byBrain.set(brainDir, bucket);
    }
    return Array.from(byBrain.entries())
      .map(([dir, files]) => ({
        dir,
        name: path.basename(path.dirname(dir)),
        encodedName: path.basename(path.dirname(dir)),
        sessionCount: files.length,
        lastModified: new Date(Math.max(...files.map((f) => f.mtime.getTime()))),
      }))
      .sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());
  }

  listAllSessionFiles(): SessionFileInfo[] {
    return this.enumerateTranscripts();
  }

  async listSessionFilesAsync(
    workspacePath?: string,
    options: ListSessionFilesOptions = {},
  ): Promise<SessionFileInfo[]> {
    let files = this.enumerateTranscripts();
    if (workspacePath) {
      const matched = this.filterForWorkspace(files, workspacePath);
      if (matched.length > 0) files = matched;
    }
    if (typeof options.since === 'number') {
      files = files.filter((f) => f.mtime.getTime() >= options.since!);
    }
    if (typeof options.limit === 'number' && options.limit > 0) {
      files = files.slice(0, options.limit);
    }
    return files;
  }

  getWatchRoots(): string[] {
    return this.getBrainDirs();
  }

  async statWatchedSessionFile(
    root: string,
    relativePath: string,
    workspacePath?: string,
  ): Promise<WatchedSessionFile> {
    const parts = relativePath.split(/[\\/]/).filter(Boolean);
    if (
      parts.length !== 4 ||
      parts[1] !== '.system_generated' ||
      parts[2] !== 'logs' ||
      parts[3] !== 'transcript.jsonl'
    ) {
      return { status: 'ignored' };
    }
    const full = path.join(root, relativePath);
    const convId = parts[0];
    try {
      const stat = await fs.promises.stat(full);
      if (!stat.isFile() || stat.size === 0) {
        return { status: 'missing', path: full, sessionId: convId };
      }
      const index = readAntigravityWorkspaceIndex(this.workspaceIndexPath);
      const indexedCwd = index[convId]?.cwd;
      if (workspacePath && indexedCwd) {
        if (!pathMatchesWorkspace(indexedCwd, normalizedWorkspaceVariants(workspacePath))) {
          return { status: 'ignored' };
        }
      }
      return {
        status: 'present',
        file: {
          path: full,
          mtime: stat.mtime,
          sizeBytes: stat.size,
          sessionId: convId,
          ...(indexedCwd ? { workspacePath: indexedCwd } : {}),
        },
      };
    } catch {
      return { status: 'missing', path: full, sessionId: convId };
    }
  }

  createReader(sessionPath: string, _options?: SessionReaderOptions): SessionReader {
    return new AntigravityJsonlReader(sessionPath, this.getSessionId(sessionPath));
  }

  scanSubagents(_sessionDir: string, _sessionId: string): SubagentStats[] {
    // Subagents are surfaced inline via `invoke_subagent` (`Agent`) tool calls in the transcript.
    return [];
  }

  searchInSession(sessionPath: string, query: string, maxResults: number): SearchHit[] {
    const needle = query.trim().toLowerCase();
    if (!needle || maxResults <= 0) return [];
    const hits: SearchHit[] = [];
    const projectPath = this.getSessionId(sessionPath);
    try {
      const raw = fs.readFileSync(sessionPath, 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        if (hits.length >= maxResults) break;
        if (!line.trim()) continue;
        try {
          const step = JSON.parse(line) as AntigravityTranscriptStep;
          const text =
            step.type === 'USER_INPUT'
              ? extractAntigravityUserText(step.content)
              : (step.content ?? '');
          const snippet = searchSnippet(text, query, needle);
          if (snippet) {
            hits.push({
              sessionPath,
              line: snippet,
              eventType: step.type === 'USER_INPUT' ? 'user' : 'assistant',
              timestamp: step.created_at ?? '',
              projectPath,
            });
          }
        } catch {
          // Skip malformed line.
        }
      }
    } catch {
      // Unreadable file.
    }
    return hits;
  }

  async searchInSessionAsync(
    sessionPath: string,
    query: string,
    maxResults: number,
    options?: { signal?: AbortSignal },
  ): Promise<SearchHit[]> {
    const needle = query.trim().toLowerCase();
    if (!needle || maxResults <= 0) return [];
    const hits: SearchHit[] = [];
    const projectPath = this.getSessionId(sessionPath);
    await forEachLineAsync(
      sessionPath,
      (line) => {
        if (hits.length >= maxResults) return false;
        if (!line.trim()) return true;
        try {
          const step = JSON.parse(line) as AntigravityTranscriptStep;
          const text =
            step.type === 'USER_INPUT'
              ? extractAntigravityUserText(step.content)
              : (step.content ?? '');
          const snippet = searchSnippet(text, query, needle);
          if (snippet) {
            hits.push({
              sessionPath,
              line: snippet,
              eventType: step.type === 'USER_INPUT' ? 'user' : 'assistant',
              timestamp: step.created_at ?? '',
              projectPath,
            });
          }
        } catch {
          // Skip malformed line.
        }
        return hits.length < maxResults;
      },
      { signal: options?.signal },
    );
    return hits;
  }

  readSessionStats(sessionPath: string): SessionFileStats {
    return readSessionFileStats(this, sessionPath);
  }

  getContextWindowLimit(modelId?: string): number {
    return getModelContextWindowSize(modelId ?? 'gemini');
  }

  computeContextSize(usage: TokenUsage): number {
    return (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0);
  }

  readSessionContextSnapshot(
    sessionPath: string,
    options?: ReadSessionContextSnapshotOptions,
  ): SessionContextSnapshot {
    return readSessionContextSnapshot(this, sessionPath, options);
  }

  getRuntimeStatus(): ProviderRuntimeStatus {
    return this.diagnostics.getLastOperationStatus().runtimeStatus;
  }

  getLastOperationStatus(): ProviderOperationStatus {
    return this.diagnostics.getLastOperationStatus();
  }

  dispose(): void {
    // No persistent resources.
  }
}

export const antigravityProviderFactory: SessionProviderFactory = {
  providerId: 'antigravity',
  create: (context) => new AntigravityProvider({ onDiagnostic: context.onDiagnostic }),
};
