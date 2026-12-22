/**
 * One quota resolution path for every Sidekick surface.
 *
 * `sidekick quota`, `quota --all`, the MCP facts server, and both dashboards
 * used to pick between the live API, session logs, and the persisted snapshot
 * in four different orders. `resolveQuota()` defaults to this precedence:
 *
 * 1. a fresh persisted snapshot (younger than `QUOTA_FRESH_MAX_AGE_MS`, whatever
 *    its origin: the official status-line sample, a session log, or an earlier
 *    API call) — zero network;
 * 2. a session-derived sample (Codex rollouts carry rate limits; Claude and
 *    z.ai have no local equivalent);
 * 3. the provider API, when `allowApi` is not disabled;
 * 4. an aging or stale snapshot, labelled as such, with the API failure attached;
 * 5. an unavailable state describing why nothing could be resolved.
 *
 * `preferFresh: false` asks the API first when allowed (the `--refresh` flag
 * and one-shot Codex queries). On failure, the newer session or persisted
 * sample wins, with ties going to the persisted sample. Every result carries
 * `source`, `capturedSource`, `freshness`, `ageMs`, and a `resolution` tag.
 */

import { resolveActiveClaudeAccount } from './accounts';
import type { ResolvedActiveAccount, SavedAccountProfile } from './accountRegistry';
import { getActiveCodexAccount, resolveActiveCodexAccount } from './codexProfiles';
import {
  enrichCodexQuota,
  fetchCodexQuotaFromApi,
  resolveCodexQuotaFromLocalSources,
} from './codexQuota';
import { readClaudeMaxCredentials } from './credentials';
import { readLiveClaudeOrganizationUuid } from './claudeProfiles';
import type { ProviderQuotaState } from './providerQuota';
import type { CodexProvider } from './providers/codex';
import {
  classifyQuotaFreshness,
  fetchQuota,
  formatQuotaAge,
  quotaSampleExpired,
  withQuotaProjections,
} from './quota';
import type { ClaudePlanInfo, QuotaState } from './quota';
import { describeQuotaFailure } from './quotaPresentation';
import { readQuotaSnapshot, writeQuotaSnapshot } from './quotaSnapshots';
import type { QuotaSnapshotProviderId } from './quotaSnapshots';
import { enrichZaiQuota, fetchZaiQuotaFromApi } from './zaiQuotaApi';
import type { ZaiQuotaApiOptions } from './zaiQuotaApi';
import {
  enrichGeminiQuota,
  fetchGeminiQuotaFromApi,
  GEMINI_DAILY_WINDOW_MS,
  type GeminiQuotaApiOptions,
} from './geminiQuota';
import { getActiveGeminiAccount, resolveActiveGeminiAccount } from './geminiProfiles';
import {
  ANTIGRAVITY_DEFAULT_ACCOUNT_ID,
  ANTIGRAVITY_STATUSLINE_SETUP_HINT,
  enrichAntigravityQuota,
  fetchAntigravityQuotaFromCli,
  type AntigravityCliFetchOptions,
} from './antigravityQuota';

/** Providers the resolver knows how to read. `opencode` callers map to `zai`. */
export type QuotaResolveProviderId = 'claude-code' | 'codex' | 'zai' | 'gemini' | 'antigravity';

/** Which step of the precedence produced the answer. */
export type QuotaResolution =
  | 'snapshot-fresh'
  | 'session'
  | 'api'
  | 'snapshot-aging'
  | 'snapshot-stale'
  | 'unavailable';

type RuntimeProviderFor<T extends QuotaResolveProviderId> = T extends 'claude-code'
  ? 'claude'
  : T extends 'codex'
    ? 'codex'
    : T extends 'gemini'
      ? 'gemini'
      : T extends 'antigravity'
        ? 'antigravity'
        : 'zai';

export interface ResolvedQuota<
  T extends QuotaResolveProviderId = QuotaResolveProviderId,
> extends ProviderQuotaState<RuntimeProviderFor<T>> {
  /** Precedence step that produced this sample. */
  resolution: QuotaResolution;
}

