import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getUtilizationColor, makeChalkBar, formatTimeUntil, quotaFailureText } from './quota';

describe('quotaFailureText', () => {
  it('separates the title from the message and puts the detail on its own line', () => {
    expect(
      quotaFailureText({
        title: 'Sign in required',
        message: 'No Claude Code credentials are available in this environment.',
        detail: 'Run `claude` to sign in, then retry quota refresh.',
      }),
    ).toBe(
      'Sign in required: No Claude Code credentials are available in this environment.\n  Run `claude` to sign in, then retry quota refresh.',
    );
    expect(quotaFailureText({ title: 'Offline' })).toBe('Offline');
  });
});
import chalk from 'chalk';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { CodexProvider, ResolveQuotaOptions } from 'sidekick-shared';

// ── getUtilizationColor ──

describe('getUtilizationColor', () => {
  it('returns green below 60%', () => {
    expect(getUtilizationColor(0)).toBe(chalk.green);
    expect(getUtilizationColor(59)).toBe(chalk.green);
  });

  it('returns yellow between 60-79%', () => {
    expect(getUtilizationColor(60)).toBe(chalk.yellow);
    expect(getUtilizationColor(79)).toBe(chalk.yellow);
  });

  it('returns red at 80% and above', () => {
    expect(getUtilizationColor(80)).toBe(chalk.red);
    expect(getUtilizationColor(100)).toBe(chalk.red);
  });
});

// ── makeChalkBar ──

describe('makeChalkBar', () => {
  beforeEach(() => {
    chalk.level = 0;
  });

  it('produces correct bar length', () => {
    const bar = makeChalkBar(50, 20);
    const filled = (bar.match(/█/g) || []).length;
    const empty = (bar.match(/░/g) || []).length;
    expect(filled).toBe(10);
    expect(empty).toBe(10);
  });

  it('handles 0%', () => {
    const bar = makeChalkBar(0, 10);
    expect((bar.match(/█/g) || []).length).toBe(0);
    expect((bar.match(/░/g) || []).length).toBe(10);
  });

  it('handles 100%', () => {
    const bar = makeChalkBar(100, 10);
    expect((bar.match(/█/g) || []).length).toBe(10);
    expect((bar.match(/░/g) || []).length).toBe(0);
  });

  it('clamps over-limit utilization to the available bar width', () => {
    const bar = makeChalkBar(150, 10);
    expect((bar.match(/█/g) || []).length).toBe(10);
    expect((bar.match(/░/g) || []).length).toBe(0);
  });
});

// ── formatTimeUntil ──

describe('formatTimeUntil', () => {
  it('returns empty string for empty input', () => {
    expect(formatTimeUntil('')).toBe('');
  });

  it('returns "now" for past timestamps', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(formatTimeUntil(past)).toBe('now');
  });

  it('formats hours and minutes', () => {
    // Add 30s buffer to avoid floor rounding at the boundary
    const future = new Date(Date.now() + 2 * 60 * 60_000 + 15 * 60_000 + 30_000).toISOString();
    expect(formatTimeUntil(future)).toBe('in 2h 15m');
  });

  it('formats days and hours (no minutes)', () => {
    const future = new Date(
      Date.now() + 4 * 24 * 60 * 60_000 + 6 * 60 * 60_000 + 30_000,
    ).toISOString();
    expect(formatTimeUntil(future)).toBe('in 4d 6h');
  });

  it('formats minutes only', () => {
    const future = new Date(Date.now() + 45 * 60_000 + 30_000).toISOString();
    expect(formatTimeUntil(future)).toBe('in 45m');
  });
});

// ── quotaAction ──

const {
  mockFetchOnce,
  mockResolveCodexQuota,
  mockResolveZaiQuota,
  mockResolveGeminiQuota,
  mockResolveAntigravityQuota,
  mockHasGeminiOauthCredentials,
  mockIsAntigravityCliAvailable,
  mockIsAntigravityStatuslineConfigured,
  mockResolveProvider,
  mockFetchPeakHoursStatus,
  mockZaiRows,
  mockActiveCodexAccount,
} = vi.hoisted(() => ({
  mockFetchOnce: vi.fn(),
  mockResolveCodexQuota: vi.fn(),
  mockResolveZaiQuota: vi.fn(),
  mockResolveGeminiQuota: vi.fn(),
  mockResolveAntigravityQuota: vi.fn(),
  mockHasGeminiOauthCredentials: vi.fn(() => false),
  mockIsAntigravityCliAvailable: vi.fn(() => false),
  mockIsAntigravityStatuslineConfigured: vi.fn(() => false),
  mockResolveProvider: vi.fn(),
  mockFetchPeakHoursStatus: vi.fn(),
  mockZaiRows: vi.fn(() => []),
  mockActiveCodexAccount: vi.fn(),
}));

async function pureQuotaHelpers() {
  const actual = await vi.importActual<typeof import('sidekick-shared')>('sidekick-shared');
  return {
    extraQuotaRows: actual.extraQuotaRows,
    formatExtraUsageSpendLimit: actual.formatExtraUsageSpendLimit,
    formatUsageCreditBalance: actual.formatUsageCreditBalance,
    quotaWindowApplies: actual.quotaWindowApplies,
    quotaWindowHasData: actual.quotaWindowHasData,
  };
}

