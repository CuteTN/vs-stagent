import fs from 'node:fs';
import path from 'node:path';
import { PROJECTS_DIR } from './paths.ts';

// Adapter: ~/.claude/projects/<slug>/<sessionId>.jsonl (undocumented — fail soft).
// Reads only the head (entrypoint, cwd) and the tail (title, last prompt, times). Cached by mtime+size.

export interface TranscriptInfo {
  sessionId: string;
  file: string;
  firstUserAt?: number; // your first prompt (ledger start)
  cwd?: string;
  title?: string; // the name VSCode shows: your custom title (Rename / 🦊 face) beats Claude's auto title
  customTitle?: string;
  aiTitle?: string;
  lastPrompt?: string;
  lastUserAt?: number;
  lastActivityAt?: number;
  gitBranch?: string;
  /** background jobs Claude started (Bash run_in_background…) with no "finished" notification yet: id → started at */
  bgJobs?: Record<string, number>;
  /** 🌀 spinning (D-639), from the tail only: failed tool calls (key = same call or same error), last file change, tokens per reply */
  spin?: SpinTrace;
}

export interface SpinTrace {
  fails: { at: number; call: string; err: string }[]; // newest last, last 60
  fileAt?: number; // last successful Edit / Write / MultiEdit / NotebookEdit
  tokens: { at: number; tok: number }[]; // one per assistant message (deduped by message id), newest last, last 400
}

const FILE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

const HEAD = 64 * 1024;
const TAIL = 512 * 1024;
const cache = new Map<string, { key: string; info: TranscriptInfo | null }>();

async function readSlice(file: string, start: number, length: number): Promise<string> {
  const fh = await fs.promises.open(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, start);
    return buf.subarray(0, bytesRead).toString('utf8');
  } finally {
    await fh.close();
  }
}

function parseLines(text: string, dropFirst: boolean): any[] {
  const lines = text.split('\n');
  if (dropFirst) lines.shift(); // probably cut in half
  const out: any[] = [];
  for (const l of lines) {
    if (!l.trim()) continue;
    try {
      out.push(JSON.parse(l));
    } catch {
      /* partial line at a slice edge */
    }
  }
  return out;
}

function promptText(msg: any): string | undefined {
  const c = msg?.message?.content;
  // VSCode sends what you have open/selected as its own text parts (<ide_opened_file>…) before your words: join them all, then clean
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p: any) => p?.type === 'text').map((p: any) => p.text).join(' ') : undefined;
  return text ? oneLine(text) || undefined : undefined;
}

/** Your words only: drops the context VSCode / Claude wrap around a prompt (<ide_opened_file>, <ide_selection>, <system-reminder>…). */
export const cleanPrompt = (s: string) => s.replace(/<(ide_[a-z_]+|system-reminder)>[\s\S]*?<\/\1>/g, ' ');
const oneLine = (s: string) => cleanPrompt(s).replace(/\s+/g, ' ').trim().slice(0, 240);
const time = (t: unknown) => (typeof t === 'string' ? Date.parse(t) || undefined : undefined);

async function readInfo(file: string, size: number): Promise<TranscriptInfo | null> {
  const sessionId = path.basename(file, '.jsonl');
  const tailStart = Math.max(0, size - TAIL);
  // a file no bigger than the tail: read it whole, once (the head alone stops at 64 KB and would lose the title + last prompt)
  const whole = tailStart === 0 ? parseLines(await readSlice(file, 0, size), false) : undefined;
  const head = whole ?? parseLines(await readSlice(file, 0, HEAD), false);
  const tail = whole ?? parseLines(await readSlice(file, tailStart, size - tailStart), true);

  const entry = head.find((l) => l.entrypoint) ?? tail.find((l) => l.entrypoint);
  if (entry?.entrypoint !== 'claude-vscode') return null; // D-02, also hides Moma/Lazer runs later

  const info: TranscriptInfo = { sessionId, cwd: entry.cwd, file };
  // first human prompt = the session's clock start for the time ledger (D-71)
  info.firstUserAt = time(head.find((l) => l.type === 'user' && l.origin?.kind === 'human')?.timestamp);
  collect(info, tail);
  // VSCode looks in the head too when the tail has no custom title
  if (!info.customTitle) for (const l of head) if (l.type === 'custom-title' && l.customTitle) info.customTitle = l.customTitle;
  info.title = info.customTitle ?? info.aiTitle;
  // Long tool-heavy runs can push your last prompt out of the tail: read the whole file once (cached after).
  if (!info.lastUserAt && tailStart > 0 && size <= FULL_MAX) {
    delete info.spin; // read again from the start: the tail's fails would count twice
    collect(info, parseLines(await readSlice(file, 0, size), false));
  }
  return info;
}