export interface ResolveQuotaOptions<T extends QuotaResolveProviderId = QuotaResolveProviderId> {
  providerId: T;
  /** Snapshot key; derived from the active account when omitted. */
  accountId?: string;
  /** Workspace whose Codex rollouts are searched first for session-derived rate limits. */
  workspacePath?: string;
  /** Prefer local samples (default true). False asks the API before any local sample when allowed. */
  preferFresh?: boolean;
  /** Allow provider API calls (default true), including when preferFresh is false. */
  allowApi?: boolean;
  /** Re-point a stale saved-account pointer while resolving the account (default true). */
  selfHeal?: boolean;
  /** Clock for freshness classification; defaults to `new Date()`. */
  now?: Date;
  /** Fetch implementation forwarded to every API call (tests inject a stub). */
  fetchImpl?: typeof fetch;
  readSnapshot?: (
    providerId: QuotaSnapshotProviderId,
    accountId: string,
    now?: Date,
  ) => QuotaState | null;
  writeSnapshot?: (
    providerId: QuotaSnapshotProviderId,
    accountId: string,
    quota: QuotaState,
  ) => void;
  /** Claude access token source; defaults to `readClaudeMaxCredentials()`. */
  getClaudeAccessToken?: () => Promise<string | null>;
  /** Claude account resolution; defaults to `resolveActiveClaudeAccount()`. */
  resolveClaudeAccount?: (options: { selfHeal?: boolean }) => ResolvedActiveAccount;
  /** Codex account resolution; defaults to the self-healing registry lookup. */
  resolveCodexAccount?: (options: { selfHeal?: boolean }) => SavedAccountProfile | null;
  /** Reuse a caller-owned Codex provider for the session scan. */
  codexProvider?: CodexProvider;
  /** Codex home whose `auth.json` and rollouts are read. */
  codexHome?: string;
  /** Explicit Codex access token for the API step. */
  codexAccessToken?: string;
  /** z.ai credential discovery and API options. */
  zai?: ZaiQuotaApiOptions;
  /** Gemini CLI credential discovery and API options. */
  gemini?: GeminiQuotaApiOptions;
  /** Gemini account resolution; defaults to the self-healing registry lookup. */
  resolveGeminiAccount?: (options: { selfHeal?: boolean }) => ResolvedActiveAccount;
  /** Antigravity CLI `/usage` fetch options. */
  antigravity?: AntigravityCliFetchOptions;
}

const ZAI_DEFAULT_ACCOUNT_ID = 'default';
const GEMINI_DEFAULT_ACCOUNT_ID = 'default';
const CLAUDE_NO_CREDENTIALS_ERROR = 'No OAuth token available';

interface ResolvedIdentity {
  accountId: string | undefined;
  codexAccount: SavedAccountProfile | null;
  accountLabel?: string;
  accountDetail?: string;
}

function snapshotProviderId(providerId: QuotaResolveProviderId): QuotaSnapshotProviderId {
  return providerId;
}

function defaultResolveCodexAccount(options: { selfHeal?: boolean }): SavedAccountProfile | null {
  // Self-heal the saved pointer to the live login first so the snapshot key and
  // the display identity both track reality after a native `codex login`.
  const current = resolveActiveCodexAccount(options);
  const saved = getActiveCodexAccount();
  return current.source === 'live' && saved?.id === current.registryAccountId ? saved : null;
}

