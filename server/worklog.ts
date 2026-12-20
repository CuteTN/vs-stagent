import { randomUUID } from 'node:crypto';
import type { LazerTemplate, PendingLog, Snapshot, WorkingOn, WorkLogEntry } from '../shared/types.ts';
import { audit, readAudit } from './audit.ts';
import { emit } from './events.ts';
import { resolveRef } from './lazerApi.ts';
import { saveState, state } from './state.ts';

// 🪵 👽 Lazer's work log (wiki/lazer.md, Phase 22c): 🪬 Retrox can't see Lazer's chat, so Lazer writes a short log of
// the work he did into an item's 🕰️ audit log (D-702). Only a record: no focus time, energy or wins (D-710).
//  · "Working on" (D-752): the item his reminders + auto log go to; you pick it, or he switches it on a new mention;
//    it empties only on 💬 New Chat (D-763)
//  · Undo only for a few seconds: the line isn't written until then (D-754)
//  · [Auto log] (D-723, D-753): at most one log per message of yours, and only into the "Working on" item

const UNDO_MS = 10_000;
const MAX_TEXT = 2_000; // 🪵 a work-log value keeps more than the audit log's usual 300 (D-755)
const pending = new Map<string, PendingLog & { request: string; summary: string; timer: NodeJS.Timeout }>();
let turn = 0; // one per message of yours to Lazer
let autoTurn = -1; // the turn the last auto log was made in
let notify: () => void = () => {};
export const onWorklogChange = (fn: () => void) => void (notify = fn);

/** a new message of yours: a new turn for the "once per message" rule */
export const newTurn = () => void turn++;

const box = () => (state.lazer ??= {});
export const workingOn = (): WorkingOn | undefined => box().workingOn;

function asWorking(snap: Snapshot, ref: string): WorkingOn | { error: string } {
  const it = resolveRef(snap, ref);
  if ('error' in it) return it;
  return it.kind === 'task'
    ? { id: it.t.id, kind: 'task', title: it.t.title, emoji: '📝' }
    : { id: it.s.id, kind: 'session', title: `${it.s.animal.name} · ${it.s.title || it.s.folder}`, emoji: it.s.animal.emoji };
}

/** you (the box) or Lazer (`stagent working`) picks the item; null = nothing (only you, from the box) */
export function setWorkingOn(snap: Snapshot, ref: string | null): { ok: boolean; message?: string; workingOn?: WorkingOn } {
  if (ref === null) {
    delete box().workingOn;
    saveState();
    notify();
    return { ok: true };
  }
  const w = asWorking(snap, ref);
  if ('error' in w) return { ok: false, message: w.error };
  box().workingOn = w;
  saveState();
  notify();
  return { ok: true, workingOn: w };
}

/** your message named items with @: the last one becomes "Working on", even with [Auto log] off (D-752) */
export function followMentions(snap: Snapshot, text: string): void {
  const refs = [...text.matchAll(/(^|\s)@([\w-]{3,})/g)].map((m) => m[2]).filter((r) => !['blaze', 'drift', 'sage', 'muse', 'moma'].includes(r.toLowerCase()));
  for (const r of refs.reverse()) {
    const w = asWorking(snap, r);
    if (!('error' in w)) {
      if (box().workingOn?.id !== w.id) (box().workingOn = w), saveState(), notify();
      return;
    }
  }
}

/** 💬 New Chat: a new chat starts with nothing (D-763) */
export function clearWorkingOn(): void {
  delete box().workingOn;
}

