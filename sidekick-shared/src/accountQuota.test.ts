import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { getAccountQuotaReport, profilesForQuota } from './accountQuota';
import { accountRow, poolCapacity } from './quotaComparison';
import { writeQuotaSnapshot } from './quotaSnapshots';
import { queryQuotaSource } from './quotaSources';
import { useQuotaReset } from './quotaReset';
import { getCodexProfileHome } from './codexPaths';
import { getGeminiProfileDotDir } from './geminiPaths';
import { getClaudeProfileHome } from './claudeProfiles';
import { quotaStateFromClaudeUsagePayload, type QuotaState } from './quota';
import type { SavedAccountProfile } from './accountRegistry';
let root: string;
vi.mock('./paths', async (orig) => ({
  ...(await orig<typeof import('./paths')>()),
  getConfigDir: () => root,
}));
const store = vi.hoisted(() => vi.fn());
vi.mock('./credentialIO', async (orig) => ({
  ...(await orig<typeof import('./credentialIO')>()),
  readClaudeCredentialStore: store,
}));
const jwt = (data: unknown) =>
  'test.' + Buffer.from(JSON.stringify(data)).toString('base64url') + '.test';
const email = 'abc@example.com';
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const profile = (id: string): SavedAccountProfile => ({
  providerId: 'codex',
  id,
  label: id,
  email,
  addedAt: '2026-01-01',
  metadata: { workspaceId: 'workspace-' + id },
});
const save = (file: string, data: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};
const registry = (accounts = [profile('A'), profile('B')]) =>
  save(path.join(root, 'accounts/accounts.json'), {
    version: 2,
    accounts,
    activeByProvider: { codex: 'A' },
  });
function auth(id: string) {
  const file = path.join(id === 'A' ? root : getCodexProfileHome(id), 'auth.json');
  save(file, {
    tokens: {
      access_token: 'private-' + id,
      account_id: 'workspace-' + id,
      id_token: jwt({ email }),
    },
  });
  return file;
}
const usage = {
  plan_type: 'plus',
  rate_limit: {
    primary_window: { used_percent: 25, limit_window_seconds: 18000, reset_at: 2000000000 },
  },
};
const credits = {
  available_count: 1,
  credits: [
    {
      id: 'grant',
      reset_type: 'codex_rate_limits',
      status: 'available',
      expires_at: '2099-01-01T00:00:00Z',
    },
  ],
};
const api = vi.fn(async (url: string, init: RequestInit) =>
  init.method === 'POST'
    ? Response.json({ code: 'reset' })
    : Response.json(url.endsWith('/usage') ? usage : credits),
);
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'quota-profile-'));
  vi.stubEnv('CODEX_HOME', root);
  vi.stubGlobal('fetch', api);
  api.mockClear();
  registry();
  auth('A');
  auth('B');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

