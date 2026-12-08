import type { Snapshot, Win } from '../shared/types.ts';
import { cleanTagName, findTag, isReservedName, isSquare, leastUsedSquare, matches, parseExpr, printExpr, shows, type Lens, type Tag } from '../shared/tags.ts';
import { meta, saveState, state } from './state.ts';
import { audit } from './audit.ts';
import { emit } from './events.ts';

// 🏷️ Tags + 🕶️ lenses (Phase 12, wiki/tags.md). The ONE place that decides what a lens hides:
// the page and the crew get lensView(full snapshot); 👽 Lazer, 🏆 wins, 🐠 Pond, 📊 Stats keep everything (names masked).

const newId = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);
/** ids of tags that still exist (a deleted tag can't hide anything) */
const known = (ids?: string[]) => (ids ?? []).filter((id) => state.tags[id]);

export const HIDDEN = '(Hidden item 🙈)'; // D-318: the page draws it dimmed + italic

// 🧮 D-265: lenses from before expressions (a set of tags) are dropped once; the lens that's on goes back to 🌐 All
{
  let dropped = 0;
  for (const [id, l] of Object.entries(state.lenses)) {
    if ('expr' in l) continue;
    delete state.lenses[id];
    if (state.lens === id) delete state.lens;
    dropped++;
  }
  if (dropped) (saveState(), console.log(`[lenses] ${dropped} old lens(es) dropped: lenses are expressions now (D-265)`));
}
export const allTags = (): Tag[] => Object.values(state.tags).sort(byName);
export const allLenses = (): Lens[] => Object.values(state.lenses).sort(byName);
export const activeLens = (): Lens | undefined => (state.lens ? state.lenses[state.lens] : undefined);

export const ownTags = (id: string): string[] => known(state.tasks[id]?.tags ?? state.sessions[id]?.tags);
/** a session's task's tags: they count for the lens, but they're never the session's own (D-236) */
export const taskTagsOf = (sessionId: string): string[] => known(state.tasks[state.sessions[sessionId]?.taskId ?? '']?.tags);
export const effectiveTags = (id: string): string[] => (state.tasks[id] ? ownTags(id) : [...new Set([...ownTags(id), ...taskTagsOf(id)])]);
export const tagNames = (ids: string[]): string[] => known(ids).map((id) => state.tags[id].name);

/** Hidden by the lens that's on? An item we no longer know (a deleted task, an old win) → the tags it had then. */
export function isHidden(id: string, fallback?: string[]): boolean {
  const lens = activeLens();
  if (!lens) return false;
  return !shows(state.tasks[id] || state.sessions[id] ? effectiveTags(id) : known(fallback), lens);
}

/** 🏆 🐠 📊 see everything; a hidden item's name becomes "Hidden item" (D-246) */
/** 🙈 the 🧠 list is hidden (D-291): a 🎓 win doesn't say which weakness it was */
export const PRIVATE_LEARN = '(Something you nailed 🙈)'; // D-358: looks like any hidden item
const learnHidden = (w: Win) => w.kind === 'learn' && state.settings.hideBlindSpots;
/** a 🎓 toast: its win may already be gone (↩ the same day), so look at the 🧠 ids, not today's wins */
const learnToast = (id?: string) => !!id && state.settings.hideBlindSpots && !!state.blindSpots?.some((b) => b.id === id);
export const maskWins = (ws: Win[]): Win[] =>
  activeLens() || state.settings.hideBlindSpots
    ? ws.map((w) => (learnHidden(w) ? { ...w, title: PRIVATE_LEARN, thanks: undefined } : w.kind !== 'learn' && isHidden(w.id, w.tags) ? { ...w, title: HIDDEN, thanks: undefined } : w)) // 🎓 topics have no tags: never lens-masked · 💬 her lines name the item: masked → the generic bank
    : ws;

/** What the page and the crew see: hidden items gone, nothing about them in suggestions, names masked in the wins. */
export function lensView(full: Snapshot): Snapshot {
  if (!activeLens()) return state.settings.hideBlindSpots ? hideLearn(full) : full;
  const hide = (id: string) => isHidden(id);
  const lt = full.coach.lastTicket;
  const ltWin = lt?.id ? full.coach.wins.find((w) => w.id === lt.id) : undefined;
  const ltHidden = lt?.id && ltWin?.kind !== 'learn' && !state.blindSpots?.some((b) => b.id === lt.id) && isHidden(lt.id, ltWin?.tags);
  return {
    ...full,
    sessions: full.sessions.filter((s) => !hide(s.id)),
    tasks: full.tasks.filter((t) => !hide(t.id)).map((t) => (t.sessions?.some((x) => hide(x.id)) ? { ...t, sessions: t.sessions.filter((x) => !hide(x.id)) } : t)),
    suggestions: full.suggestions.filter((s) => (!s.link || (!hide(s.link.sessionId) && !hide(s.link.taskId))) && (!s.untangle || !hide(s.untangle))),
    coach: { ...full.coach, wins: maskWins(full.coach.wins), lastTicket: ltHidden ? { ...lt!, title: HIDDEN } : learnToast(lt?.id) ? { ...lt!, title: PRIVATE_LEARN } : lt },
    hiddenDates: hiddenDates(full.tasks.filter((t) => hide(t.id) && !t.archived && t.state !== 'done')),
  };
}

