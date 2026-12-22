/**
 * `sidekick quota` — Show subscription quota / rate-limit utilization (one-shot).
 */

import type { Command } from 'commander';
import chalk, { type ChalkInstance } from 'chalk';
import {
  ANTIGRAVITY_STATUSLINE_SETUP_HINT,
  extraQuotaRows,
  formatExtraUsageSpendLimit,
  formatQuotaAge,
  formatUsageCreditBalance,
  describeQuotaFailure,
  hasGeminiOauthCredentials,
  isAntigravityCliAvailable,
  isAntigravityStatuslineConfigured,
  quotaWindowApplies,
  quotaWindowHasData,
  resolveActiveClaudeAccount,
  getOpenCodeDataDir,
  CodexProvider,
  OpenCodeDatabase,
  resolveActiveCodexAccount,
  resolveActiveGeminiAccount,
  resolveQuota,
  fetchPeakHoursStatus,
} from 'sidekick-shared';
import type { PeakHoursState, ResolvedActiveAccount, ResolvedQuota } from 'sidekick-shared';
import { resolveProvider } from '../cli';
import { normalizeProviderAlias, quotaProviderChoice } from '../options';
import { formatPeakHoursLine } from './peakHoursRender';

const ZAI_ROUTING_PROVIDER_IDS = ['zai', 'zai-coding-plan'] as const;

export function getUtilizationColor(percent: number): ChalkInstance {
  if (percent < 60) return chalk.green;
  if (percent < 80) return chalk.yellow;
  return chalk.red;
}

export function makeChalkBar(percent: number, width: number): string {
  const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  const filled = Math.round((clamped / 100) * width);
  const empty = width - filled;
  const color = getUtilizationColor(percent);
  return color('█'.repeat(filled)) + chalk.dim('░'.repeat(empty));
}

export function formatTimeUntil(isoString: string): string {
  if (!isoString) return '';
  const ms = new Date(isoString).getTime() - Date.now();
  if (ms <= 0) return 'now';

  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 && days === 0) parts.push(`${minutes}m`);
  return 'in ' + (parts.join(' ') || '0m');
}

function formatSnapshotTime(isoString?: string): string {
  if (!isoString) return 'unknown time';
  return new Date(isoString).toLocaleString();
}

const QUOTA_BAR_WIDTH = 30;
const QUOTA_LABEL_WIDTH = 9;
const QUOTA_NOW_WIDTH = 4;
const QUOTA_PROJECTED_WIDTH = 9;
const MISSING_VALUE = '—';

interface QuotaTableRow {
  label: string;
  utilization: number;
  projected?: number;
  resetsAt?: string;
}

interface QuotaMetaRow {
  label: string;
  value: string;
  color?: (value: string) => string;
}

function compactResetTime(isoString?: string): string {
  if (!isoString) return MISSING_VALUE;
  const value = formatTimeUntil(isoString);
  return value.startsWith('in ') ? value.slice(3) : value || MISSING_VALUE;
}

function formatColoredPercent(percent: number, width: number): string {
  const rounded = Math.round(percent);
  return getUtilizationColor(rounded)(`${rounded}%`.padStart(width));
}

function formatProjection(percent?: number): string {
  if (percent == null || !Number.isFinite(percent)) {
    return chalk.dim(MISSING_VALUE.padStart(QUOTA_PROJECTED_WIDTH));
  }
  return formatColoredPercent(percent, QUOTA_PROJECTED_WIDTH);
}

function formatAccountIdentity(label?: string, detail?: string): string | null {
  const primary = label?.trim();
  const secondary = detail?.trim();
  if (!primary && !secondary) return null;
  if (!primary) return secondary ?? null;
  if (!secondary || primary === secondary) return primary;
  return `${primary} (${secondary})`;
}

const API_LABELS: Record<ResolvedQuota['runtimeProvider'], string> = {
  claude: 'Anthropic usage API',
  codex: 'Codex usage API',
  zai: 'z.ai quota API',
  gemini: 'Google Code Assist API',
  antigravity: 'Antigravity CLI (/usage)',
};

