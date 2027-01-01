import type { Settings } from './settings.ts';
import type { Lens, Tag } from './tags.ts';
import type { Repeat } from './when.ts';
export type { Repeat } from './when.ts';
import type { Feel } from './sandwich.ts';
export type { Feel } from './sandwich.ts';

// Shapes shared by the server and the page.

/** What *you* care about, not what Claude does (wiki/architecture.md). */
export type SessionState = 'needs-you' | 'done' | 'working' | 'background' | 'idle' | 'ended';
/** Claude is on it: mid-turn (working) or its turn ended but a background job will wake it (background). */
export const isBusy = (st: SessionState) => st === 'working' || st === 'background';

export interface Animal {
  emoji: string;
  name: string;
  color: string;
}

export interface Archived {
  source?: 'vscode'; // archived in the Claude VSCode extension (read-only mirror, S10)
  at: number;
  reason: string;
}

export interface SessionView {
  id: string;
  cwd: string;
  folder: string; // last path segment of cwd
  title?: string; // the session's name in VSCode (custom title, else Claude's ai-title), without our 🦊 face
  tabFace?: boolean; // its VSCode name already starts with its animal (the 🦊 Face-on-tab button, D-187)
  lastPrompt?: string; // your last prompt, one line
  lastReply?: string; // Claude's last message (Stop hook), trimmed
  needsYou?: string; // e.g. "Claude needs your permission to use Bash"
  lastUserAt?: number; // ms — your last prompt (ranking recency, D-34)
  lastActivityAt?: number; // ms — last line in the transcript
  gitBranch?: string;
  state: SessionState;
  stateSince?: number; // ms
  bgJobs?: number; // state 'background': how many jobs Claude is waiting on
  animal: Animal;
  windowOpen: boolean; // a VSCode window has this folder open
  priority: number; // yours, free integer, default 100 (D-35)
  score: number; // 0–100 rule score (D-56) — fallback when Moma has no fresh score
  moma?: MomaScore; // Moma's verdict, if fresh
  recap?: Recap; // "since you last looked" (Moma, 1 mind)
  recapStale?: boolean; // 🌰 a scorable session whose recap isn't current: none yet, or new messages since (D-569)
  recapping?: boolean; // 🌰 Moma is on it (queued or running)
  ledger?: LedgerEntry; // time spent (archived sessions)
  agents?: AgentNode[]; // subagent graph, flat list with parentId
  archived?: Archived;
  sharesRepoWith?: string[]; // ids of other *working* live sessions in the same git repo (D-31)
  draft?: string; // 👽 a message Lazer drafted for this session → Prefill uses it
  task?: TaskLink; // 📦 the ONE task this session works on (D-135) — set on the session, never from the task
  tags?: string[]; // 🏷️ its own tag ids (D-234)
  taskTags?: string[]; // 🏷️ its task's tags: count for the lens, shown faded + 📦, never its own (D-236)
  learning?: boolean; // ☑️ "new to me": you have to learn something first → Moma adds a learning buffer (D-272)
  leftOff?: string; // 📍 its own checkpoint note (D-413)
  spinning?: Spinning; // 🌀 going in circles while working (D-639)
  worklogs?: number; // 🪵 👽 Lazer's work-log entries in its audit log → the card's 🪵 section (D-764)
  redoxRun?: RunLabel; // ▶️ the ♾️ Redox run it's on → "♾️ step 3/8: …" on its card, opens the live chart (D-903)
  feel?: Feel; // 🥪 your 😖 ugh / 😍 like tap (D-774, D-785)
  capped?: CappedView; // ⛽ stopped by the usage limit, while it hasn't moved since (Phase 29e)
  scheduled?: ScheduledView[]; // ⏰ messages that go in later, the next one first (D-1186)
  resetAt?: number; // ⏰ "when the limit resets", if we know (open sessions)
}

/** ⏰ a message you wrote for later */
export interface ScheduledView {
  id: string;
  text: string;
  at: number;
  atReset?: boolean; // goes in when the limit resets
  missed?: string; // it couldn't go in: 'tab-closed', else why
  missedAt?: number;
}

/** ⛽ Capped: a session the usage limit stopped (Phase 29e, wiki/limits.md, D-1092…D-1103) */
export interface CappedView {
  at: number; // when it stopped
  which?: '5-hour' | 'weekly';
  resetsAt?: number; // undefined = not known
  guessed?: boolean; // the reset time is the 5-hour window's, not what Claude said
  auto?: number; // [Auto continue] is set: `continue` goes in at this time
  sentAt?: number; // it went in (the card says "Continuing…" until the session moves)
  missed?: string; // 'tab-closed' = it couldn't go in: the tab is closed → 💬 Prefill; else why
  missedAt?: number;
  streak: number; // auto continues in a row so far (max 3, D-1095)
}

