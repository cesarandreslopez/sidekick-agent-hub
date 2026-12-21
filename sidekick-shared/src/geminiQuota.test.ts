import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetGeminiOauthClientCache,
  discoverGeminiOauthClient,
  readGeminiAccessToken,
  readGeminiOauthCredentials,
} from './geminiCredentials';
import {
  fetchGeminiQuotaFromApi,
  GEMINI_DAILY_WINDOW_MS,
  geminiPlanLabel,
  quotaStateFromGeminiBuckets,
  resolveGeminiQuota,
} from './geminiQuota';
import { setConfigDir } from './paths';

function makeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('geminiPlanLabel', () => {
  it('maps Google Code Assist tier IDs to readable plan labels', () => {
    expect(geminiPlanLabel('g1-ultra-tier')).toBe('AI Ultra');
    expect(geminiPlanLabel('g1-pro-tier')).toBe('AI Pro');
    expect(geminiPlanLabel('standard-tier')).toBe('Code Assist Standard');
    expect(geminiPlanLabel('standard-tier', undefined, 'acme.com')).toBe('Workspace');
    expect(geminiPlanLabel('enterprise-tier')).toBe('Code Assist Enterprise');
    expect(geminiPlanLabel('free-tier')).toBe('Free');
    expect(geminiPlanLabel('legacy-tier')).toBe('Free');
  });
});

describe('quotaStateFromGeminiBuckets', () => {
  it('maps Pro and Flash buckets onto headline windows and preserves every model in limits[]', () => {
    const capturedAt = '2026-11-27T12:00:00.000Z';
    const state = quotaStateFromGeminiBuckets(
      {
        buckets: [
          {
            modelId: 'gemini-2.5-pro',
            remainingFraction: 0.6,
            resetTime: '2026-11-28T00:00:00.000Z',
          },
          {
            modelId: 'gemini-3-pro-preview',
            remainingFraction: 0.35,
            resetTime: '2026-11-27T20:00:00.000Z',
          },
          {
            modelId: 'gemini-2.5-flash',
            remainingFraction: 0.85,
            resetTime: '2026-11-28T00:00:00.000Z',
          },
        ],
      },
      { tierId: 'g1-pro-tier', capturedAt },
    );

    expect(state.available).toBe(true);
    expect(state.providerId).toBe('gemini');
    expect(state.planLabel).toBe('AI Pro');
    expect(state.planType).toBe('g1-pro-tier');
    expect(state.fiveHourLabel).toBe('Pro (24h)');
    expect(state.sevenDayLabel).toBe('Flash (24h)');
    expect(state.fiveHour.utilization).toBe(65);
    expect(state.fiveHour.windowMs).toBe(GEMINI_DAILY_WINDOW_MS);
    expect(state.sevenDay.utilization).toBe(15);
    expect(state.sevenDay.absent).toBeUndefined();
    expect(state.limits).toHaveLength(3);
    expect(state.limits?.map((r) => r.scopeModel)).toEqual([
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-3-pro-preview',
    ]);
  });

  it.each(['gemini-4-carbon', 'gemini-helium'])(
    'includes %s in the busiest Pro bucket',
    (modelId) => {
      const state = quotaStateFromGeminiBuckets({
        buckets: [
          { modelId: 'gemini-4-neon', remainingFraction: 0.8 },
          { modelId, remainingFraction: 0.1 },
        ],
      });
      expect(state.fiveHour.utilization).toBe(90);
    },
  );

  it('marks sevenDay absent when only Pro buckets exist', () => {
    const state = quotaStateFromGeminiBuckets(
      {
        buckets: [
          {
            modelId: 'gemini-4-argon',
            remainingFraction: 0.5,
            resetTime: '2026-11-28T00:00:00.000Z',
          },
        ],
      },
      { tierId: 'g1-ultra-tier', capturedAt: '2026-11-27T12:00:00.000Z' },
    );
    expect(state.available).toBe(true);
    expect(state.fiveHour.utilization).toBe(50);
    expect(state.sevenDay.absent).toBe(true);
    expect(state.planLabel).toBe('AI Ultra');
  });
});

