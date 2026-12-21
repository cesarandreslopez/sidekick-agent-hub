/**
 * Browser-safe parser for the JSON Google Antigravity CLI (`agy`) pipes to its
 * configured `statusLine` command on stdin.
 *
 * Documented fields include:
 * - `product: "antigravity"`
 * - `cwd`, `conversation_id` / `session_id`, `transcript_path`
 * - `model: { id, display_name }`
 * - `context_window: { total_input_tokens, total_output_tokens, context_window_size, used_percentage, remaining_percentage }`
 * - `quota: { [bucketId]: { remaining_fraction?, remaining_amount?, reset_time?, reset_in_seconds?, disabled? } }`
 * - `rate_limits?: { active_bucket_id?, buckets?: Array<{ id, remaining, reset }> }`
 * - `cost?: { estimated?, total_usd?, total_cost_usd? }`
 *
 * Mirrors `claudeStatuslinePayload.ts` so `sidekick statusline` acts as a
 * zero-network official quota probe for Antigravity without any undocumented
 * daemon scraping.
 *
 * @module statusline/antigravityStatuslinePayload
 */

import type { QuotaLimitRow, QuotaState } from '../quota';

const FIVE_HOUR_WINDOW_MS = 5 * 3_600_000;
const SEVEN_DAY_WINDOW_MS = 7 * 24 * 3_600_000;

function projectWindow(
  utilization: number,
  resetsAt: string,
  windowMs: number,
  capturedAt?: string,
): number | undefined {
  if (!resetsAt || utilization <= 0 || !Number.isFinite(utilization) || windowMs <= 0) {
    return undefined;
  }
  const resetTime = new Date(resetsAt).getTime();
  if (!Number.isFinite(resetTime)) return undefined;
  const capturedTime = capturedAt ? Date.parse(capturedAt) : NaN;
  const now = Number.isFinite(capturedTime) ? capturedTime : Date.now();
  const elapsed = windowMs - (resetTime - now);
  if (elapsed <= 0) return undefined;
  return Math.min(Math.round(utilization * (windowMs / elapsed)), 200);
}

export interface AntigravityStatuslineQuotaBucket {
  id: string;
  /** Remaining fraction (0..1). */
  remainingFraction?: number;
  /** Optional raw remaining credit/request count. */
  remainingAmount?: number;
  /** ISO-8601 reset timestamp when provided. */
  resetTime?: string;
  /** Countdown seconds until reset when provided. */
  resetInSeconds?: number;
  disabled?: boolean;
}