/** 🌀 a working session that looks stuck in a loop (D-628, D-639) */
export interface Spinning {
  since: number; // ms: when the loop started
  tokens: number; // new tokens Claude used since then (cache reads left out)
  why: string; // "the same error 3×" · "the same tool call failed 4×" · "no file changed"
}

/** A session's parent task, as the session sees it. closed = done/archived → greyed chip, no deadline (D-140). */
export interface TaskLink {
  id: string;
  title: string;
  due?: number;
  closed: boolean;
  startBy?: number; // ⏳ Moma's latest sensible start for the task (D-271)
  startBuffer?: StartBuffer; // …and the safety margin in it (D-295)
  workMin?: number; // her estimate for the task…
  learnMin?: number; // …and its learning buffer (D-285)
}

/** One of a task's sessions, as the task sees it (view + jump only). */
export interface TaskSessionLink {
  id: string;
  emoji: string;
  name: string; // animal name
  folder: string;
  title?: string; // the chat's name: what the user knows it by, shown instead of the folder
  state: SessionState;
  archived: boolean;
}

// ---- 🛸 Moma (wiki/moma.md) ----------------------------------------------------
export type MindName = 'blaze' | 'drift' | 'sage' | 'muse';
export const MINDS: Record<MindName, { emoji: string; label: string }> = {
  blaze: { emoji: '🔥', label: 'Blaze · urgency' },
  drift: { emoji: '🌊', label: 'Drift · flow' },
  sage: { emoji: '☯️', label: 'Sage · value' },
  muse: { emoji: '🎨', label: 'Muse · interest' }, // interest · novelty · challenge (D-171)
};

export interface MindVote {
  mind: MindName;
  score: number;
  why: string;
}

/** One line of the crew's argument. `score` = that mind changed its vote mid-debate. */
export interface DebateLine {
  who: MindName | 'moma' | 'you'; // 'you' = you jumped into the fight (D-117)
  say: string;
  score?: number;
  to?: MindName | 'moma' | 'you'; // who this line answers (D-116) — no fixed order, real replies
}

export interface MomaScore {
  score: number; // weighted median of the crew (D-80)
  estimateMin?: number; // median — you never estimate (D-63)
  learnMin?: number; // ☑️ the learning buffer on top, only for "new to me" items (median, D-285)
  difficulty?: number; // 1–5, median
  why: string; // the reason of the mind closest to the median
  spread: number; // max − min of the votes → confidence
  votes: MindVote[];
  pickedBy: MindName[]; // minds that put this item first
  momaNudge?: number; // 🛸 only one mind voted → Moma's ruling moved its score by this (±15, D-576)
  crewPick?: boolean; // THE crew's pick: most minds put it first (≥ 2); a 2–2 split goes to Moma (the higher final score) (D-172)
  debate?: DebateLine[]; // the crew arguing about it (round 2, D-81 / D-114); Moma has the last word
  debateAt?: number; // when they last argued — fights are reused while fresh (D-119)
  fightAt?: number; // when THIS fight started — the page plays each fight once (D-223)
  at: number;
}

export interface Recap {
  lines: string[]; // max 3
  needsFromYou?: string;
  doneness?: 'done' | 'in-progress' | 'stuck' | 'nothing-for-you'; // 🏝️ an unrelated offer: nothing waits on you (D-471)
  draft?: string; // suggested next message → Prefill (D-41)
  fresh?: boolean; // view only: new since you last looked (else it's "where it stands")
  old?: boolean; // view only: a message came after it, so it may be wrong now (D-580)
  at: number;
}

export interface LedgerEntry {
  start: number; // ms — your first prompt
  end: number; // ms — archived
  focusMinAuto: number; // overlap with working hours (D-62, D-88)
  focusMin: number; // what counts — your edit wins
  edited: boolean;
}

export interface AgentNode {
  id: string;
  parentId?: string; // undefined = spawned by the session itself
  type: string; // agentType
  description: string;
  activity: string; // emoji badge: 🔍 ✏️ 💻 🌐 🧬 💭 ✅ ❌
  finished: boolean;
}

export interface SteeringNote {
  id: string;
  text: string;
  until?: number; // ms; gone after this
}

