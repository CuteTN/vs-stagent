import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { flowBlocks, flowSteps, modelName, parseFlow, strongestModel, type FNode, type Flow } from '../web/flow.ts';
import type { LazerItem, RedoxChange, RedoxNote, RedoxPlan, RedoxProfileView, RedoxRunView, RetroCheck, RetroChecks, RetroPick, RetroxState, Win } from '../shared/types.ts';
import { readAudit } from './audit.ts';
import { emit } from './events.ts';
import { recycle } from './recycleBin.ts';
import { claudeExe, runHeadless } from './claudeBin.ts';
import { deleteNotesOf, isNoteFile, listNotes, noteFile } from './redoxNotes.ts';
import { allWins } from './coach.ts';
import { fold, lineDiff } from './diff.ts';
import { costDelta, historyFrom, summarize, toText } from './lazer.ts';
import { effectiveTags, HIDDEN, isHidden, tagNames } from './lens.ts';
import { CLAUDE_DIR, PORT, profileDir, projectSlug, REDOX_DIR, REPO_DIR, RETROX_HOME, SKILLS_DIR } from './paths.ts';
import { saveState, state, type RetroMeta } from './state.ts';
import { CONTEXT_MARK } from './skills.ts';
import { attachLines, cleanAnswers, questionItem, questionsOf, saveUploads, type ContentBlock } from './chatKit.ts';
import { logSpend } from './stats.ts';
import { fileOf, getSnapshot } from './store.ts';
import { noteStreamLine, usageView } from './usage.ts';
import { endRun, fitRun, getRun, goRun, profileTokens, renameRuns, runTokens, runsOfProfile, setChatFileOf, stepRun, type RedoxRun, type RunStepState } from './redoxRuns.ts';
import { cleanPrompt } from './transcripts.ts';

// 🪬 Retrox (wiki/retrox.md): a cold, one-job agent hosted like 👽 Lazer (D-505): the extension's own claude.exe over
// stream-json, his own folder + persona. Differences on purpose:
//  · one chat PER RETRO, tied to its item (D-506); only the retro on screen has a process
//  · read-only: Read / Grep / Glob over Claude's chat folder without asking (D-535) + `stagent retro` (D-509), nothing
//    else, no Allow cards; never MCP, no switch (D-536)
//  · no user settings → your skills (♾️ Redox among them) don't load in his chat (D-534)
//  · he never writes ♾️ Redox himself: ✅ Final → he answers with a ````redox block → you see the diff → VS-Stagent writes (D-535, D-559)

const ENTRYPOINT = 'vs-stagent-retrox';
const MAX_ITEMS = 400;
const KICKOFF = '🪬 Retro of '; // the first message of every retro: shown as a note, not as your bubble
const FINAL = '✅ Final';
// 🔢 D-923: a run's tokens come from its session's chat file, which only the store knows. Looked up on call: this
// module loads while the store is still loading (they import each other), so fileOf doesn't exist yet here
setChatFileOf((sid) => fileOf(sid));

const PERSONA = path.join(RETROX_HOME, 'persona.md');

let proc: ChildProcessWithoutNullStreams | undefined;
let procCost = 0; // total_cost_usd is a running total per process
let items: LazerItem[] = [];
let status: RetroxState['status'] = 'idle';
let lastError: string | undefined;
let openPick: RetroPick | undefined;
let notify: () => void = () => {};
const asks = new Map<string, unknown>(); // ❓ request_id → the AskUserQuestion input, while its card is open (D-1111)
const write = (o: unknown) => proc?.stdin.write(JSON.stringify(o) + '\n');

export const onRetroxChange = (fn: () => void) => void (notify = fn);
const box = () => (state.retrox ??= { retros: {} });
const retros = () => box().retros;
const chatFile = (sid: string) => path.join(CLAUDE_DIR, 'projects', projectSlug(RETROX_HOME), `${sid}.jsonl`);
const chatExists = (r?: RetroMeta) => !!r && fs.existsSync(chatFile(r.sessionId));
const day = (t?: number) => (t ? new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

export function retroxState(): RetroxState {
  const r = box().open ? retros()[box().open!] : undefined;
  return {
    status,
    model: state.settings.retroxModel,
    open: openPick && r ? { id: openPick.id, kind: openPick.kind, title: openPick.title, emoji: openPick.emoji, startedAt: r.startedAt, cost: r.cost, writtenAt: r.writtenAt, before: r.before, checks: r.checks } : undefined,
    items,
    lastError,
  };
}

// ---- the dropdown (D-492, D-510, D-511, D-538, D-561, D-562) ----------------------------------------------------
export function retroPicks(): RetroPick[] {
  const snap = getSnapshot();
  const out = new Map<string, RetroPick>();
  const notes = new Map<string, number>();
  for (const n of listNotes()) notes.set(n.id, (notes.get(n.id) ?? 0) + 1);
  const add = (p: RetroPick, tags?: string[]) => {
    const r = retros()[p.id];
    const hidden = isHidden(p.id, tags);
    out.set(p.id, {
      ...p,
      title: hidden ? HIDDEN : p.title,
      hidden: hidden || undefined,
      pendingNotes: notes.get(p.id) || undefined, // 📝 D-717
      retroAt: r?.writtenAt ?? r?.before,
      hasRetro: chatExists(r) || undefined,
      // ⏳ talked, never written: a chat with no Write since it started (one written before keeps only `before`)
      unfinished: (chatExists(r) && !r!.writtenAt) || undefined,
      retroChatGone: (!!r && !chatExists(r)) || undefined,
    });
  };
  const linked = (taskId: string) => Object.entries(state.sessions).filter(([, m]) => m.taskId === taskId).map(([id]) => id);
  for (const t of Object.values(state.tasks)) {
    if (t.state !== 'done' && t.archived?.reason !== 'done') continue;
    add({ id: t.id, kind: 'task', title: t.title, emoji: '📝', at: t.doneAt ?? t.archived?.at ?? t.touchedAt, chatsGone: linked(t.id).some((s) => !fileOf(s)) || undefined }, t.tags);
  }
  const sessionTitle = (id: string, fallback: string) => {
    const s = snap.sessions.find((x) => x.id === id);
    return s ? `${s.animal.name} · ${s.title || s.folder}` : fallback;
  };
  for (const w of allWins()) if (w.kind === 'session') add({ id: w.id, kind: 'session', title: sessionTitle(w.id, w.title), emoji: w.emoji, at: w.at, chatsGone: !fileOf(w.id) || undefined }, w.tags);
  for (const [id, m] of Object.entries(state.sessions)) {
    if (m.archived?.reason !== 'done' || out.has(id)) continue;
    add({ id, kind: 'session', title: sessionTitle(id, id.slice(0, 8)), emoji: state.sessionAnimals[id]?.emoji ?? '🐾', at: m.archived.at, chatsGone: !fileOf(id) || undefined });
  }
  markSeries([...out.values()]);
  return [...out.values()].sort((a, b) => b.at - a.at);
}

/** 🔁 each done copy of a repeating task is its own task: tie them into one series (D-604). A copy points at its first
 *  task (seriesId); copies made before that existed share only the title, so the same title joins them too. */
function markSeries(picks: RetroPick[]): void {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    while (parent.has(x) && parent.get(x) !== x) x = parent.get(x)!;
    return x;
  };
  const join = (a: string, b: string) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) parent.set(ra, rb);
  };
  const byTitle = new Map<string, string>();
  const tasks = picks.filter((p) => p.kind === 'task');
  for (const p of tasks) {
    const t = state.tasks[p.id];
    if (!t) continue;
    if (t.seriesId) join(p.id, t.seriesId);
    const key = t.title.trim().toLowerCase().replace(/\s+/g, ' ');
    const seen = byTitle.get(key);
    if (seen) join(p.id, seen);
    else byTitle.set(key, p.id);
  }
  const size = new Map<string, number>();
  for (const p of tasks) size.set(find(p.id), (size.get(find(p.id)) ?? 0) + 1);
  for (const p of tasks) if ((size.get(find(p.id)) ?? 0) > 1) p.series = find(p.id);
}

// ---- 📥 `stagent retro item <id>` (D-493, D-509, D-539): the item, its audit log, its chats as a trimmed digest ----
const DIGEST_MAX = 40_000;

/** Your messages, Claude's last words before your next one, and the tools it used in between. Sub-agent lines skipped. */
async function digest(file: string): Promise<string> {
  type Turn = { at: number; you: string; tools: Map<string, number>; last?: string };
  const turns: Turn[] = [];
  let cur: Turn | undefined;
  const rl = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    let l: any;
    try {
      l = JSON.parse(line);
    } catch {
      continue;
    }
    if (l.isSidechain) continue;
    const c = l.message?.content;
    if (l.type === 'user' && l.origin?.kind === 'human') {
      const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p: any) => p?.type === 'text').map((p: any) => p.text).join(' ') : '';
      cur = { at: Date.parse(l.timestamp) || 0, you: cleanPrompt(text).replace(/\s+/g, ' ').trim().slice(0, 800), tools: new Map() };
      turns.push(cur);
    } else if (l.type === 'assistant' && Array.isArray(c) && cur) {
      const text = c.filter((p: any) => p?.type === 'text').map((p: any) => p.text).join('\n').trim();
      if (text) cur.last = text;
      for (const p of c) if (p?.type === 'tool_use') cur.tools.set(p.name, (cur.tools.get(p.name) ?? 0) + 1);
    }
  }
  const parts = turns.map((t) => {
    const tools = [...t.tools].map(([n, k]) => (k > 1 ? `${n}×${k}` : n)).join(', ');
    return `[${day(t.at)}] YOU: ${t.you}${tools ? `\n  tools: ${tools}` : ''}${t.last ? `\n  CLAUDE (last words): ${t.last.replace(/\s+/g, ' ').slice(0, 1000)}` : ''}`;
  });
  let all = parts.join('\n');
  if (all.length > DIGEST_MAX) all = `${all.slice(0, 10_000)}\n… (middle trimmed: open the file for the rest) …\n${all.slice(-(DIGEST_MAX - 10_000))}`;
  return all || '(no messages)';
}

