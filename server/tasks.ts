import { DEFAULT_PRIORITY, type Blocker, type JumpTarget, type SessionView, type StartBuffer, type Subtask, type Suggestion, type Task, type TaskView } from '../shared/types.ts';
import { audit } from './audit.ts';
import { redoxFit } from './retrox.ts';
import { applySettings, live, work } from '../shared/settings.ts';
import { nextDue, parseWhen, type Repeat } from '../shared/when.ts';
import { autoFocus, latestStart, newEntry } from './ledger.ts';
import { practised } from './blindspots.ts';
import { saveState, state } from './state.ts';
import { dropWin, recordWin } from './coach.ts';
import { logCare } from './stats.ts';
import { parseHashTags } from '../shared/tags.ts';
import { COLORS, freeColor } from './animals.ts';

/** 🎨 the colours open tasks use now (D-565) */
const openTaskColors = () => Object.values(state.tasks).filter((x) => !x.archived && x.state !== 'done').map((x) => x.color);
import { mentionSlug } from '../shared/mention.ts';
import { newItemTags, setItemTags, tagIdsFor, tagNames } from './lens.ts';
import { ghostMinPerWorkDay } from './ghosts.ts';
import { checkLooseEnds } from './loose.ts';
import { activeBlock, blockerMet, blockerRefusal, blockerTitle, parseAfter, repeatRefusal } from './blockers.ts';
import { emit } from './events.ts';
import { getSnapshot } from './store.ts';

/** Why the last task / step edit was refused (🚧 loops, 🔁 rules) → the API shows it instead of "bad request". */
let refusal: string | undefined;
export const lastRefusal = () => refusal;
const refuse = (why: string) => ((refusal = why), false);

type Resolve = Parameters<typeof parseAfter>[1];

// 📝 personal tasks (wiki/tasks.md). Small and independent (D-65). One level of subtasks (D-57).

