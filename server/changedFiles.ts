import path from 'node:path';
import { followTranscripts } from './followTranscript.ts';
import { diffWithCommit, uncommittedIn } from './gitFiles.ts';

// 📱 📄 What changed in a session's folder (Phase 33d, 33f): what Claude wrote with its own file tools in this session, from the
// transcript, plus what isn't committed yet, from git (Claude also changes files with commands, which only git sees).

export interface ChangedFile {
  path: string; // the full path
  at?: number; // when Claude last wrote it, with its file tools
  uncommitted?: boolean;
}
/** one stretch of a diff; each line starts with ' ', '+' or '-' */
export interface Hunk {
  oldStart: number;
  newStart: number;
  lines: string[];
}
export interface Edit {
  at: number;
  hunks: Hunk[];
}

const WRITES = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const MAX_FILES = 200;
const EDITS_PER_FILE = 20;
const MAX_LINES = 2_000; // of one diff

interface Written {
  asked: Map<string, string>; // tool call → its file, until the answer says it worked
  done: Map<string, { path: string; at: number; edits: Edit[] }>; // by lower-case path
}

const newFile = (text: string): Hunk[] => (text ? [{ oldStart: 0, newStart: 1, lines: text.replace(/\r?\n$/, '').split(/\r?\n/).slice(0, MAX_LINES).map((line) => `+${line}`) }] : []);

/** Claude Code writes the diff next to each of its edits */
function hunksOf(result: any): Hunk[] {
  if (result?.type === 'create') return typeof result.content === 'string' ? newFile(result.content) : [];
  if (!Array.isArray(result?.structuredPatch)) return [];
  let left = MAX_LINES;
  return result.structuredPatch.flatMap((hunk: any) => {
    if (left <= 0 || !Array.isArray(hunk?.lines)) return [];
    const lines = hunk.lines.filter((line: unknown) => typeof line === 'string').slice(0, left);
    left -= lines.length;
    return [{ oldStart: Number(hunk.oldStart) || 0, newStart: Number(hunk.newStart) || 0, lines }];
  });
}

const writtenIn = followTranscripts<Written>(
  () => ({ asked: new Map(), done: new Map() }),
  (written, line) => {
    const asks = line.includes('_path"') && line.includes('"tool_use"');
    if (!asks && !(written.asked.size && line.includes('"tool_result"'))) return;
    let entry: any;
    try {
      entry = JSON.parse(line);
    } catch {
      return;
    }
    if (!Array.isArray(entry.message?.content)) return;
    for (const part of entry.message.content) {
      if (entry.type === 'assistant' && part?.type === 'tool_use' && WRITES.has(part.name)) {
        const file = part.input?.file_path ?? part.input?.notebook_path;
        if (typeof file === 'string' && path.isAbsolute(file)) written.asked.set(part.id, path.normalize(file));
      } else if (entry.type === 'user' && part?.type === 'tool_result') {
        const file = written.asked.get(part.tool_use_id);
        written.asked.delete(part.tool_use_id);
        if (!file || part.is_error) continue;
        const at = Date.parse(entry.timestamp) || 0;
        const hunks = hunksOf(entry.toolUseResult);
        const edits = [...(written.done.get(file.toLowerCase())?.edits ?? []), ...(hunks.length ? [{ at, hunks }] : [])].slice(-EDITS_PER_FILE);
        written.done.set(file.toLowerCase(), { path: file, at, edits });
      }
    }
  },
);

/** what isn't committed first */
export async function changedFiles(folder: string, transcript: string | undefined): Promise<ChangedFile[]> {
  const [written, uncommitted] = await Promise.all([transcript ? writtenIn(transcript) : undefined, uncommittedIn(folder)]);
  const files = new Map<string, ChangedFile>([...(written?.done ?? [])].map(([key, file]) => [key, { path: file.path, at: file.at }]));
  for (const { path: file } of uncommitted) {
    const key = file.toLowerCase();
    files.set(key, { ...(files.get(key) ?? { path: file }), uncommitted: true });
  }
  return [...files.values()].sort((left, right) => Number(!!right.uncommitted) - Number(!!left.uncommitted) || (right.at ?? 0) - (left.at ?? 0)).slice(0, MAX_FILES);
}

/** `git diff`'s own text → its hunks */
export function parseDiff(text: string): Hunk[] {
  const hunks: Hunk[] = [];
  let left = MAX_LINES;
  for (const line of text.split('\n')) {
    const start = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (start) hunks.push({ oldStart: Number(start[1]), newStart: Number(start[2]), lines: [] });
    else if (hunks.length && /^[ +-]/.test(line) && left-- > 0) hunks.at(-1)!.lines.push(line.replace(/\r$/, ''));
  }
  return hunks.filter((hunk) => hunk.lines.length);
}

/** what's not committed yet; else Claude's own edits in this session, the newest first */
export async function changesOf(folder: string, file: string, content: () => Promise<string | undefined>, transcript: string | undefined): Promise<{ since: 'commit' | 'session'; edits: Edit[] }> {
  const waiting = (await uncommittedIn(folder)).find((changed) => changed.path.toLowerCase() === file.toLowerCase());
  if (waiting) {
    const diff = waiting.isNew ? undefined : await diffWithCommit(file);
    const hunks = diff === undefined ? newFile((await content()) ?? '') : parseDiff(diff);
    if (hunks.length) return { since: 'commit', edits: [{ at: 0, hunks }] };
  }
  const written = transcript ? (await writtenIn(transcript)).done.get(file.toLowerCase()) : undefined;
  return { since: 'session', edits: [...(written?.edits ?? [])].reverse() };
}
