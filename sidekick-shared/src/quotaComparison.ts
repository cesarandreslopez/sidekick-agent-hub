import {
  classifyQuotaFreshness,
  extraQuotaRows,
  FIVE_HOUR_WINDOW_MS,
  SEVEN_DAY_WINDOW_MS,
  type QuotaState,
  type QuotaWindow,
} from './quota';
import type { SavedAccountProfile } from './accountRegistry';

export interface ComparisonWindow {
  label: string;
  used: number;
  resetsAt?: string;
  duration?: number;
  scope?: string;
  expired: boolean;
  elapsed?: number;
}
export interface AccountQuotaRow {
  provider: SavedAccountProfile['providerId'];
  id: string;
  label: string;
  active: boolean;
  plan?: string;
  checkedAt?: string;
  freshness: 'fresh' | 'aging' | 'stale' | 'unknown';
  source?: string;
  windows: ComparisonWindow[];
  status: 'available' | 'limited' | 'unknown';
  blockedBy?: string[];
  issue?: string;
  retryAt?: string;
  reopensAt?: string;
  credits?: number;
  resets?: string[];
  identity?: string;
}
export interface CapacityPool {
  provider: string;
  label: string;
  remaining: number;
  count: number;
  total: number;
}
export function safeLabel(text: string) {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 100);
}
export function comparisonWindow(
  label: string,
  w: QuotaWindow,
  now: number,
  duration = w.windowMs,
  scope?: string,
): ComparisonWindow {
  const reset = Date.parse(w.resetsAt);
  const known = Number.isFinite(reset) && reset > 946684800000;
  const expired = known && reset <= now;
  const elapsed =
    known && !expired && duration && reset - now <= duration
      ? 100 * (1 - (reset - now) / duration)
      : undefined;
  return {
    label: safeLabel(label),
    used: Math.min(100, Math.max(0, w.utilization)),
    resetsAt: known ? w.resetsAt : undefined,
    duration,
    scope,
    expired,
    elapsed,
  };
}
const token = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
export function accountRow(
  profile: SavedAccountProfile,
  active: boolean,
  quota: QuotaState | null,
  now: number,
  model?: string,
  issue?: string,
  retryAt?: string,
): AccountQuotaRow {
  const provider = profile.providerId;
  const windows: ComparisonWindow[] = [];
  const captured = Date.parse(quota?.capturedAt ?? '');
  const freshness = quota ? classifyQuotaFreshness(now - captured) : 'unknown';
  if (quota?.available) {
    const extra = extraQuotaRows(quota);
    if (provider !== 'gemini' || !extra.length) {
      if (!quota.fiveHour.absent)
        windows.push(
          comparisonWindow(
            quota.fiveHourLabel ?? '5-Hour',
            quota.fiveHour,
            now,
            quota.fiveHour.windowMs ?? FIVE_HOUR_WINDOW_MS,
          ),
        );
      if (!quota.sevenDay.absent)
        windows.push(
          comparisonWindow(
            quota.sevenDayLabel ?? 'Weekly',
            quota.sevenDay,
            now,
            quota.sevenDay.windowMs ?? SEVEN_DAY_WINDOW_MS,
          ),
        );
    }
    for (const w of extra)
      windows.push(
        comparisonWindow(w.label, w, now, w.windowMs, w.scopeModel || w.scopeSurface || w.label),
      );
  }
  const relevant = windows.filter(
    (w) =>
      !w.scope ||
      !!(
        model &&
        token(w.scope) &&
        token(model) &&
        (token(model).includes(token(w.scope)) || token(w.scope).includes(token(model)))
      ),
  );
  const unknownModel =
    !!model &&
    ((provider === 'codex' && /^(claude|gemini|opus|sonnet|haiku|fable)/i.test(model)) ||
      (provider === 'claude-code' && /^(gpt|gemini|codex)/i.test(model)));
  const blocked = relevant.filter((w) => !w.expired && w.used >= 100);
  const trusted = !unknownModel && !issue && freshness === 'fresh' && relevant.length > 0;
  const status = !trusted
    ? 'unknown'
    : blocked.length
      ? 'limited'
      : relevant.some((w) => w.expired || !Number.isFinite(w.used))
        ? 'unknown'
        : 'available';
  const reopensAt =
    status === 'limited' && blocked.every((w) => w.resetsAt)
      ? new Date(Math.max(...blocked.map((w) => Date.parse(w.resetsAt!)))).toISOString()
      : undefined;
  const name = profile.label || profile.email || profile.id;
  const credits = quota?.resetCredits;
  return {
    provider,
    id: profile.id,
    label: safeLabel(name.includes('@') ? name.slice(0, 1) + '…@' + name.split('@').pop() : name),
    active,
    plan:
      safeLabel(quota?.planLabel || quota?.planType || profile.metadata?.planType || '') ||
      undefined,
    checkedAt: quota?.capturedAt,
    source: quota?.capturedSource ?? quota?.source,
    freshness,
    windows,
    status,
    ...(status === 'limited' ? { blockedBy: blocked.map((w) => w.label) } : {}),
    reopensAt,
    issue:
      issue ??
      (unknownModel
        ? 'Different model family'
        : !quota
          ? 'Refresh to check quota'
          : provider === 'gemini' && !relevant.length
            ? 'Select a model to check availability'
            : undefined),
    retryAt,
    credits: credits?.availableCount,
    resets: credits?.credits
      .filter(
        (c) =>
          c.status.toLowerCase() === 'available' && (!c.expiresAt || Date.parse(c.expiresAt) > now),
      )
      .map((c) => safeLabel(c.title || c.resetType || 'Reset') + ' ×' + (c.remaining ?? 1)),
  };
}

