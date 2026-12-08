// 🚧 Blockers (Phase 15): a step with a 🚧 is a strict "must wait for" (D-385). The rules that don't need the task
// actions live here; the sweep that ticks / pauses lives in tasks.ts (it needs taskAction).
import type { Blocker, Subtask, Task } from '../shared/types.ts';
import { DAY_RE, parseWhen } from '../shared/when.ts';
import { state } from './state.ts';

/** The step blocking this task right now: its next undone step, only if that one has a 🚧 (D-385, D-386). */
export function activeBlock(t: Task): Subtask | undefined {
  const next = t.subtasks.find((s) => !s.done);
  return next?.blocker ? next : undefined;
}

/**
 * Is the blocker's condition met? `'archived'` = its task was archived without being done → the caller turns it
 * into a manual one (D-543). Manual ones never clear by themselves.
 */
export function blockerMet(b: Blocker, now: number): boolean | 'archived' {
  if (b.kind === 'time') return b.at <= now;
  if (b.kind === 'task') {
    const o = state.tasks[b.id];
    if (!o) return true; // gone from the trash too → nothing left to wait for (deletes clear at once, D-476)
    if (o.state === 'done' || o.archived?.reason === 'done') return true;
    return o.archived ? 'archived' : false;
  }
  if (b.kind === 'session') {
    // closing VSCode ("ended") is NOT finishing (D-542): only archived as done, or her recap says done
    const m = state.sessions[b.id];
    if (m?.archived) return m.archived.reason === 'done' ? true : 'archived';
    return m?.recap?.doneness === 'done';
  }
  return false;
}

const when = (at: number) => new Date(at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Who waits on whom, over EVERY step, done or undone (D-544): a done step can come back with Undo or a reopen. */
const waitsOn = (id: string) => (state.tasks[id]?.subtasks ?? []).flatMap((s) => (s.blocker?.kind === 'task' ? [s.blocker.id] : []));

/** "from waits on to" would close a loop → the loop as task ids (from → to → … → from), else undefined. */
function loopIf(from: string, to: string): string[] | undefined {
  const seen = new Set<string>();
  const walk = (id: string, path: string[]): string[] | undefined => {
    if (id === from) return path;
    if (seen.has(id)) return undefined;
    seen.add(id);
    for (const n of waitsOn(id)) {
      const r = walk(n, [...path, n]);
      if (r) return r;
    }
    return undefined;
  };
  return walk(to, [from, to]);
}

const title = (id: string) => state.tasks[id]?.title ?? 'a deleted task';

/** Why this blocker can't go on task `taskId` (D-541, D-544), or undefined when it's fine. */
export function blockerRefusal(taskId: string, b: Blocker): string | undefined {
  if (b.kind !== 'task') return undefined; // sessions never wait on anything, so they can't close a loop
  const target = state.tasks[b.id];
  if (target?.repeat) return `🔁 "${target.title}" repeats, so it can't be a blocker: every time it's done a new copy starts over.`;
  const loop = loopIf(taskId, b.id);
  if (loop) return `🛑🚧 This makes a loop: ${loop.map(title).join(' → ')}`;
  return undefined;
}

/** A task that something still waits on can't be made repeating until that's resolved (D-541). */
export function repeatRefusal(taskId: string): string | undefined {
  const waiting = Object.values(state.tasks).filter((o) => !o.archived && o.state !== 'done' && o.subtasks.some((s) => !s.done && s.blocker?.kind === 'task' && s.blocker.id === taskId));
  if (!waiting.length) return undefined;
  return `🚧 "${title(taskId)}" is blocking ${waiting.map((o) => `"${o.title}"`).join(', ')}, so it can't repeat until that's resolved.`;
}

/** The step title a blocker gets when it's made from a quick-add / Lazer phrase. */
export function blockerTitle(b: Blocker): string {
  if (b.kind === 'time') return `after ${when(b.at)}`;
  if (b.kind === 'task') return `after "${title(b.id)}"`;
  if (b.kind === 'session') return 'after that session is done';
  return b.why ?? 'waiting';
}

type Resolve = (ref: string) => Blocker | string; // a task / session reference → its blocker, or why not

// "after 21:00" · "after fri 9:00" · "after tomorrow 9am" · "after 20/11 14:00" — a time needs ":mm", am/pm, or a day word
const TIME_AFTER = new RegExp(
  `\\bafter\\s+((?:(?:today|tonight|tomorrow|tmrw?|tmr|${DAY_RE}|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?)\\s+)?(?:at\\s+)?\\d{1,2}(?:[:.h]\\d{2})?\\s*(?:am|pm)?)(?=\\s|$)`,
  'i',
);

/**
 * Quick-add / Lazer: pull ONE `after …` phrase out of the text (D-439). Time only = the next one from now (D-485).
 * Returns the text without it + the 🚧 step, or an error (a bad @reference).
 */
export function parseAfter(raw: string, resolve: Resolve, now = new Date()): { rest: string; step?: { title: string; blocker: Blocker }; error?: string } {
  const cut = (m: RegExpMatchArray) => (raw.slice(0, m.index) + raw.slice(m.index! + m[0].length)).replace(/\s{2,}/g, ' ').trim();
  let m = raw.match(/\bafter\s+["“]([^"”]{1,200})["”]/i);
  if (m) return { rest: cut(m), step: { title: m[1].trim(), blocker: { kind: 'manual' } } };
  m = raw.match(/\bafter\s+@([^\s,;]+)/i);
  if (m) {
    const b = resolve(m[1]);
    return typeof b === 'string' ? { rest: raw, error: b } : { rest: cut(m), step: { title: blockerTitle(b), blocker: b } };
  }
  m = raw.match(TIME_AFTER);
  if (m) {
    const spec = m[1].trim();
    const hasTime = /[:.h]\d{2}|am|pm/i.test(spec);
    const dayWord = !/^(at\s+)?\d{1,2}([:.h]\d{2})?\s*(am|pm)?$/i.test(spec);
    if (!hasTime && !dayWord) return { rest: raw }; // "after 5" could be anything ("after 5 calls")
    const p = dayWord ? parseWhen(`x ${spec}`, now) : parseWhen(`x at ${spec.replace(/^at\s+/i, '')}`, now);
    if (p.due && p.title === 'x') return { rest: cut(m), step: { title: `after ${when(p.due)}`, blocker: { kind: 'time', at: p.due } } };
  }
  return { rest: raw };
}
