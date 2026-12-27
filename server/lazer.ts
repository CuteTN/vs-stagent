import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import type { LazerItem, LazerState } from '../shared/types.ts';
import { claudeExe } from './claudeBin.ts';
import { emit } from './events.ts';
import { CLAUDE_DIR, LAZER_HOME, projectSlug as slug, REPO_DIR } from './paths.ts';
import { saveState, state } from './state.ts';
import { noteStreamLine, usageView } from './usage.ts';
import { checkUsage } from './usageCheck.ts';
import { usageWords } from '../shared/usage.ts';
import { logSpend } from './stats.ts';
import { recycle } from './recycleBin.ts';
import { aboutBlock } from './aboutMe.ts';
import { attachLines, cleanAnswers, questionItem, questionsOf, saveUploads, splitAttachments, type ContentBlock } from './chatKit.ts';
import { clearWorkingOn, CONTEXT_RE, contextLine, newTurn, pendingLogs, workingOn } from './worklog.ts';

// 👽 Lazer (wiki/lazer.md): ONE real Claude Code session, hosted by VS-Stagent over the stream-json protocol
// of the extension's own claude.exe — no SDK (it would install the CLI binary), no MCP (D-112).
// Spikes S12/S13 (2026-11-13): your skills load, mcp_servers = [], permissions come back as control_request.

export { LAZER_HOME }; // own folder → own memory (D-49), under your data folder (D-198)
const ENTRYPOINT = 'vs-stagent-lazer'; // never "claude-vscode" → never shows up as a session in the queue
const MAX_ITEMS = 300;

// commands Lazer may run without asking (D-112); jump / priority / archive / resume / task done → Allow card
const SAFE = ['queue', 'item', 'search', 'steer', 'unsteer', 'say', 'draft', 'lazer-done', 'task add', 'task edit', 'task step', 'task opens', 'session task', 'tag', 'tags', 'lens', 'spots', 'spot', 'ghost', 'task block', 'task unblock', 'reminders', 'remind', 'mute', 'unmute', 'off', 'on', 'note', 'help', 'log', 'pool', 'working', 'templates', 'template', 'about', 'dump', 'wins']; // 🪪 about: no Allow click, the page shows the change + Undo, ⚠️ parks it (D-813, D-816) · 📬 dump: notes + proposals only, you tick (D-781) · wins: read-only, for 💘 (D-777) // 🪵 log / pool / working: no Allow click, Undo on the page (D-709) · 📋 templates / template (D-713) // keep in step with lazer-home/SKILL.md's "Allow click?" column: these were missing, so they asked anyway · 🚧 task block / unblock (D-439) · 🎗️ reminders / remind (D-419) · 🤐 mute / unmute · ⛱️ off / on (D-389) · 📍 note (D-311) · ghost: 👻 no Allow click (D-632) · spot: the 🧠 list, no Allow click (D-283) · session task: undoable (D-144) · tag: prints its own undo · lens: only when the user asks (D-257)
const ALLOWED_TOOLS = SAFE.map((c) => `Bash(node stagent.mjs ${c}:*)`);

let proc: ChildProcessWithoutNullStreams | undefined;
let items: LazerItem[] = [];
let status: LazerState['status'] = 'idle';
let lastError: string | undefined;
let procCost = 0; // total_cost_usd is a running total for the whole process, not per turn (spike 2026-11-22)
let personaAbout = ''; // 🪪 the About me block this process started with: changed → a quiet restart before your next message (D-812)
let notify: () => void = () => {};
const pending = new Map<string, { suggestions?: unknown; input: unknown; ask?: boolean }>(); // request_id → can_use_tool (ask = a ❓ question)

export function onLazerChange(fn: () => void): void {
  notify = fn;
}

export function lazerState(): LazerState {
  return {
    status,
    sessionId: state.lazer?.sessionId,
    model: state.lazer?.model ?? '',
    mode: state.lazer?.mode ?? 'default',
    items,
    lastError,
    workingOn: workingOn(),
    autoLog: state.settings.lazerAutoLog,
    pendingLogs: pendingLogs(),
  };
}