/** what Lazer is told with each of your messages (never shown in your bubble) */
export function contextLine(fromPhone = false): string {
  const w = box().workingOn;
  const auto = state.settings.lazerAutoLog;
  const phone = fromPhone ? ' · 📱 from their phone' : ''; // D-1128, explained in lazer-home/CLAUDE.md
  return w
    ? `\n\n(VS-Stagent: working on ${w.emoji} "${w.title}" (${w.id}) · 🪵 auto log ${auto ? 'ON' : 'OFF'}${phone})`
    : `\n\n(VS-Stagent: working on nothing · 🪵 auto log ${auto ? 'ON' : 'OFF'}${phone})`;
}
export const CONTEXT_RE = /\n\n\(VS-Stagent: working on [\s\S]*$/;

/** `stagent log <ref> --request "…" "<summary>" [--auto]` */
export function logWork(snap: Snapshot, ref: string, request: string, summary: string, auto: boolean): { ok: boolean; message?: string; text?: string } {
  const req = request.trim().slice(0, MAX_TEXT);
  const sum = summary.trim().slice(0, MAX_TEXT);
  if (!req) return { ok: false, message: 'The original request is required (--request "…").' };
  if (!sum) return { ok: false, message: 'Say in a few lines what went on (the summary).' };
  const w = asWorking(snap, ref);
  if ('error' in w) return { ok: false, message: w.error };
  if (auto) {
    if (!state.settings.lazerAutoLog) return { ok: false, message: '[Auto log] is off: remind the user instead, and log only when they ask.' };
    if (box().workingOn?.id !== w.id) return { ok: false, message: 'An auto log only goes into the "Working on" item.' };
    if (autoTurn === turn) return { ok: false, message: 'Already auto-logged for this message: one per message of the user.' };
    autoTurn = turn;
  }
  const lid = randomUUID().slice(0, 8);
  const until = Date.now() + UNDO_MS;
  const timer = setTimeout(() => commit(lid), UNDO_MS);
  pending.set(lid, { lid, id: w.id, title: `${w.emoji} ${w.title}`, until, auto, request: req, summary: sum, timer });
  notify();
  return { ok: true, text: `🪵 Logged into ${w.emoji} "${w.title}" (the user can undo it for ${UNDO_MS / 1000} s). Tell them in one short line: 🪵 logged into ${w.title}.` };
}

function commit(lid: string): void {
  const p = pending.get(lid);
  if (!p) return;
  pending.delete(lid);
  audit(p.id, 'worklog', { request: p.request, summary: p.summary, ...(p.auto ? { auto: true } : {}) });
  (state.worklogs ??= {})[p.id] = (state.worklogs[p.id] ?? 0) + 1;
  saveState();
  notify();
  emit({ type: 'worklog:add', id: p.id, auto: p.auto, at: Date.now() });
}

/** Undo = it was never written (D-754) */
export function undoLog(lid: string): boolean {
  const p = pending.get(lid);
  if (!p) return false;
  clearTimeout(p.timer);
  pending.delete(lid);
  if (p.auto && autoTurn === turn) autoTurn = -1; // undone → he may log this message again if you ask
  notify();
  return true;
}

export const pendingLogs = (): PendingLog[] => [...pending.values()].map(({ lid, id, title, until, auto }) => ({ lid, id, title, until, auto }));

/** On shutdown: a log whose Undo window is still open is kept, not lost */
export function flushLogs(): void {
  for (const lid of [...pending.keys()]) commit(lid);
}

/** 🪵 the card's section (D-764) */
export const workLog = (id: string): WorkLogEntry[] =>
  readAudit(id)
    .filter((l) => l.op === 'worklog')
    .map((l) => ({ t: l.t, request: String(l.request ?? ''), summary: String(l.summary ?? ''), auto: l.auto === true || undefined }));

// ---- 🔮 templates (D-712…D-715, D-759) -----------------------------------------------------------------------------
export const BUILT_IN: LazerTemplate[] = [
  { id: 'b-log', name: '🪵 Log work', text: 'Log work into [@item]', why: 'Lazer writes a short log of what you two did into that task or session, so 🪬 Retrox sees it in a retro.' },
  { id: 'b-add', name: '➕ Add a task', text: 'Add a task: [what], due [when]', why: 'A new task in your queue, with a due date if you give one.' },
  { id: 'b-find', name: '🔍 Find the session', text: 'Find the session where [what it was about]', why: 'Lazer searches every session, live or old, and offers to jump there.' },
  { id: 'b-split', name: '✂️ Split into steps', text: 'Split [@item] into tiny steps', why: 'Lazer adds 2–4 small first steps to a task that feels too big.' },
  { id: 'b-remind', name: '🎗️ Remind me', text: 'Remind me to [what] at [HH:MM]', why: 'A reminder card on your Queue at that time, today or every day.' },
  { id: 'b-untangle', name: '🧶 Untangle', text: 'Untangle this [@item]', why: 'Stuck? Lazer asks small questions until you know the first tiny step.' },
  // same words as the [💘 Make it interesting] button (web/bits.tsx interestingWith), so the persona reads both alike
  { id: 'b-interesting', name: '💘 Make it interesting', text: 'Make this interesting [@item]', why: 'A dull task or session gets a fresh angle from what you enjoy, so it’s easier to start.' },
  { id: 'b-off', name: '⛱️ Set a day off', text: 'Set a day off on [day]', why: 'A day off keeps your ❤️‍🔥 streak; Moma plans around it.' },
  // 🔮 D-809: the persona has the interview recipe (short questions, one at a time, then a proposal)
  { id: 'b-know', name: '🔮 Get to know me', text: 'Get to know me', why: 'Lazer asks a few short questions, one at a time, then proposes your 🪪 About me text. Nothing is saved until you say yes.' },
].map((t) => ({ ...t, builtIn: true }));

export const templates = (): LazerTemplate[] => [...BUILT_IN, ...(box().templates ?? [])];

/** your own: add (no id) or edit (id); Lazer adds one when you ask (`stagent template add`) */
export function saveTemplate(t: { id?: string; name?: string; text?: string; why?: string }): { ok: boolean; message?: string; template?: LazerTemplate } {
  const name = String(t.name ?? '').trim().slice(0, 60);
  const text = String(t.text ?? '').trim().slice(0, 2_000);
  const why = String(t.why ?? '').trim().slice(0, 300);
  if (!name || !text) return { ok: false, message: 'A template needs a name and its text.' };
  const own = (box().templates ??= []);
  if (t.id) {
    const x = own.find((o) => o.id === t.id);
    if (!x) return { ok: false, message: 'Only your own templates can be changed.' };
    Object.assign(x, { name, text, why });
    saveState();
    notify();
    return { ok: true, template: x };
  }
  const x: LazerTemplate = { id: `u-${randomUUID().slice(0, 8)}`, name, text, why };
  own.push(x);
  saveState();
  notify();
  return { ok: true, template: x };
}

export function deleteTemplate(id: string): boolean {
  const own = box().templates ?? [];
  const i = own.findIndex((o) => o.id === id);
  if (i < 0) return false;
  own.splice(i, 1);
  saveState();
  notify();
  return true;
}

/** `stagent pool`: where "best fit" may pick from (D-707): open tasks, live sessions, finished ones not retro'd yet */
export function logPool(snap: Snapshot): { id: string; kind: 'task' | 'session'; title: string; state: string }[] {
  const retrod = (id: string) => !!(state.retrox?.retros[id]?.writtenAt ?? state.retrox?.retros[id]?.before);
  const tasks = snap.tasks.filter((t) => !t.archived || (t.archived.reason === 'done' && !retrod(t.id))).filter((t) => t.state !== 'done' || !retrod(t.id));
  const sessions = snap.sessions.filter((s) => (s.state !== 'ended' && !s.archived) || (s.archived?.reason === 'done' && !retrod(s.id)));
  return [
    ...tasks.map((t) => ({ id: t.id, kind: 'task' as const, title: `📝 ${t.title}`, state: t.archived ? 'archived as done' : t.state })),
    ...sessions.map((s) => ({ id: s.id, kind: 'session' as const, title: `${s.animal.emoji} ${s.animal.name} · ${s.title || s.folder}`, state: s.archived ? 'archived as done' : s.state })),
  ];
}