function capturedSourceLabel(source: ResolvedQuota['capturedSource']): string {
  switch (source) {
    case 'statusline':
      return 'status-line sample';
    case 'api':
      return 'API sample';
    case 'session':
      return 'session sample';
    default:
      return 'snapshot';
  }
}

/**
 * One "Source" row for every provider, driven by the shared resolver's
 * `resolution` so the three legs and `--all` describe their numbers the same way.
 */
function sourceMetaRow(quota: ResolvedQuota): QuotaMetaRow | null {
  switch (quota.resolution) {
    case 'api':
      return { label: 'Source', value: API_LABELS[quota.runtimeProvider] };
    case 'session':
      return {
        label: 'Source',
        value: `local session logs from ${formatSnapshotTime(quota.capturedAt)} (${formatQuotaAge(quota.ageMs)})`,
        color: quota.freshness === 'fresh' ? undefined : chalk.yellow,
      };
    case 'snapshot-fresh':
    case 'snapshot-aging':
    case 'snapshot-stale':
      return {
        label: 'Source',
        value: `cached ${capturedSourceLabel(quota.capturedSource)} from ${formatSnapshotTime(quota.capturedAt)} (${formatQuotaAge(quota.ageMs)})`,
        // A snapshot under five minutes old is as good as live; only older ones get the warning colour.
        color: quota.freshness === 'fresh' ? undefined : chalk.yellow,
      };
    default:
      return null;
  }
}

function resetCreditMetaRows(resetCredits: ResolvedQuota<'codex'>['resetCredits']): QuotaMetaRow[] {
  if (!resetCredits) return [];

  const availableCredits = resetCredits.credits.filter(
    (credit) => credit.status.toLowerCase() === 'available',
  );
  const rows: QuotaMetaRow[] = [
    {
      label: 'Reset Credits',
      value: `${resetCredits.availableCount} available`,
      color: chalk.cyan,
    },
  ];

  for (const credit of availableCredits) {
    rows.push({
      label: 'Expires',
      value: credit.title ? `${credit.expiresAt} - ${credit.title}` : credit.expiresAt,
    });
  }

  return rows;
}

function printQuotaTable(
  title: string,
  rows: QuotaTableRow[],
  metaRows: QuotaMetaRow[] = [],
): void {
  const labelWidth = Math.max(
    QUOTA_LABEL_WIDTH,
    ...rows.map((row) => row.label.length),
    ...metaRows.map((row) => row.label.length),
  );
  const headerLeftWidth = 2 + labelWidth + 1 + QUOTA_BAR_WIDTH;
  const tableWidth =
    headerLeftWidth + 1 + QUOTA_NOW_WIDTH + 1 + QUOTA_PROJECTED_WIDTH + 1 + 'resets'.length;

  process.stdout.write(
    `${chalk.bold(title.padEnd(headerLeftWidth))} ${chalk.dim('now'.padStart(QUOTA_NOW_WIDTH))} ${chalk.dim('projected'.padStart(QUOTA_PROJECTED_WIDTH))} ${chalk.dim('resets')}\n`,
  );
  process.stdout.write(chalk.dim('─'.repeat(Math.max(60, tableWidth)) + '\n'));

  for (const row of rows) {
    const pct = Math.round(row.utilization);
    process.stdout.write(
      `  ${chalk.dim(row.label.padEnd(labelWidth))} ${makeChalkBar(pct, QUOTA_BAR_WIDTH)} ${formatColoredPercent(pct, QUOTA_NOW_WIDTH)} ${formatProjection(row.projected)} ${chalk.dim(compactResetTime(row.resetsAt))}\n`,
    );
  }

  for (const row of metaRows) {
    const color = row.color ?? chalk.dim;
    process.stdout.write(`  ${chalk.dim(row.label.padEnd(labelWidth))} ${color(row.value)}\n`);
  }
}

