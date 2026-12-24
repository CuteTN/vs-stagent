import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Snapshot } from '../shared/types.ts';
import { changedFiles, changesOf, type Edit } from './changedFiles.ts';
import { holdsPrivateKey, isWithin, locate, rootRefused, type Refusal } from './fileDoor.ts';
import { findByName } from './findFiles.ts';
import { parseLocal } from './open.ts';
import { LAZER_HOME } from './paths.ts';

// 📱 📄 Files on the phone (Phase 33c, D-1152…D-1158): a folder's list, a stretch of lines, a piece of a picture or a video.
// Nothing is downloaded: each answer is the part that's on the screen, and the phone may not keep it (`no-store`).
// What may be seen at all is decided in server/fileDoor.ts.

export const LAZER_ROOT = 'lazer';
const MAX_ENTRIES = 1_000;
const MAX_FOUND = 100;
const MAX_TEXT_BYTES = 10_000_000;
const LINES_AT_ONCE = 500;
const MAX_LINE = 5_000; // a minified file is one line of a megabyte
const MAX_IMAGE_BYTES = 40_000_000; // <img> asks for the whole file
const PIECE_BYTES = 2_000_000;

export interface FileEntry {
  name: string;
  folder: boolean;
  size?: number;
  changedAt?: number;
  shut?: 'secret' | 'outside'; // you see its name, it doesn't open
}
type Failed = { ok: false; why: Refusal | 'folder' | 'not-text' | 'too-big' | 'home' | 'many'; message: string };
export type FolderList = { ok: true; folder: string; entries: FileEntry[]; more: boolean };
export type TextPart = { ok: true; name: string; project: string; size: number; version: string; from: number; total: number; lines: string[]; cut: number[] };

const MESSAGE: Record<Failed['why'], string> = {
  gone: 'That file isn’t there.',
  outside: 'That’s outside this project, so it stays on the PC.',
  secret: 'It may hold passwords or keys, so it stays on the PC.',
  home: 'This session is open in your whole user folder or drive, so its files stay on the PC.',
  folder: 'That’s a folder.',
  'not-text': 'This isn’t a text file.',
  'too-big': 'It’s too big to show here.',
  many: 'More than one file has that name.',
};
const failed = (why: Failed['why']): Failed => ({ ok: false, why, message: MESSAGE[why] });

/** the folder behind a session in your list, or 👽 Lazer's (D-1153) */
function rootOf(snap: Snapshot, root: string): string | Failed {
  if (root === LAZER_ROOT) return LAZER_HOME;
  const session = snap.sessions.find((s) => s.id === root && !s.archived);
  if (!session?.cwd) return failed('gone');
  return rootRefused(session.cwd) ? failed('home') : session.cwd;
}

async function find(snap: Snapshot, root: string, wanted: string) {
  const folder = rootOf(snap, root);
  if (typeof folder !== 'string') return folder;
  const located = await locate(folder, wanted);
  return 'refused' in located ? failed(located.refused) : { ok: true as const, root: folder, ...located };
}

export type Named = { ok: true; root: string; path: string; folder: boolean; line?: number; lastLine?: number };

/**
 * A file name in a reply (`server/a.ts:42`, `c:\x\a.ts`, `file:///…`) → which session's folder it's in, and where. A full
 * path may be in another session's folder: 👽 Lazer names files of any project. The first folder that has it wins, `root`'s own first.
 */
export async function findNamed(snap: Snapshot, root: string, name: string): Promise<Named | Failed> {
  const own = rootOf(snap, root);
  if (typeof own !== 'string') return own;
  const { file, line, lastLine } = parseLocal(name);
  if (!file || file.length > 2_000) return failed('gone');
  const full = path.resolve(own, file);
  let failure = failed('outside');
  for (const candidate of [root, ...snap.sessions.map((s) => s.id), LAZER_ROOT]) {
    const folder = rootOf(snap, candidate);
    if (typeof folder !== 'string' || !isWithin(path.resolve(folder), full)) continue;
    const wanted = path.relative(path.resolve(folder), full);
    const located = await locate(folder, wanted);
    if (!('refused' in located)) return { ok: true, root: candidate, path: located.relative, folder: located.stats.isDirectory(), ...(line ? { line } : {}), ...(lastLine ? { lastLine } : {}) };
    failure = failed(located.refused);
  }
  // `SessionPage.tsx`, without its folder: the one file whose path ends like that
  if (failure.why === 'gone' && !path.isAbsolute(file)) {
    const ending = `/${path.normalize(file).split(path.sep).join('/')}`.toLowerCase();
    const same = (await findByName(own, file, MAX_FOUND)).files.filter((found) => `/${found}`.toLowerCase().endsWith(ending));
    if (same.length > 1) return failed('many');
    if (same.length && !('refused' in (await locate(own, same[0])))) return { ok: true, root, path: same[0], folder: false, ...(line ? { line } : {}), ...(lastLine ? { lastLine } : {}) };
  }
  return failure;
}

