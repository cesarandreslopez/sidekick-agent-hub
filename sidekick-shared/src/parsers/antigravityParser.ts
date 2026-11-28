/**
 * Parser and incremental reader for Antigravity (`agy` / IDE / App) `transcript.jsonl` files.
 *
 * `PLANNER_RESPONSE` steps carry additive `input_tokens` and `cache_read_tokens`
 * plus `output_tokens`, `thinking`, `content`, and `tool_calls`. Subsequent
 * `GENERIC` steps deliver tool results.
 */

import * as fs from 'fs';
import { StringDecoder } from 'string_decoder';
import { FileContinuity, type FileContinuityState } from '../fileContinuity';
import { sessionLabelText } from '../humanPrompt';
import { boundedReadLimit, isMissingFileError, READ_SLICE_BYTES } from '../providers/boundedReader';
import type { SessionReader, SessionReaderReset } from '../providers/types';
import type {
  AntigravityTranscriptStep,
  AntigravityTranscriptToolCall,
} from '../types/antigravity';
import type { SessionEvent } from '../types/sessionEvent';

const ANTIGRAVITY_TOOL_MAP: Record<string, string> = {
  read_file: 'Read',
  write_file: 'Write',
  edit_file: 'Edit',
  run_command: 'Bash',
  search_web: 'WebSearch',
  invoke_subagent: 'Agent',
  send_message: 'SendMessage',
  update_steps: 'TodoWrite',
  ask_question: 'AskUserQuestion',
  manage_task: 'TaskOutput',
  manage_subagents: 'Agent',
  schedule: 'CronCreate',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Unwrap `<USER_REQUEST>...</USER_REQUEST>` envelopes when present. */
export function extractAntigravityUserText(content: string | undefined): string {
  if (!content) return '';
  const match = content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
  if (match?.[1]) return match[1].trim();
  return content.trim();
}

/** `transcript.jsonl` stringifies individual arg values; unquote cleanly when safe. */
function unwrapArgValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return value;
    }
  }
  return value;
}

function normalizeAntigravityToolInput(
  call: AntigravityTranscriptToolCall,
): Record<string, unknown> {
  const rawArgs = isRecord(call.args) ? call.args : {};
  const mapped: Record<string, unknown> = { _sidekickRawToolName: call.name };
  for (const [k, v] of Object.entries(rawArgs)) {
    mapped[k] = unwrapArgValue(v);
  }
  if (typeof mapped.file_path !== 'string') {
    const altPath =
      typeof mapped.Path === 'string'
        ? mapped.Path
        : typeof mapped.path === 'string'
          ? mapped.path
          : undefined;
    if (altPath) mapped.file_path = altPath;
  }
  if (typeof mapped.command !== 'string') {
    const cmd =
      typeof mapped.CommandLine === 'string'
        ? mapped.CommandLine
        : typeof mapped.commandLine === 'string'
          ? mapped.commandLine
          : undefined;
    if (cmd) mapped.command = cmd;
  }
  if (typeof mapped.description !== 'string' && typeof mapped.toolSummary === 'string') {
    mapped.description = mapped.toolSummary;
  }
  if (typeof mapped.subagent_type !== 'string' && typeof mapped.TypeName === 'string') {
    mapped.subagent_type = mapped.TypeName;
  }
  return mapped;
}

function normalizeAntigravityToolName(rawName: string): string {
  const lower = rawName.trim().toLowerCase();
  return ANTIGRAVITY_TOOL_MAP[lower] ?? rawName;
}

function looksLikeCommandError(content: string | undefined): boolean {
  if (!content) return false;
  const match = content.match(/Command exited with code (\d+)/i);
  if (match?.[1] && Number(match[1]) !== 0) return true;
  return false;
}

export interface AntigravityStepContext {
  sessionId?: string;
  pendingToolCallIds: string[];
}

