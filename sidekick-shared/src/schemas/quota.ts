/**
 * Zod schemas for runtime validation of quota state.
 *
 * These schemas mirror the TypeScript interfaces in `quota.ts`,
 * `peakHours.ts`, `quotaPresentation.ts`, and `providerQuota.ts` (keep in
 * sync when those change). They let consumers validate quota payloads at
 * process/IPC boundaries without hand-mirroring the interfaces.
 *
 * @module schemas/quota
 */

import * as z from 'zod';
import type {
  CodexResetCredit,
  CodexResetCreditsSnapshot,
  QuotaExtraUsage,
  QuotaLimitRow,
  QuotaWindow,
  QuotaState,
} from '../quota';
import type { PeakHoursState } from '../peakHours';
import type { QuotaFailureDescriptor } from '../quotaPresentation';
import type { ProviderQuotaState, ProviderQuotaMap, RuntimeQuotaProvider } from '../providerQuota';
import { QUOTA_PROVIDER_IDS, RUNTIME_QUOTA_PROVIDER_IDS } from '../providerIds';

// ── QuotaWindow ──

export const quotaWindowSchema = z.object({
  utilization: z.number(),
  resetsAt: z.string(),
  absent: z.boolean().optional(),
  windowMs: z.number().optional(),
}) satisfies z.ZodType<QuotaWindow>;

// ── QuotaLimitRow / QuotaExtraUsage ──

export const quotaLimitRowSchema = z.object({
  kind: z.string(),
  group: z.string(),
  label: z.string(),
  utilization: z.number(),
  resetsAt: z.string(),
  windowMs: z.number().optional(),
  projected: z.number().optional(),
  scopeModel: z.string().optional(),
  scopeSurface: z.string().optional(),
  severity: z.string().optional(),
  isActive: z.boolean().optional(),
  allowancePercentOfWeekly: z.number().optional(),
  usedPercentOfWeekly: z.number().optional(),
}) satisfies z.ZodType<QuotaLimitRow>;

export const quotaExtraUsageSchema = z.object({
  enabled: z.boolean(),
  monthlyLimit: z.number().nullable(),
  usedCredits: z.number().nullable(),
  utilization: z.number().nullable(),
  currency: z.string().optional(),
  decimalPlaces: z.number().optional(),
  disabledReason: z.string().optional(),
  balance: z.number().optional(),
  balanceExpiresAt: z.string().optional(),
}) satisfies z.ZodType<QuotaExtraUsage>;

// ── QuotaState ──

export const quotaFailureKindSchema = z.enum([
  'auth',
  'network',
  'rate_limit',
  'server',
  'unknown',
]) satisfies z.ZodType<NonNullable<QuotaState['failureKind']>>;

export const quotaProviderIdSchema = z.enum(QUOTA_PROVIDER_IDS) satisfies z.ZodType<
  NonNullable<QuotaState['providerId']>
>;

export const quotaSourceSchema = z.enum([
  'api',
  'session',
  'cache',
  'statusline',
]) satisfies z.ZodType<NonNullable<QuotaState['source']>>;

export const quotaCapturedSourceSchema = z.enum([
  'api',
  'session',
  'statusline',
]) satisfies z.ZodType<NonNullable<QuotaState['capturedSource']>>;

export const quotaFreshnessSchema = z.enum(['fresh', 'aging', 'stale']) satisfies z.ZodType<
  NonNullable<QuotaState['freshness']>
>;

export const codexResetCreditSchema = z.object({
  id: z.string().optional(),
  remaining: z.number().optional(),
  title: z.string().optional(),
  status: z.string(),
  resetType: z.string().optional(),
  expiresAt: z.string(),
  grantedAt: z.string().optional(),
}) satisfies z.ZodType<CodexResetCredit>;

export const codexResetCreditsSnapshotSchema = z.object({
  availableCount: z.number(),
  totalEarnedCount: z.number().optional(),
  credits: z.array(codexResetCreditSchema),
  source: z.enum(['api', 'cache']).optional(),
  capturedAt: z.string().optional(),
}) satisfies z.ZodType<CodexResetCreditsSnapshot>;