export interface MomaStatus {
  roundUsd?: number; // 💲 measured cost of one full round (4 minds + Moma), at today's models (D-208)
  auto: boolean; // header switch: off = only manual runs (N)
  muted: MindName[]; // 🤐 until you unmute (D-397); never all 4 (D-489)
  pausedReason?: string; // she switched herself off (usage/rate limit)
  sleptAt?: number; // she switched herself off because the page was idle 2 h → "back on?" bubble
  budgetUsd: number; // daily soft budget → "turn me off?" nudge
  state: 'idle' | 'running' | 'offline';
  lastRunAt?: number;
  lastError?: string;
  runsToday: number;
  costToday: number; // USD, as reported by Claude
  weights: Record<MindName, number>; // counterweight: the least-followed mind counts a bit more (0.7–1.3, D-173)
  followed: Record<MindName, number>; // mirror: share of your choices that matched each mind's top pick, last 7 days (0–1)
  followN: number; // how many of your choices that's based on
  nextWakeAt?: number;
  nextWakeWhy?: string;
  nextRunAt?: number; // earliest planned automatic run (queued change run or wake-up); none = waits for a change
  nextRunWhy?: string;
  waitingRecaps?: number; // auto on: the crew waits for this many recaps before it may fight (D-546)
}

// ---- 📝 tasks (wiki/tasks.md) ---------------------------------------------------
export type TaskState = 'todo' | 'doing' | 'done';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
  blocker?: Blocker; // 🚧 set = this step is a "must wait for" (D-385); none = a plain step
}

/** 🚧 what a blocker step waits for (D-385). The task is blocked only while its next undone step has one. */
export type Blocker =
  | { kind: 'time'; at: number } // always a full date + time, never time-only (D-463)
  | { kind: 'task'; id: string } // that task is done
  | { kind: 'session'; id: string } // archived as done, or Moma's recap says done (D-542)
  | { kind: 'manual'; why?: string }; // you tick it; `why` = what happened, e.g. its task got archived undone (D-543)

/** Where "open" takes you (D-66). No free shell commands: apps come from YOUR list (apps.json in your data folder). */
export type JumpTarget =
  | { kind: 'url'; url: string } // https:// or mailto:
  | { kind: 'path'; path: string } // file or folder
  | { kind: 'vscode'; path: string } // folder in VSCode
  | { kind: 'app'; app: string } // a name from your app list
  | { kind: 'lazer'; prompt: string }; // Phase 5

export interface Task {
  id: string; // "t-…"
  title: string;
  notes?: string;
  subtasks: Subtask[]; // one level only (D-57)
  state: TaskState;
  createdAt: number;
  startedAt?: number; // first time it became doing → ledger start (D-71)
  doingSince?: number; // start of the CURRENT doing stretch (the "Doing · 12 min" timer)
  repeat?: Repeat; // 🔁 done → the next copy appears with its next due (D-124)
  seriesId?: string; // 🔁 a copy: the id of the series' first task, so its done copies show as one row in 🪬 Retrox (D-604)
  stints?: [number, number][]; // finished doing stretches → time log counts only these, not paused days
  startEst?: number; // 🎯 Moma's estimate (min) the FIRST time it went to doing: the whole job, before any of it was done (D-819)
  doneAt?: number;
  touchedAt: number; // last change by you → recency
  due?: number;
  priority: number;
  links?: JumpTarget[]; // 🔗 several per task (D-348); one `target` before Phase 15 (state.ts migrates it)
  linkSel?: number; // the highlighted link, saved across restarts (D-436); moving it is never a change (no log, no run)
  leftOff?: string; // 📍 checkpoint note (D-426): same field as the old "where did I stop?", so old notes carry over
  askLeftOff?: boolean; // you switched away from it → the card asks once
  lazerDone?: { at: number; result: string }; // 👽 Lazer finished it — YOU confirm with ✓ Got it (D-78)
  archived?: Archived;
  tags?: string[]; // 🏷️ tag ids (D-234); steps follow their task (D-253)
  learning?: boolean; // ☑️ "new to me" — only you tick it (D-272)
  color?: string; // 🎨 its card colour, like a session's: random among the colours no open task uses, yours to change (D-565)
  learnTopic?: string; // 📚 a learning task: the 🧠 topic it practises → done = "practised N×" (D-276)
  feel?: Feel; // 🥪 your 😖 ugh / 😍 like tap: only you set it (D-774, D-785)
}

