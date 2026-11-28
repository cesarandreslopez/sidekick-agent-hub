import { describe, expect, it } from 'vitest';
import {
  isAntigravityStatuslineObject,
  parseAntigravityStatuslinePayload,
  quotaFromAntigravityStatuslinePayload,
} from './antigravityStatuslinePayload';
import { formatStatusline } from './formatter';

describe('antigravityStatuslinePayload', () => {
  const sampleJson = JSON.stringify({
    product: 'antigravity',
    cwd: '/Users/dev/project',
    conversation_id: 'conv-123',
    transcript_path:
      '/Users/dev/.gemini/antigravity-cli/brain/conv-123/.system_generated/logs/transcript.jsonl',
    model: { id: 'gemini-4-neon-high', display_name: 'Gemini 4 Neon (High)' },
    context_window: {
      total_input_tokens: 15000,
      total_output_tokens: 600,
      context_window_size: 1048576,
      used_percentage: 12.4,
      remaining_percentage: 87.6,
    },
    cost: { total_usd: 0.042 },
    quota: {
      'gemini-5h': {
        remaining_fraction: 0.65,
        reset_in_seconds: 3600,
      },
      'gemini-weekly': {
        remaining_fraction: 0.8,
        reset_time: '2026-12-03T00:00:00.000Z',
      },
      '3p-claude': {
        remaining_fraction: 0.5,
        reset_time: '2026-11-28T05:00:00.000Z',
      },
    },
  });

  it('detects and parses documented Antigravity statusLine JSON', () => {
    const parsed = parseAntigravityStatuslinePayload(sampleJson);
    expect(parsed).not.toBeNull();
    expect(parsed?.product).toBe('antigravity');
    expect(parsed?.conversationId).toBe('conv-123');
    expect(parsed?.cwd).toBe('/Users/dev/project');
    expect(parsed?.contextWindow?.usedPercentage).toBe(12.4);
    expect(parsed?.cost?.totalCostUsd).toBe(0.042);
    expect(parsed?.quotaBuckets).toHaveLength(3);
  });

  it('does not misidentify Claude Code payloads as Antigravity', () => {
    expect(
      isAntigravityStatuslineObject({
        session_id: 's1',
        rate_limits: { five_hour: { used_percentage: 10, resets_at: 1700000000 } },
      }),
    ).toBe(false);
  });

  it('projects Antigravity quota buckets onto QuotaState and formats statusline', () => {
    const now = new Date('2026-11-27T20:00:00.000Z');
    const parsed = parseAntigravityStatuslinePayload(sampleJson)!;
    const quota = quotaFromAntigravityStatuslinePayload(parsed, { now });

    expect(quota).not.toBeNull();
    expect(quota?.available).toBe(true);
    expect(quota?.providerId).toBe('antigravity');
    expect(quota?.source).toBe('statusline');
    expect(quota?.fiveHour.utilization).toBe(35);
    expect(quota?.fiveHour.resetsAt).toBe('2026-11-27T21:00:00.000Z');
    expect(quota?.sevenDay.utilization).toBe(20);
    expect(quota?.sevenDay.resetsAt).toBe('2026-12-03T00:00:00.000Z');
    expect(quota?.limits).toHaveLength(1);
    expect(quota?.limits?.[0].scopeModel).toBe('3p-claude');

    const line = formatStatusline({
      accounts: { ok: false, claude: { present: false }, codex: { present: false } },
      antigravityQuota: quota,
      antigravityLive: parsed,
      now,
    });
    expect(line).toContain('acct:agy');
    expect(line).toContain('35%');
    expect(line).toContain('ctx 12%');
    expect(line).toContain('$0.04');
  });

  it('extracts planLabel from plan_tier or nested account.plan_tier', () => {
    const fromTopLevel = parseAntigravityStatuslinePayload(
      JSON.stringify({
        product: 'antigravity',
        plan_tier: 'Google AI Ultra',
        quota: { default: { remaining_fraction: 0.9 } },
      }),
    );
    expect(fromTopLevel?.planLabel).toBe('Google AI Ultra');

    const fromAccount = parseAntigravityStatuslinePayload(
      JSON.stringify({
        product: 'antigravity',
        account: { plan_tier: 'Google AI Pro' },
        quota: { default: { remaining_fraction: 0.9 } },
      }),
    );
    expect(fromAccount?.planLabel).toBe('Google AI Pro');
  });
});
