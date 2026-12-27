import path from 'node:path';
import { DEFAULT_PRIORITY, isBusy, type Animal, type SessionState, type SessionView, type Snapshot } from '../shared/types.ts';
import { readAgents } from './agents.ts';
import { readBackgroundJobs, type BackgroundJobs } from './backgroundJobs.ts';
import { emit } from './events.ts';
import { isOwnAgent } from './ownAgents.ts';
import { legacyHash, pickAnimal, repickAnimal } from './animals.ts';
import { repoRoot } from './git.ts';
import { hooksInstalled, hooksMissing } from './hooks.ts';
import { cappedMoved, cappedView, holdsBack } from './capped.ts';
import { nextReset, scheduledView } from './scheduled.ts';
import { readIdeWindows, readLiveSessions, refreshProcesses, windowFolderFor, type IdeWindow, type LiveSession } from './live.ts';
import { isActive, momaScoreFor, momaStatus, nothingForYou, recapCurrent, recapping, unblocked } from './moma.ts';
import { apps } from './open.ts';
import { defaultEdition, EDITIONS } from './vscode.ts';
import { coachView, dropWin, recordWin, setWorkSource } from './coach.ts';
import { energyView, sittingSince } from './stats.ts';
import { careCards, jugglerCard, pastBedtime } from './nudges.ts';
import { blockerNudge, checkpointHint, linkSuggestion, readyNotes, sweepBlockers, taskViews, untangleSuggestion, wellnessSuggestions } from './tasks.ts';
import { blindSpots } from './blindspots.ts';
import { healthView } from './startup.ts';
import { meta, saveState, state, type SessionMeta } from './state.ts';
import { scanTranscripts, type TranscriptInfo } from './transcripts.ts';
import { vscodeArchiveKnown, vscodeArchivedIds } from './vscodeArchive.ts';
import { newEntry } from './ledger.ts';
import { usageView } from './usage.ts';
import { spinningOf } from './spin.ts';
import { ghostView } from './ghosts.ts';
import { dumpView } from './brainDump.ts';
import { aboutView } from './aboutMe.ts';
import { checkLooseEnds, looseView } from './loose.ts';
import { dayBar } from './daybar.ts';
import { trickView } from './trick.ts';
import { allLenses, allTags, activeLens, isHidden, ownTags, taskTagsOf } from './lens.ts';
import { runLabel, sweepRuns } from './redoxRuns.ts';

/** VSCode's name for a session → the card's title (our face stripped) + whether the face is already there. */
function tabName(name: string | undefined, emoji: string): { title?: string; tabFace: boolean } {
  if (!name) return { title: undefined, tabFace: false };
  const face = name.startsWith(emoji + ' ');
  return { title: face ? name.slice(emoji.length + 1) : name, tabFace: face };
}

let liveNow = new Map<string, LiveSession>();
export const liveSession = (id: string): LiveSession | undefined => liveNow.get(id);

let windows: IdeWindow[] = [];
export const getWindows = () => windows;

let files = new Map<string, string>(); // sessionId -> transcript path
export const fileOf = (id: string) => files.get(id);
export const firstPromptAt = (id: string) => firstPrompts.get(id);
let firstPrompts = new Map<string, number>();

let snapshot: Snapshot = { settings: state.settings, sessions: [], tasks: [], suggestions: [], apps: [], wellnessOff: false, generatedAt: 0, hooks: { installed: false }, moma: momaStatus(), steering: [], coach: { wins: [], bank: 0, coins: 0, meterMin: 0, meterRunning: false }, tags: [], lenses: [], blindSpots: [], tidyUndo: false, daysOff: [], reminders: [], energy: { level: 2, auto: 2, override: false, why: [], signals: { sinceBreakMin: 0, todayMin: 0, switches15: 0, bestHours: [] } } };
export const getSnapshot = () => snapshot;
let openCount: number | undefined; // the last count `sessions:open` reported

/** Called when something async (git lookups) finished and wants a rebuild. */
let requestRebuild: () => void = () => {};
export const onAsyncUpdate = (fn: () => void) => (requestRebuild = fn);

/** Live sessions get distinct animals (D-486); a clash (an old saved animal) changes the newer one's animal, not its colour. */
function assignAnimals(liveIds: string[]): void {
  const live: Animal[] = [];
  for (const id of liveIds) {
    const mine = state.sessionAnimals[id];
    const a = !mine ? pickAnimal(live) : live.some((x) => x.name === mine.name) ? repickAnimal(mine, live) : mine;
    if (a !== mine) ((state.sessionAnimals[id] = a), saveState());
    live.push(a);
  }
}

