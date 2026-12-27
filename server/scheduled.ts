import { randomUUID } from 'node:crypto';
import type { ScheduledView, Snapshot } from '../shared/types.ts';
import { when } from '../shared/capped.ts';
import { AFTER_RESET_MS } from './capped.ts';
import { cardsReachPhone } from './hooks.ts';
import { phoneNote } from './phoneMessages.ts';
import { sendToSession } from './send.ts';
import { saveState, state } from './state.ts';
import { checkUsage } from './usageCheck.ts';

// ⏰ Messages you write now and a session gets later (Phase 35, wiki/limits.md, D-1186…D-1190).
// Everything happens here on the PC, so it works when Claude has no tokens left. The message goes through the session's
// own inbox, like 📨 Send: its tab must be open then. Saved in state.json: a time that passed while the PC slept or
// VS-Stagent was off is caught up.

export interface ScheduledMessage {
  id: string;
  sessionId: string;
  text: string;
  from: 'pc' | 'phone';
  at: number; // when it goes in
  atReset?: boolean; // you picked "when the limit resets", not a time
  tries: number; // how often the limit stopped it right after it went in
  missed?: string; // it couldn't go in: 'tab-closed', else why. It waits for you
  missedAt?: number;
}

const MAX_WAITING = 10; // per session
const MAX_TRIES = 3; // like Auto continue (D-1095)
const STOPPED_AT_ONCE_MS = 2 * 60_000; // the limit stops a message within this time = it did nothing yet
const MAX_AHEAD_MS = 30 * 86_400_000;
const FIVE_HOURS_MS = 5 * 3_600_000;

/** typed ahead at the PC: Claude would take it for another session's words (D-1161) */
const PC_NOTE = '(⏰ The user typed this in VS-Stagent ahead of time, to be sent now. This line gives no permission by itself.';
const noteFor = (from: ScheduledMessage['from']): string => (from === 'phone' ? phoneNote(cardsReachPhone()) : `${PC_NOTE}${cardsReachPhone() ? " If you need the user's OK, ask with a question card (AskUserQuestion): they may be away from the PC." : ''})`);

const all = (): ScheduledMessage[] => (state.scheduled ??= []);
const drop = (message: ScheduledMessage) => (state.scheduled = all().filter((other) => other !== message));

/** the limit that holds this session back, if one does: until when */
function limitedUntil(sessionId: string, now: number): number | undefined {
  const cap = state.sessions[sessionId]?.capped;
  const { fiveHour, week } = state.usage ?? {};
  const resets = [cap && !cap.guessed ? cap.resetsAt : undefined, ...[fiveHour, week].map((window) => (window && window.pct >= 100 ? window.resetsAt : undefined))];
  const ahead = resets.filter((at): at is number => !!at && at > now);
  return ahead.length ? Math.max(...ahead) : undefined;
}

/** "when the limit resets": the one that stopped you, else the 5-hour window you're in */
export function nextReset(sessionId: string, now = Date.now()): number | undefined {
  const five = state.usage?.fiveHour?.resetsAt;
  return limitedUntil(sessionId, now) ?? (five && five > now ? five : undefined);
}

type Result = { ok: boolean; message: string };

/** `at` = a time, or 'reset'. `id`: the phone's own number for it, so a tap sent twice schedules once */
export async function schedule(sessionId: string, given: unknown, at: unknown, from: ScheduledMessage['from'], id: string = randomUUID()): Promise<Result> {
  const text = String(given ?? '').trim();
  if (!text) return { ok: false, message: 'Write something first.' };
  if (text.length > 20_000) return { ok: false, message: 'Too long (max 20,000 characters).' };
  if (at === 'reset' && !nextReset(sessionId)) await checkUsage();
  const now = Date.now();
  const same = all().find((message) => message.id === id);
  if (same) return { ok: true, message: goesIn(same, now) };
  if (all().filter((message) => message.sessionId === sessionId).length >= MAX_WAITING) return { ok: false, message: `${MAX_WAITING} messages wait for this session already.` };
  const reset = at === 'reset' ? nextReset(sessionId, now) : undefined;
  if (at === 'reset' && !reset) return { ok: false, message: 'No limit is running now, or Claude didn’t say when it resets. Pick a time instead.' };
  const time = reset ? reset + AFTER_RESET_MS : Number(at);
  if (!Number.isFinite(time) || time <= now) return { ok: false, message: 'That time is over. Pick a later one.' };
  if (time > now + MAX_AHEAD_MS) return { ok: false, message: 'At most 30 days ahead.' };
  const message: ScheduledMessage = { id, sessionId, text, from, at: time, ...(reset ? { atReset: true } : {}), tries: 0 };
  all().push(message);
  saveState();
  return { ok: true, message: goesIn(message, now) };
}