/** Convert one Antigravity `transcript.jsonl` step into canonical `SessionEvent`s. */
export function extractAntigravityStepEvents(
  step: AntigravityTranscriptStep,
  context: AntigravityStepContext,
): SessionEvent[] {
  const timestamp =
    typeof step.created_at === 'string' && step.created_at
      ? step.created_at
      : new Date().toISOString();
  const type = typeof step.type === 'string' ? step.type.toUpperCase() : '';
  const stepIndex = typeof step.step_index === 'number' ? step.step_index : 0;

  if (type === 'USER_INPUT') {
    context.pendingToolCallIds.length = 0;
    const text = extractAntigravityUserText(step.content);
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

  if (type === 'PLANNER_RESPONSE') {
    context.pendingToolCallIds.length = 0;
    const blocks: Array<Record<string, unknown>> = [];
    if (typeof step.thinking === 'string' && step.thinking.trim()) {
      blocks.push({ type: 'thinking', thinking: step.thinking.trim() });
    }
    if (typeof step.content === 'string' && step.content.trim()) {
      blocks.push({ type: 'text', text: step.content });
    }

    const calls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
    calls.forEach((tc, idx) => {
      if (!tc || typeof tc.name !== 'string' || !tc.name) return;
      const callId = tc.id || `agy-step-${stepIndex}-tc-${idx}`;
      context.pendingToolCallIds.push(callId);
      blocks.push({
        type: 'tool_use',
        id: callId,
        name: normalizeAntigravityToolName(tc.name),
        input: normalizeAntigravityToolInput(tc),
      });
    });

    const inputTokens =
      typeof step.input_tokens === 'number' && Number.isFinite(step.input_tokens)
        ? step.input_tokens
        : 0;
    const cacheReadTokens =
      typeof step.cache_read_tokens === 'number' && Number.isFinite(step.cache_read_tokens)
        ? step.cache_read_tokens
        : 0;
    const cacheWriteTokens =
      typeof step.cache_write_tokens === 'number' && Number.isFinite(step.cache_write_tokens)
        ? step.cache_write_tokens
        : 0;
    const outputTokens =
      typeof step.output_tokens === 'number' && Number.isFinite(step.output_tokens)
        ? step.output_tokens
        : 0;
    const hasUsage =
      inputTokens > 0 || cacheReadTokens > 0 || cacheWriteTokens > 0 || outputTokens > 0;

    return [
      {
        type: 'assistant',
        timestamp,
        ...(context.sessionId ? { sessionId: context.sessionId } : {}),
        message: {
          role: 'assistant',
          ...(typeof step.model === 'string' && step.model ? { model: step.model } : {}),
          content: blocks.length > 0 ? blocks : (step.content ?? ''),
          ...(hasUsage
            ? {
                usage: {
                  // Antigravity transcript reports disjoint/additive input_tokens & cache_read_tokens.
                  input_tokens: inputTokens,
                  output_tokens: outputTokens,
                  cache_read_input_tokens: cacheReadTokens,
                  cache_creation_input_tokens: cacheWriteTokens,
                },
              }
            : {}),
        },
      },
    ];
  }

  if (type === 'GENERIC' && context.pendingToolCallIds.length > 0) {
    const callId = context.pendingToolCallIds.shift()!;
    return [
      {
        type: 'user',
        timestamp,
        ...(context.sessionId ? { sessionId: context.sessionId } : {}),
        message: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: callId,
              content: step.content ?? '',
              is_error:
                step.status === 'ERROR' ||
                step.status === 'FAILED' ||
                looksLikeCommandError(step.content),
            },
          ],
        },
      },
    ];
  }

  return [];
}

export interface AntigravityTranscriptHeadInfo {
  label?: string;
  startTime?: string;
  model?: string;
  mentionedPaths: string[];
}

/** Read the head of an Antigravity `transcript.jsonl` to derive a label and workspace hints. */
export function parseAntigravityTranscriptHead(filePath: string): AntigravityTranscriptHeadInfo {
  const info: AntigravityTranscriptHeadInfo = { mentionedPaths: [] };
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(64 * 1024);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      const text = buf.subarray(0, bytesRead).toString('utf8');
      const seenPaths = new Set<string>();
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
        const step = parsed as AntigravityTranscriptStep;
        if (!info.startTime && typeof step.created_at === 'string') {
          info.startTime = step.created_at;
        }
        if (!info.model && typeof step.model === 'string') {
          info.model = step.model;
        }
        if (!info.label && step.type === 'USER_INPUT') {
          const userText = extractAntigravityUserText(step.content);
          const cleaned = sessionLabelText(userText);
          if (cleaned) info.label = cleaned;
        }
        if (Array.isArray(step.tool_calls)) {
          for (const tc of step.tool_calls) {
            const norm = normalizeAntigravityToolInput(tc);
            if (typeof norm.file_path === 'string' && norm.file_path.startsWith('/')) {
              seenPaths.add(norm.file_path);
            }
          }
        }
        if (info.label && seenPaths.size >= 3) break;
      }
      info.mentionedPaths = Array.from(seenPaths);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // Unreadable transcript.
  }
  return info;
}

interface AntigravityResumeState {
  version: 1;
  pendingToolCallIds: string[];
  continuity?: FileContinuityState;
}

/** Incremental byte-offset reader for Antigravity `transcript.jsonl` files. */
export class AntigravityJsonlReader implements SessionReader {
  private position = 0;
  private partialLine = '';
  private decoder = new StringDecoder('utf8');
  private continuity = new FileContinuity();
  private truncated = false;
  private resetInfo: SessionReaderReset | null = null;
  private drainEnd: number | null = null;
  private readonly context: AntigravityStepContext;

  constructor(
    private readonly filePath: string,
    sessionId?: string,
  ) {
    this.context = { sessionId, pendingToolCallIds: [] };
  }

  readNew(): SessionEvent[] {
    this.drainEnd = null;
    return this.readStep(Number.POSITIVE_INFINITY).events;
  }

  readNewBounded(maxBytes: number): { events: SessionEvent[]; done: boolean } {
    return this.readStep(boundedReadLimit(maxBytes));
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
        this.context.pendingToolCallIds.length = 0;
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
    events.push(...extractAntigravityStepEvents(parsed as AntigravityTranscriptStep, this.context));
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
    this.context.pendingToolCallIds.length = 0;
    this.truncated = false;
    this.resetInfo = null;
    this.drainEnd = null;
  }

  exists(): boolean {
    return fs.existsSync(this.filePath);
  }

  flush(): void {
    this.partialLine += this.decoder.end();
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

  getResumeState(): AntigravityResumeState {
    const continuity = this.continuity.exportState();
    return {
      version: 1,
      pendingToolCallIds: [...this.context.pendingToolCallIds],
      ...(continuity ? { continuity } : {}),
    };
  }

  restoreResumeState(state: unknown): boolean {
    if (!isRecord(state) || state.version !== 1) return false;
    if (Array.isArray(state.pendingToolCallIds)) {
      this.context.pendingToolCallIds = state.pendingToolCallIds.filter(
        (id): id is string => typeof id === 'string',
      );
    }
    if (state.continuity && isRecord(state.continuity)) {
      this.continuity.importState(state.continuity);
    }
    return true;
  }
}