export type ChangedList = { ok: true; files: { path: string; at?: number; uncommitted?: boolean; shut?: 'secret' | 'outside'; deleted?: true }[] };

/** what changed in a session's folder */
export async function listChanged(snap: Snapshot, root: string, transcript: string | undefined): Promise<ChangedList | Failed> {
  const folder = rootOf(snap, root);
  if (typeof folder !== 'string') return folder;
  const files = await Promise.all(
    (await changedFiles(folder, transcript)).map(async ({ path: full, ...rest }) => {
      if (!isWithin(path.resolve(folder), full)) return undefined; // Claude also writes elsewhere, like its own memory
      const relative = path.relative(path.resolve(folder), full);
      const located = await locate(folder, relative);
      const refused = 'refused' in located ? located.refused : undefined;
      if (refused === 'gone' && !rest.uncommitted) return undefined; // written, and gone again since
      if (!('refused' in located)) rest.at = Math.round(located.stats.mtimeMs); // a command may have changed it after Claude's own tools
      return { path: relative.split(path.sep).join('/'), ...rest, ...(refused === 'gone' ? { deleted: true as const } : refused ? { shut: refused } : {}) };
    }),
  );
  return { ok: true, files: files.filter((file) => !!file).sort((left, right) => (right.at ?? 0) - (left.at ?? 0)) };
}

export type FoundList = { ok: true; files: { path: string; shut?: 'secret' | 'outside' }[]; more: boolean };

/** 🔎 by name, in the whole project */
export async function searchFiles(snap: Snapshot, root: string, typed: string): Promise<FoundList | Failed> {
  const folder = rootOf(snap, root);
  if (typeof folder !== 'string') return folder;
  const { files, more } = await findByName(folder, typed.slice(0, 200), MAX_FOUND);
  const checked = await Promise.all(
    files.map(async (file) => {
      const located = await locate(folder, file);
      return !('refused' in located) ? { path: file } : located.refused === 'gone' ? undefined : { path: file, shut: located.refused };
    }),
  );
  return { ok: true, files: checked.filter((file) => !!file), more };
}

export type Changes = { ok: true; since: 'commit' | 'session'; edits: Edit[] };

/** 🟩🟥 what changed in one file */
export async function readChanges(snap: Snapshot, root: string, wanted: string, transcript: string | undefined): Promise<Changes | Failed> {
  const found = await find(snap, root, wanted);
  if (!found.ok) return found;
  if (!found.stats.isFile()) return failed('folder');
  if (found.stats.size > MAX_TEXT_BYTES) return failed('too-big');
  const content = async () => decode(await fs.promises.readFile(found.real).catch(() => Buffer.alloc(0)));
  const now = await content();
  if (now === undefined) return failed('not-text');
  const changes = await changesOf(found.root, path.join(path.resolve(found.root), found.relative), async () => now, transcript);
  // a key that was there before the change counts too
  if (holdsPrivateKey(now) || changes.edits.some((edit) => edit.hunks.some((hunk) => hunk.lines.some((line) => holdsPrivateKey(line))))) return failed('secret');
  return { ok: true, ...changes };
}

export async function listFolder(snap: Snapshot, root: string, wanted: string): Promise<FolderList | Failed> {
  const found = await find(snap, root, wanted);
  if (!found.ok) return found;
  if (!found.stats.isDirectory()) return failed('gone');
  const all = await fs.promises.readdir(found.real, { withFileTypes: true }).catch(() => undefined);
  if (!all) return failed('gone');
  const folders = (entry: fs.Dirent) => (entry.isDirectory() ? 0 : 1);
  all.sort((left, right) => folders(left) - folders(right) || left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' }));
  const entries = await Promise.all(
    all.slice(0, MAX_ENTRIES).map(async (entry): Promise<FileEntry | undefined> => {
      const inside = await locate(found.root, `${found.relative}/${entry.name}`);
      if (!('refused' in inside)) {
        const folder = inside.stats.isDirectory();
        return { name: entry.name, folder, ...(folder ? {} : { size: inside.stats.size }), changedAt: Math.round(inside.stats.mtimeMs) };
      }
      return inside.refused === 'gone' ? undefined : { name: entry.name, folder: entry.isDirectory(), shut: inside.refused };
    }),
  );
  return { ok: true, folder: found.relative, entries: entries.filter((entry) => !!entry), more: all.length > MAX_ENTRIES };
}

/** UTF-8, or UTF-16 when the file says so; undefined = not text */
function decode(bytes: Buffer): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return bytes.subarray(0, 8_000).includes(0) ? undefined : new TextDecoder().decode(bytes);
}