/** An old session seen for the first time since Phase 17 is saved exactly as it always showed (D-548) */
function animalOf(id: string): Animal {
  let a = state.sessionAnimals[id];
  if (!a) ((a = state.sessionAnimals[id] = legacyHash(id)), saveState());
  return a;
}

let work: [number, number | 'now'][] = [];
setWorkSource(() => {
  const now = Date.now();
  return work.map(([a, b]) => [a, b === 'now' ? now : b]);
});

const RECENT_WIN = 7 * 86_400_000; // archiving an old session in VSCode is tidying up, not a win

/**
 * 🏆 Archived in VSCode = done, unless you say otherwise: a session that newly shows up in VSCode's archive list counts
 * as a win (with [Not done] in its toast). Un-archived there the same day → the win goes. The first read is only a baseline.
 */
export function vscodeArchiveWins(hidden: Set<string>, sessions: SessionView[]): void {
  if (!vscodeArchiveKnown()) return;
  const before = state.vscodeHidden ? new Set(state.vscodeHidden) : undefined;
  const same = before && before.size === hidden.size && [...hidden].every((id) => before.has(id));
  if (same) return;
  state.vscodeHidden = [...hidden];
  saveState();
  if (!before) return; // first time we see the list: everything in it is old news
  const now = Date.now();
  for (const id of hidden) {
    if (before.has(id) || state.sessions[id]?.archived) continue; // already archived here → already handled
    const s = sessions.find((x) => x.id === id);
    if (!s) continue;
    // the time ledger (Moma's memory): every session archived in VSCode logs its time, win or not
    const start = firstPrompts.get(id) ?? s.lastUserAt;
    if (start && !state.ledger[id]) state.ledger[id] = newEntry(start, Math.max(start, s.lastActivityAt ?? now));
    if (now - (s.lastActivityAt ?? 0) > RECENT_WIN) continue; // tidying up an old one: logged, but not a win
    recordWin({ id, kind: 'session', title: `${s.animal.name} · ${s.title || s.folder}`, emoji: s.animal.emoji, focusMin: state.ledger[id]?.focusMin ?? 0 }, { undoable: true });
    void checkLooseEnds(id, 'session'); // 🫧 once, now (D-622); an old one tidied away isn't a win, so isn't checked either
  }
  for (const id of before) if (!hidden.has(id) && !state.sessions[id]?.archived) dropWin(id); // un-archived in VSCode
}

/** busy → idle seen in the session file = Claude finished a turn (works even without hooks). */
function trackStatus(m: SessionMeta, l: LiveSession): void {
  const inTurn = (status?: string) => status === 'busy' || status === 'waiting'; // waiting = a permission or question is open
  // it went on after it asked: answered on the PC or the phone, even if the tool still runs (no PostToolUse yet)
  if (l.status === 'busy' && m.needsYou && (l.statusUpdatedAt ?? 0) > m.needsYou.at) (delete m.needsYou, saveState());
  if (inTurn(m.lastStatus) && !inTurn(l.status)) {
    const at = l.statusUpdatedAt ?? Date.now();
    if (!m.doneAt || m.doneAt < at - 5000) m.doneAt = at;
  }
  if (m.lastStatus !== l.status) {
    m.lastStatus = l.status;
    saveState();
  }
}

const BG_MAX_AGE = 6 * 3600_000; // a job "running" longer than this is probably lost — stop trusting it

/** Background jobs still running in this live session (started after the session's process did — a restart kills them). */
function runningJobs(l: LiveSession | undefined, jobs: BackgroundJobs | undefined): number {
  if (!l || !jobs) return 0;
  const now = Date.now();
  return [...jobs.running.values()].filter((at) => at >= (l.startedAt ?? 0) && now - at < BG_MAX_AGE).length;
}

const WAKE_MS = 5_000; // a job just ended: Claude needs up to ~3 s to wake up on it

/** the job's end is written, Claude isn't busy yet: still the same wait, not "done" for a moment (D-1184) */
const wakingUp = (l: LiveSession, jobs: BackgroundJobs | undefined): boolean =>
  !!jobs?.lastEndedAt && jobs.lastEndedAt > (l.statusUpdatedAt ?? 0) && Date.now() - jobs.lastEndedAt < WAKE_MS;

