import { isOnDuty, work } from '../shared/settings.ts';
import type { LedgerEntry } from '../shared/types.ts';

// Time ledger (wiki/moma.md → "The time ledger"): Moma's only memory. Three separate fields (D-72).
// Auto focus = overlap of start→end with your work days + hours (⚙ settings, D-202; default Mon–Fri 08:00–18:00, D-73).
// Starts AND ends outside working hours (evening experiment) → plain duration, capped 4 h (D-88).
// Crude on purpose: your manual edit is the truth.

const AFTER_HOURS_CAP = 240;

export function overlapMinutes(start: number, end: number): number {
  let total = 0;
  const day = new Date(start);
  day.setHours(0, 0, 0, 0);
  while (day.getTime() < end) {
    if (isOnDuty(day)) { // a day off = weekend rules (D-300)
      const ws = new Date(day).setHours(work.start, 0, 0, 0);
      const we = new Date(day).setHours(work.end, 0, 0, 0);
      total += Math.max(0, Math.min(end, we) - Math.max(start, ws));
    }
    day.setDate(day.getDate() + 1);
  }
  return Math.round(total / 60_000);
}

export function autoFocus(start: number, end: number): number {
  if (end <= start) return 0;
  const inHours = overlapMinutes(start, end);
  if (inHours > 0) return inHours;
  return Math.min(AFTER_HOURS_CAP, Math.round((end - start) / 60_000));
}

/** `focusOverride` = a better auto value when we know more (tasks: only the "doing" stretches). */
export function newEntry(start: number, end: number, focusOverride?: number): LedgerEntry {
  const focusMinAuto = focusOverride ?? autoFocus(start, end);
  return { start, end, focusMinAuto, focusMin: focusMinAuto, edited: false };
}

/** Your correction wins (Moma learns from it). Returns false for bad input. */
export function editFocus(e: LedgerEntry | undefined, minutes: unknown): boolean {
  const m = Number(minutes);
  if (!e || !Number.isInteger(m) || m < 0 || m > 100_000) return false;
  e.focusMin = m;
  e.edited = m !== e.focusMinAuto;
  return true;
}

/**
 * ⏳ The latest moment to start so `needMin` of work time (⚙ work days + hours) still fits before `due` (D-271).
 * Undefined = no due, no effort, or it doesn't fit in the next 120 days back (then "now" is already late).
 */
export function latestStart(due: number, needMin: number): number | undefined {
  if (!(needMin > 0)) return undefined;
  let left = needMin * 60_000;
  const day = new Date(due);
  day.setHours(0, 0, 0, 0);
  for (let i = 0; i < 120; i++, day.setDate(day.getDate() - 1)) {
    if (!isOnDuty(day)) continue; // ⛱️ start-by walks past days off (D-298)
    const ws = new Date(day).setHours(work.start, 0, 0, 0);
    const we = Math.min(due, new Date(day).setHours(work.end, 0, 0, 0));
    const span = we - ws;
    if (span <= 0) continue;
    if (span >= left) return we - left;
    left -= span;
  }
  return undefined;
}