const fmtAudit = (x: { t: number; op: string; [k: string]: unknown }) => {
  const { t, id: _id, op, who: _who, ...rest } = x;
  // 🪵 👽 Lazer's work log (D-711): longer than other lines (D-755); it may hold side chat, judge what belongs (D-752)
  if (op === 'worklog') return `${day(t)}  👽 LAZER'S WORK LOG${rest.auto ? ' (auto)' : ''} · request: ${JSON.stringify(String(rest.request ?? '').slice(0, 2_000))} · what went on: ${String(rest.summary ?? '').slice(0, 2_000)}`;
  const more = Object.entries(rest).map(([k, v]) => `${k}=${typeof v === 'string' ? JSON.stringify(v.slice(0, 300)) : JSON.stringify(v)}`).join(' ');
  return `${day(t)}  ${op}${more ? ` ${more}` : ''}`;
};

/** an item's title for a note, while VS-Stagent still knows it */
const titleOf = (id: string): string | undefined => state.tasks[id]?.title ?? allWins().find((w) => w.id === id)?.title;
const noteLine = (n: RedoxNote & { file: string }) => `- ${n.title ? `"${n.title}" ` : ''}(${n.id}) · profile ${n.profile ?? '?'} · ${n.first ?? '(empty)'} · ${n.file}`;

/** 📝 the list on the Retrox start page (D-717) */
export const pendingNotes = (): RedoxNote[] => listNotes(titleOf).map(({ path: _p, text: _t, ...n }) => n).sort((a, b) => b.at - a.at);

export async function retroItemText(id: string): Promise<string | { error: string }> {
  // exact id only (D-696): a prefix could match another item and he'd retro the wrong one
  const pick = retroPicks().find((p) => p.id === id);
  if (!pick) return { error: `${id} is not a done task or a session archived as done (give its exact id)` };
  const out: string[] = [];
  const t = state.tasks[id];
  let sessionIds: string[];
  if (t) {
    sessionIds = Object.entries(state.sessions).filter(([, m]) => m.taskId === id).map(([s]) => s);
    out.push(
      `# 📝 Task "${t.title}" (${id})`,
      `created ${day(t.createdAt)} · started ${day(t.startedAt) || '—'} · done ${day(t.doneAt ?? t.archived?.at) || '—'}${t.due ? ` · due ${day(t.due)}` : ''}${t.repeat ? ' · 🔁 repeats' : ''}`,
      `time spent: ${state.ledger[id]?.focusMin ?? '?'} min${t.learning ? ' · ☑️ was new to them' : ''}${t.tags?.length ? ` · tags ${tagNames(t.tags).map((n) => `#${n}`).join(' ')}` : ''}`,
      t.notes ? `notes: ${t.notes}` : '',
      t.leftOff ? `📍 left-off note: ${t.leftOff}` : '',
      `steps (now): ${t.subtasks.length ? '' : '(none)'}`,
      ...t.subtasks.map((s) => `  ${s.done ? '✅' : '⬜'} ${s.blocker ? '🚧 ' : ''}${s.title}`),
      t.links?.length ? `links: ${t.links.map((l) => l.kind).join(', ')}` : '',
    );
  } else {
    sessionIds = [id];
    const m = state.sessions[id];
    out.push(`# ${pick.emoji} Session "${pick.title}" (${id})`, `archived as done ${day(m?.archived?.at ?? pick.at)}${m?.leftOff ? `\n📍 left-off note: ${m.leftOff}` : ''}${state.ledger[id] ? `\ntime spent: ${state.ledger[id].focusMin} min` : ''}`);
  }
  out.push('', '## 🕰️ Audit log (what changed when; steps added / ticked, 🚧 blockers, notes, due…)');
  const log = [id, ...(t ? sessionIds : [])].flatMap((x) => readAudit(x).map((l) => ({ ...l, who: x })));
  log.sort((a, b) => a.t - b.t);
  out.push(...(log.length ? log.map((l) => (l.who === id ? fmtAudit(l) : `${fmtAudit(l)}  (session ${l.who.slice(0, 8)})`)) : ['(nothing logged: the log started in Phase 15)']));
  out.push('', `## 💬 Its chats (${sessionIds.length})`);
  if (!sessionIds.length) out.push('(no Claude sessions were linked to it)');
  for (const sid of sessionIds) {
    const file = fileOf(sid);
    const a = state.sessionAnimals[sid];
    out.push('', `### ${a ? `${a.emoji} ${a.name}` : 'session'} ${sid}`);
    if (!file) {
      out.push('❗ chat file gone (Claude cleans old chats): work from the steps + audit log');
      continue;
    }
    out.push(`full chat (Read it only where the digest isn't enough): ${file}`, await digest(file));
  }
  // 📝 pending notes (D-718, D-750): this item's in full; the others as one line each, opened only if they help
  const all = listNotes(titleOf);
  const mine = all.filter((n) => n.id === id);
  out.push('', `## ♾️ Redox notes for this item (${mine.length})`);
  if (!mine.length) out.push('(none)');
  for (const n of mine) out.push(`### ${n.file} (profile ${n.profile ?? '?'})`, n.text.slice(0, 20_000));
  const others = all.filter((n) => n.id !== id).sort((a, b) => b.at - a.at);
  if (others.length) {
    out.push('', `## 📝 Other pending notes (${others.length}; open one with Read only if it helps: ${REDOX_DIR})`);
    out.push(...others.slice(0, 60).map(noteLine));
    if (others.length > 60) out.push(`… ${others.length - 60} older ones`);
  }
  const r = retros()[id];
  // which profile to read first (D-595): the one it went into last time, else the best tag match
  const s = suggestProfiles(id);
  out.push('', '## ♾️ Redox profiles');
  if (!s.profiles.length) out.push('(none yet: this retro makes the first one)');
  else {
    if (r?.profile) out.push(`Last time this item went into: ${r.profile}`);
    out.push(`This item's tags: ${s.tags.length ? s.tags.map((n) => `#${n}`).join(' ') : '(none)'}`);
    out.push(...s.profiles.map((p) => `- ${p.name} (${p.score.toFixed(2)}, ${p.items} item${p.items === 1 ? '' : 's'}): ${p.line} → ${profileDir(p.name)}`));
    out.push('Read the router index + the best fit only; open another profile only if it fits better.');
  }
  if (r?.before) out.push('', `⚠️ You retro'd this item before (${day(r.before)}); that chat is gone, so you start from scratch. You may ask why it's back.`);
  return out.filter((x) => x !== '').join('\n');
}

// ---- process -----------------------------------------------------------------------------------------------------
function ensureHome(): void {
  fs.mkdirSync(RETROX_HOME, { recursive: true });
  const persona = fs.readFileSync(path.join(REPO_DIR, 'retrox-home', 'persona.md'), 'utf8').replaceAll('{{REDOX}}', REDOX_DIR);
  // the app's, rewritten every start (like Lazer's, D-204). Not CLAUDE.md: without "user" settings Claude never loads that
  // file (tested), so it goes in as an appended system prompt instead, on every start and every resume
  fs.writeFileSync(PERSONA, persona);
  fs.copyFileSync(path.join(REPO_DIR, 'scripts', 'stagent.mjs'), path.join(RETROX_HOME, 'stagent.mjs'));
  // 🔰 D-905: Anthropic's own advice on models + effort, next to his persona; he reads it when he picks a step's model
  fs.copyFileSync(path.join(REPO_DIR, 'retrox-home', 'model-guide.md'), path.join(RETROX_HOME, 'model-guide.md'));
}

function start(r: RetroMeta): ChildProcessWithoutNullStreams {
  const exe = claudeExe();
  if (!exe) throw new Error('claude.exe not found: install the Claude Code extension in VSCode (or set VS_STAGENT_CLAUDE_EXE)');
  ensureHome();
  procCost = 0;
  const resume = chatExists(r);
  const args = [
    '-p',
    '--output-format', 'stream-json', '--verbose',
    '--input-format', 'stream-json',
    '--include-partial-messages',
    '--setting-sources', 'project,local', // not "user": none of your skills load here, so ♾️ Redox can't run in his chat (D-534)
    '--strict-mcp-config', // never MCP, no switch (D-536)
    '--tools', 'Read', 'Grep', 'Glob', 'Bash', 'AskUserQuestion', // reads only; Bash is for `stagent retro` and nothing else · ❓ multiple choice (D-1111)
    '--permission-prompt-tool', 'stdio', // only so ❓ reaches the page: any other tool that asks is refused here, no Allow cards
    '--allowedTools', 'Bash(node stagent.mjs retro:*)',
    '--add-dir', path.join(CLAUDE_DIR, 'projects'), // Claude's chats, without asking (D-535)
    // ♾️ he's the author: reads the router + every profile, never runs them (D-534) · 🎬 and reads your skills too, to
    // see whether one he suggested exists yet and to suggest updating one of yours (D-743, D-744). Read-only tools only.
    ...(fs.existsSync(SKILLS_DIR) ? ['--add-dir', SKILLS_DIR] : []),
    '--append-system-prompt-file', PERSONA,
    '--model', state.settings.retroxModel,
    ...(resume ? ['--resume', r.sessionId] : ['--session-id', r.sessionId]),
  ];
  const p = spawn(exe, args, {
    cwd: RETROX_HOME,
    windowsHide: true,
    env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: ENTRYPOINT, VS_STAGENT_PORT: String(process.env.PORT ?? 4777) },
  });
  readline.createInterface({ input: p.stdout }).on('line', onLine);
  let err = '';
  p.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
  p.on('close', (code) => {
    if (proc === p) (proc = undefined), closeAsks('gone'); // a quiet restart already closed them, and may have new ones
    if (status !== 'idle' || code) {
      lastError = code ? `Retrox stopped (exit ${code}). ${err.trim().split('\n').slice(-2).join(' ')}`.slice(0, 300) : undefined;
      status = 'idle';
    }
    notify();
  });
  return p;
}

