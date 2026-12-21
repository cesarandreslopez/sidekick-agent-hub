/**
 * Gemini CLI subscription tier & quota fetcher via Google Cloud Code Assist API.
 *
 * Calls:
 * 1. `POST https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist`
 *    to discover `cloudaicompanionProject` and subscription tier (`paidTier` / `currentTier`).
 * 2. `POST https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota`
 *    to fetch per-model 24-hour quota buckets (`remainingFraction`, `resetTime`).
 *
 * Maps Pro and Flash families onto the two headline windows (`fiveHour` / `sevenDay`
 * with custom labels `'Pro (24h)'` / `'Flash (24h)'` and `windowMs: 86_400_000`) and
 * preserves every individual model bucket in `limits[]` (`kind: 'daily_model'`).
 */

import type { SavedAccountProfile } from './accountRegistry';
import { readGeminiAccessToken, type RefreshGeminiTokenOptions } from './geminiCredentials';
import type { ProviderQuotaState } from './providerQuota';
import {
  projectQuotaWindow,
  quotaSampleExpired,
  withQuotaProjections,
  type QuotaLimitRow,
  type QuotaState,
} from './quota';
import { readQuotaSnapshot, writeQuotaSnapshot } from './quotaSnapshots';

const DEFAULT_CODE_ASSIST_BASE_URL = 'https://cloudcode-pa.googleapis.com';
const LOAD_CODE_ASSIST_PATH = '/v1internal:loadCodeAssist';
const RETRIEVE_USER_QUOTA_PATH = '/v1internal:retrieveUserQuota';
const DEFAULT_ACCOUNT_ID = 'default';
const DEFAULT_TIMEOUT_MS = 10_000;
export const GEMINI_DAILY_WINDOW_MS = 24 * 3_600_000;

type SnapshotReader = (providerId: 'gemini', accountId: string) => QuotaState | null;
type SnapshotWriter = (providerId: 'gemini', accountId: string, quota: QuotaState) => void;

export interface GeminiCodeAssistTier {
  id?: string;
  name?: string;
}

export interface GeminiLoadCodeAssistResponse {
  cloudaicompanionProject?: string;
  currentTier?: GeminiCodeAssistTier | null;
  paidTier?: GeminiCodeAssistTier | null;
}

export interface GeminiQuotaBucket {
  modelId?: string;
  tokenType?: string;
  remainingFraction?: number;
  remainingAmount?: string | number;
  resetTime?: string;
}

export interface GeminiRetrieveUserQuotaResponse {
  buckets?: GeminiQuotaBucket[];
}

export interface GeminiQuotaApiOptions extends RefreshGeminiTokenOptions {
  /** Explicit OAuth bearer token (skips local credential discovery). */
  accessToken?: string;
  /** Explicit Google Cloud companion project ID. */
  projectId?: string;
  /** Base URL override for tests. */
  baseUrl?: string;
  /** Override ISO capture timestamp. */
  capturedAt?: string;
  /** Allow automatic OAuth refresh on expired/401 tokens. Default true. */
  allowRefresh?: boolean;
  /** Abort signal forwarded to fetch. */
  signal?: AbortSignal;
}

