// 👻 Ghosts (Phase 20, D-630…D-633, D-640…D-647): the unnoticed things that haunt you while dead time slips by.
// Press 👻 when one shows up, say who or what it was (or don't), press again when it's gone. A marker, not a task:
// no score, no win, one at a time. It's a mirror: Stats show what haunts your days, Moma plans a buffer for it.
import { isOnDuty } from '../shared/settings.ts';
import type { GhostView } from '../shared/types.ts';
import { saveState, state } from './state.ts';
import { ghostPause, ghostResume } from './tasks.ts';
import { emit } from './events.ts';

const KEEP_DAYS = 90;
const DAY = 86_400_000;

const g = () => (state.ghosts ??= { log: [] });

/** start a ghost; a ⏳ doing task pauses (D-641). Already haunted → nothing. */
export function ghostStart(reason?: string): boolean {
  const s = g();
  if (s.active) return false;
  s.active = { start: Date.now(), draft: reason?.trim() || undefined, pausedTask: ghostPause() };
  saveState();
  emit({ type: 'ghost:start', at: s.active.start });
  return true;
}

/** the reason box, saved as you type: stopping from the header 👻 (or 👽 Lazer) keeps it too (D-643) */
export function ghostDraft(text: string): void {
  const a = g().active;
  if (!a) return;
  a.draft = text.slice(0, 200) || undefined;
  saveState();
}

/** stop: logs it (no reason = "unknown" in the reports, D-642) and resumes the paused task */
export function ghostStop(reason?: string): { min: number; reason?: string } | undefined {
  const s = g();
  const a = s.active;
  if (!a) return undefined;
  const end = Date.now();
  const why = (reason ?? a.draft)?.trim().slice(0, 200) || undefined;
  s.log.push({ start: a.start, end, ...(why ? { reason: why } : {}) });
  s.log = s.log.filter((x) => x.end > end - KEEP_DAYS * DAY);
  delete s.active;
  if (a.pausedTask) ghostResume(a.pausedTask);
  saveState();
  emit({ type: 'ghost:end', start: a.start, end });
  return { min: Math.round((end - a.start) / 60_000), reason: why };
}

/** your old reasons, newest first, one each (case-insensitive): suggestions while you type, so reports can group them */
export function ghostReasons(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of [...g().log].reverse()) {
    const k = x.reason?.toLowerCase();
    if (!x.reason || seen.has(k!)) continue;
    seen.add(k!);
    out.push(x.reason);
    if (out.length >= 40) break;
  }
  return out;
}

export function ghostView(): GhostView {
  const a = g().active;
  return { ...(a ? { active: { start: a.start, draft: a.draft } } : {}), reasons: ghostReasons() };
}

/** 🛸 Moma's buffer (D-645): average ghost minutes per work day over the last 2 weeks (days off and weekends don't count) */
export function ghostMinPerWorkDay(now = Date.now()): number {
  const from = now - 14 * DAY;
  let days = 0;
  for (let t = from; t < now; t += DAY) if (isOnDuty(new Date(t))) days++;
  if (!days) return 0;
  const min = g().log.reduce((n, x) => (x.end > from ? n + (x.end - Math.max(x.start, from)) / 60_000 : n), 0);
  return Math.round(min / days);
}

/** 📊 🕒 Time (D-644): per day (count + minutes) and the top reasons ("unknown" = skipped, D-642), for the range shown */
export function ghostStats(days: string[], from: number, dayOf: (t: number) => string) {
  const log = g().log.filter((x) => x.end >= from);
  const min = (x: { start: number; end: number }) => Math.max(1, Math.round((x.end - Math.max(x.start, from)) / 60_000));
  const per = days.map((d) => {
    const xs = log.filter((x) => dayOf(x.start) === d);
    return { day: d, count: xs.length, min: xs.reduce((n, x) => n + min(x), 0) };
  });
  const byReason = new Map<string, { reason: string; count: number; min: number }>();
  for (const x of log) {
    const r = x.reason ?? 'unknown';
    const k = r.toLowerCase();
    const e = byReason.get(k) ?? { reason: r, count: 0, min: 0 };
    e.count++;
    e.min += min(x);
    byReason.set(k, e);
  }
  return { days: per, reasons: [...byReason.values()].sort((a, b) => b.min - a.min).slice(0, 8), perWorkDay: ghostMinPerWorkDay() };
}
