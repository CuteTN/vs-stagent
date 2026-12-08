import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { JumpTarget } from '../shared/types.ts';
import { readIdeWindows } from './live.ts';
import { DATA_DIR, REPO_DIR } from './paths.ts';
import { cliFor, editionFor } from './vscode.ts';

// Open a task's jump target (D-66). Everything goes through Start-Process (ShellExecute) with the target
// as a PARAMETER — never as code. Apps only from YOUR list (apps.json in your data folder); Lazer can pick, not add.

const SCRIPT = path.join(REPO_DIR, 'server', 'open.ps1');
const APPS_FILE = path.join(DATA_DIR, 'apps.json');

interface AppEntry {
  exe?: string;
  args?: string[];
  uri?: string;
}

// Starts EMPTY (D-170): your own apps don't ship as defaults. Example entries for apps.json (in your data folder, %LOCALAPPDATA%\VS-Stagent):
//   "Outlook": { "exe": "outlook.exe" }, "Teams": { "uri": "msteams:" }, "Outlook · Inbox": { "exe": "outlook.exe", "args": ["/select", "outlook:Inbox"] }
const DEFAULT_APPS: Record<string, AppEntry> = {};

export function apps(): Record<string, AppEntry> {
  try {
    return JSON.parse(fs.readFileSync(APPS_FILE, 'utf8'));
  } catch {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(APPS_FILE, JSON.stringify(DEFAULT_APPS, null, 2)); // edit this file to add your own
    return DEFAULT_APPS;
  }
}

function startProcess(target: string, args: string[] = []): Promise<{ ok: boolean; message?: string }> {
  const ps = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Target', target];
  if (args.length) ps.push('-ArgsJson', JSON.stringify(args));
  return new Promise((resolve) => {
    execFile('powershell.exe', ps, { timeout: 15_000, windowsHide: true }, (err, _out, stderr) =>
      resolve(err ? { ok: false, message: (stderr || err.message).trim().slice(0, 200) } : { ok: true }),
    );
  });
}

export async function openTarget(t: JumpTarget): Promise<{ ok: boolean; message?: string }> {
  switch (t.kind) {
    case 'url':
      if (!/^(https?:\/\/|mailto:)/i.test(t.url)) return { ok: false, message: 'Only https:// and mailto: links' };
      return startProcess(t.url);
    case 'path':
      if (!fs.existsSync(t.path)) return { ok: false, message: `Not found: ${t.path}` };
      return startProcess(t.path);
    case 'vscode':
      if (!fs.existsSync(t.path)) return { ok: false, message: `Not found: ${t.path}` };
      // the edition (Stable / Insiders) that already has it open, else the one you use
      return startProcess(cliFor(editionFor(t.path, readIdeWindows())), [t.path]);
    case 'app': {
      const a = apps()[t.app];
      if (!a) return { ok: false, message: `"${t.app}" isn't in your app list (apps.json in your data folder)` };
      if (a.uri) return startProcess(a.uri);
      if (a.exe) return startProcess(a.exe, a.args ?? []);
      return { ok: false, message: `"${t.app}" has no exe or uri` };
    }
    case 'lazer':
      return { ok: false, message: '👽 Lazer lands in Phase 5 — this one will run there.' };
  }
}