export const quotaStateSchema = z.object({
  fiveHour: quotaWindowSchema,
  sevenDay: quotaWindowSchema,
  available: z.boolean(),
  error: z.string().optional(),
  failureKind: quotaFailureKindSchema.optional(),
  httpStatus: z.number().optional(),
  retryAfterMs: z.number().optional(),
  projectedFiveHour: z.number().optional(),
  projectedSevenDay: z.number().optional(),
  providerId: quotaProviderIdSchema.optional(),
  source: quotaSourceSchema.optional(),
  capturedSource: quotaCapturedSourceSchema.optional(),
  capturedAt: z.string().optional(),
  stale: z.boolean().optional(),
  ageMs: z.number().finite().nonnegative().optional(),
  freshness: quotaFreshnessSchema.optional(),
  fiveHourLabel: z.string().optional(),
  sevenDayLabel: z.string().optional(),
  limitId: z.string().optional(),
  limitName: z.string().optional(),
  credits: z.unknown().optional(),
  resetCredits: codexResetCreditsSnapshotSchema.optional(),
  planType: z.string().optional(),
  planLabel: z.string().optional(),
  rateLimitReachedType: z.string().optional(),
  limits: z.array(quotaLimitRowSchema).optional(),
  extraUsage: quotaExtraUsageSchema.optional(),
}) satisfies z.ZodType<QuotaState>;

// ── PeakHoursState ──

export const peakHoursStateSchema = z.object({
  status: z.enum(['peak', 'off_peak', 'unknown']),
  isPeak: z.boolean(),
  sessionLimitSpeed: z.enum(['normal', 'faster', 'unknown']),
  label: z.string(),
  peakHoursDescription: z.string(),
  nextChange: z.string().nullable(),
  minutesUntilChange: z.number().nullable(),
  note: z.string(),
  updatedAt: z.string(),
  unavailable: z.boolean(),
  notApplicable: z.boolean().optional(),
  source: z.enum(['promoclock', 'schedule']).optional(),
}) satisfies z.ZodType<PeakHoursState>;

// ── QuotaFailureDescriptor ──

export const quotaFailureDescriptorSchema = z.object({
  severity: z.enum(['info', 'warning', 'error']),
  title: z.string(),
  message: z.string(),
  detail: z.string().optional(),
  alertKey: z.string(),
  isRetryable: z.boolean(),
}) satisfies z.ZodType<QuotaFailureDescriptor>;

// ── ProviderQuotaState / ProviderQuotaMap ──

export const runtimeQuotaProviderSchema = z.enum(
  RUNTIME_QUOTA_PROVIDER_IDS,
) satisfies z.ZodType<RuntimeQuotaProvider>;

/** Fields ProviderQuotaState adds on top of QuotaState, minus the provider tag. */
const providerQuotaExtensionShape = {
  accountId: z.string().optional(),
  accountLabel: z.string().optional(),
  accountDetail: z.string().optional(),
  peakHours: peakHoursStateSchema.nullable().optional(),
  failure: quotaFailureDescriptorSchema.nullable().optional(),
};

export const providerQuotaStateSchema = quotaStateSchema.extend({
  runtimeProvider: runtimeQuotaProviderSchema,
  ...providerQuotaExtensionShape,
}) satisfies z.ZodType<ProviderQuotaState>;

export const claudeProviderQuotaStateSchema = quotaStateSchema.extend({
  runtimeProvider: z.literal('claude'),
  ...providerQuotaExtensionShape,
}) satisfies z.ZodType<ProviderQuotaState<'claude'>>;

export const codexProviderQuotaStateSchema = quotaStateSchema.extend({
  runtimeProvider: z.literal('codex'),
  ...providerQuotaExtensionShape,
}) satisfies z.ZodType<ProviderQuotaState<'codex'>>;

export const zaiProviderQuotaStateSchema = quotaStateSchema.extend({
  runtimeProvider: z.literal('zai'),
  ...providerQuotaExtensionShape,
}) satisfies z.ZodType<ProviderQuotaState<'zai'>>;

export const geminiProviderQuotaStateSchema = quotaStateSchema.extend({
  runtimeProvider: z.literal('gemini'),
  ...providerQuotaExtensionShape,
}) satisfies z.ZodType<ProviderQuotaState<'gemini'>>;

export const antigravityProviderQuotaStateSchema = quotaStateSchema.extend({
  runtimeProvider: z.literal('antigravity'),
  ...providerQuotaExtensionShape,
}) satisfies z.ZodType<ProviderQuotaState<'antigravity'>>;

export const providerQuotaMapSchema = z.object({
  claude: claudeProviderQuotaStateSchema.optional(),
  codex: codexProviderQuotaStateSchema.optional(),
  zai: zaiProviderQuotaStateSchema.optional(),
  gemini: geminiProviderQuotaStateSchema.optional(),
  antigravity: antigravityProviderQuotaStateSchema.optional(),
}) satisfies z.ZodType<ProviderQuotaMap>;