// Only equivalent plan windows contribute. Session multipliers don't establish
// the relative size of Claude's weekly quotas.
export function poolCapacity(rows: AccountQuotaRow[]): CapacityPool[] {
  const groups = new Map<
    string,
    { pool: CapacityPool; weight: number; sum: number; identities: Set<string> }
  >();
  for (const r of rows) {
    if (r.status === 'unknown' || !r.identity) continue;
    for (const w of r.windows) {
      const session = w.duration === FIVE_HOUR_WINDOW_MS;
      if (w.scope || w.expired || (!session && w.duration !== SEVEN_DAY_WINDOW_MS)) continue;
      const plan = token(r.plan ?? '');
      const weights: Record<string, number> =
        r.provider === 'codex'
          ? {
              plus: 1,
              pro100: 5,
              pro200: 20,
              chatgptplussubscription: 1,
              chatgptpro100subscription: 5,
              chatgptpro200subscription: 20,
            }
          : r.provider === 'claude-code' && session
            ? { pro: 1, max: 5, ultra: 20 }
            : {};
      const weight = weights[plan];
      if (!Number.isFinite(weight)) continue;
      const key = r.provider + '-' + w.duration;
      const group = groups.get(key) ?? {
        pool: {
          provider: r.provider,
          label: session ? '5-Hour' : 'Weekly',
          remaining: 0,
          count: 0,
          total: rows.filter((other) => other.provider === r.provider).length,
        },
        weight: 0,
        sum: 0,
        identities: new Set<string>(),
      };
      if (group.identities.has(r.identity)) continue;
      group.identities.add(r.identity);
      group.pool.count++;
      group.weight += weight;
      group.sum += weight * (r.status === 'limited' && session ? 0 : 100 - w.used);
      group.pool.remaining = Math.round(group.sum / group.weight);
      groups.set(key, group);
    }
  }
  return [...groups.values()].map((g) => g.pool).filter((p) => p.count >= 2);
}
export function accountQuotaSummary(row?: AccountQuotaRow) {
  if (!row) return '';
  if (row.issue) return row.issue;
  const windows = row.windows
    .filter((w) => !w.scope)
    .map((w) => w.label + ' ' + (w.expired ? 'reset' : Math.round(100 - w.used) + '% left'));
  return (
    [
      row.status === 'limited' ? 'Limit reached' : undefined,
      ...windows,
      row.issue ?? (row.freshness === 'fresh' ? undefined : row.freshness),
    ]
      .filter(Boolean)
      .join(' · ') || 'See model limits'
  );
}