const push = (it: LazerItem) => {
  items.push(it);
  if (items.length > MAX_ITEMS) items = items.slice(-MAX_ITEMS);
};
const lastAssistant = () => {
  const it = items[items.length - 1];
  return it?.kind === 'assistant' && it.streaming ? it : undefined;
};

/** 🌶️ the ⚙ spice level, in Lazer's own words (D-201): describes the level, not the user */
const LAZER_SPICE: Record<1 | 2 | 3, string> = {
  1: 'Spice level 1 of 3 — friendly: warm, light wit about the situation and the tasks; no dark humour, no roasting.',
  2: 'Spice level 2 of 3 — spicy: sharp sarcasm and playful roasts of the situation, the tasks and the backlog; dark humour only lightly; never the person.',
  3: 'Spice level 3 of 3 — no mercy: savage roasts of the situation, the tasks and the backlog, dark humour, rap-battle energy; never the person.',
};

// ---- home folder: persona + the stagent skill (project-level → only Lazer sees it) --------------------------
function ensureHome(): void {
  fs.mkdirSync(path.join(LAZER_HOME, '.claude', 'skills', 'stagent'), { recursive: true });
  // D-204: persona + skill are the app's, rewritten on every start (Lazer's memory is a separate folder and stays)
  const persona = fs
    .readFileSync(path.join(REPO_DIR, 'lazer-home', 'CLAUDE.md'), 'utf8')
    .replace('{{SPICE}}', LAZER_SPICE[state.settings.spice])
    .replace('{{ABOUT}}', () => (personaAbout = aboutBlock()) || 'The user has not written anything about themselves yet (⚙ → 🪪 About me is empty).')
    .replace('{{MCP}}', state.settings.lazerMcp ? 'The user\x27s own MCP servers are allowed (⚙ setting).' : 'No MCP servers in this session (⚙ setting): use the user\x27s skills and normal tools.');
  fs.writeFileSync(path.join(LAZER_HOME, 'CLAUDE.md'), persona);
  fs.copyFileSync(path.join(REPO_DIR, 'lazer-home', 'SKILL.md'), path.join(LAZER_HOME, '.claude', 'skills', 'stagent', 'SKILL.md'));
  // the CLI is always refreshed (it's code, not your notes)
  fs.copyFileSync(path.join(REPO_DIR, 'scripts', 'stagent.mjs'), path.join(LAZER_HOME, 'stagent.mjs'));
}

// ---- process ----------------------------------------------------------------------------------------------
function start(): ChildProcessWithoutNullStreams {
  const exe = claudeExe();
  if (!exe) throw new Error('claude.exe not found: install the Claude Code extension in VSCode (or set VS_STAGENT_CLAUDE_EXE)');
  ensureHome();
  procCost = 0;
  state.lazer ??= {};
  const resume = state.lazer.sessionId && transcriptPath(state.lazer.sessionId) && fs.existsSync(transcriptPath(state.lazer.sessionId)!);
  if (!resume) state.lazer.sessionId = randomUUID();
  saveState();
  const args = [
    '-p',
    '--output-format', 'stream-json', '--verbose',
    '--input-format', 'stream-json',
    '--include-partial-messages', // token-by-token text
    '--permission-prompt-tool', 'stdio', // Allow/Deny cards in the page (S13)
    '--setting-sources', 'user,project,local', // your skills, agents, hooks (S12)
    ...(state.settings.lazerMcp ? [] : ['--strict-mcp-config']), // ⚙ "Allow my MCP servers in Lazer", off by default (D-197)
    '--permission-mode', state.lazer.mode ?? 'default',
    '--allowedTools', ...ALLOWED_TOOLS,
    ...(state.lazer.model ? ['--model', state.lazer.model] : []),
    ...(resume ? ['--resume', state.lazer.sessionId!] : ['--session-id', state.lazer.sessionId!]),
  ];
  const p = spawn(exe, args, {
    cwd: LAZER_HOME,
    windowsHide: true,
    env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: ENTRYPOINT, VS_STAGENT_PORT: String(process.env.PORT ?? 4777) },
  });
  readline.createInterface({ input: p.stdout }).on('line', onLine);
  let err = '';
  p.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
  p.on('close', (code) => {
    if (proc === p) proc = undefined;
    else if (proc) return; // 🪪 a quiet restart already started the next process: the old one's exit must not reset its turn
    for (const [id] of pending) resolveLocal(id, 'gone');
    pending.clear();
    if (status !== 'idle' || code) {
      lastError = code ? `Lazer stopped (exit ${code}). ${err.trim().split('\n').slice(-2).join(' ')}`.slice(0, 300) : undefined;
      status = 'idle';
    }
    notify();
  });
  if (resume && !items.length) items = loadHistory(state.lazer.sessionId!);
  return p;
}