const lastAssistant = () => {
  const it = items[items.length - 1];
  return it?.kind === 'assistant' && it.streaming ? it : undefined;
};
const push = (it: LazerItem) => {
  items.push(it);
  if (items.length > MAX_ITEMS) items = items.slice(-MAX_ITEMS);
};

function onLine(line: string): void {
  let m: any;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (noteStreamLine(m)) return; // ⛽ (D-648)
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
    if (a) a.streaming = false;
    const text = (m.message?.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
    if (text && !a) push({ kind: 'assistant', text, at: Date.now() });
    else if (text && a) a.text = text;
    for (const c of m.message?.content ?? []) if (c.type === 'tool_use' && c.name !== 'AskUserQuestion') push({ kind: 'tool', id: c.id, name: c.name, input: summarize(c.name, c.input), at: Date.now() });
    status = 'thinking';
    notify();
    return;
  }
  if (m.type === 'user') {
    for (const c of m.message?.content ?? []) {
      if (c.type !== 'tool_result') continue;
      const t = items.find((x) => x.kind === 'tool' && x.id === c.tool_use_id);
      if (t && t.kind === 'tool') (t.ok = !c.is_error, (t.output = toText(c.content).slice(0, 600)));
    }
    notify();
    return;
  }
  if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
    const qs = m.request.tool_name === 'AskUserQuestion' ? questionsOf(m.request.input) : undefined;
    if (!qs) {
      // read-only on purpose: everything else that asks is refused, as before he had a way to ask (D-535)
      write({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { behavior: 'deny', message: 'Not allowed in Retrox: read-only.' } } });
      return;
    }
    asks.set(m.request_id, m.request.input);
    push(questionItem(m.request_id, qs));
    status = 'waiting';
    notify();
    return;
  }
  if (m.type === 'result') {
    const a = lastAssistant();
    if (a) a.streaming = false;
    status = 'idle';
    if (m.is_error && m.result) lastError = String(m.result).slice(0, 300);
    const spent = costDelta(m.total_cost_usd, procCost);
    procCost += spent;
    const r = box().open ? retros()[box().open!] : undefined;
    if (spent && r) (r.cost = Math.round((r.cost + spent) * 10_000) / 10_000, logSpend(spent, 'retrox')); // 💰 D-540
    saveState();
    notify();
    if (!m.is_error) afterReply();
  }
}

function stop(): void {
  const p = proc;
  proc = undefined;
  closeAsks('gone');
  if (p) {
    p.stdin.end();
    setTimeout(() => p.kill(), 1500);
  }
  status = 'idle';
}

/** The kick-off line, the 🧪 / 🔀 messages and ✅ Final are ours, not your words: notes in the chat. */
const ours = (t: string) => t.startsWith(KICKOFF) || t.startsWith(CHECKS) || t.startsWith(MERGE);
const shape = (list: LazerItem[]): LazerItem[] =>
  list.map((it) => {
    if (it.kind !== 'user') return it;
    if (ours(it.text)) return { kind: 'note', text: it.text.split('\n')[0], at: it.at };
    const cut = it.text.indexOf(`\n\n${CONTEXT_MARK}`); // a chat read back: your words, not the context we added
    return cut > 0 ? { ...it, text: it.text.slice(0, cut) } : it;
  });