describe('Gemini credentials, refresh & API fetcher', () => {
  let tmpDir: string;
  let geminiHome: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidekick-gemini-quota-'));
    geminiHome = path.join(tmpDir, '.gemini');
    fs.mkdirSync(geminiHome, { recursive: true });
    setConfigDir(path.join(tmpDir, 'sidekick-config'));
    _resetGeminiOauthClientCache();
  });

  afterEach(() => {
    setConfigDir(null);
    _resetGeminiOauthClientCache();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('reads oauth_creds.json, id_token claims, and google_accounts.json', () => {
    fs.writeFileSync(
      path.join(geminiHome, 'oauth_creds.json'),
      JSON.stringify({
        access_token: 'ya29.valid',
        refresh_token: '1//refresh',
        id_token: makeJwt({ email: 'alice@example.com', sub: 'sub-123', hd: 'example.com' }),
        expiry_date: Date.now() + 3_600_000,
      }),
    );
    fs.writeFileSync(
      path.join(geminiHome, 'google_accounts.json'),
      JSON.stringify({ active: 'alice@example.com' }),
    );

    const read = readGeminiOauthCredentials({ geminiHome, allowKeychain: false });
    expect(read.source).toBe('file');
    expect(read.identity.email).toBe('alice@example.com');
    expect(read.identity.subject).toBe('sub-123');
    expect(read.identity.hostedDomain).toBe('example.com');
    expect(read.identity.authMode).toBe('oauth-personal');
  });

  it('automatically refreshes an expired access token using env client credentials and persists it', async () => {
    const credsPath = path.join(geminiHome, 'oauth_creds.json');
    fs.writeFileSync(
      credsPath,
      JSON.stringify({
        access_token: 'ya29.expired',
        refresh_token: '1//refresh-xyz',
        expiry_date: Date.now() - 10_000,
      }),
    );

    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            access_token: 'ya29.refreshed',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    const result = await readGeminiAccessToken({
      geminiHome,
      allowKeychain: false,
      env: {
        GEMINI_OAUTH_CLIENT_ID: '12345.apps.googleusercontent.com',
        GEMINI_OAUTH_CLIENT_SECRET: 'GOCSPX-testsecretvalue123',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.accessToken).toBe('ya29.refreshed');
    expect(result.refreshed).toBe(true);
    const onDisk = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
    expect(onDisk.access_token).toBe('ya29.refreshed');
    expect(onDisk.refresh_token).toBe('1//refresh-xyz');
  });

  it('discovers OAuth client constants from a local gemini CLI installation', () => {
    const fakePkg = path.join(tmpDir, 'gemini-pkg');
    const binDir = path.join(fakePkg, 'bin');
    const oauthDir = path.join(
      fakePkg,
      'node_modules',
      '@google',
      'gemini-cli-core',
      'dist',
      'src',
      'code_assist',
    );
    fs.mkdirSync(binDir, { recursive: true });
    fs.mkdirSync(oauthDir, { recursive: true });
    const fakeBin = path.join(binDir, 'gemini');
    fs.writeFileSync(fakeBin, '#!/usr/bin/env node\n');
    fs.writeFileSync(
      path.join(oauthDir, 'oauth2.js'),
      `const OAUTH_CLIENT_ID = '99999-abc.apps.googleusercontent.com';\nconst OAUTH_CLIENT_SECRET = 'GOCSPX-localcliSecretValue99';\n`,
    );

    const client = discoverGeminiOauthClient({ env: {}, geminiBinaryPath: fakeBin });
    expect(client).toEqual({
      clientId: '99999-abc.apps.googleusercontent.com',
      clientSecret: 'GOCSPX-localcliSecretValue99',
      source: 'gemini-cli',
    });
  });

  it('fetches loadCodeAssist + retrieveUserQuota and caches snapshot via resolveGeminiQuota', async () => {
    fs.writeFileSync(
      path.join(geminiHome, 'oauth_creds.json'),
      JSON.stringify({
        access_token: 'ya29.live',
        refresh_token: '1//r',
        expiry_date: Date.now() + 3_600_000,
      }),
    );

    const futureReset = new Date(Date.now() + 12 * 3_600_000).toISOString();
    const fetchMock = vi.fn(async (url: string | URL) => {
      const target = String(url);
      if (target.includes('loadCodeAssist')) {
        return new Response(
          JSON.stringify({
            cloudaicompanionProject: 'proj-42',
            paidTier: { id: 'g1-pro-tier', name: 'Google AI Pro' },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          buckets: [
            {
              modelId: 'gemini-2.5-pro',
              remainingFraction: 0.72,
              resetTime: futureReset,
            },
            {
              modelId: 'gemini-2.5-flash',
              remainingFraction: 0.9,
              resetTime: futureReset,
            },
          ],
        }),
        { status: 200 },
      );
    });

    const resolved = await resolveGeminiQuota({
      geminiHome,
      allowKeychain: false,
      fetchImpl: fetchMock as unknown as typeof fetch,
      capturedAt: new Date().toISOString(),
    });

    expect(resolved.available).toBe(true);
    expect(resolved.runtimeProvider).toBe('gemini');
    expect(resolved.planLabel).toBe('AI Pro');
    expect(resolved.fiveHour.utilization).toBe(28);
    expect(resolved.sevenDay.utilization).toBe(10);

    // Next call fails on network → falls back to persisted snapshot!
    const failingFetch = vi.fn(async () => {
      throw new Error('offline');
    });
    const cached = await resolveGeminiQuota({
      geminiHome,
      allowKeychain: false,
      fetchImpl: failingFetch as unknown as typeof fetch,
    });
    expect(cached.available).toBe(true);
    expect(cached.source).toBe('cache');
    expect(cached.fiveHour.utilization).toBe(28);
  });

  it('reports clear auth error when configured for API key mode without OAuth', async () => {
    fs.writeFileSync(
      path.join(geminiHome, 'settings.json'),
      JSON.stringify({ security: { auth: { selectedType: 'gemini-api-key' } } }),
    );
    const state = await fetchGeminiQuotaFromApi({ geminiHome, allowKeychain: false });
    expect(state.available).toBe(false);
    expect(state.failureKind).toBe('auth');
    expect(state.error).toContain('gemini-api-key');
  });
});
