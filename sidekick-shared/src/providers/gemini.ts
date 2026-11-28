/**
 * Gemini CLI session provider (`SessionProviderBase`).
 *
 * Reads chat recordings from `~/.gemini/tmp/<projectHashOrName>/chats/session-*.jsonl`
 * and legacy `session-*.json` across the live Gemini home and any Sidekick-managed
 * Gemini profile homes. Constructor performs zero filesystem probing.
 */

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { readSessionContextSnapshot } from '../context/sessionContext';
import type {
  ReadSessionContextSnapshotOptions,
  SessionContextSnapshot,
} from '../context/sessionContext';
import { getGeminiMonitoringHomes, getSystemGeminiHome } from '../geminiPaths';
import { getModelContextWindowSize } from '../modelContext';
import {
  createGeminiSessionReader,
  extractGeminiContentText,
  parseGeminiSessionHead,
} from '../parsers/geminiParser';
import { forEachLineAsync, searchSnippet } from '../search/searchLines';
import { readSessionFileStats } from '../sessionStats';
import type { GeminiConversationRecord, GeminiMessageRecord } from '../types/gemini';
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

export interface GeminiProviderOptions extends SessionProviderOptions {
  /** Override the `.gemini` directory (for tests or isolated homes). */
  geminiHome?: string;
}

const SESSION_FILE_RE = /^session-.*\.(?:jsonl|json)$/i;

function computeProjectHash(workspacePath: string): string {
  return crypto.createHash('sha256').update(workspacePath).digest('hex');
}

function normalizedWorkspaceVariants(workspacePath: string): string[] {
  const variants = new Set<string>();
  const resolved = path.resolve(workspacePath);
  variants.add(resolved);
  try {
    variants.add(fs.realpathSync(resolved));
  } catch {
    // Workspace may not exist on disk yet.
  }
  return Array.from(variants);
}

function readProjectsJsonMap(geminiHome: string): Record<string, string> {
  try {
    const raw = fs.readFileSync(path.join(geminiHome, 'projects.json'), 'utf8');
    const parsed = JSON.parse(raw) as
      | { projects?: Record<string, string> }
      | Record<string, string>;
    if (parsed && typeof parsed === 'object') {
      const table =
        'projects' in parsed && parsed.projects && typeof parsed.projects === 'object'
          ? parsed.projects
          : (parsed as Record<string, string>);
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(table)) {
        if (typeof v === 'string' && v.trim()) out[path.resolve(k)] = v.trim();
      }
      return out;
    }
  } catch {
    // projects.json absent or unreadable.
  }
  return {};
}

function listChatFilesInDir(chatsDir: string): SessionFileInfo[] {
  const results: SessionFileInfo[] = [];
  try {
    for (const entry of fs.readdirSync(chatsDir)) {
      if (!SESSION_FILE_RE.test(entry)) continue;
      const full = path.join(chatsDir, entry);
      try {
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        results.push({
          path: full,
          mtime: stat.mtime,
          sizeBytes: stat.size,
          sessionId: path.basename(entry, path.extname(entry)),
        });
      } catch {
        // Skip disappearing files.
      }
    }
  } catch {
    // Missing chats directory.
  }
  return results;
}

export class GeminiProvider implements SessionProviderBase {
  readonly id: ProviderId = 'gemini';
  readonly displayName = 'Gemini CLI';

  private readonly explicitHome?: string;
  private readonly diagnostics: ProviderDiagnosticTracker;

  constructor(options: GeminiProviderOptions = {}) {
    this.explicitHome = options.geminiHome ? path.resolve(options.geminiHome) : undefined;
    this.diagnostics = new ProviderDiagnosticTracker('gemini', options);
  }

  private getHomes(): string[] {
    return this.explicitHome ? [this.explicitHome] : getGeminiMonitoringHomes();
  }

  private getPrimaryHome(): string {
    return this.explicitHome ?? getSystemGeminiHome();
  }

  encodeWorkspacePath(workspacePath: string): string {
    let resolved = path.resolve(workspacePath);
    try {
      resolved = fs.realpathSync(resolved);
    } catch {
      // Keep resolved path.
    }
    return computeProjectHash(resolved);
  }

  getProjectsBaseDir(): string {
    return path.join(this.getPrimaryHome(), 'tmp');
  }

  getSessionDirectory(workspacePath: string): string {
    return path.join(this.getProjectsBaseDir(), this.encodeWorkspacePath(workspacePath), 'chats');
  }

  private candidateProjectDirs(workspacePath: string): string[] {
    const variants = normalizedWorkspaceVariants(workspacePath);
    const hashes = new Set(variants.map(computeProjectHash));
    const dirs: string[] = [];

    for (const home of this.getHomes()) {
      const tmpDir = path.join(home, 'tmp');
      const projectMap = readProjectsJsonMap(home);
      for (const variant of variants) {
        const slug = projectMap[variant];
        if (slug) dirs.push(path.join(tmpDir, slug, 'chats'));
      }
      for (const hash of hashes) {
        dirs.push(path.join(tmpDir, hash, 'chats'));
      }
    }

    return Array.from(new Set(dirs));
  }

