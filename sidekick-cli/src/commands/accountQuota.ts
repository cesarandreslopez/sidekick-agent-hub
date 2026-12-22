import { createInterface } from 'node:readline/promises';
import {
  getAccountQuotaReport,
  profilesForQuota,
  useQuotaReset,
  type AccountProviderId,
  type ComparisonWindow,
} from 'sidekick-shared';
import { quotaProviderChoice } from '../options';

function until(iso: string) {
  const minutes = Math.ceil((Date.parse(iso) - Date.now()) / 60000);
  return minutes <= 0 ? 'refresh due' : Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm';
}
export function meter(w: ComparisonWindow, used: boolean) {
  if (w.expired) return w.label + '  Reset since last check · refresh needed';
  const value = used ? w.used : 100 - w.used;
  const ticks = Math.round(value / 5);
  const bar: string[] = Array.from({ length: 20 }, (_, i) => (i < ticks ? '█' : '░'));
  if (w.elapsed !== undefined)
    bar[Math.max(0, Math.min(19, Math.round((used ? w.elapsed : 100 - w.elapsed) / 5)))] = '│';
  return (
    w.label +
    '  ' +
    bar.join('') +
    ' ' +
    Math.round(value) +
    '% ' +
    (used ? 'used' : 'left') +
    (w.resetsAt ? ' · resets in ' + until(w.resetsAt) : '')
  );
}
export async function accountQuotaAction(o: Record<string, unknown>, json: boolean) {
  const provider = quotaProviderChoice(o.provider);
  if (provider && !['auto', 'codex', 'claude-code', 'gemini'].includes(provider))
    throw Error('Choose claude-code, codex or gemini for saved accounts.');
  const options = {
    provider: provider === 'auto' ? undefined : (provider as AccountProviderId | undefined),
    account: o.account as string | undefined,
    model: o.model as string | undefined,
    refresh: !!o.refresh,
  };
  if (o.redeem) {
    if (
      !options.provider ||
      !options.account ||
      json ||
      !process.stdin.isTTY ||
      !process.stdout.isTTY
    )
      throw Error(
        'Redeeming requires --provider and --account in an interactive terminal without --json.',
      );
    const [p] = profilesForQuota(options);
    const outcome = await useQuotaReset(p, async (choices) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        console.log(
          'Active ' + p.providerId + ' account ' + p.id + ' · ' + (p.label ?? p.email ?? ''),
        );
        choices.forEach((choice, i) => console.log(i + 1, choice));
        const answer = await rl.question('Choose one credit by number, or Enter to cancel › ');
        const i = Number(answer) - 1;
        if (!Number.isInteger(i) || !choices[i]) return -1;
        const confirm = await rl.question(
          'Spend one ' + choices[i] + ' credit? Type RESET to confirm › ',
        );
        return confirm === 'RESET' ? i : -1;
      } finally {
        rl.close();
      }
    });
    console.log(outcome);
    return;
  }
  const report = await getAccountQuotaReport(options);
  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(
    report.available +
      ' of ' +
      report.accounts.length +
      ' accounts confirmed available' +
      (report.next ? ' · next expected recovery in ' + until(report.next) : ''),
  );
  for (const pool of report.pools)
    console.log(
      pool.provider +
        ' ' +
        pool.label +
        ' · estimated ' +
        pool.remaining +
        '% left (' +
        pool.count +
        '/' +
        pool.total +
        ' accounts)',
    );
  for (const r of report.accounts) {
    console.log(
      '\n' +
        [
          r.provider,
          r.label,
          r.active ? 'current' : null,
          r.plan,
          r.source,
          r.blockedBy ? 'limited by ' + r.blockedBy.join(', ') : r.status,
          r.checkedAt ? r.freshness + ' · ' + r.checkedAt : null,
        ]
          .filter(Boolean)
          .join(' · '),
    );
    if (r.issue) console.log('  ' + r.issue + (r.retryAt ? ' · retry in ' + until(r.retryAt) : ''));
    for (const w of r.windows) console.log('  ' + meter(w, !!o.used));
    if (r.reopensAt) console.log('  Expected recovery in ' + until(r.reopensAt));
    if (r.credits !== undefined)
      console.log('  Reset credits ' + r.credits + ' · ' + r.resets?.join(', '));
  }
  for (const s of report.externalSources) {
    console.log('\nExternal · ' + [s.label, s.issue, s.checkedAt].filter(Boolean).join(' · '));
    for (const w of s.windows) console.log('  ' + meter(w, !!o.used));
  }
  if (report.accounts.length) console.log('\n│ marks even pace. Use --refresh for a new reading.');
}
