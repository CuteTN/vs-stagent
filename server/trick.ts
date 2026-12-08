import type { TrickView } from '../shared/types.ts';
import { isOnDuty } from '../shared/settings.ts';
import { NO_REPEAT_WEEKS, TRICK_METRICS, TRICKS, trickById, type TrickMetric } from '../shared/tricks.ts';
import { allWins } from './coach.ts';
import { dayKey } from './daysoff.ts';
import { emit } from './events.ts';
import { lateNightsBetween } from './nudges.ts';
import { saveState, state } from './state.ts';

// 🎃 Trick of the week (D-776, D-786, D-790). Moma's pick is plain rules over the 📊 logs, so it works with ⚙ Auto
// Moma off and costs nothing. A week = Monday 00:00 → Monday 00:00, local time.

const DAY = 86_400_000;
const WEEK = 7 * DAY;

/** the Monday 00:00 of t's week */
function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
const weekKey = (t: number) => dayKey(weekStart(t));
const keyStart = (key: string) => new Date(`${key}T00:00:00`).getTime();
/** a week back by calendar, not by 7×24 h: a DST change would land on Sunday 23:00 */
const back = (t: number, weeks: number) => {
  const d = new Date(t);
  d.setDate(d.getDate() - 7 * weeks);
  return d.getTime();
};

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const round1 = (x: number | undefined) => (x === undefined ? undefined : Math.round(x * 10) / 10);

/** 📊 the numbers a trick is judged by, for [from, to). undefined = no data for it (never counted as a change) */
function numbers(from: number, to: number): Record<TrickMetric, number | undefined> & { breakEarned: number } {
  const inside = (t: number) => t >= from && t < to;
  const wins = allWins().filter((w) => inside(w.at));
  const acts = (state.stats?.act ?? []).filter((a) => inside(a.t));
  let switches = 0;
  for (let i = 1; i < acts.length; i++) if (acts[i].id !== acts[i - 1].id && acts[i].t - acts[i - 1].t < 15 * 60_000) switches++; // same rule as 🔋 "switches"
  const activeDays = new Set(acts.map((a) => dayKey(a.t))).size;
  let workDays = 0;
  for (let t = from; t < to; t += DAY) if (isOnDuty(new Date(t + 12 * 3_600_000))) workDays++;
  const ghostMin = (state.ghosts?.log ?? []).reduce((n, g) => n + Math.max(0, Math.min(g.end, to) - Math.max(g.start, from)) / 60_000, 0);
  const lags = Object.values(state.tasks).flatMap((t) => (t.startedAt && inside(t.startedAt) ? [(t.startedAt - t.createdAt) / 3_600_000] : []));
  const tickets = (state.stats?.tickets ?? []).filter((x) => inside(x.t));
  const sum = (kind: 'earned' | 'taken') => tickets.filter((x) => x.kind === kind).reduce((n, x) => n + x.min, 0);
  return {
    wins: acts.length || wins.length ? wins.length : undefined,
    switches: activeDays ? round1(switches / activeDays) : undefined,
    ghostMin: workDays ? Math.round(ghostMin / workDays) : undefined,
    startLagH: round1(median(lags)),
    breakMin: tickets.length ? sum('taken') : undefined,
    breakEarned: sum('earned'),
    lateNights: acts.length ? lateNightsBetween(from, to) : undefined,
  };
}

/** how loudly each number asks for help (1 = clearly a problem). The thresholds are rules of thumb, not science */
function severity(n: ReturnType<typeof numbers>): Record<TrickMetric, number> {
  const v = (x: number | undefined, at: number) => (x === undefined ? 0 : Math.min(3, x / at));
  return {
    wins: n.wins === undefined ? 0 : Math.max(0, (5 - n.wins) / 5),
    switches: v(n.switches, 30),
    ghostMin: v(n.ghostMin, 20),
    startLagH: v(n.startLagH, 48),
    breakMin: n.breakEarned >= 10 ? Math.max(0, (1 - (n.breakMin ?? 0) / n.breakEarned) / 0.5) : 0,
    lateNights: v(n.lateNights, 2),
  };
}