export async function quotaAction(_opts: Record<string, unknown>, cmd: Command): Promise<void> {
  const globalOpts = cmd.parent!.opts();
  const localOpts = cmd.opts();
  const jsonOutput: boolean = !!globalOpts.json;

  if (
    localOpts.accounts ||
    localOpts.account ||
    localOpts.redeem ||
    localOpts.model ||
    localOpts.used
  ) {
    if (localOpts.all) throw Error('Use --accounts separately from --all.');
    const { accountQuotaAction } = await import('./accountQuota');
    return accountQuotaAction(
      { ...localOpts, provider: localOpts.provider ?? globalOpts.provider },
      jsonOutput,
    );
  }
  if (localOpts.all) {
    await allQuotaAction(globalOpts, localOpts, jsonOutput);
    return;
  }

  // Local --provider overrides the global one
  const rawProvider = localOpts.provider ?? globalOpts.provider;
  const normalizedProvider =
    typeof rawProvider === 'string' ? normalizeProviderAlias(rawProvider) : undefined;
  const providerOpts = normalizedProvider ? { provider: normalizedProvider } : globalOpts;
  quotaProviderChoice(rawProvider);

  // z.ai is an inference-routing target, not a session provider. Short-circuit
  // before resolveProvider() so the user doesn't need --provider opencode.
  if (normalizedProvider === 'zai') {
    await zaiQuotaAction(globalOpts, localOpts, jsonOutput);
    return;
  }

  if (normalizedProvider === 'gemini') {
    await geminiQuotaAction(localOpts, jsonOutput);
    return;
  }

  if (normalizedProvider === 'antigravity') {
    await antigravityQuotaAction(localOpts, jsonOutput);
    return;
  }

  const provider = resolveProvider(providerOpts);

  if (provider.id === 'opencode') {
    // Try z.ai anyway — OpenCode is the only session source that carries
    // z.ai-routed turns today. If z.ai routing is active, show its quota;
    // otherwise emit the legacy "no rate-limit data" message.
    if (await detectZaiRouting()) {
      provider.dispose();
      await zaiQuotaAction(globalOpts, localOpts, jsonOutput);
      return;
    }
    provider.dispose();
    const msg = 'OpenCode does not provide rate-limit data.';
    if (jsonOutput) {
      process.stdout.write(JSON.stringify({ available: false, error: msg }, null, 2) + '\n');
    } else {
      process.stderr.write(chalk.yellow(msg) + '\n');
    }
    process.exitCode = 1;
    return;
  }

  if (provider.id === 'codex') {
    await codexQuotaAction(provider as CodexProvider, globalOpts, jsonOutput);
    return;
  }

  if (provider.id === 'gemini') {
    provider.dispose();
    await geminiQuotaAction(localOpts, jsonOutput);
    return;
  }

  if (provider.id === 'antigravity') {
    provider.dispose();
    await antigravityQuotaAction(localOpts, jsonOutput);
    return;
  }

  // claude-code: shared resolver (fresh snapshot → API → older snapshot)
  provider.dispose();
  await claudeQuotaAction(localOpts, jsonOutput);
}

type ClaudeQuota = ResolvedQuota<'claude-code'>;

/** `--refresh` skips a fresh local sample and asks the provider API first. */
function preferFresh(localOpts: Record<string, unknown>): boolean {
  return !localOpts.refresh;
}

async function claudeQuotaAction(
  localOpts: Record<string, unknown>,
  jsonOutput: boolean,
): Promise<void> {
  const { quota, peak } = await fetchClaudeQuotaPayload(localOpts);

  if (!quota.available) {
    process.exitCode = 1;
    if (jsonOutput) {
      process.stdout.write(JSON.stringify({ ...quota, peak }, null, 2) + '\n');
      return;
    }
    printClaudeQuotaError(quota);
    return;
  }

  if (jsonOutput) {
    process.stdout.write(JSON.stringify({ ...quota, peak }, null, 2) + '\n');
    return;
  }

  printClaudeQuota(quota, peak);
}

/** `Title: message`, with any detail on its own indented line. */
export function quotaFailureText(failure: {
  title?: string;
  message?: string;
  detail?: string;
}): string {
  const head = [failure.title, failure.message].filter(Boolean).join(': ');
  return failure.detail ? `${head}\n  ${failure.detail}` : head;
}

