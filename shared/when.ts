// "Reply Anna tomorrow 9am" / "Expenses by fri" / "Water every 2 days" → title + due + repeat.
// Shared by the quick-add preview (page) and task creation (server) so both understand the same thing.

import { isWorkDay, work } from './settings.ts';

export type Repeat = { every: number; unit: 'day' | 'week' | 'month' } | { weekdays: true };

export interface Parsed {
  title: string;
  due?: number;
  repeat?: Repeat;
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_RE = '(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|urday)?';
const TIME_RE = '(?:at\\s+)?(\\d{1,2})(?:[:.h](\\d{2}))?\\s*(am|pm)?';
const day = (s: string) => DAYS.indexOf(s.slice(0, 3));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const mon = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

/** "20 Nov" · "Nov 20th" · "2026-11-20" · "fri 20/11" → "20/11[/yyyy]", so ONE rule below handles every date. */
function normalizeDates(s: string): string {
  return s
    .replace(/\b(\d{4})-(\d{1,2})-(\d{1,2})(?:T(?=\d))?/g, (_, y, mo, d) => `${+d}/${+mo}/${y} `)
    .replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RE}(?:\\s+(\\d{4}))?\\b`, 'gi'), (_, d, m, y) => `${+d}/${mon(m)}${y ? `/${y}` : ''}`)
    .replace(new RegExp(`\\b${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'gi'), (_, m, d, y) => `${+d}/${mon(m)}${y ? `/${y}` : ''}`)
    .replace(new RegExp(`\\b${DAY_RE},?\\s+(?=\\d{1,2}\\/\\d{1,2})`, 'gi'), '') // "fri 20/11" → the date says it all
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function at(d: Date, h: number, m = 0): number {
  const x = new Date(d);
  x.setHours(h, m, 0, 0);
  return x.getTime();
}

function hour(h: string, m: string | undefined, ampm: string | undefined): [number, number] | undefined {
  let H = Number(h);
  const M = m ? Number(m) : 0;
  if (ampm) {
    if (H < 1 || H > 12) return undefined;
    H = (H % 12) + (ampm.toLowerCase() === 'pm' ? 12 : 0);
  } else if (!m && H >= 1 && H <= 6) H += 12; // "at 5" = 5 pm — nobody means 5 am
  return H <= 23 && M <= 59 ? [H, M] : undefined;
}

/** A bare time at the very end ("… 16:00", "… 9am") — used right after a repeat phrase. */
function trailingTime(text: string): { t: [number, number]; m: RegExpMatchArray } | undefined {
  const m = text.match(/\s*(?:\bat\s+)?(\d{1,2})(?:([:.h])(\d{2}))?\s*(am|pm)?\s*$/i);
  if (!m || (!m[3] && !m[4])) return undefined; // need "16:00" or "9am" — a lone number could be anything
  const t = hour(m[1], m[3], m[4]);
  return t ? { t, m } : undefined;
}

