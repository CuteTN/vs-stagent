import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DANGER_KINDS, type DangerKind } from '../shared/danger.ts';
import { applySettings, cleanSettings, DEFAULT_SETTINGS, MOMA_DEFAULTS, SECTION_KEYS, setDaysOffLive, type Settings } from '../shared/settings.ts';
import { MINDS, type MindName } from '../shared/types.ts';
import { ghostStop } from './ghosts.ts';
import { newChat, restartLazer } from './lazer.ts';
import { setAuto, setMuted, stopMoma } from './moma.ts';
import { CLAUDE_DIR, DATA_DIR, LAZER_HOME, PORT, projectSlug, REPO_DIR, RETROX_HOME, SKILLS_DIR } from './paths.ts';
import { clearRuns } from './redoxRuns.ts';
import { recycle } from './recycleBin.ts';
import { setAsideCopies } from './safeFile.ts';
import { noteBedtime } from './reminders.ts';
import { openRetro, resetRetrox, restartRetrox } from './retrox.ts';
import { fresh, saveState, saveStateNow, state, type State } from './state.ts';

// 🧨 Danger zone (Phase 21, D-660…D-680). The typed phrase and the same-origin check live in index.ts.

// ---- ⟲ Reset default ----------------------------------------------------------------------------------------------

/** what a reset replaced → the page's [↩ Undo] sends it back (D-665, D-679) */
export interface SettingsBefore {
  settings: Partial<Settings>; // only the keys the reset touched: Undo must not wipe what you changed meanwhile elsewhere
  moma?: { auto: boolean; dailyBudgetUsd: number; muted: MindName[] };
}

const MIND_NAMES = Object.keys(MINDS) as MindName[];

/** No section = every setting (the Danger zone's [⟲ Reset default]); a section = only its own keys (its small ⟲). */
export function resetSettings(section?: string): SettingsBefore | undefined {
  if (section !== undefined && !Object.hasOwn(SECTION_KEYS, section)) return undefined; // "constructor" & co. are not sections
  const keys = section ? SECTION_KEYS[section] : (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]);
  const before: SettingsBefore = { settings: Object.fromEntries(keys.map((k) => [k, structuredClone(state.settings[k])])) };
  const next = { ...state.settings };
  for (const k of keys) (next as Record<string, unknown>)[k] = structuredClone(DEFAULT_SETTINGS[k]);
  // 🛸 her switches sit on ⚙ but live in her own state: they reset with her section or with everything
  const moma = !section || section === 'moma' ? { auto: MOMA_DEFAULTS.auto, dailyBudgetUsd: MOMA_DEFAULTS.dailyBudgetUsd, muted: [] as MindName[] } : undefined;
  if (moma) before.moma = { auto: state.moma.auto, dailyBudgetUsd: state.moma.dailyBudgetUsd, muted: [...state.moma.muted] };
  apply(next, moma);
  return before;
}

/** [Undo]: the touched keys go back on top of today's settings, through the same checks as any ⚙ change */
export function restoreSettings(raw: unknown): boolean {
  const b = raw as Partial<SettingsBefore> | undefined;
  if (!b?.settings || typeof b.settings !== 'object') return false;
  const m = b.moma;
  const usd = Math.round(Number(m?.dailyBudgetUsd) * 100) / 100;
  const moma =
    m && typeof m.auto === 'boolean' && Array.isArray(m.muted)
      ? { auto: m.auto, dailyBudgetUsd: Number.isFinite(usd) && usd >= 0 && usd <= 100 ? usd : state.moma.dailyBudgetUsd, muted: MIND_NAMES.filter((x) => m.muted.includes(x)) }
      : undefined;
  apply(cleanSettings({ ...state.settings, ...b.settings }, state.settings), moma);
  return true;
}

function apply(next: Settings, moma?: SettingsBefore['moma']): void {
  const old = state.settings;
  state.settings = next;
  applySettings(next);
  noteBedtime(); // 💤 tonight follows the new one (D-479)
  if (moma) {
    state.moma.dailyBudgetUsd = moma.dailyBudgetUsd;
    // through setMuted, never by assignment: it drops a muted mind's votes, rescores, and refuses muting all four.
    // Unmute first, so a swap never passes through "all four muted".
    for (const x of MIND_NAMES) if (!moma.muted.includes(x) && state.moma.muted.includes(x)) setMuted(x, false);
    for (const x of moma.muted) if (!state.moma.muted.includes(x)) setMuted(x, true);
    if (state.moma.auto !== moma.auto) setAuto(moma.auto); // starts / stops her timers, not just the flag
  }
  saveState();
  if (old.spice !== next.spice || old.lazerMcp !== next.lazerMcp) restartLazer(); // he reads both at start
  if (old.retroxModel !== next.retroxModel) restartRetrox();
}

// ---- 🧨 Clear data ------------------------------------------------------------------------------------------------