/** 📅 a hidden task still has a deadline / a 🚧 time: the Calendar shows the day, never the name (D-469) */
function hiddenDates(ts: Snapshot['tasks']): Snapshot['hiddenDates'] {
  return {
    due: ts.flatMap((t) => (t.due ? [t.due] : [])),
    block: ts.flatMap((t) => t.subtasks.flatMap((s) => (!s.done && s.blocker?.kind === 'time' ? [s.blocker.at] : []))),
  };
}

/** 🙈 no lens, but the 🧠 list is hidden: only the 🎓 wins (strip + toast) need masking */
function hideLearn(full: Snapshot): Snapshot {
  const lt = full.coach.lastTicket;
  return { ...full, coach: { ...full.coach, wins: maskWins(full.coach.wins), lastTicket: learnToast(lt?.id) ? { ...lt!, title: PRIVATE_LEARN } : lt } };
}

// ---- 🏷️ tags ------------------------------------------------------------------------------------------------
/** An existing tag with that name, or a new one: your square, else the least-used one (D-256). */
export function createTag(nameRaw: unknown, square?: unknown): Tag | undefined {
  const name = cleanTagName(nameRaw);
  if (!name || isReservedName(name)) return undefined; // and / or / not / untagged mean something in a lens (D-261)
  const have = findTag(allTags(), name);
  if (have) return have;
  const t: Tag = { id: newId('tag'), name, square: isSquare(square) ? square : leastUsedSquare(allTags()) };
  state.tags[t.id] = t;
  saveState();
  return t;
}

export function editTag(id: string, p: { name?: unknown; square?: unknown }): string | undefined {
  const t = state.tags[id];
  if (!t) return 'no such tag';
  if (p.name !== undefined) {
    const name = cleanTagName(p.name);
    if (!name) return 'a tag needs a name (letters, numbers, - or _)';
    if (isReservedName(name)) return `"${name}" means something in a lens expression: pick another name`;
    const other = findTag(allTags(), name);
    if (other && other.id !== id) return `there's already a tag called ${other.name}`;
    t.name = name;
  }
  if (p.square !== undefined) {
    if (!isSquare(p.square)) return 'pick one of 🟪 🟫 🟥 🟦 🟨 🟧 🟩';
    t.square = p.square;
  }
  saveState();
  return undefined;
}

/** Gone from every task, session and lens (D-255). */
export function deleteTag(id: string): boolean {
  if (!state.tags[id]) return false;
  delete state.tags[id];
  const drop = (o: { tags?: string[] }) => {
    if (!o.tags?.includes(id)) return;
    o.tags = o.tags.filter((x) => x !== id);
    if (!o.tags.length) delete o.tags;
  };
  for (const t of Object.values(state.tasks)) drop(t);
  for (const x of state.trash) drop(x.task);
  for (const m of Object.values(state.sessions)) drop(m);
  for (const r of state.reminders) drop(r); // 🎗️ D-469
  // a lens that names it keeps working (no item can have a deleted tag → that part is false); ⚙ shows it as ⚠️deleted
  for (const l of Object.values(state.lenses)) l.newItemsGet = l.newItemsGet.filter((x) => x !== id);
  saveState();
  return true;
}

/** Names → tag ids, making the missing ones (one square for all of them if you gave one). */
export const tagIdsFor = (names: string[], square?: unknown): string[] => [...new Set(names.flatMap((n) => createTag(n, square)?.id ?? []))];

/** Replace an item's own tags. Sessions: only ones VS-Stagent knows (the caller checks). */
export function setItemTags(id: string, ids: unknown): boolean {
  if (!Array.isArray(ids)) return false;
  const clean = [...new Set(ids.map(String))].filter((x) => state.tags[x]).slice(0, 20);
  const target: { tags?: string[] } = state.tasks[id] ?? meta(id);
  const was = target.tags ?? [];
  if (clean.length) target.tags = clean;
  else delete target.tags;
  if (was.join() !== clean.join()) (audit(id, 'tags', { to: tagNames(clean) }), emit({ type: 'tags:set', id, tags: clean })); // 🕰️ names: a tag can be renamed or deleted later
  saveState();
  return true;
}

