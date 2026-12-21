import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordAntigravityConversationWorkspace } from '../antigravityPaths';
import { calculateNormalizedUsageCost, extractNormalizedUsage } from '../usageNormalization';
import { AntigravityProvider } from '../providers/antigravity';

describe('AntigravityParser & AntigravityProvider', () => {
  let tmpDir: string;
  let brainDir: string;
  let indexPath: string;
  let workspace: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidekick-agy-sess-'));
    brainDir = path.join(tmpDir, 'antigravity-cli', 'brain');
    indexPath = path.join(tmpDir, 'antigravity-workspaces.json');
    workspace = path.join(tmpDir, 'app');
    fs.mkdirSync(workspace, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('reads transcript.jsonl with additive token counts, unwrapped prompts, and tool results', () => {
    const convId = '1774972a-f6f0-44c3-9fc6-213c38d80069';
    const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const transcriptPath = path.join(logsDir, 'transcript.jsonl');

    const lines = [
      JSON.stringify({
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        status: 'DONE',
        created_at: '2026-11-28T03:19:30Z',
        content:
          '<USER_REQUEST>\nAdd Gemini support\n</USER_REQUEST>\n<ADDITIONAL_METADATA>...</ADDITIONAL_METADATA>',
      }),
      JSON.stringify({
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: '2026-11-28T03:19:31Z',
        model: 'gemini-4-neon-high',
        input_tokens: 9003,
        cache_read_tokens: 15106,
        output_tokens: 396,
        content: 'Inspecting files.',
        thinking: 'Checking package.json.',
        tool_calls: [
          {
            name: 'run_command',
            args: { CommandLine: '"npm test"', toolSummary: '"Run tests"' },
          },
        ],
      }),
      JSON.stringify({
        step_index: 2,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        created_at: '2026-11-28T03:19:35Z',
        content: 'Command exited with code 0.\nAll passed',
      }),
    ];
    fs.writeFileSync(transcriptPath, lines.join('\n') + '\n');
    recordAntigravityConversationWorkspace(convId, workspace, {
      transcriptPath,
      filePath: indexPath,
    });

    const provider = new AntigravityProvider({
      brainDirs: [brainDir],
      workspaceIndexPath: indexPath,
    });
    expect(provider.findAllSessions(workspace)).toEqual([transcriptPath]);
    expect(provider.getSessionId(transcriptPath)).toBe(convId);
    expect(provider.extractSessionLabel(transcriptPath)).toBe('Add Gemini support');

    const events = provider.createReader(transcriptPath).readAll();
    expect(events).toHaveLength(3);
    // Additive tokens preserved verbatim (not subtracted!)
    expect(events[1].message?.usage).toMatchObject({
      input_tokens: 9003,
      cache_read_input_tokens: 15106,
      output_tokens: 396,
    });
    const usage = extractNormalizedUsage(events[1])!;
    expect(usage.model).toBe('gemini-4-neon-high');
    expect(calculateNormalizedUsageCost({ usage }).costUsd).toBeCloseTo(
      (9003 * 3 + 15106 * 0.15 + 396 * 15) / 1_000_000,
      10,
    );
    const toolUse = (
      events[1].message?.content as Array<{
        type: string;
        name?: string;
        input?: Record<string, unknown>;
      }>
    ).find((b) => b.type === 'tool_use');
    expect(toolUse?.name).toBe('Bash');
    expect(toolUse?.input?.command).toBe('npm test');

    const toolResult = (
      events[2].message?.content as Array<{ type: string; is_error?: boolean }>
    )[0];
    expect(toolResult.type).toBe('tool_result');
    expect(toolResult.is_error).toBe(false);
  });
});
