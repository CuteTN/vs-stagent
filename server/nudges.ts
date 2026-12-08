import type { SessionView, Suggestion } from '../shared/types.ts';
import { isBusy } from '../shared/types.ts';
import { dayKey } from './daysoff.ts';
import { isHidden } from './lens.ts';
import { lazerState } from './lazer.ts';
import { saveState, state } from './state.ts';
import { emit } from './events.ts';

// 💤 bedtime · 🎗️ your reminders · 🤹🏻‍♂️ too much open (Phase 15; wiki/coach.md, wiki/moma.md "Small nudges").
// Cards on the Queue only, never a notification (D-405, D-470). Plain timers, no AI call. 💤 + 🎗️ are "care" cards:
// the Phase 16 break page shows those, the work ones wait (D-564).

const SNOOZE = 15 * 60_000; // 🔜 15 more min, as often as you like (D-407, D-482)
const WAIT_MAX = 60 * 60_000; // ☑️ "let Claude finish" never waits more than 1 h (D-406)
const NIGHT_ENDS = 6; // before 06:00 it's still last night…
const SLEPT = 3 * 3_600_000; // …unless you were quiet this long first: then you slept, and the early start is a new day (D-577)

const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();

/** ☀️ when that morning's night ended early: the first activity after midnight (before 06:00) that follows 3+ quiet hours */
function wokeAt(day: string): number | undefined {
  const from = at(day, '00:00');
  const to = from + NIGHT_ENDS * 3_600_000;
  const acts = state.stats?.act ?? [];
  for (let i = 0; i < acts.length; i++) {
    const t = acts[i].t;
    if (t >= to) break;
    if (t >= from && t - (acts[i - 1]?.t ?? -Infinity) >= SLEPT) return t;
  }
  return undefined;
}

/** the evening this moment belongs to: 01:30 on Saturday is still Friday night, unless you'd already slept and got up */
export function nightOf(now: number): string {
  if (new Date(now).getHours() >= NIGHT_ENDS) return dayKey(now);
  const woke = wokeAt(dayKey(now));
  return woke !== undefined && woke <= now ? dayKey(now) : dayKey(now - 86_400_000);
}

/** 💤 the bedtime that was set on that night (D-479): the latest change on or before it, else today's setting */
export function bedtimeOf(night: string): string {
  const day = Object.keys(state.bedtimes)
    .filter((d) => d <= night)
    .sort()
    .at(-1);
  return day ? state.bedtimes[day] : state.settings.bedtime;
}

/** a bedtime like 00:30 belongs to the night before it (after midnight) */
export function bedtimeAt(night: string): number {
  const b = bedtimeOf(night);
  const t = at(night, b);
  return Number(b.slice(0, 2)) < NIGHT_ENDS ? t + 86_400_000 : t;
}

/** "Working" = a session or its agents busy, or 👽 Lazer thinking. 🛸 Moma's own runs don't count (D-307 default). */
function working(sessions: SessionView[]): boolean {
  return sessions.some((s) => !s.archived && (isBusy(s.state) || s.agents?.some((a) => !a.finished))) || lazerState().status === 'thinking';
}

/** 🌙 past that night's bedtime → a quiet line, nothing else (D-381, D-408, D-479) */
export function pastBedtime(now = Date.now()): boolean {
  return state.settings.bedtimeOn && now >= bedtimeAt(nightOf(now));
}

const BED_LINES = [
  'The bugs will still be there tomorrow. So will you, if you sleep.',
  'Your future self called. They want their focus back.',
  'Nothing in this queue is worth a 3 a.m. version of you.',
  'Close the laptop. The cursor will blink without you.',
  'Sleep is a build step. You keep skipping it.',
];

