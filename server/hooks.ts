import fs from 'node:fs';
import path from 'node:path';
import { CLAUDE_DIR, DATA_DIR } from './paths.ts';
import { meta, saveState, state } from './state.ts';
import { cappedPrompted, cappedStopped, cappedWorked, nativeResumed, onStopFailure } from './capped.ts';

// Intake for Claude Code `http` hooks (wiki/data-sources.md, S4). Installed at user level by
// scripts/install-hooks.mjs. We always answer `{}` so we never influence Claude's behaviour. One exception (D-1125):
// PermissionRequest may carry the answer you tapped on your phone (server/permits.ts).

const NEEDS_YOU = new Set(['permission_prompt', 'elicitation_dialog']); // idle_prompt = just idle
const LOG = path.join(DATA_DIR, 'hooks.log');
const SETTINGS = path.join(CLAUDE_DIR, 'settings.json');

/** the events scripts/install-hooks.mjs installs (keep in step) */
export const HOOK_EVENTS = ['Notification', 'Stop', 'StopFailure', 'UserPromptSubmit', 'PostToolUse', 'SessionEnd', 'PermissionRequest'];
/** in `missing` when PermissionRequest is still the plain http hook: a restart takes its card off the phone for good (D-1201) */
export const CARDS_SURVIVE = 'cards that survive a restart';
const OUR_URL = /^http:\/\/127\.0\.0\.1:\d+\/hook$/;

let installedCache: { mtime: number; installed: boolean; missing: string[] } = { mtime: -1, installed: false, missing: [] };
function readInstalled() {
  try {
    const mtime = fs.statSync(SETTINGS).mtimeMs;
    if (mtime !== installedCache.mtime) {
      const text = fs.readFileSync(SETTINGS, 'utf8');
      let missing: string[] = [];
      try {
        const hooks = JSON.parse(text).hooks ?? {};
        const has = (e: string, is: (h: any) => boolean) => (hooks[e] ?? []).some((g: any) => (g?.hooks ?? []).some(is));
        const overHttp = (h: any) => h?.type === 'http' && OUR_URL.test(h.url ?? '');
        const asksAgain = (h: any) => h?.type === 'command' && String(h.command).includes('ask-phone.mjs');
        missing = HOOK_EVENTS.filter((e) => !has(e, overHttp) && !has(e, asksAgain));
        if (!missing.includes('PermissionRequest') && !has('PermissionRequest', asksAgain)) missing.push(CARDS_SURVIVE);
      } catch {
        /* unreadable JSON: only "installed or not" below */
      }
      installedCache = { mtime, installed: /http:\/\/127\.0\.0\.1:\d+\/hook/.test(text), missing };
    }
  } catch {
    installedCache = { mtime: -1, installed: false, missing: [] };
  }
  return installedCache;
}
/** Our hook URL present in the user-level settings? (cheap: re-read only when the file changes) */
export const hooksInstalled = (): boolean => readInstalled().installed;
/** installed, but an older set: events a newer VS-Stagent listens to are missing (e.g. ⛽ StopFailure, Phase 29e) */
export const hooksMissing = (): string[] => (readInstalled().installed ? readInstalled().missing : []);
/** Claude's Allow and question cards can reach the phone */
export const cardsReachPhone = (): boolean => hooksInstalled() && !hooksMissing().includes('PermissionRequest');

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
    const line: Record<string, unknown> = { t: new Date().toISOString(), e: p.hook_event_name, s: p.session_id, n: p.notification_type, m: p.message };
    // ⛽ a StopFailure is an API error, not your words: kept whole (short) so the first real limit can be checked (D-1098)
    if (p.hook_event_name === 'StopFailure') Object.assign(line, { err: p.error, det: trim(p.error_details, 300), last: trim(p.last_assistant_message, 300) });
    fs.appendFileSync(LOG, JSON.stringify(line) + '\n');
  } catch {
    /* logging must never break intake */
  }
}

export interface HookOutcome {
  changed: boolean; // worth a rebuild
  id?: string;
  event?: 'needs-you' | 'answered' | 'prompted' | 'stopped' | 'ended' | 'capped';
  waitedMs?: number; // 📊 how long its needs-you waited for you
}

/** `transcript` = the session's transcript file, for ⛽ the reset time Claude showed (StopFailure) */
export function handleHook(p: any, transcript?: string): HookOutcome {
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
      // ⛽ Claude's own auto-continue fired at the reset: the session moves by itself, ours steps aside (D-1093)
      if (p.notification_type === 'quota_auto_resume_fired') return nativeResumed(id), { changed: true, id };
      if (!NEEDS_YOU.has(p.notification_type)) return { changed: firstEver, id };
      // PermissionRequest may have said it already: the same wait, so one buzz on the phone
      m.needsYou = { at: m.needsYou?.at ?? now, message: trim(p.message, 160) ?? 'Claude needs you' };
      event = 'needs-you';
      break;
    case 'PermissionRequest': // 📱 the dialog is open on the PC (the Notification says the same a little later)
      if (m.needsYou) return { changed: firstEver, id };
      m.needsYou = { at: now, message: `Claude needs your permission to use ${trim(p.tool_name, 80) ?? 'a tool'}` };
      event = 'needs-you';
      break;
    case 'PostToolUse': // a tool ran → any permission prompt was answered, and it isn't ⛽ capped any more
      if (cappedWorked(m, now) && !m.needsYou) return saveState(), { changed: true, id };
      if (!m.needsYou) return { changed: firstEver, id };
      delete m.needsYou;
      event = 'answered';
      break;
    case 'UserPromptSubmit':
      // Claude's own prompt: a background job or agent ended. Not you, so nothing was read, picked or answered (D-1191)
      if (typeof p.prompt === 'string' && /^\s*<task-notification>/.test(p.prompt)) return { changed: true, id };
      delete m.needsYou;
      delete m.doneAt;
      m.lastLookedAt = now;
      cappedPrompted(m, now); // ⛽ a new prompt = not capped any more
      event = 'prompted';
      break;
    case 'StopFailure': // ⛽ the turn ended on an API error: `rate_limit` = capped (Phase 29e)
      if (!onStopFailure(id, p, transcript, now)) return { changed: firstEver, id };
      event = 'capped';
      break;
    case 'Stop':
      cappedStopped(m, now);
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