/** Parse the END of the text for repeat + due phrases (that's where people type them). */
export function parseWhen(raw: string, now = new Date()): Parsed {
  let text = raw.trim();
  let due: number | undefined;
  let repeat: Repeat | undefined;
  let repeatDay: number | undefined;
  const cut = (m: RegExpMatchArray) => (text = (text.slice(0, m.index) + text.slice(m.index! + m[0].length)).replace(/\s{2,}/g, ' ').trim());

  // 🔁 repeat: "every day / daily / weekdays / weekly / monthly / every 2 days / every mon"
  let m = text.match(new RegExp(`\\s*(?:\\b(daily|weekly|monthly)\\b|\\bevery\\s+(?:(\\d+)\\s+)?(day|days|week|weeks|month|months|weekday|weekdays|${DAY_RE})\\b|\\b(weekdays)\\b)`, 'i'));
  if (m) {
    const [, word, n, unit, , wk] = m;
    const k = Number(n ?? 1);
    if (word) repeat = { every: 1, unit: word.toLowerCase() === 'daily' ? 'day' : word.toLowerCase() === 'weekly' ? 'week' : 'month' };
    else if (wk || /^weekdays?$/i.test(unit ?? '')) repeat = { weekdays: true };
    else if (/^days?$/i.test(unit)) repeat = { every: k, unit: 'day' };
    else if (/^weeks?$/i.test(unit)) repeat = { every: k, unit: 'week' };
    else if (/^months?$/i.test(unit)) repeat = { every: k, unit: 'month' };
    else if (unit) {
      repeat = { every: 1, unit: 'week' };
      repeatDay = day(unit.toLowerCase()); // "every mon" → first one on the next Monday
    }
    if (repeat) cut(m);
  }
  // "every fri 16:00" → the time belongs to the repeat
  let repeatTime: [number, number] | undefined;
  if (repeat) {
    const tt = trailingTime(text);
    if (tt) {
      repeatTime = tt.t;
      cut(tt.m);
    }
  }

  // ⏰ relative: "in 30 min / in 2h / in 3 days"
  m = text.match(/\s*\bin\s+(\d+)\s*(m|min|mins|minutes|h|hr|hrs|hour|hours|d|day|days)\b\s*$/i);
  if (m) {
    const n = Number(m[1]);
    const u = m[2].toLowerCase();
    due = now.getTime() + n * (u.startsWith('m') ? 60_000 : u.startsWith('h') ? 3_600_000 : 86_400_000);
    cut(m);
  }

  // ⏰ day (+ optional time): "by/on/due/@ today|tonight|tomorrow|tmr|fri|13/11" [time]
  if (due === undefined) {
    // month names / ISO / "fri 20/11" become d/m/y — only if that date then sits at the END (else the title stays untouched)
    const norm = normalizeDates(text);
    m = norm.match(new RegExp(`\\s*\\b(?:by|on|due|until|@)?\\s*(today|tonight|tomorrow|tmrw?|tmr|${DAY_RE}|(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?)(?:\\s+${TIME_RE})?\\s*$`, 'i'));
    if (m) text = norm;
    if (m) {
      const word = m[1].toLowerCase();
      const t = m[6] ? hour(m[6], m[7], m[8]) : undefined; // groups: 1 word · 2 weekday · 3–5 d/m/y · 6–8 time
      const d = new Date(now);
      let defaultH = work.end; // "by fri" = the end of that work day (⚙ D-202)
      if (word === 'tonight') defaultH = 20;
      else if (/^(tomorrow|tmrw?|tmr)$/.test(word)) d.setDate(d.getDate() + 1);
      else if (m[3]) {
        // d/m[/y] — Australian order
        d.setMonth(Number(m[4]) - 1, Number(m[3]));
        if (m[5]) d.setFullYear(Number(m[5].length === 2 ? '20' + m[5] : m[5]));
      } else if (word !== 'today') {
        const target = day(word);
        let diff = (target - d.getDay() + 7) % 7;
        const [h, mm] = t ?? [defaultH, 0];
        if (diff === 0 && at(d, h, mm) <= now.getTime()) diff = 7; // "fri" said on Friday evening → next Friday
        d.setDate(d.getDate() + diff);
      }
      const [h, mm] = t ?? [defaultH, 0];
      due = at(d, h, mm);
      if (m[3] && !m[5] && due < now.getTime() - 86_400_000) due = at(new Date(new Date(due).setFullYear(d.getFullYear() + 1)), h, mm);
      cut(m);
    }
  }

  // ⏰ time only: "by 15:00 / @9am / at 14:30" → today, or tomorrow if already past
  if (due === undefined) {
    m = text.match(new RegExp(`\\s*\\b(?:by|until|@|at)\\s*(\\d{1,2})(?:[:.h](\\d{2}))?\\s*(am|pm)?\\s*$`, 'i'));
    const t = m && hour(m[1], m[2], m[3]);
    if (m && t) {
      let ts = at(now, t[0], t[1]);
      if (ts <= now.getTime()) ts += 86_400_000;
      due = ts;
      cut(m);
    }
  }

  // repeat without a due → first one on the right day (every mon → this Monday if still ahead), at its time or the end of your work day
  if (repeat && due === undefined) {
    const d = new Date(now);
    const [h, mm] = repeatTime ?? [work.end, 0];
    if (repeatDay !== undefined) d.setDate(d.getDate() + ((repeatDay - d.getDay() + 7) % 7));
    due = at(d, h, mm);
    if (due <= now.getTime()) due = nextDue(repeat, due, now.getTime());
  }
  return { title: text || raw.trim(), due, repeat };
}

/** Next occurrence after `from` (rolled forward past `now` if you finished late). */
export function nextDue(r: Repeat, from: number, now = Date.now()): number {
  let d = new Date(from);
  const step = () => {
    if ('weekdays' in r) {
      do d.setDate(d.getDate() + 1);
      while (!isWorkDay(d)); // "weekdays" = your work days (⚙ D-202)
    } else if (r.unit === 'day') d.setDate(d.getDate() + r.every);
    else if (r.unit === 'week') d.setDate(d.getDate() + 7 * r.every);
    else d.setMonth(d.getMonth() + r.every);
  };
  step();
  for (let i = 0; d.getTime() <= now && i < 1000; i++) step();
  return d.getTime();
}

export function repeatLabel(r: Repeat): string {
  if ('weekdays' in r) return 'weekdays';
  if (r.every === 1) return { day: 'daily', week: 'weekly', month: 'monthly' }[r.unit];
  return `every ${r.every} ${r.unit}s`;
}