export interface GeminiQuotaResolveOptions extends GeminiQuotaApiOptions {
  accountId?: string;
  activeAccount?: SavedAccountProfile | null;
  readSnapshot?: SnapshotReader;
  writeSnapshot?: SnapshotWriter;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unavailableGeminiQuotaState(
  error: string,
  meta: Pick<QuotaState, 'failureKind' | 'httpStatus' | 'retryAfterMs'> = {},
  capturedAt: string = new Date().toISOString(),
): QuotaState {
  return {
    fiveHour: { utilization: 0, resetsAt: '', windowMs: GEMINI_DAILY_WINDOW_MS },
    sevenDay: { utilization: 0, resetsAt: '', absent: true, windowMs: GEMINI_DAILY_WINDOW_MS },
    available: false,
    error,
    providerId: 'gemini',
    source: 'api',
    capturedAt,
    fiveHourLabel: 'Pro (24h)',
    sevenDayLabel: 'Flash (24h)',
    ...meta,
  };
}

/**
 * Normalize a Google Code Assist tier ID/name into a concise display label.
 */
export function geminiPlanLabel(
  tierId?: string | null,
  tierName?: string | null,
  hostedDomain?: string | null,
): string | undefined {
  const id = tierId?.trim().toLowerCase() ?? '';
  const name = tierName?.trim() ?? '';

  if (id.includes('ultra') || name.toLowerCase().includes('ultra')) return 'AI Ultra';
  if (id.includes('g1-pro') || id === 'pro-tier' || name.toLowerCase().includes('ai pro')) {
    return 'AI Pro';
  }
  if (id.includes('enterprise') || name.toLowerCase().includes('enterprise')) {
    return 'Code Assist Enterprise';
  }
  if (id.includes('standard')) {
    return hostedDomain ? 'Workspace' : 'Code Assist Standard';
  }
  if (id.includes('free') || id.includes('legacy')) return 'Free';
  if (name) return name;
  if (id) {
    return id
      .replace(/-tier$/i, '')
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
  return undefined;
}

function parseUtilizationFromBucket(bucket: GeminiQuotaBucket): number {
  const fraction = bucket.remainingFraction;
  if (typeof fraction === 'number' && Number.isFinite(fraction)) {
    const clamped = Math.max(0, Math.min(1, fraction));
    return Math.round((1 - clamped) * 1000) / 10;
  }
  // Gemini CLI omits remainingFraction on some 100%-available buckets when remainingAmount is absent.
  return 0;
}

function normalizeResetIso(value: string | undefined): string {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

function bucketFamily(modelId: string): 'pro' | 'flash' | 'flash-lite' | 'other' {
  const lower = modelId.toLowerCase();
  if (lower.includes('flash-lite') || lower.includes('flash_lite')) return 'flash-lite';
  if (lower.includes('flash')) return 'flash';
  if (
    lower.includes('pro') ||
    lower.includes('argon') ||
    lower.includes('carbon') ||
    lower.includes('helium') ||
    lower.includes('neon') ||
    lower.includes('ultra') ||
    lower.includes('hydrogen')
  ) {
    return 'pro';
  }
  return 'other';
}

interface NormalizedBucket {
  modelId: string;
  utilization: number;
  resetsAt: string;
  family: 'pro' | 'flash' | 'flash-lite' | 'other';
}

/** Pick the worst-case (highest utilization, then earliest non-empty reset) bucket. */
function selectWorstBucket(buckets: NormalizedBucket[]): NormalizedBucket | undefined {
  if (buckets.length === 0) return undefined;
  return [...buckets].sort((left, right) => {
    if (right.utilization !== left.utilization) return right.utilization - left.utilization;
    const leftMs = left.resetsAt ? Date.parse(left.resetsAt) : Number.POSITIVE_INFINITY;
    const rightMs = right.resetsAt ? Date.parse(right.resetsAt) : Number.POSITIVE_INFINITY;
    return leftMs - rightMs;
  })[0];
}

function formatModelScope(modelId: string): string {
  return modelId.replace(/^models\//i, '').trim() || modelId;
}

/**
 * Pure normalizer turning a `retrieveUserQuota` response and optional tier info
 * into a canonical Sidekick `QuotaState`.
 */
export function quotaStateFromGeminiBuckets(
  payload: unknown,
  meta: {
    tierId?: string | null;
    tierName?: string | null;
    hostedDomain?: string | null;
    capturedAt?: string;
  } = {},
): QuotaState {
  const capturedAt = meta.capturedAt ?? new Date().toISOString();
  const rawBuckets = isRecord(payload) && Array.isArray(payload.buckets) ? payload.buckets : [];

  // Deduplicate by modelId (keeping highest utilization if multiple tokenTypes report the same model).
  const byModel = new Map<string, NormalizedBucket>();
  for (const raw of rawBuckets) {
    if (!isRecord(raw)) continue;
    const modelId =
      typeof raw.modelId === 'string' && raw.modelId.trim()
        ? formatModelScope(raw.modelId)
        : undefined;
    if (!modelId) continue;
    const utilization = parseUtilizationFromBucket(raw as GeminiQuotaBucket);
    const resetsAt = normalizeResetIso(
      typeof raw.resetTime === 'string' ? raw.resetTime : undefined,
    );
    const candidate: NormalizedBucket = {
      modelId,
      utilization,
      resetsAt,
      family: bucketFamily(modelId),
    };
    const existing = byModel.get(modelId);
    if (!existing || candidate.utilization > existing.utilization) {
      byModel.set(modelId, candidate);
    }
  }

  const normalized = Array.from(byModel.values());
  if (normalized.length === 0) {
    return unavailableGeminiQuotaState(
      'Google Code Assist returned no Gemini quota buckets.',
      { failureKind: 'unknown' },
      capturedAt,
    );
  }

  const proBuckets = normalized.filter((b) => b.family === 'pro');
  const flashBuckets = normalized.filter((b) => b.family === 'flash');
  const flashLiteBuckets = normalized.filter((b) => b.family === 'flash-lite');
  const otherBuckets = normalized.filter((b) => b.family === 'other');

  const primary =
    selectWorstBucket(proBuckets) ??
    selectWorstBucket(otherBuckets) ??
    selectWorstBucket(flashBuckets) ??
    selectWorstBucket(flashLiteBuckets)!;

  const secondaryPool =
    proBuckets.length > 0 || otherBuckets.length > 0
      ? flashBuckets.length > 0
        ? flashBuckets
        : flashLiteBuckets
      : [];
  const secondary = selectWorstBucket(secondaryPool.filter((b) => b.modelId !== primary.modelId));

  const limits: QuotaLimitRow[] = normalized
    .sort((a, b) => a.modelId.localeCompare(b.modelId))
    .map((bucket) => {
      const projected = projectQuotaWindow({
        utilization: bucket.utilization,
        resetsAt: bucket.resetsAt,
        windowMs: GEMINI_DAILY_WINDOW_MS,
        capturedAt,
      });
      return {
        kind: 'daily_model',
        group: 'daily',
        label: `Daily (${bucket.modelId})`,
        utilization: bucket.utilization,
        resetsAt: bucket.resetsAt,
        windowMs: GEMINI_DAILY_WINDOW_MS,
        ...(projected !== undefined ? { projected } : {}),
        scopeModel: bucket.modelId,
      };
    });

  const planLabel = geminiPlanLabel(meta.tierId, meta.tierName, meta.hostedDomain);
  const planType = meta.tierId?.trim() || undefined;
  const fiveHourLabel =
    primary.family === 'pro'
      ? 'Pro (24h)'
      : primary.family === 'flash'
        ? 'Flash (24h)'
        : `${primary.modelId} (24h)`;
  const sevenDayLabel = secondary?.family === 'flash-lite' ? 'Flash Lite (24h)' : 'Flash (24h)';

  return withQuotaProjections(
    {
      fiveHour: {
        utilization: primary.utilization,
        resetsAt: primary.resetsAt,
        windowMs: GEMINI_DAILY_WINDOW_MS,
      },
      sevenDay: secondary
        ? {
            utilization: secondary.utilization,
            resetsAt: secondary.resetsAt,
            windowMs: GEMINI_DAILY_WINDOW_MS,
          }
        : {
            utilization: 0,
            resetsAt: '',
            absent: true,
            windowMs: GEMINI_DAILY_WINDOW_MS,
          },
      available: true,
      providerId: 'gemini',
      source: 'api',
      capturedAt,
      fiveHourLabel,
      sevenDayLabel,
      ...(planType ? { planType } : {}),
      ...(planLabel ? { planLabel } : {}),
      limitId: planType ? `gemini-${planType}` : 'gemini-daily',
      limitName: planLabel ? `Gemini ${planLabel}` : 'Gemini CLI',
      limits,
    },
    {
      fiveHourWindowMs: GEMINI_DAILY_WINDOW_MS,
      sevenDayWindowMs: GEMINI_DAILY_WINDOW_MS,
      capturedAt,
    },
  );
}

function parseRetryAfterMs(retryAfter: string | null): number | undefined {
  if (!retryAfter) return undefined;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const dateMs = Date.parse(retryAfter);
  if (Number.isFinite(dateMs)) return Math.max(0, dateMs - Date.now());
  return undefined;
}

function failureKindForStatus(status: number): NonNullable<QuotaState['failureKind']> {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  if (status >= 500) return 'server';
  return 'unknown';
}

function sanitizeErrorMessage(message: string, token?: string): string {
  let out = message;
  if (token && token.length >= 6) out = out.split(token).join('<redacted>');
  return out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <redacted>');
}

function extractApiErrorDetail(body: unknown): string {
  if (!isRecord(body)) return '';
  if (isRecord(body.error) && typeof body.error.message === 'string') {
    return body.error.message.trim();
  }
  if (typeof body.message === 'string') return body.message.trim();
  return '';
}

function platformMetadata(): string {
  if (process.platform === 'darwin') {
    return process.arch === 'arm64' ? 'DARWIN_ARM64' : 'DARWIN_AMD64';
  }
  if (process.platform === 'win32') return 'WINDOWS_AMD64';
  return process.arch === 'arm64' ? 'LINUX_ARM64' : 'LINUX_AMD64';
}

async function postCodeAssistJson(
  url: string,
  accessToken: string,
  body: Record<string, unknown>,
  options: { fetchImpl: typeof fetch; timeoutMs: number; signal?: AbortSignal },
): Promise<{
  ok: boolean;
  status: number;
  retryAfterMs?: number;
  data: unknown;
  networkError?: string;
}> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  timeout.unref?.();

  try {
    const response = await options.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      retryAfterMs: parseRetryAfterMs(response.headers.get('retry-after')),
      data,
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      data: null,
      networkError: isAbort
        ? 'Google Code Assist quota API timed out.'
        : 'Google Code Assist quota API network error.',
    };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchWithBearerToken(
  accessToken: string,
  options: {
    baseUrl: string;
    projectId?: string;
    hostedDomain?: string;
    capturedAt: string;
    fetchImpl: typeof fetch;
    timeoutMs: number;
    signal?: AbortSignal;
  },
): Promise<{ state: QuotaState; authStatus?: number }> {
  const loadUrl = `${options.baseUrl}${LOAD_CODE_ASSIST_PATH}`;
  const loadBody: Record<string, unknown> = {
    ...(options.projectId ? { cloudaicompanionProject: options.projectId } : {}),
    metadata: {
      ideType: 'GEMINI_CLI',
      platform: platformMetadata(),
      pluginType: 'GEMINI',
    },
  };

  let projectId = options.projectId;
  let tierId: string | undefined;
  let tierName: string | undefined;

  const loadRes = await postCodeAssistJson(loadUrl, accessToken, loadBody, options);
  if (loadRes.networkError) {
    return {
      state: unavailableGeminiQuotaState(
        loadRes.networkError,
        { failureKind: 'network' },
        options.capturedAt,
      ),
    };
  }
  if (!loadRes.ok) {
    if (loadRes.status === 401 || loadRes.status === 403) {
      const detail = extractApiErrorDetail(loadRes.data);
      return {
        authStatus: loadRes.status,
        state: unavailableGeminiQuotaState(
          sanitizeErrorMessage(
            [`Gemini quota API rejected credentials (HTTP ${loadRes.status}).`, detail]
              .filter(Boolean)
              .join(' '),
            accessToken,
          ),
          { failureKind: 'auth', httpStatus: loadRes.status },
          options.capturedAt,
        ),
      };
    }
    // Non-auth loadCodeAssist failure: if we already have a projectId, still try retrieveUserQuota.
    if (!projectId) {
      const detail = extractApiErrorDetail(loadRes.data);
      return {
        state: unavailableGeminiQuotaState(
          sanitizeErrorMessage(
            [`Gemini loadCodeAssist error (HTTP ${loadRes.status}).`, detail]
              .filter(Boolean)
              .join(' '),
            accessToken,
          ),
          {
            failureKind: failureKindForStatus(loadRes.status),
            httpStatus: loadRes.status,
            retryAfterMs: loadRes.retryAfterMs,
          },
          options.capturedAt,
        ),
      };
    }
  } else if (isRecord(loadRes.data)) {
    const parsed = loadRes.data as GeminiLoadCodeAssistResponse;
    if (!projectId && typeof parsed.cloudaicompanionProject === 'string') {
      projectId = parsed.cloudaicompanionProject.trim() || undefined;
    }
    const chosenTier = parsed.paidTier ?? parsed.currentTier;
    if (chosenTier && typeof chosenTier === 'object') {
      tierId = typeof chosenTier.id === 'string' ? chosenTier.id : undefined;
      tierName = typeof chosenTier.name === 'string' ? chosenTier.name : undefined;
    }
  }

  const quotaUrl = `${options.baseUrl}${RETRIEVE_USER_QUOTA_PATH}`;
  const quotaBody: Record<string, unknown> = projectId ? { project: projectId } : {};
  const quotaRes = await postCodeAssistJson(quotaUrl, accessToken, quotaBody, options);
  if (quotaRes.networkError) {
    return {
      state: unavailableGeminiQuotaState(
        quotaRes.networkError,
        { failureKind: 'network' },
        options.capturedAt,
      ),
    };
  }
  if (!quotaRes.ok) {
    const failureKind = failureKindForStatus(quotaRes.status);
    const detail = extractApiErrorDetail(quotaRes.data);
    const baseMsg =
      failureKind === 'auth'
        ? `Gemini quota API rejected credentials (HTTP ${quotaRes.status}).`
        : `Gemini quota API error (HTTP ${quotaRes.status}).`;
    return {
      authStatus: failureKind === 'auth' ? quotaRes.status : undefined,
      state: unavailableGeminiQuotaState(
        sanitizeErrorMessage([baseMsg, detail].filter(Boolean).join(' '), accessToken),
        { failureKind, httpStatus: quotaRes.status, retryAfterMs: quotaRes.retryAfterMs },
        options.capturedAt,
      ),
    };
  }

  return {
    state: quotaStateFromGeminiBuckets(quotaRes.data, {
      tierId,
      tierName,
      hostedDomain: options.hostedDomain,
      capturedAt: options.capturedAt,
    }),
  };
}

/**
 * Fetch current Gemini CLI subscription tier and quota buckets from Google
 * Cloud Code Assist, automatically refreshing an expired OAuth token once.
 */
export async function fetchGeminiQuotaFromApi(
  options: GeminiQuotaApiOptions = {},
): Promise<QuotaState> {
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const baseUrl = (options.baseUrl ?? DEFAULT_CODE_ASSIST_BASE_URL).replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const env = options.env ?? process.env;
  const projectId =
    options.projectId?.trim() ||
    env.GOOGLE_CLOUD_PROJECT?.trim() ||
    env.GOOGLE_CLOUD_PROJECT_ID?.trim() ||
    undefined;

  if (options.accessToken) {
    const attempt = await fetchWithBearerToken(options.accessToken, {
      baseUrl,
      projectId,
      capturedAt,
      fetchImpl,
      timeoutMs,
      signal: options.signal,
    });
    return attempt.state;
  }

  const tokenResult = await readGeminiAccessToken(options);
  if (!tokenResult.accessToken) {
    return unavailableGeminiQuotaState(
      tokenResult.error ?? 'No Gemini CLI OAuth credentials found. Sign in with `gemini` first.',
      {
        failureKind: tokenResult.failureKind ?? 'auth',
        httpStatus: tokenResult.httpStatus,
      },
      capturedAt,
    );
  }

  const first = await fetchWithBearerToken(tokenResult.accessToken, {
    baseUrl,
    projectId,
    hostedDomain: tokenResult.identity.hostedDomain,
    capturedAt,
    fetchImpl,
    timeoutMs,
    signal: options.signal,
  });

  // If the cached token was rejected with 401 and we did not just refresh it, force one refresh retry.
  if (
    first.authStatus === 401 &&
    !tokenResult.refreshed &&
    options.allowRefresh !== false &&
    tokenResult.creds?.refresh_token
  ) {
    const retriedToken = await readGeminiAccessToken({ ...options, forceRefresh: true });
    if (retriedToken.accessToken) {
      const second = await fetchWithBearerToken(retriedToken.accessToken, {
        baseUrl,
        projectId,
        hostedDomain: retriedToken.identity.hostedDomain,
        capturedAt,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      return second.state;
    }
  }

  return first.state;
}

/** Stamp a Gemini quota sample with its runtime provider, projections, labels, and identity. */
export function enrichGeminiQuota(
  state: QuotaState,
  account?: { label?: string; email?: string } | null,
): ProviderQuotaState<'gemini'> {
  const withProjections = withQuotaProjections(state, {
    fiveHourWindowMs: GEMINI_DAILY_WINDOW_MS,
    sevenDayWindowMs: GEMINI_DAILY_WINDOW_MS,
  });
  return {
    ...withProjections,
    runtimeProvider: 'gemini',
    providerId: 'gemini',
    fiveHourLabel: state.fiveHourLabel ?? 'Pro (24h)',
    sevenDayLabel: state.sevenDayLabel ?? 'Flash (24h)',
    ...(account?.label ? { accountLabel: account.label } : {}),
    ...(account?.email ? { accountDetail: account.email } : {}),
  };
}

/** Fetch live Gemini quota with cached-snapshot fallback. */
export async function resolveGeminiQuota(
  options: GeminiQuotaResolveOptions = {},
): Promise<ProviderQuotaState<'gemini'>> {
  const accountId = options.accountId ?? options.activeAccount?.id ?? DEFAULT_ACCOUNT_ID;
  const readSnapshot = options.readSnapshot ?? readQuotaSnapshot;
  const writeSnapshot = options.writeSnapshot ?? writeQuotaSnapshot;
  const apiQuota = await fetchGeminiQuotaFromApi(options);

  if (apiQuota.available) {
    writeSnapshot('gemini', accountId, apiQuota);
    return enrichGeminiQuota(apiQuota, options.activeAccount);
  }

  const cached = readSnapshot('gemini', accountId);
  if (cached && !quotaSampleExpired(cached)) {
    return enrichGeminiQuota(
      {
        ...cached,
        providerId: 'gemini',
        source: 'cache',
        stale: true,
        fiveHourLabel: cached.fiveHourLabel ?? 'Pro (24h)',
        sevenDayLabel: cached.sevenDayLabel ?? 'Flash (24h)',
      },
      options.activeAccount,
    );
  }

  return enrichGeminiQuota(apiQuota, options.activeAccount);
}
