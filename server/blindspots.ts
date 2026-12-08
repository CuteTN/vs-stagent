import type { BlindSpot } from '../shared/types.ts';
import { extractJson, runHeadless } from './claudeBin.ts';
import { dropWin, recordWin } from './coach.ts';
import { saveState, state } from './state.ts';

// 🧠 Your blind spots (wiki/coach.md → Stuck and learning, D-274…D-277): Moma's second memory.
// 👽 Lazer writes it (no Allow click, D-283) and merges repeats as it adds; ⚙ lists it (🧠 Still learning · 🎓 Nailed it),
// you edit it there, 🧹 Tidy = one full merge pass with one ↩ Undo. The crew reads the 🧠 part on every run (D-282).

const MAX = 300;
const newId = () => `b-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 200) : '');
const list = () => (state.blindSpots ??= []);
/** any change after a tidy → its ↩ Undo is gone (it would wipe what you did since) */
const changed = () => (delete state.blindUndo, saveState());

export const blindSpots = (): BlindSpot[] => list();
/** 🧠 Still learning, newest first — what the crew reads */
export const stillLearning = () => list().filter((b) => !b.improvedAt);

const STOP = new Set(['about', 'with', 'from', 'into', 'that', 'this', 'when', 'what', 'they', 'their', 'have', 'being', 'avoid', 'avoids', 'tends', 'usually']);
const words = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !STOP.has(w)));
/** Same topic in other words? ≥ 50% of the shorter one's meaningful words. Only a hint: Lazer decides. */
function similar(a: string, b: string): boolean {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return a.toLowerCase() === b.toLowerCase();
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size) >= 0.5;
}

export type SpotResult = { ok: true; spot?: BlindSpot; similar?: BlindSpot[]; was?: string } | { ok: false; error: string };

/** Add one. An exact repeat isn't added twice; a lookalike is added but returned, so Lazer can merge it right away. */
export function addSpot(text: unknown, force = false): SpotResult {
  const t = clean(text);
  if (!t) return { ok: false, error: 'empty' };
  const same = list().find((b) => b.text.toLowerCase() === t.toLowerCase());
  if (same) return { ok: true, spot: same, similar: [] };
  const near = list().filter((b) => similar(b.text, t));
  if (near.length && !force) return { ok: true, similar: near }; // not added: merge into one of these (edit), or add anyway (--new)
  const b: BlindSpot = { id: newId(), text: t, at: Date.now(), practised: 0 };
  list().unshift(b);
  state.blindSpots = list().slice(0, MAX);
  changed();
  return { ok: true, spot: b };
}

export function editSpot(id: string, text: unknown): SpotResult {
  const b = list().find((x) => x.id === id);
  const t = clean(text);
  if (!b || !t) return { ok: false, error: b ? 'empty' : 'no such topic' };
  const was = b.text;
  b.text = t;
  changed();
  return { ok: true, spot: b, was };
}

/** Merge `from` into `into`: the new text, the practice counts add up, `from` goes. */
export function mergeSpots(into: string, from: string[], text?: unknown): SpotResult {
  const keep = list().find((x) => x.id === into);
  if (!keep) return { ok: false, error: 'no such topic' };
  const gone = list().filter((x) => from.includes(x.id) && x.id !== into);
  keep.practised += gone.reduce((n, x) => n + x.practised, 0);
  const t = clean(text);
  const was = keep.text;
  if (t) keep.text = t;
  state.blindSpots = list().filter((x) => !gone.includes(x));
  changed();
  return { ok: true, spot: keep, was };
}

export function deleteSpot(id: string): boolean {
  const before = list().length;
  state.blindSpots = list().filter((x) => x.id !== id);
  if (state.blindSpots.length === before) return false;
  changed();
  return true;
}

/** 🎓 nailed it → a 🏆 win + 1 random animal (D-277); ↩ back to 🧠 (the same day: the win goes too). */
export function improveSpot(id: string, on: boolean): boolean {
  const b = list().find((x) => x.id === id);
  if (!b || !!b.improvedAt === on) return false;
  if (on) {
    b.improvedAt = Date.now();
    recordWin({ id: b.id, kind: 'learn', title: b.text, emoji: '🎓', focusMin: 0 });
  } else {
    delete b.improvedAt;
    dropWin(b.id);
  }
  changed();
  return true;
}

/** 📚 a learning task for this topic got done → "practised N×" (D-276). */
export function practised(id: string | undefined): void {
  const b = id && list().find((x) => x.id === id);
  if (!b) return;
  b.practised++;
  changed();
}

// ---- 🧹 Tidy: one full merge pass (Moma's model, no chat) + one ↩ Undo ----------------------------------------
const TIDY_PROMPT = `You tidy a developer's list of blind spots: knowledge or skills they want to improve, and things they tend to avoid.
Input: "spots" = [{"id","text","practised"}]. Merge duplicates and closely related items into ONE item each; keep distinct topics apart.
Rewrite merged items as one short, concrete line (max 120 chars) in the same voice. Never invent new topics, never drop a topic that isn't merged.
Reply with ONLY this JSON: {"spots":[{"text":"…","from":["id1","id2"]}]} — every input id must appear in exactly one "from".`;

let tidying = false;
export const isTidying = () => tidying;

export async function tidySpots(model: string): Promise<{ ok: boolean; before: number; after: number; message?: string }> {
  const open = stillLearning();
  const before = open.length;
  if (before < 2) return { ok: true, before, after: before, message: 'Nothing to tidy.' };
  if (tidying) return { ok: false, before, after: before, message: 'Already tidying.' };
  tidying = true;
  try {
    const r = await runHeadless({ agent: 'stagent-lazer-tidy', systemPrompt: TIDY_PROMPT, input: JSON.stringify({ spots: open.map(({ id, text, practised }) => ({ id, text, practised })) }), model });
    const out = extractJson(r.text);
    const byId = new Map(open.map((b) => [b.id, b]));
    const seen = new Set<string>();
    const merged: BlindSpot[] = [];
    for (const x of Array.isArray(out.spots) ? out.spots : []) {
      const from = (Array.isArray(x?.from) ? x.from : []).map(String).filter((id: string) => byId.has(id) && !seen.has(id));
      const text = clean(x?.text);
      if (!from.length || !text) continue;
      from.forEach((id: string) => seen.add(id));
      const first = byId.get(from[0])!;
      merged.push({ id: first.id, text, at: Math.min(...from.map((id: string) => byId.get(id)!.at)), practised: from.reduce((n: number, id: string) => n + byId.get(id)!.practised, 0) });
    }
    for (const b of open) if (!seen.has(b.id)) merged.push(b); // the model forgot one → keep it as it was
    state.blindUndo = list().map((b) => ({ ...b })); // ↩ the whole list as it was (one undo, the latest tidy)
    state.blindSpots = [...merged.sort((a, b) => b.at - a.at), ...list().filter((b) => b.improvedAt)];
    saveState();
    return { ok: true, before, after: merged.length };
  } catch (e) {
    return { ok: false, before, after: before, message: (e as Error).message.slice(0, 200) };
  } finally {
    tidying = false;
  }
}

export function undoTidy(): boolean {
  if (!state.blindUndo) return false;
  state.blindSpots = state.blindUndo;
  delete state.blindUndo;
  saveState();
  return true;
}