export interface TaskView extends Task {
  score: number; // rule score 0–100
  moma?: MomaScore;
  ledger?: LedgerEntry;
  sessions?: TaskSessionLink[]; // 📦 sessions that point to this task (derived)
  sessionFocusMin?: number; // their finished time, shown separately: "+ 1 h 20 min in 3 sessions" (D-139)
  startBy?: number; // ⏳ Moma's latest sensible start: due − (estimate + learning + buffer) in your work hours (D-271, D-295)
  startBuffer?: StartBuffer;
  blocked?: { step: string; title: string; blocker: Blocker }; // 🚧 its next undone step waits (D-385) → the 🚧 Blocked group (D-421)
  redoxFit?: { name: string; score: number }; // ♾️ a Redox profile that fits it well, by its tags (D-733)
  worklogs?: number; // 🪵 👽 Lazer's work-log entries in its audit log → the card's 🪵 section (D-764)
}

/** ⏳ the safety margin in the start-by (D-295): max(1 work day, 50% of the effort); due today → just 50% */
export interface StartBuffer {
  min: number; // work minutes
  day: boolean; // it's the "1 work day" floor → shown as "1 day buffer"
  ghostMin?: number; // 👻 of which: your usual ghost minutes for the days it spans (D-645)
}

/** 🫧 one loose end after "done" (D-621…D-627): a dirty repo, or a task's undone steps */
export interface LooseCard {
  id: string;
  itemId: string; // the task / session that was done
  itemKind: 'task' | 'session';
  itemTitle: string;
  emoji: string;
  kind: 'repo' | 'steps';
  repo?: string; // the repo's top folder, as git spells it
  files?: string[]; // uncommitted, relative to the repo, minus Ignore Forever
  unpushed?: number; // commits no remote has
  steps?: string[]; // kind steps: the undone ones, live
  at: number;
}

/** 👻 the snapshot's view of ghosts (D-640…D-643) */
export interface GhostView {
  active?: { start: number; draft?: string };
  reasons: string[]; // old reasons, newest first: suggestions while typing
}

/** 📬 brain dump (D-770, D-781): a note kept as typed; 👽 Lazer's [👽 Sort] proposal waits for your tick */
export interface DumpProposal {
  kind: 'task' | 'remind' | 'bin';
  text?: string; // task: its title (date words work, like quick-add) · remind: the reminder's text
  time?: string; // remind: HH:MM
  once?: boolean; // remind: just once (else every day)
  why?: string; // one short line from Lazer
}
export interface DumpNote {
  id: string;
  text: string;
  at: number;
  proposal?: DumpProposal;
}

/** 🪪 About me (D-807…D-816) */
export interface AboutMeView {
  text: string;
  undo?: { at: number; before: string; after: string }; // 👽 Lazer's last change, until you undo or dismiss it (D-813)
  pending?: { at: number; text: string; before: string; flags: string[] }; // 👽 his change that tripped ⚠️, waiting for your click (D-816)
}

/** 💡 a proposal card — never a real item until you say so (D-76). */
export interface Suggestion {
  id: string; // "water" | "stretch" | "moma-…"
  source: 'wellness' | 'moma';
  emoji: string;
  title: string;
  why: string;
  forLazer?: boolean; // Moma thinks Lazer could do it (Phase 5)
  link?: { sessionId: string; taskId: string }; // 🔗 "this session works on that task" → [Link] [Nah] (D-142)
  untangle?: string; // 🧶 a put-off item → [🧶 Untangle] [Nah] (D-284)
  untangleRef?: string; // …and how the Lazer box names it (@passport)
  learn?: string; // 📚 a learning task for this 🧠 topic id (D-276)
  blockStep?: { task: string; step: string }; // 🚧 a manual blocker's daily nudge → [✓ Cleared] [Not yet] (D-438)
  checkpoint?: string; // 📍 the task you just left → [Already noted] [Take me there] [Nah] (D-414)
  nudge?: 'bedtime' | 'reminder' | 'juggle'; // 💤 [💤 Going] [🔜 15 more min] · 🎗️ [✓] [🔜] · 🤹🏻‍♂️ [OK]
  care?: boolean; // 💤 💧 🧘 🎗️ = care: the break page shows these; work cards wait (D-564)
}

/** 🧠 One of your blind spots: knowledge / a skill to improve, or what you tend to avoid (D-274). Moma's second memory. */
export interface BlindSpot {
  id: string;
  text: string;
  at: number; // added
  practised: number; // 📚 learning tasks done for it
  improvedAt?: number; // 🎓 you marked it "nailed it" → Moma stops using it (D-275)
}

/** 💾 something went wrong with VS-Stagent itself → a notice on the page until [Got it] (D-1112, D-1113) */
export interface HealthView {
  recovered?: { at: number; backupAt?: number; brokenFile?: string }; // state.json couldn't be read; backupAt = the copy used
  crashed?: { at: number; times: number; log: string }; // the server stopped by itself and was started again
}

