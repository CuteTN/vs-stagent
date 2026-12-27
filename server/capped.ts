import fs from 'node:fs';
import type { CappedView, Snapshot } from '../shared/types.ts';
import { when } from '../shared/capped.ts';
import { emit } from './events.ts';
import { sendToSession } from './send.ts';
import { meta, saveState, state, type SessionMeta } from './state.ts';
import { usageView } from './usage.ts';

// ⛽ Capped: a session stopped by the usage limit + Auto continue (Phase 29e, wiki/limits.md, D-1092…D-1103)
// - seen through the StopFailure hook (error `rate_limit`); the reset time comes from the words Claude showed
//   ("resets 3:45pm", in the hook or the transcript's tail), else from ⛽'s own windows, else unknown
// - [Auto continue] = our timer sends `continue` into the running session ~1 min after the reset (D-1093, D-1094).
//   Claude's own auto-continue goes first: if the session moved by itself (busy again, a new prompt), ours skips
// - it stays on for that session: capped again → again at the next reset, up to 3 in a row, then it waits (D-1095)
// - before the reset, only real work clears it (a finished turn, a tool that ran). Claude gets prompts of its own then: a
//   background job or agent that ended starts a turn, the limit holds that turn back, and nothing tells us (D-1191)
// - a message of yours that waits for the same reset (⏰ server/scheduled.ts) goes in instead of `continue` (D-1189)
// - the timer is saved in state.json: a reset missed while the PC slept / VS-Stagent was off is caught up when it's
//   back; a closed tab can't receive it → the card says so + 💬 Prefill (D-1100)

export const CONT_TEXT = 'continue'; // D-1094
export const AFTER_RESET_MS = 60_000; // fire ~1 min after the reset: Claude's own goes first (D-1093)
export const MAX_STREAK = 3; // D-1095
const UNKNOWN_RETRY_MS = 60 * 60_000; // no reset time known → try again in an hour
const SAME_CAP_MS = 60_000; // StopFailure can fire more than once for one stop (subagents)
const OURS_MS = 2 * 60_000; // a prompt this soon after we sent `continue` is ours, not yours

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * "resets 3:45pm" · "resets Mon 12:00am" · "resets Dec 12, 3pm (Asia/Saigon)" → the next such moment, local time.
 * Undefined when no time is found. The zone in brackets is ignored: Claude shows the PC's own.
 */