function stateOf(m: SessionMeta | undefined, l: LiveSession | undefined, t: TranscriptInfo | undefined, jobs: BackgroundJobs | undefined): [SessionState, number | undefined] {
  if (!l) return ['ended', t?.lastActivityAt];
  if (m?.needsYou && m.needsYou.at > (t?.lastUserAt ?? 0)) return ['needs-you', m.needsYou.at];
  if (l.status === 'busy') return ['working', l.statusUpdatedAt];
  // Claude ended its turn but a background job (tests, a build, an agent…) will wake it when it finishes
  if (runningJobs(l, jobs) || wakingUp(l, jobs)) return ['background', l.statusUpdatedAt];
  if (m?.doneAt && m.doneAt > (m.lastLookedAt ?? 0)) return ['done', m.doneAt];
  return ['idle', l.statusUpdatedAt];
}

/** Rule score 0–100 until Moma exists (wiki/moma.md → rule score). */
function ruleScore(s: SessionState, lastUserAt: number | undefined, idleLike = false): number {
  const base = idleLike ? 50 : { 'needs-you': 100, done: 70, idle: 50, working: 0, background: 0, ended: 0 }[s];
  const recent = lastUserAt && Date.now() - lastUserAt < 30 * 60_000 ? 10 : 0;
  return base ? Math.min(100, base + recent) : 0;
}

