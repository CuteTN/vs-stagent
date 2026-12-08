import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IdeWindow } from './live.ts';

// VSCode comes in two editions that can sit side by side: Stable and Insiders. They differ in the CLI
// (`code` / `code-insiders`), the URI scheme (`vscode://` / `vscode-insiders://`: a URI only reaches the
// edition that owns its scheme) and the user-data folder (%APPDATA%\Code / %APPDATA%\Code - Insiders).
// Each window's ~/.claude/ide/*.lock names its edition in `ideName`, so a session's own window decides.

export type Edition = 'stable' | 'insiders';

interface EditionInfo {
  cli: string; // command name on PATH
  scheme: string; // URI scheme
  dataDir: string; // folder under %APPDATA%
  installDir: string; // folder under %LOCALAPPDATA%\Programs or %ProgramFiles%
}

export const EDITIONS: Record<Edition, EditionInfo> = {
  stable: { cli: 'code', scheme: 'vscode', dataDir: 'Code', installDir: 'Microsoft VS Code' },
  insiders: { cli: 'code-insiders', scheme: 'vscode-insiders', dataDir: 'Code - Insiders', installDir: 'Microsoft VS Code Insiders' },
};

/** "Visual Studio Code - Insiders" → insiders; anything else (incl. a missing name) → stable */
export const editionOf = (ideName: unknown): Edition => (typeof ideName === 'string' && /insiders/i.test(ideName) ? 'insiders' : 'stable');

const APPDATA = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming');

/** Each edition's globalStorage DB (where extensions keep their globalState). */
export const stateDbPaths = (): string[] =>
  (Object.values(EDITIONS) as EditionInfo[]).map((e) => path.join(APPDATA, e.dataDir, 'User', 'globalStorage', 'state.vscdb'));

const cliCache = new Map<Edition, { path: string | null; at: number }>();
const MISS_TTL = 60_000; // a miss is re-checked after a minute: you may install it while the server runs

/** Full path to the edition's CLI, or null when it isn't installed. Known install folders first:
 *  the server may have been started before VSCode was installed, with an older PATH. */
export function cliPath(e: Edition): string | null {
  const hit = cliCache.get(e);
  if (hit && (hit.path || Date.now() - hit.at < MISS_TTL)) return hit.path;
  const { cli, installDir } = EDITIONS[e];
  const roots = [path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)']];
  let found: string | null = null;
  for (const r of roots) {
    const p = r && path.join(r, installDir, 'bin', `${cli}.cmd`);
    if (p && fs.existsSync(p)) {
      found = p;
      break;
    }
  }
  if (!found) {
    try {
      const out = execFileSync('where.exe', [cli], { encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
      found = out.split(/\r?\n/).find((l) => l.trim())?.trim() ?? null;
    } catch {
      /* not on PATH */
    }
  }
  cliCache.set(e, { path: found, at: Date.now() });
  return found;
}

const norm = (p: string) => p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();

/** The edition to use for `folder`: the window that has it open (longest match), else the one any open
 *  window runs, else whichever is installed (Stable first). */
export function editionFor(folder: string | undefined, windows: IdeWindow[]): Edition {
  if (folder) {
    const c = norm(folder);
    let best: { len: number; edition: Edition } | undefined;
    for (const w of windows)
      for (const f of w.folders) {
        const n = norm(f);
        if ((c === n || c.startsWith(n + '\\')) && (!best || n.length > best.len)) best = { len: n.length, edition: w.edition };
      }
    if (best) return best.edition;
  }
  return defaultEdition(windows);
}

export function defaultEdition(windows: IdeWindow[]): Edition {
  if (windows.length) {
    const stable = windows.filter((w) => w.edition === 'stable').length;
    return stable >= windows.length - stable ? 'stable' : 'insiders';
  }
  if (cliPath('stable')) return 'stable';
  if (cliPath('insiders')) return 'insiders';
  return 'stable';
}

/** The CLI to run for an edition: its full path, else the bare name (lets PATH have the last word). */
export const cliFor = (e: Edition): string => cliPath(e) ?? EDITIONS[e].cli;
