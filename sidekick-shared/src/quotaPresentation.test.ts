import { describe, expect, it } from 'vitest';
import { describeQuotaFailure } from './quotaPresentation';

describe('describeQuotaFailure', () => {
  it('returns null for available quota', () => {
    expect(
      describeQuotaFailure({
        fiveHour: { utilization: 10, resetsAt: '2026-03-12T14:00:00Z' },
        sevenDay: { utilization: 20, resetsAt: '2026-03-13T12:00:00Z' },
        available: true,
      }),
    ).toBeNull();
  });

  it('describes missing credentials as a non-retryable auth failure', () => {
    expect(
      describeQuotaFailure({
        fiveHour: { utilization: 0, resetsAt: '' },
        sevenDay: { utilization: 0, resetsAt: '' },
        available: false,
        error: 'No OAuth token available',
        failureKind: 'auth',
      }),
    ).toEqual({
      severity: 'error',
      title: 'Sign in required',
      message: 'No Claude Code credentials are available in this environment.',
      detail: 'Run `claude` to sign in, then retry quota refresh.',
      alertKey: 'auth:no-credentials',
      isRetryable: false,
    });
  });

  it('describes rejected auth tokens separately from missing credentials', () => {
    const descriptor = describeQuotaFailure({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'Sign in to Claude Code to view quota',
      failureKind: 'auth',
      httpStatus: 401,
    });

    expect(descriptor).toMatchObject({
      severity: 'error',
      title: 'Claude Code sign-in expired',
      alertKey: 'auth:401',
      isRetryable: false,
    });
  });

  it('formats retry-after data for rate limits without making the alert key unstable', () => {
    const first = describeQuotaFailure({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'API error: 429',
      failureKind: 'rate_limit',
      httpStatus: 429,
      retryAfterMs: 45_000,
    });
    const second = describeQuotaFailure({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      error: 'API error: 429',
      failureKind: 'rate_limit',
      httpStatus: 429,
      retryAfterMs: 10_000,
    });

    expect(first).toMatchObject({
      severity: 'warning',
      title: 'Quota API rate limited',
      message: 'Retry in 45s.',
      detail: 'Anthropic returned HTTP 429.',
      alertKey: 'rate_limit:429',
      isRetryable: true,
    });
    expect(second?.alertKey).toBe(first?.alertKey);
  });

  it('describes server failures as retryable warnings', () => {
    expect(
      describeQuotaFailure({
        fiveHour: { utilization: 0, resetsAt: '' },
        sevenDay: { utilization: 0, resetsAt: '' },
        available: false,
        error: 'API error: 503',
        failureKind: 'server',
        httpStatus: 503,
      }),
    ).toMatchObject({
      severity: 'warning',
      title: 'Quota API unavailable',
      alertKey: 'server:503',
      isRetryable: true,
    });
  });

  it('describes network failures as retryable warnings', () => {
    expect(
      describeQuotaFailure({
        fiveHour: { utilization: 0, resetsAt: '' },
        sevenDay: { utilization: 0, resetsAt: '' },
        available: false,
        error: 'Network error',
        failureKind: 'network',
      }),
    ).toMatchObject({
      severity: 'warning',
      title: 'Quota API unreachable',
      alertKey: 'network',
      isRetryable: true,
    });
  });

  it('describes unknown failures as non-retryable errors', () => {
    expect(
      describeQuotaFailure({
        fiveHour: { utilization: 0, resetsAt: '' },
        sevenDay: { utilization: 0, resetsAt: '' },
        available: false,
        error: 'API error: 403',
        failureKind: 'unknown',
        httpStatus: 403,
      }),
    ).toEqual({
      severity: 'error',
      title: 'Unexpected quota response',
      message: 'Anthropic returned HTTP 403.',
      detail: 'This failure is not classified as retryable.',
      alertKey: 'unknown:403',
      isRetryable: false,
    });
  });

  it.each([
    { failureKind: 'auth', title: 'Codex sign-in required' },
    { failureKind: 'auth', httpStatus: 401, title: 'Codex sign-in expired' },
    { failureKind: 'network', title: 'Quota API unreachable' },
    { failureKind: 'rate_limit', httpStatus: 429, title: 'Quota API rate limited' },
    { failureKind: 'server', httpStatus: 503, title: 'Quota API unavailable' },
    { failureKind: 'unknown', httpStatus: 418, title: 'Unexpected quota response' },
  ] as const)('names Codex in $failureKind failure details', ({ title, ...failure }) => {
    const descriptor = describeQuotaFailure({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '' },
      available: false,
      providerId: 'codex',
      ...failure,
    });

    expect(descriptor?.title).toBe(title);
    expect(JSON.stringify(descriptor)).toContain('Codex');
    expect(JSON.stringify(descriptor)).not.toMatch(/Claude|Anthropic/);
  });

  it('describes missing Antigravity samples as informational setup guidance', () => {
    const descriptor = describeQuotaFailure({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '', absent: true },
      available: false,
      providerId: 'antigravity',
      failureKind: 'unknown',
      error: 'No Antigravity quota sample recorded yet.',
    });

    expect(descriptor).toEqual({
      severity: 'info',
      title: 'Antigravity quota not recorded yet',
      message:
        'Add `"statusLine": { "type": "command", "command": "sidekick statusline", "stack_with_default": true }` to ~/.gemini/antigravity-cli/settings.json.',
      detail: 'Run an Antigravity prompt after configuring `statusLine` to record live quota.',
      alertKey: 'antigravity:no-sample',
      isRetryable: false,
    });
  });

  it('describes expired Antigravity samples as informational refresh guidance', () => {
    const descriptor = describeQuotaFailure({
      fiveHour: { utilization: 0, resetsAt: '' },
      sevenDay: { utilization: 0, resetsAt: '', absent: true },
      available: false,
      providerId: 'antigravity',
      failureKind: 'unknown',
      error: 'The last Antigravity quota sample has expired: every window has reset since.',
    });

    expect(descriptor).toEqual({
      severity: 'info',
      title: 'Antigravity quota sample expired',
      message: 'Every recorded window has reset since the last status-line sample.',
      detail: 'Run an Antigravity prompt so `sidekick statusline` records a fresh sample.',
      alertKey: 'antigravity:expired',
      isRetryable: false,
    });
  });
});