function send(o: unknown): void {
  proc?.stdin.write(JSON.stringify(o) + '\n');
}

// ---- incoming stream ----------------------------------------------------------------------------------------
function onLine(line: string): void {
  let m: any;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (noteStreamLine(m)) return; // ⛽ (D-648)
  if (m.type === 'system' && m.subtype === 'init') {
    // the real "/" list (skills + plugin skills + built-ins) for the input box's menu
    const names = [...(Array.isArray(m.skills) ? m.skills : []), ...(Array.isArray(m.slash_commands) ? m.slash_commands : [])];
    const clean = [...new Set(names.filter((n: unknown): n is string => typeof n === 'string' && !!n))];
    if (clean.length && state.lazer && JSON.stringify(state.lazer.commands) !== JSON.stringify(clean)) {
      state.lazer.commands = clean;
      saveState();
    }
    return;
  }
  if (m.type === 'stream_event') {
    const e = m.event;
    if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
      const a = lastAssistant();
      if (a) a.text += e.delta.text;
      else push({ kind: 'assistant', text: e.delta.text, streaming: true, at: Date.now() });
      notify();
    }
    return;
  }
  if (m.type === 'assistant') {
    const a = lastAssistant();
    if (a) a.streaming = false; // the full message supersedes the streamed one
    const text = (m.message?.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
    if (text && !a) push({ kind: 'assistant', text, at: Date.now() });
    else if (text && a) a.text = text;
    for (const c of m.message?.content ?? []) if (c.type === 'tool_use' && c.name !== 'AskUserQuestion') push({ kind: 'tool', id: c.id, name: c.name, input: summarize(c.name, c.input), at: Date.now() }); // ❓ has its own card
    status = 'thinking';
    notify();
    return;
  }
  if (m.type === 'user') {
    for (const c of m.message?.content ?? []) {
      if (c.type !== 'tool_result') continue;
      const t = items.find((x) => x.kind === 'tool' && x.id === c.tool_use_id);
      if (t && t.kind === 'tool') {
        t.ok = !c.is_error;
        t.output = toText(c.content).slice(0, 600);
      }
    }
    notify();
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
    // ❓ a multiple-choice question: clickable options, not Allow / Deny (D-1111)
    const qs = m.request.tool_name === 'AskUserQuestion' ? questionsOf(m.request.input) : undefined;
    pending.set(m.request_id, { suggestions: m.request.permission_suggestions, input: m.request.input, ask: !!qs });
    if (qs) {
      push(questionItem(m.request_id, qs));
      status = 'waiting';
      notify();
      return;
    }
    push({
      kind: 'permission',
      requestId: m.request_id,
      tool: m.request.tool_name,
      input: summarize(m.request.tool_name, m.request.input),
      canAlways: Array.isArray(m.request.permission_suggestions) && m.request.permission_suggestions.length > 0,
      at: Date.now(),
    });
    status = 'waiting';
    notify();
    return;
  }
  if (m.type === 'result') {
    const a = lastAssistant();
    if (a) a.streaming = false;
    status = 'idle';
    if (m.is_error && m.result) lastError = String(m.result).slice(0, 300);
    if (skillsBefore) {
      for (const name of skillNames()) if (!skillsBefore.includes(name)) emit({ type: 'skill:built', name });
      skillsBefore = undefined;
    }
    const spent = costDelta(m.total_cost_usd, procCost);
    procCost += spent;
    if (spent) (state.lazer!.costToday = addCost(spent), logSpend(spent, 'lazer')); // 📊 Bills (D-540)
    saveState();
    notify();
  }
}

