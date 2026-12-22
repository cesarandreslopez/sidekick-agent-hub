import { safeLabel } from './quotaComparison';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { getConfigDir } from './paths';
import { invalidateAccountQuota } from './accountQuota';
import { withQuotaLogin, digest, type Login } from './quotaLogin';
import type { SavedAccountProfile } from './accountRegistry';
import { claudeOAuthHeaders, quotaStateFromClaudeUsagePayload } from './quota';
import { fetchCodexQuotaFromApi } from './codexQuota';
import { atomicWriteJsonSync } from './writers/atomic';

async function choices(login: Login) {
  const fetchImpl: typeof fetch = (url, init) => fetch(url, { ...init, redirect: 'error' });
  if (!login.active) throw Error('Only the active login can use a reset.');
  if (login.workspace) {
    const q = await fetchCodexQuotaFromApi({
      accountId: login.workspace,
      accessToken: login.token,
      fetchImpl,
    });
    return (
      q.resetCredits?.credits.filter(
        (c) =>
          c.id &&
          c.status.toLowerCase() === 'available' &&
          c.resetType === 'codex_rate_limits' &&
          Date.parse(c.expiresAt) > Date.now(),
      ) ?? []
    );
  }
  if (!login.org || !/^[0-9a-f-]{36}$/i.test(login.org))
    throw Error('Claude organization unavailable.');
  const res = await fetchImpl(
    'https://api.anthropic.com/api/oauth/usage?cedar_ember=1&skip_spend=1',
    { headers: claudeOAuthHeaders(login.token), signal: AbortSignal.timeout(10000) },
  );
  if (!res.ok) throw Error('Cannot verify reset grants.');
  return (
    quotaStateFromClaudeUsagePayload(await res.json()).resetCredits?.credits.filter(
      (c) => c.resetType !== 'reset',
    ) ?? []
  );
}

// A claim is bound to one provider credit and remaining count. Preserve the
// journal on an ambiguous outcome. Never replay a POST after a timeout.
export async function useQuotaReset(
  p: SavedAccountProfile,
  confirm: (options: string[]) => Promise<number>,
) {
  if (p.providerId === 'gemini') throw Error('No reset credits for Gemini CLI.');
  const login = withQuotaLogin(p, (l) => l);
  const credits = await choices(login);
  if (!credits.length) throw Error('No usable reset credit reported.');
  const index = await confirm(
    credits.map((c) =>
      [
        c.resetType,
        c.expiresAt ? 'expires ' + safeLabel(c.expiresAt) : '',
        c.remaining ? c.remaining + ' remaining' : '',
      ]
        .filter(Boolean)
        .join(' · '),
    ),
  );
  const credit = credits[index];
  if (!credit?.id) return 'Cancelled';
  const verified = await choices(login);
  if (
    !verified.some(
      (c) =>
        c.id === credit.id &&
        c.remaining === credit.remaining &&
        c.resetType === credit.resetType &&
        c.expiresAt === credit.expiresAt,
    )
  )
    throw Error('Credit changed. Review quota again.');
  const dir = path.join(getConfigDir(), 'quota-claims');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, digest(login.identity, credit.id, credit.remaining) + '.json');
  const requestId = randomUUID();
  const codex = !!login.workspace;
  const send = withQuotaLogin(
    p,
    () => {
      if (fs.existsSync(file)) throw Error('Claim already submitted. Check provider status.');
      invalidateAccountQuota(p);
      atomicWriteJsonSync(file, { requestId, at: new Date().toISOString() });
      return fetch(
        codex
          ? 'https://chatgpt.com/backend-api/wham/rate-limit-reset-credits/consume'
          : 'https://api.anthropic.com/api/organizations/' + login.org + '/reset_rate_limits',
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(20000),
          headers: login.workspace
            ? {
                Authorization: 'Bearer ' + login.token,
                'ChatGPT-Account-ID': login.workspace,
                'Content-Type': 'application/json',
                originator: 'Codex Desktop',
                'OAI-Product-Sku': 'CODEX',
              }
            : claudeOAuthHeaders(login.token),
          body: JSON.stringify(
            codex
              ? { credit_id: credit.id, redeem_request_id: requestId }
              : { grant_id: credit.id, request_id: requestId, program: 'cedar_ember' },
          ),
        },
      );
    },
    login,
  );
  try {
    const response = await send;
    if (response.ok) {
      const body = (await response.json()) as { code?: string; result?: string };
      const outcome = codex ? body.code : body.result;
      if (outcome === 'reset') return 'Reset confirmed. Refresh quota to see your new limits.';
      if (
        outcome &&
        [
          'not_limited',
          'nothing_to_reset',
          'cooldown',
          'ineligible',
          'no_credit',
          'unavailable',
        ].includes(outcome)
      ) {
        fs.rmSync(file, { force: true });
        return 'No reset applied (' + outcome + ').';
      }
      if (outcome === 'already_redeemed' || outcome === 'already_used')
        return 'Credit already used.';
    }
  } catch {
    /* No automatic retry or raw provider errors. */
  }
  throw Error('Reset outcome unknown. Check the provider before taking further action.');
}
