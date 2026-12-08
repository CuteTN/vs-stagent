import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_DIR } from './paths.ts';

/** Move files / folders to the Windows Recycle Bin, so you can dig them out by hand (D-51, D-670). Missing ones are
 *  skipped. All in ONE PowerShell start: one each made a 🧨 clear of a few kinds take many seconds. */
export function recycle(...targets: string[]): Promise<void> {
  const list = targets.filter((t) => fs.existsSync(t));
  if (!list.length) return Promise.resolve();
  const script = path.join(REPO_DIR, 'server', 'recycle.ps1');
  return new Promise((resolve) =>
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Target', list.join('|')], { windowsHide: true, timeout: 60_000 }, () => resolve()),
  );
}