it('reads snapshots without network or credential access, never counting legacy samples', async () => {
  writeQuotaSnapshot('codex', 'A', {
    available: true,
    source: 'api',
    fiveHour: { utilization: 10, resetsAt: '' },
    sevenDay: { utilization: 15, resetsAt: '' },
  });
  const report = await getAccountQuotaReport();
  expect(report.available).toBe(0);
  expect(report.accounts[0].issue).toMatch(/Unverified/);
  expect(api).not.toHaveBeenCalled();
});
it('isolates two workspaces with the same email, coalesces refreshes, and never modifies credentials', async () => {
  const file = auth('B');
  const before = fs.readFileSync(file);
  const [report] = await Promise.all([
    getAccountQuotaReport({ refresh: true }),
    getAccountQuotaReport({ refresh: true }),
  ]);
  expect(report.available).toBe(2);
  expect(report.pools[0].remaining).toBe(75);
  expect(api).toHaveBeenCalledTimes(4);
  for (const [, init] of api.mock.calls) {
    const h = new Headers(init.headers);
    expect(h.get('ChatGPT-Account-ID')).toBe('workspace-' + h.get('Authorization')?.slice(-1));
  }
  expect(fs.readFileSync(file)).toEqual(before);
  expect(JSON.stringify(report)).not.toContain('private-');
  writeQuotaSnapshot('codex', 'B', {
    source: 'session',
    available: true,
    fiveHour: { utilization: 99, resetsAt: '' },
    sevenDay: { utilization: 99, resetsAt: '' },
  });
  expect((await getAccountQuotaReport({ account: 'B' })).accounts[0].windows[0].used).toBe(25);
  expect(() => profilesForQuota({ account: email })).toThrow(/ambiguous/);
});
it('rejects a mismatched workspace and a profile changed during a read', async () => {
  const p = profile('B');
  registry([{ ...p, metadata: { workspaceId: 'wrong' } }]);
  expect((await getAccountQuotaReport({ refresh: true })).available).toBe(0);
  expect(api).not.toHaveBeenCalled();
  registry([p]);
  api.mockImplementationOnce(async () => {
    fs.unlinkSync(path.join(getCodexProfileHome('B'), 'auth.json'));
    return Response.json(usage);
  });
  const report = await getAccountQuotaReport({ refresh: true });
  expect(report.accounts[0].checkedAt).toBeUndefined();
});
it('does not retry a rate-limited profile during Retry-After', async () => {
  api.mockImplementationOnce(
    async () => new Response('', { status: 429, headers: { 'Retry-After': '120' } }),
  );
  const opts = { account: 'B', refresh: true };
  const report = await getAccountQuotaReport(opts);
  expect(Date.parse(report.accounts[0].retryAt!) - Date.now()).toBeGreaterThan(110000);
  await getAccountQuotaReport(opts);
  expect(api).toHaveBeenCalledOnce();
});
it('reads an inactive Claude profile without touching the live home or confusing reset grants with spending credits', async () => {
  const home = getClaudeProfileHome('work');
  registry([{ ...profile('work'), providerId: 'claude-code' }]);
  save(path.join(home, '.claude.json'), {
    oauthAccount: { emailAddress: email, accountUuid: 'work' },
  });
  store.mockReturnValue({ status: 'ok', blob: { claudeAiOauth: { accessToken: 'private-work' } } });
  api.mockImplementationOnce(async () =>
    Response.json({
      seven_day: { utilization: 11 },
      cedar_ember: {
        eligible: true,
        grants: [{ id: 'a', type: 'weekly', usable_now: true, resets_left: 2 }],
      },
    }),
  );
  const report = await getAccountQuotaReport({ refresh: true });
  expect(store).toHaveBeenCalledWith(home);
  expect(report.accounts[0].credits).toBe(2);
  expect(report.available).toBe(1);
});
it('does not refresh an expired Gemini login or fall back to another home', async () => {
  registry([{ ...profile('work'), providerId: 'gemini', providerAccountId: 'sub' }]);
  save(path.join(getGeminiProfileDotDir('work'), 'oauth_creds.json'), {
    access_token: 'private',
    refresh_token: 'secret',
    id_token: jwt({ email, sub: 'sub' }),
    expiry_date: 1,
  });
  const r = await getAccountQuotaReport({ refresh: true });
  expect(r.available).toBe(0);
  expect(api).not.toHaveBeenCalled();
});
it('counts blocked capacity at zero and expires only the elapsed window', () => {
  const q: QuotaState = {
    planType: 'plus',
    available: true,
    capturedAt: iso(0),
    fiveHour: { utilization: 10, resetsAt: iso(50000) },
    sevenDay: { utilization: 100, resetsAt: iso(60000) },
  };
  const a = { ...accountRow(profile('A'), true, q, Date.now()), identity: 'a' };
  const b = {
    ...accountRow(
      profile('B'),
      false,
      { ...q, sevenDay: { utilization: 0, resetsAt: iso(80000) } },
      Date.now(),
    ),
    identity: 'b',
  };
  expect(a.reopensAt).toBe(q.sevenDay.resetsAt);
  expect(poolCapacity([a, b, b])[0]).toMatchObject({ count: 2, remaining: 45 });
  const partial = accountRow(profile('B'), false, q, Date.now() + 55000);
  expect(partial.windows.map((w) => w.expired)).toEqual([true, false]);
});
it('applies a model allowance to its own model only', () => {
  const q = quotaStateFromClaudeUsagePayload({ seven_day: { utilization: 10 } });
  q.capturedAt = iso(0);
  q.limits = [
    {
      kind: 'weekly_scoped',
      group: 'weekly',
      label: 'Opus',
      scopeModel: 'Opus',
      utilization: 100,
      resetsAt: iso(60000),
    },
  ];
  expect(
    accountRow(
      { ...profile('a'), providerId: 'claude-code' },
      true,
      q,
      Date.now(),
      'claude-opus-5-6',
    ).status,
  ).toBe('limited');
  expect(
    accountRow({ ...profile('a'), providerId: 'claude-code' }, true, q, Date.now(), 'sonnet')
      .status,
  ).toBe('available');
});
it('requires explicit selection, checks the exact credit twice and prevents duplicate claims', async () => {
  const p = profile('A');
  expect(await useQuotaReset(p, async () => -1)).toBe('Cancelled');
  expect(await useQuotaReset(p, async () => 0)).toContain('confirmed');
  await expect(useQuotaReset(p, async () => 0)).rejects.toThrow(/already submitted/);
  const post = api.mock.calls.filter(([, init]) => init.method === 'POST');
  expect(post).toHaveLength(1);
  expect(JSON.parse(String(post[0][1].body)).credit_id).toBe('grant');
});
it('uses only confirmed Claude grants and keeps an unresolved claim on timeout', async () => {
  vi.stubEnv('CLAUDE_CONFIG_DIR', root);
  const p: SavedAccountProfile = { ...profile('work'), providerId: 'claude-code' };
  save(path.join(root, 'accounts/accounts.json'), {
    version: 2,
    accounts: [p],
    activeByProvider: { 'claude-code': 'work' },
  });
  save(path.join(root, '.claude.json'), {
    oauthAccount: {
      accountUuid: 'work',
      emailAddress: email,
      organizationUuid: '10000000-0000-4000-8000-000000000001',
    },
  });
  store.mockReturnValue({ status: 'ok', blob: { claudeAiOauth: { accessToken: 'private-work' } } });
  const grants = async () =>
    Response.json({
      cedar_ember: {
        eligible: true,
        grants: [{ id: 'a', usable_now: true, resets_left: 1, type: 'session' }],
      },
    });
  api
    .mockImplementationOnce(grants)
    .mockImplementationOnce(grants)
    .mockRejectedValueOnce(Error('timeout'));
  await expect(useQuotaReset(p, async () => 0)).rejects.toThrow(/outcome unknown/);
  expect(JSON.parse(String(api.mock.calls[2][1].body))).toMatchObject({
    grant_id: 'a',
    program: 'cedar_ember',
  });
  api.mockImplementationOnce(grants).mockImplementationOnce(grants);
  await expect(useQuotaReset(p, async () => 0)).rejects.toThrow(/already submitted/);
});
it('refuses a changed grant after confirmation', async () => {
  await expect(
    useQuotaReset(profile('A'), async () => {
      api
        .mockImplementationOnce(async () => Response.json(usage))
        .mockImplementationOnce(async () => Response.json({ credits: [] }));
      return 0;
    }),
  ).rejects.toThrow(/changed/);
  expect(api.mock.calls.every(([, init]) => init.method !== 'POST')).toBe(true);
});
it('requires secure endpoints and bounds HTTP window values', async () => {
  const config = { kind: 'http' as const, label: 'Demo', url: 'http://example.com' };
  await expect(queryQuotaSource(config)).rejects.toThrow();
  expect(api).not.toHaveBeenCalled();
  api.mockImplementationOnce(async () =>
    Response.json({
      version: 1,
      accounts: [
        {
          label: 'Test',
          id: 'test',
          windows: [{ id: 'w', label: 'Session', kind: 'session', usedPercent: 101 }],
        },
      ],
    }),
  );
  await expect(queryQuotaSource({ ...config, url: 'https://example.com' })).rejects.toThrow();
  expect(api.mock.calls[0][1].redirect).toBe('error');
});
it('queries only enabled CLIProxyAPI quota endpoints without passing login credentials', async () => {
  vi.stubEnv('SIDEKICK_QUOTA_DEMO', 'hub-key');
  api
    .mockImplementationOnce(async () =>
      Response.json({
        files: [
          { id: 'a', provider: 'codex', auth_index: 'a' },
          { id: 'b', provider: 'claude', auth_index: 'b', disabled: true },
        ],
      }),
    )
    .mockImplementationOnce(async () =>
      Response.json({ status_code: 200, body: JSON.stringify(usage) }),
    );
  const rows = await queryQuotaSource({
    kind: 'cliproxy',
    label: 'Demo',
    url: 'https://example.com',
    tokenEnv: 'SIDEKICK_QUOTA_DEMO',
  });
  expect(rows[0].windows[0].used).toBe(25);
  expect(api).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(api.mock.calls[1][1].body)).header.Authorization).toBe('Bearer $TOKEN$');
});
