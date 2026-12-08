// 🩺 Doctor / coach export (Phase 20, D-383, D-636…D-638): one HTML file you hand over yourself, never uploaded.
// Patterns only: best hours, the 🪞 mirror, put-offs, breaks, bedtimes (+ 👻 ghost totals). No task titles, no names:
// put-offs are counted, not listed, and ghost reasons stay out (they often name people).
import { useState } from 'react';
import type { StatsView } from '../shared/types.ts';
import { getJson } from './bits.tsx';

const RANGES: [number, string][] = [
  [7, '1 week'],
  [28, '4 weeks'],
  [60, '2 months'],
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MINDS: [string, string][] = [
  ['blaze', '🔥 urgency'],
  ['drift', '🌊 momentum'],
  ['sage', '☯️ old debts'],
  ['muse', '🎨 interest'],
  ['you', '🙋 your own call'],
];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim() : `${min} min`);
/** put-offs run long: hours under 2 days, days after */
const waitText = (h: number) => (h >= 48 ? `${Math.round(h / 24)} days` : hm(Math.round(h * 60)));
const dayName = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

function table(head: string[], rows: (string | number)[][]): string {
  if (!rows.length) return '<p class="none">Nothing recorded in this range.</p>';
  return `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(String(c))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export function exportHtml(s: StatsView, now = Date.now()): string {
  const from = new Date(now - (s.days - 1) * 86_400_000);
  const range = `${from.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} – ${new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;

  // 🕒 best hours: weekday × hour heat map, only the hours anyone worked
  const maxH = Math.max(1, ...s.hours.flat());
  const used = Array.from({ length: 24 }, (_, h) => h).filter((h) => s.hours.some((d) => d[h] > 0));
  const heat = used.length
    ? `<table class="heat"><thead><tr><th></th>${used.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${s.hours
        .map((row, d) => `<tr><th>${DAYS[d]}</th>${used.map((h) => `<td style="background:rgba(57,135,229,${(row[h] / maxH).toFixed(2)})" title="${row[h]} min">${row[h] || ''}</td>`).join('')}</tr>`)
        .join('')}</tbody></table><p class="note">Active minutes per hour of the day (summed over the range). Darker = more.</p>`
    : '<p class="none">Nothing recorded in this range.</p>';

  // 🪞 mirror: tasks' estimates vs reality + whose advice was followed
  const est = s.estimates.length
    ? `<p>${s.estimates.length} finished tasks had an estimate from when they were started. Median: they took <b>${s.estimateBias! >= 0 ? `${s.estimateBias}% longer` : `${-s.estimateBias!}% less`}</b> than estimated; a typical miss was ${s.estimateError}%.</p>`
    : '<p class="none">No finished tasks with an estimate in this range.</p>';
  const follow = s.crew.reduce((acc, w) => (MINDS.forEach(([k]) => (acc[k] = (acc[k] ?? 0) + ((w as any)[k] ?? 0))), acc), {} as Record<string, number>);
  const followN = Object.values(follow).reduce((a, b) => a + b, 0);

  // 🐢 put-offs: counted, never named
  const waited = s.drag.map((x) => x.waitedH);
  const still = s.drag.filter((x) => !x.started).length;

  const breaks = s.breaks.filter((b) => b.earned || b.taken);
  const care = (s.care ?? []).filter((c) => c.water || c.stretch);
  const ghosts = s.ghosts.days.filter((d) => d.count);

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Work patterns · ${esc(range)}</title>
<style>
body { font: 15px/1.5 system-ui, sans-serif; color: #1d2230; max-width: 860px; margin: 32px auto; padding: 0 20px; }
h1 { font-size: 22px; margin-bottom: 0; } h2 { font-size: 17px; margin-top: 28px; border-bottom: 1px solid #dde1ea; padding-bottom: 4px; }
.sub, .note, .none { color: #667; font-size: 13px; } table { border-collapse: collapse; margin: 8px 0; }
th, td { padding: 3px 8px; text-align: left; border-bottom: 1px solid #eef0f4; font-size: 13px; }
.heat td { width: 26px; text-align: center; font-size: 11px; border: 1px solid #fff; } .heat th { font-weight: 500; color: #556; }
@media print { body { margin: 0; } }
</style></head><body>
<h1>Work patterns</h1>
<p class="sub">${esc(range)} · made by VS-Stagent on ${new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Patterns only: no task names. Not a diagnosis, just what the app saw.</p>

<h2>🕒 Best hours</h2>${heat}

<h2>🪞 Mirror</h2>${est}
${followN ? `<p>Which kind of advice was followed when picking the next thing (${followN} choices):</p>${table(['', 'Share'], MINDS.filter(([k]) => follow[k]).map(([k, l]) => [l, `${Math.round((follow[k] / followN) * 100)}%`]))}` : '<p class="none">No choices recorded in this range.</p>'}

<h2>🐢 Put-offs</h2>
${s.drag.length ? `<p>${s.drag.length} tasks. Median wait before starting: <b>${waitText(median(waited))}</b>, longest ${waitText(Math.max(...waited))}. ${still} still not started.</p>` : '<p class="none">Nothing recorded in this range.</p>'}

<h2>🧘 Breaks</h2>
${table(['Day', 'Break minutes earned', 'Taken'], breaks.map((b) => [dayName(b.day), b.earned, b.taken]))}
${care.length ? `<p>Water / stretch reminders done:</p>${table(['Day', '💧 Water', '🧘 Stretch'], care.map((c) => [dayName(c.day), c.water, c.stretch]))}` : ''}

<h2>🌙 Bedtimes</h2>
${s.bedtime ? `<p>Last ${s.bedtime.nights} nights: <b>${s.bedtime.lateNights}</b> past the set bedtime${s.bedtime.lateNights ? `, on average ${hm(s.bedtime.avgMin)} late` : ''}.</p>` : '<p class="none">The bedtime reminder is off, so nothing was recorded.</p>'}

<h2>👻 Interruptions</h2>
${ghosts.length ? `${table(['Day', 'Times', 'Minutes'], ghosts.map((d) => [dayName(d.day), d.count, d.min]))}<p class="note">Times the user marked being pulled away by something. Usually ${s.ghosts.perWorkDay} min a work day (last 2 weeks). Reasons are left out on purpose.</p>` : '<p class="none">None marked in this range.</p>'}
</body></html>`;
}

/** 📊 the button: pick a range, get one file (D-637, D-638) */
export function ExportButton() {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(28);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const s: StatsView = await getJson(`/api/stats?days=${days}`);
      const url = URL.createObjectURL(new Blob([exportHtml(s)], { type: 'text/html' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `work-patterns-${new Date().toLocaleDateString('en-CA')}.html` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="export-wrap">
      <button className={`btn ${open ? 'on' : ''}`} title="One HTML file of your patterns for a doctor or coach. No task names. Never uploaded: you hand it over." onClick={() => setOpen(!open)}>
        <span className="dark-emoji">🩺</span> Export
      </button>
      {open && (
        <span className="export-menu">
          <span className="muted small">Range:</span>
          <span className="seg">
            {RANGES.map(([d, l]) => (
              <button key={d} className={`btn ${days === d ? 'on' : ''}`} onClick={() => setDays(d)}>
                {l}
              </button>
            ))}
          </span>
          <button className="btn primary" disabled={busy} onClick={go}>
            {busy ? '…' : 'Download'}
          </button>
        </span>
      )}
    </span>
  );
}