// ---- actions from the page ---------------------------------------------------------------------------------------
/** `full` = your words + the context for your / and @ mentions (he gets it all, the bubble shows only your words) */
export function sendToRetrox(text: string, full?: string, files?: unknown): { ok: boolean; message?: string } {
  const r = box().open ? retros()[box().open!] : undefined;
  if (!r) return { ok: false, message: 'Pick a done item first.' };
  if (status === 'thinking') return { ok: false, message: 'Retrox is still answering.' };
  if (status === 'waiting') return { ok: false, message: 'Answer his question on the card above first.' };
  const up = saveUploads('retrox', files); // 📎 (D-1111)
  if (!up.ok) return up;
  const t = text.trim() || (up.rel.length ? 'See the attached file' + (up.rel.length > 1 ? 's.' : '.') : '');
  if (!t) return { ok: false, message: 'Say something.' };
  // the results go to him the moment they're in: a message of yours in between would land in the middle
  if (r.checks?.status === 'running' && !t.startsWith(CHECKS)) return { ok: false, message: '🧪 The checks are running: wait a moment.' };
  try {
    proc ??= start(r);
  } catch (e) {
    lastError = (e as Error).message;
    notify();
    return { ok: false, message: lastError };
  }
  lastError = undefined;
  push(ours(t) ? { kind: 'note', text: t.split('\n')[0], at: Date.now() } : { kind: 'user', text: t, ...(up.rel.length ? { files: up.rel } : {}), at: Date.now() });
  status = 'thinking';
  const content: ContentBlock[] = [{ type: 'text', text: (full?.trim() || t) + attachLines(up.rel) }, ...up.images];
  write({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
  notify();
  return { ok: true };
}

/** Open a retro: its old chat when it still exists (read back, no process yet), else a new chat that starts right away. null = back to the picker. */
export function openRetro(id: string | null): { ok: boolean; message?: string } {
  if (!id) {
    stop();
    delete box().open;
    openPick = undefined;
    items = [];
    lastError = undefined;
    saveState();
    notify();
    return { ok: true };
  }
  const pick = retroPicks().find((p) => p.id === id);
  if (!pick) return { ok: false, message: 'Only done tasks and sessions archived as done can be retro’d.' };
  if (pick.hidden) return { ok: false, message: 'Your lens hides that item.' };
  if (box().open === id && openPick) return { ok: true };
  stop();
  box().open = id;
  openPick = pick;
  lastError = undefined;
  const r = retros()[id];
  if (chatExists(r)) {
    r!.seen ??= fingerprints(); // a retro from before 🔀: "read" = now
    items = shape(historyFrom(chatFile(r!.sessionId), MAX_ITEMS));
    saveState();
    notify();
    return { ok: true };
  }
  // first time, or the old chat is gone: he starts from scratch and only knows he did it before (D-537)
  const before = r?.writtenAt ?? r?.before;
  retros()[id] = { sessionId: randomUUID(), kind: pick.kind, startedAt: Date.now(), cost: 0, seen: fingerprints(), ...(before ? { before } : {}) };
  items = [];
  saveState();
  return sendToRetrox(
    [
      `${KICKOFF}${pick.emoji} ${pick.title}`,
      `item: ${id} (${pick.kind}, finished ${day(pick.at)})`,
      `Start with: node stagent.mjs retro item ${id}`,
      before ? `You retro'd this item before (${day(before)}); that chat is gone.` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

/** ❓ your answers to his question card (question → label, or your own words); null = you skipped it */
export function answerRetroxQuestion(requestId: string, raw: unknown): { ok: boolean; message?: string } {
  const input = asks.get(requestId);
  const it = items.find((x) => x.kind === 'question' && x.requestId === requestId);
  if (!input || it?.kind !== 'question') return { ok: false, message: 'That question is gone.' };
  const answers = raw === null ? undefined : cleanAnswers(it.questions, raw);
  if (raw !== null && !answers) return { ok: false, message: 'Answer every question first.' };
  asks.delete(requestId);
  const response = answers
    ? { behavior: 'allow', updatedInput: { ...(input as object), answers } }
    : { behavior: 'deny', message: 'The user skipped the question. Ask it in plain words, or go on without it.' };
  write({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response } });
  Object.assign(it, answers ? { answers, outcome: 'answered' } : { outcome: 'skipped' });
  status = asks.size ? 'waiting' : 'thinking';
  notify();
  return { ok: true };
}

function closeAsks(outcome: 'skipped' | 'gone'): void {
  for (const it of items) if (it.kind === 'question' && asks.has(it.requestId) && !it.outcome) it.outcome = outcome;
  asks.clear();
}

export function interruptRetrox(): void {
  if (!proc) return;
  closeAsks('skipped');
  write({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } });
  push({ kind: 'note', text: '⏹ interrupted', at: Date.now() });
  notify();
}

/** ⚙ his model changed: the next message restarts him on it (the chat resumes) */
export function restartRetrox(): void {
  stop();
  notify();
}

/** 🗑️ the open retro's whole chat goes to the Recycle Bin (D-767). Written before → it keeps its ♾️ mark + profile
 *  (and shows as ❗ chat gone); never written → as if never started. Back to the list. */
export async function deleteRetro(): Promise<{ ok: boolean; message?: string }> {
  const id = box().open;
  const r = id ? retros()[id] : undefined;
  if (!id || !r) return { ok: false, message: 'No retro open.' };
  if (r.checks?.status === 'running') return { ok: false, message: '🧪 The checks are running: wait a moment.' };
  stop();
  const file = chatFile(r.sessionId);
  if (fs.existsSync(file)) await recycle(file);
  const written = r.writtenAt ?? r.before;
  if (written) retros()[id] = { sessionId: r.sessionId, kind: r.kind, startedAt: r.startedAt, cost: r.cost, before: written, ...(r.profile ? { profile: r.profile } : {}) };
  else delete retros()[id];
  return openRetro(null);
}

/** 🧨 his retros were cleared (D-667): nothing left on the tab */
export function resetRetrox(): void {
  stop();
  items = [];
  openPick = undefined;
  lastError = undefined;
  notify();
}

/** On server start: the retro that was on screen, read back from its chat file. */
export function initRetrox(): void {
  // 🧪 a checker run the restart cut off would say "running" forever and lock his chat + Write
  for (const r of Object.values(retros()))
    if (r.checks?.status === 'running') (r.checks.status = 'error'), (r.checks.error = 'Interrupted by a restart: press ✅ Final again.'), saveState();
  const id = box().open;
  if (!id) return;
  openPick = retroPicks().find((p) => p.id === id);
  const r = retros()[id];
  if (!openPick || !r) return void delete box().open;
  items = shape(historyFrom(chatFile(r.sessionId), MAX_ITEMS));
  notify();
}

/** `profile` = you picked another existing profile: his files were written for his own pick, so he answers again (D-598) */
export function finalRetro(profile?: string): { ok: boolean; message?: string } {
  const n = profile ? cleanName(profile) : undefined;
  if (n && !profiles()[n]) return { ok: false, message: `No profile called ${n}.` };
  const r = box().open ? retros()[box().open!] : undefined;
  // a checker run cut off (or stuck) must never lock ✅ Final out: Final starts over
  if (r?.checks?.status === 'running') (r.checks.status = 'error'), (r.checks.error = 'Stopped: a new ✅ Final came.');
  const res = sendToRetrox(n ? `${FINAL} → ${n}` : FINAL);
  if (res.ok && r) (r.final = true), saveState(); // 🧪 his answer to it = round 1 of up to 3 (D-747)
  return res;
}

// ---- 🔀 the profile changed on disk since this retro opened (D-693, D-756) ----------------------------------------------
// The server never sees his Read calls, so "when he read it" = when the retro opened. A fingerprint per profile then;
// at Write a different one means another retro (or you) wrote it since, and his whole-file answer would undo that.
function fingerprint(name: string): string {
  const dir = profileDir(name);
  if (!fs.existsSync(dir)) return '';
  const h = createHash('sha1');
  for (const f of mdFiles(dir).sort()) h.update(f).update('\0').update(fs.readFileSync(path.join(dir, f))).update('\0');
  return h.digest('hex').slice(0, 16);
}
const fingerprints = (): Record<string, string> => Object.fromEntries(Object.keys(profiles()).map((n) => [n, fingerprint(n)]));

/** the profiles his answer touches that changed since the retro opened ('' = didn't exist then) */
function staleOf(r: RetroMeta, b: Block): string[] {
  if (!r.seen) return [];
  return [b.profile, b.renameOf, ...b.mergeFrom].filter((n): n is string => !!n && fingerprint(n) !== (r.seen![n] ?? ''));
}

/** [Merge latest]: he re-reads what changed and answers again; the checks run again on that answer */
export function mergeLatest(): { ok: boolean; message?: string } {
  const r = box().open ? retros()[box().open!] : undefined;
  const block = latestBlock();
  const b = block === undefined ? undefined : parseBlock(block);
  if (!r || !b || typeof b === 'string') return { ok: false, message: 'Nothing to merge yet.' };
  const names = staleOf(r, b);
  if (!names.length) return { ok: false, message: 'Nothing changed since he read it.' };
  const res = sendToRetrox(
    `${MERGE} ${names.join(', ')} changed on disk since this retro opened (another retro or the user wrote it). Read its files again now, merge your changes into what's there, and send your whole \`\`\`\`redox answer again.`,
  );
  if (!res.ok) return res;
  for (const n of names) (r.seen ??= {})[n] = fingerprint(n);
  r.final = true;
  saveState();
  return res;
}

// ---- 🧪 profile checks (D-690…D-694, D-746…D-748) -----------------------------------------------------------------------
// ✅ Final → his ````redox answer (with checks.md) → a fresh agent that sees ONLY the new documents' text and the
// questions answers them → he labels each ✅ / ✏️ / ❌ in a ```checks block → a ❌ blocks Write. If he changes his
// answer, the checks run again, at most 3 rounds per ✅ Final.
const CHECKS = '🧪 Checks';
const MERGE = '🔀 Merge latest:';
const MAX_ROUNDS = 3;
const CHECKER = `You test a workflow document. Answer each numbered question using ONLY the documents given, never your own knowledge.
If the documents don't say, answer exactly: not in the documents.
One or two short sentences per answer. Reply with nothing but one line per question: "1. <answer>".`;
// "1 ✅", "- 2 ✏️ why", "**3** ❌: why", "4: ✅" — he isn't always tidy, and a missed label locks Write
const LABEL_RE = /^[-*#>\s]*\**(\d+)\**\s*[.):]?\s*(✅|✏️|✏|❌)\s*[:—–-]?\s*(.*)$/;

/** his ✅ / ✏️ / ❌ for the checks, from a ```checks block, or from plain lines when he forgot the fence */
function readLabels(c: RetroChecks, said: string): number {
  const fenced = said.match(/```checks[^\n]*\n([\s\S]*?)```/)?.[1];
  let n = 0;
  for (const l of (fenced ?? said).split('\n')) {
    const m = l.trim().match(LABEL_RE);
    const x = m && c.results[Number(m[1]) - 1];
    if (x) (x.label = m[2] === '✏' ? '✏️' : (m[2] as RetroCheck['label'])), (x.why = m[3]?.replace(/\*+$/, '').trim() || undefined), n++;
  }
  return n;
}

/** checks.md: "Q: …" then "A: …" (both may run over several lines) */
function parseChecks(text: string): { q: string; a: string }[] {
  const out: { q: string; a: string }[] = [];
  let cur: { q: string; a: string } | undefined;
  let into: 'q' | 'a' = 'q';
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    const q = l.match(/^(?:[-*]\s*|\d+[.)]\s*)?\**Q\**\s*\d*\s*[:：]\s*(.*)$/i);
    const a = l.match(/^(?:[-*]\s*)?\**A\**\s*\d*\s*[:：]\s*(.*)$/i);
    if (q) (out.push((cur = { q: q[1], a: '' })), (into = 'q'));
    else if (a && cur) (cur.a = a[1]), (into = 'a');
    else if (l && cur && !/^#/.test(l)) cur[into] += ` ${l}`;
  }
  return out.filter((x) => x.q && x.a).slice(0, 20);
}

/** the profile's documents as they'd be after Write (checks.md left out: it holds the answers, D-746) */
function docsAfter(b: Block): Map<string, string> {
  const src = profileDir(b.renameOf ?? b.profile);
  const docs = new Map(mdFiles(src).map((f) => [f, read(path.join(src, f)) ?? '']));
  for (const o of b.ops) o.del ? docs.delete(o.path) : docs.set(o.path, o.text);
  for (const k of [...docs.keys()]) if (k.toLowerCase() === 'checks.md') docs.delete(k);
  return docs;
}

function checksText(b: Block): string | undefined {
  const own = b.ops.find((o) => o.path.toLowerCase() === 'checks.md');
  if (own) return own.del ? undefined : own.text;
  return read(path.join(profileDir(b.renameOf ?? b.profile), 'checks.md'));
}

/** After each of his replies: label the checks he was asked about, or start new ones on a new answer. */
function afterReply(): void {
  const id = box().open;
  const r = id ? retros()[id] : undefined;
  const block = latestBlock();
  if (!r || block === undefined) return;
  const key = blockKey(block);
  const c = r.checks;
  const fresh = !!r.final; // this reply answers a ✅ Final / 🔀 Merge latest
  r.final = false;
  saveState();
  // labels: any reply may carry them while some are missing for this answer (not only the one right after 🧪)
  if (c && c.key === key && (c.status === 'labelling' || (c.status === 'done' && c.results.some((x) => !x.label)))) {
    const said = [...items].reverse().find((it) => it.kind === 'assistant')?.text ?? '';
    if (readLabels(c, said) || c.status === 'labelling') c.status = 'done';
    saveState();
    if (!fresh) return notify();
  }
  if (r.writtenKey === key) return notify(); // already written: nothing to check
  // the same answer again: already checked, unless a new ✅ Final follows a run that failed or hit the cap
  if (c && c.key === key && !(fresh && (c.status === 'error' || c.status === 'stopped'))) return notify();
  if (!fresh && !c) return; // checks start with ✅ Final (D-690), never on a block from ordinary chat
  const b = parseBlock(block);
  if (typeof b === 'string' || checkBlock(b)) return notify(); // the page shows what's wrong with it
  const round = fresh || !c ? 1 : c.round + 1;
  if (round > MAX_ROUNDS) {
    r.checks = { key, round, status: 'stopped', results: [] };
    saveState();
    return notify();
  }
  void runChecks(id!, r, b, key, round);
}

/** 🎬 the skills of yours this profile points at ("run `/deploy-check`") that carry a checks.md (D-745, D-762) */
function skillsUsed(docs: Map<string, string>): { name: string; docs: [string, string][]; checks: { q: string; a: string }[] }[] {
  const names = new Set<string>();
  for (const t of docs.values()) for (const m of t.matchAll(/(?:^|[\s`(])\/([a-z0-9][a-z0-9-]{1,60})\b/g)) names.add(m[1]);
  return [...names].flatMap((name) => {
    const dir = path.join(SKILLS_DIR, name);
    if (name.startsWith('redox') || !fs.existsSync(path.join(dir, 'checks.md'))) return [];
    const checks = parseChecks(read(path.join(dir, 'checks.md')) ?? '');
    if (!checks.length) return [];
    return [{ name, checks, docs: mdFiles(dir, '').concat(fs.existsSync(path.join(dir, 'SKILL.md')) ? ['SKILL.md'] : []).filter((f) => f.toLowerCase() !== 'checks.md').map((f): [string, string] => [`skill /${name}: ${f}`, read(path.join(dir, f)) ?? '']) }];
  });
}

async function runChecks(id: string, r: RetroMeta, b: Block, key: string, round: number): Promise<void> {
  const qs = parseChecks(checksText(b) ?? '');
  // 🎬 a skill the profile uses brings its own checks along, answered from the skill's own files (D-762)
  const docMap = docsAfter(b);
  const skills = skillsUsed(docMap);
  for (const s of skills) for (const [f, t] of s.docs) docMap.set(f, t);
  const own = qs.length; // the profile's own checks are required; a skill's come on top
  qs.push(...skills.flatMap((s) => s.checks.map((c) => ({ q: `[/${s.name}] ${c.q}`, a: c.a }))));
  if (!own) {
    r.checks = { key, round, status: 'error', error: 'His answer has no checks.', results: [] };
    saveState();
    notify();
    sendToRetrox(`${CHECKS}: your answer has no checks. Add a checks.md to your whole \`\`\`\`redox answer (Q: / A: pairs, see your instructions) and send it again.`);
    return;
  }
  const c: RetroChecks = { key, round, status: 'running', results: qs.map((x) => ({ q: x.q, want: x.a })) };
  r.checks = c;
  saveState();
  notify();
  const docs = [...docMap].map(([f, t]) => `=== ${f} ===\n${t}`).join('\n\n').slice(0, 150_000);
  try {
    const res = await runHeadless({
      agent: 'redox-checker',
      systemPrompt: CHECKER,
      // the questions only, never the expected answers; no tools, so no skill of yours can fire either (D-746)
      input: `${docs}\n\n=== Questions ===\n${qs.map((x, i) => `${i + 1}. ${x.q}`).join('\n')}`,
      model: state.settings.checkerModel,
      timeoutMs: 180_000,
    });
    if (res.costUsd) (r.cost = Math.round((r.cost + res.costUsd) * 10_000) / 10_000, logSpend(res.costUsd, 'retrox'));
    let n = -1;
    for (const l of res.text.split('\n')) {
      const m = l.match(/^\s*(\d+)[.)]\s*(.*)$/);
      if (m) n = Number(m[1]) - 1;
      const x = c.results[n];
      if (x) x.got = `${x.got ? `${x.got} ` : ''}${(m ? m[2] : l).trim()}`.trim();
    }
  } catch (e) {
    c.status = 'error';
    c.error = `The checker failed: ${(e as Error).message}`.slice(0, 300);
  }
  if (r.checks !== c) return; // a newer answer took over meanwhile
  if (c.status === 'error' || box().open !== id) {
    if (c.status !== 'error') (c.status = 'error'), (c.error = 'You left the retro while the checks ran: press ✅ Final again.');
    saveState();
    return notify();
  }
  c.status = 'labelling';
  saveState();
  const list = c.results.map((x, i) => `${i + 1}. Q: ${x.q}\n   expected: ${x.want}\n   got: ${x.got || '(no answer)'}`).join('\n');
  const sent = sendToRetrox(
    `${CHECKS}, round ${round}/${MAX_ROUNDS}: a fresh agent read only your new files and answered these.\n` +
      'Label every one in a ```checks block, one line each: `<n> ✅` (same as expected) · `<n> ✏️ <why>` (changed on purpose: which part of this retro decided it) · `<n> ❌ <what broke>`.\n' +
      'A ❌ blocks Write. To fix one, change the files and send your whole ````redox answer again (the checks run again); if an expected answer is out of date on purpose, update it in checks.md in that answer.\n\n' +
      list,
  );
  if (!sent.ok) (c.status = 'error'), (c.error = sent.message);
  saveState();
  notify();
}

/** why Write is off for this answer, or nothing */
function writeBlock(r: RetroMeta, b: Block, key: string): string | undefined {
  if (staleOf(r, b).length) return '🔀 This profile changed since the retro opened: [Merge latest] first.';
  const c = r.checks;
  if (!c || c.key !== key) return '🧪 The checks haven’t run on this answer yet.';
  if (c.status === 'running') return '🧪 The checks are running…';
  if (c.status === 'labelling') return '🧪 Waiting for Retrox to label the checks…';
  if (c.status === 'stopped') return `🧪 ${MAX_ROUNDS} rounds of checks done: talk to Retrox, then press [✅ Final] again.`;
  if (c.status === 'error') return `🧪 ${c.error ?? 'The checks failed.'}`;
  if (c.results.some((x) => !x.label)) return '🧪 Retrox didn’t label every check: ask him to.';
  if (c.results.some((x) => x.label === '❌')) return '🧪 A check is ❌ broken: ask Retrox to fix it.';
}

// ---- ♾️ Redox: what he wants to write, as a diff; VS-Stagent writes it on your click (D-516, D-517, D-535, D-559) ----
// A router + one skill per profile (D-587…D-599). His block names the profile first; file paths are relative to it:
//   --- profile: ui-update "Changing how a page on my website looks"
//   --- rename: web-ui -> ui-update        (optional: the profile used to be called web-ui)
//   --- merge: css-fix -> ui-update        (optional: css-fix's files are folded in here; it goes away)
//   --- file: README.md / --- delete: old.md / --- delete: notes-<id>.md (a note in the router's folder)
const REDOX_RE = /````redox[^\n]*\n([\s\S]*?)\n````/g;
const MAX_FILES = 60;
const MAX_FILE = 200_000;
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/; // a skill name is lowercase + hyphens; ours adds "redox-" (D-597)
const profiles = () => (state.redox ??= { profiles: {} }).profiles;
const hasProfile = (name: string) => !!profiles()[name] || fs.existsSync(profileDir(name));
const cleanName = (raw: string) => raw.trim().replace(/^redox-/, '').toLowerCase();
const nameError = (n: string) => (NAME_RE.test(n) && n.length <= 40 ? undefined : `"${n}" can't be a profile name: lowercase letters, digits and single hyphens, 40 at most`);

function latestBlock(): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind !== 'assistant' || it.streaming) continue;
    const all = [...it.text.matchAll(REDOX_RE)];
    if (all.length) return all[all.length - 1][1];
  }
  return undefined;
}

/** "README.md", "deploy/steps.md": inside the profile, markdown only, never the skill's own front page (ours) */
function safePath(raw: string): string | undefined {
  const p = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p || /^[a-zA-Z]:|^\//.test(p) || p.split('/').some((s) => !s || s === '.' || s === '..')) return undefined;
  if (!/\.md$/i.test(p) || p.toLowerCase() === 'skill.md') return undefined;
  return p;
}

type Op = { path: string; del: boolean; text: string };
type Block = { profile: string; line?: string; renameOf?: string; mergeFrom: string[]; ops: Op[] };

function parseBlock(block: string): Block | string {
  const b: Block = { profile: '', mergeFrom: [], ops: [] };
  let cur: Op | undefined;
  for (const line of block.split('\n')) {
    const p = line.match(/^--- profile: (\S+)(?:\s+"(.*)")?\s*$/);
    const rm = line.match(/^--- (rename|merge): (\S+)\s*->\s*(\S+)\s*$/);
    const h = line.match(/^--- (file|delete): (.+?)\s*$/);
    if (p) {
      if (b.profile) return 'The Redox block names two profiles: one retro goes into one profile.';
      b.profile = cleanName(p[1]);
      b.line = p[2]?.trim() || undefined;
      cur = undefined;
    } else if (rm) {
      const [from, to] = [cleanName(rm[2]), cleanName(rm[3])];
      if (to !== b.profile) return `"--- ${rm[1]}" must end in this block's profile (${b.profile || 'none named yet'}).`;
      if (from === to) return `Can't ${rm[1]} ${from} into itself.`;
      if (rm[1] === 'rename') b.renameOf = from;
      else b.mergeFrom.push(from);
      cur = undefined;
    } else if (h) {
      if (!b.profile) return 'The Redox block must start with a "--- profile: <name> \\"<when it applies>\\"" line.';
      // 📝 notes are VS-Stagent's to clean up, never his (D-719, D-758)
      // only a delete of a note that lives in the router and NOT in the profile: a profile file may well be called notes-…
      const name = h[2].trim();
      if (h[1] === 'delete' && isNoteFile(name) && !fs.existsSync(path.join(profileDir(b.renameOf ?? b.profile), name)) && fs.existsSync(path.join(REDOX_DIR, name)))
        return `Retrox tried to delete a ♾️ Redox note (${name}). Notes are cleaned up by VS-Stagent, never by him: ask him to drop that line.`;
      const path_ = safePath(h[2]);
      if (!path_) return `Retrox named a file outside the profile, not a .md file, or SKILL.md (VS-Stagent's): ${h[2]}`;
      cur = { path: path_, del: h[1] === 'delete', text: '' };
      b.ops.push(cur);
    } else if (cur) {
      if (!cur.del) cur.text += line + '\n';
    } else if (line.trim()) return 'The Redox block must start with a "--- profile: <name> \\"<when it applies>\\"" line.';
  }
  if (!b.profile) return 'The Redox block names no profile ("--- profile: <name> \\"<when it applies>\\"").';
  const bad = nameError(b.profile);
  if (bad) return bad;
  for (const o of b.ops) o.text = o.text.replace(/^\n+/, '').replace(/\n+$/, '\n');
  if (b.ops.length > MAX_FILES) return `Too many files (${b.ops.length})`;
  if (b.ops.some((o) => o.text.length > MAX_FILE)) return 'One file is too big';
  return b;
}

/** What only holds BEFORE Write (afterwards the renamed / merged profiles are gone on purpose). */
function checkBlock(b: Block): string | undefined {
  for (const m of [b.renameOf, ...b.mergeFrom]) if (m && !hasProfile(m)) return `There's no profile called ${m}.`;
  if (b.renameOf && hasProfile(b.profile)) return `Can't rename ${b.renameOf} to ${b.profile}: that profile exists (merge it instead).`;
  if (!b.line && !hasProfile(b.profile) && !b.renameOf) return `New profile ${b.profile} needs its one line: --- profile: ${b.profile} "<when it applies>"`;
}

const read = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : undefined);
/** every .md under a folder, relative to it (the profile's SKILL.md is ours, left out) */
const blockKey = (block: string) => createHash('sha1').update(block).digest('hex').slice(0, 12);
function mdFiles(dir: string, sub = ''): string[] {
  if (!fs.existsSync(path.join(dir, sub))) return [];
  return fs.readdirSync(path.join(dir, sub), { withFileTypes: true }).flatMap((e) => {
    const rel = sub ? `${sub}/${e.name}` : e.name;
    if (e.isDirectory()) return mdFiles(dir, rel);
    return /\.md$/i.test(e.name) && rel.toLowerCase() !== 'skill.md' ? [rel] : [];
  });
}
const asLines = (t: string, sign: '+' | '-') => t.replace(/\n$/, '').split('\n').map((s) => ({ t: sign, s }));

