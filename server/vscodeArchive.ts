import fs from 'node:fs';
import initSqlJs from 'sql.js';
import { stateDbPaths } from './vscode.ts';

// Spike S10: sessions you archived inside the Claude Code VSCode extension.
// The extension keeps them as `hiddenSessionIds` in VSCode's globalState → state.vscdb (SQLite).
// Stable and Insiders each have their own DB: the list is the union of both.
// READ-ONLY (D-38): we load a copy into memory and never write. Undocumented — fail soft.

const DBS = stateDbPaths();
const KEYS = ['Anthropic.claude-code', 'anthropic.claude-code'];
const MIN_INTERVAL = 30_000; // VSCode touches this file often; no need to re-read it every time

let SQL: Awaited<ReturnType<typeof initSqlJs>> | undefined;
const perDb = new Map<string, { mtime: number; ids: Set<string> }>(); // last good read of each DB
let ids = new Set<string>();
let lastRead = 0;

/** True once a list was really read — before that an empty set means "don't know", not "none". */
export const vscodeArchiveKnown = () => perDb.size > 0;

async function readDb(file: string): Promise<void> {
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (perDb.get(file)?.mtime === mtime) return;
    SQL ??= await initSqlJs();
    const db = new SQL.Database(fs.readFileSync(file));
    try {
      const rows = db.exec(`SELECT value FROM ItemTable WHERE key IN (${KEYS.map(() => '?').join(',')})`, KEYS);
      const raw = rows[0]?.values[0]?.[0];
      const hidden = typeof raw === 'string' ? JSON.parse(raw).hiddenSessionIds : undefined;
      perDb.set(file, { mtime, ids: new Set(Array.isArray(hidden) ? hidden.filter((x: unknown) => typeof x === 'string') : []) });
    } finally {
      db.close();
    }
  } catch {
    /* locked mid-write, format changed, this edition not installed… keep its last good list */
  }
}

export async function vscodeArchivedIds(): Promise<Set<string>> {
  const now = Date.now();
  if (now - lastRead < MIN_INTERVAL) return ids;
  lastRead = now;
  await Promise.all(DBS.map(readDb));
  ids = new Set([...perDb.values()].flatMap((d) => [...d.ids]));
  return ids;
}
