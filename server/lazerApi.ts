import { mentionSlug } from '../shared/mention.ts';
import type { Blocker, SessionView, Snapshot, TaskView } from '../shared/types.ts';
import { state } from './state.ts';
import { audit } from './audit.ts';
import { activeLens, exprText, ownTags, tagNames, taskTagsOf, whyHidden } from './lens.ts';

// 🕶️ Lazer sees everything, hidden items too (D-244), and can say why: "🕶️ Night = work AND NOT gym, and it has #gym" (D-268)
const hiddenBy = (id: string) => whyHidden(id);
const tagsOf = (id: string) => {
  const own = tagNames(ownTags(id));
  const fromTask = state.tasks[id] ? [] : tagNames(taskTagsOf(id)).filter((n) => !own.includes(n));
  return own.length || fromTask.length ? [...own.map((n) => `#${n}`), ...fromTask.map((n) => `#${n} (from its task)`)].join(' ') : undefined;
};

// What Lazer's `stagent.mjs` CLI reads (D-112: skill + CLI over the local API, no MCP).
// Items can be referred to the human way: animal name ("fox"), a bit of a task title, or an id prefix.

type Item = { kind: 'session'; s: SessionView } | { kind: 'task'; t: TaskView };
const idOf = (i: Item) => (i.kind === 'session' ? i.s.id : i.t.id);
const label = (i: Item) => (i.kind === 'session' ? `${i.s.animal.emoji} ${i.s.animal.name} · ${i.s.title || i.s.folder}` : `📝 ${i.t.title}`);
const scoreOf = (i: Item) => (i.kind === 'session' ? (i.s.moma?.score ?? i.s.score) : (i.t.moma?.score ?? i.t.score));
const prioOf = (i: Item) => (i.kind === 'session' ? i.s.priority : i.t.priority);
const recentOf = (i: Item) => (i.kind === 'session' ? (i.s.lastUserAt ?? 0) : i.t.touchedAt);
const needs = (i: Item) => i.kind === 'session' && i.s.state === 'needs-you';
// always WITH the date: "Fri 17:00" alone can't tell today from next week (that confused Lazer)
const hhmm = (ms?: number) => (ms ? new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : undefined);

function all(snap: Snapshot): Item[] {
  return [...snap.sessions.map((s) => ({ kind: 'session' as const, s })), ...snap.tasks.map((t) => ({ kind: 'task' as const, t }))];
}

/** "fox" / "Frog" → the live session with that animal; "passport" → task title; "t-mwd" / "be0c" → id prefix. */
/** 🚧 "after @x" → what it waits for: a task (done) or a session (archived as done / recap done), D-385. */
export function blockerRef(snap: Snapshot, ref: string): Blocker | string {
  // the live task list first: the snapshot lags a rebuild, so "B after @A" right after adding A would miss it
  const r = ref.trim().replace(/^@/, '').toLowerCase();
  const fresh = Object.values(state.tasks).filter((t) => !t.archived && (t.id.toLowerCase().startsWith(r) || mentionSlug(t.title) === r));
  if (fresh.length === 1) return { kind: 'task', id: fresh[0].id };
  const i = resolveRef(snap, ref);
  if ('error' in i) return i.error;
  return i.kind === 'task' ? { kind: 'task', id: i.t.id } : { kind: 'session', id: i.s.id };
}

export function resolveRef(snap: Snapshot, ref: string): Item | { error: string } {
  const r = ref.trim().replace(/^@/, '').toLowerCase();
  if (!r) return { error: 'empty reference' };
  const items = all(snap);
  const byId = items.filter((i) => idOf(i).toLowerCase().startsWith(r));
  if (byId.length === 1) return byId[0];
  const live = items.filter((i) => i.kind === 'session' && i.s.state !== 'ended' && !i.s.archived && i.s.animal.name.toLowerCase() === r);
  if (live.length === 1) return live[0];
  const anyAnimal = items.filter((i) => i.kind === 'session' && i.s.animal.name.toLowerCase() === r).sort((a, b) => recentOf(b) - recentOf(a));
  if (anyAnimal.length) return anyAnimal[0];
  const open = items.filter((i): i is Extract<Item, { kind: 'task' }> => i.kind === 'task' && !i.t.archived);
  const exact = open.filter((i) => mentionSlug(i.t.title) === r); // what the "@" menu inserts
  if (exact.length === 1) return exact[0];
  const tasks = open.filter((i) => i.t.title.toLowerCase().includes(r) || mentionSlug(i.t.title).includes(r));
  if (tasks.length === 1) return tasks[0];
  if (tasks.length > 1) return { error: `"${ref}" matches ${tasks.length} tasks: ${tasks.map((t) => `${idOf(t).slice(0, 8)} ${label(t)}`).join(' | ')}` };
  return { error: `nothing called "${ref}" — try \`queue\` or \`search\`` };
}