/** 💤 + 🎗️ cards due now. Reminders a 🕶️ lens hides still fire, without their text (D-551). */
export function careCards(sessions: SessionView[], now = Date.now()): Suggestion[] {
  const busy = working(sessions);
  const wait = (t: number, letFinish: boolean) => letFinish && busy && now < t + WAIT_MAX; // ticked + still working → hold on
  const out: Suggestion[] = [];
  const s = state.settings;
  if (s.bedtimeOn) {
    const night = nightOf(now);
    const b = bedtimeAt(night);
    const card = state.bedCard?.night === night ? state.bedCard : undefined;
    if (now >= b && !card?.done && (card?.snoozeUntil ?? 0) <= now && !wait(b, s.bedtimeWait)) {
      const line = BED_LINES[Number(night.replace(/-/g, '')) % BED_LINES.length]; // one line per night, no AI call
      out.push({ id: 'bedtime', source: 'wellness', emoji: '💤', title: `${bedtimeOf(night)}. Bedtime.`, why: line, nudge: 'bedtime', care: true });
    }
  }
  const today = dayKey(now);
  let changed = false;
  for (const r of state.reminders) {
    const t = at(today, r.time);
    const firedToday = (r.lastFired ?? 0) >= t;
    if (now < t || (!r.on && !firedToday)) continue; // a "Just once" turned itself off but still shows today's card
    if ((r.doneAt ?? 0) >= t || (r.snoozeUntil ?? 0) > now || wait(t, r.letFinish)) continue;
    if (!firedToday) {
      r.lastFired = now;
      if (r.once) r.on = false; // "Just once" turns itself off after firing, stays in the list (D-417)
      changed = true;
    }
    // missed = it fired while you weren't looking: same day only, so yesterday's never shows (D-418)
    const missed = now - t > 30 * 60_000;
    const hidden = isHidden(r.id, r.tags ?? []);
    out.push({ id: `remind|${r.id}`, source: 'wellness', emoji: '🎗️', title: hidden ? 'Hidden reminder 🎗️🙈' : r.text, why: `${r.time}${missed ? ' · missed' : ''}`, nudge: 'reminder', care: true });
  }
  if (changed) saveState();
  return out;
}

/** 🤹🏻‍♂️ more sessions running than your ⚙ number (default 5): one card a day at most (D-455, D-481, D-552) */
export function jugglerCard(sessions: SessionView[], now = Date.now()): Suggestion | undefined {
  const open = sessions.filter((s) => !s.archived && s.state !== 'ended').length; // a running process, not archived
  if (!state.settings.openMaxOn || open <= state.settings.openMax || state.jugglerDay === dayKey(now)) return undefined; // unticked on ⚙ = never (D-654)
  return { id: 'juggle', source: 'moma', emoji: '🤹🏻‍♂️', title: `${open} sessions open.`, why: 'Archive the ones you’re done with: fewer balls in the air.', nudge: 'juggle' };
}

/** 💤 Going / 🎗️ ✓ / 🔜 15 more min / 🤹🏻‍♂️ OK */
export function nudgeAction(id: string, action: string, now = Date.now()): boolean {
  if (id === 'bedtime') {
    const night = nightOf(now);
    if (action === 'going') state.bedCard = { night, done: true };
    else if (action === 'later') (state.bedCard = { night, snoozeUntil: now + SNOOZE }), emit({ type: 'bedtime:snooze', night });
    else return false;
  } else if (id.startsWith('remind|')) {
    const r = state.reminders.find((x) => x.id === id.slice(7));
    if (!r) return false;
    if (action === 'done') (r.doneAt = now), emit({ type: 'reminder:done', id: r.id });
    else if (action === 'later') r.snoozeUntil = now + SNOOZE;
    else return false;
  } else if (id === 'juggle' && action === 'ok') state.jugglerDay = dayKey(now);
  else return false;
  saveState();
  return true;
}

/** 📊 🌙 the last 4 weeks (D-409): nights still on after that night's bedtime, how late on average, the latest */
export function bedtimeStats(now = Date.now()): { nights: number; lateNights: number; avgMin: number; latest?: { night: string; min: number } } {
  const acts = state.stats?.act ?? [];
  let lateNights = 0;
  let total = 0;
  let latest: { night: string; min: number } | undefined;
  const cur = at(nightOf(now), '12:00');
  for (let i = 1; i <= 28; i++) {
    const night = dayKey(cur - i * 86_400_000);
    const b = bedtimeAt(night);
    const morning = dayKey(at(night, '12:00') + 86_400_000);
    const end = wokeAt(morning) ?? at(night, '00:00') + (24 + NIGHT_ENDS) * 3_600_000; // an early riser's morning isn't a late night
    const last = Math.max(0, ...acts.filter((a) => a.t >= b && a.t < end).map((a) => a.t));
    if (!last) continue;
    const min = Math.round((last - b) / 60_000);
    lateNights++;
    total += min;
    if (!latest || min > latest.min) latest = { night, min };
  }
  return { nights: 28, lateNights, avgMin: lateNights ? Math.round(total / lateNights) : 0, latest };
}

/** 🎃 nights starting on [from, to) you were still on after that night's bedtime: same rule as the 📊 count above */
export function lateNightsBetween(from: number, to: number): number {
  const acts = state.stats?.act ?? [];
  let n = 0;
  for (let t = from; t < to; t += 86_400_000) {
    const night = dayKey(t + 12 * 3_600_000); // noon: a DST day is still that day
    const b = bedtimeAt(night);
    const end = wokeAt(dayKey(at(night, '12:00') + 86_400_000)) ?? at(night, '00:00') + (24 + NIGHT_ENDS) * 3_600_000;
    if (acts.some((a) => a.t >= b && a.t < end)) n++;
  }
  return n;
}
