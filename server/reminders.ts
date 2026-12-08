import type { Reminder } from '../shared/types.ts';
import { cleanHhmm } from '../shared/settings.ts';
import { saveState, state } from './state.ts';
import { dayKey } from './daysoff.ts';

// 🎗️ custom reminders (D-312…D-314, D-416…D-418, D-469) + 💤 the bedtime of each night (D-479, D-409).
// Data + edits only; when they fire is decided elsewhere.

const newId = () => `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 200) : '');
const knownTags = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String))].filter((x) => state.tags[x]).slice(0, 20) : []);

/** Fields you can set; bad ones are an error, never a silent default. */
function apply(r: Reminder, p: any): string | undefined {
  if ('text' in p) {
    if (!text(p.text)) return 'a reminder needs some text';
    r.text = text(p.text);
  }
  if ('time' in p) {
    const t = cleanHhmm(p.time);
    if (!t) return 'time as HH:MM please (24 h)';
    r.time = t;
  }
  if ('on' in p) r.on = p.on === true;
  if ('once' in p) r.once = p.once === true;
  if ('letFinish' in p) r.letFinish = p.letFinish === true;
  if ('tags' in p) {
    const tags = knownTags(p.tags);
    if (tags.length) r.tags = tags;
    else delete r.tags;
  }
  return undefined;
}

export function addReminder(p: any): Reminder | string {
  // the ☑️ "let Claude finish" box starts unticked (D-416); Every day unless you say Just once
  const r: Reminder = { id: newId(), text: '', time: '', on: true, once: false, letFinish: false };
  const err = apply(r, { ...p, text: p?.text ?? '', time: p?.time ?? '' });
  if (err) return err;
  state.reminders.push(r);
  saveState();
  return r;
}

/** Turning one back on clears its last firing, so a "Just once" can fire again. */
export function editReminder(id: string, p: any): Reminder | string {
  const r = state.reminders.find((x) => x.id === id);
  if (!r) return 'no such reminder';
  const copy = { ...r };
  const err = apply(copy, p ?? {});
  if (err) return err;
  if (copy.on && !r.on) delete copy.lastFired;
  Object.assign(r, copy);
  if (!('tags' in copy)) delete r.tags;
  saveState();
  return r;
}

/** Returns the removed one, so the caller can offer it back (Undo). */
export function removeReminder(id: string): Reminder | undefined {
  const i = state.reminders.findIndex((x) => x.id === id);
  if (i < 0) return undefined;
  const [r] = state.reminders.splice(i, 1);
  saveState();
  return r;
}

// ---- 💤 the bedtime per night: stored only when it changes; a night uses the latest one set on or before its day ----
const KEEP_DAYS = 120; // Stats looks back 4 weeks (D-409); some slack

/** Call at startup and after ⚙ changes. */
export function noteBedtime(): void {
  const now = state.settings.bedtime;
  const days = Object.keys(state.bedtimes).sort();
  if (days.length && state.bedtimes[days.at(-1)!] === now) return; // unchanged since the last one we wrote
  state.bedtimes[dayKey(Date.now())] = now;
  // drop old days, but keep the last one before the window: it still decides the nights after it
  const cut = dayKey(Date.now() - KEEP_DAYS * 86_400_000);
  const lastOld = days.filter((d) => d < cut).at(-1);
  for (const d of days) if (d < cut && d !== lastOld) delete state.bedtimes[d];
  saveState();
}

/** The bedtime that was set on the night that starts on `day` ('YYYY-MM-DD'); none recorded yet → today's. */
export function bedtimeOf(day: string): string {
  const keys = Object.keys(state.bedtimes).filter((d) => d <= day).sort();
  return keys.length ? state.bedtimes[keys.at(-1)!] : state.settings.bedtime;
}