function printClaudeQuotaError(quota: ClaudeQuota): void {
  const descriptor = describeQuotaFailure(quota);
  let msg: string;
  let color = chalk.red;

  if (descriptor) {
    msg = quotaFailureText(descriptor);
    color =
      descriptor.severity === 'warning'
        ? chalk.yellow
        : descriptor.severity === 'info'
          ? chalk.cyan
          : chalk.red;
  } else {
    switch (quota.error) {
      case 'no-credentials':
        msg = 'No Claude Code credentials found. Sign in with `claude` first.';
        break;
      case 'auth-failed':
        msg = 'Authentication failed. Try signing in to Claude Code again.';
        break;
      case 'network-error':
        msg = 'Could not reach the Anthropic API. Check your connection.';
        break;
      default:
        msg = quota.error ?? 'Unknown error fetching quota.';
    }
  }
  process.stderr.write(color(msg) + '\n');
}

function printClaudeQuota(quota: ClaudeQuota, peak: PeakHoursState): void {
  // Live-first identity: reflects the currently logged-in Claude account even
  // after a native `claude /login`, not the stale saved registry pointer.
  const active = resolveActiveClaudeAccount();
  const account = formatAccountIdentity(active.email, active.label);
  if (account) {
    process.stdout.write(chalk.dim(`Account: ${account}\n`));
  }

  printQuotaTable(
    quota.planLabel ? `Subscription Quota (plan: ${quota.planLabel})` : 'Subscription Quota',
    claudeQuotaRows(quota),
    claudeQuotaMetaRows(quota, peak),
  );
}

/**
 * Table rows for a Claude sample: the five-hour window only when the plan has
 * one (Ultra does not), the weekly window, then every extra meter the usage
 * endpoint reported (e.g. a Fable weekly cap), in server order.
 */
function claudeQuotaRows(quota: ClaudeQuota): QuotaTableRow[] {
  const rows: QuotaTableRow[] = [];
  if (quotaWindowApplies(quota.fiveHour)) {
    rows.push({
      label: '5-Hour',
      utilization: quota.fiveHour.utilization,
      projected: quota.projectedFiveHour,
      resetsAt: quota.fiveHour.resetsAt,
    });
  }
  if (quotaWindowApplies(quota.sevenDay)) {
    rows.push({
      label: '7-Day',
      utilization: quota.sevenDay.utilization,
      projected: quota.projectedSevenDay,
      resetsAt: quota.sevenDay.resetsAt,
    });
  }
  for (const row of extraQuotaRows(quota)) {
    rows.push({
      label: row.label,
      utilization: row.utilization,
      projected: row.projected,
      resetsAt: row.resetsAt,
    });
  }
  return rows;
}

function claudeQuotaMetaRows(quota: ClaudeQuota, peak: PeakHoursState): QuotaMetaRow[] {
  const metaRows: QuotaMetaRow[] = [];
  const source = sourceMetaRow(quota);
  if (source) metaRows.push(source);
  if (!quotaWindowApplies(quota.fiveHour)) {
    metaRows.push({
      label: 'Session',
      value: quota.planLabel ? `no 5-hour limit on ${quota.planLabel}` : 'no 5-hour limit',
      color: chalk.cyan,
    });
  }
  for (const row of extraQuotaRows(quota)) {
    const scope = row.scopeModel ?? row.scopeSurface;
    if (!scope || row.allowancePercentOfWeekly === undefined) continue;
    metaRows.push({
      label: scope,
      value: `may use up to ${row.allowancePercentOfWeekly}% of the weekly limit`,
    });
  }
  if (quota.extraUsage) {
    // The balance and the monthly spend limit are separate numbers: a $100
    // balance under a $40 limit can cover only $40 a month.
    const credits = quota.extraUsage;
    metaRows.push({
      label: 'Usage credits',
      value: formatUsageCreditBalance(credits),
      color: credits.enabled ? (value) => value : chalk.dim,
    });
    const spendLimit = formatExtraUsageSpendLimit(credits);
    if (spendLimit) {
      metaRows.push({
        label: 'Spend limit',
        value: spendLimit,
        color: credits.enabled ? (value) => value : chalk.dim,
      });
    }
  }
  // Peak hours drain the five-hour session limit faster; a plan without one
  // (Ultra) is unaffected, so the row would only mislead.
  const peakLine = quotaWindowApplies(quota.fiveHour) ? formatPeakHoursLine(peak) : null;
  if (peakLine) metaRows.push({ label: 'Peak', value: peakLine, color: (value) => value });
  return metaRows;
}