  discoverSessionDirectory(workspacePath: string): string | null {
    for (const dir of this.candidateProjectDirs(workspacePath)) {
      if (fs.existsSync(dir)) return dir;
    }
    return null;
  }

  isSessionFile(filename: string): boolean {
    return SESSION_FILE_RE.test(path.basename(filename));
  }

  getSessionId(sessionPath: string): string {
    const head = parseGeminiSessionHead(sessionPath);
    if (head.sessionId) return head.sessionId;
    const base = path.basename(sessionPath);
    return base.replace(/\.(?:jsonl|json)$/i, '');
  }

  extractSessionLabel(sessionPath: string): string | null {
    return parseGeminiSessionHead(sessionPath).label ?? null;
  }

  findSessionsInDirectory(dir: string): string[] {
    return listChatFilesInDir(dir)
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime())
      .map((f) => f.path);
  }

  findAllSessions(workspacePath: string): string[] {
    const seen = new Map<string, SessionFileInfo>();
    for (const dir of this.candidateProjectDirs(workspacePath)) {
      for (const file of listChatFilesInDir(dir)) {
        if (!seen.has(file.path)) seen.set(file.path, file);
      }
    }
    return Array.from(seen.values())
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime())
      .map((f) => f.path);
  }

  findActiveSession(workspacePath: string): string | null {
    return this.findAllSessions(workspacePath)[0] ?? null;
  }

  findSessionById(workspacePath: string, sessionId: string): string | null {
    for (const filePath of this.findAllSessions(workspacePath)) {
      if (
        path.basename(filePath, path.extname(filePath)) === sessionId ||
        this.getSessionId(filePath) === sessionId
      ) {
        return filePath;
      }
    }
    return null;
  }

  getAllProjectFolders(_workspacePath?: string): ProjectFolderInfo[] {
    const folders: ProjectFolderInfo[] = [];
    const seen = new Set<string>();

    for (const home of this.getHomes()) {
      const tmpDir = path.join(home, 'tmp');
      if (!fs.existsSync(tmpDir)) continue;
      const projectMap = readProjectsJsonMap(home);
      const slugToPath = new Map<string, string>();
      for (const [wsPath, slug] of Object.entries(projectMap)) {
        slugToPath.set(slug, wsPath);
        slugToPath.set(computeProjectHash(wsPath), wsPath);
      }

      let entries: string[];
      try {
        entries = fs.readdirSync(tmpDir);
      } catch {
        continue;
      }

      for (const entry of entries) {
        const chatsDir = path.join(tmpDir, entry, 'chats');
        if (seen.has(chatsDir) || !fs.existsSync(chatsDir)) continue;
        const files = listChatFilesInDir(chatsDir);
        if (files.length === 0) continue;
        seen.add(chatsDir);
        const latestMs = Math.max(...files.map((f) => f.mtime.getTime()));
        const resolvedPath = slugToPath.get(entry);
        folders.push({
          dir: chatsDir,
          name: resolvedPath ? path.basename(resolvedPath) : entry.slice(0, 12),
          encodedName: entry,
          sessionCount: files.length,
          lastModified: new Date(latestMs),
        });
      }
    }

    return folders.sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());
  }

  listAllSessionFiles(): SessionFileInfo[] {
    const files: SessionFileInfo[] = [];
    const seen = new Set<string>();
    for (const home of this.getHomes()) {
      const tmpDir = path.join(home, 'tmp');
      let entries: string[];
      try {
        entries = fs.readdirSync(tmpDir);
      } catch {
        continue;
      }
      const projectMap = readProjectsJsonMap(home);
      const slugToPath = new Map<string, string>();
      for (const [wsPath, slug] of Object.entries(projectMap)) {
        slugToPath.set(slug, wsPath);
        slugToPath.set(computeProjectHash(wsPath), wsPath);
      }
      for (const entry of entries) {
        const chatsDir = path.join(tmpDir, entry, 'chats');
        const workspacePath = slugToPath.get(entry);
        for (const info of listChatFilesInDir(chatsDir)) {
          if (seen.has(info.path)) continue;
          seen.add(info.path);
          files.push({
            ...info,
            ...(workspacePath ? { workspacePath } : {}),
          });
        }
      }
    }
    return files.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
  }

  async listSessionFilesAsync(
    workspacePath?: string,
    options: ListSessionFilesOptions = {},
  ): Promise<SessionFileInfo[]> {
    let files: SessionFileInfo[];
    if (workspacePath) {
      const seen = new Map<string, SessionFileInfo>();
      for (const dir of this.candidateProjectDirs(workspacePath)) {
        for (const info of listChatFilesInDir(dir)) {
          if (!seen.has(info.path)) seen.set(info.path, { ...info, workspacePath });
        }
      }
      files = Array.from(seen.values()).sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    } else {
      files = this.listAllSessionFiles();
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
    return this.getHomes().map((home) => path.join(home, 'tmp'));
  }

  async statWatchedSessionFile(
    root: string,
    relativePath: string,
    workspacePath?: string,
  ): Promise<WatchedSessionFile> {
    const parts = relativePath.split(/[\\/]/).filter(Boolean);
    if (parts.length !== 3 || parts[1] !== 'chats' || !this.isSessionFile(parts[2])) {
      return { status: 'ignored' };
    }
    const full = path.join(root, relativePath);
    if (workspacePath) {
      const expectedDirs = new Set(
        this.candidateProjectDirs(workspacePath).map((d) => path.resolve(d)),
      );
      if (!expectedDirs.has(path.resolve(path.dirname(full)))) {
        return { status: 'ignored' };
      }
    }
    try {
      const stat = await fs.promises.stat(full);
      if (!stat.isFile() || stat.size === 0) {
        return {
          status: 'missing',
          path: full,
          sessionId: path.basename(full, path.extname(full)),
        };
      }
      return {
        status: 'present',
        file: {
          path: full,
          mtime: stat.mtime,
          sizeBytes: stat.size,
          sessionId: path.basename(full, path.extname(full)),
          ...(workspacePath ? { workspacePath } : {}),
        },
      };
    } catch {
      return {
        status: 'missing',
        path: full,
        sessionId: path.basename(full, path.extname(full)),
      };
    }
  }

  createReader(sessionPath: string, _options?: SessionReaderOptions): SessionReader {
    return createGeminiSessionReader(sessionPath);
  }

  scanSubagents(sessionDir: string, sessionId: string): SubagentStats[] {
    const subagents: SubagentStats[] = [];
    for (const file of listChatFilesInDir(sessionDir)) {
      const head = parseGeminiSessionHead(file.path);
      if (head.kind !== 'subagent') continue;
      const agentId = head.sessionId ?? path.basename(file.path, path.extname(file.path));
      if (agentId === sessionId) continue;
      const stats = this.readSessionStats(file.path);
      subagents.push({
        agentId,
        agentType: 'subagent',
        description: head.label ?? head.summary,
        toolCalls: [],
        inputTokens: stats.tokens.input,
        outputTokens: stats.tokens.output,
        cacheReadTokens: stats.tokens.cacheRead,
        cacheWriteTokens: stats.tokens.cacheWrite,
        startTime: stats.startTime ? new Date(stats.startTime) : undefined,
        endTime: stats.endTime ? new Date(stats.endTime) : undefined,
      });
    }
    return subagents;
  }

  searchInSession(sessionPath: string, query: string, maxResults: number): SearchHit[] {
    const needle = query.trim().toLowerCase();
    if (!needle || maxResults <= 0) return [];
    const hits: SearchHit[] = [];
    const projectPath = path.basename(path.dirname(path.dirname(sessionPath)));
    try {
      if (sessionPath.endsWith('.jsonl')) {
        const raw = fs.readFileSync(sessionPath, 'utf8');
        for (const line of raw.split(/\r?\n/)) {
          if (hits.length >= maxResults) break;
          if (!line.trim()) continue;
          try {
            const rec = JSON.parse(line) as GeminiMessageRecord;
            const text = extractGeminiContentText(rec.content);
            const snippet = searchSnippet(text, query, needle);
            if (snippet) {
              hits.push({
                sessionPath,
                line: snippet,
                eventType: rec.type === 'user' ? 'user' : 'assistant',
                timestamp: rec.timestamp ?? '',
                projectPath,
              });
            }
          } catch {
            // Skip malformed line.
          }
        }
      } else {
        const parsed = JSON.parse(fs.readFileSync(sessionPath, 'utf8')) as GeminiConversationRecord;
        for (const msg of parsed.messages ?? []) {
          if (hits.length >= maxResults) break;
          const snippet = searchSnippet(extractGeminiContentText(msg.content), query, needle);
          if (snippet) {
            hits.push({
              sessionPath,
              line: snippet,
              eventType: msg.type === 'user' ? 'user' : 'assistant',
              timestamp: msg.timestamp ?? '',
              projectPath,
            });
          }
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
    if (!sessionPath.endsWith('.jsonl')) {
      return this.searchInSession(sessionPath, query, maxResults);
    }
    const needle = query.trim().toLowerCase();
    if (!needle || maxResults <= 0) return [];
    const hits: SearchHit[] = [];
    const projectPath = path.basename(path.dirname(path.dirname(sessionPath)));
    await forEachLineAsync(
      sessionPath,
      (line) => {
        if (hits.length >= maxResults) return false;
        if (!line.trim()) return true;
        try {
          const rec = JSON.parse(line) as GeminiMessageRecord;
          const snippet = searchSnippet(extractGeminiContentText(rec.content), query, needle);
          if (snippet) {
            hits.push({
              sessionPath,
              line: snippet,
              eventType: rec.type === 'user' ? 'user' : 'assistant',
              timestamp: rec.timestamp ?? '',
              projectPath,
            });
          }
        } catch {
          // Ignore malformed line.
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

export const geminiProviderFactory: SessionProviderFactory = {
  providerId: 'gemini',
  create: (context) => new GeminiProvider({ onDiagnostic: context.onDiagnostic }),
};