function resolveIdentity(options: ResolveQuotaOptions): ResolvedIdentity {
  const selfHeal = options.selfHeal ?? true;
  switch (options.providerId) {
    case 'claude-code': {
      const account = (options.resolveClaudeAccount ?? resolveActiveClaudeAccount)({ selfHeal });
      return {
        accountId: options.accountId ?? account.registryAccountId,
        codexAccount: null,
        accountLabel: account.label ?? account.email,
        accountDetail: account.email,
      };
    }
    case 'codex': {
      const profile = (options.resolveCodexAccount ?? defaultResolveCodexAccount)({ selfHeal });
      return {
        accountId: options.accountId ?? profile?.id,
        codexAccount: profile,
        accountLabel: profile?.label,
        accountDetail: profile?.email,
      };
    }
    case 'gemini': {
      const account = (options.resolveGeminiAccount ?? resolveActiveGeminiAccount)({ selfHeal });
      const saved = getActiveGeminiAccount();
      return {
        accountId:
          options.accountId ?? account.registryAccountId ?? saved?.id ?? GEMINI_DEFAULT_ACCOUNT_ID,
        codexAccount: null,
        accountLabel: account.label ?? account.email ?? saved?.label,
        accountDetail: account.email ?? saved?.email,
      };
    }
    case 'antigravity':
      return {
        accountId: options.accountId ?? ANTIGRAVITY_DEFAULT_ACCOUNT_ID,
        codexAccount: null,
      };
    case 'zai':
      return { accountId: options.accountId ?? ZAI_DEFAULT_ACCOUNT_ID, codexAccount: null };
  }
}

/** Token plus the plan facts stored beside it (the plan label needs no extra read). */
async function claudeTokenAndPlan(options: ResolveQuotaOptions): Promise<{
  token: string | null;
  plan: ClaudePlanInfo | null;
  organizationUuid: string | null;
}> {
  if (options.getClaudeAccessToken) {
    // A caller-supplied token need not belong to the live login, so its
    // organization is unknown and the usage-credit balance is not fetched.
    return { token: await options.getClaudeAccessToken(), plan: null, organizationUuid: null };
  }
  const credentials = await readClaudeMaxCredentials();
  return {
    token: credentials?.accessToken ?? null,
    plan: credentials
      ? { subscriptionType: credentials.subscriptionType, rateLimitTier: credentials.rateLimitTier }
      : null,
    organizationUuid: credentials ? readLiveClaudeOrganizationUuid() : null,
  };
}

function zeroWindows(): Pick<QuotaState, 'fiveHour' | 'sevenDay'> {
  return { fiveHour: { utilization: 0, resetsAt: '' }, sevenDay: { utilization: 0, resetsAt: '' } };
}

function unavailableState(
  providerId: QuotaResolveProviderId,
  error: string,
  capturedAt: string,
): QuotaState {
  return {
    ...zeroWindows(),
    available: false,
    error,
    failureKind: 'unknown',
    providerId,
    capturedAt,
    ...(providerId === 'codex'
      ? { fiveHourLabel: 'Primary', sevenDayLabel: 'Secondary' }
      : providerId === 'gemini'
        ? {
            fiveHour: { utilization: 0, resetsAt: '', windowMs: GEMINI_DAILY_WINDOW_MS },
            sevenDay: {
              utilization: 0,
              resetsAt: '',
              absent: true,
              windowMs: GEMINI_DAILY_WINDOW_MS,
            },
            fiveHourLabel: 'Pro (24h)',
            sevenDayLabel: 'Flash (24h)',
          }
        : {}),
  };
}

async function fetchFromApi(
  options: ResolveQuotaOptions,
  identity: ResolvedIdentity,
  capturedAt: string,
): Promise<QuotaState> {
  switch (options.providerId) {
    case 'claude-code': {
      const { token, plan, organizationUuid } = await claudeTokenAndPlan(options);
      if (!token) {
        return {
          ...zeroWindows(),
          available: false,
          error: CLAUDE_NO_CREDENTIALS_ERROR,
          failureKind: 'auth',
          providerId: 'claude-code',
          source: 'api',
          capturedAt,
        };
      }
      const state = await fetchQuota(token, {
        fetchImpl: options.fetchImpl,
        plan,
        organizationUuid,
      });
      return { ...state, providerId: 'claude-code', source: 'api', capturedAt };
    }
    case 'codex':
      return fetchCodexQuotaFromApi({
        codexHome: options.codexHome,
        fetchImpl: options.fetchImpl,
        accessToken: options.codexAccessToken,
        accountId: identity.codexAccount?.providerAccountId,
        capturedAt,
      });
    case 'gemini':
      return fetchGeminiQuotaFromApi({
        ...options.gemini,
        fetchImpl: options.fetchImpl,
        capturedAt,
      });
    case 'antigravity':
      return fetchAntigravityQuotaFromCli({
        ...options.antigravity,
        now: options.now,
        capturedAt,
      });
    case 'zai':
      return fetchZaiQuotaFromApi({ ...options.zai, fetchImpl: options.fetchImpl, capturedAt });
  }
}

