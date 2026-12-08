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

export function readLiveSessions(): LiveSession[] {
  return (readJsonFiles(SESSIONS_DIR, '.json') as Record<string, any>[])
    .filter((s) => s.entrypoint === 'claude-vscode' && typeof s.sessionId === 'string' && alive(s.pid))
    .map((s) => ({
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
    .filter((w) => Array.isArray(w.workspaceFolders) && alive(w.pid))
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