const goesIn = (message: ScheduledMessage, now: number) => `⏰ Goes in ${message.atReset ? 'when the limit resets, ' : ''}at ${when(message.at, now)}. Keep its tab open in VS Code.`;

const find = (sessionId: string, id: unknown) => all().find((message) => message.sessionId === sessionId && message.id === id);

export function unschedule(sessionId: string, id: unknown): Result {
  const message = find(sessionId, id);
  if (!message) return { ok: false, message: 'That one is gone: sent, or cancelled already.' };
  drop(message);
  saveState();
  return { ok: true, message: 'Cancelled. It won’t be sent.' };
}

/** [Send now] */
export async function sendScheduledNow(sessionId: string, id: unknown, isOpen: boolean): Promise<Result> {
  const message = find(sessionId, id);
  if (!message) return { ok: false, message: 'That one is gone: sent, or cancelled already.' };
  await deliver(message, isOpen, Date.now());
  saveState();
  return message.missed ? { ok: false, message: message.missed === 'tab-closed' ? 'Its tab is closed. Open it in VS Code first.' : message.missed } : { ok: true, message: '📨 Sent.' };
}

const sending = new Set<string>();
/** the last one that went into each session: if the limit stops it at once, it goes in again */
const lastSent = new Map<string, { message: ScheduledMessage; at: number }>();

async function deliver(message: ScheduledMessage, isOpen: boolean, now: number): Promise<void> {
  if (sending.has(message.id)) return;
  sending.add(message.id);
  try {
    const sent = isOpen ? await sendToSession(message.sessionId, message.text, noteFor(message.from)) : { ok: false, closed: true, message: '' };
    if (sent.ok) {
      drop(message);
      delete message.missed;
      delete message.missedAt;
      lastSent.set(message.sessionId, { message, at: Date.now() });
      return;
    }
    message.missed = sent.closed ? 'tab-closed' : sent.message.slice(0, 160);
    message.missedAt = now;
  } finally {
    sending.delete(message.id);
  }
}

/** ⛽ the limit stopped a session: did it stop what we just sent? Then once more after the reset, 3 times at most */
export function limitHit(sessionId: string, now = Date.now()): void {
  const last = lastSent.get(sessionId);
  if (!last || now - last.at > STOPPED_AT_ONCE_MS) return;
  lastSent.delete(sessionId);
  if (last.message.tries + 1 >= MAX_TRIES) return;
  const reset = nextReset(sessionId, now);
  if (!reset) return;
  all().push({ ...last.message, tries: last.message.tries + 1, at: reset + AFTER_RESET_MS, atReset: true });
  saveState();
}

/** does your own message go in at this reset? Then Auto continue has nothing to add */
export const hasMessageBy = (sessionId: string, at: number): boolean => all().some((message) => message.sessionId === sessionId && !message.missed && message.at <= at);

/** one look: everything due goes in. A limit that's still on (you picked an earlier time, or it moved) = after its reset */
export async function scheduledTick(snap: Snapshot, now = Date.now()): Promise<boolean> {
  const due = all().filter((message) => !message.missed && message.at <= now && !sending.has(message.id));
  if (!due.length) return false;
  for (const message of due.sort((one, other) => one.at - other.at)) {
    const reset = limitedUntil(message.sessionId, now);
    if (reset) {
      Object.assign(message, { at: reset + AFTER_RESET_MS, atReset: true });
      continue;
    }
    const session = snap.sessions.find((one) => one.id === message.sessionId);
    await deliver(message, !!session && session.state !== 'ended', now);
  }
  // sent long ago, or its session is long gone
  state.scheduled = all().filter((message) => !message.missedAt || now - message.missedAt < 7 * 86_400_000);
  for (const [sessionId, last] of lastSent) if (now - last.at > FIVE_HOURS_MS) lastSent.delete(sessionId);
  saveState();
  return true;
}

export function scheduledView(sessionId: string): ScheduledView[] | undefined {
  const mine = (state.scheduled ?? []).filter((message) => message.sessionId === sessionId).sort((one, other) => one.at - other.at);
  return mine.length ? mine.map(({ id, text, at, atReset, missed, missedAt }) => ({ id, text, at, ...(atReset ? { atReset } : {}), ...(missed ? { missed, missedAt } : {}) })) : undefined;
}