const FULL_MAX = 64 * 1024 * 1024;

function collect(info: TranscriptInfo, lines: any[]): void {
  for (const l of lines) {
    if (l.type === 'ai-title' && l.aiTitle) info.aiTitle = l.aiTitle;
    if (l.type === 'custom-title' && l.customTitle) info.customTitle = l.customTitle;
    if (l.type === 'last-prompt' && l.lastPrompt) info.lastPrompt = oneLine(l.lastPrompt) || info.lastPrompt;
    if (l.cwd) info.cwd = l.cwd;
    if (l.gitBranch && l.gitBranch !== 'HEAD') info.gitBranch = l.gitBranch;
    const t = time(l.timestamp);
    if (t) info.lastActivityAt = t;
    if (l.type === 'user' && l.origin?.kind === 'human') {
      info.lastUserAt = t ?? info.lastUserAt;
      info.lastPrompt = promptText(l) ?? info.lastPrompt;
    }
    trackBackground(info, l, t);
    if (t) trackSpin(info, l, t);
  }
  if (info.spin) delete (info.spin as any).calls, delete (info.spin as any).seen; // only needed while reading
}

/** 🌀 one transcript line → the spin trace. tool_use (assistant) and tool_result (user) are paired by id. */
function trackSpin(info: TranscriptInfo, l: any, t: number): void {
  const s = (info.spin ??= { fails: [], tokens: [] }) as SpinTrace & { calls?: Map<string, { name: string; call: string }>; seen?: Set<string> };
  const c = l.message?.content;
  if (l.type === 'assistant') {
    const id = l.message?.id;
    const u = l.message?.usage;
    // Claude writes one line per content block, each repeating the same usage: count a message once
    if (u && id && !(s.seen ??= new Set()).has(id)) {
      s.seen.add(id);
      // cache reads left out: every turn re-reads the whole context from cache, so they'd show ~100k a turn for little cost
      s.tokens.push({ at: t, tok: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) });
      if (s.tokens.length > 400) s.tokens.shift();
    }
    if (Array.isArray(c))
      for (const p of c) if (p?.type === 'tool_use' && p.id) (s.calls ??= new Map()).set(p.id, { name: p.name, call: `${p.name}:${JSON.stringify(p.input ?? {}).slice(0, 400)}` });
    return;
  }
  if (l.type !== 'user' || !Array.isArray(c)) return;
  for (const p of c) {
    if (p?.type !== 'tool_result') continue;
    const call = s.calls?.get(p.tool_use_id);
    if (!p.is_error) {
      if (call && FILE_TOOLS.has(call.name)) s.fileAt = t;
      continue;
    }
    const text = typeof p.content === 'string' ? p.content : Array.isArray(p.content) ? p.content.map((x: any) => x?.text ?? '').join(' ') : '';
    // the same error with different numbers / paths is still the same error: digits out, first 160 chars
    s.fails.push({ at: t, call: call?.call ?? '?', err: text.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 160) });
    if (s.fails.length > 60) s.fails.shift();
  }
}

