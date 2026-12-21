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
    expect(line).toContain('5h (Gemini) 35%');
    expect(line).toContain('7d (Gemini) 20%');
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

  it('selects the Gemini pool for a named Orchestrator', () => {
    const payload = parseAntigravityStatuslinePayload(sampleJson)!;
    payload.model = { id: 'Orchestrator (Neon)' };
    // The competing short window comes first, so the model must break the tie.
    payload.quotaBuckets.unshift({ ...payload.quotaBuckets[0], id: '3p-5h' });
    expect(quotaFromAntigravityStatuslinePayload(payload)?.fiveHourLabel).toBe('5-Hour (Gemini)');
  });

  it('prefers active buckets over unused epoch-0 buckets and strips 1970 sentinel resets', () => {
    const now = new Date('2026-11-28T14:03:18.528Z');
    const realPayload = JSON.stringify({
      product: 'antigravity',
      model: { id: 'gemini-4-neon-high', display_name: 'Gemini 4 Neon (High)' },
      quota: {
        '3p-5h': { remaining_fraction: 1, reset_time: '1970-01-01T00:00:00.000Z' },
        '3p-weekly': { remaining_fraction: 1, reset_time: '1970-01-01T00:00:00.000Z' },
        'gemini-5h': { remaining_fraction: 0.969, reset_time: '2026-11-28T17:24:32.000Z' },
        'gemini-weekly': { remaining_fraction: 0.968, reset_time: '2026-12-05T02:57:42.000Z' },
      },
    });
    const parsed = parseAntigravityStatuslinePayload(realPayload)!;
    const quota = quotaFromAntigravityStatuslinePayload(parsed, { now })!;

    expect(quota.fiveHour.utilization).toBe(3.1);
    expect(quota.fiveHour.resetsAt).toBe('2026-11-28T17:24:32.000Z');
    expect(quota.fiveHourLabel).toBe('5-Hour (Gemini)');
    expect(quota.sevenDay.utilization).toBe(3.2);
    expect(quota.sevenDay.resetsAt).toBe('2026-12-05T02:57:42.000Z');
    expect(quota.sevenDayLabel).toBe('Weekly (Gemini)');
    expect(quota.limits).toHaveLength(2);
    expect(quota.limits?.[0]).toMatchObject({
      label: '5-Hour (Claude/GPT)',
      utilization: 0,
      resetsAt: '',
      scopeModel: '3p-5h',
    });
    expect(quota.limits?.[1]).toMatchObject({
      label: 'Weekly (Claude/GPT)',
      utilization: 0,
      resetsAt: '',
      scopeModel: '3p-weekly',
    });
  });
});
