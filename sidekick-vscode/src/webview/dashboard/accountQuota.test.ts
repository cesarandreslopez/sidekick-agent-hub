// @vitest-environment happy-dom
import { it, expect, vi } from 'vitest';
import { setupAccountQuota } from './accountQuota';
it('renders external labels as text, toggles percentages and only refreshes on request', () => {
  vi.useFakeTimers();
  try {
    document.body.innerHTML =
      '<section id="aq-panel"><button id="aq-refresh"></button><button id="aq-toggle"></button><input id="aq-model"><div id="aq-body"></div></section>';
    const send = vi.fn();
    const paint = setupAccountQuota(send);
    paint({
      version: 1,
      available: 0,
      next: undefined,
      pools: [],
      accounts: [],
      externalSources: [
        { label: '<img src=x>', windows: [{ label: 'Weekly', used: 30, expired: false }] },
      ],
    });
    expect(document.querySelector('img')).toBeNull();
    expect(document.body.textContent).toContain('70% left');
    document.getElementById('aq-toggle')!.click();
    expect(document.body.textContent).toContain('30% used');
    expect(send).not.toHaveBeenCalled();
    document.getElementById('aq-refresh')!.click();
    expect(send).toHaveBeenCalledWith(true, '');
  } finally {
    vi.useRealTimers();
    document.body.replaceChildren();
  }
});