/** A job starts with `toolUseResult.backgroundTaskId` and ends with a `<task-notification>` naming its `<task-id>`. */
function trackBackground(info: TranscriptInfo, l: any, t: number | undefined): void {
  const started = l.toolUseResult?.backgroundTaskId;
  if (typeof started === 'string') (info.bgJobs ??= {})[started] = t ?? Date.now();
  if (!info.bgJobs) return;
  const stopped = l.toolUseResult?.task_id ?? l.toolUseResult?.shell_id; // TaskStop / KillShell: no notification follows
  if (typeof stopped === 'string') delete info.bgJobs[stopped];
  const text = typeof l.content === 'string' ? l.content : typeof l.message?.content === 'string' ? l.message.content : l.attachment?.prompt;
  if (typeof text !== 'string' || !text.includes('<task-notification>')) return;
  for (const m of text.matchAll(/<task-id>([\w-]+)<\/task-id>/g)) delete info.bgJobs[m[1]];
}

function assistantText(l: any): string | undefined {
  const c = l?.message?.content;
  if (!Array.isArray(c)) return typeof c === 'string' ? c : undefined;
  const t = c.filter((p: any) => p?.type === 'text').map((p: any) => p.text).join('\n').trim();
  return t || undefined;
}

/**
 * The conversation since `since` (your prompts + Claude's text, no tool noise), newest last,
 * capped at `maxChars` — recap input for Moma. Reads only the transcript tail.
 */
export async function recentDialogue(file: string, since: number, maxChars = 6000): Promise<string> {
  try {
    const size = (await fs.promises.stat(file)).size;
    const start = Math.max(0, size - TAIL);
    const lines = parseLines(await readSlice(file, start, size - start), start > 0);
    const parts: string[] = [];
    for (const l of lines) {
      const t = time(l.timestamp) ?? 0;
      if (t <= since || l.isSidechain) continue;
      if (l.type === 'user' && l.origin?.kind === 'human') parts.push(`YOU: ${promptText(l) ?? ''}`);
      else if (l.type === 'assistant') {
        const text = assistantText(l);
        if (text) parts.push(`CLAUDE: ${text.replace(/\s+/g, ' ').slice(0, 1500)}`);
      }
    }
    const all = parts.join('\n');
    return all.length > maxChars ? '…' + all.slice(-maxChars) : all;
  } catch {
    return '';
  }
}

/** 📱 Claude's newest words in full: the last message with text (one message = several lines, each a part of it) */
export async function lastReplyOf(file: string, maxChars = 100_000): Promise<string | undefined> {
  try {
    const size = (await fs.promises.stat(file)).size;
    const start = Math.max(0, size - TAIL);
    const parts: string[] = [];
    let messageId: unknown;
    for (const l of parseLines(await readSlice(file, start, size - start), start > 0).reverse()) {
      if (l.type !== 'assistant' || l.isSidechain) continue;
      const text = assistantText(l);
      if (!text) continue;
      if (parts.length && (!messageId || l.message?.id !== messageId)) break;
      messageId = l.message?.id;
      parts.unshift(text);
    }
    return parts.length ? parts.join('\n\n').slice(0, maxChars) : undefined;
  } catch {
    return undefined;
  }
}

/** All VSCode-extension transcripts. Unchanged files come from cache. */
export async function scanTranscripts(): Promise<TranscriptInfo[]> {
  const out: TranscriptInfo[] = [];
  let slugs: fs.Dirent[];
  try {
    slugs = await fs.promises.readdir(PROJECTS_DIR, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const slug of slugs) {
    if (!slug.isDirectory()) continue;
    const dir = path.join(PROJECTS_DIR, slug.name);
    let files: string[];
    try {
      files = (await fs.promises.readdir(dir)).filter((f) => f.endsWith('.jsonl'));
    } catch {
      continue;
    }
    for (const f of files) {
      const file = path.join(dir, f);
      try {
        const st = await fs.promises.stat(file);
        const key = `${st.mtimeMs}:${st.size}`;
        let hit = cache.get(file);
        if (hit?.key !== key) {
          hit = { key, info: await readInfo(file, st.size) };
          cache.set(file, hit);
        }
        if (hit.info) out.push(hit.info);
      } catch {
        /* file vanished mid-scan */
      }
    }
  }
  return out;
}