export interface Snapshot {
  health?: HealthView;
  settings: Settings; // ⚙ (D-197)
  sessions: SessionView[];
  tasks: TaskView[];
  suggestions: Suggestion[];
  apps: string[]; // names from your app list, for the jump-target picker
  vscodeScheme?: 'vscode' | 'vscode-insiders'; // the VSCode edition you use (Stable / Insiders): 💻 links' address
  wellnessOff: boolean; // 💧/🧘 reminders switched off
  generatedAt: number;
  pastBedtime?: boolean; // 🌙 a quiet line, nothing else (D-381)
  ready?: { id: string; title: string; at: number }[]; // 🔓 a task / session blocker cleared, the last 🚧 → one toast each (D-422)
  hooks: { installed: boolean; lastEventAt?: number; missing?: string[] }; // installed = our url is in ~/.claude/settings.json; missing = an older set (❔ 🔧 Prerequisites → [Update])
  moma: MomaStatus;
  steering: SteeringNote[];
  coach: CoachView; // 🏆 wins · 💟 tickets · 🧘 break (Phase 7)
  energy: EnergyView; // 🔋 the header chip
  tags: Tag[]; // 🏷️ every tag (D-234)
  lenses: Lens[]; // 🕶️ your saved filters (D-241)
  lens?: string; // the lens that's on; none = 🌐 All (D-253: one for the whole app)
  blindSpots: BlindSpot[]; // 🧠 (D-274)
  tidyUndo: boolean; // 🧹 the list before the last tidy is kept → one ↩ Undo (D-274)
  daysOff: string[]; // ⛱️ 'YYYY-MM-DD', sorted (D-296)
  hiddenDates?: { due: number[]; block: number[] }; // 📅 items the lens hides: just their dates → "(Hidden item 🙈)" on the Calendar (D-469)
  reminders: Reminder[]; // 🎗️ (D-312)
  ghost?: GhostView; // 👻 (D-640)
  brainDump?: DumpNote[]; // 📬 newest first (D-770, D-781)
  aboutMe?: AboutMeView; // 🪪 (D-807…D-816)
  looseEnds?: LooseCard[]; // 🫧 Queue cards after something is done (D-625)
  usage?: UsageLimits; // ⛽ none = never seen (API-key login, or no Claude run yet) (D-635, D-648)
  dayBar?: DayBarView; // 🕯️ D-783
  trick?: TrickView; // 🎃 D-776
}

/** 🕯️ the day bar (D-783, D-784): last bedtime → next bedtime, one mark per fixed time in that span */
export interface DayBarView {
  from: number; // ms: last night's bedtime
  to: number; // ms: tonight's bedtime (the night ends after 06:00 or 3 quiet hours, D-577)
  marks: DayMark[];
}
export interface DayMark {
  at: number;
  kind: 'work' | 'reminder' | 'due' | 'startBy' | 'blocker' | 'bedtime';
  text: string; // what, with its emoji; the page adds the time
}

/** 🎃 this week's trick, or last week's verdict waiting for [Keep] / [Drop] (D-776, D-786) */
export interface TrickView {
  id?: string; // none = nothing this week (every trick was used in the last 8 weeks, D-790)
  why?: string; // the 📊 number it was picked from
  review?: { id: string; verdict: 'helped' | 'no change'; before?: number; after?: number };
}

/** ⛽ one Claude plan window: how much is used, when it resets */
export interface UsageWindow {
  pct: number; // 0–100
  resetsAt?: number; // ms
}
/** ⛽ Claude's plan limits, as the last run reported them (D-648): only as fresh as `at` (D-649) */
export interface UsageLimits {
  fiveHour?: UsageWindow;
  week?: UsageWindow;
  at: number; // ms: when this was measured
  source: 'run' | 'cache' | 'asked'; // a live run of ours, Claude's own (often stale) cache in ~/.claude.json, or you asked just then (D-1185)
}

/** 🎗️ your own reminder (D-312…D-314, D-416, D-417, D-469): not a task — no score, no win, no ledger. */
export interface Reminder {
  id: string; // "r-…"
  text: string;
  time: string; // 'HH:MM', local
  on: boolean;
  once: boolean; // Just once → turns itself off after firing (D-417); false = every day
  letFinish: boolean; // ☑️ wait for running Claude work first, unticked by default (D-416)
  tags?: string[]; // 🏷️ follows the lens like a task (D-469)
  lastFired?: number;
  doneAt?: number; // ✓ today's card answered
  snoozeUntil?: number; // 🔜 15 more min (D-407)
}

