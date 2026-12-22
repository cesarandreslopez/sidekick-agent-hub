import type { AccountQuotaReport, ComparisonWindow } from 'sidekick-shared/browser';

function span(value: string, cls = '') {
  const node = document.createElement('span');
  node.textContent = value;
  node.className = cls;
  return node;
}
function countdown(iso: string) {
  const mins = Math.ceil((Date.parse(iso) - Date.now()) / 60000);
  if (mins <= 0) return 'refresh due';
  return (mins >= 60 ? Math.floor(mins / 60) + 'h ' : '') + (mins % 60) + 'm';
}
function meter(window: ComparisonWindow, used: boolean) {
  const row = document.createElement('div');
  row.className = 'aq-meter';
  row.append(span(window.label));
  if (window.expired) {
    row.append(span('Reset · refresh needed', 'aq-note'));
    return row;
  }
  const value = used ? window.used : 100 - window.used;
  const track = span('', 'aq-track');
  const fill = span('', 'aq-fill');
  fill.style.width = value + '%';
  track.append(fill);
  if (window.elapsed !== undefined) {
    const pace = span('', 'aq-pace');
    pace.style.left = (used ? window.elapsed : 100 - window.elapsed) + '%';
    track.append(pace);
    track.title = 'Even pace · ' + Math.round(window.elapsed) + '% of window elapsed';
  }
  row.append(track, span(Math.round(value) + '% ' + (used ? 'used' : 'left')));
  if (window.resetsAt) {
    const time = span(countdown(window.resetsAt), 'aq-note');
    time.title = 'Resets ' + new Date(window.resetsAt).toLocaleString();
    row.append(time);
  }
  return row;
}
export function setupAccountQuota(send: (refresh: boolean, model: string) => void) {
  const root = document.getElementById('aq-panel');
  const body = document.getElementById('aq-body');
  const refresh = document.getElementById('aq-refresh') as HTMLButtonElement;
  const toggle = document.getElementById('aq-toggle') as HTMLButtonElement;
  const model = document.getElementById('aq-model') as HTMLInputElement;
  let report: AccountQuotaReport | undefined;
  let used = false;
  function paint() {
    if (!root || !body || !report) return;
    const { accounts, available, next, pools, externalSources } = report;
    root.hidden = !accounts.length && !externalSources.length;
    body.replaceChildren();
    if (accounts.length)
      body.append(
        span(
          available +
            ' of ' +
            accounts.length +
            ' confirmed available' +
            (next ? ' · next recovery in ' + countdown(next) : ''),
          'aq-summary',
        ),
      );
    for (const pool of pools)
      body.append(
        span(
          pool.provider +
            ' · ' +
            pool.label +
            ' ≈ ' +
            pool.remaining +
            '% left · ' +
            pool.count +
            '/' +
            pool.total +
            ' accounts',
          'aq-note',
        ),
      );
    for (const r of accounts) {
      const card = document.createElement('div');
      card.className = 'aq-card ' + r.status;
      const title = span(
        [r.label, r.active ? 'Current' : '', r.provider, r.plan].filter(Boolean).join(' · '),
        'aq-name',
      );
      card.append(
        title,
        span(
          r.status === 'limited'
            ? 'Limited by ' +
                (r.blockedBy?.join(', ') ?? 'plan') +
                (r.reopensAt ? ' · resets in ' + countdown(r.reopensAt) : '')
            : r.status === 'available'
              ? 'Available'
              : 'Unconfirmed',
          'aq-status',
        ),
      );
      for (const w of r.windows) card.append(meter(w, used));
      const note = [
        r.issue,
        r.retryAt && r.issue ? 'retry in ' + countdown(r.retryAt) : '',
        r.checkedAt ? r.freshness + ' · ' + new Date(r.checkedAt).toLocaleTimeString() : '',
        r.credits ? 'Resets ' + r.credits + ' · ' + r.resets?.join(', ') : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (note) card.append(span(note, 'aq-note'));
      body.append(card);
    }
    for (const s of externalSources) {
      const card = document.createElement('div');
      card.className = 'aq-card';
      card.append(span('External · ' + s.label, 'aq-name'));
      for (const w of s.windows) card.append(meter(w, used));
      card.append(
        span(
          [s.issue, s.checkedAt && new Date(s.checkedAt).toLocaleString()]
            .filter(Boolean)
            .join(' · '),
          'aq-note',
        ),
      );
      body.append(card);
    }
  }
  if (root && body) {
    refresh.onclick = () => {
      refresh.disabled = true;
      refresh.textContent = 'Checking…';
      send(true, model.value);
    };
    toggle.onclick = () => {
      used = !used;
      toggle.textContent = used ? 'Show remaining' : 'Show used';
      paint();
    };
    model.onchange = () => send(false, model.value);
    setInterval(() => {
      if (!document.hidden && !refresh.disabled && !root.hidden) send(false, model.value);
    }, 60000);
  }
  return (data?: AccountQuotaReport) => {
    if (!body || !root) return;
    refresh.disabled = false;
    refresh.textContent = 'Refresh';
    if (!data) {
      root.hidden = false;
      body.textContent = 'Could not read quota. Retry refresh.';
      return;
    }
    report = data;
    paint();
  };
}