export function redoxChanges(): RedoxPlan | { error: string } | null {
  const block = latestBlock();
  if (block === undefined) return null;
  const b = parseBlock(block);
  if (typeof b === 'string') return { error: b };
  const key = blockKey(block);
  const r = box().open ? retros()[box().open!] : undefined;
  // already written → compare with where it went (you may have renamed it); a rename reads the old folder
  const written = !!r && r.writtenKey === key;
  const bad = written ? undefined : checkBlock(b);
  if (bad) return { error: bad };
  const to = written && r.profile ? r.profile : b.profile;
  const from = profileDir(written ? to : (b.renameOf ?? b.profile));
  const changes = b.ops.flatMap((o): RedoxChange[] => {
    const shown = o.path;
    const old = read(path.join(from, o.path));
    if (o.del) return old === undefined ? [] : [{ path: shown, kind: 'delete', lines: asLines(old, '-') }];
    if (old === undefined) return [{ path: shown, kind: 'new', lines: asLines(o.text, '+') }];
    if (old === o.text) return [{ path: shown, kind: 'same', lines: [] }];
    return [{ path: shown, kind: 'edit', lines: fold(lineDiff(old, o.text)) }];
  });
  for (const m of b.mergeFrom)
    for (const f of mdFiles(profileDir(m))) changes.push({ path: `../redox-${m}/${f}`, kind: 'delete', lines: asLines(read(path.join(profileDir(m), f)) ?? '', '-') });
  const known = profiles();
  return {
    profile: to,
    line: b.line ?? known[to]?.line ?? known[b.renameOf ?? '']?.line ?? '',
    isNew: !written && !hasProfile(b.profile) && !b.renameOf,
    renameOf: b.renameOf,
    mergeFrom: b.mergeFrom.length ? b.mergeFrom.join(', ') : undefined,
    changes,
    key,
    written,
    profiles: Object.entries(known).map(([name, p]) => ({ name, line: p.line })).sort((x, y) => x.name.localeCompare(y.name)),
    checks: r?.checks?.key === key ? r.checks : undefined,
    stale: !written && !!r && staleOf(r, b).length > 0,
    blocked: written || !r ? undefined : writeBlock(r, b, key),
  };
}

