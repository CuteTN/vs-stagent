import { saveState, state } from './state.ts';
import { isWorkDay, setDaysOffLive } from '../shared/settings.ts';
import { parseWhen } from '../shared/when.ts';
import { emit } from './events.ts';

/** the shared live copy the work-time math reads (ledger, start-by, streaks) */
export const syncDaysOff = () => setDaysOffLive(state.daysOff);

// ⛱️ Days off (wiki/coach.md, D-296…D-300, D-390, D-478): whole days, 'YYYY-MM-DD' local. No limit, honesty only.

export const dayKey = (t: number) => new Date(t).toLocaleDateString('en-CA');
/** a real calendar day, not just the shape (no 2026-02-30) */
const realDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && dayKey(new Date(`${d}T12:00`).getTime()) === d;

export const isDayOff = (t: number) => state.daysOff.includes(dayKey(t));

/**
 * Add or remove days: today or later, plus yesterday as the grace day (D-390). Older days are refused, not skipped,
 * so the caller can say why. Returns the days that really changed.
 */
export function setDaysOff(days: unknown, on: boolean): { changed: string[] } | { error: string } {
  const list = Array.isArray(days) ? days : [days];
  if (!list.length || list.length > 366 || !list.every(realDay)) return { error: 'days as YYYY-MM-DD please' };
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const grace = dayKey(y.getTime());
  const old = list.filter((d) => d < grace);
  if (old.length) return { error: `too far back: ${old.join(', ')} (only yesterday or later)` };
  const have = new Set(state.daysOff);
  const changed = [...new Set(list)].filter((d) => have.has(d) !== on);
  if (!changed.length) return { changed };
  for (const d of changed) on ? have.add(d) : have.delete(d);
  state.daysOff = [...have].sort();
  syncDaysOff();
  saveState();
  const at = Date.now();
  for (const day of changed) emit({ type: 'dayoff:set', day, on, at, daysOff: [...state.daysOff] });
  return { changed };
}

/** 🐠 Import (D-550): merges, any date (a backup brings the past back too). Returns how many were new. */
export function importDaysOff(list: unknown): number {
  if (!Array.isArray(list)) return 0;
  const have = new Set(state.daysOff);
  const add = list.slice(0, 10_000).filter((d) => realDay(d) && !have.has(d));
  if (!add.length) return 0;
  state.daysOff = [...new Set([...state.daysOff, ...add])].sort();
  syncDaysOff();
  saveState();
  return add.length;
}

/**
 * 👽 Lazer's words → days: "fri", "tomorrow", "20/11", "2026-11-20", and ranges "mon..fri" / "20/11..24/11"
 * (a range keeps only your ⚙ work days, D-300). Same date rules as quick-add.
 */
export function parseDays(text: unknown): string[] | { error: string } {
  const words = String(text ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  const one = (w: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
    const d = w === 'today' ? Date.now() : parseWhen(`x ${w}`).due;
    return d ? dayKey(d) : undefined;
  };
  const out: string[] = [];
  for (const w of words) {
    const [a, b] = w.split('..');
    const from = one(a);
    if (!from) return { error: `can't read "${a}" as a day` };
    if (b === undefined) {
      out.push(from);
      continue;
    }
    let to = one(b);
    if (!to) return { error: `can't read "${b}" as a day` };
    // "mon..fri" said on a Friday: fri = today, mon = next week → the end rolls on to the first one after the start
    for (let i = 0; to < from && i < 53; i++) to = dayKey(new Date(`${to}T12:00`).getTime() + 7 * 86_400_000);
    if (to < from) return { error: `"${w}" ends before it starts` };
    for (const d = new Date(`${from}T12:00`); dayKey(d.getTime()) <= to && out.length < 366; d.setDate(d.getDate() + 1)) if (isWorkDay(d)) out.push(dayKey(d.getTime()));
  }
  return out.length ? out : { error: 'which days? e.g. fri, 20/11, mon..fri' };
}
