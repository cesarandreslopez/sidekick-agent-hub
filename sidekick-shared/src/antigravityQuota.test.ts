import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ANTIGRAVITY_STATUSLINE_SETUP_HINT,
  isAntigravityStatuslineConfigured,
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