async function fetchClaudeQuotaPayload(
  localOpts: Record<string, unknown>,
): Promise<{ quota: ClaudeQuota; peak: PeakHoursState }> {
  const [quota, peak] = await Promise.all([
    resolveQuota({ providerId: 'claude-code', preferFresh: preferFresh(localOpts) }),
    fetchPeakHoursStatus(),
  ]);
  return { quota, peak };
}

async function codexQuotaAction(
  provider: CodexProvider,
  globalOpts: Record<string, unknown>,
  jsonOutput: boolean,
): Promise<void> {
  // Resolve the live Codex account once: this self-heals the saved pointer to the
  // current login (so the fetched snapshot keys correctly) and yields the display
  // identity reused by printCodexQuota, avoiding a redundant second resolve.
  const resolvedAccount = resolveActiveCodexAccount();
  const quota = await fetchCodexQuotaPayload(provider, globalOpts);

  if (!quota.available) {
    process.exitCode = 1;
    if (jsonOutput) {
      process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    } else {
      process.stderr.write(
        chalk.yellow(quota.error ?? 'Codex rate-limit data is unavailable.') + '\n',
      );
    }
    return;
  }

  if (jsonOutput) {
    process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    return;
  }

  printCodexQuota(quota, resolvedAccount);
}

async function fetchCodexQuotaPayload(
  provider: CodexProvider,
  globalOpts: Record<string, unknown>,
): Promise<ResolvedQuota<'codex'>> {
  const workspacePath = (globalOpts.project as string) || process.cwd();
  try {
    // Callers already self-healed the active pointer (resolveActiveCodexAccount),
    // so the resolver's own account lookup only needs to read it.
    return await resolveQuota({
      providerId: 'codex',
      workspacePath,
      codexProvider: provider,
      // One-shot Codex queries always fetch current utilization and reset credits.
      preferFresh: false,
      selfHeal: false,
    });
  } finally {
    provider.dispose();
  }
}

function printCodexQuota(quota: ResolvedQuota<'codex'>, resolved: ResolvedActiveAccount): void {
  const fiveLabel = quota.fiveHourLabel ?? '5-Hour';
  const sevenLabel = quota.sevenDayLabel ?? '7-Day';
  // Live-first identity (resolved once by the caller): reflects the currently
  // logged-in Codex account even after a native `codex login`, not the stale pointer.
  const account =
    quota.source === 'session'
      ? undefined
      : formatAccountIdentity(resolved.label ?? resolved.email, resolved.email);

  if (account) {
    process.stdout.write(chalk.dim(`Account: ${account}\n`));
  }

  // Show only the windows the plan reports; a weekly-only plan has no second row.
  const rows: QuotaTableRow[] = [];
  if (quotaWindowHasData(quota.fiveHour)) {
    rows.push({
      label: fiveLabel,
      utilization: quota.fiveHour.utilization,
      projected: quota.projectedFiveHour,
      resetsAt: quota.fiveHour.resetsAt,
    });
  }
  if (quotaWindowHasData(quota.sevenDay)) {
    rows.push({
      label: sevenLabel,
      utilization: quota.sevenDay.utilization,
      projected: quota.projectedSevenDay,
      resetsAt: quota.sevenDay.resetsAt,
    });
  }

  const metaRows: QuotaMetaRow[] = [];
  const source = sourceMetaRow(quota);
  if (source) metaRows.push(source);
  if (quota.failure) {
    metaRows.push({
      label: 'Refresh',
      value: quotaFailureText(quota.failure),
      color: chalk.yellow,
    });
  }
  metaRows.push(...resetCreditMetaRows(quota.resetCredits));

  printQuotaTable('Rate Limits', rows, metaRows);
}

