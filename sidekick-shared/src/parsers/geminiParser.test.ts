import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { extractNormalizedUsage } from '../usageNormalization';
import { GeminiProvider } from '../providers/gemini';

describe('GeminiParser & GeminiProvider', () => {
  let tmpDir: string;
  let geminiHome: string;
  let workspace: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidekick-gemini-sess-'));
    geminiHome = path.join(tmpDir, '.gemini');
    workspace = path.join(tmpDir, 'my-repo');
    fs.mkdirSync(workspace, { recursive: true });
    fs.mkdirSync(geminiHome, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('discovers and parses JSONL sessions with inclusive-cache token normalization and tool calls', () => {
    const realWs = fs.realpathSync(workspace);
    const hash = crypto.createHash('sha256').update(realWs).digest('hex');
    const chatsDir = path.join(geminiHome, 'tmp', hash, 'chats');
    fs.mkdirSync(chatsDir, { recursive: true });

    const sessionPath = path.join(chatsDir, 'session-2026-11-27-abc.jsonl');
    const lines = [
      JSON.stringify({
        sessionId: 'gem-sess-1',
        projectHash: hash,
        startTime: '2026-11-27T10:00:00.000Z',
        kind: 'main',
      }),
      JSON.stringify({
        id: 'm1',
        timestamp: '2026-11-27T10:00:01.000Z',
        type: 'user',
        content: 'Fix the failing test in src/app.ts',
      }),
      JSON.stringify({
        id: 'm2',
        timestamp: '2026-11-27T10:00:05.000Z',
        type: 'gemini',
        model: 'gemini-2.5-pro',
        content: 'Reading src/app.ts now.',
        thoughts: [{ subject: 'Plan', description: 'Inspect src/app.ts' }],
        toolCalls: [
          {
            id: 'tc-1',
            name: 'read_file',
            args: { path: '/repo/src/app.ts' },
            result: 'export const ok = true;',
            status: 'success',
          },
        ],
        tokens: { input: 1000, cached: 400, output: 120, thoughts: 80, total: 1200 },
      }),
    ];
    fs.writeFileSync(sessionPath, lines.join('\n') + '\n');

    const provider = new GeminiProvider({ geminiHome });
    const found = provider.findAllSessions(workspace);
    expect(found).toEqual([sessionPath]);
    expect(provider.getSessionId(sessionPath)).toBe('gem-sess-1');
    expect(provider.extractSessionLabel(sessionPath)).toBe('Fix the failing test in src/app.ts');

    const reader = provider.createReader(sessionPath);
    const events = reader.readAll();
    // user + assistant + synthetic tool_result user event
    expect(events).toHaveLength(3);
    const assistant = events[1];
    expect(assistant.type).toBe('assistant');
    expect(assistant.message?.usage).toMatchObject({
      input_tokens: 600,
      cache_read_input_tokens: 400,
      output_tokens: 200,
      reasoning_tokens: 80,
    });
    expect(extractNormalizedUsage(assistant)).toMatchObject({
      billableOutputTokens: 200,
      reasoningTokens: 80,
      totalTokens: 1200,
    });
    const toolUse = (assistant.message?.content as Array<{ type: string; name?: string }>).find(
      (b) => b.type === 'tool_use',
    );
    expect(toolUse?.name).toBe('Read');

    // Incremental read picks up appended message
    fs.appendFileSync(
      sessionPath,
      JSON.stringify({
        id: 'm3',
        timestamp: '2026-11-27T10:00:10.000Z',
        type: 'user',
        content: 'Thanks!',
      }) + '\n',
    );
    const next = reader.readNew();
    expect(next).toHaveLength(1);
    expect(next[0].type).toBe('user');
  });

  it('supports legacy single-JSON session files and projects.json slug mapping', () => {
    const realWs = fs.realpathSync(workspace);
    fs.writeFileSync(
      path.join(geminiHome, 'projects.json'),
      JSON.stringify({ projects: { [realWs]: 'my-repo-slug' } }),
    );
    const chatsDir = path.join(geminiHome, 'tmp', 'my-repo-slug', 'chats');
    fs.mkdirSync(chatsDir, { recursive: true });
    const sessionPath = path.join(chatsDir, 'session-legacy.json');
    fs.writeFileSync(
      sessionPath,
      JSON.stringify({
        sessionId: 'gem-legacy-1',
        messages: [
          { type: 'user', timestamp: '2026-11-27T11:00:00.000Z', content: 'Hello legacy' },
          {
            type: 'gemini',
            timestamp: '2026-11-27T11:00:02.000Z',
            model: 'gemini-2.5-flash',
            content: 'Hi there!',
            tokens: { input: 200, cached: 50, output: 30 },
          },
        ],
      }),
    );

    const provider = new GeminiProvider({ geminiHome });
    expect(provider.findActiveSession(workspace)).toBe(sessionPath);
    const events = provider.createReader(sessionPath).readAll();
    expect(events).toHaveLength(2);
    expect(events[1].message?.usage?.input_tokens).toBe(150);
  });
});
