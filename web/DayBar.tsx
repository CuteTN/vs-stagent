import type { DayBarView, DayMark } from '../shared/types.ts';
import { dur, hhmm } from './bits.tsx';

// 🕯️ the day bar (D-772, D-783, D-784): a thin candle along the header's bottom edge, last bedtime → next bedtime.
// What's burnt is behind you; the flame is now. Visual only: hover a mark for what + when, nothing to click.

const MERGE = 10 * 60_000; // marks closer than this would sit on top of each other: one mark, every line in its tooltip

function when(t: number, now: number): string {
  const day = new Date(t).toDateString() === new Date(now).toDateString() ? '' : `${new Date(t).toLocaleDateString('en-GB', { weekday: 'short' })} `;
  const min = Math.round((t - now) / 60_000);
  const rel = Math.abs(min) < 1 ? 'now' : min > 0 ? `in ${dur(min)}` : `${dur(-min)} ago`;
  return `${day}${hhmm(t)} (${rel})`;
}

export function DayBar({ bar, now }: { bar?: DayBarView; now: number }) {
  if (!bar || bar.to <= bar.from) return null;
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - bar.from) / (bar.to - bar.from)) * 100));
  const groups: DayMark[][] = [];
  for (const m of bar.marks) {
    const last = groups.at(-1);
    if (last && m.at - last[0].at < MERGE) last.push(m);
    else groups.push([m]);
  }
  // a tick on each whole hour (local time), so the bar reads like a ruler
  const hours: number[] = [];
  const h = new Date(bar.from);
  h.setMinutes(0, 0, 0);
  for (h.setHours(h.getHours() + 1); h.getTime() < bar.to; h.setHours(h.getHours() + 1)) hours.push(h.getTime());
  const late = now > bar.to;
  const left = Math.round((bar.to - now) / 60_000);
  return (
    <div className={`day-bar ${late ? 'late' : ''}`}>
      <div className="day-burnt" style={{ width: `${pct(now)}%` }} />
      {hours.map((t) => (
        <span key={t} className={`day-hour ${new Date(t).getHours() % 6 === 0 ? 'big' : ''}`} style={{ left: `${pct(t)}%` }} />
      ))}
      {groups.map((g) => (
        <span
          key={`${g[0].at}-${g[0].kind}`}
          className={`day-mark ${g.some((m) => m.kind === 'bedtime') ? 'bedtime' : g[0].kind} ${g.at(-1)!.at < now ? 'past' : ''}`}
          style={{ left: `${pct(g[0].at)}%` }}
          title={g.map((m) => `${m.text} · ${when(m.at, now)}`).join('\n')}
        />
      ))}
      <span
        className="day-now"
        style={{ left: `${pct(now)}%` }}
        title={late ? `Now ${hhmm(now)} · ${dur(-left)} past bedtime` : `Now ${hhmm(now)} · ${dur(left)} until bedtime`}
      />
    </div>
  );
}