/** What a new task or 💡 Add gets without a #tag of its own: the lens's "new items get" (D-243). */
export const newItemTags = (): string[] => known(activeLens()?.newItemsGet);

// ---- 🕶️ lenses -------------------------------------------------------------------------------------------------
/**
 * Make or change a lens. `expr` = the text you typed ("work AND NOT gym"; empty = shows everything); left out = keep
 * the old one. "New items get" = any tags (D-264); ⚙ warns when a new task with them wouldn't show.
 */
export function saveLens(p: any): Lens | string {
  const old: Lens | undefined = typeof p?.id === 'string' ? state.lenses[p.id] : undefined;
  const name = typeof p?.name === 'string' ? p.name.replace(/\s+/g, ' ').trim().slice(0, 40) : (old?.name ?? '');
  if (!name) return 'a lens needs a name';
  if (findLens(name) === null) return `"${name}" is how you say 🌐 All: pick another name`;
  const id = old?.id ?? newId('lens');
  if (allLenses().some((l) => l.id !== id && l.name.toLowerCase() === name.toLowerCase())) return `there's already a lens called ${name}`;
  let expr = old?.expr ?? null;
  if (typeof p.expr === 'string') {
    const r = parseExpr(p.expr, allTags());
    if (!r.ok) return r.error.message;
    expr = r.expr;
  }
  const newItemsGet = Array.isArray(p.newItemsGet) ? known([...new Set(p.newItemsGet.map(String))] as string[]) : (old?.newItemsGet ?? []);
  const lens: Lens = { id, name, expr, newItemsGet };
  state.lenses[id] = lens;
  saveState();
  if (!old) emit({ type: 'lenses:changed', count: Object.keys(state.lenses).length });
  return lens;
}

export function deleteLens(id: string): boolean {
  if (!state.lenses[id]) return false;
  delete state.lenses[id];
  if (state.lens === id) delete state.lens;
  saveState();
  emit({ type: 'lenses:changed', count: Object.keys(state.lenses).length });
  return true;
}

/** The expression as words ("work AND NOT gym"; "" = everything) */
export const exprText = (l: Lens): string => printExpr(l.expr, allTags());

type PreviewResult = { ok: true; shown: number; total: number } | { ok: false; error: { message: string; at: number; len: number } };
/** ⚙'s live line (D-263): how many open items this text would show right now, or what's wrong with it. */
export function lensPreview(text: unknown, full: Snapshot): PreviewResult {
  const r = parseExpr(typeof text === 'string' ? text.slice(0, 500) : '', allTags());
  if (!r.ok) return r;
  const open = [
    ...full.sessions.filter((s) => !s.archived && s.state !== 'ended').map((s) => s.id),
    ...full.tasks.filter((t) => !t.archived && t.state !== 'done').map((t) => t.id),
  ];
  return { ok: true, shown: open.filter((id) => matches(r.expr, effectiveTags(id))).length, total: open.length };
}

/** 👽 why the lens hides it: "🕶️ Night = work AND NOT gym, and it has #gym" (D-268) */
export function whyHidden(id: string): string | undefined {
  const l = activeLens();
  if (!l || !isHidden(id)) return undefined;
  const has = tagNames(effectiveTags(id));
  return `🕶️ ${l.name} = ${exprText(l) || '(everything)'}, and it has ${has.length ? has.map((n) => '#' + n).join(' ') : 'no tags (untagged)'}`;
}

/** 👽 make a lens or change its expression, by name (D-269). Returns what it was, so "put it back" is one ask. */
export function setLensByName(name: string, text: string, newItems?: string[]): { lens: Lens; was?: string; created: boolean } | string {
  const old = allLenses().find((l) => l.name.toLowerCase() === name.trim().toLowerCase());
  const was = old ? exprText(old) : undefined;
  const r = saveLens({ id: old?.id, name: old?.name ?? name, expr: text, newItemsGet: newItems ? tagIdsFor(newItems) : undefined });
  return typeof r === 'string' ? r : { lens: r, was, created: !old };
}

/** "office" / "Office" → that lens; "all" / "none" → null (🌐 All); unknown → undefined */
export function findLens(name: string): Lens | null | undefined {
  const n = name.trim().toLowerCase();
  if (!n || ['all', 'none', '🌐', 'everything', 'off'].includes(n)) return null;
  return allLenses().find((l) => l.name.toLowerCase() === n) ?? allLenses().find((l) => l.name.toLowerCase().startsWith(n));
}

/** One lens for the whole app (D-253). Returns false for an unknown id. */
export function switchLens(id: string | null): boolean {
  if (id !== null && !state.lenses[id]) return false;
  if ((state.lens ?? null) === id) return true;
  if (id) state.lens = id;
  else delete state.lens;
  saveState();
  return true;
}
