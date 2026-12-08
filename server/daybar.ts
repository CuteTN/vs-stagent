import type { DayBarView, DayMark, TaskView } from '../shared/types.ts';
import { isOnDuty } from '../shared/settings.ts';
import { dayKey } from './daysoff.ts';
import { HIDDEN, isHidden } from './lens.ts';
import { bedtimeAt, nightOf } from './nudges.ts';
import { state } from './state.ts';

// 🕯️ the day bar (D-772, D-783, D-784): the header's bottom edge shows your day from last bedtime to the next, with a
// mark for every fixed time in it. Plain code from what the snapshot already has; visual only, it never fires anything.

const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();
const hourOf = (day: string, h: number) => new Date(`${day}T00:00:00`).setHours(h); // setHours: work may end at 24

export function dayBar(tasks: TaskView[], now = Date.now()): DayBarView {
  // the same night rule as 💤 (D-577): 01:30 is still last night, so the bar keeps ending at that bedtime
  const night = nightOf(now);
  const to = bedtimeAt(night);
  const from = bedtimeAt(dayKey(at(night, '12:00') - 86_400_000));
  const marks: DayMark[] = [];
  const add = (t: number, kind: DayMark['kind'], text: string) => t > from && t <= to && marks.push({ at: t, kind, text });
  // the span covers parts of two calendar days (sometimes three, with a late bedtime): look at each
  const days = [...new Set([dayKey(from), dayKey(from + 12 * 3_600_000), dayKey(to)])];
  const s = state.settings;
  for (const d of days) {
    if (!isOnDuty(new Date(`${d}T12:00`))) continue; // ⛱️ a day off or a weekend has no work hours to mark
    add(hourOf(d, s.workStart), 'work', '🕗 Work starts');
    add(hourOf(d, s.workEnd), 'work', '🕕 Work ends');
  }
  for (const r of state.reminders) {
    for (const d of days) {
      const t = at(d, r.time);
      // "Just once" turns itself off after firing: today's firing still belongs on the bar
      if (!r.on && !(r.lastFired && dayKey(r.lastFired) === d)) continue;
      add(t, 'reminder', `🎗️ ${isHidden(r.id, r.tags ?? []) ? 'Hidden reminder 🙈' : r.text}`);
    }
  }
  for (const t of tasks) {
    if (t.archived || t.state === 'done') continue;
    const name = isHidden(t.id) ? HIDDEN : t.title; // 📅 like the Calendar: the time, never a hidden name (D-469)
    if (t.due) add(t.due, 'due', `⏰ ${name} is due`);
    if (t.startBy) add(t.startBy, 'startBy', `⏳ Start ${name}`);
    for (const x of t.subtasks) if (!x.done && x.blocker?.kind === 'time') add(x.blocker.at, 'blocker', `🚧 ${name}: “${x.title}” can go on`);
  }
  if (s.bedtimeOn) marks.push({ at: to, kind: 'bedtime', text: '💤 Bedtime' });
  return { from, to, marks: marks.sort((a, b) => a.at - b.at) };
}