/** The router (its front page + `which` / `suggest`), from the app, with this machine's paths. */
function writeBase(): void {
  fs.mkdirSync(REDOX_DIR, { recursive: true });
  const skill = fs.readFileSync(path.join(REPO_DIR, 'retrox-home', 'redox-SKILL.md'), 'utf8').replaceAll('{{DIR}}', REDOX_DIR.replace(/\\/g, '/'));
  fs.writeFileSync(path.join(REDOX_DIR, 'SKILL.md'), skill);
  fs.copyFileSync(path.join(REPO_DIR, 'scripts', 'stagent.mjs'), path.join(REDOX_DIR, 'stagent.mjs'));
}

/** A profile's front page is ours: hidden from Claude's own skill list, so only the router reaches it (D-589, tested on
 *  the CLI 2026-11-22: hidden from the list, the router can still read it, `/redox-<name>` still works by hand). */
function writeProfileSkill(name: string, line: string): void {
  const dir = profileDir(name);
  fs.mkdirSync(dir, { recursive: true });
  const text = fs
    .readFileSync(path.join(REPO_DIR, 'retrox-home', 'redox-profile-SKILL.md'), 'utf8')
    .replaceAll('{{NAME}}', name)
    .replaceAll('{{DESCRIPTION}}', JSON.stringify(`♾️ Redox profile: ${line}`)) // a JSON string is a valid YAML one
    .replaceAll('{{LINE}}', line)
    .replaceAll('{{DIR}}', dir.replace(/\\/g, '/'))
    .replaceAll('{{REDOX}}', REDOX_DIR.replace(/\\/g, '/'));
  fs.writeFileSync(path.join(dir, 'SKILL.md'), text);
}

/** On server start: VS-Stagent's own pages in Redox follow the app's newest instructions, not only after the next Write */
export function refreshRedoxSkills(): void {
  if (!fs.existsSync(REDOX_DIR)) return; // no Redox yet: the first Write makes it
  try {
    writeBase();
    for (const [name, p] of Object.entries(profiles())) if (fs.existsSync(profileDir(name))) writeProfileSkill(name, p.line);
  } catch (e) {
    console.warn(`[redox] couldn't refresh its skill pages: ${(e as Error).message}`);
  }
}

/** The router's index = the profile list, from what VS-Stagent knows: a rename / merge / delete can't leave it stale. */
function writeIndex(): void {
  const list = Object.entries(profiles()).sort(([a], [b]) => a.localeCompare(b));
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const text = [
    '<!-- Written by VS-Stagent from its profile list: edits here don\'t last. -->',
    '# ♾️ Redox profiles',
    '',
    list.length ? 'Each profile is its own skill folder next to this one. Load one: read `../redox-<name>/SKILL.md`.' : 'No profiles yet.',
    '',
    ...(list.length ? ['| Profile | When it applies | Retro\'d items |', '|---|---|---|', ...list.map(([n, p]) => `| \`${n}\` | ${cell(p.line)} | ${p.items.length} |`)] : []),
    '',
  ].join('\n');
  fs.mkdirSync(REDOX_DIR, { recursive: true });
  fs.writeFileSync(path.join(REDOX_DIR, 'index.md'), text);
}