// ---- 🏆 coach (wiki/coach.md, D-151…D-158) ----------------------------------------------------------------
/** A task ✓ done or a session archived as `done` (D-151). Kept forever — the Pond feeds on it later. */
export interface Win {
  id: string; // task / session id
  kind: 'task' | 'session' | 'learn'; // learn = 🎓 a topic you nailed (D-277)
  title: string; // "Passport" · "Frog · api"
  emoji: string; // 📝 for tasks, 🎓 for topics, the animal for sessions
  creature?: string; // 🐠 the random animal a task / 🎓 win rolled once (D-278); none = the old fish rules
  at: number;
  focusMin: number; // at the time of the win (the ledger wins if you edit it later)
  est?: number; // Moma's estimate (min) at the win. Not shown: by then she estimates "what's left now", not the whole job (D-818)
  startEst?: number; // 🎯 a task's estimate from when it first went to doing → 📊 estimates vs reality (D-819)
  tags?: string[]; // 🏷️ the item's tags when it was won → still "Hidden item" after the item is gone (D-246)
  grow?: number; // 🪸 a coral's own size, rolled once at the win (×0.55…1.65, D-339), never from focus time (D-286)
  aura?: boolean; // ✨ its item was retro'd (or its session's task was): the reward for a retro (D-521, D-526)
  thanks?: string[]; // 💬 Moma's 3 thank-you lines for this win (D-794); none = the page's generic bank
  thanksDue?: boolean; // 💬 ⚙ Auto Moma was on at the win: her next scoring run writes `thanks`, then this goes (D-794)
  coin?: true; // 🪙 a task / 🎓 win whose animal still waits for a 🎮 game (D-873, D-880, D-940): not in the Pond yet
  fake?: true; // 🚩 won with a test coin (FEATURES.freeCoins, D-942): find these and wipe them
}

/** 🗿 where you dragged a keepsake (D-792). x = world px from the Pond's left end (it grows to the right, so a spot
 *  you chose stays put); f = 0…1 down the meadow or the water, since their heights follow the window. */
export interface Keep {
  x: number;
  med: 'land' | 'water';
  f: number;
}

// ---- 🔋 energy · 📊 stats (D-178…D-184) ----------------------------------------------------------------------------
export interface EnergyView {
  level: 1 | 2 | 3; // what counts (your tap wins until the next break)
  auto: 1 | 2 | 3; // the guess
  override: boolean;
  why: string[];
  signals: { sinceBreakMin: number; todayMin: number; switches15: number; replyMs?: number; usualReplyMs?: number; bestHours: number[] };
}
export interface StatsView {
  days: number;
  hours: number[][]; // [Mon..Sun][hour] active minutes
  where: { label: string; kind: 'repo' | 'task'; min: number }[];
  wins: { day: string; count: number; min: number }[];
  streak: number;
  bedtime?: { nights: number; lateNights: number; avgMin: number; latest?: { night: string; min: number } }; // 🌙 the last 4 weeks (D-409)
  estimates: { title: string; est: number; real: number }[]; // 🎯 tasks only (D-819)
  estimateBias?: number; // + = things take longer than Moma thinks (median, %)
  estimateError?: number; // median miss, %
  crew: ({ week: string } & Record<MindName | 'you', number>)[];
  breaks: { day: string; earned: number; taken: number }[];
  care: { day: string; water: number; stretch: number }[]; // 💧 🧘 reminders you marked done (D-228)
  naps?: { day: string; had: number; through: number }[]; // 🎐 naps that ended vs gone through (D-863)
  spend: { day: string; crew: number; moma: number; runs: number; lazer?: number; lazerTurns?: number; retrox?: number; retroxTurns?: number }[]; // 🛸 US$ per day (D-229) · 👽 🪬 bills (D-540)
  drag: { title: string; waitedH: number; started: boolean }[];
  ghosts: { days: { day: string; count: number; min: number }[]; reasons: { reason: string; count: number; min: number }[]; perWorkDay: number }; // 👻 in 🕒 Time (D-644)
  energy: EnergyView;
  since?: number; // first activity logged (the logs only start when this feature shipped)
}

export interface CoachView {
  wins: Win[]; // today's
  winsLine?: string; // Moma's one line about them (from her last run)
  bank: number; // 💟 minutes banked today (max 60)
  coins: number; // 🪙 unspent (D-887); the 🎮 Game button shows only when > 0
  freeCoins?: boolean; // 🚩 the test switch is on: coins never run out (D-942)
  meterMin: number; // focus minutes since the last ticket / break → the next ticket = this ÷ 5
  meterRunning: boolean; // something is open now → the meter keeps growing between snapshots
  brk?: { start: number; until: number; min: number }; // 🧘 a break is running
  away?: { from: number; to: number }; // the last break → "while you were away"
  lastTicket?: { id?: string; at: number; min: number; bank: number; title: string; creature?: string; coin?: boolean; undoId?: string }; // coin: it earned a 🪙, not an animal // undoId: a guessed win (archived in VSCode) → [Not done] // → toast: 🐠 who moved in + 💟 (min 0 = no ticket)
}