/** The queue as you see it: needs-you first → your priority → Moma's score → recency. */
export function lazerQueue(snap: Snapshot) {
  const open = all(snap).filter((i) =>
    i.kind === 'session' ? !i.s.archived && i.s.state !== 'ended' : !i.t.archived && i.t.state !== 'done',
  );
  open.sort((a, b) => Number(needs(b)) - Number(needs(a)) || prioOf(b) - prioOf(a) || scoreOf(b) - scoreOf(a) || recentOf(b) - recentOf(a));
  return {
    lens: activeLens()?.name ?? 'All', // 🕶️ what the user sees right now
    steering: snap.steering.map((n) => ({ id: n.id, text: n.text, until: hhmm(n.until) })),
    items: open.map((i) => ({
      ref: i.kind === 'session' ? i.s.animal.name.toLowerCase() : idOf(i).slice(0, 8),
      id: idOf(i),
      kind: i.kind,
      label: label(i) + (i.kind === 'session' && i.s.task && !i.s.task.closed ? ` · in 📝 ${i.s.task.title}` : ''), // 📦
      state: i.kind === 'session' ? i.s.state : i.t.state,
      score: scoreOf(i),
      priority: prioOf(i),
      why: i.kind === 'session' ? (i.s.needsYou ?? i.s.moma?.why) : (i.t.lazerDone ? `👽 done by Lazer — waiting for your review` : i.t.moma?.why),
      due: i.kind === 'task' ? hhmm(i.t.due) : i.s.task && !i.s.task.closed ? hhmm(i.s.task.due) : undefined, // a session's deadline = its task's
      estimateMin: (i.kind === 'session' ? i.s.moma : i.t.moma)?.estimateMin,
      tags: tagsOf(idOf(i)),
      hiddenBy: hiddenBy(idOf(i)), // not on the user's screen right now
    })),
  };
}

export function lazerItem(snap: Snapshot, ref: string) {
  const i = resolveRef(snap, ref);
  if ('error' in i) return i;
  if (i.kind === 'session') {
    const s = i.s;
    return {
      kind: 'session',
      id: s.id,
      label: label(i),
      title: s.title,
      state: s.state,
      branch: s.gitBranch,
      needsYou: s.needsYou,
      lastPrompt: s.lastPrompt,
      lastReply: s.lastReply,
      recap: s.recap ? { lines: s.recap.lines, needsFromYou: s.recap.needsFromYou, doneness: s.recap.doneness, draft: s.recap.draft } : undefined,
      agents: s.agents?.map((a) => `${a.activity} ${a.type}: ${a.description}`),
      moma: s.moma && { score: s.moma.score, why: s.moma.why, estimateMin: s.moma.estimateMin },
      archived: s.archived?.reason,
      task: s.task && { ref: s.task.id.slice(0, 8), title: s.task.title, due: hhmm(s.task.due), closed: s.task.closed || undefined }, // 📦 D-135
      tags: tagsOf(s.id),
      hiddenBy: hiddenBy(s.id),
      newToMe: s.learning || undefined, // ☑️ the user ticked "new to me" (D-272)
      leftOff: s.leftOff, // 📍 its checkpoint note (D-413)
    };
  }
  const t = i.t;
  return {
    kind: 'task',
    id: t.id,
    label: label(i),
    state: t.state,
    notes: t.notes,
    steps: t.subtasks.map((x) => `${x.done ? '✅' : '⬜'} ${x.blocker ? '🚧 ' : ''}${x.title}`),
    due: hhmm(t.due),
    repeat: t.repeat,
    links: t.links, // 🔗 several (D-348)
    leftOff: t.leftOff,
    lazerDone: t.lazerDone,
    timeSpentMin: t.ledger?.focusMin,
    sessions: t.sessions?.map((x) => `${x.emoji} ${x.name} · ${x.title || x.folder} [${x.archived ? 'archived' : x.state}] ref:${x.name.toLowerCase()}`), // 📦 its sessions
    sessionTimeMin: t.sessionFocusMin,
    moma: t.moma && { score: t.moma.score, why: t.moma.why, estimateMin: t.moma.estimateMin, learnMin: t.moma.learnMin },
    startBy: hhmm(t.startBy), // ⏳ Moma's latest sensible start (D-271)
    newToMe: t.learning || undefined,
    tags: tagsOf(t.id),
    hiddenBy: hiddenBy(t.id),
  };
}

