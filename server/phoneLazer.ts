import type http from 'node:http';
import type { LazerItem, LazerState } from '../shared/types.ts';
import { answerLazerQuestion, answerPermission, interruptLazer, lazerState, openInput } from './lazer.ts';
import { shownWhole } from './permits.ts';
import { undoLog } from './worklog.ts';

// 📱 👽 Lazer on the phone (Phase 30d, D-1128, D-1131): the same one chat as on the PC, its whole history, text in and out,
// his Allow and question cards. Only for an unlocked phone you allowed, like Claude's sessions (server/phone.ts).
// He writes word by word: each phone gets only the messages that changed, a few times a second.

export type PhoneLazerItem =
  | Exclude<LazerItem, { kind: 'permission' }>
  // open = every field, whole, like a session's card (D-1134); answered = the short line
  | (Extract<LazerItem, { kind: 'permission' }> & { fields?: { name: string; text: string }[]; tooLong?: boolean });

/** a change: forget `drop` old messages at the top, then everything from `from` on is `items` */
export interface PhoneLazerStep {
  drop: number;
  from: number;
  items: PhoneLazerItem[];
  status: LazerState['status'];
  error?: string;
  workingOn?: string;
  logs: { lid: string; title: string; until: number }[]; // 🪵 just logged, [Undo] while it lasts
}

const forPhone = (item: LazerItem): PhoneLazerItem => {
  if (item.kind !== 'permission' || item.outcome) return item;
  const input = openInput(item.requestId);
  return input ? { ...item, ...shownWhole(input) } : item;
};

const STEP_MS = 300;
const readers = new Map<http.ServerResponse, { sent: string[]; header: string }>();
let timer: NodeJS.Timeout | undefined;

function sendStep(res: http.ServerResponse, reader: { sent: string[]; header: string }, first = false): void {
  const s = lazerState();
  const now = s.items.map((item) => JSON.stringify(forPhone(item)));
  // the chat keeps its newest messages: the oldest ones leave at the top
  const drop = now.length ? Math.max(0, reader.sent.indexOf(now[0])) : reader.sent.length;
  const had = reader.sent.slice(drop);
  let from = 0;
  while (from < had.length && from < now.length && had[from] === now[from]) from++;
  const header = JSON.stringify({
    status: s.status,
    ...(s.lastError ? { error: s.lastError } : {}),
    ...(s.workingOn ? { workingOn: `${s.workingOn.emoji} ${s.workingOn.title}` } : {}),
    logs: s.pendingLogs.map(({ lid, title, until }) => ({ lid, title, until })),
  });
  if (!first && header === reader.header && !drop && from === now.length && from === had.length) return;
  Object.assign(reader, { sent: now, header });
  res.write(`event: lazer\ndata: {"drop":${drop},"from":${from},"items":[${now.slice(from).join(',')}],${header.slice(1)}\n\n`);
}

/** this phone has his tab open */
export function readLazer(res: http.ServerResponse): void {
  const reader = { sent: [], header: '' };
  readers.set(res, reader);
  res.on('close', () => readers.delete(res));
  sendStep(res, reader, true);
}

/** he wrote something, or the chat changed */
export function phoneLazerChanged(): void {
  if (!readers.size) return;
  timer ??= setTimeout(() => {
    timer = undefined;
    for (const [res, reader] of readers) if (!res.writableEnded) sendStep(res, reader);
  }, STEP_MS);
}

type Result = { ok: boolean; message?: string };
const sentMessages = new Map<string, Result>(); // sent again after a lost answer: he gets it once
const REMEMBER = 200;

export function lazerSayOnce(body: Record<string, unknown>, say: (text: string) => Result): Result {
  const messageId = String(body.messageId ?? '');
  if (!/^[\w-]{8,64}$/.test(messageId)) return { ok: false, message: 'That didn’t work.' };
  const before = sentMessages.get(messageId);
  if (before) return before;
  if (lazerState().status === 'thinking') return { ok: false, message: 'Lazer is still busy. Wait for him, or press Stop.' };
  const result = say(String(body.text ?? ''));
  if (result.ok) sentMessages.set(messageId, result);
  if (sentMessages.size > REMEMBER) sentMessages.delete(sentMessages.keys().next().value!);
  return result;
}

/** his Allow card or his question, answered on the phone. Never "always allow" (D-1124) */
export function lazerPermit(body: Record<string, unknown>): Result {
  const requestId = String(body.ask ?? ''), decision = body.decision;
  const item = lazerState().items.find((x) => (x.kind === 'permission' || x.kind === 'question') && x.requestId === requestId);
  if ((item?.kind !== 'permission' && item?.kind !== 'question') || (decision !== 'allow' && decision !== 'deny')) return { ok: false, message: 'That one is gone.' };
  const done = item.kind === 'question' ? (decision === 'allow' ? '❓ Answered.' : 'Skipped.') : decision === 'allow' ? '✅ Allowed.' : '⛔ Denied.';
  if (item.outcome) return item.outcome === (item.kind === 'question' ? (decision === 'allow' ? 'answered' : 'skipped') : decision === 'allow' ? 'allowed' : 'denied') ? { ok: true, message: done } : { ok: false, message: 'Too late: that one is already answered.' };
  if (item.kind === 'question') {
    const r = answerLazerQuestion(requestId, decision === 'deny' ? null : (body.answers ?? {}));
    return r.ok ? { ok: true, message: done } : r;
  }
  const shown = forPhone(item);
  if (decision === 'allow' && shown.kind === 'permission' && shown.tooLong) return { ok: false, message: 'It’s too long to show here. Allow it on the PC.' };
  return answerPermission(requestId, decision) ? { ok: true, message: done } : { ok: false, message: 'That one is gone.' };
}

export function lazerStop(): Result {
  if (lazerState().status !== 'idle') interruptLazer(); // a late tap: he was done already
  return { ok: true };
}

export const lazerUndoLog = (body: Record<string, unknown>): Result => (undoLog(String(body.lid ?? '')) ? { ok: true, message: '↩ Taken back.' } : { ok: false, message: 'Too late: it’s already written.' });
