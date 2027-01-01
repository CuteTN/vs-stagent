import type { AskQuestion, ScheduledView, SessionView, Snapshot } from '../shared/types.ts';
import { isBusy } from '../shared/types.ts';
import { questionsOf } from './chatKit.ts';
import { cardsReachPhone, hooksMissing } from './hooks.ts';
import { asksOf, decidePermission, type Ask } from './permits.ts';
import { requestRecap } from './moma.ts';
import { followPhoneChat, phoneNote, sentFromPhone, type SentMessage } from './phoneMessages.ts';
import { schedule, scheduledView, sendScheduledNow, unschedule } from './scheduled.ts';
import { sendToSession } from './send.ts';
import { meta, saveState, state } from './state.ts';
import { logActivity } from './stats.ts';
import { lastReplyOf } from './transcripts.ts';

// 📱 💬 One session on the phone (Phase 30b, D-1120…D-1123): where it stands, Claude's last reply, and your answer.
// Only for a phone you allowed ([May use Claude and see its files], D-1127), unlocked (D-1132), and only what your lens shows.

export interface PhoneSession {
  recap?: { lines: string[]; needsFromYou?: string };
  short?: string; // no current recap: the start of Claude's last reply
  canRecap: boolean; // [🌰 Request recap]
  recapping: boolean;
  recapFailed: boolean;
  draft?: string; // 💬 what waits in its box on the PC
  closed: boolean; // its tab is closed
  busy: boolean;
  waits: boolean; // a permission or question is open on the PC
  asks: Ask[]; // 🔐 … and you can answer it here (30c)
  onPc?: AskQuestion[]; // ❓ … or you can't: VS-Stagent was off or restarted meanwhile. Then at least you can read it (D-1199)
  sent?: { last: SentMessage; earlier: number }; // 💬 what you sent it from the phone (D-1165)
  scheduled: ScheduledView[]; // ⏰ what goes in later (D-1186)
  resetAt?: number; // ⏰ when the limit resets, if we know
  oldHooks: boolean; // you can't: ❔ 🔧 Prerequisites → [Update] on the PC
}

const CUT_AT = 400; // the hook keeps this much of a reply for the card
const shortOf = (reply: string) => (reply.length < CUT_AT - 1 ? reply : `${reply.replace(/\s*\S*$/, '')}…`); // never cut inside a word

const find = (snap: Snapshot, id: string): SessionView | undefined => snap.sessions.find((s) => s.id === id && !s.archived);

export async function phoneSession(snap: Snapshot, id: string, file: string | undefined): Promise<PhoneSession | undefined> {
  const s = find(snap, id);
  if (!s) return undefined;
  const current = s.recap && !s.recap.old ? s.recap : undefined;
  const { messages: sent, question } = await followPhoneChat(file);
  const asks = asksOf(id);
  const onPc = s.state === 'needs-you' && !asks.length && question ? questionsOf(question.input) : undefined;
  return {
    ...(current ? { recap: { lines: current.lines, ...(current.needsFromYou ? { needsFromYou: current.needsFromYou } : {}) } } : {}),
    ...(!current && s.lastReply ? { short: shortOf(s.lastReply) } : {}),
    canRecap: !!s.recapStale && !s.recapping,
    recapping: !!s.recapping,
    recapFailed: !!s.recapStale && !s.recapping && !!state.sessions[id]?.recapFailedAt,
    ...(s.draft ? { draft: s.draft } : {}),
    closed: s.state === 'ended',
    busy: isBusy(s.state),
    waits: s.state === 'needs-you',
    asks,
    ...(onPc ? { onPc } : {}),
    ...(sent.length ? { sent: { last: sent.at(-1)!, earlier: sent.length - 1 } } : {}),
    scheduled: scheduledView(id) ?? [], // not the view's: you just changed it, and that one is a moment old
    ...(s.resetAt ? { resetAt: s.resetAt } : {}),
    oldHooks: hooksMissing().includes('PermissionRequest'),
  };
}

