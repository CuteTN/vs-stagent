import { sandwich } from './sandwich.ts';
import { isBusy, type SessionView, type TaskView } from './types.ts';

// The Queue's order, one place: the page and the VS Code side bar (Phase 34) show the same (D-1175).

/** One queue item: a Claude session (animal) or a personal task (📝). */
export type Entry = { kind: 'session'; id: string; s: SessionView } | { kind: 'task'; id: string; t: TaskView };
export const sessionEntry = (s: SessionView): Entry => ({ kind: 'session', id: s.id, s });
export const taskEntry = (t: TaskView): Entry => ({ kind: 'task', id: t.id, t });

export const recency = (s: SessionView) => s.lastUserAt ?? s.stateSince ?? 0;
export const prioOf = (e: Entry) => (e.kind === 'session' ? e.s.priority : e.t.priority);
/** Moma's score when fresh, else the rule score (D-56). */
export const scoreOf = (e: Entry) => (e.kind === 'session' ? (e.s.moma?.score ?? e.s.score) : (e.t.moma?.score ?? e.t.score));
export const recentOf = (e: Entry) => (e.kind === 'session' ? recency(e.s) : e.t.touchedAt);
export const needsYou = (e: Entry) => e.kind === 'session' && e.s.state === 'needs-you';

/** 🥪 your tap, and 🎨 Muse's vote: her interest guess when there's no 😍 to use (D-785) */
const feelOf = (e: Entry) => (e.kind === 'session' ? e.s.feel : e.t.feel);
const museOf = (e: Entry) => (e.kind === 'session' ? e.s.moma : e.t.moma)?.votes.find((v) => v.mind === 'muse')?.score;

/** wiki/moma.md → Ranking: needs-you on top → your priority → score → recency. Sessions and tasks together. */
function rank(a: Entry, b: Entry): number {
  const ny = Number(needsYou(b)) - Number(needsYou(a));
  if (ny) return ny;
  if (a.kind === 'session' && b.kind === 'session' && needsYou(a)) return (a.s.stateSince ?? 0) - (b.s.stateSince ?? 0); // longest waiting first
  return prioOf(b) - prioOf(a) || scoreOf(b) - scoreOf(a) || recentOf(b) - recentOf(a);
}

/** What waits, first to last. `topBefore` = the item that was on top until now; `isBlocked` = the page keeps a card you're editing in place. */
export function rankQueue(sessions: SessionView[], tasks: TaskView[], topBefore: string | undefined, isBlocked: (t: TaskView) => boolean = (t) => !!t.blocked): Entry[] {
  const waiting = sessions.filter((s) => !s.archived && !isBusy(s.state) && s.state !== 'ended');
  const open = tasks.filter((t) => !t.archived && t.state !== 'done' && !isBlocked(t));
  // 🥪 after the ranking: each 😖 item sits between two liked ones (D-774, D-785); waiting-on-you items never move
  const { list, moved } = sandwich([...waiting.map(sessionEntry), ...open.map(taskEntry)].sort(rank), feelOf, museOf, needsYou);

  // D-83 calm queue: NOW only changes if beaten by ≥ 10 points, or by something that needs you
  // …or when it's the 😖 item the sandwich just moved down: holding it on top would undo your tap
  let top = list[0];
  const before = list.find((e) => e.id === topBefore);
  if (top && before && top.id !== before.id) {
    const urgent = needsYou(top) && !needsYou(before);
    if (!urgent && !moved.has(before.id) && prioOf(top) === prioOf(before) && scoreOf(top) < scoreOf(before) + 10) top = before;
  }
  return top ? [top, ...list.filter((e) => e !== top)] : [];
}

export const runningSessions = (sessions: SessionView[]) => sessions.filter((s) => !s.archived && isBusy(s.state)).sort((a, b) => recency(b) - recency(a));
export const endedSessions = (sessions: SessionView[]) => sessions.filter((s) => !s.archived && s.state === 'ended').sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0));
