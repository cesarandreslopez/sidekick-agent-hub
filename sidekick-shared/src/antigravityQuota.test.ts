import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANTIGRAVITY_STATUSLINE_SETUP_HINT,
  fetchAntigravityQuotaFromCli,
  isAntigravityStatuslineConfigured,
  parseAntigravityCliUsageJson,
  resolveAntigravityQuota,
} from './antigravityQuota';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidekick-agy-quota-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('isAntigravityStatuslineConfigured', () => {
  it('returns false when settings.json does not exist', () => {
    const dir = makeTempDir();
    expect(isAntigravityStatuslineConfigured({ SIDEKICK_ANTIGRAVITY_DIRS: dir })).toBe(false);
  });

  it('returns true when statusLine.command references sidekick', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        statusLine: {
          type: 'command',
          command: 'sidekick statusline',
          stack_with_default: true,
        },
      }),
    );
    expect(isAntigravityStatuslineConfigured({ SIDEKICK_ANTIGRAVITY_DIRS: dir })).toBe(true);
  });

  it('returns false when statusLine is disabled or points to another command', () => {
    const disabledDir = makeTempDir();
    fs.writeFileSync(
      path.join(disabledDir, 'settings.json'),
      JSON.stringify({
        statusLine: {
          type: 'command',
          command: 'sidekick statusline',
          enabled: false,
        },
      }),
    );
    expect(isAntigravityStatuslineConfigured({ SIDEKICK_ANTIGRAVITY_DIRS: disabledDir })).toBe(
      false,
    );

    const otherDir = makeTempDir();
    fs.writeFileSync(
      path.join(otherDir, 'settings.json'),
      JSON.stringify({
        statusLine: {
          type: 'command',
          command: 'my-custom-statusline',
        },
      }),
    );
    expect(isAntigravityStatuslineConfigured({ SIDEKICK_ANTIGRAVITY_DIRS: otherDir })).toBe(false);
  });

  it('returns false when settings.json contains invalid JSON', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'settings.json'), '{not-json');
    expect(isAntigravityStatuslineConfigured({ SIDEKICK_ANTIGRAVITY_DIRS: dir })).toBe(false);
  });
});

describe('resolveAntigravityQuota', () => {
  it('returns the updated setup hint when no snapshot exists', () => {
    const result = resolveAntigravityQuota({
      readSnapshot: () => null,
    });
    expect(result.available).toBe(false);
    expect(result.error).toBe(ANTIGRAVITY_STATUSLINE_SETUP_HINT);
    expect(result.error).toContain('"type": "command"');
    expect(result.error).toContain('"stack_with_default": true');
  });

  it('marks expired snapshots distinctly so presentation shows refresh guidance', () => {
    const now = new Date('2026-11-28T12:00:00.000Z');
    const result = resolveAntigravityQuota({
      now,
      readSnapshot: () => ({
        fiveHour: { utilization: 50, resetsAt: '2026-11-28T10:00:00.000Z' },
        sevenDay: { utilization: 0, resetsAt: '', absent: true },
        available: true,
        providerId: 'antigravity',
        source: 'statusline',
      }),
    });
    expect(result.available).toBe(false);
    expect(result.error).toContain('expired');
  });
});

