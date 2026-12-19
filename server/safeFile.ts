import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.ts';

// 💾 Your data survives a crash (D-1112): a file is written next to the old one, then swapped in, so a killed server
// or a power cut leaves the old file or the new one, never half of one. state.json also keeps a few local copies.

const pause = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const LOCKED = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** Windows: an antivirus or a backup tool can hold a file for a moment → try again for about a second */
function whileLocked<Result>(run: () => Result): Result {
  for (let attempt = 1; ; attempt++) {
    try {
      return run();
    } catch (e) {
      if (attempt >= 20 || !LOCKED.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
      pause(50);
    }
  }
}

export function writeFileSafely(file: string, text: string, mode?: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  const handle = whileLocked(() => fs.openSync(temp, 'w', mode));
  try {
    fs.writeFileSync(handle, text);
    fs.fsyncSync(handle); // on the disk before the swap, or a power cut can leave a file of zeros
  } finally {
    fs.closeSync(handle);
  }
  whileLocked(() => fs.renameSync(temp, file));
}

// ---- state.json's copies ------------------------------------------------------------------------------------------

export const STATE_FILE = path.join(DATA_DIR, 'state.json');
export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_EVERY_MS = 3600_000;
const KEEP_NEWEST = 6; // about the last 6 hours of use…
const KEEP_DAYS = 7; // …then the last copy of each of the last 7 days you used it

const stamp = (at: number) => new Date(at).toISOString().slice(0, 19).replaceAll(':', '-');
const BACKUP_NAME = /^state-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)\.json$/;

export interface Backup {
  file: string;
  at: number;
}

/** newest first */
export function listBackups(): Backup[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(BACKUP_DIR);
  } catch {
    /* none yet */
  }
  return names
    .flatMap((name) => {
      const m = name.match(BACKUP_NAME);
      return m ? [{ file: path.join(BACKUP_DIR, name), at: Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) }] : [];
    })
    .sort((a, b) => b.at - a.at);
}

/** the copies to delete: all but the newest few and the last one of each recent day */
export function backupsToDrop(backups: Backup[]): Backup[] {
  const keep = new Set(backups.slice(0, KEEP_NEWEST));
  const days = new Set<string>();
  for (const b of backups) {
    const day = new Date(b.at).toDateString();
    if (days.has(day) || days.size >= KEEP_DAYS) continue;
    days.add(day);
    keep.add(b);
  }
  return backups.filter((b) => !keep.has(b));
}

/** At most once an hour, before a save: copy the state.json that's there (it was read or written whole). */
export function backupIfDue(now = Date.now()): void {
  try {
    if (listBackups().some((b) => Math.abs(now - b.at) < BACKUP_EVERY_MS)) return;
    if (!fs.existsSync(STATE_FILE)) return;
    writeFileSafely(path.join(BACKUP_DIR, `state-${stamp(now)}.json`), fs.readFileSync(STATE_FILE, 'utf8'));
    for (const old of backupsToDrop(listBackups())) fs.unlinkSync(old.file);
  } catch (e) {
    console.error('💾 could not back up state.json:', e); // never in the way of the save itself
  }
}

/** For 🧨 Clear data: every other file that still holds what state.json held, ready for the Recycle Bin. The backup
 *  folder is renamed first, so a save meanwhile starts a new one instead of writing into what's being thrown away. */
export function setAsideCopies(): string[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(DATA_DIR);
  } catch {
    /* no data folder */
  }
  let backups = BACKUP_DIR;
  try {
    const aside = `${BACKUP_DIR}-cleared-${stamp(Date.now())}`;
    fs.renameSync(BACKUP_DIR, aside);
    backups = aside;
  } catch {
    /* none yet, or open in another program: the bin gets a try at the folder itself */
  }
  return [backups, ...names.filter((name) => name.startsWith('state-broken-')).map((name) => path.join(DATA_DIR, name))];
}

/** what happened when state.json couldn't be read → the page says so until you click [Got it] */
export interface Recovered {
  at: number;
  backupAt?: number; // the copy used; none = there was none, so it started empty
  brokenFile?: string; // the unreadable file, kept; none = state.json was missing
}

const parseObject = (text: string): Record<string, unknown> => {
  const value = JSON.parse(text.replace(/^\uFEFF/, '')); // some editors add a byte-order mark
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not a state file');
  return value;
};

/**
 * Read state.json; broken or missing → the newest copy that reads. `prepare` brings an older file up to date.
 * Nothing at all on disk = undefined (a new install). A file that can't be opened, or that reads fine but that
 * `prepare` chokes on (a bug of ours), throws: better not to start than to save an empty state over your data.
 */
export function readState<State>(prepare: (disk: any) => State): { state?: State; recovered?: Recovered } {
  let text: string | undefined;
  try {
    text = whileLocked(() => fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  if (text !== undefined) {
    let disk: Record<string, unknown> | undefined;
    try {
      disk = parseObject(text);
    } catch (e) {
      console.error('💾 state.json is broken:', (e as Error).message);
    }
    if (disk) return { state: prepare(disk) };
  }

  const recovered: Recovered = { at: Date.now() };
  if (text !== undefined) {
    recovered.brokenFile = path.join(DATA_DIR, `state-broken-${stamp(recovered.at)}.json`);
    whileLocked(() => fs.renameSync(STATE_FILE, recovered.brokenFile!));
  }
  for (const backup of listBackups()) {
    let disk: Record<string, unknown>;
    try {
      disk = parseObject(fs.readFileSync(backup.file, 'utf8'));
    } catch {
      continue;
    }
    console.error(`💾 recovered from ${backup.file}`);
    return { state: prepare(disk), recovered: { ...recovered, backupAt: backup.at } };
  }
  return text === undefined ? {} : { recovered };
}
