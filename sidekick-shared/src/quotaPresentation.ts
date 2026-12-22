import type { QuotaState } from './quota';

export interface QuotaFailureDescriptor {
  severity: 'info' | 'warning' | 'error';
  title: string;
  message: string;
  detail?: string;
  alertKey: string;
  isRetryable: boolean;
}

function formatRetryAfter(ms: number): string {
  if (ms <= 0) return 'now';

  const totalSeconds = Math.ceil(ms / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 && days === 0) parts.push(`${minutes}m`);
  if (parts.length === 0) parts.push(`${seconds}s`);

  return parts.join(' ');
}

export function describeQuotaFailure(
  quota: QuotaState | null | undefined,
): QuotaFailureDescriptor | null {
  if (!quota || quota.available || !quota.failureKind) return null;

  const isCodex = quota.providerId === 'codex';
  const isGemini = quota.providerId === 'gemini';
  const isAntigravity = quota.providerId === 'antigravity';
  const isZai = quota.providerId === 'zai';
  const apiName = isCodex
    ? 'Codex'
    : isGemini
      ? 'Google Code Assist'
      : isAntigravity
        ? 'Antigravity'
        : isZai
          ? 'z.ai'
          : 'Anthropic';

  switch (quota.failureKind) {
    case 'auth':
      if (isCodex) {
        return {
          severity: 'error',
          title: quota.httpStatus ? 'Codex sign-in expired' : 'Codex sign-in required',
          message: quota.error ?? 'The current Codex login could not be used.',
          detail: 'Run `codex login` to sign in, then retry quota refresh.',
          alertKey: `auth:${quota.httpStatus ?? 'no-credentials'}`,
          isRetryable: false,
        };
      }
      if (isGemini) {
        return {
          severity: 'error',
          title: quota.httpStatus ? 'Gemini sign-in expired' : 'Gemini sign-in required',
          message: quota.error ?? 'No usable Gemini CLI OAuth login was found.',
          detail: 'Run `gemini` and sign in with Google, then retry quota refresh.',
          alertKey: `gemini:auth:${quota.httpStatus ?? 'no-credentials'}`,
          isRetryable: false,
        };
      }
      if (isAntigravity) {
        return {
          severity: 'error',
          title: 'Antigravity sign-in required',
          message: quota.error ?? 'Antigravity CLI is not signed in.',
          detail: 'Run `agy` and sign in with Google, then retry quota refresh.',
          alertKey: 'antigravity:auth',
          isRetryable: false,
        };
      }
      if (isZai) {
        return {
          severity: 'error',
          title: quota.httpStatus ? 'z.ai credentials rejected' : 'z.ai sign-in required',
          message: quota.error ?? 'No z.ai credentials are available in this environment.',
          detail:
            'Sign in to OpenCode with z.ai or set ANTHROPIC_BASE_URL and ANTHROPIC_AUTH_TOKEN.',
          alertKey: `zai:auth:${quota.httpStatus ?? 'no-credentials'}`,
          isRetryable: false,
        };
      }
      if (quota.error === 'No OAuth token available') {
        return {
          severity: 'error',
          title: 'Sign in required',
          message: 'No Claude Code credentials are available in this environment.',
          detail: 'Run `claude` to sign in, then retry quota refresh.',
          alertKey: 'auth:no-credentials',
          isRetryable: false,
        };
      }

      return {
        severity: 'error',
        title: 'Claude Code sign-in expired',
        message: 'The current Claude Code OAuth session was rejected.',
        detail: 'Sign in again to refresh subscription quota.',
        alertKey: `auth:${quota.httpStatus ?? 'unknown'}`,
        isRetryable: false,
      };

    case 'network':
      return {
        severity: 'warning',
        title: 'Quota API unreachable',
        message: `Could not reach ${apiName} from the current environment.`,
        detail: 'Check connectivity, proxy, or firewall settings, then retry.',
        alertKey: 'network',
        isRetryable: true,
      };

    case 'rate_limit':
      return {
        severity: 'warning',
        title: 'Quota API rate limited',
        message:
          quota.retryAfterMs != null
            ? `Retry in ${formatRetryAfter(quota.retryAfterMs)}.`
            : 'Retry shortly.',
        detail:
          quota.httpStatus != null ? `${apiName} returned HTTP ${quota.httpStatus}.` : undefined,
        alertKey: `rate_limit:${quota.httpStatus ?? 429}`,
        isRetryable: true,
      };

    case 'server':
      return {
        severity: 'warning',
        title: 'Quota API unavailable',
        message:
          quota.httpStatus != null
            ? `${apiName} returned HTTP ${quota.httpStatus}. Try again shortly.`
            : `${apiName} quota data is temporarily unavailable.`,
        alertKey: `server:${quota.httpStatus ?? 'unknown'}`,
        isRetryable: true,
      };

    case 'unknown':
      if (isAntigravity) {
        if (quota.error?.startsWith('Antigravity CLI'))
          return {
            severity: 'warning',
            title: 'Antigravity CLI failed',
            message: quota.error,
            alertKey: 'antigravity:cli',
            isRetryable: true,
          };
        const isExpired = Boolean(quota.error && /expired/i.test(quota.error));
        return {
          severity: 'info',
          title: isExpired
            ? 'Antigravity quota sample expired'
            : 'Antigravity quota not recorded yet',
          message: isExpired
            ? 'Every recorded window has reset since the last status-line sample.'
            : 'Add `"statusLine": { "type": "command", "command": "sidekick statusline", "stack_with_default": true }` to ~/.gemini/antigravity-cli/settings.json.',
          detail: isExpired
            ? 'Run an Antigravity prompt so `sidekick statusline` records a fresh sample.'
            : 'Run an Antigravity prompt after configuring `statusLine` to record live quota.',
          alertKey: isExpired ? 'antigravity:expired' : 'antigravity:no-sample',
          isRetryable: false,
        };
      }
      return {
        severity: 'error',
        title: 'Unexpected quota response',
        message:
          quota.httpStatus != null
            ? `${apiName} returned HTTP ${quota.httpStatus}.`
            : (quota.error ?? 'Quota data could not be retrieved.'),
        detail: 'This failure is not classified as retryable.',
        alertKey: `unknown:${quota.httpStatus ?? 'none'}`,
        isRetryable: false,
      };
  }
}