export interface AntigravityStatuslinePayload {
  product: 'antigravity';
  conversationId?: string;
  transcriptPath?: string;
  cwd?: string;
  model?: { id?: string; displayName?: string };
  contextWindow?: {
    usedPercentage?: number | null;
    remainingPercentage?: number | null;
    contextWindowSize?: number;
    totalInputTokens?: number;
    totalOutputTokens?: number;
  };
  cost?: {
    totalCostUsd?: number;
  };
  activeBucketId?: string;
  quotaBuckets: AntigravityStatuslineQuotaBucket[];
  agentState?: string;
  planLabel?: string;
  raw: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function nullableNum(value: unknown): number | null | undefined {
  if (value === null) return null;
  return num(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function defined<T extends object>(value: T): T | undefined {
  return Object.values(value).some((entry) => entry !== undefined) ? value : undefined;
}

/**
 * Detect whether a parsed status-line JSON object came from Antigravity (`agy`)
 * rather than Claude Code.
 */
export function isAntigravityStatuslineObject(raw: Record<string, unknown>): boolean {
  const product = str(raw.product)?.toLowerCase();
  if (product === 'antigravity' || product === 'agy') return true;
  if (typeof raw.conversation_id === 'string' && raw.conversation_id.length > 0) return true;
  if (isRecord(raw.quota)) return true;
  const transcript = str(raw.transcript_path);
  if (transcript && /antigravity(?:-cli)?[/\\]brain[/\\]/i.test(transcript)) return true;
  return false;
}

function parseQuotaBuckets(raw: Record<string, unknown>): {
  activeBucketId?: string;
  buckets: AntigravityStatuslineQuotaBucket[];
} {
  const buckets = new Map<string, AntigravityStatuslineQuotaBucket>();
  let activeBucketId: string | undefined;

  if (isRecord(raw.quota)) {
    for (const [id, entry] of Object.entries(raw.quota)) {
      if (!isRecord(entry)) continue;
      const remainingFraction = num(entry.remaining_fraction) ?? num(entry.remainingFraction);
      const remainingAmount = num(entry.remaining_amount) ?? num(entry.remainingAmount);
      const resetTime = str(entry.reset_time) ?? str(entry.resetTime);
      const resetInSeconds = num(entry.reset_in_seconds) ?? num(entry.resetInSeconds);
      const disabled = typeof entry.disabled === 'boolean' ? entry.disabled : undefined;
      if (
        remainingFraction === undefined &&
        remainingAmount === undefined &&
        resetTime === undefined &&
        resetInSeconds === undefined
      ) {
        continue;
      }
      buckets.set(id, {
        id,
        ...(remainingFraction !== undefined ? { remainingFraction } : {}),
        ...(remainingAmount !== undefined ? { remainingAmount } : {}),
        ...(resetTime ? { resetTime } : {}),
        ...(resetInSeconds !== undefined ? { resetInSeconds } : {}),
        ...(disabled !== undefined ? { disabled } : {}),
      });
    }
  }

  if (isRecord(raw.rate_limits)) {
    activeBucketId = str(raw.rate_limits.active_bucket_id);
    if (Array.isArray(raw.rate_limits.buckets)) {
      for (const entry of raw.rate_limits.buckets) {
        if (!isRecord(entry)) continue;
        const id = str(entry.id);
        if (!id) continue;
        const rawRemaining = num(entry.remaining) ?? num(entry.remaining_fraction);
        const remainingFraction =
          rawRemaining !== undefined
            ? rawRemaining > 1
              ? rawRemaining / 100
              : rawRemaining
            : undefined;
        const resetEpoch = num(entry.reset);
        const resetTime =
          str(entry.reset_time) ??
          (resetEpoch !== undefined && resetEpoch > 0
            ? new Date(resetEpoch > 1e12 ? resetEpoch : resetEpoch * 1000).toISOString()
            : undefined);
        if (!buckets.has(id)) {
          buckets.set(id, {
            id,
            ...(remainingFraction !== undefined ? { remainingFraction } : {}),
            ...(resetTime ? { resetTime } : {}),
          });
        }
      }
    }
  }

  return { activeBucketId, buckets: Array.from(buckets.values()) };
}

/**
 * Parse an Antigravity `statusLine` JSON document. Returns `null` when input is
 * empty, invalid JSON, or does not look like an Antigravity payload.
 */
export function parseAntigravityStatuslinePayload(
  text: string,
): AntigravityStatuslinePayload | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isAntigravityStatuslineObject(parsed)) return null;

  const model = isRecord(parsed.model) ? parsed.model : undefined;
  const contextWindow = isRecord(parsed.context_window) ? parsed.context_window : undefined;
  const cost = isRecord(parsed.cost) ? parsed.cost : undefined;
  const account = isRecord(parsed.account) ? parsed.account : undefined;
  const { activeBucketId, buckets } = parseQuotaBuckets(parsed);

  return {
    product: 'antigravity',
    conversationId: str(parsed.conversation_id) ?? str(parsed.session_id),
    transcriptPath: str(parsed.transcript_path),
    cwd: str(parsed.cwd),
    model: model ? defined({ id: str(model.id), displayName: str(model.display_name) }) : undefined,
    contextWindow: contextWindow
      ? defined({
          usedPercentage: nullableNum(contextWindow.used_percentage),
          remainingPercentage: nullableNum(contextWindow.remaining_percentage),
          contextWindowSize: num(contextWindow.context_window_size),
          totalInputTokens: num(contextWindow.total_input_tokens),
          totalOutputTokens: num(contextWindow.total_output_tokens),
        })
      : undefined,
    cost: cost
      ? defined({
          totalCostUsd: num(cost.total_cost_usd) ?? num(cost.total_usd) ?? num(cost.estimated),
        })
      : undefined,
    ...(activeBucketId ? { activeBucketId } : {}),
    quotaBuckets: buckets,
    agentState: str(parsed.agent_state) ?? str(parsed.state),
    planLabel:
      str(parsed.plan) ??
      str(parsed.plan_label) ??
      str(parsed.plan_tier) ??
      str(parsed.tier) ??
      (account
        ? (str(account.plan_tier) ??
          str(account.plan_label) ??
          str(account.plan) ??
          str(account.tier))
        : undefined),
    raw: parsed,
  };
}

const MIN_VALID_RESET_MS = 946_684_800_000; // 2000-01-01T00:00:00.000Z — rejects Unix epoch 0 sentinels

function bucketFamily(id: string): string | undefined {
  const lower = id.toLowerCase();
  if (
    lower === 'default' ||
    lower === 'primary' ||
    lower === '5h' ||
    lower === 'weekly' ||
    lower === '7d' ||
    lower === 'daily' ||
    lower === '24h'
  ) {
    return undefined;
  }
  const stripped = lower
    .replace(/[-_\s]*(?:5h|five[-_]?hour|weekly|week|7d|daily|24h|day|default|primary)$/i, '')
    .trim();
  return stripped.length > 0 && stripped !== lower ? stripped : undefined;
}

function formatFamilyLabel(family: string): string {
  const lower = family.toLowerCase();
  if (lower === '3p') return 'Claude/GPT';
  if (lower === 'openai') return 'OpenAI';
  return lower
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function bucketLabel(id: string, includeFamily: boolean = false): string {
  const lower = id.toLowerCase();
  const family = bucketFamily(id);
  let base: string;
  if (lower === 'default' || lower === 'primary' || lower.includes('5h')) base = '5-Hour';
  else if (lower.includes('week') || lower.includes('7d')) base = 'Weekly';
  else if (lower.includes('day') || lower.includes('24h') || lower.includes('daily'))
    base = 'Daily';
  else {
    return id
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
  return includeFamily && family ? `${base} (${formatFamilyLabel(family)})` : base;
}

function inferWindowMs(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('week') || lower.includes('7d')) return SEVEN_DAY_WINDOW_MS;
  if (lower.includes('day') || lower.includes('24h') || lower.includes('daily')) {
    return 24 * 3_600_000;
  }
  return FIVE_HOUR_WINDOW_MS;
}

function resolveBucketResetIso(bucket: AntigravityStatuslineQuotaBucket, nowMs: number): string {
  if (bucket.resetTime) {
    const ms = Date.parse(bucket.resetTime);
    if (Number.isFinite(ms) && ms > MIN_VALID_RESET_MS) return new Date(ms).toISOString();
  }
  if (bucket.resetInSeconds !== undefined && bucket.resetInSeconds > 0) {
    return new Date(nowMs + bucket.resetInSeconds * 1000).toISOString();
  }
  return '';
}

function resolveBucketUtilization(bucket: AntigravityStatuslineQuotaBucket): number {
  if (bucket.remainingFraction !== undefined) {
    const frac =
      bucket.remainingFraction > 1 ? bucket.remainingFraction / 100 : bucket.remainingFraction;
    const clamped = Math.max(0, Math.min(1, frac));
    return Math.round((1 - clamped) * 1000) / 10;
  }
  return 0;
}

function isShortWindowId(id: string): boolean {
  const lower = id.toLowerCase();
  return lower === 'default' || lower === 'primary' || lower.includes('5h');
}

function isLongWindowId(id: string): boolean {
  const lower = id.toLowerCase();
  return lower.includes('week') || lower.includes('7d');
}

function matchesActiveModel(id: string, modelId?: string): boolean {
  if (!modelId) return false;
  const modelLower = modelId.toLowerCase();
  const idLower = id.toLowerCase();
  if (modelLower.includes('gemini') || modelLower.startsWith('orchestrator'))
    return idLower.includes('gemini');
  if (
    modelLower.includes('claude') ||
    modelLower.includes('opus') ||
    modelLower.includes('sonnet') ||
    modelLower.includes('haiku')
  ) {
    return idLower.includes('claude') || idLower.includes('3p');
  }
  return false;
}

export interface QuotaFromAntigravityStatuslineOptions {
  now?: Date;
}

/**
 * Project an Antigravity `statusLine` payload onto Sidekick's canonical `QuotaState`.
 * Returns `null` when the payload carries no usable quota buckets.
 */
export function quotaFromAntigravityStatuslinePayload(
  payload: AntigravityStatuslinePayload,
  options: QuotaFromAntigravityStatuslineOptions = {},
): QuotaState | null {
  const usable = payload.quotaBuckets.filter(
    (b) => !b.disabled && b.remainingFraction !== undefined,
  );
  if (usable.length === 0) return null;

  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const capturedAt = now.toISOString();

  const resolved = usable.map((bucket) => {
    const utilization = resolveBucketUtilization(bucket);
    const resetsAt = resolveBucketResetIso(bucket, nowMs);
    const resetMs = resetsAt ? Date.parse(resetsAt) : NaN;
    const active = (Number.isFinite(resetMs) && resetMs > nowMs) || utilization > 0;
    return {
      bucket,
      family: bucketFamily(bucket.id),
      utilization,
      resetsAt,
      active,
    };
  });

  const families = new Set(resolved.map((entry) => entry.family).filter(Boolean));
  const multiFamily = families.size > 1;
  const activeModelId = payload.model?.id;
  const anyActive = resolved.some((entry) => entry.active);

  // Pick primary bucket: prefer active buckets (future reset or >0% usage) and the active model's
  // family so unused 0% / epoch-0 3P buckets never eclipse live Gemini windows (or vice versa).
  const explicitActive = payload.activeBucketId
    ? resolved.find((entry) => entry.bucket.id === payload.activeBucketId)
    : undefined;
  const primaryEntry =
    (explicitActive && (explicitActive.active || !anyActive) ? explicitActive : undefined) ??
    resolved.find(
      (e) =>
        e.active && matchesActiveModel(e.bucket.id, activeModelId) && isShortWindowId(e.bucket.id),
    ) ??
    resolved.find((e) => e.active && isShortWindowId(e.bucket.id)) ??
    resolved.find((e) => e.active && matchesActiveModel(e.bucket.id, activeModelId)) ??
    resolved.find((e) => e.active) ??
    resolved.find(
      (e) => matchesActiveModel(e.bucket.id, activeModelId) && isShortWindowId(e.bucket.id),
    ) ??
    resolved.find((e) => isShortWindowId(e.bucket.id)) ??
    resolved[0];

  // Pick secondary bucket: prefer the weekly/7d window from the same family as primary.
  const remaining = resolved.filter((e) => e.bucket.id !== primaryEntry.bucket.id);
  const sameFamily = (e: (typeof resolved)[number]) =>
    primaryEntry.family !== undefined && e.family === primaryEntry.family;
  const secondaryEntry =
    remaining.find((e) => e.active && sameFamily(e) && isLongWindowId(e.bucket.id)) ??
    remaining.find((e) => e.active && isLongWindowId(e.bucket.id)) ??
    remaining.find((e) => sameFamily(e) && isLongWindowId(e.bucket.id)) ??
    remaining.find((e) => isLongWindowId(e.bucket.id)) ??
    remaining.find((e) => e.active && sameFamily(e)) ??
    remaining.find((e) => e.active) ??
    remaining[0];

  const primary = primaryEntry.bucket;
  const secondary = secondaryEntry?.bucket;

  const primaryWindowMs = inferWindowMs(primary.id);
  const secondaryWindowMs = secondary ? inferWindowMs(secondary.id) : SEVEN_DAY_WINDOW_MS;

  const extraEntries = remaining.filter((e) => e.bucket.id !== secondary?.id);
  const limits: QuotaLimitRow[] | undefined =
    extraEntries.length > 0
      ? extraEntries.map((entry) => {
          const windowMs = inferWindowMs(entry.bucket.id);
          const projected = projectWindow(entry.utilization, entry.resetsAt, windowMs, capturedAt);
          return {
            kind: 'antigravity_bucket',
            group: 'bucket',
            label: bucketLabel(entry.bucket.id, multiFamily || Boolean(entry.family)),
            utilization: entry.utilization,
            resetsAt: entry.resetsAt,
            windowMs,
            ...(projected !== undefined ? { projected } : {}),
            scopeModel: entry.bucket.id,
          };
        })
      : undefined;

  const fiveHour = {
    utilization: primaryEntry.utilization,
    resetsAt: primaryEntry.resetsAt,
    windowMs: primaryWindowMs,
  };
  const sevenDay = secondaryEntry
    ? {
        utilization: secondaryEntry.utilization,
        resetsAt: secondaryEntry.resetsAt,
        windowMs: secondaryWindowMs,
      }
    : {
        utilization: 0,
        resetsAt: '',
        absent: true,
        windowMs: SEVEN_DAY_WINDOW_MS,
      };
  const projectedFiveHour = projectWindow(
    fiveHour.utilization,
    fiveHour.resetsAt,
    primaryWindowMs,
    capturedAt,
  );
  const projectedSevenDay = secondaryEntry
    ? projectWindow(sevenDay.utilization, sevenDay.resetsAt, secondaryWindowMs, capturedAt)
    : undefined;

  return {
    fiveHour,
    sevenDay,
    ...(projectedFiveHour !== undefined ? { projectedFiveHour } : {}),
    ...(projectedSevenDay !== undefined ? { projectedSevenDay } : {}),
    available: true,
    providerId: 'antigravity',
    source: 'statusline',
    capturedSource: 'statusline',
    capturedAt,
    stale: false,
    fiveHourLabel: bucketLabel(primary.id, multiFamily || Boolean(primaryEntry.family)),
    sevenDayLabel: secondary
      ? bucketLabel(secondary.id, multiFamily || Boolean(secondaryEntry?.family))
      : 'Weekly',
    ...(payload.planLabel ? { planLabel: payload.planLabel } : {}),
    ...(limits ? { limits } : {}),
  };
}
