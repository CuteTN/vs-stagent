import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { IDE_DIR, SESSIONS_DIR } from './paths.ts';
import { editionOf, type Edition } from './vscode.ts';

// Adapter: ~/.claude/sessions/<pid>.json (undocumented — fail soft) and ~/.claude/ide/<port>.lock

export interface LiveSession {
  pid: number;
  sessionId: string;
  cwd: string;
  status?: string; // 'idle' | 'busy'
  statusUpdatedAt?: number;
  startedAt?: number;
}

export interface IdeWindow {
  pid: number;
  folders: string[];
  edition: Edition; // Stable or Insiders, from the lock's ideName
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * pid → image name of every running process, read with tasklist (~0.7 s, so at most once per PROCESS_TTL).
 * Windows reuses pids: a Claude process that died leaves its sessions/<pid>.json behind, and once some other program
 * gets that pid the file looked live, so one session showed up twice and its animal flipped on every scan.
 * Undefined until the first read that works (never, when not on Windows): then only the pid check is left.
 * tasklist can take 40 s on a PC in a bad mood (seen 2027-01-01), and every look at the sessions comes through here: so
 * once we have a list, nobody waits for the next one, and the first one holds things up for 5 s at most (D-1198).
 */
let procNames: Map<number, string> | undefined;
let procAt = 0;
let procLoad: Promise<void> | undefined;
let firstList: Promise<void> | undefined; // there, or not worth waiting for any longer
const PROCESS_TTL = 3_000, FIRST_WAIT_MS = 5_000, GIVE_UP_MS = 90_000;

export function refreshProcesses(): Promise<void> {
  if (Date.now() - procAt < PROCESS_TTL) return Promise.resolve();
  procLoad ??= new Promise<void>((done) => {
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: GIVE_UP_MS, maxBuffer: 8 << 20 }, (err, out) => {
      // failed: the last list still knows most pids, better than forgetting them all
      if (!err) {
        const names = new Map<number, string>();
        for (const m of out.matchAll(/^"([^"]*)","(\d+)"/gm)) names.set(Number(m[2]), m[1].toLowerCase());
        if (names.size) procNames = names;
      }
      procAt = Date.now();
      procLoad = undefined;
      done();
    });
  });
  firstList ??= Promise.race([procLoad, new Promise<void>((resolve) => setTimeout(resolve, FIRST_WAIT_MS))]);
  return firstList;
}

/** alive AND the right program. A pid missing from the list started after it was read: the pid check decides. */
function aliveAs(pid: number, image: RegExp): boolean {
  const name = procNames?.get(pid);
  return (name === undefined || image.test(name)) && alive(pid); // the list can be old: still running?
}

const CLAUDE_EXE = /^claude(\.exe)?$/;
const VSCODE_EXE = /^code( - insiders)?(\.exe)?$/;

function readJsonFiles(dir: string, ext: string): unknown[] {
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(ext)); // skips the secret *.key files
  } catch {
    return [];
  }
  const out: unknown[] = [];
  for (const n of names) {
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
    } catch {
      /* half-written file — next scan picks it up */
    }
  }
  return out;
}

/** Call refreshProcesses() first. One entry per session: two files for one session (a stale one) keep the newest. */
export function readLiveSessions(): LiveSession[] {
  const newest = new Map<string, Record<string, any>>();
  for (const s of readJsonFiles(SESSIONS_DIR, '.json') as Record<string, any>[]) {
    if (s.entrypoint !== 'claude-vscode' || typeof s.sessionId !== 'string' || !aliveAs(s.pid, CLAUDE_EXE)) continue;
    const had = newest.get(s.sessionId);
    if (!had || (s.startedAt ?? 0) > (had.startedAt ?? 0)) newest.set(s.sessionId, s);
  }
  return [...newest.values()].map((s) => ({
      pid: s.pid,
      sessionId: s.sessionId,
      cwd: s.cwd,
      status: s.status,
      statusUpdatedAt: s.statusUpdatedAt,
      startedAt: s.startedAt,
    }));
}

export function readIdeWindows(): IdeWindow[] {
  return (readJsonFiles(IDE_DIR, '.lock') as Record<string, any>[])
    .filter((w) => Array.isArray(w.workspaceFolders) && aliveAs(w.pid, VSCODE_EXE))
    .map((w) => ({ pid: w.pid, folders: w.workspaceFolders, edition: editionOf(w.ideName) })); // authToken deliberately dropped
}

const norm = (p: string) => p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();

/** The open workspace folder that contains `cwd` (longest match), if any. */
export function windowFolderFor(cwd: string, windows: IdeWindow[]): string | undefined {
  const c = norm(cwd);
  let best: string | undefined;
  for (const w of windows)
    for (const f of w.folders) {
      const n = norm(f);
      if ((c === n || c.startsWith(n + '\\')) && (!best || n.length > norm(best).length)) best = f;
    }
  return best;
}