function withAge<T extends QuotaState>(state: T, now: Date): T {
  if (state.ageMs !== undefined && state.freshness !== undefined) return state;
  const capturedMs = state.capturedAt ? Date.parse(state.capturedAt) : NaN;
  const ageMs = Number.isFinite(capturedMs) ? Math.max(0, now.getTime() - capturedMs) : undefined;
  return {
    ...state,
    ...(ageMs !== undefined ? { ageMs } : {}),
    freshness: classifyQuotaFreshness(ageMs),
  };
}

function enrich<T extends QuotaResolveProviderId>(
  providerId: T,
  state: QuotaState,
  identity: ResolvedIdentity,
): ProviderQuotaState<RuntimeProviderFor<T>> {
  switch (providerId) {
    case 'claude-code':
      return {
        ...withQuotaProjections(state),
        runtimeProvider: 'claude',
        providerId: 'claude-code',
        accountLabel: identity.accountLabel,
        accountDetail: identity.accountDetail,
      } as ProviderQuotaState<RuntimeProviderFor<T>>;
    case 'codex':
      return enrichCodexQuota(state, identity.codexAccount) as ProviderQuotaState<
        RuntimeProviderFor<T>
      >;
    case 'gemini':
      return enrichGeminiQuota(state, {
        label: identity.accountLabel,
        email: identity.accountDetail,
      }) as ProviderQuotaState<RuntimeProviderFor<T>>;
    case 'antigravity':
      return enrichAntigravityQuota(state) as ProviderQuotaState<RuntimeProviderFor<T>>;
    default:
      return enrichZaiQuota(state) as ProviderQuotaState<RuntimeProviderFor<T>>;
  }
}

function snapshotResolution(state: QuotaState): QuotaResolution {
  if (state.freshness === 'fresh') return 'snapshot-fresh';
  if (state.freshness === 'aging') return 'snapshot-aging';
  return 'snapshot-stale';
}

function captureTimeMs(state: QuotaState): number {
  const capturedMs = state.capturedAt ? Date.parse(state.capturedAt) : NaN;
  return Number.isFinite(capturedMs) ? capturedMs : Number.NEGATIVE_INFINITY;
}

/**
 * Resolve the current quota for one provider with the shared precedence
 * described at the top of this file.
 *
 * The result always has `runtimeProvider`, `resolution`, `freshness`, and
 * (when a capture time is known) `ageMs`; `failure` describes an API failure
 * even when older numbers were returned from a snapshot.
 */