export function parseResets(text: string | undefined, now = Date.now()): number | undefined {
  if (!text) return undefined;
  const m = /\bresets?\b(?:\s+at)?\s+([^\n"·|]{1,60})/i.exec(text);
  if (!m) return undefined;
  const s = m[1].toLowerCase();
  const t = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/.exec(s) ?? /\b(\d{1,2}):(\d{2})\b/.exec(s);
  if (!t) return undefined;
  let h = Number(t[1]);
  const min = Number(t[2] ?? 0);
  if (t[3]) h = (h % 12) + (t[3] === 'pm' ? 12 : 0);
  if (h > 23 || min > 59) return undefined;
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(h, min);
  const md = new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})\\b`).exec(s);
  const wd = new RegExp(`\\b(${DAYS.join('|')})[a-z]*\\b`).exec(s);
  if (md) {
    d.setMonth(MONTHS.indexOf(md[1]), Number(md[2]));
    if (d.getTime() <= now - 86_400_000) d.setFullYear(d.getFullYear() + 1); // "Jan 2" seen on Dec 30
  } else if (wd) {
    const ahead = (DAYS.indexOf(wd[1]) - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + ahead);
    if (d.getTime() <= now) d.setDate(d.getDate() + 7);
  } else if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** the last ~64 KB of the transcript, where Claude's "You've hit your … limit · resets …" would be */
function transcriptTail(file: string | undefined): string {
  if (!file) return '';
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, 64 * 1024);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      const all = [...buf.toString('utf8').matchAll(/hit your [a-z -]*limit[^\n"]{0,120}/gi)];
      return all.length ? all[all.length - 1][0] : ''; // the newest one
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

type Reset = Pick<NonNullable<SessionMeta['capped']>, 'which' | 'resetsAt' | 'guessed'>;

/** where the reset time comes from, best first */
export function resetOf(words: (string | undefined)[], now = Date.now()): Reset {
  const text = words.filter(Boolean).join('\n');
  const which = /weekly|7-day|week/i.test(text) ? 'weekly' : /session limit|5-hour|five.hour/i.test(text) ? '5-hour' : undefined;
  const said = parseResets(text, now);
  if (said) return { resetsAt: said, ...(which ? { which } : {}) };
  // ⛽'s windows (from 🛸's own runs or Claude's cache): one at 100% with a reset ahead is the one that stopped us
  const u = usageView(now);
  const full = [
    { which: '5-hour' as const, w: state.usage?.fiveHour },
    { which: 'weekly' as const, w: state.usage?.week },
  ].filter((x) => x.w?.resetsAt && x.w.resetsAt > now && x.w.pct >= 100);
  if (full.length) {
    const last = full.sort((a, b) => b.w!.resetsAt! - a.w!.resetsAt!)[0]; // both full: the later reset is the real one
    return { which: last.which, resetsAt: last.w!.resetsAt };
  }
  // a guess: the 5-hour window's next reset, if we know one
  const five = u?.fiveHour?.resetsAt ?? state.usage?.fiveHour?.resetsAt;
  if (five && five > now) return { which: which ?? '5-hour', resetsAt: five, guessed: true };
  return which ? { which } : {};
}

/** when [Auto continue] fires: ~1 min after the reset, now if it's past, in an hour if we don't know */
export const fireAt = (c: { resetsAt?: number }, now = Date.now()) => (c.resetsAt ? Math.max(now, c.resetsAt + AFTER_RESET_MS) : now + UNKNOWN_RETRY_MS);

/** the StopFailure hook: `rate_limit` = capped; anything else isn't ours to show */
export function onStopFailure(id: string, p: any, transcript: string | undefined, now = Date.now()): boolean {
  const err = String(p?.error ?? '');
  if (err !== 'rate_limit') return false;
  const m = meta(id);
  delete m.needsYou;
  m.doneAt = now;
  const words = [p?.last_assistant_message, p?.error_details, transcriptTail(transcript)].map((x) => (typeof x === 'string' ? x.slice(0, 4000) : undefined));
  const same = m.capped && now - m.capped.at < SAME_CAP_MS;
  const r = resetOf(words, now);
  m.capped = { ...(same ? m.capped : {}), at: same ? m.capped!.at : now, ...r };
  // auto continue was on for this session (it continued, then got capped again): again, up to 3 in a row
  if (!same && m.autoCont) {
    if (m.autoCont.streak < MAX_STREAK) m.capped.auto = fireAt(m.capped, now);
    else delete m.autoCont; // 3 in a row: it waits for you (D-1095)
  }
  saveState();
  emit({ type: 'session:capped', id, which: m.capped.which });
  return true;
}

/** Claude's own auto-continue told us (Notification hook) it fired: the session moves by itself, ours steps aside */
export function nativeResumed(id: string): void {
  const m = state.sessions[id];
  if (!m?.capped) return;
  delete m.capped;
  saveState();
}

/** the limit is still on, as Claude itself said (a guess doesn't count) */
const beforeReset = (c: SessionMeta['capped'], now: number): boolean => !!c?.resetsAt && !c.guessed && now < c.resetsAt;

/** a prompt went in: ours (just sent `continue`) keeps Auto continue on; yours ends it. Before the reset it changes nothing */
export function cappedPrompted(m: SessionMeta, now = Date.now()): void {
  if (beforeReset(m.capped, now)) return;
  delete m.capped;
  if (m.autoCont && !(m.autoCont.sentAt && now - m.autoCont.sentAt < OURS_MS)) delete m.autoCont;
}

/** a normal Stop: the work went on and finished → no more auto continues for it */
export function cappedStopped(m: SessionMeta, now = Date.now()): void {
  if (m.capped && now - m.capped.at < 5_000) return; // the Stop of the very turn that got capped
  delete m.capped;
  delete m.autoCont;
}

/** a tool ran: it works again, whatever the reset time says (the limit stopped only an agent, or you got more usage) */
export function cappedWorked(m: SessionMeta, now = Date.now()): boolean {
  if (!m.capped || now - m.capped.at < 5_000) return false;
  delete m.capped;
  return true;
}

/** "working" that began before the reset is a turn the limit holds back: it still shows as capped */
export const holdsBack = (m: SessionMeta | undefined, busySince: number | undefined, now = Date.now()): boolean => beforeReset(m?.capped, now) || (!!m?.capped?.resetsAt && !m.capped.guessed && (busySince ?? 0) < m.capped.resetsAt);

/** the session moved by itself (busy again, or a newer message) since it got capped → not capped any more */
export function cappedMoved(m: SessionMeta, busySince: number | undefined, lastUserAt: number | undefined): boolean {
  const c = m.capped;
  if (!c) return false;
  if (beforeReset(c, Date.now())) return false;
  const after = Math.max(c.at + 2_000, c.guessed ? 0 : (c.resetsAt ?? 0));
  if ((busySince && busySince > after) || (lastUserAt && lastUserAt > after)) {
    delete m.capped;
    saveState();
    return true;
  }
  return false;
}

export function cappedView(m: SessionMeta | undefined): CappedView | undefined {
  const c = m?.capped;
  if (!c) return undefined;
  return {
    at: c.at,
    ...(c.which ? { which: c.which } : {}),
    ...(c.resetsAt ? { resetsAt: c.resetsAt } : {}),
    ...(c.guessed ? { guessed: true } : {}),
    ...(c.auto ? { auto: c.auto } : {}),
    ...(c.missed ? { missed: c.missed, missedAt: c.missedAt ?? c.at } : {}),
    ...(c.sentAt ? { sentAt: c.sentAt } : {}),
    streak: m?.autoCont?.streak ?? 0,
  };
}

export type CappedOp = 'auto' | 'cancel';
/** [Auto continue] (or [Continue] past the reset: fires now) · [✕] cancels it */
export function cappedAct(id: string, op: CappedOp, now = Date.now()): { ok: boolean; message: string; fireAt?: number } {
  const m = state.sessions[id];
  if (!m?.capped) return { ok: false, message: 'That session isn’t capped any more.' };
  if (op === 'cancel') {
    delete m.capped.auto;
    delete m.autoCont;
    saveState();
    return { ok: true, message: 'Auto continue cancelled.' };
  }
  // the same press again (the phone retries when its answer got lost, D-1106): what's under way stays as it is
  if (m.capped.sentAt && now - m.capped.sentAt < OURS_MS) return { ok: true, message: 'Continuing…' };
  if (m.capped.auto && m.capped.auto <= now + 1000) return { ok: true, fireAt: m.capped.auto, message: 'Continuing…' };
  delete m.capped.missed;
  delete m.capped.missedAt;
  m.capped.auto = fireAt(m.capped, now);
  m.autoCont = { streak: m.autoCont?.streak ?? 0 };
  saveState();
  kick();
  return { ok: true, fireAt: m.capped.auto, message: m.capped.auto <= now ? 'Continuing…' : `Continues at ${when(m.capped.auto, now)}.` };
}

// ── the timer ─────────────────────────────────────────────────────────────────────────────────────────────────────

let snapOf: () => Snapshot | undefined = () => undefined;
let changed: () => void = () => {};
let timer: NodeJS.Timeout | undefined;
let running = false;
let replaced: (id: string, at: number) => boolean = () => false;
let sender: (id: string, text: string) => Promise<{ ok: boolean; message: string }> = sendToSession;

/** one pass: every due Auto continue is sent (or skipped: it moved by itself / its tab is closed) */
export async function cappedTick(now = Date.now()): Promise<number> {
  if (running) return 0;
  running = true;
  let n = 0;
  try {
    const snap = snapOf();
    for (const [id, m] of Object.entries(state.sessions)) {
      const c = m.capped;
      if (!c?.auto || c.auto > now) continue;
      const s = snap?.sessions.find((x) => x.id === id);
      if (replaced(id, c.auto + AFTER_RESET_MS)) {
        delete c.auto; // your own message goes in at this reset
        saveState();
        n++;
        continue;
      }
      if (s && ((s.state === 'working' && !holdsBack(m, s.stateSince, now)) || s.state === 'needs-you')) {
        // it moved by itself (Claude's own auto-continue, or you): ours steps aside (D-1093)
        delete m.capped;
        saveState();
        n++;
        continue;
      }
      delete c.auto;
      const late = now - (c.resetsAt ?? now) > 10 * 60_000;
      const r = s && s.state !== 'ended' ? await sender(id, CONT_TEXT) : { ok: false, message: 'ended' };
      if (r.ok) {
        c.sentAt = now;
        m.autoCont = { streak: (m.autoCont?.streak ?? 0) + 1, sentAt: now };
        emit({ type: 'session:continued', id, late });
      } else {
        c.missed = s?.state === 'ended' || !s || /isn't running/i.test(r.message) ? 'tab-closed' : r.message.slice(0, 160);
        c.missedAt = now;
        emit({ type: 'session:continue-missed', id });
      }
      saveState();
      n++;
    }
  } finally {
    running = false;
  }
  if (n) changed();
  plan();
  return n;
}

/** the next due one sets the timer (at most a minute away: a sleeping PC's clock jumps, this catches up) */
function plan(): void {
  if (timer) clearTimeout(timer);
  const next = Math.min(...Object.values(state.sessions).map((m) => m.capped?.auto ?? Infinity));
  if (next === Infinity) return (timer = undefined);
  timer = setTimeout(() => void cappedTick(), Math.min(60_000, Math.max(250, next - Date.now())));
  timer.unref?.();
}

/** something changed: look now */
export const kick = () => setTimeout(() => void cappedTick(), 50).unref?.();

export function initCapped(o: { snap: () => Snapshot | undefined; changed: () => void; replaced?: typeof replaced; send?: typeof sender }): void {
  if (o.replaced) replaced = o.replaced;
  snapOf = o.snap;
  changed = o.changed;
  if (o.send) sender = o.send;
  setTimeout(() => void cappedTick(), 5_000).unref?.(); // after the first rebuild: a reset missed while off is caught up (D-1100)
}
