import * as fs from 'fs';
import * as path from 'path';
import * as z from 'zod';
import { getConfigDir } from './paths';
import { atomicWriteJsonSync } from './writers/atomic';
import { quotaStateFromClaudeUsagePayload } from './quota';
import { quotaFromCodexRateLimits, rateLimitsFromUsagePayload } from './codexQuota';
import { safeLabel, comparisonWindow, type ComparisonWindow } from './quotaComparison';
import { digest } from './quotaLogin';

const name = z.string().trim().min(1).max(160);
const config = z
  .object({
    label: name,
    kind: z.enum(['http', 'cliproxy']),
    url: z.string().url(),
    tokenEnv: z
      .string()
      .regex(/^SIDEKICK_QUOTA_[A-Z0-9_]+$/)
      .optional(),
  })
  .strict();
type Config = z.infer<typeof config>;
export interface ExternalQuota {
  label: string;
  checkedAt?: string;
  issue?: string;
  windows: ComparisonWindow[];
}
const httpResponse = z.object({
  version: z.literal(1),
  accounts: z
    .array(
      z.object({
        id: name,
        label: name,
        windows: z
          .array(
            z.object({
              id: name,
              label: name,
              kind: z.enum(['weekly', 'session', 'monthly', 'other']),
              usedPercent: z.number().min(0).max(100),
              resetsAt: z.string().datetime({ offset: true }).optional(),
            }),
          )
          .max(32),
      }),
    )
    .max(100),
});
const files = z.object({
  files: z
    .array(
      z.object({
        id: name,
        provider: name,
        email: name.optional(),
        disabled: z.boolean().optional(),
        auth_index: z.string(),
        id_token: z.object({ chatgpt_account_id: name.optional() }).nullish(),
      }),
    )
    .max(200),
});
async function request(url: URL, token?: string, body?: object): Promise<unknown> {
  if (
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    )
  )
    throw Error();
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
  });
  if (!response.ok || !response.body) throw Error();
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > 262144) throw Error();
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function queryQuotaSource(c: Config): Promise<ExternalQuota[]> {
  const url = new URL(c.url);
  const token = c.tokenEnv ? process.env[c.tokenEnv] : undefined;
  if ((c.tokenEnv || c.kind === 'cliproxy') && !token) throw Error();
  const now = Date.now(),
    checkedAt = new Date(now).toISOString();
  const label = safeLabel(c.label);
  if (c.kind === 'http') {
    const data = httpResponse.parse(await request(url, token));
    return data.accounts.map((a) => ({
      label: label + ' · ' + safeLabel(a.label),
      checkedAt,
      windows: a.windows.map((w) =>
        comparisonWindow(w.label, { utilization: w.usedPercent, resetsAt: w.resetsAt ?? '' }, now),
      ),
    }));
  }
  url.pathname = url.pathname.replace(/\/?$/, '/') + 'v0/management/';
  if (url.search || url.hash) throw Error();
  const data = files.parse(await request(new URL('auth-files', url), token));
  const rows: ExternalQuota[] = [];
  const deadline = Date.now() + 15000;
  for (const a of data.files
    .filter((a) => !a.disabled && ['claude', 'codex'].includes(a.provider))
    .slice(0, 20)) {
    if (Date.now() > deadline) {
      rows.push({ label, windows: [], issue: 'Source timed out' });
      break;
    }
    const codex = a.provider === 'codex';
    const row: ExternalQuota = {
      label:
        label +
        ' · ' +
        a.provider +
        ' ' +
        (rows.length + 1) +
        (a.email?.includes('@')
          ? ' · ' + safeLabel(a.email.slice(0, 1) + '…@' + a.email.split('@').pop())
          : ''),
      windows: [],
      checkedAt,
    };
    rows.push(row);
    try {
      const workspace = a.id_token?.chatgpt_account_id;
      const raw = await request(new URL('api-call', url), token, {
        auth_index: a.auth_index,
        method: 'GET',
        url: codex
          ? 'https://chatgpt.com/backend-api/wham/usage'
          : 'https://api.anthropic.com/api/oauth/usage',
        header: {
          Authorization: 'Bearer $TOKEN$',
          ...(codex
            ? workspace
              ? { 'ChatGPT-Account-ID': workspace }
              : {}
            : { 'anthropic-beta': 'oauth-2025-04-20' }),
        },
      });
      const result = z.object({ status_code: z.literal(200), body: z.string() }).parse(raw);
      const data = JSON.parse(result.body);
      const q = codex
        ? quotaFromCodexRateLimits(rateLimitsFromUsagePayload(data), 'api', checkedAt)
        : quotaStateFromClaudeUsagePayload(data);
      if (!q) throw Error();
      if (!q.fiveHour.absent)
        row.windows.push(comparisonWindow(q.fiveHourLabel ?? '5-Hour', q.fiveHour, now));
      if (!q.sevenDay.absent)
        row.windows.push(comparisonWindow(q.sevenDayLabel ?? 'Weekly', q.sevenDay, now));
      if (!row.windows.length) throw Error();
    } catch {
      row.issue = 'Provider reading unavailable';
    }
  }
  return rows;
}
export async function externalQuotas(refresh: boolean): Promise<ExternalQuota[]> {
  const dir = getConfigDir();
  const file = path.join(dir, 'quota-sources.json');
  if (!fs.existsSync(file)) return [];
  let sources: Config[];
  try {
    sources = z
      .array(config)
      .max(8)
      .parse(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return [{ label: 'External quota', windows: [], issue: 'Invalid quota-sources.json' }];
  }
  return (
    await Promise.all(
      sources.map(async (c) => {
        const cache = path.join(dir, 'quota-source-' + digest(c) + '.json');
        if (refresh)
          try {
            const result = await queryQuotaSource(c);
            atomicWriteJsonSync(cache, result);
            return result;
          } catch {
            /* keep last reading */
          }
        const issue = refresh ? 'Refresh failed' : 'Cached';
        try {
          const rows = JSON.parse(fs.readFileSync(cache, 'utf8')) as ExternalQuota[];
          return rows.map((r) => ({
            ...r,
            windows: r.windows.map((w) =>
              comparisonWindow(
                w.label,
                { utilization: w.used, resetsAt: w.resetsAt ?? '' },
                Date.now(),
                w.duration,
                w.scope,
              ),
            ),
            issue: r.issue ?? issue,
          }));
        } catch {
          return [
            { label: safeLabel(c.label), windows: [], issue: refresh ? issue : 'Refresh to check' },
          ];
        }
      }),
    )
  ).flat();
}
