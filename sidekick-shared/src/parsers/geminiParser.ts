/**
 * Parser and incremental readers for Gemini CLI chat recordings.
 *
 * Supports both:
 * - Newer line-delimited JSONL (`session-*.jsonl`: metadata header + message records)
 * - Legacy single-JSON (`session-*.json`: `ConversationRecord` with `messages[]`)
 *
 * Normalizes Gemini CLI inclusive-cache token counts (`input` includes `cached`;
 * `thoughts` are separate reasoning tokens) and maps Gemini CLI native tool names
 * to canonical names understood by Activity Map & analytics while preserving the
 * raw tool name on `_sidekickRawToolName`.
 */

import * as fs from 'fs';
import { StringDecoder } from 'string_decoder';
import { FileContinuity, type FileContinuityState } from '../fileContinuity';
import { sessionLabelText } from '../humanPrompt';
import { boundedReadLimit, isMissingFileError, READ_SLICE_BYTES } from '../providers/boundedReader';
import type { SessionReader, SessionReaderReset } from '../providers/types';
import type {
  GeminiConversationRecord,
  GeminiMessageRecord,
  GeminiSessionMetadataRecord,
  GeminiToolCall,
} from '../types/gemini';
import type { SessionEvent } from '../types/sessionEvent';

const GEMINI_TOOL_MAP: Record<string, string> = {
  read_file: 'Read',
  read_many_files: 'Read',
  write_file: 'Write',
  replace: 'Edit',
  edit: 'Edit',
  run_shell_command: 'Bash',
  shell: 'Bash',
  glob: 'Glob',
  list_directory: 'Glob',
  grep: 'Grep',
  search_file_content: 'Grep',
  web_fetch: 'WebFetch',
  google_web_search: 'WebSearch',
  save_memory: 'Write',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Extract plain text from Gemini's string or parts-array `content` field. */
export function extractGeminiContentText(content: GeminiMessageRecord['content']): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function normalizeGeminiToolName(rawName: string): string {
  const lower = rawName.trim().toLowerCase();
  return GEMINI_TOOL_MAP[lower] ?? rawName;
}

function normalizeGeminiToolInput(toolCall: GeminiToolCall): Record<string, unknown> {
  const rawArgs = isRecord(toolCall.args)
    ? toolCall.args
    : isRecord(toolCall.arguments)
      ? toolCall.arguments
      : {};
  const mapped: Record<string, unknown> = { ...rawArgs, _sidekickRawToolName: toolCall.name };
  if (typeof rawArgs.file_path !== 'string') {
    const altPath =
      typeof rawArgs.path === 'string'
        ? rawArgs.path
        : typeof rawArgs.absolute_path === 'string'
          ? rawArgs.absolute_path
          : undefined;
    if (altPath) mapped.file_path = altPath;
  }
  if (typeof rawArgs.command !== 'string' && typeof rawArgs.cmd === 'string') {
    mapped.command = rawArgs.cmd;
  }
  return mapped;
}

function serializeToolOutput(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Convert one Gemini `MessageRecord` into one or more canonical `SessionEvent`s. */
export function extractGeminiMessageEvents(
  record: GeminiMessageRecord,
  context: { sessionId?: string; defaultModel?: string } = {},
): SessionEvent[] {
  const timestamp =
    typeof record.timestamp === 'string' && record.timestamp
      ? record.timestamp
      : new Date().toISOString();
  const type = typeof record.type === 'string' ? record.type.toLowerCase() : '';

  if (type === 'user') {
    const text = extractGeminiContentText(record.content);
    return [
      {
        type: 'user',
        timestamp,
        ...(context.sessionId ? { sessionId: context.sessionId } : {}),
        message: {
          role: 'user',
          content: text,
        },
      },
    ];
  }

  if (type === 'gemini' || type === 'assistant' || type === 'model') {
    const blocks: Array<Record<string, unknown>> = [];
    if (Array.isArray(record.thoughts)) {
      for (const thought of record.thoughts) {
        const text = [thought?.subject, thought?.description].filter(Boolean).join(': ').trim();
        if (text) blocks.push({ type: 'thinking', thinking: text });
      }
    }
    const text = extractGeminiContentText(record.content);
    if (text) blocks.push({ type: 'text', text });

    const toolCalls = Array.isArray(record.toolCalls) ? record.toolCalls : [];
    const toolResultBlocks: Array<Record<string, unknown>> = [];
    toolCalls.forEach((tc, idx) => {
      if (!tc || typeof tc.name !== 'string' || !tc.name) return;
      const callId = tc.id || `${record.id ?? timestamp}-tc-${idx}`;
      blocks.push({
        type: 'tool_use',
        id: callId,
        name: normalizeGeminiToolName(tc.name),
        input: normalizeGeminiToolInput(tc),
      });
      if (tc.result !== undefined || tc.output !== undefined || tc.status) {
        const output = tc.result !== undefined ? tc.result : tc.output;
        toolResultBlocks.push({
          type: 'tool_result',
          tool_use_id: callId,
          content: serializeToolOutput(output),
          is_error:
            typeof tc.status === 'string' &&
            (tc.status.toLowerCase() === 'error' || tc.status.toLowerCase() === 'failed'),
        });
      }
    });

    const tokens = record.tokens;
    const rawInput =
      typeof tokens?.input === 'number' && Number.isFinite(tokens.input) ? tokens.input : 0;
    const cached =
      typeof tokens?.cached === 'number' && Number.isFinite(tokens.cached) ? tokens.cached : 0;
    const output =
      typeof tokens?.output === 'number' && Number.isFinite(tokens.output) ? tokens.output : 0;
    const thoughts =
      typeof tokens?.thoughts === 'number' && Number.isFinite(tokens.thoughts)
        ? tokens.thoughts
        : 0;
    const hasUsage =
      tokens !== undefined && (rawInput > 0 || output > 0 || cached > 0 || thoughts > 0);
    const model = record.model || context.defaultModel;

    const events: SessionEvent[] = [
      {
        type: 'assistant',
        providerMetadata: { providerId: 'gemini', source: 'gemini-cli' },
        timestamp,
        ...(context.sessionId ? { sessionId: context.sessionId } : {}),
        message: {
          role: 'assistant',
          ...(model ? { model } : {}),
          content: blocks.length > 0 ? blocks : text,
          ...(hasUsage
            ? {
                usage: {
                  // Gemini CLI reports `input` inclusive of `cached`; subtract so Sidekick's
                  // additive-cache consumers don't double-count cache reads.
                  input_tokens: Math.max(0, rawInput - cached),
                  output_tokens: output + thoughts,
                  cache_read_input_tokens: cached,
                  cache_creation_input_tokens: 0,
                  ...(thoughts > 0 ? { reasoning_tokens: thoughts } : {}),
                },
              }
            : {}),
        },
      },
    ];

    if (toolResultBlocks.length > 0) {
      events.push({
        type: 'user',
        timestamp,
        ...(context.sessionId ? { sessionId: context.sessionId } : {}),
        message: {
          role: 'user',
          content: toolResultBlocks,
        },
      });
    }

    return events;
  }

  if (type === 'error' || type === 'warning' || type === 'info') {
    const text = extractGeminiContentText(record.content);
    return [
      {
        type: 'system',
        subtype: type,
        timestamp,
        ...(context.sessionId ? { sessionId: context.sessionId } : {}),
        ...(text ? { message: { role: 'assistant', content: text } } : {}),
      },
    ];
  }

  return [];
}

export interface GeminiSessionHeadInfo {
  sessionId?: string;
  projectHash?: string;
  startTime?: string;
  summary?: string;
  kind?: string;
  label?: string;
}

/** Read lightweight session metadata and label from either a `.jsonl` or `.json` recording. */
export function parseGeminiSessionHead(filePath: string): GeminiSessionHeadInfo {
  try {
    if (filePath.endsWith('.jsonl')) {
      const fd = fs.openSync(filePath, 'r');
      try {
        const buf = Buffer.alloc(64 * 1024);
        const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
        const text = buf.subarray(0, bytesRead).toString('utf8');
        const info: GeminiSessionHeadInfo = {};
        for (const line of text.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let parsed: unknown;
          try {
            parsed = JSON.parse(trimmed);
          } catch {
            continue;
          }
          if (!isRecord(parsed)) continue;
          if (!info.sessionId && typeof parsed.sessionId === 'string') {
            info.sessionId = parsed.sessionId;
          }
          if (!info.projectHash && typeof parsed.projectHash === 'string') {
            info.projectHash = parsed.projectHash;
          }
          if (!info.startTime && typeof parsed.startTime === 'string') {
            info.startTime = parsed.startTime;
          }
          if (!info.summary && typeof parsed.summary === 'string') {
            info.summary = parsed.summary;
          }
          if (!info.kind && typeof parsed.kind === 'string') {
            info.kind = parsed.kind;
          }
          if (!info.label && parsed.type === 'user') {
            const raw = extractGeminiContentText(
              (parsed as unknown as GeminiMessageRecord).content,
            );
            const cleaned = sessionLabelText(raw);
            if (cleaned) info.label = cleaned;
          }
          if (info.sessionId && info.label) break;
        }
        if (!info.label && info.summary) {
          info.label = sessionLabelText(info.summary) ?? info.summary.slice(0, 120);
        }
        return info;
      } finally {
        fs.closeSync(fd);
      }
    }

    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as GeminiConversationRecord;
    const info: GeminiSessionHeadInfo = {
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : undefined,
      projectHash: typeof parsed.projectHash === 'string' ? parsed.projectHash : undefined,
      startTime: typeof parsed.startTime === 'string' ? parsed.startTime : undefined,
      summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
      kind: typeof parsed.kind === 'string' ? parsed.kind : undefined,
    };
    if (Array.isArray(parsed.messages)) {
      for (const msg of parsed.messages) {
        if (msg?.type === 'user') {
          const cleaned = sessionLabelText(extractGeminiContentText(msg.content));
          if (cleaned) {
            info.label = cleaned;
            break;
          }
        }
      }
    }
    if (!info.label && info.summary) {
      info.label = sessionLabelText(info.summary) ?? info.summary.slice(0, 120);
    }
    return info;
  } catch {
    return {};
  }
}

interface GeminiJsonlResumeState {
  version: 1;
  sessionId?: string;
  continuity?: FileContinuityState;
}

/** Incremental byte-offset reader for Gemini CLI `.jsonl` session logs. */
export class GeminiJsonlReader implements SessionReader {
  private position = 0;
  private partialLine = '';
  private decoder = new StringDecoder('utf8');
  private continuity = new FileContinuity();
  private truncated = false;
  private resetInfo: SessionReaderReset | null = null;
  private drainEnd: number | null = null;
  private sessionId?: string;

  constructor(private readonly filePath: string) {}

  readNew(): SessionEvent[] {
    this.drainEnd = null;
    const { events } = this.readStep(Number.POSITIVE_INFINITY);
    return events;
  }

  readNewBounded(maxBytes: number): { events: SessionEvent[]; done: boolean } {
    const budget = boundedReadLimit(maxBytes);
    return this.readStep(budget);
  }

  private readStep(budget: number): { events: SessionEvent[]; done: boolean } {
    this.truncated = false;
    this.resetInfo = null;

    let fd: number;
    try {
      fd = fs.openSync(this.filePath, 'r');
    } catch (error) {
      if (isMissingFileError(error)) {
        this.drainEnd = null;
        return { events: [], done: true };
      }
      throw error;
    }

    try {
      const stat = fs.fstatSync(fd);
      const size = stat.size;
      const check = this.continuity.check(fd, stat, this.position);
      if (check) {
        this.resetInfo = { reason: check, previousPosition: this.position };
        this.truncated = true;
        this.position = 0;
        this.partialLine = '';
        this.decoder = new StringDecoder('utf8');
        this.drainEnd = null;
      }

      const targetEnd =
        budget === Number.POSITIVE_INFINITY
          ? size
          : this.drainEnd !== null
            ? Math.min(this.drainEnd, size)
            : (this.drainEnd = size);

      if (this.position >= targetEnd) {
        this.drainEnd = null;
        return { events: [], done: true };
      }

      const remaining = targetEnd - this.position;
      const toRead = Math.min(remaining, budget);
      const events: SessionEvent[] = [];
      let readSoFar = 0;
      const chunkBuf = Buffer.alloc(Math.min(READ_SLICE_BYTES, toRead));

      while (readSoFar < toRead) {
        const sliceLen = Math.min(chunkBuf.length, toRead - readSoFar);
        const bytesRead = fs.readSync(fd, chunkBuf, 0, sliceLen, this.position);
        if (bytesRead <= 0) break;
        this.position += bytesRead;
        readSoFar += bytesRead;
        const text = this.decoder.write(chunkBuf.subarray(0, bytesRead));
        const combined = this.partialLine + text;
        const lines = combined.split('\n');
        this.partialLine = lines.pop() ?? '';
        for (const line of lines) {
          this.processLine(line, events);
        }
      }

      this.continuity.adopt(stat);
      const done = this.position >= targetEnd;
      if (done) this.drainEnd = null;
      return { events, done };
    } finally {
      fs.closeSync(fd);
    }
  }

  private processLine(line: string, events: SessionEvent[]): void {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (!isRecord(parsed)) return;
    if (typeof parsed.sessionId === 'string' && !('type' in parsed)) {
      this.sessionId = (parsed as GeminiSessionMetadataRecord).sessionId;
      return;
    }
    if (typeof parsed.type === 'string') {
      events.push(
        ...extractGeminiMessageEvents(parsed as unknown as GeminiMessageRecord, {
          sessionId: this.sessionId,
        }),
      );
    }
  }

  readAll(): SessionEvent[] {
    this.reset();
    const events = this.readNew();
    if (this.partialLine.trim()) {
      this.processLine(this.partialLine, events);
      this.partialLine = '';
    }
    return events;
  }

  reset(): void {
    this.position = 0;
    this.partialLine = '';
    this.decoder = new StringDecoder('utf8');
    this.continuity.forget();
    this.truncated = false;
    this.resetInfo = null;
    this.drainEnd = null;
    this.sessionId = undefined;
  }

  exists(): boolean {
    return fs.existsSync(this.filePath);
  }

  flush(): void {
    const trailing = this.partialLine + this.decoder.end();
    this.partialLine = trailing;
    this.decoder = new StringDecoder('utf8');
  }

  getPosition(): number {
    return this.position;
  }

  seekTo(position: number): void {
    this.position = Math.max(0, position);
    this.partialLine = '';
    this.decoder = new StringDecoder('utf8');
    this.continuity.forget();
    this.drainEnd = null;
  }

  wasTruncated(): boolean {
    return this.truncated;
  }

  lastReset(): SessionReaderReset | null {
    return this.resetInfo;
  }

  getResumeState(): GeminiJsonlResumeState {
    const continuity = this.continuity.exportState();
    return {
      version: 1,
      ...(this.sessionId ? { sessionId: this.sessionId } : {}),
      ...(continuity ? { continuity } : {}),
    };
  }

  restoreResumeState(state: unknown): boolean {
    if (!isRecord(state) || state.version !== 1) return false;
    if (typeof state.sessionId === 'string') this.sessionId = state.sessionId;
    if (state.continuity && isRecord(state.continuity)) {
      this.continuity.importState(state.continuity);
    }
    return true;
  }
}

/** Reader for legacy single-JSON `session-*.json` Gemini CLI recordings. */
export class GeminiJsonReader implements SessionReader {
  private lastMessageCount = 0;
  private lastMtimeMs = 0;
  private lastSize = 0;
  private truncated = false;

  constructor(private readonly filePath: string) {}

  readNew(): SessionEvent[] {
    this.truncated = false;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(this.filePath);
    } catch {
      return [];
    }
    if (
      stat.mtimeMs === this.lastMtimeMs &&
      stat.size === this.lastSize &&
      this.lastMessageCount > 0
    ) {
      return [];
    }
    let parsed: GeminiConversationRecord;
    try {
      parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as GeminiConversationRecord;
    } catch {
      return [];
    }
    const messages = Array.isArray(parsed.messages) ? parsed.messages : [];
    if (messages.length < this.lastMessageCount) {
      this.truncated = true;
      this.lastMessageCount = 0;
    }
    const slice = messages.slice(this.lastMessageCount);
    this.lastMessageCount = messages.length;
    this.lastMtimeMs = stat.mtimeMs;
    this.lastSize = stat.size;
    const events: SessionEvent[] = [];
    for (const msg of slice) {
      events.push(...extractGeminiMessageEvents(msg, { sessionId: parsed.sessionId }));
    }
    return events;
  }

  readAll(): SessionEvent[] {
    this.reset();
    return this.readNew();
  }

  reset(): void {
    this.lastMessageCount = 0;
    this.lastMtimeMs = 0;
    this.lastSize = 0;
    this.truncated = false;
  }

  exists(): boolean {
    return fs.existsSync(this.filePath);
  }

  flush(): void {
    // No buffered state for whole-file JSON.
  }

  getPosition(): number {
    return this.lastMessageCount;
  }

  seekTo(position: number): void {
    this.lastMessageCount = Math.max(0, Math.floor(position));
  }

  wasTruncated(): boolean {
    return this.truncated;
  }
}

/** Create the right incremental reader for a Gemini CLI `.jsonl` or `.json` recording. */
export function createGeminiSessionReader(filePath: string): SessionReader {
  return filePath.endsWith('.jsonl')
    ? new GeminiJsonlReader(filePath)
    : new GeminiJsonReader(filePath);
}
