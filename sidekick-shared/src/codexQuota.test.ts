import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  fetchCodexQuotaFromApi,
  fetchCodexResetCreditsFromApi,
  quotaFromCodexRateLimits,
  readLatestCodexQuotaFromRollouts,
  resolveCodexQuota,
  resolveCodexQuotaFromLocalSources,
} from './codexQuota';
import type { CodexProvider } from './providers/codex';

let tmpDir: string;

function writeRollout(lines: unknown[]): string {
  const filePath = path.join(tmpDir, 'sessions', '2026', '05', '19', 'rollout-test.jsonl');
  writeRolloutAt(filePath, lines);
  return filePath;
}

function writeRolloutAt(filePath: string, lines: unknown[]): string {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, lines.map((line) => JSON.stringify(line)).join('\n') + '\n');
  return filePath;
}

function writeAuth(accessToken = 'codex-access-token', accountId = 'account-123'): string {
  const codexHome = path.join(tmpDir, '.codex');
  fs.mkdirSync(codexHome, { recursive: true });
  fs.writeFileSync(
    path.join(codexHome, 'auth.json'),
    JSON.stringify({
      auth_mode: 'chatgpt',
      tokens: { access_token: accessToken, account_id: accountId },
    }),
  );
  return codexHome;
}

describe('codexQuota', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidekick-codex-quota-test-'));
  });

  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('converts upstream rate-limit snapshots with nullable reset fields', () => {
    const quota = quotaFromCodexRateLimits(
      {
        limit_id: 'codex',
        primary: { used_percent: 12, window_minutes: 300, resets_at: null },
        secondary: { used_percent: 34, window_minutes: null, resets_at: 1_900_000_000 },
        plan_type: 'pro',
        rate_limit_reached_type: 'workspace_member_usage_limit_reached',
      },
      'session',
      '2026-05-19T12:00:00Z',
    );

    expect(quota).toMatchObject({
      available: true,
      source: 'session',
      capturedAt: '2026-05-19T12:00:00Z',
      fiveHour: { utilization: 12, resetsAt: '' },
      sevenDay: { utilization: 34, resetsAt: '2030-03-17T17:46:40.000Z' },
      fiveHourLabel: '5-Hour',
      sevenDayLabel: 'Secondary',
      planType: 'pro',
      rateLimitReachedType: 'workspace_member_usage_limit_reached',
    });
  });

  it('adds elapsed-window projections to Codex quota snapshots', () => {
    const quota = quotaFromCodexRateLimits(
      {
        limit_id: 'codex',
        primary: {
          used_percent: 40,
          window_minutes: 300,
          resets_at: Date.parse('2026-03-12T14:00:00Z') / 1000,
        },
        secondary: {
          used_percent: 70,
          window_minutes: 10_080,
          resets_at: Date.parse('2026-03-13T12:00:00Z') / 1000,
        },
      },
      'api',
      '2026-03-12T12:00:00Z',
    );

    expect(quota).toMatchObject({
      projectedFiveHour: 67,
      projectedSevenDay: 82,
    });
  });

  it('names a weekly-only plan by its window length and marks the missing window absent', () => {
    const quota = quotaFromCodexRateLimits(
      {
        limit_id: 'codex',
        primary: {
          used_percent: 37,
          window_minutes: 10_080,
          resets_at: Date.parse('2026-11-07T00:20:19Z') / 1000,
        },
        secondary: null,
      },
      'api',
      '2026-11-01T02:59:06Z',
    );

    expect(quota).toMatchObject({
      fiveHour: { utilization: 37, windowMs: 7 * 86_400_000 },
      sevenDay: { utilization: 0, resetsAt: '', absent: true },
      fiveHourLabel: 'Weekly',
      sevenDayLabel: 'Secondary',
    });
    // Projected over the real seven-day window: ~1.1 days elapsed, 37% used.
    expect(quota?.projectedFiveHour).toBe(200);
    expect(quota?.projectedSevenDay).toBeUndefined();
  });

  it('uses 5-hour and 7-day projection defaults when Codex window lengths are missing', () => {
    const quota = quotaFromCodexRateLimits(
      {
        limit_id: 'codex',
        primary: {
          used_percent: 40,
          window_minutes: null,
          resets_at: Date.parse('2026-03-12T14:00:00Z') / 1000,
        },
        secondary: {
          used_percent: 70,
          resets_at: Date.parse('2026-03-13T12:00:00Z') / 1000,
        },
      },
      'api',
      '2026-03-12T12:00:00Z',
    );

    expect(quota).toMatchObject({
      projectedFiveHour: 67,
      projectedSevenDay: 82,
    });
  });

  it('tails rollout files for the latest token_count rate_limits even when usage info is null', () => {
    const rollout = writeRollout([
      {
        timestamp: '2026-05-19T10:00:00Z',
        type: 'event_msg',
        payload: { type: 'token_count', info: null, rate_limits: null },
      },
      {
        timestamp: '2026-05-19T10:05:00Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: null,
          rate_limits: {
            limit_id: 'codex',
            primary: { used_percent: 6, window_minutes: 300, resets_at: 1_779_235_112 },
            secondary: { used_percent: 1, window_minutes: 10_080, resets_at: 1_779_821_912 },
            credits: { hasCredits: true, unlimited: false, balance: '10.00' },
          },
        },
      },
    ]);

    const quota = readLatestCodexQuotaFromRollouts([rollout]);

    expect(quota).toMatchObject({
      available: true,
      source: 'session',
      capturedAt: '2026-05-19T10:05:00Z',
      fiveHour: { utilization: 6 },
      sevenDay: { utilization: 1 },
      fiveHourLabel: '5-Hour',
      sevenDayLabel: 'Weekly',
      credits: { hasCredits: true, unlimited: false, balance: '10.00' },
    });
  });

  it('selects the newest quota snapshot from multiple rollout files', () => {
    const older = writeRolloutAt(
      path.join(tmpDir, 'sessions', '2026', '05', '19', 'rollout-old.jsonl'),
      [
        {
          timestamp: '2026-05-19T10:00:00Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: null,
            rate_limits: {
              primary: { used_percent: 8, window_minutes: 300, resets_at: 1_779_235_112 },
            },
          },
        },
      ],
    );
    const newer = writeRolloutAt(
      path.join(tmpDir, 'sessions', '2026', '05', '19', 'rollout-new.jsonl'),
      [
        {
          timestamp: '2026-05-19T10:15:00Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: null,
            rate_limits: {
              primary: { used_percent: 49, window_minutes: 300, resets_at: 1_779_236_012 },
              secondary: { used_percent: 44, window_minutes: 10_080, resets_at: 1_779_822_812 },
            },
          },
        },
      ],
    );

    const quota = readLatestCodexQuotaFromRollouts([older, newer]);

    expect(quota).toMatchObject({
      capturedAt: '2026-05-19T10:15:00Z',
      fiveHour: { utilization: 49 },
      sevenDay: { utilization: 44 },
    });
  });

  it('keeps the highest same-window utilization when Codex snapshots disagree', () => {
    const lowerNewer = writeRolloutAt(
      path.join(tmpDir, 'sessions', '2026', '05', '19', 'rollout-lower-newer.jsonl'),
      [
        {
          timestamp: '2026-05-19T10:15:00Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: null,
            rate_limits: {
              primary: { used_percent: 50, window_minutes: 300, resets_at: 1_779_236_012 },
              secondary: { used_percent: 44, window_minutes: 10_080, resets_at: 1_779_822_812 },
            },
          },
        },
      ],
    );
    const higherOlder = writeRolloutAt(
      path.join(tmpDir, 'sessions', '2026', '05', '19', 'rollout-higher-older.jsonl'),
      [
        {
          timestamp: '2026-05-19T10:10:00Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: null,
            rate_limits: {
              primary: { used_percent: 52, window_minutes: 300, resets_at: 1_779_236_012 },
              secondary: { used_percent: 45, window_minutes: 10_080, resets_at: 1_779_822_812 },
            },
          },
        },
      ],
    );

    const quota = readLatestCodexQuotaFromRollouts([lowerNewer, higherOlder]);

    expect(quota).toMatchObject({
      capturedAt: '2026-05-19T10:10:00Z',
      fiveHour: { utilization: 52 },
      sevenDay: { utilization: 45 },
    });
  });

  it('prefers the newest quota across workspace and account Codex sessions', () => {
    const workspaceRollout = writeRolloutAt(
      path.join(tmpDir, 'workspace-rollouts', 'rollout-workspace.jsonl'),
      [
        {
          timestamp: '2026-05-19T10:00:00Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: null,
            rate_limits: {
              primary: { used_percent: 8, window_minutes: 300, resets_at: 1_779_235_112 },
              secondary: { used_percent: 2, window_minutes: 10_080, resets_at: 1_779_821_912 },
            },
          },
        },
      ],
    );
    const codexHome = path.join(tmpDir, '.codex');
    writeRolloutAt(path.join(codexHome, 'sessions', '2026', '05', '19', 'rollout-account.jsonl'), [
      {
        timestamp: '2026-05-19T10:15:00Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: null,
          rate_limits: {
            primary: { used_percent: 49, window_minutes: 300, resets_at: 1_779_236_012 },
            secondary: { used_percent: 44, window_minutes: 10_080, resets_at: 1_779_822_812 },
          },
        },
      },
    ]);
    const provider = {
      findAllSessions: vi.fn(() => [workspaceRollout]),
      dispose: vi.fn(),
    } as unknown as CodexProvider;

    const writeSnapshot = vi.fn();
    const quota = resolveCodexQuotaFromLocalSources({
      provider,
      workspacePath: '/workspace',
      codexHome,
      writeSnapshot,
      activeAccount: { id: 'B', providerId: 'codex', label: 'B', addedAt: '2026-05-19T10:16:00Z' },
    });

    expect(writeSnapshot).not.toHaveBeenCalled();
    expect(quota?.accountLabel).toBeUndefined();
    expect(quota).toMatchObject({
      runtimeProvider: 'codex',
      available: true,
      source: 'session',
      capturedAt: '2026-05-19T10:15:00Z',
      fiveHour: { utilization: 49 },
      sevenDay: { utilization: 44 },
    });
  });

  it('prefers the aggregate codex family over a newer model-specific family at 0%', () => {
    // The aggregate plan quota: real usage, but its window resets sooner.
    const aggregate = writeRolloutAt(
      path.join(tmpDir, 'sessions', '2026', '05', '19', 'rollout-aggregate.jsonl'),
      [
        {
          timestamp: '2026-05-19T10:00:00Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: null,
            rate_limits: {
              limit_id: 'codex',
              primary: { used_percent: 17, window_minutes: 300, resets_at: 1_779_235_112 },
              secondary: { used_percent: 3, window_minutes: 10_080, resets_at: 1_779_821_912 },
            },
          },
        },
      ],
    );
    // A freshly-used per-model family: 0%, but its window resets later, so the
    // reset-window comparison would otherwise let it mask the plan quota.
    const modelSpecific = writeRolloutAt(
      path.join(tmpDir, 'sessions', '2026', '05', '19', 'rollout-bengalfox.jsonl'),
      [
        {
          timestamp: '2026-05-19T10:15:00Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: null,
            rate_limits: {
              limit_id: 'codex_bengalfox',
              primary: { used_percent: 0, window_minutes: 300, resets_at: 1_779_300_000 },
              secondary: { used_percent: 0, window_minutes: 10_080, resets_at: 1_779_900_000 },
            },
          },
        },
      ],
    );

    const quota = readLatestCodexQuotaFromRollouts([modelSpecific, aggregate]);

    expect(quota).toMatchObject({
      limitId: 'codex',
      fiveHour: { utilization: 17 },
      sevenDay: { utilization: 3 },
    });
  });

  it('falls back to a model-specific family when no aggregate sample exists', () => {
    const modelSpecific = writeRollout([
      {
        timestamp: '2026-05-19T10:15:00Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: null,
          rate_limits: {
            limit_id: 'codex_bengalfox',
            primary: { used_percent: 9, window_minutes: 300, resets_at: 1_779_300_000 },
            secondary: { used_percent: 2, window_minutes: 10_080, resets_at: 1_779_900_000 },
          },
        },
      },
    ]);

    const quota = readLatestCodexQuotaFromRollouts([modelSpecific]);

    expect(quota).toMatchObject({
      limitId: 'codex_bengalfox',
      fiveHour: { utilization: 9 },
      sevenDay: { utilization: 2 },
    });
  });

  it('returns the aggregate line even when a later model-specific line follows it in the same file', () => {
    const rollout = writeRollout([
      {
        timestamp: '2026-05-19T10:05:00Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: null,
          rate_limits: {
            limit_id: 'codex',
            primary: { used_percent: 15, window_minutes: 300, resets_at: 1_779_235_112 },
            secondary: { used_percent: 2, window_minutes: 10_080, resets_at: 1_779_821_912 },
          },
        },
      },
      // Trailing per-model event at 0% — must not become the file's selected hit.
      {
        timestamp: '2026-05-19T10:06:00Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: null,
          rate_limits: {
            limit_id: 'codex_bengalfox',
            primary: { used_percent: 0, window_minutes: 300, resets_at: 1_779_300_000 },
          },
        },
      },
    ]);

    const quota = readLatestCodexQuotaFromRollouts([rollout]);

    expect(quota).toMatchObject({
      limitId: 'codex',
      fiveHour: { utilization: 15 },
      sevenDay: { utilization: 2 },
    });
  });

  it('fetches Codex quota from the ChatGPT usage API with explicit auth', async () => {
    const codexHome = writeAuth('fresh-token');
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        plan_type: 'pro',
        rate_limit: {
          primary_window: {
            used_percent: 21,
            limit_window_seconds: 18_000,
            reset_at: 1_900_000_000,
          },
          secondary_window: {
            used_percent: 4,
            limit_window_seconds: 604_800,
            reset_at: 1_900_100_000,
          },
        },
      }),
    });

    const quota = await fetchCodexQuotaFromApi({
      codexHome,
      fetchImpl,
      capturedAt: '2026-05-19T12:00:00Z',
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://chatgpt.com/backend-api/wham/usage',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer fresh-token' }),
      }),
    );
    expect(quota).toMatchObject({
      available: true,
      providerId: 'codex',
      source: 'api',
      capturedAt: '2026-05-19T12:00:00Z',
      planType: 'pro',
      fiveHour: { utilization: 21, resetsAt: '2030-03-17T17:46:40.000Z' },
      sevenDay: { utilization: 4, resetsAt: '2030-03-18T21:33:20.000Z' },
    });
  });

  it('aborts hung usage API requests at the configured deadline', async () => {
    vi.useFakeTimers();
    const codexHome = writeAuth('fresh-token');
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });

    const pending = fetchCodexQuotaFromApi({ codexHome, fetchImpl, timeoutMs: 25 });
    await vi.advanceTimersByTimeAsync(25);

    await expect(pending).resolves.toMatchObject({
      available: false,
      failureKind: 'network',
    });
  });

  it('fetches available reset credits alongside Codex quota from the ChatGPT API', async () => {
    const codexHome = writeAuth('fresh-token', 'account-456');
    const fetchImpl = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/usage')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            rate_limit: {
              primary_window: {
                used_percent: 21,
                limit_window_seconds: 18_000,
                reset_at: 1_900_000_000,
              },
              secondary_window: {
                used_percent: 4,
                limit_window_seconds: 604_800,
                reset_at: 1_900_100_000,
              },
            },
          }),
        } as Response);
      }
      if (href.endsWith('/rate-limit-reset-credits')) {
        expect(init?.headers).toMatchObject({
          Authorization: 'Bearer fresh-token',
          'ChatGPT-Account-ID': 'account-456',
          originator: 'Codex Desktop',
          'OAI-Product-Sku': 'CODEX',
          Accept: 'application/json',
        });
        return Promise.resolve({
          ok: true,
          json: async () => ({
            available_count: 2,
            total_earned_count: 3,
            credits: [
              {
                title: 'Full reset (Weekly + 5 hr)',
                status: 'available',
                reset_type: 'codex_rate_limits',
                expires_at: '2026-07-26T23:06:33.770323Z',
                granted_at: '2026-06-26T23:06:33.770323Z',
              },
              {
                title: 'Full reset (Weekly + 5 hr)',
                status: 'used',
                reset_type: 'codex_rate_limits',
                expires_at: '2026-07-20T23:06:33.770323Z',
                granted_at: '2026-06-20T23:06:33.770323Z',
              },
              {
                title: 'Full reset (Weekly + 5 hr)',
                status: 'AVAILABLE',
                reset_type: 'codex_rate_limits',
                expires_at: '2026-07-31T19:46:05.257719Z',
                granted_at: '2026-07-01T19:46:05.257719Z',
              },
            ],
          }),
        } as Response);
      }
      throw new Error(`Unexpected URL ${href}`);
    });

    const quota = await fetchCodexQuotaFromApi({
      codexHome,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      capturedAt: '2026-05-19T12:00:00Z',
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(quota).toMatchObject({
      available: true,
      resetCredits: {
        availableCount: 2,
        totalEarnedCount: 3,
        source: 'api',
        capturedAt: '2026-05-19T12:00:00Z',
        credits: [
          {
            title: 'Full reset (Weekly + 5 hr)',
            status: 'available',
            resetType: 'codex_rate_limits',
            expiresAt: '2026-07-26T23:06:33.770323Z',
            grantedAt: '2026-06-26T23:06:33.770323Z',
          },
          {
            title: 'Full reset (Weekly + 5 hr)',
            status: 'used',
            resetType: 'codex_rate_limits',
            expiresAt: '2026-07-20T23:06:33.770323Z',
            grantedAt: '2026-06-20T23:06:33.770323Z',
          },
          {
            title: 'Full reset (Weekly + 5 hr)',
            status: 'AVAILABLE',
            resetType: 'codex_rate_limits',
            expiresAt: '2026-07-31T19:46:05.257719Z',
            grantedAt: '2026-07-01T19:46:05.257719Z',
          },
        ],
      },
    });
  });

  it('aborts hung reset-credit API requests at the configured deadline', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });

    const pending = fetchCodexResetCreditsFromApi({
      accessToken: 'fresh-token',
      fetchImpl,
      timeoutMs: 25,
    });
    await vi.advanceTimersByTimeAsync(25);

    await expect(pending).resolves.toBeUndefined();
  });

  it('keeps Codex quota available when reset-credit refresh fails', async () => {
    const codexHome = writeAuth('fresh-token');
    const fetchImpl = vi.fn((url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith('/usage')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            rate_limit: {
              primary_window: {
                used_percent: 21,
                limit_window_seconds: 18_000,
                reset_at: 1_900_000_000,
              },
            },
          }),
        } as Response);
      }
      if (href.endsWith('/rate-limit-reset-credits')) {
        return Promise.resolve({
          ok: false,
          status: 503,
          headers: { get: () => null },
        } as unknown as Response);
      }
      throw new Error(`Unexpected URL ${href}`);
    });

    const quota = await fetchCodexQuotaFromApi({
      codexHome,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(quota).toMatchObject({
      available: true,
      providerId: 'codex',
      source: 'api',
      fiveHour: { utilization: 21 },
    });
    expect(quota.resetCredits).toBeUndefined();
  });

  it('does not refresh from the API without ChatGPT auth', async () => {
    const codexHome = path.join(tmpDir, '.codex');
    fs.mkdirSync(codexHome, { recursive: true });
    fs.writeFileSync(
      path.join(codexHome, 'auth.json'),
      JSON.stringify({
        auth_mode: 'api_key',
        OPENAI_API_KEY: 'sk-test',
      }),
    );

    const quota = await fetchCodexQuotaFromApi({ codexHome, fetchImpl: vi.fn() });

    expect(quota).toMatchObject({
      available: false,
      failureKind: 'auth',
      source: 'api',
      error: 'Codex API refresh requires a ChatGPT login.',
    });
  });

  it('falls back to local rollout data when explicit API refresh fails', async () => {
    const rollout = writeRollout([
      {
        timestamp: '2026-05-19T10:05:00Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: null,
          rate_limits: {
            primary: { used_percent: 44, window_minutes: 300, resets_at: 1_900_000_000 },
          },
        },
      },
    ]);
    const provider = {
      findAllSessions: vi.fn(() => [rollout]),
      dispose: vi.fn(),
    } as unknown as CodexProvider;
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      headers: { get: () => null },
    });

    const quota = await resolveCodexQuota({
      source: 'api',
      provider,
      fetchImpl,
      accessToken: 'token',
      activeAccount: null,
      workspacePath: tmpDir,
      codexHome: path.join(tmpDir, '.codex-empty'),
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(quota).toMatchObject({
      runtimeProvider: 'codex',
      available: true,
      source: 'session',
      fiveHour: { utilization: 44 },
    });
  });
});