// ── z.ai (GLM Coding Plan) ──

/**
 * Heuristic: does the local OpenCode install currently route at z.ai?
 * Used to auto-pick z.ai for `sidekick quota` when no explicit provider is set.
 */
async function detectZaiRouting(): Promise<boolean> {
  try {
    const db = new OpenCodeDatabase(getOpenCodeDataDir());
    if (!db.isAvailable() || !db.open()) return false;
    const rows = db.getAssistantMessagesByProviderId(
      [...ZAI_ROUTING_PROVIDER_IDS],
      Date.now() - 7 * 86_400_000,
    );
    return rows.length > 0;
  } catch {
    return false;
  }
}

async function fetchZaiQuotaPayload(localOpts: Record<string, unknown>): Promise<{
  quota: ResolvedQuota<'zai'>;
  detected: boolean;
}> {
  const [quota, detected] = await Promise.all([
    resolveQuota({ providerId: 'zai', preferFresh: preferFresh(localOpts) }),
    detectZaiRouting(),
  ]);
  return { quota, detected };
}

async function zaiQuotaAction(
  _globalOpts: Record<string, unknown>,
  localOpts: Record<string, unknown>,
  jsonOutput: boolean,
): Promise<void> {
  const { quota } = await fetchZaiQuotaPayload(localOpts);

  if (!quota.available) {
    process.exitCode = 1;
    if (jsonOutput) {
      process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    } else {
      process.stderr.write(chalk.yellow(quota.error ?? 'z.ai quota data is unavailable.') + '\n');
    }
    return;
  }

  if (jsonOutput) {
    process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    return;
  }

  printZaiQuota(quota);
}

function printZaiQuota(quota: ResolvedQuota<'zai'>): void {
  const tier = quota.planType ?? 'auto';
  const title = 'z.ai Coding Plan' + (tier !== 'auto' ? ` (plan: ${tier})` : '');
  const source = sourceMetaRow(quota);

  printQuotaTable(
    title,
    [
      {
        label: quota.fiveHourLabel ?? '5-Hour',
        utilization: quota.fiveHour.utilization,
        projected: quota.projectedFiveHour,
        resetsAt: quota.fiveHour.resetsAt,
      },
      {
        label: quota.sevenDayLabel ?? 'Weekly',
        utilization: quota.sevenDay.utilization,
        projected: quota.projectedSevenDay,
        resetsAt: quota.sevenDay.resetsAt,
      },
    ],
    source ? [source] : [],
  );
}

// ── Gemini CLI (Google Cloud Code Assist) ──

async function fetchGeminiQuotaPayload(localOpts: Record<string, unknown>): Promise<{
  quota: ResolvedQuota<'gemini'>;
  detected: boolean;
}> {
  const detected = hasGeminiOauthCredentials();
  const quota = await resolveQuota({ providerId: 'gemini', preferFresh: preferFresh(localOpts) });
  return { quota, detected };
}

async function geminiQuotaAction(
  localOpts: Record<string, unknown>,
  jsonOutput: boolean,
): Promise<void> {
  const resolvedAccount = resolveActiveGeminiAccount();
  const { quota } = await fetchGeminiQuotaPayload(localOpts);

  if (!quota.available) {
    process.exitCode = 1;
    if (jsonOutput) {
      process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    } else {
      printGeminiQuotaError(quota);
    }
    return;
  }

  if (jsonOutput) {
    process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    return;
  }

  printGeminiQuota(quota, resolvedAccount);
}

function printGeminiQuotaError(quota: ResolvedQuota<'gemini'>): void {
  const descriptor = describeQuotaFailure(quota);
  if (descriptor) {
    const color =
      descriptor.severity === 'warning'
        ? chalk.yellow
        : descriptor.severity === 'info'
          ? chalk.cyan
          : chalk.red;
    process.stderr.write(color(quotaFailureText(descriptor)) + '\n');
    return;
  }
  process.stderr.write(chalk.yellow(quota.error ?? 'Gemini CLI quota data is unavailable.') + '\n');
}