export interface JumpResult {
  ok: boolean;
  status: 'opened' | 'window-not-confirmed' | 'error';
  message?: string;
}

export const ARCHIVE_REASONS = ['done', 'abandoned', 'superseded', 'parked'] as const;
export const DEFAULT_PRIORITY = 100;
/** 🎤 talk within 10 min of a fight's last line → you join that fight; later → a fresh one (server decides, the page shows it the same way) */
export const FIGHT_CONTINUE = 10 * 60_000;

/** Who is who in a debate line: 🔥 🌊 ☯️ 🎨 minds, 🛸 Moma, 🌏 you (the Earth, as in the Quorum). */
export const SPEAKER_EMOJI = (who: DebateLine['who']): string => (who === 'moma' ? '🛸' : who === 'you' ? '🌏' : MINDS[who].emoji);

// ---- 👽 Lazer (wiki/lazer.md) -----------------------------------------------------------------------------
export type LazerItem =
  | { kind: 'user'; text: string; files?: string[]; at: number } // files: 📎 what you attached, as uploads/<name> in the agent's folder
  | { kind: 'assistant'; text: string; streaming?: boolean; at: number }
  | { kind: 'tool'; id: string; name: string; input: string; ok?: boolean; output?: string; at: number } // folded to one line
  | { kind: 'permission'; requestId: string; tool: string; input: string; canAlways: boolean; outcome?: 'allowed' | 'denied' | 'gone'; at: number }
  | { kind: 'note'; text: string; at: number }
  // ❓ the agent asks a multiple-choice question (Claude's AskUserQuestion tool): clickable options, not Allow / Deny
  | { kind: 'question'; requestId: string; questions: AskQuestion[]; answers?: Record<string, string>; outcome?: 'answered' | 'skipped' | 'gone'; at: number };

export interface AskQuestion {
  question: string;
  header?: string;
  options: { label: string; description?: string; preview?: string }[]; // preview = the thing itself: a text, a drawing in letters
  multiSelect?: boolean;
}

export interface LazerState {
  status: 'idle' | 'thinking' | 'waiting'; // waiting = an Allow / Deny card or a ❓ question is open
  sessionId?: string;
  model: string; // '' = your default
  mode: string; // permission mode
  items: LazerItem[];
  lastError?: string;
  workingOn?: WorkingOn; // 🪵 the item his reminders + auto log go to (D-752)
  autoLog: boolean; // 🪵 ⚙ [Auto log] (D-723, D-726)
  pendingLogs: PendingLog[]; // 🪵 written to the audit log once their Undo window is over (D-754)
}

/** 🪵 "Working on": the item at the top of Lazer's chat (D-752) */
export interface WorkingOn {
  id: string;
  kind: 'task' | 'session';
  title: string;
  emoji: string;
}

/** 🪵 a work log Lazer just made: Undo is possible until `until` (D-754) */
export interface PendingLog {
  lid: string;
  id: string;
  title: string;
  until: number;
  auto: boolean;
}

/** 🪵 one entry of an item's work log, as shown on its card (D-764) */
export interface WorkLogEntry {
  t: number;
  request: string;
  summary: string;
  auto?: boolean;
}

/** 📋 a message template for Lazer's box (D-712…D-715) */
export interface LazerTemplate {
  id: string;
  name: string; // starts with its emoji
  text: string; // [blanks] in brackets
  why: string; // what it does, under its name
  builtIn?: boolean;
}

// ---- 🪬 Retrox (wiki/retrox.md) ---------------------------------------------------------------------------
/** One line in the Retrox dropdown: a done task, or a session archived as done (D-492, D-510). */
export interface RetroPick {
  id: string;
  kind: 'task' | 'session';
  title: string; // "(Hidden item 🙈)" when the lens hides it: can't be picked (D-561)
  emoji: string;
  at: number; // when it was finished
  hidden?: boolean;
  retroAt?: number; // ✅ retro'd (written to ♾️ Redox) last on this day; can go again (D-511)
  chatsGone?: boolean; // ❗ its work chats are gone (D-538, D-562)
  retroChatGone?: boolean; // ❗ there was a retro, its chat is gone (D-537, D-562)
  hasRetro?: boolean; // a retro chat exists → picking it opens that chat again
  unfinished?: boolean; // ⏳ that chat was never written to ♾️ Redox (no ✅ Final + Write yet)
  series?: string; // 🔁 tasks with the same key are one repeating series: one row in the list (D-604)
  pendingNotes?: number; // 📝 ♾️ Redox notes waiting for this item (D-717)
}