/** up to 500 lines, from line `from` (the first is 1). `version` changes when the file does: the phone starts over */
export async function readLines(snap: Snapshot, root: string, wanted: string, from: number): Promise<TextPart | Failed> {
  const found = await find(snap, root, wanted);
  if (!found.ok) return found;
  if (found.stats.isDirectory()) return failed('folder');
  if (!found.stats.isFile()) return failed('gone');
  if (found.stats.size > MAX_TEXT_BYTES) return failed('too-big');
  const bytes = await fs.promises.readFile(found.real).catch(() => undefined);
  if (!bytes) return failed('gone');
  const text = decode(bytes);
  if (text === undefined) return failed('not-text');
  if (holdsPrivateKey(text)) return failed('secret');
  const all = text.split(/\r\n|\n|\r/);
  if (all.length > 1 && all.at(-1) === '') all.pop(); // the last line break ends a line, it doesn't start one
  const first = Number.isSafeInteger(from) && from > 0 ? from : 1;
  const lines = all.slice(first - 1, first - 1 + LINES_AT_ONCE);
  return {
    ok: true,
    name: path.basename(found.real),
    project: path.basename(found.root),
    size: found.stats.size,
    version: `${Math.round(found.stats.mtimeMs)}-${found.stats.size}`,
    from: first,
    total: all.length,
    lines: lines.map((line) => line.slice(0, MAX_LINE)),
    cut: lines.flatMap((line, index) => (line.length > MAX_LINE ? [first + index] : [])),
  };
}

// ---- pictures, video, music, PDF --------------------------------------------------------------------------------------

const MEDIA: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.ogv': 'video/ogg', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
};

/** `Range: bytes=…` → the piece to send, at most 2 MB; the player asks again for the next one */
export function pieceOf(range: string, size: number): { start: number; end: number } | undefined {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!asked || (!asked[1] && !asked[2])) return undefined;
  const start = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]));
  const last = asked[1] && asked[2] ? Number(asked[2]) : size - 1;
  const end = Math.min(last, size - 1, start + PIECE_BYTES - 1);
  return start < size && start <= end ? { start, end } : undefined;
}

export async function sendMedia(req: http.IncomingMessage, res: http.ServerResponse, snap: Snapshot, root: string, wanted: string): Promise<void> {
  const refuse = (status: number, message: string, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify({ ok: false, message }));
  };
  const found = await find(snap, root, wanted);
  if (!found.ok) return refuse(400, found.message);
  // by the real file's name: a link called photo.png doesn't turn something else into a picture
  const type = MEDIA[path.extname(found.real).toLowerCase()];
  if (!type || !found.stats.isFile()) return refuse(400, 'This can’t be shown here.');
  const size = found.stats.size;
  const headers = {
    'content-type': type,
    'cache-control': 'no-store',
    'accept-ranges': 'bytes',
    // the file is on the phone app's own address: opened by itself, an SVG with a script in it must not run as the app
    'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin',
  };
  const range = req.headers.range;
  let piece: { start: number; end: number } | undefined;
  if (range) {
    piece = pieceOf(range, size);
    if (!piece) return refuse(416, 'Nothing there.', { 'content-range': `bytes */${size}` });
  } else if (!type.startsWith('image/')) return refuse(400, 'Only piece by piece.');
  else if (size > MAX_IMAGE_BYTES) return refuse(400, MESSAGE['too-big']);

  const file = await fs.promises.open(found.real).catch(() => undefined);
  if (!file) return refuse(400, MESSAGE.gone);
  if (piece) res.writeHead(206, { ...headers, 'content-length': String(piece.end - piece.start + 1), 'content-range': `bytes ${piece.start}-${piece.end}/${size}` });
  else res.writeHead(200, { ...headers, 'content-length': String(size) });
  if (!piece && !size) return void (await file.close(), res.end());
  // the phone skips on, or the file got shorter meanwhile: that line just ends
  await pipeline(file.createReadStream(piece ?? { start: 0, end: size - 1 }), res).catch(() => res.destroy());
}
