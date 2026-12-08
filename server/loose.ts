// 🫧 Loose ends (Phase 20, D-621…D-627, D-646): the last 10% after "done". Checked ONCE when an item is done
// (task ✓ or session archived): git in every repo it touched (uncommitted, unpushed) + a task's undone steps.
// One Queue card per dirty repo + one for the steps. Never fixes anything itself.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { LooseCard } from '../shared/types.ts';
import { emit } from './events.ts';
import { saveState, state } from './state.ts';

let onChange: () => void = () => {};
let ctxOf: () => Ctx = () => ({ sessions: [], fileOf: () => undefined });
/** index.ts wires the live sessions in (store.ts → tasks.ts → here would be an import loop) */
export function wireLoose(change: () => void, ctx: () => Ctx): void {
  onChange = change;
  ctxOf = ctx;
}

type Ctx = { sessions: { id: string; cwd: string; title?: string; animal: { emoji: string; name: string } }[]; fileOf: (id: string) => string | undefined };

const store = () => (state.loose ??= { cards: [], ignored: {} });
const key = (root: string) => root.replace(/\\/g, '/').toLowerCase(); // Windows paths: one repo, many spellings

function git(cwd: string, args: string[]): Promise<string | undefined> {
  return new Promise((ok) => execFile('git', ['-C', cwd, ...args], { timeout: 10_000, windowsHide: true, maxBuffer: 4 << 20 }, (err, out) => ok(err ? undefined : out)));
}

/** the repo's top folder, as git spells it (kept for "Take me there"), or undefined outside a repo */
async function rootOf(p: string): Promise<string | undefined> {
  let dir = p;
  try {
    if (!fs.statSync(p).isDirectory()) dir = path.dirname(p);
  } catch {
    dir = path.dirname(p); // a file Claude wrote and you deleted since: its folder may still be a repo
    if (!fs.existsSync(dir)) return undefined;
  }
  return (await git(dir, ['rev-parse', '--show-toplevel']))?.trim() || undefined;
}

/** every file a session changed, from its own transcript (Edit / Write / MultiEdit / NotebookEdit), no AI (D-627).
 * Misses what Bash wrote, and anything from before a compact that dropped it: accepted. */
async function filesChanged(file: string | undefined): Promise<string[]> {
  if (!file) return [];
  let text: string;
  try {
    if (fs.statSync(file).size > 64 << 20) return [];
    text = await fs.promises.readFile(file, 'utf8');
  } catch {
    return [];
  }
  const out = new Set<string>();
  for (const line of text.split('\n')) {
    if (!line.includes('"tool_use"')) continue;
    let l: any;
    try {
      l = JSON.parse(line);
    } catch {
      continue;
    }
    for (const c of l.message?.content ?? [])
      if (c?.type === 'tool_use' && ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(c.name)) {
        const p = c.input?.file_path ?? c.input?.notebook_path;
        if (typeof p === 'string') out.add(p);
      }
  }
  return [...out];
}

/** dirty files (minus Ignore Forever) + commits not on any remote */
async function repoState(root: string): Promise<{ files: string[]; unpushed: number }> {
  const ignored = new Set(store().ignored[key(root)] ?? []);
  const st = (await git(root, ['status', '--porcelain=v1', '--untracked-files=all'])) ?? '';
  const files = st
    .split('\n')
    .filter((l) => l.length > 3)
    .map((l) => l.slice(3).replace(/^"|"$/g, ''))
    .map((p) => (p.includes(' -> ') ? p.split(' -> ')[1] : p)) // a rename: the new name is what's dirty
    .filter((p) => !ignored.has(p));
  // with an upstream: ahead of it; without one: commits no remote has (a branch never pushed); no remote at all: nothing to push to
  let unpushed = Number((await git(root, ['rev-list', '--count', '@{u}..HEAD']))?.trim());
  if (!Number.isFinite(unpushed)) unpushed = (await git(root, ['remote']))?.trim() ? Number((await git(root, ['rev-list', '--count', 'HEAD', '--not', '--remotes']))?.trim()) || 0 : 0;
  return { files, unpushed };
}