/** 💬 your last messages from the phone, newest first */
export async function phoneSent(snap: Snapshot, id: string, file: string | undefined): Promise<SentMessage[] | undefined> {
  return find(snap, id) ? [...(await sentFromPhone(file))].reverse() : undefined;
}

/** the whole last reply, from the transcript; the hook's copy stops at 4,000 characters */
export async function phoneReply(snap: Snapshot, id: string, file: string | undefined): Promise<string | undefined> {
  if (!find(snap, id)) return undefined;
  return (file ? await lastReplyOf(file) : undefined) ?? state.sessions[id]?.lastReplyFull ?? '';
}

export function phoneRecap(snap: Snapshot, id: string): { ok: boolean; message?: string } {
  const s = find(snap, id);
  if (!s) return { ok: false, message: 'That session isn’t there any more.' };
  if (s.recapStale && !s.recapping) requestRecap(id);
  return { ok: true };
}

/** 🔐 [Allow] / [Deny] / ❓ your choice */
export function phonePermit(snap: Snapshot, body: Record<string, unknown>): { ok: boolean; message: string } {
  const id = String(body.id ?? '');
  if (!find(snap, id)) return { ok: false, message: 'That session isn’t there any more.' };
  const r = decidePermission(id, String(body.ask ?? ''), body.decision, body.answers);
  if (r.ok && !asksOf(id).length && meta(id).needsYou) {
    delete meta(id).needsYou;
    saveState();
  }
  return r;
}

/** ⏰ add / cancel / send now, only on a session your lens shows */
export async function phoneSchedule(snap: Snapshot, body: Record<string, unknown>): Promise<{ ok: boolean; message: string }> {
  const s = find(snap, String(body.id ?? ''));
  if (!s) return { ok: false, message: 'That session isn’t there any more.' };
  if (body.op === 'cancel') return unschedule(s.id, body.messageId);
  if (body.op === 'now') return sendScheduledNow(s.id, body.messageId, s.state !== 'ended');
  if (body.op !== 'add' || !/^[\w-]{8,64}$/.test(String(body.messageId ?? ''))) return { ok: false, message: 'That didn’t work.' };
  if (s.state === 'ended') return { ok: false, message: 'Its tab is closed on the PC, so it can’t get messages.' };
  return schedule(s.id, body.text, body.at, 'phone', String(body.messageId));
}

type Answer = { ok: boolean; message: string; kept?: boolean };
const answers = new Map<string, Promise<Answer>>(); // the phone's own number per message: sent again after a lost answer, it goes in once
const REMEMBER = 200;

/** your words into the session's own inbox, like 📨 on the PC (D-188). Not possible → they wait as its 💬 draft (D-1123) */
export function phoneAnswer(snap: Snapshot, body: Record<string, unknown>, sent: (id: string) => void): Promise<Answer> {
  const id = String(body.id ?? ''), text = String(body.text ?? '').trim(), messageId = String(body.messageId ?? '');
  const s = find(snap, id);
  if (!s) return Promise.resolve({ ok: false, message: 'That session isn’t there any more.' });
  if (!text) return Promise.resolve({ ok: false, message: 'Write something first.' });
  if (!/^[\w-]{8,64}$/.test(messageId)) return Promise.resolve({ ok: false, message: 'That didn’t work.' });
  const before = answers.get(messageId);
  if (before) return before;
  const answer = (async (): Promise<Answer> => {
    const r = s.state === 'ended' ? { ok: false, closed: true, message: '' } : await sendToSession(id, text, phoneNote(cardsReachPhone()));
    const who = `${s.animal.emoji} ${s.animal.name}`;
    if (r.ok) {
      logActivity(id, 'prompt');
      sent(id);
      return { ok: true, message: `📨 Sent to ${who}.` };
    }
    meta(id).draft = text;
    meta(id).draftAt = Date.now();
    saveState();
    return { ok: false, kept: true, message: `Not sent: ${r.closed ? `${who}’s tab is closed on the PC.` : r.message} Your words wait there, in its 💬 box.` };
  })();
  answers.set(messageId, answer);
  if (answers.size > REMEMBER) answers.delete(answers.keys().next().value!);
  return answer;
}