export async function resolveQuota<T extends QuotaResolveProviderId>(
  options: ResolveQuotaOptions<T>,
): Promise<ResolvedQuota<T>> {
  const providerId = options.providerId;
  const now = options.now ?? new Date();
  const capturedAt = now.toISOString();
  const preferFresh = options.preferFresh ?? true;
  const allowApi = options.allowApi ?? true;
  const apiFirst = !preferFresh && allowApi;
  const readSnapshot = options.readSnapshot ?? readQuotaSnapshot;
  const writeSnapshot = options.writeSnapshot ?? writeQuotaSnapshot;

  const initial = resolveIdentity({ ...options, accountId: undefined });
  const identity =
    options.accountId && options.accountId !== initial.accountId
      ? { accountId: options.accountId, codexAccount: null }
      : initial;
  const finish = (state: QuotaState, resolution: QuotaResolution): ResolvedQuota<T> => {
    const enriched = withAge(enrich(providerId, state, identity), now);
    return {
      ...enriched,
      failure: enriched.failure ?? describeQuotaFailure(enriched),
      resolution,
    };
  };

  if (identity !== initial && ['codex', 'claude-code', 'gemini'].includes(providerId)) {
    const saved = readSnapshot(snapshotProviderId(providerId), identity.accountId!, now);
    return saved?.available && !quotaSampleExpired(saved, now.getTime())
      ? finish(saved, snapshotResolution(saved))
      : finish(
          unavailableState(
            providerId,
            'Use the account report to refresh a different login.',
            capturedAt,
          ),
          'unavailable',
        );
  }
  const stored = identity.accountId
    ? readSnapshot(snapshotProviderId(providerId), identity.accountId, now)
    : null;
  // A sample whose every window has reset since says nothing about current
  // usage; it is reported as expired instead of being shown as live numbers.
  const storedExpired = Boolean(stored?.available && quotaSampleExpired(stored, now.getTime()));
  const snapshot = stored?.available && !storedExpired ? stored : null;

  if (preferFresh && snapshot && snapshot.freshness === 'fresh') {
    return finish(snapshot, 'snapshot-fresh');
  }

  const readLocalCodex = () =>
    resolveCodexQuotaFromLocalSources({
      workspacePath: options.workspacePath,
      provider: options.codexProvider,
      activeAccount: identity.codexAccount,
      codexHome: options.codexHome,
      // Only rollout hits count as "session-derived"; the snapshot fallback is
      // handled below so it can be labelled by age.
      readSnapshot: () => null,
      // A rollout cannot establish the owner of an account snapshot.
      writeSnapshot: () => {},
    });
  const finishLocal = (local: QuotaState): ResolvedQuota<T> => {
    return { ...finish(local, 'session'), accountLabel: undefined, accountDetail: undefined };
  };

  if (providerId === 'codex' && !apiFirst) {
    const local = readLocalCodex();
    if (local?.available) return finishLocal(local);
  }

  let apiState: QuotaState | null = null;
  if (allowApi) {
    apiState = await fetchFromApi(options, identity, capturedAt);
    const latest = resolveIdentity({ ...options, accountId: undefined, selfHeal: false });
    if (JSON.stringify(initial) !== JSON.stringify(latest))
      return finish(
        unavailableState(providerId, 'Login changed. Refresh quota.', capturedAt),
        'unavailable',
      );
    if (apiState.available) {
      if (identity.accountId && initial.accountId === identity.accountId) {
        writeSnapshot(snapshotProviderId(providerId), identity.accountId, apiState);
      }
      return finish(apiState, 'api');
    }
  }

  if (providerId === 'codex' && apiFirst) {
    const local = readLocalCodex();
    if (local?.available && (!snapshot || captureTimeMs(local) > captureTimeMs(snapshot))) {
      return { ...finishLocal(local), failure: describeQuotaFailure(apiState) };
    }
  }

  if (snapshot) {
    const fallback = finish(snapshot, snapshotResolution(snapshot));
    return apiState ? { ...fallback, failure: describeQuotaFailure(apiState) } : fallback;
  }

  if (storedExpired && stored) {
    const expired = unavailableState(providerId, expiredSampleMessage(stored, now), capturedAt);
    return apiState
      ? { ...finish(expired, 'unavailable'), failure: describeQuotaFailure(apiState) }
      : finish(expired, 'unavailable');
  }

  return finish(
    apiState ??
      unavailableState(
        providerId,
        providerId === 'antigravity'
          ? ANTIGRAVITY_STATUSLINE_SETUP_HINT
          : stored
            ? 'The last persisted quota sample was unavailable.'
            : 'No quota data is available yet; run the provider once so a sample can be recorded.',
        capturedAt,
      ),
    'unavailable',
  );
}

function expiredSampleMessage(stored: QuotaState, now: Date): string {
  const capturedMs = stored.capturedAt ? Date.parse(stored.capturedAt) : NaN;
  const when = Number.isFinite(capturedMs)
    ? ` from ${new Date(capturedMs).toISOString().slice(0, 10)} (${formatQuotaAge(now.getTime() - capturedMs)})`
    : '';
  return `The last quota sample${when} has expired: every window has reset since. No current data.`;
}
