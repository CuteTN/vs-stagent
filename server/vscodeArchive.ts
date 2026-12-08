import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';

// Spike S10: sessions you archived inside the Claude Code VSCode extension.
// The extension keeps them as `hiddenSessionIds` in VSCode's globalState → state.vscdb (SQLite).
// READ-ONLY (D-38): we load a copy into memory and never write. Undocumented — fail soft.

const DB = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'Code', 'User', 'globalStorage', 'state.vscdb');
const KEYS = ['Anthropic.claude-code', 'anthropic.claude-code'];
const MIN_INTERVAL = 30_000; // VSCode touches this file often; no need to re-read it every time

let SQL: Awaited<ReturnType<typeof initSqlJs>> | undefined;
let ids = new Set<string>();
let lastRead = 0;
let lastMtime = -1;

/** True once the list was really read — before that an empty set means "don't know", not "none". */
export const vscodeArchiveKnown = () => lastMtime !== -1;

export async function vscodeArchivedIds(): Promise<Set<string>> {
  const now = Date.now();
  if (now - lastRead < MIN_INTERVAL) return ids;
  lastRead = now;
  try {
    const mtime = fs.statSync(DB).mtimeMs;
    if (mtime === lastMtime) return ids;
    SQL ??= await initSqlJs();
    const db = new SQL.Database(fs.readFileSync(DB));
    try {
      const rows = db.exec(`SELECT value FROM ItemTable WHERE key IN (${KEYS.map(() => '?').join(',')})`, KEYS);
      const raw = rows[0]?.values[0]?.[0];
      const hidden = typeof raw === 'string' ? JSON.parse(raw).hiddenSessionIds : undefined;
      ids = new Set(Array.isArray(hidden) ? hidden.filter((x: unknown) => typeof x === 'string') : []);
      lastMtime = mtime;
    } finally {
      db.close();
    }
  } catch {
    /* locked mid-write, format changed, VSCode not installed… keep the last good list */
  }
  return ids;
}