/** Only ever a folder we made: inside the skills folder, called redox-<valid name>. */
function removeProfileDir(name: string): void {
  if (nameError(name)) return;
  const dir = profileDir(name);
  if (path.dirname(dir) === SKILLS_DIR && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

/** `name` = your rename of a NEW profile before Write (D-598); renaming only changes the folder. */
export function writeRedox(key: string, name?: string): { ok: boolean; message?: string; files?: number; auraWins?: Win[] } {
  const id = box().open;
  const r = id ? retros()[id] : undefined;
  const block = latestBlock();
  if (!r || !id || block === undefined) return { ok: false, message: 'Nothing to write: press ✅ Final first.' };
  if (blockKey(block) !== key) return { ok: false, message: 'Retrox changed his answer since you looked: check the diff again.' };
  const b = parseBlock(block);
  if (typeof b === 'string') return { ok: false, message: b };
  const bad = checkBlock(b) ?? writeBlock(r, b, key); // 🧪 a ❌, unlabelled or unrun checks, or 🔀 a changed profile
  if (bad) return { ok: false, message: bad };
  let target = b.profile;
  if (name !== undefined && cleanName(name) !== b.profile) {
    target = cleanName(name);
    if (hasProfile(b.profile) || b.renameOf) return { ok: false, message: `${b.profile} already exists: pick another profile instead of renaming it.` };
    const bad = nameError(target);
    if (bad) return { ok: false, message: bad };
    if (hasProfile(target)) return { ok: false, message: `There's already a profile called ${target}: pick it from the list instead (Retrox writes for it again).` };
  }
  writeBase();
  const all = profiles();
  if (b.renameOf) {
    if (fs.existsSync(profileDir(b.renameOf))) fs.renameSync(profileDir(b.renameOf), profileDir(target));
    if (all[b.renameOf]) (all[target] = all[b.renameOf], delete all[b.renameOf]);
    for (const x of Object.values(retros())) if (x.profile === b.renameOf) x.profile = target;
    renameRuns(b.renameOf, target); // ▶️ its runs' links follow
  }
  const created = !all[target]; // after a rename the old profile carries on: not a new one
  const p = (all[target] ??= { line: '', createdAt: Date.now(), items: [] });
  if (b.line) p.line = b.line;
  for (const m of b.mergeFrom) {
    p.items.push(...(all[m]?.items ?? []).filter((x) => !p.items.some((y) => y.id === x.id)));
    delete all[m];
    removeProfileDir(m);
    for (const x of Object.values(retros())) if (x.profile === m) x.profile = target;
    renameRuns(m, target);
  }
  let n = 0;
  const dir = profileDir(target);
  for (const o of b.ops) {
    const file = path.join(dir, o.path);
    if (o.del) {
      if (fs.existsSync(file)) (fs.unlinkSync(file), n++);
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (read(file) !== o.text) (fs.writeFileSync(file, o.text), n++);
  }
  writeProfileSkill(target, p.line);
  // one retro → one profile (D-588): a retro of the same item into another profile moves it
  for (const x of Object.values(all)) x.items = x.items.filter((y) => y.id !== id);
  const pick = openPick ?? retroPicks().find((x) => x.id === id);
  p.items.push({ id, kind: r.kind, title: pick?.title ?? id, emoji: pick?.emoji ?? '📝', tags: itemTags(id), at: Date.now() });
  writeIndex();
  r.writtenAt = Date.now();
  r.writtenKey = key;
  r.profile = target;
  // 📝 folded in now (under its old name too, after a rename / merge); its notes for other profiles stay pending (D-749)
  for (const n of new Set([target, b.profile, b.renameOf, ...b.mergeFrom])) if (n) deleteNotesOf(id, n);
  r.seen = fingerprints(); // 🔀 his own Write isn't "someone else changed it" for a later ✅ Final in this retro
  stampAura(); // ✨ the reward lands now (D-521)
  saveState();
  push({ kind: 'note', text: `♾️ Written to Redox → ${target}: ${n} file${n === 1 ? '' : 's'} changed`, at: Date.now() });
  notify();
  emit({ type: 'retro:written', id });
  if (created) emit({ type: 'redox:created', profile: target });
  // ✨ which of its wins now carry the aura: the page names their animals in a toast (none = the animal can't be found)
  const auraWins = allWins().filter((w) => w.aura && (w.id === id || (w.kind === 'session' && state.sessions[w.id]?.taskId === id)));
  return { ok: true, files: n, auraWins };
}

// ---- ✨ aura: the only reward for a retro (D-521, D-526) -------------------------------------------------------------
/** retro'd = written to Redox at least once (D-585); `before` = written in a retro whose chat is gone */
const retrod = (id: string) => {
  const r = retros()[id];
  return !!r && !!(r.writtenAt ?? r.before);
};
/** an item's creatures get aura: its own win, and (for a task) the wins of the sessions that worked on it */
const earnsAura = (w: Win) => retrod(w.id) || (w.kind === 'session' && retrod(state.sessions[w.id]?.taskId ?? ''));

/** The wins the Pond draws, each marked when it earned aura (a mark stamped at Write counts even after the item is gone). */
export const withAura = (ws: Win[]): Win[] => ws.map((w) => (w.aura || !earnsAura(w) ? w : { ...w, aura: true }));

/** Write: stamp the mark into the wins log itself, so it outlives the item, the retro chat, and travels in 🐠 Export. */
function stampAura(): void {
  let n = 0;
  for (const w of allWins()) if (!w.aura && earnsAura(w)) (w.aura = true), n++;
  if (n) saveState();
}

/** 🗑️ from the profile list (D-594): the folder goes, its items are free again (their ✅ stays: they were retro'd). */
export function deleteProfile(name: string): { ok: boolean; message?: string } {
  const n = cleanName(name);
  if (!profiles()[n] && !fs.existsSync(profileDir(n))) return { ok: false, message: `No profile called ${n}.` };
  delete profiles()[n];
  removeProfileDir(n);
  for (const x of Object.values(retros())) if (x.profile === n) delete x.profile;
  writeIndex();
  saveState();
  notify();
  return { ok: true };
}

export function redoxProfiles(): RedoxProfileView[] {
  return Object.entries(profiles())
    .map(([name, p]) => ({
      name,
      line: p.line,
      items: p.items.map((x) => (isHidden(x.id, x.tags) ? { id: x.id, title: HIDDEN, emoji: x.emoji, at: x.at, hidden: true } : { id: x.id, title: x.title, emoji: x.emoji, at: x.at })),
      uses: p.uses,
      strongest: strongestOf(name),
      tokens: profileTokens(name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 🔰 the strongest model a profile's README chart uses (D-912); none set, or no chart = nothing to show */
function strongestOf(name: string): RedoxProfileView['strongest'] {
  const src = flowBlocks(read(path.join(profileDir(name), 'README.md')) ?? '').at(-1);
  if (!src) return undefined;
  try {
    return strongestModel(parseFlow(src));
  } catch {
    return undefined; // a broken chart: its page says so
  }
}

// ---- ♾️ suggestions by tags (D-590, D-591): profiles never use tags themselves, tags only point at one ----------------
/** a task's tags; a session's own + its task's (like the lens sees it); a gone session → the tags its win kept */
function itemTags(id: string): string[] {
  const t = effectiveTags(id);
  return t.length ? t : (allWins().find((w) => w.id === id)?.tags ?? []);
}

/** Cosine between the item's tags and each profile's tag counts; a tag found in every profile says little, so it weighs less. */
export function suggestProfiles(id: string) {
  const list = Object.entries(profiles());
  const tags = [...new Set(itemTags(id))];
  const df = new Map<string, number>();
  for (const [, p] of list) for (const t of new Set(p.items.flatMap((x) => x.tags))) df.set(t, (df.get(t) ?? 0) + 1);
  const w = (t: string) => Math.log(1 + list.length / (df.get(t) ?? 1));
  const ranked = list.map(([name, p]) => {
    const counts = new Map<string, number>();
    for (const x of p.items) for (const t of x.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    let dot = 0;
    let pp = 0;
    for (const [t, c] of counts) (pp += (c * w(t)) ** 2, tags.includes(t) && (dot += c * w(t) * w(t)));
    const qq = tags.reduce((s, t) => s + w(t) ** 2, 0);
    return { name, line: p.line, items: p.items.length, score: dot && pp && qq ? Math.round((dot / Math.sqrt(pp * qq)) * 100) / 100 : 0 };
  });
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return { id, tags: tagNames(tags), profiles: ranked };
}

// ---- 🔢 `stagent redox use / go <profile>` (D-688, D-757): one pre-allowed command per load, counts the use --------------
/** the task (or session) the Claude session in this folder works on, when there's exactly one */
function whoIn(cwd: string): { itemId?: string; sessionId?: string } {
  const w = redoxWhich(cwd).sessions;
  return w.length === 1 ? { itemId: w[0].task?.id ?? w[0].id, sessionId: w[0].id } : {};
}

/** `go` = you said go on its flow; else it was loaded. Prints which task this is + where its notes go.
 *  go + `run` = that fitted run starts (D-920); go + a chart (older profile skills) = a new run, started at once. */
export function redoxUse(raw: string, go: boolean, cwd: string, flow?: string, run?: string): { ok: boolean; message?: string; text?: string } {
  const name = cleanName(raw);
  const p = profiles()[name];
  if (!p) return { ok: false, message: `No Redox profile called ${name}.` };
  // a broken chart or a wrong run id is refused before anything is counted
  let started: RedoxRun | undefined;
  let chartText = '';
  if (go && (run || flow?.trim())) {
    let id = run;
    // another profile's run: refused before it starts (it would run under the wrong profile)
    const other = id ? getRun(id) : undefined;
    if (other && other.profile !== name) return { ok: false, message: `Run ${id} is for ${other.profile}, not ${name}.` };
    if (!id) {
      const c = redoxChart(name, flow!, cwd);
      if (!c.ok) return c;
      id = c.run!;
      chartText = `\n${c.text}`;
    }
    const r = goRun(id, whoIn(cwd));
    if ('error' in r) return { ok: false, message: r.error };
    started = r;
    notify();
  }
  const u = (p.uses ??= { loaded: 0, go: 0, lastAt: 0 });
  go ? u.go++ : u.loaded++;
  u.lastAt = Date.now();
  saveState();
  notify();
  if (!go) emit({ type: 'redox:used', profile: name });
  if (go) return { ok: true, text: `Counted: go on ${name}.${started ? ` Run ${started.id} has started: report each step (redox step ${started.id} <step>), and end it (redox end ${started.id}).` : ''}${chartText}` };
  const w = redoxWhich(cwd).sessions;
  const ask = 'ASK THE USER which task this is (or use the session id if it has no task).';
  if (w.length !== 1) return { ok: true, text: `Loaded ${name}. ${w.length ? `${w.length} live sessions here` : 'No live VS-Stagent session in this folder'}: ${ask} Notes file: ${REDOX_DIR.replace(/\\/g, '/')}/notes-<id>--${name}.md` };
  const s = w[0];
  const id = s.task?.id ?? s.id;
  return { ok: true, text: `Loaded ${name}. ${s.task ? `Task ${id} "${s.task.title}"` : `Session ${id}, no task`} (${s.animal}). Notes file, if anything changes while running: ${REDOX_DIR.replace(/\\/g, '/')}/${noteFile(id, name)}` };
}

// ---- ▶️ Redox's chart for this task → a stored run with a short link (D-917…D-920) ---------------------------------
const nice = (n: FNode) => [n.model && modelName(n.model), n.effort].filter(Boolean).join(' · ');

/** What the session must know to run it: who does which step (D-895, D-922), the main chat's model (D-907), the loop
 *  limits (D-906). Worked out here from the chart, so the session never has to guess the rules. */
function runPlan(f: Flow): string[] {
  const steps = flowSteps(f);
  const own = steps.filter((n) => n.own);
  const out: string[] = [];
  out.push(f.model ? `Main chat: ${[modelName(f.model), f.effort].filter(Boolean).join(' · ')}. If this session runs another model, ask the user once whether to switch (/model) before go; never force it.` : 'Main chat: no model set: this session as it is.');
  if (f.model === 'fable') out.push('⚠️ FABLE: this chart runs its main chat on Fable. Tell the user plainly before go, and again in the step that starts the run. Never hand Fable to an agent.');
  // 🔰 D-912: an agent with no model of its own inherits the main chat's: under Fable that hands Fable to an agent
  const bare = f.model === 'fable' ? ' (no model set: use Opus, never Fable)' : '';
  out.push(own.length ? `Own agents (the Agent tool, with this model + effort; a check or 🌟 fresh one gets no context but what its step needs): ${own.map((n) => `${n.ref}${nice(n) ? ` (${nice(n)})` : bare}${n.kind === 'check' ? ' [check]' : ''}${n.fresh ? ' [fresh]' : ''}`).join(', ')}.` : 'Own agents: none.');
  const main = steps.filter((n) => !n.own && (n.kind === 'agent' || n.kind === 'you' || n.kind === 'wait'));
  if (main.length) out.push(`The main chat does itself: ${main.map((n) => n.ref).join(', ')} (you / wait steps: stop and ask the user).`);
  const loops = [f.main, ...Object.values(f.defs)].flatMap((g) => g.nodes.filter((n) => n.kind === 'cond' && g.edges.some((e) => e.from === n.id && e.kind === 'back')));
  // 🌀 D-925: each loop says what happens at its limit: 🟢 move on, 🔴 ask
  if (loops.length)
    out.push(
      `🌀 Loop limits: ${loops.map((n) => `"${n.label}" ${n.max ? `${n.max} ${n.onLimit === 'go' ? '🟢 moves on' : '🔴 asks'}` : 'no limit'}`).join(' · ')}. At a 🔴 limit: redox step <run> <the loop's first step> needs-you, then ask the user (carry on, change something, stop). At a 🟢 limit: leave the loop by its yes-way, say so in one line, and carry on. The user may raise a limit, or switch a loop between 🟢 and 🔴, for this run.`,
    );
  // ⛽ D-909: weekly usage near your warning line → cheaper models for this run only; the profile stays as it is
  const week = usageView()?.week?.pct;
  if (week !== undefined && week >= state.settings.limitWarnWeek) {
    const pricey = own.filter((n) => n.model === 'opus' || n.model === 'sonnet' || (!n.model && n.kind !== 'you'));
    if (pricey.length) out.push(`⛽ Claude's weekly limit is ${week}% used. Suggest cheaper models to the user for: ${pricey.map((n) => n.ref).join(', ')} (Sonnet → Haiku, Opus → Sonnet), for this run only; if they agree, run redox chart again with --run and the cheaper models.`);
  }
  return out;
}

/** `redox chart <profile> [--run <id>]`: checks the chart, stores it as a fitted run (or adjusts that run), links it */
export function redoxChart(raw: string, flow: string, cwd: string, runId?: string): { ok: boolean; message?: string; text?: string; run?: string } {
  const name = cleanName(raw);
  if (!profiles()[name]) return { ok: false, message: `No Redox profile called ${name}.` };
  const src = flow.replace(/^\s*```flow[^\n]*\n/, '').replace(/\n```\s*$/, '').trim(); // a fenced block is fine too
  if (!src) return { ok: false, message: 'No chart given: pipe the ```flow text in.' };
  let f: Flow;
  try {
    f = parseFlow(src); // checked here, so Claude hears about a broken chart at once instead of you seeing a ⚠️ later
  } catch (e) {
    return { ok: false, message: `The chart doesn't parse: ${(e as Error).message}. Fix it and run the command again.` };
  }
  const r = fitRun(name, src, whoIn(cwd), runId);
  if ('error' in r) return { ok: false, message: r.error };
  notify();
  const link = `http://127.0.0.1:${PORT}/redox/${encodeURIComponent(name)}/run/${r.id}`;
  return { ok: true, run: r.id, text: [`Run ${r.id}. Chart for this task (show the user this link; it goes live once you say go): ${link}`, ...runPlan(f)].join('\n') };
}

/** `redox step <run> <step> [now|done|needs-you] [--also]` (D-900) */
export function redoxStep(id: string, ref: string, to: string, also: boolean, cwd = ''): { ok: boolean; message?: string; text?: string } {
  if (!['now', 'done', 'needs-you'].includes(to)) return { ok: false, message: `"${to}" isn't a step state: now, done or needs-you.` };
  const r = stepRun(id, ref, to as RunStepState, also, cwd ? whoIn(cwd) : undefined);
  if ('error' in r) return { ok: false, message: r.error };
  notify();
  const s = r.steps[ref];
  return { ok: true, text: `${ref}: ${to}${s.rounds > 1 ? ` (round ${s.rounds})` : ''}.` };
}

/** `redox end <run> [done|stopped] [why]`: its short summary goes into the item's 🕰️ History (D-904) */
export function redoxEnd(id: string, how: string, why?: string): { ok: boolean; message?: string; text?: string } {
  if (how !== 'done' && how !== 'stopped') return { ok: false, message: 'End it as done or stopped.' };
  const r = endRun(id, how, why);
  if ('error' in r) return { ok: false, message: r.error };
  notify();
  return { ok: true, text: `Run ${id} ended (${how}).` };
}

/** 📖 one profile's own page (D-697): its line, uses, items and README (the chart is drawn from the README's flow block) */
export function redoxProfile(raw: string): { ok: boolean; message?: string; profile?: RedoxProfileView & { readme?: string; files: string[]; runs: RedoxRunView[] } } {
  const name = cleanName(raw);
  const view = redoxProfiles().find((p) => p.name === name);
  if (!view) return { ok: false, message: `No Redox profile called ${name}.` };
  const dir = profileDir(name);
  return { ok: true, profile: { ...view, readme: read(path.join(dir, 'README.md')), files: mdFiles(dir).filter((f) => f.toLowerCase() !== 'readme.md').sort(), runs: runsOfProfile(name).map(runView) } };
}

/** ▶️ a run as the page draws it: its chart, each step's status, the item's title while VS-Stagent knows it */
function runView(r: RedoxRun): RedoxRunView {
  const { sessionId: _s, itemId, ...rest } = r;
  const steps = Object.fromEntries(Object.entries(r.steps).map(([k, s]) => [k, { state: s.state, ms: s.ms + (s.state === 'done' ? 0 : Date.now() - s.since), rounds: s.rounds }]));
  const title = itemId ? (titleOf(itemId) ?? getSnapshot().sessions.find((x) => x.id === itemId)?.title) : undefined;
  const tokens = runTokens(r);
  return { ...rest, steps, ...(tokens !== undefined ? { tokens } : {}), ...(itemId ? { item: { id: itemId, title: title ?? itemId } } : {}) };
}

/** ▶️ GET /api/redox/run (D-917) */
export function redoxRun(id: string): { ok: boolean; message?: string; run?: RedoxRunView } {
  const r = getRun(id);
  return r ? { ok: true, run: runView(r) } : { ok: false, message: 'No such run (it may have been cleaned up).' };
}

/** ♾️ a strong tag match for an open task → a chip on its card (D-733). 🟡 strong = 0.5+ */
const FIT_MIN = 0.5;
export function redoxFit(id: string): { name: string; score: number } | undefined {
  if (!Object.keys(state.redox?.profiles ?? {}).length) return undefined;
  const best = suggestProfiles(id).profiles[0];
  return best && best.items > 0 && best.score >= FIT_MIN ? { name: best.name, score: best.score } : undefined;
}

// ---- ♾️ "which task is the session in this folder on?" (D-557) ------------------------------------------------------
export function redoxWhich(cwd: string) {
  const norm = (p: string) => path.resolve(p).toLowerCase().replace(/[\\/]+$/, '');
  if (!cwd) return { sessions: [] };
  const here = getSnapshot().sessions.filter((s) => s.state !== 'ended' && !s.archived && s.cwd && norm(s.cwd) === norm(cwd));
  return {
    sessions: here.map((s) => ({ id: s.id, animal: `${s.animal.emoji} ${s.animal.name}`, title: s.title, task: s.task && !s.task.closed ? { id: s.task.id, title: s.task.title } : undefined })),
  };
}
