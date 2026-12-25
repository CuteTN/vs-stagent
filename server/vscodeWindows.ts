import type http from 'node:http';
import path from 'node:path';
import { endedSessions, rankQueue, runningSessions } from '../shared/queueOrder.ts';
import type { JumpResult, SessionView, Snapshot } from '../shared/types.ts';
import type { SideCard, SideQueue, ToExtension, WindowInfo } from '../shared/vscode.ts';
import { jump, lookedAt } from './jump.ts';
import { windowFolderFor } from './live.ts';
import { REPO_DIR } from './paths.ts';
import { STATES } from './phoneView.ts';

// 🧩 The VS Code extension's side of the server (Phase 34, wiki/vscode-extension.md). Every VS Code window that has the
// extension keeps one line open. A window opens a session's tab by itself, so nothing depends on which window is in front.

interface VscodeWindow extends WindowInfo {
  key: string;
  say: (message: ToExtension) => void;
}

const ANSWER_MS = 5000; // a window that doesn't answer in time → today's way (server/jump.ts)
const ENDED_SHOWN = 300;
const windows = new Map<string, VscodeWindow>();
const requests = new Map<string, { windowKey: string; answer: (worked: boolean) => void }>();
let lastKey = 0;

/** A web page can reach localhost too, but a browser always says so. Only a program on this PC gets in. */
export const isBrowser = (req: http.IncomingMessage): boolean => !!(req.headers.origin || req.headers['sec-fetch-site']);

// ---- the list ----------------------------------------------------------------
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 220);

function gistOf(s: SessionView): string | undefined {
  const recap = s.recap && !s.recap.old ? (s.recap.needsFromYou ? `👉 ${s.recap.needsFromYou}` : s.recap.lines[0]) : undefined;
  const text = s.needsYou ?? recap ?? (s.state === 'done' ? s.lastReply : undefined) ?? s.lastPrompt;
  return text ? oneLine(text) : undefined;
}

function cardOf(s: SessionView): SideCard {
  const state = s.state === 'ended' ? { icon: '⚫', word: 'Ended' } : (STATES[s.capped ? 'capped' : s.state] ?? STATES.idle);
  const since = s.state === 'ended' ? s.lastActivityAt : s.stateSince;
  return { id: s.id, emoji: s.animal.emoji, color: s.animal.color, name: s.animal.name, title: oneLine(s.title ?? s.lastPrompt ?? s.folder), folder: s.folder, branch: s.gitBranch, icon: state.icon, word: state.word, since, gist: gistOf(s) };
}

let topItem: string | undefined;
export function sideQueue(snap: Snapshot): SideQueue {
  const ranked = rankQueue(snap.sessions, snap.tasks, topItem);
  topItem = ranked[0]?.id;
  return {
    waiting: ranked.flatMap((e) => (e.kind === 'session' ? [cardOf(e.s)] : [])),
    running: runningSessions(snap.sessions).map(cardOf),
    ended: endedSessions(snap.sessions).slice(0, ENDED_SHOWN).map(cardOf),
  };
}

let lastSent = '';
/** After every change: the windows get the list again, if it's different. */
export function vscodeBroadcast(snap: Snapshot): void {
  if (!windows.size) return;
  const queue = sideQueue(snap);
  const json = JSON.stringify(queue);
  if (json === lastSent) return;
  lastSent = json;
  for (const w of windows.values()) w.say({ type: 'queue', queue });
}

// ---- the windows -------------------------------------------------------------
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string').slice(0, 50) : []);

function parseInfo(raw: string | null): WindowInfo {
  try {
    const info = JSON.parse(raw ?? '{}');
    return { folders: texts(info.folders), workspaceFile: typeof info.workspaceFile === 'string' ? info.workspaceFile : undefined, focused: info.focused === true };
  } catch {
    return { folders: [], focused: false };
  }
}

export function connectWindow(req: http.IncomingMessage, res: http.ServerResponse, url: URL, snap: Snapshot): void {
  const key = `window-${++lastKey}`;
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  const say = (message: ToExtension) => void res.write(`data: ${JSON.stringify(message)}\n\n`);
  windows.set(key, { key, ...parseInfo(url.searchParams.get('window')), say });
  say({ type: 'hello', windowKey: key, startScript: path.join(REPO_DIR, 'start-vs-stagent.cmd') });
  const queue = sideQueue(snap);
  lastSent = JSON.stringify(queue); // or a change back to an older list would look like no change
  say({ type: 'queue', queue });
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    windows.delete(key);
    for (const r of requests.values()) if (r.windowKey === key) r.answer(false);
  });
}

/** What a window tells about itself: in front or not, its folders changed, a request done. */
export function windowSays(body: Record<string, any>): boolean {
  const w = windows.get(String(body.windowKey ?? ''));
  if (!w) return false;
  if (typeof body.focused === 'boolean') w.focused = body.focused;
  if (Array.isArray(body.folders)) w.folders = texts(body.folders);
  const request = requests.get(String(body.request ?? ''));
  if (request?.windowKey === w.key) request.answer(body.worked === true);
  return true;
}

let lastRequest = 0;
function ask(w: VscodeWindow, what: { type: 'open'; sessionId: string } | { type: 'focus'; target: string }): Promise<boolean> {
  const request = `request-${++lastRequest}`;
  return new Promise((resolve) => {
    const answer = (worked: boolean) => (clearTimeout(timer), requests.delete(request), resolve(worked));
    const timer = setTimeout(() => answer(false), ANSWER_MS);
    requests.set(request, { windowKey: w.key, answer });
    w.say({ ...what, request });
  });
}

/** What brings a window to the front: its workspace file, or its only folder. An unsaved workspace has neither. */
const targetOf = (w: VscodeWindow): string | undefined => w.workspaceFile ?? (w.folders.length === 1 ? w.folders[0] : undefined);

/**
 * Go to a session through the windows that have the extension. `fromKey` = the window you clicked in; without it, the
 * one in front (the page inside VS Code). undefined = not possible this way.
 */
async function switchByWindow(session: SessionView, fromKey?: string): Promise<boolean | undefined> {
  const from = fromKey ? windows.get(fromKey) : [...windows.values()].find((w) => w.focused);
  const folder = windowFolderFor(session.cwd, [...windows.values()].map((w) => ({ pid: 0, folders: w.folders, edition: 'stable' as const })));
  const holders = [...windows.values()].filter((w) => folder && w.folders.includes(folder));
  const target = holders.find((w) => w === from) ?? holders[0];
  if (!from || !target) return undefined;
  if (target !== from) {
    const place = targetOf(target);
    if (!place || !(await ask(from, { type: 'focus', target: place }))) return undefined;
  }
  return ask(target, { type: 'open', sessionId: session.id });
}

/** Every jump: through the extension when it can, else the way that works without it (D-08). */
export async function goToSession(snap: Snapshot, sessionId: string, opts: { force?: boolean; prompt?: string; fromKey?: string } = {}): Promise<JumpResult> {
  const session = snap.sessions.find((s) => s.id === sessionId);
  // a prompt or a forced jump stays with the link: it knows how to fill the box, and what to do when a window hides
  if (session?.cwd && !opts.prompt?.trim() && !opts.force && (await switchByWindow(session, opts.fromKey))) {
    lookedAt(sessionId);
    return { ok: true, status: 'opened' };
  }
  return jump(sessionId, opts);
}