vi.mock('sidekick-shared', async () => ({
  // Pure window helpers come from the real module so rendering is tested as shipped.
  ...(await pureQuotaHelpers()),
  CodexProvider: class {
    id = 'codex';
    dispose = vi.fn();
  },
  OpenCodeDatabase: class {
    isAvailable = () => true;
    open = () => true;
    getAssistantMessagesByProviderId = () => mockZaiRows();
  },
  ZAI_PROVIDER_IDS: ['zai', 'zai-coding-plan'],
  ZAI_TIER_BUDGETS: {
    lite: { fiveHour: 80, weekly: 400 },
    pro: { fiveHour: 400, weekly: 2000 },
    max: { fiveHour: 1600, weekly: 8000 },
  },
  accumulateZaiUsage: (turns: unknown[]) => ({
    fiveHourTurns: turns.length,
    weeklyTurns: turns.length,
    fiveHourTokens: 0,
    weeklyTokens: 0,
    fiveHourPrompts: turns.length / 17.5,
    weeklyPrompts: turns.length / 17.5,
    fiveHourStartedAtMs: turns.length ? Date.now() - 60_000 : null,
    weeklyStartedAtMs: turns.length ? Date.now() - 60_000 : null,
  }),
  formatQuotaAge: (ageMs?: number) => {
    if (typeof ageMs !== 'number' || !Number.isFinite(ageMs) || ageMs < 0) return 'age unknown';
    const minutes = Math.floor(ageMs / 60_000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    return `${Math.floor(minutes / 60)}h ago`;
  },
  resolveActiveClaudeAccount: () => ({ source: 'none' }),
  resolveActiveGeminiAccount: () => ({ source: 'none' }),
  hasGeminiOauthCredentials: () => mockHasGeminiOauthCredentials(),
  isAntigravityCliAvailable: () => mockIsAntigravityCliAvailable(),
  isAntigravityStatuslineConfigured: () => mockIsAntigravityStatuslineConfigured(),
  ANTIGRAVITY_STATUSLINE_SETUP_HINT:
    'No Antigravity quota sample recorded yet. Add `"statusLine": { "type": "command", "command": "sidekick statusline", "stack_with_default": true }` to ~/.gemini/antigravity-cli/settings.json.',
  getActiveCodexAccount: () => mockActiveCodexAccount(),
  resolveActiveCodexAccount: () => {
    const account = mockActiveCodexAccount();
    return account
      ? {
          email: account.email,
          label: account.label,
          providerAccountId: account.providerAccountId,
          source: 'live',
        }
      : { source: 'none' };
  },
  getOpenCodeDataDir: () => '/tmp/opencode',
  inferZaiQuotaState: (_acc: unknown, tier: string) => ({
    fiveHour: { utilization: 5, resetsAt: '' },
    sevenDay: { utilization: 1, resetsAt: '' },
    available: true,
    providerId: 'zai',
    source: 'session',
    capturedAt: new Date().toISOString(),
    fiveHourLabel: '5-Hour',
    sevenDayLabel: 'Weekly',
    planType: tier,
  }),
  makeUnavailableZaiQuotaState: (error?: string) => ({
    fiveHour: { utilization: 0, resetsAt: '' },
    sevenDay: { utilization: 0, resetsAt: '' },
    available: false,
    error: error ?? 'unavailable',
    providerId: 'zai',
    source: 'session',
    capturedAt: new Date().toISOString(),
    stale: true,
    fiveHourLabel: '5-Hour',
    sevenDayLabel: 'Weekly',
    planType: 'auto',
  }),
  parseZaiQuotaError: (error: { code?: string | number; message?: string }) => {
    const code = String(error?.code ?? '');
    if (code === '1308' || code === '1310' || code === '1313' || code === '1309') {
      return { kind: 'exhausted', code, message: error?.message ?? '', resetsAt: undefined };
    }
    return null;
  },
  // The command goes through the shared resolver; route each provider to the
  // stub the assertions below already use.
  resolveQuota: (options: { providerId: string }) => {
    if (options.providerId === 'codex') return mockResolveCodexQuota(options);
    if (options.providerId === 'zai') return mockResolveZaiQuota(options);
    if (options.providerId === 'gemini') return mockResolveGeminiQuota(options);
    if (options.providerId === 'antigravity') return mockResolveAntigravityQuota(options);
    return mockFetchOnce(options);
  },
  resolveZaiTier: () => 'lite',
  rowsToZaiTurnsAndErrors: (rows: unknown[]) => ({ turns: rows, errors: [] }),
  fetchPeakHoursStatus: (...args: unknown[]) => mockFetchPeakHoursStatus(...args),
  createPeakHoursNotApplicableState: (providerId: string) => ({
    status: 'unknown',
    isPeak: false,
    sessionLimitSpeed: 'unknown',
    label: 'Claude peak hours not applicable',
    peakHoursDescription: '',
    nextChange: null,
    minutesUntilChange: null,
    note: `Claude peak hours apply only to Claude Code sessions, not ${providerId}.`,
    updatedAt: new Date().toISOString(),
    unavailable: true,
    notApplicable: true,
  }),
  isClaudeCodeSessionProvider: (providerId: string) => providerId === 'claude-code',
  describeQuotaFailure: (quota: {
    available?: boolean;
    error?: string;
    failureKind?: string;
    httpStatus?: number;
    providerId?: string;
    retryAfterMs?: number;
  }) => {
    if (!quota || quota.available || !quota.failureKind) return null;

    switch (quota.failureKind) {
      case 'auth':
        if (quota.error === 'No OAuth token available') {
          return {
            severity: 'error',
            title: 'Sign in required',
            message: 'No Claude Code credentials are available in this environment.',
            detail: 'Run `claude` to sign in, then retry quota refresh.',
          };
        }
        return {
          severity: 'error',
          title: 'Claude Code sign-in expired',
          message: 'The current Claude Code OAuth session was rejected.',
          detail: 'Sign in again to refresh subscription quota.',
        };
      case 'rate_limit':
        return {
          severity: 'warning',
          title: 'Quota API rate limited',
          message: quota.retryAfterMs === 45_000 ? 'Retry in 45s.' : 'Retry shortly.',
          detail:
            quota.httpStatus != null ? `Anthropic returned HTTP ${quota.httpStatus}.` : undefined,
        };
      case 'network':
        return {
          severity: 'warning',
          title: 'Quota API unreachable',
          message: 'Could not reach Anthropic from the current environment.',
          detail: 'Check connectivity, proxy, or firewall settings, then retry.',
        };
      case 'unknown':
        if (quota.providerId === 'antigravity') {
          return {
            severity: 'info',
            title: 'Antigravity quota not recorded yet',
            message:
              'Add `"statusLine": { "type": "command", "command": "sidekick statusline", "stack_with_default": true }` to ~/.gemini/antigravity-cli/settings.json.',
            detail:
              'Run an Antigravity prompt after configuring `statusLine` to record live quota.',
          };
        }
        return null;
      default:
        return null;
    }
  },
}));

vi.mock('../cli', () => ({
  resolveProvider: (...args: unknown[]) => mockResolveProvider(...args),
}));

describe('quotaAction', () => {
  let stdoutData: string;
  let stderrData: string;
  const originalExitCode = process.exitCode;

  const makeCmd = (json = false, localOpts: Record<string, unknown> = {}) =>
    ({
      parent: { opts: () => ({ json }) },
      opts: () => localOpts,
    }) as unknown as import('commander').Command;

  beforeEach(() => {
    stdoutData = '';
    stderrData = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      stdoutData += String(chunk);
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
      stderrData += String(chunk);
      return true;
    });
    process.exitCode = undefined;
    mockFetchOnce.mockReset();
    mockResolveCodexQuota.mockReset();
    mockResolveZaiQuota.mockReset();
    mockResolveGeminiQuota.mockReset().mockResolvedValue({
      runtimeProvider: 'gemini',
      providerId: 'gemini',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'No Gemini CLI OAuth credentials found',
      resolution: 'unavailable',
      freshness: 'unavailable',
      stale: false,
    });
    mockResolveAntigravityQuota.mockReset().mockResolvedValue({
      runtimeProvider: 'antigravity',
      providerId: 'antigravity',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'No Antigravity quota sample recorded yet.',
      resolution: 'unavailable',
      freshness: 'unavailable',
      stale: false,
    });
    mockHasGeminiOauthCredentials.mockReset().mockReturnValue(false);
    mockIsAntigravityCliAvailable.mockReset().mockReturnValue(false);
    mockIsAntigravityStatuslineConfigured.mockReset().mockReturnValue(false);
    mockResolveProvider.mockReset();
    mockFetchPeakHoursStatus.mockReset();
    mockZaiRows.mockReset();
    mockZaiRows.mockReturnValue([]);
    mockActiveCodexAccount.mockReset();
    mockActiveCodexAccount.mockReturnValue({
      id: 'codex-account',
      providerId: 'codex',
      addedAt: '2026-05-19T00:00:00Z',
      label: 'Work',
    });
    mockResolveProvider.mockReturnValue({ id: 'claude-code', dispose: () => {} });
    mockResolveZaiQuota.mockResolvedValue({
      runtimeProvider: 'zai',
      providerId: 'zai',
      fiveHour: { utilization: 1, resetsAt: '2026-06-25T15:47:00Z' },
      sevenDay: { utilization: 20, resetsAt: '2026-06-29T15:47:00Z' },
      available: true,
      source: 'api',
      fiveHourLabel: '5-Hour',
      sevenDayLabel: 'Weekly',
      planType: 'lite',
      limitName: 'z.ai Lite',
    });
    mockFetchPeakHoursStatus.mockResolvedValue({
      status: 'unknown',
      isPeak: false,
      sessionLimitSpeed: 'unknown',
      label: 'Peak-hours status unavailable',
      peakHoursDescription: '',
      nextChange: null,
      minutesUntilChange: null,
      note: '',
      updatedAt: new Date().toISOString(),
      unavailable: true,
    });
    chalk.level = 0;
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
  });

  it('prints formatted quota with projections on success', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 40, resetsAt: new Date(Date.now() + 2 * 3600_000).toISOString() },
      sevenDay: { utilization: 72, resetsAt: new Date(Date.now() + 4 * 86400_000).toISOString() },
      available: true,
      projectedFiveHour: 100,
      projectedSevenDay: 85,
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stdoutData).toContain('Subscription Quota');
    expect(stdoutData).toContain('5-Hour');
    expect(stdoutData).toContain('7-Day');
    expect(stdoutData).toContain('40%');
    expect(stdoutData).toContain('72%');
    // Projections shown with arrow
    expect(stdoutData).toContain('100%');
    expect(stdoutData).toContain('85%');
  });

  it('prints a plan without a five-hour limit: weekly row, extra meters, plan, and usage credits', async () => {
    const weeklyReset = new Date(Date.now() + 6 * 86400_000).toISOString();
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 0, resetsAt: '', absent: true },
      sevenDay: { utilization: 17, resetsAt: weeklyReset },
      available: true,
      projectedSevenDay: 136,
      planType: 'max',
      planLabel: 'Ultra',
      limits: [
        {
          kind: 'weekly_all',
          group: 'weekly',
          label: '7-Day',
          utilization: 17,
          resetsAt: weeklyReset,
        },
        {
          kind: 'weekly_scoped',
          group: 'weekly',
          label: '7-Day (Fable)',
          utilization: 4,
          resetsAt: weeklyReset,
          scopeModel: 'Fable',
          allowancePercentOfWeekly: 50,
        },
      ],
      extraUsage: {
        enabled: false,
        monthlyLimit: 20000,
        usedCredits: 0,
        utilization: 0,
        currency: 'USD',
        decimalPlaces: 2,
        disabledReason: 'out_of_credits',
      },
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stdoutData).toContain('Subscription Quota (plan: Ultra)');
    expect(stdoutData).not.toContain('5-Hour');
    expect(stdoutData).toMatch(/7-Day\s+█+░+\s+17%\s+136%/);
    expect(stdoutData).toMatch(/7-Day \(Fable\)\s+[█░]+\s+4%/);
    expect(stdoutData).toContain('no 5-hour limit on Ultra');
    expect(stdoutData).toContain('may use up to 50% of the weekly limit');
    // Without a known balance the spend limit is never shown as the credit amount.
    expect(stdoutData).toMatch(/Usage credits\s+off \(out of credits\)/);
    expect(stdoutData).toMatch(/Spend limit\s+\$0\.00 of \$200\.00 used this month/);
    expect(stdoutData).not.toContain('Extra usage');
    // Peak hours only drain a five-hour session limit, which this plan does not have.
    expect(stdoutData).not.toContain('Peak');
    // The headline weekly meter is not repeated as an extra row.
    expect(stdoutData.match(/7-Day\s+[█░]/g)).toHaveLength(1);
  });

  it('shows the usage-credit balance apart from the monthly spend limit', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 0, resetsAt: '', absent: true },
      sevenDay: { utilization: 95, resetsAt: new Date(Date.now() + 3 * 86400_000).toISOString() },
      available: true,
      planLabel: 'Ultra',
      extraUsage: {
        enabled: true,
        monthlyLimit: 4000,
        usedCredits: 0,
        utilization: null,
        currency: 'USD',
        decimalPlaces: 2,
        balance: 10000,
      },
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stdoutData).toMatch(/Usage credits\s+\$100\.00 available/);
    expect(stdoutData).toMatch(/Spend limit\s+\$0\.00 of \$40\.00 used this month/);
  });

  it('labels a weekly-only Codex plan by its window and hides the missing window', async () => {
    mockResolveProvider.mockReturnValue({ id: 'codex', dispose: () => {} });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: {
        utilization: 37,
        resetsAt: new Date(Date.now() + 5 * 86400_000).toISOString(),
        windowMs: 7 * 86400_000,
      },
      sevenDay: { utilization: 0, resetsAt: '', absent: true },
      available: true,
      source: 'api',
      resolution: 'api',
      fiveHourLabel: 'Weekly',
      sevenDayLabel: 'Secondary',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stdoutData).toMatch(/Weekly\s+[█░]+\s+37%/);
    expect(stdoutData).not.toContain('Secondary');
    expect(stdoutData).not.toContain('Primary');
  });

  it('outputs JSON when --json flag is set', async () => {
    const quota = {
      fiveHour: { utilization: 40, resetsAt: '2026-01-01T00:00:00Z' },
      sevenDay: { utilization: 72, resetsAt: '2026-01-05T00:00:00Z' },
      available: true,
    };
    mockFetchOnce.mockResolvedValue(quota);

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(true));

    const parsed = JSON.parse(stdoutData);
    expect(parsed.available).toBe(true);
    expect(parsed.fiveHour.utilization).toBe(40);
  });

  it('prints error and exits for no credentials', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'No OAuth token available',
      failureKind: 'auth',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stderrData).toContain('Sign in required');
    expect(stderrData).toContain('No Claude Code credentials are available');
    expect(process.exitCode).toBe(1);
  });

  it('outputs JSON even on error when --json is set', async () => {
    const quota = {
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'No OAuth token available',
      failureKind: 'auth',
    };
    mockFetchOnce.mockResolvedValue(quota);

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(true));

    const parsed = JSON.parse(stdoutData);
    expect(parsed.available).toBe(false);
    expect(parsed.error).toBe('No OAuth token available');
    expect(parsed.failureKind).toBe('auth');
    expect(process.exitCode).toBe(1);
  });

  it('prints an auth failure message when the API rejects the token', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'Sign in to Claude Code to view quota',
      failureKind: 'auth',
      httpStatus: 401,
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stderrData).toContain('Claude Code sign-in expired');
    expect(process.exitCode).toBe(1);
  });

  it('prints retry timing for rate-limited responses', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'API error: 429',
      failureKind: 'rate_limit',
      httpStatus: 429,
      retryAfterMs: 45_000,
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stderrData).toContain('Quota API rate limited');
    expect(stderrData).toContain('45s');
    expect(stderrData).toContain('Anthropic returned HTTP 429');
    expect(process.exitCode).toBe(1);
  });

  it('falls back to legacy error matching when failure metadata is absent', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'network-error',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stderrData).toContain('Could not reach the Anthropic API');
    expect(process.exitCode).toBe(1);
  });

  it('uses local-only Codex quota resolution by default', async () => {
    const provider = { id: 'codex', dispose: vi.fn() };
    mockResolveProvider.mockReturnValue(provider);
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 6, resetsAt: '2026-05-19T15:00:00Z' },
      sevenDay: { utilization: 1, resetsAt: '2026-05-26T15:00:00Z' },
      available: true,
      source: 'session',
      fiveHourLabel: 'Primary',
      sevenDayLabel: 'Secondary',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(mockResolveCodexQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        providerId: 'codex',
        codexProvider: provider,
        preferFresh: false,
      }),
    );
    expect(stdoutData).toContain('Rate Limits');
    expect(stdoutData).toContain('6%');
    expect(mockFetchPeakHoursStatus).not.toHaveBeenCalled();
    expect(provider.dispose).toHaveBeenCalledOnce();
  });

  it('prints Codex quota with projected column and deduplicated account detail', async () => {
    const provider = { id: 'codex', dispose: vi.fn() };
    mockResolveProvider.mockReturnValue(provider);
    mockActiveCodexAccount.mockReturnValue({
      id: 'codex-account',
      providerId: 'codex',
      addedAt: '2026-05-19T00:00:00Z',
      label: 'cal@contextful.com',
      email: 'cal@contextful.com',
    });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 7, resetsAt: new Date(Date.now() + 2 * 3600_000).toISOString() },
      sevenDay: { utilization: 30, resetsAt: new Date(Date.now() + 5 * 86400_000).toISOString() },
      available: true,
      source: 'session',
      fiveHourLabel: 'Primary',
      sevenDayLabel: 'Secondary',
      projectedFiveHour: 10,
      projectedSevenDay: 36,
      resetCredits: {
        availableCount: 2,
        totalEarnedCount: 3,
        source: 'api',
        capturedAt: '2026-07-02T12:00:00Z',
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

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stdoutData).not.toContain('Account: cal@contextful.com\n');
    expect(stdoutData).not.toContain('cal@contextful.com (cal@contextful.com)');
    expect(stdoutData).toContain('now');
    expect(stdoutData).toContain('projected');
    expect(stdoutData).toContain('resets');
    expect(stdoutData).toContain('Primary');
    expect(stdoutData).toContain('7%');
    expect(stdoutData).toContain('10%');
    expect(stdoutData).toContain('Secondary');
    expect(stdoutData).toContain('30%');
    expect(stdoutData).toContain('36%');
    expect(stdoutData).toContain('Reset Credits');
    expect(stdoutData).toContain('2 available');
    expect(stdoutData).toContain('2026-07-26T23:06:33.770323Z');
    expect(stdoutData).toContain('2026-07-31T19:46:05.257719Z');
    expect(stdoutData).not.toContain('2026-07-20T23:06:33.770323Z');
  });

  it('uses explicit API Codex quota refresh with --refresh', async () => {
    const provider = { id: 'codex', dispose: vi.fn() };
    mockResolveProvider.mockReturnValue(provider);
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 21, resetsAt: '2026-05-19T15:00:00Z' },
      sevenDay: { utilization: 4, resetsAt: '2026-05-26T15:00:00Z' },
      available: true,
      source: 'api',
      fiveHourLabel: 'Primary',
      sevenDayLabel: 'Secondary',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { refresh: true }));

    expect(mockResolveCodexQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        providerId: 'codex',
        codexProvider: provider,
        preferFresh: false,
      }),
    );
    expect(stdoutData).toContain('Rate Limits');
    expect(stdoutData).toContain('21%');
    expect(provider.dispose).toHaveBeenCalledOnce();
  });

  it('fetches live Codex quota while other providers may reuse fresh samples in --all', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 13, resetsAt: new Date(Date.now() + 3 * 3600_000).toISOString() },
      sevenDay: { utilization: 48, resetsAt: new Date(Date.now() + 3 * 86400_000).toISOString() },
      available: true,
    });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 17, resetsAt: '2026-05-19T15:00:00Z' },
      sevenDay: { utilization: 3, resetsAt: '2026-05-26T15:00:00Z' },
      available: true,
      source: 'api',
      fiveHourLabel: 'Primary',
      sevenDayLabel: 'Secondary',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { all: true }));

    // All one-shot Codex queries ask the API first, including the aggregate view.
    expect(mockFetchOnce).toHaveBeenCalledWith({ providerId: 'claude-code', preferFresh: true });
    expect(mockResolveCodexQuota).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'codex', preferFresh: false }),
    );
    expect(mockResolveZaiQuota).toHaveBeenCalledWith({ providerId: 'zai', preferFresh: true });
    expect(stdoutData).toContain('Codex');
    expect(stdoutData).toContain('17%');
  });

  it.each([
    { name: 'automatic provider', opts: {}, json: false, cached: false, creditsStatus: 200 },
    {
      name: 'explicit provider',
      opts: { provider: 'codex' },
      json: false,
      cached: false,
      creditsStatus: 200,
    },
    { name: 'aggregate', opts: { all: true }, json: false, cached: false, creditsStatus: 200 },
    { name: 'refresh', opts: { refresh: true }, json: false, cached: true, creditsStatus: 200 },
    { name: 'fresh API snapshot', opts: {}, json: true, cached: true, creditsStatus: 200 },
    { name: 'aggregate JSON', opts: { all: true }, json: true, cached: true, creditsStatus: 200 },
    { name: 'reset-credit failure', opts: {}, json: true, cached: false, creditsStatus: 503 },
  ])(
    'returns live Codex data through the real resolver: $name',
    async ({ opts, json, cached, creditsStatus }) => {
      const shared = await vi.importActual<typeof import('sidekick-shared')>('sidekick-shared');
      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sidekick-quota-live-'));
      const now = new Date('2026-09-05T12:00:00Z');
      const capturedAt = '2026-09-05T11:00:00Z';
      const resetAt = Date.parse('2026-09-11T13:00:00Z') / 1000;
      const rollout = path.join(scratch, 'rollout-test.jsonl');
      const provider = { id: 'codex', findAllSessions: () => [rollout], dispose: vi.fn() };
      const writeSnapshot = vi.fn();
      const fetchImpl = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url.endsWith('/wham/usage')) {
          return Response.json({
            rate_limit: {
              primary_window: {
                used_percent: 48,
                limit_window_seconds: 604_800,
                reset_at: resetAt,
              },
            },
          });
        }
        if (url.endsWith('/wham/rate-limit-reset-credits')) {
          return Response.json(
            {
              available_count: 2,
              credits: [
                { status: 'available', title: 'Full reset', expires_at: '2026-10-04T01:54:21Z' },
                { status: 'available', title: 'Full reset', expires_at: '2026-10-05T04:18:29Z' },
              ],
            },
            { status: creditsStatus },
          );
        }
        throw new Error(`Unexpected request: ${url}`);
      });

      try {
        fs.writeFileSync(
          rollout,
          JSON.stringify({
            timestamp: capturedAt,
            type: 'event_msg',
            payload: {
              type: 'token_count',
              info: null,
              rate_limits: {
                limit_id: 'codex',
                primary: { used_percent: 30, window_minutes: 10_080, resets_at: resetAt },
              },
            },
          }) + '\n',
        );
        mockResolveProvider.mockReturnValue(provider);
        mockFetchOnce.mockResolvedValue({
          runtimeProvider: 'claude',
          providerId: 'claude-code',
          available: true,
          fiveHour: { utilization: 13, resetsAt: '2026-09-05T15:00:00Z' },
          sevenDay: { utilization: 26, resetsAt: '2026-09-11T13:00:00Z' },
        });
        mockResolveCodexQuota.mockImplementation((options: ResolveQuotaOptions<'codex'>) =>
          shared.resolveQuota({
            ...options,
            now,
            codexHome: scratch,
            codexAccessToken: 'test-token',
            fetchImpl,
            codexProvider: provider as unknown as CodexProvider,
            resolveCodexAccount: () => ({
              id: 'codex-account',
              providerId: 'codex',
              addedAt: capturedAt,
            }),
            readSnapshot: () =>
              cached
                ? {
                    fiveHour: { utilization: 30, resetsAt: new Date(resetAt * 1000).toISOString() },
                    sevenDay: { utilization: 0, resetsAt: '' },
                    available: true,
                    source: 'cache',
                    capturedSource: 'api',
                    freshness: 'fresh',
                    ageMs: 60_000,
                    capturedAt: '2026-09-05T11:59:00Z',
                  }
                : null,
            writeSnapshot,
          }),
        );

        const { quotaAction } = await import('./quota');
        await quotaAction({}, makeCmd(json, opts));

        if (json) {
          const output = JSON.parse(stdoutData);
          const quota = 'all' in opts ? output.codex : output;
          expect(quota).toMatchObject({
            available: true,
            source: 'api',
            resolution: 'api',
            fiveHour: { utilization: 48 },
          });
          if (creditsStatus === 200) expect(quota.resetCredits.availableCount).toBe(2);
          else expect(quota.resetCredits).toBeUndefined();
        } else {
          expect(stdoutData).toContain('48%');
          expect(stdoutData).toContain('Codex usage API');
          expect(stdoutData).toContain('2 available');
          expect(stdoutData).toContain('2026-10-04T01:54:21Z');
          expect(stdoutData).toContain('2026-10-05T04:18:29Z');
          expect(stdoutData).not.toContain('local session logs');
        }
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(writeSnapshot).toHaveBeenCalledExactlyOnceWith(
          'codex',
          'codex-account',
          expect.objectContaining({
            source: 'api',
            fiveHour: expect.objectContaining({ utilization: 48 }),
          }),
        );
        expect(provider.dispose).toHaveBeenCalledTimes('all' in opts ? 0 : 1);
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    },
  );

  it('prints the age and failed refresh reason for Codex session fallbacks', async () => {
    mockResolveProvider.mockReturnValue({ id: 'codex', dispose: vi.fn() });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      available: true,
      fiveHour: { utilization: 30, resetsAt: '2026-09-11T13:00:00Z' },
      sevenDay: { utilization: 0, resetsAt: '' },
      resolution: 'session',
      source: 'session',
      capturedAt: '2026-09-05T11:00:00Z',
      freshness: 'stale',
      ageMs: 3600_000,
      failure: {
        title: 'Quota API unreachable',
        message: 'Could not reach Codex from the current environment.',
      },
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stdoutData).toContain('local session logs from');
    expect(stdoutData).toContain('(1h ago)');
    expect(stdoutData).toContain('Refresh');
    expect(stdoutData).toContain('Could not reach Codex');
    expect(process.exitCode).toBeUndefined();
  });

  it('builds identical resolver options for the single-provider and --all views', async () => {
    const claude = {
      runtimeProvider: 'claude',
      providerId: 'claude-code',
      fiveHour: { utilization: 40, resetsAt: '2026-09-04T15:00:00Z' },
      sevenDay: { utilization: 72, resetsAt: '2026-09-08T09:00:00Z' },
      available: true,
      resolution: 'snapshot-fresh',
      source: 'cache',
      capturedSource: 'statusline',
      capturedAt: '2026-09-04T11:58:00Z',
      ageMs: 120_000,
      freshness: 'fresh',
    };
    mockFetchOnce.mockResolvedValue(claude);
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 17, resetsAt: '2026-05-19T15:00:00Z' },
      sevenDay: { utilization: 3, resetsAt: '2026-05-26T15:00:00Z' },
      available: true,
      resolution: 'session',
      source: 'session',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(true));
    const single = JSON.parse(stdoutData);
    const singleClaudeCall = mockFetchOnce.mock.calls.at(-1)?.[0];

    stdoutData = '';
    await quotaAction({}, makeCmd(true, { all: true }));
    const all = JSON.parse(stdoutData);

    expect(mockFetchOnce.mock.calls.at(-1)?.[0]).toEqual(singleClaudeCall);
    expect(all.claude).toEqual(single);
    expect(all.claude.resolution).toBe('snapshot-fresh');
    expect(all.codex.resolution).toBe('session');
  });

  it('prints the cached sample origin and age as the Source row', async () => {
    mockFetchOnce.mockResolvedValue({
      runtimeProvider: 'claude',
      providerId: 'claude-code',
      fiveHour: { utilization: 40, resetsAt: '2026-09-04T15:00:00Z' },
      sevenDay: { utilization: 72, resetsAt: '2026-09-08T09:00:00Z' },
      available: true,
      resolution: 'snapshot-aging',
      source: 'cache',
      capturedSource: 'statusline',
      capturedAt: '2026-09-04T11:30:00Z',
      ageMs: 30 * 60_000,
      freshness: 'aging',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd());

    expect(stdoutData).toContain('Source');
    expect(stdoutData).toContain('cached status-line sample from');
    expect(stdoutData).toContain('(30m ago)');
  });

  it('prints authoritative z.ai quota without estimated budget text', async () => {
    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { provider: 'zai' }));

    expect(mockResolveZaiQuota).toHaveBeenCalledOnce();
    expect(stdoutData).toContain('z.ai Coding Plan');
    expect(stdoutData).toContain('now');
    expect(stdoutData).toContain('projected');
    expect(stdoutData).toContain('resets');
    expect(stdoutData).toContain('1%');
    expect(stdoutData).toContain('20%');
    expect(stdoutData).not.toContain('estimated');
    expect(stdoutData).not.toContain('budgets:');
    expect(stdoutData).not.toContain('exposes no quota API');
  });

  it('prints projection placeholders when z.ai projection data is unavailable', async () => {
    mockResolveZaiQuota.mockResolvedValue({
      runtimeProvider: 'zai',
      providerId: 'zai',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 22, resetsAt: new Date(Date.now() + 2 * 86400_000).toISOString() },
      available: true,
      source: 'api',
      fiveHourLabel: '5-Hour',
      sevenDayLabel: 'Weekly',
      planType: 'pro',
      limitName: 'z.ai Pro',
      projectedSevenDay: 31,
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { provider: 'zai' }));

    expect(stdoutData).toContain('5-Hour');
    expect(stdoutData).toContain('—');
    expect(stdoutData).toContain('Weekly');
    expect(stdoutData).toContain('31%');
  });

  it('sets a failure exit code for unavailable Codex JSON quota', async () => {
    const provider = { id: 'codex', dispose: vi.fn() };
    mockResolveProvider.mockReturnValue(provider);
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'Codex unavailable',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(true));

    expect(JSON.parse(stdoutData).available).toBe(false);
    expect(process.exitCode).toBe(1);
  });

  it('sets a failure exit code for unavailable z.ai text quota', async () => {
    mockResolveZaiQuota.mockResolvedValue({
      runtimeProvider: 'zai',
      providerId: 'zai',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'z.ai unavailable',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { provider: 'zai' }));

    expect(stderrData).toContain('z.ai unavailable');
    expect(process.exitCode).toBe(1);
  });

  it('auto-routes OpenCode quota to authoritative z.ai quota when z.ai traffic is detected', async () => {
    const provider = { id: 'opencode', dispose: vi.fn() };
    mockResolveProvider.mockReturnValue(provider);
    mockZaiRows.mockReturnValue([{ providerId: 'zai-coding-plan' }]);

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { provider: 'opencode' }));

    expect(provider.dispose).toHaveBeenCalledOnce();
    expect(mockResolveZaiQuota).toHaveBeenCalledOnce();
    expect(stdoutData).toContain('z.ai Coding Plan');
    expect(stdoutData).toContain('20%');
  });

  it('outputs combined Claude and Codex quota with --all --json', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 40, resetsAt: '2026-01-01T00:00:00Z' },
      sevenDay: { utilization: 72, resetsAt: '2026-01-05T00:00:00Z' },
      available: true,
    });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 6, resetsAt: '2026-05-19T15:00:00Z' },
      sevenDay: { utilization: 1, resetsAt: '2026-05-26T15:00:00Z' },
      available: true,
      source: 'session',
      resetCredits: {
        availableCount: 1,
        source: 'api',
        capturedAt: '2026-07-02T12:00:00Z',
        credits: [
          {
            title: 'Full reset (Weekly + 5 hr)',
            status: 'available',
            resetType: 'codex_rate_limits',
            expiresAt: '2026-07-26T23:06:33.770323Z',
          },
        ],
      },
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(true, { all: true }));

    const parsed = JSON.parse(stdoutData);
    expect(parsed.claude.available).toBe(true);
    expect(parsed.claude.fiveHour.utilization).toBe(40);
    expect(parsed.codex.available).toBe(true);
    expect(parsed.codex.fiveHour.utilization).toBe(6);
    expect(parsed.codex.resetCredits.availableCount).toBe(1);
    expect(parsed.codex.resetCredits.credits[0].expiresAt).toBe('2026-07-26T23:06:33.770323Z');
    expect(parsed.zai.available).toBe(true);
    expect(parsed.zai.sevenDay.utilization).toBe(20);
    expect(mockResolveProvider).not.toHaveBeenCalled();
  });

  it('still prints Codex with --all when Claude quota is unavailable (text mode)', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'No OAuth token available',
      failureKind: 'auth',
    });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 6, resetsAt: '2026-05-19T15:00:00Z' },
      sevenDay: { utilization: 1, resetsAt: '2026-05-26T15:00:00Z' },
      available: true,
      source: 'session',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { all: true }));

    // Claude error surfaces, but must NOT abort the command…
    expect(stderrData).toContain('Sign in required');
    expect(process.exitCode).toBe(1);
    // …so Codex quota still renders.
    expect(stdoutData).toContain('Codex');
    expect(stdoutData).toContain('Rate Limits');
    expect(stdoutData).toContain('6%');
  });

  it('still prints Claude with --all when Codex quota is unavailable (text mode)', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 40, resetsAt: new Date(Date.now() + 2 * 3600_000).toISOString() },
      sevenDay: { utilization: 72, resetsAt: new Date(Date.now() + 4 * 86400_000).toISOString() },
      available: true,
    });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'Codex rate-limit data is unavailable.',
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { all: true }));

    expect(stdoutData).toContain('Subscription Quota');
    expect(stdoutData).toContain('40%');
    expect(stderrData).toContain('Codex rate-limit data is unavailable.');
    expect(process.exitCode).toBe(1);
  });

  it('prints Gemini CLI quota for --provider gemini', async () => {
    mockResolveGeminiQuota.mockResolvedValue({
      runtimeProvider: 'gemini',
      providerId: 'gemini',
      fiveHour: {
        utilization: 25,
        resetsAt: new Date(Date.now() + 6 * 3600_000).toISOString(),
        windowMs: 86_400_000,
      },
      sevenDay: {
        utilization: 10,
        resetsAt: new Date(Date.now() + 6 * 3600_000).toISOString(),
        windowMs: 86_400_000,
      },
      fiveHourLabel: 'Pro (24h)',
      sevenDayLabel: 'Flash (24h)',
      planLabel: 'Gemini Code Assist Standard',
      available: true,
      source: 'api',
      resolution: 'api',
      freshness: 'fresh',
      stale: false,
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { provider: 'gemini' }));

    expect(process.exitCode).toBeUndefined();
    expect(stdoutData).toContain('Gemini CLI Quota (plan: Gemini Code Assist Standard)');
    expect(stdoutData).toContain('Pro (24h)');
    expect(stdoutData).toContain('25%');
    expect(stdoutData).toContain('Flash (24h)');
    expect(stdoutData).toContain('10%');
    expect(stdoutData).toContain('Google Code Assist API');
  });

  it('prints Antigravity quota for --provider agy', async () => {
    mockResolveAntigravityQuota.mockResolvedValue({
      runtimeProvider: 'antigravity',
      providerId: 'antigravity',
      fiveHour: {
        utilization: 30,
        resetsAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
      },
      sevenDay: {
        utilization: 0,
        resetsAt: '',
        absent: true,
      },
      fiveHourLabel: '5-Hour',
      sevenDayLabel: 'Weekly',
      available: true,
      source: 'statusline',
      capturedSource: 'statusline',
      capturedAt: new Date().toISOString(),
      ageMs: 5_000,
      resolution: 'snapshot-fresh',
      freshness: 'fresh',
      stale: false,
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { provider: 'agy' }));

    expect(process.exitCode).toBeUndefined();
    expect(stdoutData).toContain('Antigravity Quota');
    expect(stdoutData).toContain('30%');
    expect(stdoutData).toContain('status-line sample');
  });

  it('prints informational setup guidance for --provider agy when no sample exists', async () => {
    mockResolveAntigravityQuota.mockResolvedValue({
      runtimeProvider: 'antigravity',
      providerId: 'antigravity',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '', absent: true },
      available: false,
      failureKind: 'unknown',
      error: 'No Antigravity quota sample recorded yet.',
      resolution: 'unavailable',
      freshness: 'unavailable',
      stale: false,
    });

    const { quotaAction } = await import('./quota');
    await quotaAction({}, makeCmd(false, { provider: 'agy' }));

    expect(process.exitCode).toBe(1);
    expect(stderrData).toContain('Antigravity quota not recorded yet');
    expect(stderrData).toContain('"stack_with_default": true');
    expect(stderrData).not.toContain('Unexpected quota response');
    expect(stderrData).not.toContain('not classified as retryable');
  });

  it('omits Antigravity from --all text output when statusLine is not configured and shows it when configured', async () => {
    mockFetchOnce.mockResolvedValue({
      fiveHour: { utilization: 40, resetsAt: new Date(Date.now() + 2 * 3600_000).toISOString() },
      sevenDay: { utilization: 72, resetsAt: new Date(Date.now() + 4 * 86400_000).toISOString() },
      available: true,
    });
    mockResolveCodexQuota.mockResolvedValue({
      runtimeProvider: 'codex',
      providerId: 'codex',
      fiveHour: { utilization: 6, resetsAt: '2026-05-19T15:00:00Z' },
      sevenDay: { utilization: 1, resetsAt: '2026-05-26T15:00:00Z' },
      available: true,
      source: 'session',
    });
    mockResolveAntigravityQuota.mockResolvedValue({
      runtimeProvider: 'antigravity',
      providerId: 'antigravity',
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '', absent: true },
      available: false,
      failureKind: 'unknown',
      error: 'No Antigravity quota sample recorded yet.',
      resolution: 'unavailable',
      freshness: 'unavailable',
      stale: false,
    });

    const { quotaAction } = await import('./quota');
    mockIsAntigravityStatuslineConfigured.mockReturnValue(false);
    await quotaAction({}, makeCmd(false, { all: true }));

    expect(process.exitCode).toBeUndefined();
    expect(stdoutData).not.toContain('Antigravity');
    expect(stderrData).not.toContain('Antigravity');

    stdoutData = '';
    stderrData = '';
    mockIsAntigravityStatuslineConfigured.mockReturnValue(true);
    await quotaAction({}, makeCmd(false, { all: true }));

    expect(process.exitCode).toBeUndefined();
    expect(stdoutData).toContain('Antigravity');
    expect(stderrData).toContain('Antigravity quota not recorded yet');
    expect(stderrData).not.toContain('Unexpected quota response');
  });
});