/** the parts of state.json each kind owns (D-667): saved to a file in the Recycle Bin before they go */
const STATE_KEYS: Record<DangerKind, (keyof State)[]> = {
  tasks: ['tasks', 'trash', 'blockNudged', 'brainDump'], // 📬 notes are tasks-to-be
  sessions: ['sessions', 'sessionAnimals', 'vscodeHidden'],
  wins: ['coach'],
  stats: ['stats', 'ledger', 'ghosts', 'energyOverride'],
  moma: ['moma', 'steering', 'blindSpots', 'blindUndo', 'nah', 'suggestion', 'suggestPauseUntil', 'learnSuggestion', 'learnOffered', 'untangleNah', 'linkNah', 'linkSuggest', 'trick'],
  days: ['daysOff', 'bedtimes', 'reminders', 'bedCard'],
  tags: ['tags', 'lenses', 'lens'],
  retrox: ['retrox'],
  redox: ['redox'],
  lazer: ['lazer', 'aboutMe'], // 🪪 what Lazer knows about you, like his memory
  logs: ['worklogs'], // 🪵 the counts of 👽 Lazer's work-log lines go with the audit files they count
  loose: ['loose'],
};

/** Claude keeps a hosted agent's chats + memory under ~/.claude/projects/<its folder> (ours: D-51 exception to D-38) */
const agentChats = (home: string) => path.join(CLAUDE_DIR, 'projects', projectSlug(home));

/** files and folders each kind moves to the Recycle Bin */
function filesOf(kind: DangerKind): string[] {
  if (kind === 'logs') return [path.join(DATA_DIR, 'audit'), path.join(DATA_DIR, 'hooks.log'), path.join(DATA_DIR, 'hooks.log.1'), path.join(DATA_DIR, 'crew-inputs.json')];
  if (kind === 'retrox') return [agentChats(RETROX_HOME)];
  if (kind === 'lazer') return [agentChats(LAZER_HOME)];
  if (kind === 'redox') {
    // only the router and the profiles VS-Stagent made (D-587): a skill of your own called redox-something stays.
    // Read BEFORE the state is cleared: the profile list is how we know which folders are ours.
    const ours = ['redox', ...Object.keys(state.redox?.profiles ?? {}).map((n) => `redox-${n}`)];
    // ▶️ the runs of those profiles go with them (D-917): they're Redox's, in your data folder
    return [...ours.map((d) => path.join(SKILLS_DIR, d)).filter((d) => path.dirname(d) === SKILLS_DIR), path.join(DATA_DIR, 'redox-runs')];
  }
  return [];
}

let clearing = false;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function clearData(kinds: DangerKind[]): Promise<{ ok: boolean; message?: string; everything?: boolean }> {
  if (!kinds.length) return { ok: false, message: 'Tick at least one kind.' };
  if (clearing) return { ok: false, message: 'Already clearing.' };
  clearing = true;
  try {
    const all = DANGER_KINDS.every((k) => kinds.includes(k));
    const targets = kinds.flatMap(filesOf); // before the clear: the redox list needs the profiles

    // 1. stop what's running (D-674): nobody writes into what we're about to clear
    stopMoma();
    restartLazer();
    restartRetrox();
    if (state.ghosts?.active && (kinds.includes('stats') || kinds.includes('tasks'))) ghostStop(); // resumes its paused task first
    // Lazer / Retrox are killed 1.5 s after their input closes, and a killed Moma run's failure handler still writes:
    // let all of that land first, or a late write brings old data back / locks a chat file the bin then can't take
    await wait(1700);

    // 2. a copy of what goes + the clear itself, in one go with no await between: nothing can slip in
    // all 12 drop more than the kinds' keys (break bank, intro mark…), so then the whole state.json goes in
    const dump: Record<string, unknown> = all ? { ...state } : {};
    if (!all) for (const k of kinds) for (const key of STATE_KEYS[k]) if (state[key] !== undefined) dump[key] = state[key];
    const file = path.join(DATA_DIR, `vs-stagent-cleared-${stamp()}.json`);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ kinds, clearedAt: new Date().toISOString(), state: dump }, null, 2)); // throws → nothing cleared
    if (all) clearEverything();
    else for (const k of kinds) clearKind(k);
    if (kinds.includes('redox')) clearRuns(); // "clear all 12" skips clearKind: forget the runs either way
    setDaysOffLive(state.daysOff);
    noteBedtime();
    if (kinds.includes('retrox')) resetRetrox();
    try {
      saveStateNow({ backup: false }); // now, and no copy of the old file: its copies go to the bin below (D-1112)
    } catch {
      saveState();
    }
    targets.push(...setAsideCopies());
    stopMoma(); // again: anything asked for during the wait above ran on the old data → refused

    // 3. the copy + the kinds' files → the Recycle Bin (D-670), one PowerShell start for all of it
    await recycle(file, ...targets);
    if (kinds.includes('lazer')) await newChat(true); // his folder is gone already: this only resets his tab, like [👽 New Lazer]
    // the copy is the only way back (no Undo, D-159): if the bin refused it, it stays where it is and we say so
    const stuck = targets.filter((t) => fs.existsSync(t));
    const notes = [
      fs.existsSync(file) ? `The Recycle Bin refused the copy of what was cleared: it is still at ${file}` : '',
      stuck.length ? `These could not be moved and are still there: ${stuck.join(', ')}` : '',
    ].filter(Boolean);
    return { ok: true, everything: all, message: notes.join(' ') || undefined };
  } finally {
    clearing = false;
  }
}

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