const newId = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const clean = (s: unknown, n: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');
/** Notes + 📍 notes keep their line breaks and indents (D-412); only trailing spaces and runs of blank lines go. */
const cleanNote = (s: unknown, n: number) =>
  typeof s === 'string' ? s.replace(/\r\n?/g, '\n').replace(/[^\S\n]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '').slice(0, n) : '';
/** 500 chars for notes + 📍 notes (D-468). An older, longer note is never cut by an edit (D-547): it just can't grow. */
const NOTE_MAX = 500;
const noteCap = (old: string | undefined) => Math.max(NOTE_MAX, old?.length ?? 0);
/** "none", "clear", "no due" … → remove the due date (Lazer). */
export const NO_DUE = /^(none|clear|no due|no date|remove|-)$/i;
/** Lazer sent a date we can't read → refuse (never silently wipe the old one). */
export function badDueText(p: any): string | undefined {
  if (!p || !('dueText' in p)) return undefined;
  const txt = clean(p.dueText, 60);
  if (!txt || NO_DUE.test(txt) || parseWhen(`x ${txt}`).due !== undefined) return undefined;
  return `couldn't read the date "${txt}" — nothing changed. Try "fri 17:00", "20/11 17:00", "20 Nov 5pm", "2026-11-20 17:00", "tomorrow 9am", "in 3 days", or "none" to clear it`;
}

/** "Reply Anna tomorrow 9am" · "Expenses by fri" · "Water plants every 2 days" — shared/when.ts (D-124). */
export function createTask(raw: string, resolve?: Resolve): Task | undefined {
  refusal = undefined;
  const { title: rest0, names } = parseHashTags(clean(raw, 200)); // 🏷️ "#study" → a tag (D-243)
  // 🚧 "after 21:00 / fri 9:00 / @task / "boss arrives"" → a 🚧 step at the top (D-439); cut BEFORE the due parser sees it
  const after = resolve ? parseAfter(rest0, resolve) : { rest: rest0 };
  if (after.error) return void refuse(after.error);
  const { title, due, repeat } = parseWhen(after.rest);
  if (!title) return;
  const step = after.step; // a 🔁 task may WAIT on others; it just can't be waited on (D-541)
  const now = Date.now();
  const tags = names.length ? tagIdsFor(names) : newItemTags(); // no #tag → the lens's "new items get"
  const id = newId('t');
  const why = step && blockerRefusal(id, step.blocker);
  if (why) return void refuse(why);
  const subtasks: Subtask[] = step ? [{ id: newId('st'), title: step.title, done: false, blocker: step.blocker }] : [];
  const t: Task = { id, title, subtasks, state: 'todo', createdAt: now, touchedAt: now, due, repeat, priority: DEFAULT_PRIORITY, color: freeColor(openTaskColors()), ...(tags.length ? { tags } : {}) };
  state.tasks[t.id] = t;
  if (due) emit({ type: 'calendar:add', id: t.id }); // born with a ⏰ due date → on the 📅 Calendar (Q-CA1)
  audit(t.id, 'created', { title: t.title, ...(due ? { due } : {}), ...(tags.length ? { tags: tagNames(tags) } : {}), ...(step ? { blocker: step.blocker } : {}) });
  saveState();
  return t;
}

/** A date moved by whole calendar days (setDate, so a DST change keeps the clock time). */
function plusDays(at: number, days: number): number {
  const d = new Date(at);
  d.setDate(d.getDate() + days);
  return d.getTime();
}
const dayStart = (at: number) => new Date(at).setHours(0, 0, 0, 0);

/** 🔁 a recurring task got done → a fresh copy with the next due; steps reset, notes + links + priority kept. */
function spawnNext(t: Task, now: number): void {
  if (!t.repeat) return;
  const from = t.due ?? now;
  const due = nextDue(t.repeat, from, now);
  const shift = Math.round((dayStart(due) - dayStart(from)) / 86_400_000); // 🚧 time blockers move by the same days as the due (D-387, D-463)
  const block = (b: Blocker | undefined): Blocker | undefined => (b?.kind === 'time' ? { kind: 'time', at: plusDays(b.at, shift) } : b && { ...b });
  const next: Task = {
    id: newId('t'),
    title: t.title,
    notes: t.notes,
    subtasks: t.subtasks.map((s) => ({ id: newId('st'), title: s.title, done: false, ...(s.blocker ? { blocker: block(s.blocker) } : {}) })),
    state: 'todo',
    createdAt: now,
    touchedAt: now,
    due,
    repeat: t.repeat,
    priority: t.priority,
    color: t.color, // the next one of a repeat keeps its colour
    links: t.links?.map((l) => ({ ...l })),
    linkSel: t.linkSel,
    tags: t.tags, // 🏷️ the next copy keeps them (D-253)
    seriesId: t.seriesId ?? t.id, // 🔁 every copy points at the first one (D-604)
  };
  state.tasks[next.id] = next;
  audit(next.id, 'created', { title: next.title, due, from: t.id }); // from = the 🔁 one it was copied from
  delete t.repeat; // the finished one is history; the rule lives on in the copy
}

function validTarget(t: any): JumpTarget | undefined {
  if (!t || typeof t !== 'object') return undefined;
  const v = (k: string) => clean(t[k], 2000);
  switch (t.kind) {
    case 'url':
      return /^(https?:\/\/|mailto:)/i.test(v('url')) ? { kind: 'url', url: v('url') } : undefined;
    case 'path':
    case 'vscode':
      return v('path') ? { kind: t.kind, path: v('path') } : undefined;
    case 'app':
      return v('app') ? { kind: 'app', app: v('app') } : undefined;
    case 'lazer':
      return v('prompt') ? { kind: 'lazer', prompt: v('prompt') } : undefined;
  }
  return undefined;
}

const LINKS_MAX = 20;
const sameLink = (a: JumpTarget, b: JumpTarget) => JSON.stringify(a) === JSON.stringify(b);
/** A clean list: valid ones only, no doubles. */
function validLinks(list: unknown): JumpTarget[] {
  const out: JumpTarget[] = [];
  for (const x of Array.isArray(list) ? list : []) {
    const l = validTarget(x);
    if (l && !out.some((o) => sameLink(o, l))) out.push(l);
  }
  return out.slice(0, LINKS_MAX);
}

/**
 * 🚧 the shape only (D-385, D-463): a time is a full date + time; a task / session must exist.
 * Loop + 🔁 checks (D-541, D-544) belong to whoever sets it.
 */
export function validBlocker(b: any): Blocker | undefined {
  if (!b || typeof b !== 'object') return undefined;
  if (b.kind === 'time') return Number.isFinite(b.at) && b.at > 0 ? { kind: 'time', at: Number(b.at) } : undefined;
  if (b.kind === 'task') return typeof b.id === 'string' && state.tasks[b.id] ? { kind: 'task', id: b.id } : undefined;
  if (b.kind === 'session') return typeof b.id === 'string' && (state.sessions[b.id] || state.sessionAnimals[b.id]) ? { kind: 'session', id: b.id } : undefined;
  if (b.kind === 'manual') return clean(b.why, 300) ? { kind: 'manual', why: clean(b.why, 300) } : { kind: 'manual' };
  return undefined;
}

/** Only the shapes shared/when.ts knows; anything else = no repeat. */
function validRepeat(r: any): Repeat | undefined {
  if (r?.weekdays === true) return { weekdays: true };
  const every = Number(r?.every);
  return ['day', 'week', 'month'].includes(r?.unit) && Number.isInteger(every) && every >= 1 && every <= 365 ? { every, unit: r.unit } : undefined;
}

/** Field edits from the task editor (or Lazer later). Returns false for an unknown task. */
export function updateTask(id: string, p: any): boolean {
  const t = state.tasks[id];
  if (!t) return false;
  refusal = undefined;
  if ('repeat' in p && validRepeat(p.repeat) && !t.repeat) {
    const why = repeatRefusal(id); // something waits on it → it can't start repeating (D-541)
    if (why) return refuse(why);
  }
  // 🔗 one link added; `target` = the old one-link patch (null = clear all), still accepted
  const adding = 'addLink' in p || ('target' in p && p.target !== null);
  const add = adding ? validTarget(p.addLink ?? p.target) : undefined;
  if (adding && !add) return false;
  const was = { ...t, links: t.links ?? [] };
  if ('title' in p && clean(p.title, 200)) t.title = clean(p.title, 200);
  if ('notes' in p) t.notes = cleanNote(p.notes, noteCap(t.notes)) || undefined;
  if ('due' in p) t.due = Number.isFinite(p.due) && p.due > 0 ? Number(p.due) : undefined;
  if ('repeat' in p) t.repeat = validRepeat(p.repeat);
  if ('dueText' in p) {
    // "fri 15:00" / "20 Nov 17:00" from Lazer — same rules as quick-add. "none" clears; unreadable never wipes (index.ts refuses it)
    const txt = clean(p.dueText, 60);
    if (NO_DUE.test(txt)) t.due = undefined;
    else t.due = parseWhen(`x ${txt}`).due ?? t.due;
  }
  if (!was.due && t.due) emit({ type: 'calendar:add', id }); // a ⏰ due date it didn't have puts it on the 📅 Calendar (Q-CA1)

  if ('priority' in p && Number.isInteger(p.priority)) t.priority = p.priority;
  if ('learning' in p) t.learning = p.learning === true || undefined; // ☑️ only you tick it (D-272)
  if ('feel' in p) t.feel = p.feel === 'ugh' || p.feel === 'like' ? p.feel : undefined; // 🥪 only you tap it (D-774)
  if ('color' in p && COLORS.includes(p.color)) t.color = p.color; // 🎨 D-565
  // 🔗 links (D-348): the whole list, one added, or one removed (by index)
  if ('links' in p) t.links = validLinks(p.links);
  if (p.target === null) t.links = [];
  if (add && !t.links?.some((o) => sameLink(o, add))) t.links = [...(t.links ?? []), add].slice(0, LINKS_MAX);
  if (Number.isInteger(p.removeLink)) {
    t.links = t.links?.filter((_, i) => i !== p.removeLink);
    if (t.linkSel !== undefined && p.removeLink < t.linkSel) t.linkSel--; // the highlight stays on the same link
  }
  if (t.links && !t.links.length) delete t.links;
  if (Number.isInteger(p.linkSel)) t.linkSel = p.linkSel;
  if (t.linkSel !== undefined) t.linkSel = t.links?.length ? Math.max(0, Math.min(t.links.length - 1, t.linkSel)) : undefined;
  if ('tags' in p && !setItemTags(id, p.tags)) return false; // 🏷️ your own tags (ids); setItemTags logs them
  if ('leftOff' in p) {
    t.leftOff = cleanNote(p.leftOff, noteCap(t.leftOff)) || undefined;
    t.askLeftOff = false;
  }
  logTaskEdit(id, was, t);
  if ('priority' in p && Number.isInteger(p.priority)) emitPrioritySet(id, t.priority);
  if (t.leftOff && t.leftOff !== was.leftOff) emit({ type: 'leftoff:written', id });
  // the link highlight alone is view state: not "touched", no log, no crew run (D-488)
  if (Object.keys(p).some((k) => k !== 'linkSel')) t.touchedAt = Date.now();
  saveState();
  return true;
}

/** 🕰️ what an edit really changed (D-508). Same value saved again = nothing logged. */
function logTaskEdit(id: string, a: Task & { links: JumpTarget[] }, b: Task): void {
  const log = (op: string, data: Record<string, unknown>) => audit(id, op, data);
  if (a.title !== b.title) log('title', { to: b.title });
  if (a.notes !== b.notes) log('notes', { text: b.notes ?? '' });
  if (a.leftOff !== b.leftOff) log('checkpoint', { text: b.leftOff ?? '' });
  if (a.due !== b.due) log('due', { to: b.due ?? null });
  if (JSON.stringify(a.repeat) !== JSON.stringify(b.repeat)) log('repeat', { to: b.repeat ?? null });
  if (a.priority !== b.priority) log('priority', { to: b.priority });
  if (!!a.learning !== !!b.learning) log('new-to-me', { to: !!b.learning });
  if (a.feel !== b.feel) log('feel', { to: b.feel ?? null });
  const now = b.links ?? [];
  for (const l of now) if (!a.links.some((o) => sameLink(o, l))) log('link+', { link: l });
  for (const l of a.links) if (!now.some((o) => sameLink(o, l))) log('link-', { link: l });
}

/** 📣 a priority you set (a task or a session), against every other open item in the queue */
export function emitPrioritySet(id: string, value: number): void {
  const others = [
    ...Object.values(state.tasks).filter((t) => t.id !== id && !t.archived && t.state !== 'done').map((t) => t.priority),
    ...(getSnapshot()?.sessions ?? []).filter((s) => s.id !== id && !s.archived && s.state !== 'ended').map((s) => state.sessions[s.id]?.priority ?? s.priority), // the snapshot may predate an edit
  ];
  emit({ type: 'priority:set', id, value, highest: others.length > 0 && others.every((o) => value > o), lowest: others.length > 0 && others.every((o) => value < o) });
}

/**
 * Steps: add · toggle · rename · remove · move · block (🚧 on: `blocker`, off: `blocker: null`).
 * add takes an optional `blocker` and `at` (index; default the end).
 */
export function subtaskOp(id: string, op: string, p: any, resolve?: Resolve): boolean {
  const t = state.tasks[id];
  if (!t) return false;
  refusal = undefined;
  const sub = t.subtasks.find((x) => x.id === p.subId);
  const log = (o: string, data: Record<string, unknown> = {}) => audit(id, o, data);
  if (op === 'after') {
    // 👽 Lazer / the card: "after 21:00 · fri 9:00 · @task · "boss arrives"" → a 🚧 step at the top (D-439)
    const r = resolve ? parseAfter(`x ${clean(p.text, 200)}`, resolve) : { rest: '' };
    if (r.error) return refuse(r.error);
    if (!r.step) return refuse(`Can't read "${clean(p.text, 200)}": try after 21:00, after fri 9:00, after @task or after "boss arrives".`);
    op = 'add';
    p = { title: r.step.title, blocker: r.step.blocker, at: 0 };
  }
  if (op === 'add' && clean(p.title, 200)) {
    const blocker = p.blocker ? validBlocker(p.blocker) : undefined;
    if (p.blocker && !blocker) return false;
    const why = blocker && blockerRefusal(id, blocker);
    if (why) return refuse(why);
    const s: Subtask = { id: newId('st'), title: clean(p.title, 200), done: false, ...(blocker ? { blocker } : {}) };
    t.subtasks.splice(Number.isInteger(p.at) ? Math.max(0, p.at) : t.subtasks.length, 0, s);
    log('step+', { step: s.id, title: s.title, ...(blocker ? { blocker } : {}) });
  } else if (op === 'toggle' && sub) {
    sub.done = !sub.done;
    log(sub.done ? 'step✓' : 'step↩', { step: sub.id, title: sub.title });
    if (sub.done && sub.blocker) emit({ type: 'blocker:cleared', id, step: sub.id });
  } else if (op === 'rename' && sub && clean(p.title, 200)) {
    if (sub.title !== clean(p.title, 200)) log('step-rename', { step: sub.id, from: sub.title, to: clean(p.title, 200) });
    sub.title = clean(p.title, 200);
  } else if (op === 'remove') {
    if (sub) log('step-', { step: sub.id, title: sub.title });
    t.subtasks = t.subtasks.filter((x) => x.id !== p.subId);
  } else if (op === 'move' && sub && Number.isInteger(p.to)) {
    // ⠿ reorder: the step lands at index `to` (clamped)
    const rest = t.subtasks.filter((x) => x !== sub);
    rest.splice(Math.max(0, Math.min(rest.length, p.to)), 0, sub);
    t.subtasks = rest;
    log('step-move', { step: sub.id, title: sub.title, to: t.subtasks.indexOf(sub) });
  } else if (op === 'block' && sub) {
    if (p.blocker === null) {
      if (sub.blocker) log('unblock', { step: sub.id, title: sub.title });
      delete sub.blocker;
    } else {
      const b = validBlocker(p.blocker);
      if (!b) return false;
      const why = blockerRefusal(id, b);
      if (why) return refuse(why);
      sub.blocker = b;
      log('block', { step: sub.id, title: sub.title, blocker: b });
      // a ticked step whose blocker you just moved to something not met yet (a time set wrong, ticked early) waits again
      if (sub.done && !blockerMet(b, Date.now())) {
        sub.done = false;
        log('step↩', { step: sub.id, title: sub.title, why: 'blocker changed, not met yet' });
      }
    }
  } else if (op === 'unblock') {
    // 👽 "clear the blocker" = tick the step blocking it now, like you'd tick a manual one (D-439)
    const s = activeBlock(t);
    if (!s) return refuse(`Nothing is blocking "${t.title}".`);
    s.done = true;
    log('step✓', { step: s.id, title: s.title, why: 'blocker cleared by hand' });
    emit({ type: 'blocker:cleared', id, step: s.id });
  } else return false;
  t.touchedAt = Date.now();
  pauseIfBlocked(t);
  saveState();
  return true;
}

/** ⏳ A doing task whose next step turned 🚧 pauses itself: time stops counting (D-465). No "where did you stop?". */
function pauseIfBlocked(t: Task): boolean {
  if (t.state !== 'doing' || !activeBlock(t)) return false;
  closeStint(t, Date.now());
  t.state = 'todo';
  audit(t.id, 'state', { to: 'todo', why: 'blocked' });
  return true;
}

// ---- 🚧 the sweep: blockers that clear by themselves (D-385, D-422, D-543) ----------------------------------------
const READY_KEEP = 2 * 60_000;
let ready: { id: string; title: string; at: number }[] = [];
/** 🚧 When the soonest time blocker clears (only blockers active right now) → the server rebuilds right then, not on the next poll. */
export function nextBlockerAt(): number | undefined {
  const ats = Object.values(state.tasks).flatMap((t) => {
    const b = !t.archived && t.state !== 'done' ? activeBlock(t)?.blocker : undefined;
    return b?.kind === 'time' ? [b.at] : [];
  });
  return ats.length ? Math.min(...ats) : undefined;
}

/** "🔓 … is ready" toasts the page hasn't shown yet (kept 2 min, so a reload doesn't replay old ones). */
export const readyNotes = () => ready.filter((r) => Date.now() - r.at < READY_KEEP);

/**
 * Run on every rebuild. Ticks met blockers in order (several clear one after another, D-385), turns a blocker manual
 * when its task / session was archived undone (D-543), pauses doing tasks that got blocked (D-465).
 * Returns true when a task became unblocked → the crew runs at once (D-545).
 */
export function sweepBlockers(now = Date.now()): { changed: boolean; unblocked: boolean } {
  let changed = false;
  let unblocked = false;
  for (const t of Object.values(state.tasks)) {
    if (t.archived || t.state === 'done') continue;
    let loud = false; // a task / session blocker cleared → maybe the "🔓 ready" toast (time + manual ones clear quietly, D-422)
    let cleared = false;
    for (let s = activeBlock(t); s?.blocker; s = activeBlock(t)) {
      const met = blockerMet(s.blocker, now);
      if (met === 'archived') {
        const b = s.blocker;
        const who = b.kind === 'task' ? `"${state.tasks[b.id]?.title ?? 'That task'}"` : 'That session';
        s.blocker = { kind: 'manual', why: `${who} was archived without being done. Tick this when you're no longer waiting on it.` };
        audit(t.id, 'block', { step: s.id, title: s.title, blocker: s.blocker, why: 'its blocker was archived undone' });
        changed = true;
        break;
      }
      if (!met) break;
      s.done = true;
      audit(t.id, 'step✓', { step: s.id, title: s.title, why: 'blocker cleared' });
      emit({ type: 'blocker:cleared', id: t.id, step: s.id });
      if (s.blocker.kind === 'task' || s.blocker.kind === 'session') loud = true;
      changed = cleared = true;
    }
    if (cleared && !activeBlock(t)) unblocked = true;
    // "last 🚧" = no undone 🚧 step left at all (D-476), not just "not blocked right now"
    if (loud && !t.subtasks.some((x) => !x.done && x.blocker)) ready.push({ id: t.id, title: t.title, at: now });
    if (pauseIfBlocked(t)) changed = true;
  }
  ready = ready.filter((r) => now - r.at < READY_KEEP);
  if (changed) saveState();
  return { changed, unblocked };
}

/** Close the current "doing" stretch (if any) — paused time never counts as work. */
function closeStint(t: Task, now: number): void {
  if (t.doingSince) (t.stints ??= []).push([t.doingSince, now]);
  delete t.doingSince;
}

/** 👻 a ghost starts: the ⏳ doing task pauses quietly (no "where did you stop?", D-641). Returns its id. */
export function ghostPause(): string | undefined {
  const t = Object.values(state.tasks).find((o) => o.state === 'doing');
  if (!t) return undefined;
  closeStint(t, Date.now());
  t.state = 'todo';
  audit(t.id, 'state', { to: 'todo', why: 'a 👻 ghost' });
  saveState();
  return t.id;
}

/** 👻 …and resumes when it's gone, unless you moved on meanwhile (started another, finished it, a 🚧 came up) */
export function ghostResume(id: string): void {
  const t = state.tasks[id];
  if (!t || t.state !== 'todo' || t.archived || activeBlock(t) || Object.values(state.tasks).some((o) => o.state === 'doing')) return;
  t.doingSince = Date.now();
  t.state = 'doing';
  audit(t.id, 'state', { to: 'doing', why: 'the 👻 ghost is gone' });
  saveState();
}

/** Real focus = only the doing stretches (each: working-hours overlap, or the after-hours rule). Your edit still wins. */
function focusFromStints(t: Task): number | undefined {
  if (t.stints?.length) return t.stints.reduce((sum, [a, b]) => sum + autoFocus(a, b), 0);
  return undefined; // tasks from before stretch tracking → fall back to start → end
}

/** start | pause | done | skip | reopen | archive | unarchive. Only one task is "doing" at a time. */
export function taskAction(id: string, action: string, reason?: string, quiet = false): boolean {
  const t = state.tasks[id];
  if (!t) return false;
  const now = Date.now();
  refusal = undefined;
  switch (action) {
    case 'start':
      if (activeBlock(t)) return refuse(`🚧 "${t.title}" is still waiting: ${activeBlock(t)!.title}`); // it would pause itself at once (D-465)
      // switching away from the current one → it pauses (its stretch closes) and asks "where did you stop?"
      for (const o of Object.values(state.tasks))
        if (o.id !== id && o.state === 'doing') {
          closeStint(o, now);
          Object.assign(o, { state: 'todo', askLeftOff: !quiet }); // quiet = started by a session (D-138): no left-off question
          audit(o.id, 'state', { to: 'todo', why: 'another task started' });
        }
      if (t.state !== 'doing') {
        t.doingSince = now;
        emit({ type: 'task:start', id, at: now });
      }
      t.state = 'doing';
      if (!t.startedAt) t.startEst = state.moma.scores[id]?.estimateMin; // 🎯 her guess for the whole job, before any of it is done (D-819)
      t.startedAt ??= now; // clock starts the FIRST time (D-71)
      break;
    case 'pause':
      if (t.state === 'doing') {
        closeStint(t, now);
        Object.assign(t, { state: 'todo', askLeftOff: true });
        emit({ type: 'task:pause', id, at: now });
      }
      break;
    case 'done': {
      closeStint(t, now);
      t.state = 'done';
      t.doneAt = now;
      t.askLeftOff = false;
      const start = t.startedAt ?? t.stints?.[0]?.[0];
      // never started (just ticked off) → 0 min auto; you can fix it on the card
      state.ledger[id] = start ? newEntry(start, now, focusFromStints(t)) : newEntry(now, now, 0);
      spawnNext(t, now); // 🔁
      practised(t.learnTopic); // 📚 → "practised N×" on its 🧠 topic (D-276)
      recordWin({ id, kind: 'task', title: t.title, emoji: '📝', focusMin: state.ledger[id]?.focusMin ?? 0 }); // 🏆 + 💟 (D-151, D-153)
      void checkLooseEnds(id, 'task'); // 🫧 once, now (D-622)
      break;
    }
    case 'skip': // 🔁 ⏩ this one isn't needed (a day off, a holiday…): the next one appears, no 🏆 win, no time logged (D-656)
      if (!t.repeat || t.archived || t.state === 'done') return false;
      closeStint(t, now);
      Object.assign(t, { state: 'todo', askLeftOff: false });
      spawnNext(t, now);
      t.archived = { at: now, reason: 'skipped' };
      break;
    case 'reopen':
      dropWin(id); // undone the same day → not a win (D-152)
      t.state = 'todo';
      delete t.doneAt;
      delete state.ledger[id];
      break;
    case 'archive':
      t.archived = { at: now, reason: clean(reason, 120) || 'done' };
      break;
    case 'unarchive':
      delete t.archived;
      break;
    default:
      return false;
  }
  t.touchedAt = now;
  audit(id, 'state', { action, ...(action === 'archive' ? { reason: t.archived?.reason } : {}) });
  saveState();
  return true;
}

/** 🗑 Delete for real (not archive) — into a small trash so Undo works. Sessions are never deleted. */
export function deleteTasks(ids: string[]): number {
  let n = 0;
  for (const id of ids) {
    const t = state.tasks[id];
    if (!t) continue;
    // its sessions lose the link (D-140) — remembered in the trash so Undo brings them back
    const links = Object.entries(state.sessions).filter(([, m]) => m.taskId === id).map(([sid]) => sid);
    for (const sid of links) delete state.sessions[sid].taskId;
    const cleared = clearBlockersOn(id);
    state.trash.unshift({ task: t, ledger: state.ledger[id], at: Date.now(), links: links.length ? links : undefined, cleared: cleared.length ? cleared : undefined });
    audit(id, 'deleted', { title: t.title });
    delete state.tasks[id];
    delete state.ledger[id];
    dropWin(id); // deleted the same day → not a win
    delete state.moma.scores[id];
    n++;
  }
  state.trash = state.trash.slice(0, 30);
  if (n) saveState();
  return n;
}

export function restoreTasks(ids: string[]): number {
  let n = 0;
  const back: string[] = [];
  for (const id of ids) {
    const i = state.trash.findIndex((x) => x.task.id === id);
    if (i < 0) continue;
    const [{ task, ledger, links, cleared }] = state.trash.splice(i, 1);
    state.tasks[task.id] = task;
    if (ledger) state.ledger[task.id] = ledger;
    for (const sid of links ?? []) if (state.sessions[sid] && !state.sessions[sid].taskId) state.sessions[sid].taskId = task.id; // unless you re-linked it meanwhile
    // 🚧 the blockers this delete cleared come back (D-476), unless you changed that step since
    for (const c of cleared ?? []) {
      const o = state.tasks[c.taskId];
      const s = o?.subtasks.find((x) => x.id === c.step.id);
      if (!s?.done || s.blocker?.kind !== 'task' || s.blocker.id !== task.id) continue;
      s.done = c.step.done;
      audit(o!.id, 'step↩', { step: s.id, title: s.title, why: 'blocking task restored' });
    }
    audit(task.id, 'restored', { title: task.title });
    back.push(task.id);
    n++;
  }
  if (n) saveState();
  if (n) emit({ type: 'task:restore', ids: back });
  return n;
}

/**
 * 🚧 A blocking task is deleted → the undone steps waiting on it clear (D-476): they tick themselves, like any task /
 * session blocker that clears (D-385), and keep their 🚧 as history. Each is returned as it was, for Undo.
 */
function clearBlockersOn(taskId: string): { taskId: string; step: Subtask }[] {
  const out: { taskId: string; step: Subtask }[] = [];
  for (const o of Object.values(state.tasks))
    for (const s of o.subtasks) {
      if (s.done || s.blocker?.kind !== 'task' || s.blocker.id !== taskId) continue;
      out.push({ taskId: o.id, step: { ...s } });
      s.done = true;
      audit(o.id, 'step✓', { step: s.id, title: s.title, why: 'blocking task deleted' });
      emit({ type: 'blocker:cleared', id: o.id, step: s.id });
    }
  return out;
}

// ---- 📦 tasks wrap sessions (Phase 6, D-135) -----------------------------------------------------------
/** Set / change / clear a session's ONE task. The link lives on the session; the task's list is derived. */
export function setSessionTask(sessionId: string, taskId: string | null): boolean {
  if (taskId !== null) {
    const t = state.tasks[taskId];
    if (!t || t.archived || t.state === 'done') return false; // only open tasks take new sessions
  }
  const m = (state.sessions[sessionId] ??= {});
  if (taskId) m.taskId = taskId;
  else delete m.taskId;
  if (state.linkSuggest?.sessionId === sessionId) delete state.linkSuggest;
  saveState();
  return true;
}

/** 📍 a session's own checkpoint note (D-413), same rules as a task's. */
export function setSessionNote(sessionId: string, text: unknown): void {
  const m = (state.sessions[sessionId] ??= {});
  const next = cleanNote(text, noteCap(m.leftOff)) || undefined;
  if (next === m.leftOff) return;
  m.leftOff = next;
  audit(sessionId, 'checkpoint', { text: next ?? '' });
  saveState();
  if (next) emit({ type: 'leftoff:written', id: sessionId });
}

/** You prompted a linked session → its task goes ⏳ doing by itself, quietly (D-138). Done stays manual. */
export function sessionStartedWork(sessionId: string): boolean {
  const t = state.tasks[state.sessions[sessionId]?.taskId ?? ''];
  if (!t || t.archived || t.state !== 'todo') return false;
  return taskAction(t.id, 'start', undefined, true);
}

const JIRA = /\b[A-Z][A-Z0-9]{1,9}-\d{2,6}\b/g;
const keysIn = (...texts: (string | undefined)[]) => new Set(texts.flatMap((x) => x?.toUpperCase().match(JIRA) ?? []));

/** 🔗 One link idea at a time (D-142): a shared Jira key first, else the crew's guess. Nah'd pairs never come back. */
export function linkSuggestion(sessions: SessionView[], tasks: TaskView[]): Suggestion | undefined {
  const open = tasks.filter((t) => !t.archived && t.state !== 'done');
  const nah = new Set(state.linkNah ?? []);
  const free = sessions.filter((s) => !s.task && !s.archived && s.state !== 'ended');
  const card = (s: SessionView, t: TaskView, why: string): Suggestion => ({
    id: `link|${s.id}|${t.id}`,
    source: 'moma',
    emoji: '🔗',
    title: `Link ${s.animal.emoji} ${s.animal.name} · ${s.title || s.folder} → 📝 ${t.title}?`,
    why,
    link: { sessionId: s.id, taskId: t.id },
  });
  for (const s of free) {
    const sk = keysIn(s.title, s.gitBranch, s.lastPrompt, s.folder);
    if (!sk.size) continue;
    for (const t of open) {
      if (nah.has(`${s.id}|${t.id}`)) continue;
      const shared = [...keysIn(t.title, t.notes)].find((k) => sk.has(k));
      if (shared) return card(s, t, `Both mention ${shared}. Linked = it gets the task's deadline.`);
    }
  }
  const g = state.linkSuggest;
  if (g && Date.now() - g.at < 6 * 3_600_000 && !nah.has(`${g.sessionId}|${g.taskId}`)) {
    const s = free.find((x) => x.id === g.sessionId);
    const t = open.find((x) => x.id === g.taskId);
    if (s && t) return card(s, t, g.why);
  }
  return undefined;
}

/** [Link] or [Nah] on a 🔗 card. */
export function linkAction(id: string, action: string): boolean {
  const [, sessionId, taskId] = id.split('|');
  if (!sessionId || !taskId) return false;
  if (action === 'link') return setSessionTask(sessionId, taskId);
  if (action !== 'nah') return false;
  state.linkNah = [`${sessionId}|${taskId}`, ...(state.linkNah ?? [])].slice(0, 100);
  if (state.linkSuggest?.sessionId === sessionId) delete state.linkSuggest;
  saveState();
  return true;
}

/** Rule score 0–100 when Moma has nothing fresh (wiki/moma.md). */
function ruleScore(t: Task): number {
  if (t.state === 'done') return 0;
  const now = Date.now();
  let s = t.state === 'doing' ? 50 : 30;
  if (t.due) {
    const endOfDay = new Date().setHours(23, 59, 59, 999);
    if (t.due < now) s = 80;
    else if (t.due <= endOfDay) s = Math.max(s, 70);
  }
  if (now - t.touchedAt < 30 * 60_000) s += 10;
  return Math.min(100, s);
}

export function taskViews(momaFor: (id: string, st: string) => TaskView['moma']): TaskView[] {
  return Object.values(state.tasks).map((t) => {
    const moma = t.archived ? undefined : momaFor(t.id, t.state);
    const open = !t.archived && t.state !== 'done';
    const sb = open ? startByOf(t.due, moma) : undefined;
    const block = open ? activeBlock(t) : undefined;
    // ⏳ never "start by" before you're allowed to start (D-465)
    const startBy = sb && block?.blocker?.kind === 'time' ? Math.max(sb.at, block.blocker.at) : sb?.at;
    const fit = open ? redoxFit(t.id) : undefined; // ♾️ a profile that fits it well → a chip on the card (D-733)
    return { ...t, score: ruleScore(t), moma, ledger: state.ledger[t.id], startBy, startBuffer: sb?.buffer, ...(block ? { blocked: { step: block.id, title: block.title, blocker: block.blocker! } } : {}), ...(fit ? { redoxFit: fit } : {}), worklogs: state.worklogs?.[t.id] };
  });
}

/**
 * ⏳ Moma's latest sensible start (D-271, D-295): due − (her estimate + learning time + a buffer), counted in your work hours.
 * Things take longer than planned (putting it off, a blind spot you didn't see coming), so the buffer is
 * max(1 work day, 50% of the effort); due TODAY → just 50%. A start-by in the past is fine: it means you're on fire.
 */
export function startByOf(due: number | undefined, m: TaskView['moma']): { at: number; buffer: StartBuffer } | undefined {
  if (!due || !m?.estimateMin) return undefined;
  const effort = m.estimateMin + (m.learnMin ?? 0);
  const half = Math.ceil(effort / 2);
  const today = new Date(due).toDateString() === new Date().toDateString();
  const workDay = (work.end - work.start) * 60; // one of YOUR work days (⚙)
  const buffer: StartBuffer = today || half >= workDay ? { min: half, day: false } : { min: workDay, day: true };
  // 👻 every work day the work spans loses your usual ghost minutes (D-645)
  const ghost = ghostMinPerWorkDay() * Math.max(1, Math.ceil(effort / workDay));
  if (ghost > 0) Object.assign(buffer, { min: buffer.min + ghost, ghostMin: ghost });
  const at = latestStart(due, effort + buffer.min);
  return at === undefined ? undefined : { at, buffer };
}

// ---- 🧶 untangle a put-off task (D-284): one 💡 at a time, once per task; Nah = never again for it ----------------
export function untangleSuggestion(tasks: TaskView[], hidden: (id: string) => boolean): Suggestion | undefined {
  if (live.dragDays <= 0) return undefined;
  const now = Date.now();
  const nah = new Set(state.untangleNah ?? []);
  const t = tasks
    .filter((x) => x.state === 'todo' && !x.archived && !nah.has(x.id) && !hidden(x.id) && (now - x.createdAt) / 86_400_000 >= live.dragDays)
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  if (!t) return undefined;
  const days = Math.floor((now - t.createdAt) / 86_400_000);
  return { id: `untangle|${t.id}`, source: 'moma', emoji: '🧶', title: `Stuck on "${t.title}"?`, why: `${days} days in todo. Lazer can ask a few small questions and find the knot.`, untangle: t.id, untangleRef: mentionSlug(t.title) || t.id.slice(0, 8) };
}

// ---- 💧 🧘 wellness reminders (D-74, D-224): plain timers from your saved activity, no LLM, only while you're active -----------------------
const WELLNESS = [
  { id: 'water', emoji: '💧', title: 'Drink some water', everyMin: () => live.waterMin, why: (m: number) => `${m} min since the last sip. Your brain is a raisin.` },
  { id: 'stretch', emoji: '🧘', title: 'Stand up, stretch 2 min', everyMin: () => live.stretchMin, why: (m: number) => `${m} min in that chair. Your spine filed a complaint.` },
];

export function wellnessSuggestions(active: boolean, since: number | undefined): Suggestion[] {
  if (!active || since === undefined) return [];
  const now = Date.now();
  // each kind has its own ⚙ checkbox (D-652)
  return WELLNESS.filter((w) => (w.id === 'water' ? live.waterOn : live.stretchOn)).flatMap((w) => {
    const last = Math.max(since!, state.wellness.last[w.id] ?? 0, state.wellness.snoozed[w.id] ?? 0); // sat down, drank, or snoozed — whichever is latest
    const mins = Math.round((now - last) / 60_000);
    return mins >= w.everyMin() ? [{ id: w.id, source: 'wellness' as const, emoji: w.emoji, title: w.title, why: w.why(mins) }] : [];
  });
}

/** done | later (snooze 20 min) | off — for wellness; add | nah — for Moma's suggestion. */
/**
 * 🚧 A manual blocker gets a soft nudge until you tick it (D-438), again every ⚙ blockerEveryHours after "Not yet" (D-614):
 * one card at a time, the longest-waiting first. Hidden items never nudge (D-239).
 */
export function blockerNudge(tasks: TaskView[], hidden: (id: string) => boolean): Suggestion | undefined {
  if (!live.blockerCheckOn) return undefined; // unticked on ⚙: no 🚧 cards at all; the blockers still block (D-654)
  const today = new Date().toDateString();
  const quiet = (v: string | number | undefined) => (typeof v === 'number' ? Date.now() - v < live.blockerEveryHours * 3_600_000 : v === today); // a day string = saved before D-614
  const t = tasks
    .filter((x) => x.blocked?.blocker.kind === 'manual' && !hidden(x.id) && !quiet(state.blockNudged?.[x.blocked.step]))
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  if (!t?.blocked) return undefined;
  const b = t.blocked.blocker as Extract<Blocker, { kind: 'manual' }>;
  return { id: `block|${t.id}|${t.blocked.step}`, source: 'moma', emoji: '🚧', title: `Cleared yet: ${t.blocked.title}?`, why: b.why ?? `"${t.title}" can't start until you tick it.`, blockStep: { task: t.id, step: t.blocked.step } };
}

/** 📍 The task you just paused or left gets a hint on the Queue, never a forced box (D-414, D-434). The newest one only. */
export function checkpointHint(tasks: TaskView[], hidden: (id: string) => boolean): Suggestion | undefined {
  const t = tasks.filter((x) => x.askLeftOff && !x.archived && x.state !== 'done' && !hidden(x.id)).sort((a, b) => b.touchedAt - a.touchedAt)[0];
  if (!t) return undefined;
  return { id: `checkpoint|${t.id}`, source: 'moma', emoji: '📍', title: `Leave a checkpoint on "${t.title}"?`, why: t.leftOff ? `It says: ${t.leftOff.split('\n')[0].slice(0, 90)}` : 'You just left it. One line on where you are makes coming back easy.', checkpoint: t.id };
}

export function suggestionAction(id: string, action: string): Task | undefined | boolean {
  const now = Date.now();
  if (id.startsWith('checkpoint|')) {
    // 📍 Already noted / Nah = the hint goes; "Take me there" never reaches here (it keeps the hint up)
    const t = state.tasks[id.slice(11)];
    if (!t || !['noted', 'nah'].includes(action)) return false;
    t.askLeftOff = false;
    saveState();
    return true;
  }
  if (id.startsWith('block|')) {
    // 🚧 ✓ Cleared = tick it (like any step) · Not yet = ask again after ⚙ blockerEveryHours (D-614)
    const [, taskId, stepId] = id.split('|');
    if (action === 'cleared') return subtaskOp(taskId, 'toggle', { subId: stepId });
    if (action !== 'later') return false;
    state.blockNudged = Object.fromEntries([...Object.entries(state.blockNudged ?? {}).slice(-100), [stepId, Date.now()]]);
    saveState();
    return true;
  }
  if (id === 'water' || id === 'stretch') {
    if (action === 'done') (state.wellness.last[id] = now), logCare(id), emit({ type: 'care:done', kind: id, at: now }); // 📊 counted (D-228)
    else if (action === 'later') state.wellness.snoozed[id] = now - (id === 'water' ? live.waterMin : live.stretchMin) * 60_000 + 20 * 60_000;
    else if (action === 'off') applySettings(Object.assign(state.settings, id === 'water' ? { waterOn: false } : { stretchOn: false })); // only this kind (D-652)
    else return false;
    saveState();
    return true;
  }
  if (id.startsWith('untangle|')) {
    // 🧶 offered once: Untangle (the page opens Lazer) or Nah — either way never again for this task
    if (!['untangle', 'nah'].includes(action)) return false;
    state.untangleNah = [id.slice(9), ...(state.untangleNah ?? [])].slice(0, 200);
    saveState();
    return true;
  }
  const l = state.learnSuggestion;
  if (l && l.id === id) {
    if (!['add', 'nah'].includes(action)) return false;
    delete state.learnSuggestion; // max 1 a day: it doesn't come back today either way
    saveState();
    if (action === 'nah') return true;
    const t = createTask(l.title);
    if (t) Object.assign(t, { priority: 50, learnTopic: l.learn }), saveState(); // 📚 low priority (D-276)
    return t;
  }
  const s = state.suggestion;
  if (!s || s.id !== id || !['add', 'nah', 'lazer'].includes(action)) return false;
  delete state.suggestion;
  // accepted or not: it's handled → no repeats or lookalikes, and a quiet pause before the next idea
  state.nah = [s.title, ...state.nah].slice(0, 15);
  state.suggestPauseUntil = now + 15 * 60_000;
  saveState();
  return action === 'add' ? createTask(s.title) : true;
}