/** "the session where I fixed the payment null check" → word match over every session, live + ended + archived. */
export function lazerSearch(snap: Snapshot, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) return { results: [] };
  const hay = (s: SessionView) =>
    [s.title, s.folder, s.lastPrompt, s.animal.name, s.gitBranch, s.lastReply, s.recap?.lines.join(' '), s.archived?.reason].join(' ').toLowerCase();
  const results = snap.sessions
    .map((s) => ({ s, hits: words.filter((w) => hay(s).includes(w)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || (b.s.lastActivityAt ?? 0) - (a.s.lastActivityAt ?? 0))
    .slice(0, 10)
    .map(({ s, hits }) => ({
      ref: s.id.slice(0, 8),
      label: `${s.animal.emoji} ${s.animal.name} · ${s.title || s.folder}`,
      title: s.title,
      state: s.archived ? `archived (${s.archived.reason})` : s.state,
      lastActive: hhmm(s.lastActivityAt),
      lastPrompt: s.lastPrompt?.slice(0, 120),
      matched: `${hits}/${words.length} words`,
      hiddenBy: hiddenBy(s.id),
    }));
  return { results };
}

/** "@fox what's up?" → your message + a short context block about 🦊 Fox (and any other @item). */
export function expandMentions(snap: Snapshot, text: string): string {
  const refs = [...new Set([...text.matchAll(/(^|\s)@([\w-]{3,})/g)].map((m) => m[2]))].filter((r) => !['blaze', 'drift', 'sage', 'muse', 'moma'].includes(r.toLowerCase()));
  const blocks: string[] = [];
  for (const r of refs.slice(0, 4)) {
    const it = lazerItem(snap, r);
    if (!('error' in it)) blocks.push(`[@${r} = ${JSON.stringify(it)}]`);
  }
  return blocks.length ? `${text}\n\n(VS-Stagent context for the @mentions above)\n${blocks.join('\n')}` : text;
}

/** For the review chip: Lazer did it, you confirm (D-78). */
export function lazerDone(id: string, result: string): boolean {
  const t = state.tasks[id];
  if (!t) return false;
  t.lazerDone = { at: Date.now(), result: result.slice(0, 600) };
  audit(id, 'lazer-done', { result: t.lazerDone.result });
  t.touchedAt = Date.now();
  return true;
}

/** 🏷️ 🕶️ every tag (+ how many items wear it) and every lens, for `stagent tags` / `stagent lens` */
export function lazerTags(snap: Snapshot) {
  const count = (id: string) => snap.tasks.filter((t) => t.tags?.includes(id)).length + snap.sessions.filter((s) => s.tags?.includes(id)).length;
  const name = (id: string) => snap.tags.find((t) => t.id === id)?.name;
  return {
    lens: activeLens()?.name ?? 'All',
    tags: snap.tags.map((t) => ({ name: t.name, square: t.square, items: count(t.id) })),
    lenses: snap.lenses.map((l) => ({ name: l.name, on: l.id === snap.lens, expr: exprText(l), newItemsGet: l.newItemsGet.flatMap((id) => name(id) ?? []) })),
  };
}
