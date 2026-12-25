import { execFile } from 'node:child_process';
import path from 'node:path';
import type { JumpResult } from '../shared/types.ts';
import { windowFolderFor } from './live.ts';
import { REPO_DIR } from './paths.ts';
import { meta, saveState } from './state.ts';
import { getSnapshot, getWindows } from './store.ts';
import { cliFor, editionFor, EDITIONS } from './vscode.ts';

const SCRIPT = path.join(REPO_DIR, 'server', 'focus-and-open.ps1');
const UUID = /^[0-9a-f-]{36}$/i;

/** you're looking at it now → "done" becomes seen */
export function lookedAt(sessionId: string): void {
  meta(sessionId).lastLookedAt = Date.now();
  saveState();
}

/** Focus the session's window, then reveal/resume its tab. `prompt` pre-fills the input box (you press Enter). */
export function jump(sessionId: string, opts: { force?: boolean; prompt?: string } = {}): Promise<JumpResult> {
  const session = getSnapshot().sessions.find((s) => s.id === sessionId);
  if (!UUID.test(sessionId) || !session?.cwd) {
    return Promise.resolve({ ok: false, status: 'error', message: 'Unknown session' });
  }
  // focus the workspace folder that holds the session (its cwd may be a subfolder),
  // in the VSCode edition (Stable / Insiders) whose window has it open
  const windows = getWindows();
  const folder = windowFolderFor(session.cwd, windows) ?? session.cwd;
  const edition = editionFor(folder, windows);
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Folder', folder, '-SessionId', sessionId, '-Cli', cliFor(edition), '-Scheme', EDITIONS[edition].scheme];
  if (opts.force) args.push('-Force');
  if (opts.prompt?.trim()) args.push('-Prompt', opts.prompt.trim().slice(0, 4000));

  return new Promise((resolve) => {
    execFile('powershell.exe', args, { timeout: 20_000, windowsHide: true }, (err, stdout, stderr) => {
      const out = stdout.trim().split(/\s+/).pop();
      if (out === 'opened') {
        lookedAt(sessionId);
        resolve({ ok: true, status: 'opened' });
      } else if (out === 'window-not-confirmed')
        resolve({ ok: false, status: 'window-not-confirmed', message: `Couldn't confirm the "${path.basename(folder)}" window came to the front.` });
      else resolve({ ok: false, status: 'error', message: (stderr || err?.message || 'jump failed').trim().slice(0, 300) });
    });
  });
}