/** 🏆 an item is done → check it once (D-622). Replaces any older cards for the same item. */
export async function checkLooseEnds(itemId: string, kind: 'task' | 'session'): Promise<void> {
  const ctx = ctxOf();
  const s = store();
  const task = kind === 'task' ? state.tasks[itemId] : undefined;
  const sess = kind === 'session' ? ctx.sessions.find((x) => x.id === itemId) : undefined;
  const title = task?.title ?? (sess ? `${sess.animal.name} · ${sess.title ?? path.basename(sess.cwd)}` : itemId);
  const emoji = task ? '📝' : (sess?.animal.emoji ?? '🫧');

  // the sessions that count: the session itself, or every session linked to the task (D-627)
  const sessions = sess ? [sess] : ctx.sessions.filter((x) => state.sessions[x.id]?.taskId === itemId);
  const paths = new Set<string>();
  for (const x of sessions) {
    if (x.cwd) paths.add(x.cwd);
    for (const f of await filesChanged(ctx.fileOf(x.id))) paths.add(f);
  }
  for (const l of task?.links ?? []) if (l.kind === 'vscode') paths.add(l.path);

  const roots = new Map<string, string>();
  const rootCache = new Map<string, string | undefined>(); // many files share a folder: one git call per folder
  for (const p of paths) {
    const dir = path.dirname(p);
    const r = rootCache.has(dir) ? rootCache.get(dir) : await rootOf(p);
    rootCache.set(dir, r);
    if (r) roots.set(key(r), r);
  }

  const cards: LooseCard[] = [];
  const now = Date.now();
  for (const root of roots.values()) {
    const { files, unpushed } = await repoState(root);
    if (files.length || unpushed) cards.push({ id: `loose-${now}-${cards.length}`, itemId, itemKind: kind, itemTitle: title, emoji, kind: 'repo', repo: root, files, unpushed, at: now });
  }
  if (task && task.subtasks.some((x) => !x.done)) cards.push({ id: `loose-${now}-steps`, itemId, itemKind: 'task', itemTitle: title, emoji, kind: 'steps', at: now });

  s.cards = [...s.cards.filter((c) => c.itemId !== itemId), ...cards];
  saveState();
  onChange();
}

/** repo cards re-check themselves: committed + pushed meanwhile → the card goes by itself */
export async function recheckLoose(): Promise<void> {
  const s = store();
  let changed = false;
  for (const c of s.cards) {
    if (c.kind !== 'repo' || !c.repo) continue;
    const { files, unpushed } = await repoState(c.repo);
    if (files.join('\n') !== (c.files ?? []).join('\n') || unpushed !== c.unpushed) Object.assign(c, { files, unpushed }), (changed = true);
  }
  const before = s.cards.length;
  s.cards = s.cards.filter((c) => c.kind !== 'repo' || c.files?.length || c.unpushed);
  if (changed || s.cards.length !== before) saveState(), onChange();
}

/** what the Queue shows. The steps card lives while the task stays done with undone steps (it never ticks them, D-626) */
export function looseView(): LooseCard[] {
  const s = store();
  s.cards = s.cards.filter((c) => {
    if (c.kind !== 'steps') return true;
    const t = state.tasks[c.itemId];
    return !!t && t.state === 'done' && !t.archived && t.subtasks.some((x) => !x.done);
  });
  return s.cards.map((c) => (c.kind === 'steps' ? { ...c, steps: state.tasks[c.itemId].subtasks.filter((x) => !x.done).map((x) => x.title) } : c));
}

/** Ignore Once = this card goes (D-624) */
export function looseDismiss(id: string): boolean {
  const s = store();
  const n = s.cards.length;
  s.cards = s.cards.filter((c) => c.id !== id);
  saveState();
  if (s.cards.length < n) emit({ type: 'loose:dealt', id });
  return s.cards.length < n;
}

/** Ignore Forever = these files in that repo, in VS-Stagent only; .gitignore is never touched (D-624, D-646) */
export async function looseIgnore(id: string, files: string[]): Promise<boolean> {
  const c = store().cards.find((x) => x.id === id);
  if (!c?.repo || !files.length) return false;
  const k = key(c.repo);
  store().ignored[k] = [...new Set([...(store().ignored[k] ?? []), ...files])];
  saveState();
  emit({ type: 'loose:dealt', id });
  await recheckLoose();
  return true;
}

/** ⚙ un-ignore (nice to have, D-624) */
export function looseUnignore(repo: string, file: string): void {
  const s = store();
  const k = key(repo);
  s.ignored[k] = (s.ignored[k] ?? []).filter((f) => f !== file);
  if (!s.ignored[k].length) delete s.ignored[k];
  saveState();
}

export const looseIgnored = () => Object.entries(store().ignored).map(([repo, files]) => ({ repo, files }));