/** The new part of a process's running total; a total that went down = a new process (counted whole). */
export const costDelta = (total: unknown, seen: number): number => (typeof total === 'number' && total > 0 ? (total >= seen ? total - seen : total) : 0);

export const toText = (c: unknown): string =>
  typeof c === 'string' ? c : Array.isArray(c) ? c.map((x: any) => (typeof x?.text === 'string' ? x.text : '')).join('\n') : JSON.stringify(c ?? '');

/** One line per tool call (folded in the page): "node stagent.mjs queue", a file path, a URL… */
export function summarize(name: string, input: any): string {
  if (!input || typeof input !== 'object') return '';
  if (name === 'AskUserQuestion' && Array.isArray(input.questions)) return input.questions.map((q: any) => `❓ ${q?.question ?? ''}`).join(' · ').slice(0, 300); // a chat read back
  const v = input.command ?? input.file_path ?? input.path ?? input.url ?? input.pattern ?? input.query ?? input.skill ?? input.description ?? '';
  return String(v).replace(/\s+/g, ' ').slice(0, 300) || JSON.stringify(input).slice(0, 200);
}

function addCost(c: number): number {
  const d = new Date().toLocaleDateString('en-CA');
  if (state.lazer!.costDate !== d) Object.assign(state.lazer!, { costDate: d, costToday: 0 });
  return Math.round(((state.lazer!.costToday ?? 0) + c) * 10_000) / 10_000;
}