function printGeminiQuota(quota: ResolvedQuota<'gemini'>, resolved: ResolvedActiveAccount): void {
  const account =
    quota.source === 'session'
      ? undefined
      : formatAccountIdentity(resolved.label ?? resolved.email, resolved.email);
  if (account) {
    process.stdout.write(chalk.dim(`Account: ${account}\n`));
  }

  const rows: QuotaTableRow[] = [];
  if (quotaWindowApplies(quota.fiveHour)) {
    rows.push({
      label: quota.fiveHourLabel ?? 'Pro (24h)',
      utilization: quota.fiveHour.utilization,
      projected: quota.projectedFiveHour,
      resetsAt: quota.fiveHour.resetsAt,
    });
  }
  if (quotaWindowApplies(quota.sevenDay)) {
    rows.push({
      label: quota.sevenDayLabel ?? 'Flash (24h)',
      utilization: quota.sevenDay.utilization,
      projected: quota.projectedSevenDay,
      resetsAt: quota.sevenDay.resetsAt,
    });
  }
  for (const row of extraQuotaRows(quota)) {
    rows.push({
      label: row.label,
      utilization: row.utilization,
      projected: row.projected,
      resetsAt: row.resetsAt,
    });
  }

  const metaRows: QuotaMetaRow[] = [];
  const source = sourceMetaRow(quota);
  if (source) metaRows.push(source);

  const title = quota.planLabel
    ? `Gemini CLI Quota (plan: ${quota.planLabel})`
    : 'Gemini CLI Quota';
  printQuotaTable(title, rows, metaRows);
}

// ── Antigravity (`agy`) ──

async function fetchAntigravityQuotaPayload(localOpts: Record<string, unknown> = {}): Promise<{
  quota: ResolvedQuota<'antigravity'>;
  detected: boolean;
}> {
  const detected = isAntigravityCliAvailable() || isAntigravityStatuslineConfigured();
  const quota = await resolveQuota({
    providerId: 'antigravity',
    preferFresh: !localOpts.refresh,
    allowApi: detected || Boolean(localOpts.refresh),
  });
  return { quota, detected };
}

async function antigravityQuotaAction(
  localOpts: Record<string, unknown>,
  jsonOutput: boolean,
): Promise<void> {
  const { quota } = await fetchAntigravityQuotaPayload({
    ...localOpts,
    refresh: localOpts.refresh,
  });

  if (!quota.available) {
    process.exitCode = 1;
    if (jsonOutput) {
      process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    } else {
      printAntigravityQuotaError(quota);
    }
    return;
  }

  if (jsonOutput) {
    process.stdout.write(JSON.stringify(quota, null, 2) + '\n');
    return;
  }

  printAntigravityQuota(quota);
}

function printAntigravityQuotaError(quota: ResolvedQuota<'antigravity'>): void {
  const descriptor = describeQuotaFailure(quota);
  if (descriptor) {
    const color =
      descriptor.severity === 'warning'
        ? chalk.yellow
        : descriptor.severity === 'info'
          ? chalk.cyan
          : chalk.red;
    process.stderr.write(color(quotaFailureText(descriptor)) + '\n');
    return;
  }
  process.stderr.write(chalk.yellow(quota.error ?? ANTIGRAVITY_STATUSLINE_SETUP_HINT) + '\n');
}