describe('parseAntigravityCliUsageJson & fetchAntigravityQuotaFromCli', () => {
  const realUsageJson = JSON.stringify({
    conversation_id: '',
    status: 'SUCCESS',
    duration_seconds: 0,
    num_turns: 0,
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Gemini Models',
            buckets: [
              {
                id: 'gemini-weekly',
                name: 'Weekly Limit Remaining',
                window: 'weekly',
                remaining_fraction: 0.9597,
                reset_time: '2026-12-05T02:57:42Z',
              },
              {
                id: 'gemini-5h',
                name: 'Five Hour Limit Remaining',
                window: '5h',
                remaining_fraction: 0.9565,
                reset_time: '2026-11-28T17:24:32Z',
              },
            ],
          },
          {
            name: 'Claude and GPT models',
            buckets: [
              {
                id: '3p-weekly',
                name: 'Weekly Limit Remaining',
                window: 'weekly',
                remaining_fraction: 1,
                reset_time: '1970-01-01T00:00:00Z',
              },
              {
                id: '3p-5h',
                name: 'Five Hour Limit Remaining',
                window: '5h',
                remaining_fraction: 1,
                reset_time: '1970-01-01T00:00:00Z',
              },
            ],
          },
        ],
      },
    },
  });

  it('parses official agy -p /usage JSON with clear group labels and strips 1970 resets', () => {
    const now = new Date('2026-11-28T14:16:30.000Z');
    const quota = parseAntigravityCliUsageJson(realUsageJson, { now });

    expect(quota).not.toBeNull();
    expect(quota?.available).toBe(true);
    expect(quota?.source).toBe('api');
    expect(quota?.fiveHourLabel).toBe('5-Hour (Gemini)');
    expect(quota?.sevenDayLabel).toBe('Weekly (Gemini)');
    expect(quota?.fiveHour.utilization).toBe(4.3);
    expect(quota?.fiveHour.resetsAt).toBe('2026-11-28T17:24:32.000Z');
    expect(quota?.sevenDay.utilization).toBe(4);
    expect(quota?.sevenDay.resetsAt).toBe('2026-12-05T02:57:42.000Z');
    expect(quota?.limits).toHaveLength(2);
    expect(quota?.limits?.[0]).toMatchObject({
      label: '5-Hour (Claude/GPT)',
      utilization: 0,
      resetsAt: '',
      scopeModel: '3p-5h',
    });
    expect(quota?.limits?.[1]).toMatchObject({
      label: 'Weekly (Claude/GPT)',
      utilization: 0,
      resetsAt: '',
      scopeModel: '3p-weekly',
    });
  });

  it('uses legacy print mode only when the usage subcommand is unavailable', async () => {
    const execImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error('unknown command usage'))
      .mockResolvedValueOnce({ stdout: realUsageJson, stderr: '' });
    const quota = await fetchAntigravityQuotaFromCli({
      binaryPath: '/usr/local/bin/agy',
      execImpl,
    });
    expect(quota.available).toBe(true);
    expect(execImpl.mock.calls[1][1].slice(0, 2)).toEqual(['-p', '/usage']);
  });
  it('invokes agy with AGY_CLI_DISABLE_AUTO_UPDATE=true and classifies auth/network errors', async () => {
    const execImpl = vi.fn(async () => ({ stdout: realUsageJson, stderr: '' }));
    const live = await fetchAntigravityQuotaFromCli({
      binaryPath: '/usr/local/bin/agy',
      now: new Date('2026-11-28T14:16:30.000Z'),
      execImpl,
    });

    expect(live.available).toBe(true);
    expect(live.fiveHourLabel).toBe('5-Hour (Gemini)');
    expect(execImpl).toHaveBeenCalledWith(
      '/usr/local/bin/agy',
      ['usage', '--json'],
      expect.objectContaining({
        env: expect.objectContaining({ AGY_CLI_DISABLE_AUTO_UPDATE: 'true' }),
      }),
    );

    const authFailed = await fetchAntigravityQuotaFromCli({
      binaryPath: '/usr/local/bin/agy',
      execImpl: vi.fn(async () => {
        throw Object.assign(new Error('exit 1'), { stderr: 'Not logged in. Please sign in.' });
      }),
    });
    expect(authFailed.available).toBe(false);
    expect(authFailed.failureKind).toBe('auth');

    const timedOut = await fetchAntigravityQuotaFromCli({
      binaryPath: '/usr/local/bin/agy',
      execImpl: vi.fn(async () => {
        throw Object.assign(new Error('timed out'), { killed: true });
      }),
    });
    expect(timedOut.available).toBe(false);
    expect(timedOut.failureKind).toBe('network');
  });
});
