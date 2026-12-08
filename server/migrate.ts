import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, LAZER_HOME, OLD_DATA_DIR, OLD_LAZER_HOME, PROJECTS_DIR, REPO_DIR, projectSlug } from './paths.ts';

// D-198, once: your data moves out of the app folder into %LOCALAPPDATA%\VS-Stagent (and Lazer's folder with it).
// Imported FIRST by server/index.ts, so it runs before state.ts reads state.json. Copy, check, then the old copy
// goes to the Recycle Bin (recoverable), never a hard delete. Never overwrites anything already at the new place.

function recycle(target: string): void {
  try {
    const script = path.join(REPO_DIR, 'server', 'recycle.ps1');
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Target', target], { windowsHide: true, timeout: 30_000 });
  } catch {
    console.warn(`[migrate] couldn't move ${target} to the Recycle Bin; it's still there, delete it yourself`);
  }
}

function move(from: string, to: string, what: string, skip: string[] = []): boolean {
  if (!fs.existsSync(from) || fs.existsSync(to)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, filter: (src) => !skip.includes(path.basename(src)) }); // C: ↔ D: → no rename
  console.log(`[migrate] ${what}: ${from} → ${to}`);
  recycle(from);
  return true;
}

function migrate(): void {
  if (process.env.VS_STAGENT_DATA) return; // you chose a place yourself: nothing to move
  try {
    // your data: only when the new place has no state yet
    if (fs.existsSync(path.join(OLD_DATA_DIR, 'state.json')) && !fs.existsSync(path.join(DATA_DIR, 'state.json'))) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      for (const f of fs.readdirSync(OLD_DATA_DIR)) {
        if (f === 'server.pid') continue;
        const to = path.join(DATA_DIR, f);
        if (!fs.existsSync(to)) fs.cpSync(path.join(OLD_DATA_DIR, f), to, { recursive: true });
      }
      if (!fs.existsSync(path.join(DATA_DIR, 'state.json'))) throw new Error('copy check failed');
      console.log(`[migrate] your data: ${OLD_DATA_DIR} → ${DATA_DIR}`);
      recycle(OLD_DATA_DIR);
    }
    // 👽 Lazer's folder + its chats and memory (Claude keys them by folder, so they move to the new folder's name)
    if (move(OLD_LAZER_HOME, LAZER_HOME, "Lazer's folder")) {
      move(path.join(PROJECTS_DIR, projectSlug(OLD_LAZER_HOME)), path.join(PROJECTS_DIR, projectSlug(LAZER_HOME)), "Lazer's chats + memory");
      try {
        fs.rmdirSync(path.dirname(OLD_LAZER_HOME)); // ~/vs-stagent, only if it's now empty
      } catch {
        /* not empty: leave it */
      }
    }
  } catch (e) {
    console.error(`[migrate] stopped: ${(e as Error).message}. Your old data is untouched in ${OLD_DATA_DIR}`);
  }
}

migrate();
