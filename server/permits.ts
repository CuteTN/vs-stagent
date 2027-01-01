import crypto from 'node:crypto';
import type http from 'node:http';
import type { AskQuestion } from '../shared/types.ts';
import { cleanAnswers, questionsOf } from './chatKit.ts';
import { phoneMayAnswer } from './devices.ts';

// 📱 🔐 Allow / Deny from the phone (Phase 30c, D-1124, D-1125). Claude Code asks our `PermissionRequest` hook next to the
// dialog on the PC; the first answer wins. We keep that question open until your phone answers, or until it's over on
// the PC: then the hook gets `{}` (no opinion). Nothing here ever decides by itself.

export interface Ask {
  id: string;
  at: number;
  tool: string;
  folder: string;
  fields: { name: string; text: string }[]; // everything Claude passes to the tool, whole
  tooLong?: boolean; // can't be shown whole on a phone → [Deny] only
  questions?: AskQuestion[]; // ❓ Claude's multiple-choice question instead of a permission
}
interface Held extends Ask {
  sessionId: string;
  input: Record<string, unknown>;
  release: (answer: object) => void;
  sawWaiting?: boolean;
  asksAgain?: boolean; // held by scripts/ask-phone.mjs: after a restart it asks us once more (D-1201)
  sessionGoneAt?: number;
}

const held = new Map<string, Held>();
const MAX_SHOWN = 100_000;
const KEEP_ALIVE_MS = 25_000;
const GONE_MS = 30_000; // its session isn't there any more: Claude was killed, and nobody waits for the answer
const SETTLE_MS = 5_000; // Claude writes "waiting" into its session file a moment after it asks

let changed: () => void = () => {};
export const onPermitsChange = (fn: () => void) => (changed = fn);

/** letters that don't show, or turn the text around, could hide what a command really does: shown by their number */
const HIDDEN_LETTERS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\u{e0000}-\u{e007f}]/gu;
export const visible = (text: string): string => text.replace(/\r\n/g, '\n').replace(HIDDEN_LETTERS, (letter) => `⟦U+${letter.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}⟧`);

/** every field, whole (D-1134); 👽 Lazer's cards use it too */
export function shownWhole(input: Record<string, unknown>): Pick<Ask, 'fields' | 'tooLong'> {
  const fields = Object.entries(input).map(([name, value]) => ({ name: visible(name), text: visible(typeof value === 'string' ? value : JSON.stringify(value, null, 2)) }));
  const length = fields.reduce((sum, field) => sum + field.name.length + field.text.length, 0);
  return length > MAX_SHOWN ? { fields: [], tooLong: true } : { fields };
}

/** a PermissionRequest hook came in. true = the question stays open and `res` is ours; false = no phone may answer it */
export function holdPermission(body: any, res: http.ServerResponse, firstAskedAt?: number, now = Date.now()): boolean {
  if (!phoneMayAnswer() || typeof body?.session_id !== 'string' || typeof body.tool_name !== 'string') return false;
  const input: Record<string, unknown> = body.tool_input && typeof body.tool_input === 'object' ? body.tool_input : {};
  const questions = body.tool_name === 'AskUserQuestion' ? questionsOf(input) : undefined;
  const id = crypto.randomBytes(12).toString('base64url');
  // the answer is JSON, which may start with spaces: one now and then keeps the line from being called dead
  res.writeHead(200, { 'content-type': 'application/json' });
  res.write(' ');
  const keepAlive = setInterval(() => res.write(' '), KEEP_ALIVE_MS);
  const gone = () => {
    clearInterval(keepAlive);
    if (held.delete(id)) changed();
  };
  res.on('close', gone); // Claude stopped, or its tab was closed
  held.set(id, {
    id,
    sessionId: body.session_id,
    at: firstAskedAt ? Math.min(firstAskedAt, now) : now,
    ...(firstAskedAt ? { asksAgain: true } : {}),
    tool: visible(body.tool_name),
    folder: typeof body.cwd === 'string' ? visible(body.cwd) : '',
    ...shownWhole(input),
    ...(questions ? { questions } : {}),
    input,
    release: (answer) => {
      gone();
      res.end(JSON.stringify(answer));
    },
  });
  changed();
  return true;
}