const fmt = (m: TrickMetric, x: number | undefined) => (x === undefined ? 'no data' : `${x}${TRICK_METRICS[m].unit}`);

/** 🛸 Moma's pick from the last 7 days: the loudest number's first trick not used in the last 8 weeks (D-790) */
function pick(now: number): { id: string; why: string } | undefined {
  const t = state.trick!;
  const cut = weekKey(back(now, NO_REPEAT_WEEKS - 1));
  const recent = new Set(t.log.filter((x) => x.week >= cut).map((x) => x.id));
  const n = numbers(now - WEEK, now);
  const sev = severity(n);
  const order = TRICKS.map((x, i) => ({ x, i, s: sev[x.metric] })).filter((c) => !recent.has(c.x.id));
  order.sort((a, b) => b.s - a.s || a.i - b.i);
  const c = order[0];
  if (!c) return undefined;
  const m = c.x.metric;
  const why = c.s >= 0.5 ? `Your ${TRICK_METRICS[m].label} in the last 7 days: ${fmt(m, n[m])}` : 'Nothing stands out in your numbers this week: a good one to try';
  return { id: c.x.id, why };
}

function setPick(now: number): void {
  const t = state.trick!;
  const p = pick(now);
  t.id = p?.id;
  t.why = p?.why;
  if (p) t.log.push({ week: t.week, id: p.id });
  t.log = t.log.slice(-60);
}

/** the week turned → judge the trick that ran (its week vs the week before), then a new pick unless a verdict waits */
export function trickView(now = Date.now()): TrickView {
  const t = (state.trick ??= { week: '', log: [] });
  const wk = weekKey(now);
  if (t.week !== wk) {
    if (t.id && t.week && !t.review) {
      const tr = trickById(t.id);
      if (tr) {
        const start = keyStart(t.week);
        const end = back(start, -1);
        const before = numbers(back(start, 1), start)[tr.metric];
        const after = numbers(start, end)[tr.metric];
        // ≥ 10% better in the trick's own direction = "helped"; worse counts as "no change": the choice is just keep or drop
        const gain = before === undefined || after === undefined ? 0 : TRICK_METRICS[tr.metric].better === 'up' ? after - before : before - after;
        const verdict = gain > 0 && gain >= Math.max(Math.abs(before ?? 0) * 0.1, 0.5) ? 'helped' : 'no change';
        t.review = { week: t.week, id: t.id, verdict, before, after };
        const line = [...t.log].reverse().find((x) => x.week === t.week && x.id === t.id);
        if (line) line.verdict = verdict;
        emit({ type: 'trick:verdict', week: t.week, id: t.id, verdict });
      }
    }
    t.week = wk;
    t.id = undefined;
    t.why = undefined;
    if (!t.review) setPick(now);
    saveState();
  }
  return { id: t.id, why: t.why, review: t.review && { id: t.review.id, verdict: t.review.verdict, before: t.review.before, after: t.review.after } };
}

/** [Skip] → Moma picks another (the skipped one counts for the 8-week rule) · [Keep] / [Drop] answer last week's verdict */
export function trickAction(action: unknown, now = Date.now()): boolean {
  trickView(now);
  const t = state.trick!;
  if (action === 'skip' && t.id) {
    const line = [...t.log].reverse().find((x) => x.week === t.week && x.id === t.id);
    if (line) line.skipped = true;
    emit({ type: 'trick:skip', week: t.week });
    setPick(now);
  } else if (action === 'keep' && t.review) {
    // your choice, so the 8-week rule doesn't apply: it only stops MOMA from repeating herself (D-790)
    t.id = t.review.id;
    t.why = 'You kept it';
    t.log.push({ week: t.week, id: t.id, kept: true });
    delete t.review;
  } else if (action === 'drop' && t.review) {
    delete t.review;
    setPick(now);
  } else return false;
  saveState();
  return true;
}

/** 🛸 what the crew reads: the trick you're trying this week, if any */
export function trickForCrew(): string | undefined {
  const tr = trickById(state.trick?.id);
  return tr && state.trick?.week === weekKey(Date.now()) ? `${tr.name}: ${tr.how}` : undefined;
}