/** all 12 = a fresh install (D-673): the 👋 intro opens again. Settings stay (they have their own ⟲, D-663). */
function clearEverything(): void {
  const keep = fresh();
  keep.settings = state.settings;
  Object.assign(keep.moma, { auto: state.moma.auto, dailyBudgetUsd: state.moma.dailyBudgetUsd, muted: state.moma.muted, today: state.moma.today, avgCost: state.moma.avgCost });
  if (state.lazer) keep.lazer = { model: state.lazer.model, mode: state.lazer.mode, commands: state.lazer.commands, costToday: state.lazer.costToday, costDate: state.lazer.costDate };
  keep.usage = state.usage; // ⛽ Claude's limits, not your data
  keep.lastHookAt = state.lastHookAt; // the hooks still work
  for (const k of Object.keys(state)) delete (state as unknown as Record<string, unknown>)[k];
  Object.assign(state, keep); // same object: every module holds this reference
}

function clearKind(k: DangerKind): void {
  const base = fresh();
  switch (k) {
    case 'tasks':
      state.tasks = {};
      state.trash = [];
      delete state.blockNudged;
      delete state.brainDump;
      for (const m of Object.values(state.sessions)) delete m.taskId; // 📦 a session's one task (D-135)
      delete state.linkSuggest;
      if (state.ghosts?.active) delete state.ghosts.active.pausedTask;
      if (state.loose) state.loose.cards = state.loose.cards.filter((c) => c.itemKind !== 'task');
      // the retro on screen was about a task that is gone now: close it (the retro itself stays in its list)
      if (state.retrox?.open && state.retrox.retros[state.retrox.open]?.kind === 'task') openRetro(null);
      break;
    case 'sessions':
      // a newcomer's view (D-668): every session listed, unarchived, its animal rolled again; VSCode's archive list
      // is read as a fresh baseline, so nothing in it counts as a new win
      state.sessions = {};
      state.sessionAnimals = {};
      delete state.vscodeHidden;
      if (state.loose) state.loose.cards = state.loose.cards.filter((c) => c.itemKind !== 'session');
      break;
    case 'wins':
      if (state.coach) {
        state.coach.wins = [];
        delete state.coach.winsLine;
        delete state.coach.keeps; // 🗿 no wins, no keepsakes (their spots live in `coach`, so STATE_KEYS already backs them up)
      }
      break;
    case 'stats':
      delete state.stats;
      state.ledger = {};
      delete state.ghosts;
      delete state.energyOverride;
      for (const x of state.trash) delete x.ledger; // else undoing a delete brings that task's time back
      break;
    case 'moma':
      // her memory, not her switches: auto, budget, 🤐 mutes and today's spend are settings / measurements
      state.moma = { ...base.moma, auto: state.moma.auto, dailyBudgetUsd: state.moma.dailyBudgetUsd, muted: state.moma.muted, today: state.moma.today };
      state.steering = [];
      state.nah = [];
      for (const key of ['blindSpots', 'blindUndo', 'suggestion', 'suggestPauseUntil', 'learnSuggestion', 'learnOffered', 'untangleNah', 'linkNah', 'linkSuggest', 'trick'] as const) delete state[key]; // 🎃 her picks + the 8-week log go with her memory
      break;
    case 'days':
      state.daysOff = [];
      state.bedtimes = {};
      state.reminders = [];
      delete state.bedCard;
      break;
    case 'tags': {
      state.tags = {};
      state.lenses = {};
      delete state.lens;
      const drop = (o: { tags?: string[] }) => void delete o.tags;
      for (const t of Object.values(state.tasks)) drop(t);
      for (const x of state.trash) drop(x.task);
      for (const m of Object.values(state.sessions)) drop(m);
      for (const r of state.reminders) drop(r);
      break;
    }
    case 'retrox':
      delete state.retrox;
      break;
    case 'redox':
      delete state.redox;
      clearRuns(); // in memory too, or the next run save writes them back
      if (state.retrox) for (const r of Object.values(state.retrox.retros)) delete r.profile;
      break;
    case 'lazer':
      if (state.lazer) delete state.lazer.sessionId, delete state.lazer.workingOn; // his model / mode / allowed commands and your 📋 templates are choices, not memory
      delete state.aboutMe;
      break;
    case 'logs':
      delete state.worklogs; // the files go to the bin; their 🪵 counts with them
      break;
    case 'loose':
      delete state.loose;
      break;
  }
}

// ---- 🔌 Remove hooks ----------------------------------------------------------------------------------------------

/** The installer's own --uninstall: takes only our hooks out of ~/.claude/settings.json (backed up first). */
export function removeHooks(): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) =>
    execFile(process.execPath, [path.join(REPO_DIR, 'scripts', 'install-hooks.mjs'), '--uninstall'], { env: { ...process.env, PORT: String(PORT) }, timeout: 15_000, windowsHide: true }, (err, out, errOut) =>
      resolve({ ok: !err, output: String(out || errOut || err?.message || '').trim() }),
    ),
  );
}
