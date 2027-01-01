import fs from 'node:fs';
import path from 'node:path';
import type { AskQuestion, LazerItem } from '../shared/types.ts';
import { LAZER_HOME, RETROX_HOME } from './paths.ts';

// 💬 What 👽 Lazer's and 🪬 Retrox's chats share (D-1111): 📎 attachments, ❓ multiple-choice questions, opening a
// local file the chat names.

export type ChatWho = 'lazer' | 'retrox';
export const homeOf = (who: ChatWho): string => (who === 'retrox' ? RETROX_HOME : LAZER_HOME);

// ---- 📎 attachments ---------------------------------------------------------------------------------------------------
// Saved in the agent's own folder (uploads/), so its Read tool opens them without an Allow card. Images also go into the
// message itself, so the model sees them at once. The chat file keeps one line per file: that line is how a chat read
// back after a restart knows its attachments again.

const UPLOADS = 'uploads';
const MAX_FILE = 10 * 1024 * 1024;
const MAX_FILES = 8;
const KEEP_DAYS = 30;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const ATTACH_PREFIX = '📎 Attached: ';
const ATTACH_RE = /^📎 Attached: (uploads\/[^\n]+)$/gm;

export interface Upload {
  name: string;
  type: string;
  data: string; // base64
}

export type ContentBlock = { type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

/** A file name that is safe on Windows and still says what it was */
const safeName = (n: string) =>
  (n.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^\.+/, '').trim() || 'file').slice(-80);

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Old uploads go after KEEP_DAYS: they are copies, the originals are yours */
function prune(dir: string): void {
  const old = Date.now() - KEEP_DAYS * 86_400_000;
  try {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).mtimeMs < old) fs.rmSync(p, { force: true });
    }
  } catch {
    /* no uploads yet */
  }
}

/** Checks + saves the files. → the image blocks for the message, and the relative paths (uploads/…) */
export function saveUploads(who: ChatWho, files: unknown): { ok: true; images: ContentBlock[]; rel: string[] } | { ok: false; message: string } {
  if (!Array.isArray(files) || !files.length) return { ok: true, images: [], rel: [] };
  if (files.length > MAX_FILES) return { ok: false, message: `At most ${MAX_FILES} files at a time.` };
  const dir = path.join(homeOf(who), UPLOADS);
  fs.mkdirSync(dir, { recursive: true });
  prune(dir);
  const images: ContentBlock[] = [];
  const rel: string[] = [];
  const when = stamp();
  for (const f of files as Partial<Upload>[]) {
    if (typeof f?.data !== 'string' || typeof f.name !== 'string') return { ok: false, message: 'A file could not be read.' };
    const bytes = Buffer.from(f.data, 'base64');
    if (bytes.length > MAX_FILE) return { ok: false, message: `${f.name} is over ${MAX_FILE / 1024 / 1024} MB.` };
    let name = `${when}-${safeName(f.name)}`;
    for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `${when}-${i}-${safeName(f.name)}`;
    fs.writeFileSync(path.join(dir, name), bytes);
    rel.push(`${UPLOADS}/${name}`);
    const type = String(f.type ?? '').toLowerCase();
    if (IMAGE_TYPES.includes(type) && bytes.length <= 5 * 1024 * 1024) images.push({ type: 'image', source: { type: 'base64', media_type: type, data: f.data } });
  }
  return { ok: true, images, rel };
}

/** The lines the model reads (and the chat file keeps) for the attached files */
export const attachLines = (rel: string[]): string =>
  rel.length ? `\n\n${rel.map((r) => ATTACH_PREFIX + r).join('\n')}\n(Files are in your folder; read them if you need more than you can see.)` : '';

/** Your message read back from a chat file: the words, and the attachments apart */
export function splitAttachments(text: string): { text: string; files: string[] } {
  const files = [...text.matchAll(ATTACH_RE)].map((m) => m[1].trim());
  if (!files.length) return { text, files };
  const cut = text.indexOf(ATTACH_PREFIX);
  return { text: text.slice(0, cut).trim(), files };
}

/** A file the page asks for: only from that agent's uploads folder */
export function uploadPath(who: ChatWho, rel: string): string | undefined {
  if (!rel.startsWith(`${UPLOADS}/`)) return undefined;
  const dir = path.join(homeOf(who), UPLOADS);
  const p = path.resolve(dir, rel.slice(UPLOADS.length + 1));
  return p.startsWith(dir + path.sep) && fs.existsSync(p) ? p : undefined;
}

// ---- ❓ multiple-choice questions -------------------------------------------------------------------------------------
// Claude's AskUserQuestion tool arrives as a permission request (spike 2026-12-18). The answer goes back as that tool's
// input plus `answers`: { "the question": "the label" } (several picks joined with ", ", or your own words).

export function questionsOf(input: unknown): AskQuestion[] | undefined {
  const qs = (input as { questions?: unknown })?.questions;
  if (!Array.isArray(qs) || !qs.length) return undefined;
  const out: AskQuestion[] = [];
  for (const q of qs) {
    if (typeof q?.question !== 'string' || !Array.isArray(q.options)) return undefined;
    out.push({
      question: q.question,
      header: typeof q.header === 'string' ? q.header : undefined,
      options: q.options.filter((o: any) => typeof o?.label === 'string').map((o: any) => ({ label: o.label, description: typeof o.description === 'string' ? o.description : undefined, ...(typeof o.preview === 'string' ? { preview: o.preview } : {}) })),
      multiSelect: q.multiSelect === true,
    });
  }
  return out;
}

/** The page's answers, kept to the questions that were asked */
export function cleanAnswers(qs: AskQuestion[], raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  for (const q of qs) {
    const a = (raw as Record<string, unknown>)[q.question];
    if (typeof a === 'string' && a.trim()) out[q.question] = a.trim().slice(0, 2000);
  }
  return Object.keys(out).length === qs.length ? out : undefined;
}

export const questionItem = (requestId: string, questions: AskQuestion[]): LazerItem => ({ kind: 'question', requestId, questions, at: Date.now() });