function printAntigravityQuota(quota: ResolvedQuota<'antigravity'>): void {
  const rows: QuotaTableRow[] = [];
  if (quotaWindowApplies(quota.fiveHour)) {
    rows.push({
      label: quota.fiveHourLabel ?? '5-Hour',
      utilization: quota.fiveHour.utilization,
      projected: quota.projectedFiveHour,
      resetsAt: quota.fiveHour.resetsAt,
    });
  }
  if (quotaWindowApplies(quota.sevenDay)) {
    rows.push({
      label: quota.sevenDayLabel ?? 'Weekly',
      utilization: quota.sevenDay.utilization,
      projected: quota.projectedSevenDay,
      resetsAt: quota.sevenDay.resetsAt,
    });
  }
  for (const row of extraQuotaRows(quota)) {
    rows.push({
      label: row.label,
      utilization: row.utilization,
      projected: row.projected,
      resetsAt: row.resetsAt,
    });
  }

  const metaRows: QuotaMetaRow[] = [];
  const source = sourceMetaRow(quota);
  if (source) metaRows.push(source);

  const title = quota.planLabel
    ? `Antigravity Quota (plan: ${quota.planLabel})`
    : 'Antigravity Quota';
  printQuotaTable(title, rows, metaRows);
}

async function allQuotaAction(
  globalOpts: Record<string, unknown>,
  localOpts: Record<string, unknown>,
  jsonOutput: boolean,
): Promise<void> {
  const codexProvider = new CodexProvider();
  // Self-heal the live Codex & Gemini accounts once up front and reuse the
  // resolved identities when printing below.
  const resolvedCodex = resolveActiveCodexAccount();
  const resolvedGemini = resolveActiveGeminiAccount();
  // Match each provider's single-query policy; Codex always asks the API first.
  const [{ quota: claude, peak }, codex, zai, gemini, antigravity] = await Promise.all([
    fetchClaudeQuotaPayload(localOpts),
    fetchCodexQuotaPayload(codexProvider, globalOpts),
    fetchZaiQuotaPayload(localOpts),
    fetchGeminiQuotaPayload(localOpts),
    fetchAntigravityQuotaPayload(localOpts),
  ]);
  if (
    !claude.available ||
    !codex.available ||
    (zai.detected && !zai.quota.available) ||
    (gemini.detected && !gemini.quota.available)
  ) {
    process.exitCode = 1;
  }

  if (jsonOutput) {
    process.stdout.write(
      JSON.stringify(
        {
          claude: { ...claude, peak },
          codex,
          zai: zai.quota,
          gemini: gemini.quota,
          antigravity: antigravity.quota,
        },
        null,
        2,
      ) + '\n',
    );
    return;
  }

  // Render all providers from the already-fetched payloads. A failure in one
  // provider must not suppress the others, so each side degrades independently
  // (no process.exit, no re-fetch).
  process.stdout.write(chalk.bold('Claude\n'));
  if (claude.available) {
    printClaudeQuota(claude, peak);
  } else {
    printClaudeQuotaError(claude);
  }

  process.stdout.write('\n' + chalk.bold('Codex\n'));
  if (codex.available) {
    printCodexQuota(codex, resolvedCodex);
  } else {
    process.stderr.write(
      chalk.yellow(codex.error ?? 'Codex rate-limit data is unavailable.') + '\n',
    );
  }

  // Only show Gemini CLI when credentials or a cached snapshot exist.
  if (gemini.detected || gemini.quota.available) {
    process.stdout.write('\n' + chalk.bold('Gemini CLI\n'));
    if (gemini.quota.available) {
      printGeminiQuota(gemini.quota, resolvedGemini);
    } else {
      printGeminiQuotaError(gemini.quota);
    }
  }

  // Show Antigravity when a snapshot exists, `agy` CLI is installed, or statusLine is configured.
  if (antigravity.quota.available || antigravity.detected) {
    process.stdout.write('\n' + chalk.bold('Antigravity\n'));
    if (antigravity.quota.available) {
      printAntigravityQuota(antigravity.quota);
    } else {
      printAntigravityQuotaError(antigravity.quota);
    }
  }

  // Only show z.ai when API quota is available or z.ai traffic was detected.
  if (zai.detected || zai.quota.available) {
    process.stdout.write('\n' + chalk.bold('z.ai\n'));
    if (zai.quota.available) {
      printZaiQuota(zai.quota);
    } else {
      process.stderr.write(
        chalk.yellow(zai.quota.error ?? 'z.ai quota data is unavailable.') + '\n',
      );
    }
  }
}
