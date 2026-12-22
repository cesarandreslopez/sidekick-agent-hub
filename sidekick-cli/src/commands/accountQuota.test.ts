import { it, expect } from 'vitest';
import { accountQuotaAction, meter } from './accountQuota';
it('switches the bar and pace marker between remaining and used', () => {
  const w = { label: 'Weekly', used: 30, expired: false, elapsed: 20 };
  expect(meter(w, false)).toContain('70% left');
  expect(meter(w, true)).toContain('30% used');
  expect(meter(w, true)).toContain('│');
  expect(meter({ ...w, expired: true }, false)).not.toContain('%');
});
it('refuses noninteractive redemption before profile access', async () => {
  await expect(
    accountQuotaAction({ provider: 'codex', account: 'work', redeem: true }, true),
  ).rejects.toThrow(/interactive/);
});