// ---- actions from the page ------------------------------------------------------------------------------------
/** 🎬 the skills in your own skills folder, to notice one Lazer built during a turn (he builds them there, D-734) */
const skillNames = (): string[] => {
  try {
    return fs.readdirSync(path.join(CLAUDE_DIR, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
};
let skillsBefore: string[] | undefined;
let turns = 0; // messages he got

/** 📱 what an open Allow card is about, in full */
export const openInput = (requestId: string): Record<string, unknown> | undefined => {
  const input = pending.get(requestId)?.input;
  return input && typeof input === 'object' ? (input as Record<string, unknown>) : undefined;
};

export function sendToLazer(text: string, files?: unknown, fromPhone = false): { ok: boolean; message?: string } {
  const up = saveUploads('lazer', files); // 📎 (D-1111)
  if (!up.ok) return up;
  const t = text.trim() || (up.rel.length ? 'See the attached file' + (up.rel.length > 1 ? 's.' : '.') : '');
  if (!t) return { ok: false, message: 'Say something 🙂' };
  skillsBefore ??= skillNames();
  if (status === 'waiting') return { ok: false, message: 'Lazer is waiting for your answer on the card above first.' };
  if (status === 'idle' && /^\/usage$/i.test(t)) return showUsage(t);
  try {
    if (proc && status === 'idle' && personaAbout !== aboutBlock()) stop(); // 🪪 Lazer reads About me in every chat: his persona file is only read at start (never mid-turn)
    proc ??= start();
  } catch (e) {
    lastError = (e as Error).message;
    notify();
    return { ok: false, message: lastError };
  }
  lastError = undefined;
  push({ kind: 'user', text: t, ...(up.rel.length ? { files: up.rel } : {}), at: Date.now() });
  status = 'thinking';
  turns++;
  newTurn(); // 🪵 one auto log per message of yours (D-753)
  // 🪵 he hears which item you're on and whether [Auto log] is on; your bubble doesn't show it (D-722, D-723)
  const content: ContentBlock[] = [{ type: 'text', text: t + attachLines(up.rel) + contextLine(fromPhone) }, ...up.images];
  send({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
  notify();
  emit({ type: 'lazer:message', at: Date.now() });
  return { ok: true };
}

/** `/usage`: Claude's own needs over a minute (it reads every chat on this PC). Ours asks for the numbers only: ~2 s (D-1185) */
function showUsage(typed: string): { ok: boolean } {
  push({ kind: 'user', text: typed, at: Date.now() });
  lastError = undefined;
  status = 'thinking';
  notify();
  const before = turns;
  void checkUsage().then((fresh) => {
    const usage = usageView();
    push({ kind: 'assistant', text: fresh && usage ? usageWords(usage) : 'Claude didn’t answer. Try again in a moment.', at: Date.now() });
    if (turns === before) status = 'idle'; // else you wrote to him meanwhile
    notify();
  });
  return { ok: true };
}

/** allow | always (allow + remember the rule Claude suggested) | deny */
export function answerPermission(requestId: string, decision: string): boolean {
  const p = pending.get(requestId);
  if (!p || p.ask) return false;
  pending.delete(requestId);
  const response =
    decision === 'deny'
      ? { behavior: 'deny', message: 'The user clicked Deny in VS-Stagent.' }
      : { behavior: 'allow', updatedInput: p.input, ...(decision === 'always' && p.suggestions ? { updatedPermissions: p.suggestions } : {}) };
  send({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response } });
  resolveLocal(requestId, decision === 'deny' ? 'denied' : 'allowed');
  status = pending.size ? 'waiting' : 'thinking';
  notify();
  return true;
}

/** ❓ your answers to a question card (question → label, or your own words); none = you skipped it */
export function answerLazerQuestion(requestId: string, raw: unknown): { ok: boolean; message?: string } {
  const p = pending.get(requestId);
  const it = items.find((x) => x.kind === 'question' && x.requestId === requestId);
  if (!p?.ask || it?.kind !== 'question') return { ok: false, message: 'That question is gone.' };
  const answers = raw === null ? undefined : cleanAnswers(it.questions, raw);
  if (raw !== null && !answers) return { ok: false, message: 'Answer every question first.' };
  pending.delete(requestId);
  const response = answers
    ? { behavior: 'allow', updatedInput: { ...(p.input as object), answers } }
    : { behavior: 'deny', message: 'The user skipped the question. Go on without it, or ask in plain words.' };
  send({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response } });
  Object.assign(it, answers ? { answers, outcome: 'answered' } : { outcome: 'skipped' });
  status = pending.size ? 'waiting' : 'thinking';
  notify();
  return { ok: true };
}

function resolveLocal(requestId: string, outcome: 'allowed' | 'denied' | 'gone'): void {
  const it = items.find((x) => (x.kind === 'permission' || x.kind === 'question') && x.requestId === requestId);
  if (it?.kind === 'permission') it.outcome = outcome;
  else if (it?.kind === 'question' && !it.outcome) it.outcome = outcome === 'gone' ? 'gone' : 'skipped';
}

export function interruptLazer(): void {
  if (!proc) return;
  send({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } });
  for (const [id] of pending) resolveLocal(id, 'denied');
  pending.clear();
  push({ kind: 'note', text: '⏹ interrupted', at: Date.now() });
  notify();
}

/** Model / permission mode take effect on the next start (we restart quietly — the session resumes). */
export function setLazerOptions(o: { model?: string; mode?: string }): void {
  state.lazer ??= {};
  if (o.model !== undefined) state.lazer.model = ['', 'opus', 'sonnet', 'haiku'].includes(o.model) ? o.model : '';
  if (o.mode !== undefined) state.lazer.mode = ['default', 'acceptEdits', 'plan', 'auto'].includes(o.mode) ? o.mode : 'default';
  saveState();
  stop();
  notify();
}

/** ⚙ a setting Lazer reads at start changed (spice, MCP): restart quietly, the chat resumes */
export function restartLazer(): void {
  stop();
  notify();
}

function stop(): void {
  const p = proc;
  proc = undefined;
  if (p) {
    p.stdin.end();
    setTimeout(() => p.kill(), 1500);
  }
  status = 'idle';
}

// ---- 💬 New Chat · 👽 New Lazer — old files go to the Windows Recycle Bin (D-51) ----------------------------------
function transcriptPath(id: string): string | undefined {
  return path.join(CLAUDE_DIR, 'projects', slug(LAZER_HOME), `${id}.jsonl`);
}

export async function newChat(alsoMemory: boolean): Promise<void> {
  stop();
  const id = state.lazer?.sessionId;
  if (id) await recycle(transcriptPath(id)!);
  if (alsoMemory) await recycle(path.join(CLAUDE_DIR, 'projects', slug(LAZER_HOME), 'memory'));
  if (state.lazer) delete state.lazer.sessionId;
  clearWorkingOn(); // 🪵 a new chat starts on nothing (D-763)
  saveState();
  items = [{ kind: 'note', text: alsoMemory ? '👽 New Lazer — memory wiped. Beam me up.' : '💬 New chat — Lazer still remembers you.', at: Date.now() }];
  lastError = undefined;
  notify();
}

// ---- history after a restart: rebuild the chat from Lazer's transcript ----------------------------------------
function loadHistory(id: string): LazerItem[] {
  return historyFrom(transcriptPath(id), MAX_ITEMS);
}

/** A hosted agent's chat (👽 Lazer, 🪬 Retrox) rebuilt from its transcript: your messages, its text, its tools. */
export function historyFrom(file: string | undefined, max: number): LazerItem[] {
  if (!file || !fs.existsSync(file)) return [];
  const out: LazerItem[] = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    let l: any;
    try {
      l = JSON.parse(line);
    } catch {
      continue;
    }
    const at = Date.parse(l.timestamp) || Date.now();
    const content = l.message?.content;
    // a command Claude ran by itself (/usage, /context…): what you typed, and what came out
    if (l.type === 'user' && typeof content === 'string' && content.startsWith('<command-name>/')) {
      const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(content)?.[1].replace(/\(VS-Stagent: working on [\s\S]*$/, '').trim();
      out.push({ kind: 'user', text: `${/<command-name>(\/[^<]*)/.exec(content)![1]}${args ? ` ${args}` : ''}`, at });
      continue;
    }
    if (l.type === 'system' && l.subtype === 'local_command') {
      const shown = /<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/.exec(String(l.content ?? ''))?.[1].trim();
      if (shown) out.push({ kind: 'assistant', text: shown, at });
      continue;
    }
    // your messages: text-only user lines (tool results are user lines too — skip those)
    if (l.type === 'user' && !l.isMeta && (typeof content === 'string' || (Array.isArray(content) && !content.some((c: any) => c.type === 'tool_result')))) {
      const raw = (typeof content === 'string' ? content : toText(content)).replace(CONTEXT_RE, ''); // 🪵 our line, not your words
      const { text, files } = splitAttachments(raw); // 📎 the attachment lines are ours too
      if (text && !text.startsWith('<')) out.push({ kind: 'user', text, ...(files.length ? { files } : {}), at });
    } else if (l.type === 'assistant' && Array.isArray(content)) {
      const text = content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
      if (text) out.push({ kind: 'assistant', text, at });
      for (const c of content) if (c.type === 'tool_use') out.push({ kind: 'tool', id: c.id, name: c.name, input: summarize(c.name, c.input), ok: true, at });
    }
  }
  return out.slice(-max);
}

/** On server start: show the last conversation (the process itself starts on your next message). */
export function initLazer(): void {
  const id = state.lazer?.sessionId;
  if (id) items = loadHistory(id);
}