/** 🧪 one check of a profile (D-690): asked of a fresh agent that sees only the new documents, labelled by Retrox */
export interface RetroCheck {
  q: string;
  want: string; // the expected answer, from checks.md (the checker never sees it, D-746)
  got?: string; // the checker's answer
  label?: '✅' | '✏️' | '❌'; // same · changed on purpose · broken (D-691)
  why?: string;
}

/** 🧪 the checks of one ✅ Final answer (its block key) */
export interface RetroChecks {
  key: string; // the redox answer these ran on
  round: number; // 1…3 per ✅ Final (D-747)
  status: 'running' | 'labelling' | 'done' | 'error' | 'stopped';
  error?: string;
  results: RetroCheck[];
}

/** ♾️ one file Retrox wants to write after ✅ Final, as a diff (D-559) */
export interface RedoxChange {
  path: string; // relative to the profile's folder; "../redox/notes-…" = a note in the router's folder
  kind: 'new' | 'edit' | 'delete' | 'same';
  lines: { t: ' ' | '+' | '-' | '…'; s: string }[]; // '…' = unchanged lines folded away
}

/** ♾️ what ✅ Final would write: into which profile, and every file as a diff (D-587…D-599) */
export interface RedoxPlan {
  profile: string; // Retrox's pick (without "redox-")
  line: string;
  isNew: boolean; // no such profile yet → you may rename it before Write (D-598)
  renameOf?: string; // `--- rename: <old> -> <profile>`
  mergeFrom?: string; // `--- merge: <from> -> <profile>`
  changes: RedoxChange[]; // paths relative to the profile; "../redox/…" = the router's folder
  key: string; // sha1 of his answer: Write refuses a changed one
  written: boolean;
  profiles: { name: string; line: string }[]; // to pick another one (D-598)
  checks?: RetroChecks; // 🧪 for this answer, once they ran (D-690…D-694, D-746…D-748)
  stale?: boolean; // 🔀 the profile changed on disk after this retro opened → [Merge latest] (D-756)
  blocked?: string; // why [♾️ Write] is off right now (no checks yet, a ❌, running…)
}

/** ♾️ one profile in the list on the Retrox start page (D-594) */
export interface RedoxProfileView {
  name: string;
  line: string;
  items: { id: string; title: string; emoji: string; at: number; hidden?: boolean }[];
  uses?: { loaded: number; go: number; lastAt: number }; // 🔢 real uses, loaded and "go" apart (D-688, D-689)
  strongest?: 'haiku' | 'sonnet' | 'opus' | 'fable'; // 🔰 the strongest model its chart uses, main chat included (D-912)
  tokens?: { avg: number; runs: number }; // 🔢 tokens per finished run, averaged (D-923)
}

/** ▶️ one run of a Redox flow (D-917…D-920): its fitted chart and each step's status. Steps not reached have none. */
export interface RedoxRunView {
  id: string;
  profile: string;
  flow: string;
  status: 'fitted' | 'running' | 'done' | 'stopped';
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  why?: string;
  tokens?: number; // 🔢 so far (running) or in all (ended), D-923
  steps: Record<string, { state: 'now' | 'needs-you' | 'done'; ms: number; rounds: number }>;
  item?: { id: string; title: string };
}

/** ▶️ the run a session is on, for the label on its card (D-903): "♾️ step 3/8: …" */
export interface RunLabel { id: string; profile: string; at: number; total: number; step?: string; label?: string; state?: 'now' | 'needs-you' | 'done' }

/** 📝 one pending ♾️ Redox note (D-686): what a flow run changed, waiting for a retro to fold it in */
export interface RedoxNote {
  file: string;
  id: string; // the task / session it ran on
  title?: string; // that item's title, when VS-Stagent still knows it
  profile?: string; // the profile that ran (from the file name, or its first line in older notes)
  first?: string; // its first real change line (D-750)
  at: number; // last written
}

export interface RetroxState {
  status: 'idle' | 'thinking' | 'waiting'; // waiting = a ❓ question is open
  model: string; // ⚙ (D-507, D-539)
  open?: { id: string; kind: 'task' | 'session'; title: string; emoji: string; startedAt: number; cost: number; writtenAt?: number; before?: number; checks?: RetroChecks };
  items: LazerItem[];
  lastError?: string;
}