/** what's open in this session, oldest first */
export const asksOf = (sessionId: string): Ask[] =>
  [...held.values()].filter((ask) => ask.sessionId === sessionId).map(({ id, at, tool, folder, fields, tooLong, questions }) => ({ id, at, tool, folder, fields, ...(tooLong ? { tooLong } : {}), ...(questions ? { questions } : {}) }));

type Result = { ok: boolean; message: string };
const answered = new Map<string, { decision: unknown; result: Result }>(); // the same tap again (its answer got lost) → the same result
const REMEMBER = 200;

/** your tap on the phone */
export function decidePermission(sessionId: string, askId: string, decision: unknown, rawAnswers: unknown): Result {
  const before = answered.get(askId);
  if (before && before.decision === decision) return before.result;
  const ask = held.get(askId);
  if (!ask || ask.sessionId !== sessionId) return { ok: false, message: 'Too late: that one is already answered.' };
  if (decision !== 'allow' && decision !== 'deny') return { ok: false, message: 'That didn’t work.' };
  if (decision === 'allow' && ask.tooLong) return { ok: false, message: 'It’s too long to show here. Allow it on the PC.' };
  const answers = ask.questions && decision === 'allow' ? cleanAnswers(ask.questions, rawAnswers) : undefined;
  if (ask.questions && decision === 'allow' && !answers) return { ok: false, message: 'Answer every question first.' };
  const denied = ask.questions ? 'The user skipped the question, from their phone. Go on without it, or ask in plain words.' : 'The user said no, from their phone. Don’t try it another way: say what you wanted to do, and ask.';
  ask.release({
    hookSpecificOutput: {
      hookEventName: 'PermissionRequest',
      decision: decision === 'deny' ? { behavior: 'deny', message: denied } : { behavior: 'allow', ...(answers ? { updatedInput: { ...ask.input, answers } } : {}) },
    },
  });
  const result = { ok: true, message: ask.questions ? (decision === 'allow' ? '❓ Answered.' : 'Skipped.') : decision === 'allow' ? '✅ Allowed.' : '⛔ Denied.' };
  answered.set(askId, { decision, result });
  if (answered.size > REMEMBER) answered.delete(answered.keys().next().value!);
  return result;
}

/** a tool ran: that question was answered on the PC. `undefined` = everything in this session */
export function permissionOver(sessionId: string, ran?: { tool_name?: unknown; tool_input?: unknown }): void {
  const input = JSON.stringify(ran?.tool_input);
  for (const ask of [...held.values()]) {
    if (ask.sessionId !== sessionId) continue;
    if (!ran) ask.release({});
    else if (ask.tool === ran.tool_name && JSON.stringify(ask.input) === input) return ask.release({}); // one run = one question
  }
}

/** Claude's own session file says `waiting` while a dialog is open on the PC: not any more → answered there (either way) */
export function sweepPermissions(sessionOf: (id: string) => { status?: string; statusUpdatedAt?: number } | undefined, now = Date.now()): void {
  for (const ask of [...held.values()]) {
    const session = sessionOf(ask.sessionId);
    if (session) ask.sessionGoneAt = undefined;
    else if (ask.asksAgain && now - (ask.sessionGoneAt ??= now) > GONE_MS) {
      ask.release({});
      continue;
    }
    if (session?.status === 'waiting') ask.sawWaiting = true;
    else if (session && (ask.sawWaiting || now - ask.at > SETTLE_MS) && (session.statusUpdatedAt ?? 0) > ask.at) ask.release({});
  }
}

/** VS-Stagent stops: an open question goes back to the dialog on the PC. One that can ask again gets no answer, only the end of the line */
export function releasePermissions(): void {
  for (const ask of [...held.values()]) if (!ask.asksAgain) ask.release({});
}
