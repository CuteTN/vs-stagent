import fs from 'node:fs';
import path from 'node:path';
import { CLAUDE_DIR, DATA_DIR } from './paths.ts';
import { meta, saveState, state } from './state.ts';

// Intake for Claude Code `http` hooks (wiki/data-sources.md, S4). Installed at user level by
// scripts/install-hooks.mjs. We always answer `{}` so we never influence Claude's behaviour.

const NEEDS_YOU = new Set(['permission_prompt', 'elicitation_dialog']); // idle_prompt = just idle
const LOG = path.join(DATA_DIR, 'hooks.log');
const SETTINGS = path.join(CLAUDE_DIR, 'settings.json');

let installedCache = { mtime: -1, installed: false };
/** Our hook URL present in the user-level settings? (cheap: re-read only when the file changes) */
export function hooksInstalled(): boolean {
  try {
    const mtime = fs.statSync(SETTINGS).mtimeMs;
    if (mtime !== installedCache.mtime) {
      installedCache = { mtime, installed: /http:\/\/127\.0\.0\.1:\d+\/hook/.test(fs.readFileSync(SETTINGS, 'utf8')) };
    }
  } catch {
    installedCache = { mtime: -1, installed: false };
  }
  return installedCache.installed;
}

const trim = (s: unknown, n: number) =>
  typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) || undefined : undefined;

/** Claude's replies are markdown; cards show one plain paragraph. */
const plain = (s: unknown) =>
  typeof s === 'string'
    ? s
        .replace(/```[\s\S]*?```/g, ' ') // code blocks
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // [text](link) → text
        .replace(/(\*\*|__|`)/g, '') // bold / inline code markers
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '') // headings, quotes, bullets
        .replace(/^\s*\|.*\|\s*$/gm, ' ') // table rows
    : s;

/** Small debug log: event names + notification types only (no prompts, no replies). */
function log(p: any): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 512 * 1024) fs.renameSync(LOG, LOG + '.1');
    const line = { t: new Date().toISOString(), e: p.hook_event_name, s: p.session_id, n: p.notification_type, m: p.message };
    fs.appendFileSync(LOG, JSON.stringify(line) + '\n');
  } catch {
    /* logging must never break intake */
  }
}

export interface HookOutcome {
  changed: boolean; // worth a rebuild
  id?: string;
  event?: 'needs-you' | 'answered' | 'prompted' | 'stopped' | 'ended';
  waitedMs?: number; // 📊 how long its needs-you waited for you
}

export function handleHook(p: any): HookOutcome {
  const id = typeof p?.session_id === 'string' ? p.session_id : undefined;
  if (!id) return { changed: false };
  log(p);
  const m = meta(id);
  const now = Date.now();
  const firstEver = !state.lastHookAt;
  state.lastHookAt = now;
  saveState();
  let event: HookOutcome['event'];
  const waitedMs = m.needsYou && (p.hook_event_name === 'PostToolUse' || p.hook_event_name === 'UserPromptSubmit') ? now - m.needsYou.at : undefined;

  switch (p.hook_event_name) {
    case 'Notification':
      if (!NEEDS_YOU.has(p.notification_type)) return { changed: firstEver, id };
      m.needsYou = { at: now, message: trim(p.message, 160) ?? 'Claude needs you' };
      event = 'needs-you';
      break;
    case 'PostToolUse': // a tool ran → any permission prompt was answered
      if (!m.needsYou) return { changed: firstEver, id };
      delete m.needsYou;
      event = 'answered';
      break;
    case 'UserPromptSubmit':
      delete m.needsYou;
      delete m.doneAt;
      m.lastLookedAt = now;
      event = 'prompted';
      break;
    case 'Stop':
      delete m.needsYou;
      m.doneAt = now;
      m.lastReply = trim(plain(p.last_assistant_message), 400) ?? m.lastReply;
      m.lastReplyFull = typeof p.last_assistant_message === 'string' ? p.last_assistant_message.slice(0, 4000) : m.lastReplyFull;
      event = 'stopped';
      break;
    case 'SessionEnd':
      delete m.needsYou;
      event = 'ended';
      break;
    default:
      return { changed: firstEver, id };
  }
  saveState();
  return { changed: true, id, event, waitedMs };
}