export async function rebuild(): Promise<Snapshot> {
  const [transcripts, live, vscodeArchived] = await Promise.all([
    scanTranscripts(),
    refreshProcesses().then(readLiveSessions), // 🦎 a reused pid doesn't make a dead session's file live
    vscodeArchivedIds(),
  ]);
  windows = readIdeWindows();

  const byId = new Map(transcripts.map((t) => [t.sessionId, t]));
  files = new Map(transcripts.map((t) => [t.sessionId, t.file]));
  firstPrompts = new Map(transcripts.flatMap((t) => (t.firstUserAt ? [[t.sessionId, t.firstUserAt] as const] : [])));
  const liveById = (liveNow = new Map(live.map((l) => [l.sessionId, l])));
  const jobsByFile = await readBackgroundJobs(transcripts.filter((t) => liveById.has(t.sessionId)).map((t) => t.file));

  // oldest live session keeps its animal on a clash
  assignAnimals([...live].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0)).map((l) => l.sessionId));

  const ids = new Set([...byId.keys(), ...liveById.keys()]);
  const sessions: SessionView[] = [];
  const stretches: [number, number | 'now'][] = []; // 💟 your work today (the coach's meter)
  const roots = new Map<string, string>(); // id -> repo root (live only)

  for (const id of ids) {
    const t = byId.get(id);
    const l = liveById.get(id);
    // never prompted (open or ended) = noise: VSCode drops an untouched new session anyway. It shows up on your first message.
    if (!t?.lastUserAt && !t?.firstUserAt) continue;
    if (isOwnAgent(id, l?.cwd ?? t?.cwd)) continue; // 👽 🪬 our own agents are not queue items (D-556)

    let m = state.sessions[id];
    if (l) trackStatus((m = meta(id)), l);
    if (m?.capped) cappedMoved(m, l?.status === 'busy' ? l.statusUpdatedAt : undefined, t?.lastUserAt); // ⛽ it went on by itself
    if (!l && m?.needsYou) {
      delete m.needsYou; // ended while waiting
      saveState();
    }
    if (m?.archived && (t?.lastUserAt ?? 0) > m.archived.at) {
      if (m.archived.reason === 'done') dropWin(id); // back to work on it → not a win any more
      delete m.archived; // you came back to it (D-13 auto-unarchive)
      saveState();
      emit({ type: 'session:revived', id });
    }

    const cwd = l?.cwd ?? t?.cwd ?? '';
    const jobs = t && jobsByFile.get(t.file);
    const [st, since] = stateOf(m, l, t, jobs);
    // a live session counts from your first prompt to its last activity — to "now" while Claude works or waits on you
    if (t?.firstUserAt && !m?.archived) stretches.push([t.firstUserAt, l && (isBusy(st) || st === 'needs-you') ? 'now' : (t.lastActivityAt ?? t.firstUserAt)]);
    if (l && cwd) {
      const root = repoRoot(cwd, () => requestRebuild());
      if (root) roots.set(id, root);
    }
    sessions.push({
      id,
      cwd,
      folder: path.basename(cwd) || cwd,
      ...tabName(t?.title, animalOf(id).emoji),
      lastPrompt: t?.lastPrompt,
      lastReply: m?.lastReply,
      needsYou: st === 'needs-you' ? m?.needsYou?.message : undefined,
      lastUserAt: t?.lastUserAt,
      lastActivityAt: Math.max(t?.lastActivityAt ?? 0, l?.statusUpdatedAt ?? 0) || undefined,
      gitBranch: t?.gitBranch,
      state: st,
      stateSince: since,
      spinning: l && st === 'working' ? spinningOf(t?.spin, true, t?.lastUserAt ?? 0) : undefined,
      worklogs: state.worklogs?.[id], // 🪵 D-764
      redoxRun: runLabel(id), // ▶️ D-903
      bgJobs: st === 'background' ? runningJobs(l, jobs) || 1 : undefined,
      animal: animalOf(id),
      windowOpen: !!windowFolderFor(cwd, windows),
      priority: m?.priority ?? DEFAULT_PRIORITY,
      score: ruleScore(st, t?.lastUserAt, st === 'done' && nothingForYou(id, t?.lastUserAt)), // 🏝️ ranks like idle (D-441)
      draft: m?.draft && (m.draftAt ?? 0) > (t?.lastUserAt ?? 0) ? m.draft : undefined,
      moma: momaScoreFor(id, st),
      // live sessions keep their latest recap; "fresh" = new since you last looked, "old" = a message came after it (D-580:
      // the card keeps it under a ⚠️, never passes it off as now)
      recap: l && m?.recap ? { ...m.recap, fresh: (st === 'done' || st === 'needs-you') && m.recap.at > (m.lastLookedAt ?? 0), old: !recapCurrent(id, t?.lastUserAt) || undefined } : undefined,
      // 🌰 only where the crew would score it: a working session's recap would be old by the time it lands (D-569)
      ...(l && !m?.archived && !vscodeArchived.has(id) && (st === 'needs-you' || st === 'done' || st === 'idle') && !recapCurrent(id, t?.lastUserAt) ? { recapStale: true } : {}),
      recapping: recapping(id) || undefined,
      ledger: state.ledger[id],
      agents: l && t ? readAgents(t.file) : undefined,
      // ours wins (has your reason); else mirror Claude's own VSCode archive list (unarchive happens there)
      archived:
        m?.archived ??
        (vscodeArchived.has(id) ? { source: 'vscode', at: t?.lastActivityAt ?? Date.now(), reason: 'archived in VSCode' } : undefined),
      tags: m?.tags?.length ? ownTags(id) : undefined, // 🏷️ its own (D-234)
      learning: m?.learning || undefined, // ☑️ new to me (D-272)
      leftOff: m?.leftOff, // 📍 D-413
      feel: m?.feel, // 🥪 D-774
      capped: m?.archived || (st === 'working' && !holdsBack(m, since)) || st === 'needs-you' ? undefined : cappedView(m), // ⛽ Phase 29e; also while a job still runs (D-1191)
      scheduled: m?.archived ? undefined : scheduledView(id), // ⏰ D-1186
      resetAt: l && !m?.archived ? nextReset(id) : undefined,
    });
  }

  // ▶️ a run whose Claude session has ended never hears its `redox end`: stop it, then drop its label
  const liveIds = new Set(sessions.filter((s) => s.state !== 'ended').map((s) => s.id));
  sweepRuns((sid) => liveIds.has(sid));
  for (const s of sessions) if (s.redoxRun && !liveIds.has(s.id)) delete s.redoxRun;

  // D-31: warn when another live session in the same repo is working (not blocking)
  for (const s of sessions) {
    const root = roots.get(s.id);
    if (!root || s.state === 'ended') continue;
    const others = sessions.filter((o) => o.id !== s.id && isBusy(o.state) && roots.get(o.id) === root).map((o) => o.id);
    if (others.length) s.sharesRepoWith = others;
  }

  const now = Date.now();
  if (state.steering.some((n) => n.until && n.until <= now)) {
    state.steering = state.steering.filter((n) => !n.until || n.until > now); // expired notes vanish
    saveState();
  }
  // 📦 tasks wrap sessions (D-135): the link lives on the session; the task's side is derived here
  if (sweepBlockers(now).unblocked) unblocked(); // 🚧 a task can start now → the crew runs at once (D-545)
  const tasks = taskViews(momaScoreFor);
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  for (const s of sessions) {
    const t = taskById.get(state.sessions[s.id]?.taskId ?? '');
    if (!t) continue;
    s.task = { id: t.id, title: t.title, due: t.due, closed: t.state === 'done' || !!t.archived, startBy: t.startBy, startBuffer: t.startBuffer, workMin: t.moma?.estimateMin, learnMin: t.moma?.learnMin }; // ⏳ D-271, D-295
    const fromTask = taskTagsOf(s.id).filter((x) => !s.tags?.includes(x)); // 🏷️ shown faded + 📦, counted by the lens (D-236)
    if (fromTask.length) s.taskTags = fromTask;
    (t.sessions ??= []).push({ id: s.id, emoji: s.animal.emoji, name: s.animal.name, folder: s.folder, title: s.title, state: s.state, archived: !!s.archived });
    if (s.ledger) t.sessionFocusMin = (t.sessionFocusMin ?? 0) + s.ledger.focusMin; // finished sessions' time, shown apart (D-139)
  }
  const link = linkSuggestion(sessions, tasks);
  const untangle = untangleSuggestion(tasks, (id) => isHidden(id)); // 🧶 D-284
  const nudge = blockerNudge(tasks, (id) => isHidden(id)); // 🚧 D-438
  const cp = checkpointHint(tasks, (id) => isHidden(id)); // 📍 D-434
  vscodeArchiveWins(vscodeArchived, sessions);
  for (const e of Object.values(state.ledger)) stretches.push([e.start, e.end]); // archived sessions + done tasks
  for (const t of Object.values(state.tasks)) {
    for (const [a, b] of t.stints ?? []) stretches.push([a, b]);
    if (t.state === 'doing' && t.doingSince) stretches.push([t.doingSince, 'now']);
  }
  const today = new Date().setHours(0, 0, 0, 0);
  work = stretches.filter(([, b]) => b === 'now' || b >= today);
  const open = sessions.filter((s) => !s.archived && s.state !== 'ended').length;
  if (open !== openCount) emit({ type: 'sessions:open', count: (openCount = open) });

  snapshot = {
    health: healthView(),
    sessions,
    tasks,
    suggestions: [
      ...careCards(sessions, now), // 💤 🎗️ first: they're about the clock, not the queue
      ...wellnessSuggestions(isActive(), sittingSince(now)).map((x) => ({ ...x, care: true })), // 💧 🧘 = care (D-564)
      ...(link ? [link] : []),
      ...(state.suggestion && state.suggestion.until > now ? [state.suggestion] : []),
      ...(state.learnSuggestion && state.learnSuggestion.until > now && !state.settings.hideBlindSpots ? [state.learnSuggestion] : []), // 📚 D-276 · 🙈 none while hidden (D-291)
      ...(untangle ? [untangle] : []),
      ...(cp ? [cp] : []),
      ...(nudge ? [nudge] : []),
      ...(() => {
        const j = jugglerCard(sessions, now);
        return j ? [j] : [];
      })(),
    ],
    pastBedtime: pastBedtime(now),
    ready: readyNotes(),
    apps: Object.keys(apps()),
    vscodeScheme: EDITIONS[defaultEdition(windows)].scheme as Snapshot['vscodeScheme'],
    wellnessOff: !state.settings.waterOn && !state.settings.stretchOn, // both 💧 🧘 checkboxes off (D-652)
    generatedAt: now,
    settings: state.settings,
    hooks: { installed: hooksInstalled(), lastEventAt: state.lastHookAt, ...(hooksMissing().length ? { missing: hooksMissing() } : {}) },
    moma: momaStatus(),
    steering: state.steering,
    coach: coachView(now),
    energy: energyView(now),
    tags: allTags(),
    lenses: allLenses(),
    lens: activeLens()?.id,
    blindSpots: state.settings.hideBlindSpots ? [] : blindSpots(), // 🧠 D-274 · 🙈 hidden = not even sent to the page (D-291)
    tidyUndo: !!state.blindUndo,
    daysOff: state.daysOff,
    reminders: state.reminders,
    usage: usageView(now),
    ghost: ghostView(),
    brainDump: dumpView(), // 📬 D-781
    aboutMe: aboutView(), // 🪪 D-807
    looseEnds: looseView(),
    dayBar: dayBar(tasks, now), // 🕯️ D-783
    trick: trickView(now), // 🎃 D-776
  };
  return snapshot;
}
