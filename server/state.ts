import type { ScheduledMessage } from './scheduled.ts';
import type { AboutMeView, DumpNote, Animal, Archived, BlindSpot, CoachView, JumpTarget, Keep, LedgerEntry, MindName, LazerTemplate, MomaScore, Recap, Reminder, RetroChecks, SessionState, WorkingOn, SteeringNote, Subtask, Suggestion, LooseCard, Task, TaskState, UsageLimits, Win } from '../shared/types.ts';
import type { Feel } from '../shared/sandwich.ts';
import { backupIfDue, readState, STATE_FILE, writeFileSafely, type Recovered } from './safeFile.ts';
import { freeColor, LEGACY } from './animals.ts';
import { applySettings, setDaysOffLive, cleanSettings, DEFAULT_SETTINGS, type Settings } from '../shared/settings.ts';
import type { Lens, Tag } from '../shared/tags.ts';

// VS-Stagent's own data (D-11). Never copies transcripts.

export interface SessionMeta {
  priority?: number;
  archived?: Archived;
  needsYou?: { at: number; message: string };
  doneAt?: number; // Stop hook, or busy → idle seen by us
  lastLookedAt?: number; // you jumped to it or prompted it
  lastReply?: string; // Claude's last message (Stop hook), plain + trimmed for the card
  lastReplyFull?: string; // up to ~4k chars, recap input only
  lastStatus?: string; // last seen session-file status, to detect busy → idle
  recap?: Recap;
  draft?: string; // 👽 Lazer's draft for this session (💬 Message box)
  draftAt?: number; // when → stale once you've messaged the session after it (here or in VSCode)
  recapOf?: number; // the newest message her last recap (or "nothing to recap") covered → current while nothing came after (D-467)
  recapFailedAt?: number; // a failed recap → the crew waits; retried later, or now via 🌰 Request recap (D-546, D-566)
  taskId?: string; // 📦 the ONE task this session works on (D-135)
  tags?: string[]; // 🏷️ its own tag ids (D-234)
  learning?: boolean; // ☑️ "new to me" (D-272)
  leftOff?: string; // 📍 its own checkpoint note (D-413)
  feel?: Feel; // 🥪 your 😖 ugh / 😍 like tap (D-774, D-785)
  /** ⛽ stopped by the usage limit (Phase 29e, D-1092…D-1103). auto = when [Auto continue] fires; missed = it couldn't */
  capped?: { at: number; which?: '5-hour' | 'weekly'; resetsAt?: number; guessed?: boolean; auto?: number; sentAt?: number; missed?: string; missedAt?: number };
  /** ⛽ Auto continue is on for this session: how many in a row (max 3, D-1095), when the last `continue` went in */
  autoCont?: { streak: number; sentAt?: number };
}

export interface MomaState {
  auto: boolean; // the header switch — off = only manual runs (N)
  dailyBudgetUsd: number; // above this she suggests switching her off
  weights: Record<MindName, number>; // counterweight, derived from `follows` (D-173), 0.7–1.3
  picks: Partial<Record<MindName, string>>; // each mind's last top pick → learn from what you actually do
  follows?: { at: number; id: string; minds: MindName[] }[]; // your choices (7 days): which minds had it as their top pick (none = you went for it yourself)
  today: { date: string; runs: number; cost: number; wakeRuns: number };
  scores: Record<string, MomaScore & { stateAt: SessionState | TaskState }>; // stale when the item's state moved on
  wakeups: { at: number; why: string }[];
  pausedReason?: string; // she switched herself off (limits)
  sleptAt?: number; // she switched herself off: the page was idle 2 h (D-132) → reminder bubble when you are back
  muted: MindName[]; // 🤐 no prompt sent at all, until you unmute (D-301, D-397)
  /** 💲 measured average cost of one run, per kind + the model it was measured on (D-208) */
  avgCost?: Partial<Record<'mind' | 'debate', { usd: number; model: string; n: number }>>;
}

export interface State {
  sessionAnimals: Record<string, Animal>; // 🐾 each session keeps its own animal + colour for life, saved as-is (D-461, D-462)
  /** before Phase 17: one flat index into the old 84-animal list. Read once by load(), then gone (D-548) */
  animals?: Record<string, number>;
  sessions: Record<string, SessionMeta>;
  lastHookAt?: number; // last hook event ever received → hooks are live
  moma: MomaState;
  steering: SteeringNote[];
  ledger: Record<string, LedgerEntry>; // time spent per archived session / done task (D-62, D-72)
  tasks: Record<string, Task>;
  trash: { task: Task; ledger?: LedgerEntry; at: number; links?: string[]; cleared?: { taskId: string; step: Subtask }[] }[]; // deleted tasks (last 30) → Undo (links = its sessions, D-140; cleared = 🚧 steps on other tasks as they were before this delete cleared them, D-476)
  linkNah?: string[]; // "sessionId|taskId" pairs you said Nah to → never suggested again (D-142)
  linkSuggest?: { sessionId: string; taskId: string; why: string; at: number }; // the crew's 🔗 idea (no shared Jira key needed)
  wellness: { off: boolean; last: Record<string, number>; snoozed: Record<string, number> }; // 💧 / 🧘 (D-74)
  suggestion?: Suggestion & { until: number }; // Moma's current 💡 (max 1)
  nah: string[]; // suggestion titles you dismissed OR accepted recently → Moma doesn't suggest them (or lookalikes) again
  suggestPauseUntil?: number; // after Add / Nah: quiet for a while (no nagging)
  stats?: { act: { t: number; id: string; kind: 'prompt' | 'jump' | 'task' }[]; replies: { t: number; ms: number }[]; tickets: { t: number; kind: 'earned' | 'taken'; min: number }[]; care?: { t: number; kind: 'water' | 'stretch' }[]; spend?: { t: number; usd: number; who: 'crew' | 'moma' | 'lazer' | 'retrox' }[]; naps?: { t: number; day: string; from: string; to: string; through: boolean }[] }; // 📊 kept 60 days (D-184); care = 💧🧘 done (D-228); spend = 🛸 $ per run (D-229); naps = 🎐 each nap that ended, gone through or not (D-859, D-863)
  energyOverride?: { level: 1 | 2 | 3; at: number; date: string }; // 🔋 your tap: wins until the next break (D-179)
  recovered?: Recovered; // 💾 state.json was broken or missing at a start → the page's notice until [Got it] (D-1112)
  openedDay?: string; // 👋 the last day (YYYY-MM-DD) you had the page open on this PC → no hello notification (D-1143)
  helloDay?: string; // 👋 the day of the last hello notification: once a day at most
  introAt?: number; // 👋 you finished or skipped the first-start intro (D-170) → it won't open by itself again
  vscodeHidden?: string[]; // sessions archived in VSCode, as last seen → newly archived ones count as wins
  coach?: {
    wins: Win[]; // the wins log, forever (D-151, D-160)
    meterFrom: number; // 💟 the work meter counts from here (last ticket / break end)
    bank: { date: string; min: number }; // empties at midnight (D-157)
    brk?: CoachView['brk'];
    away?: CoachView['away'];
    lastTicket?: CoachView['lastTicket'];
    winsLine?: { key: string; text: string }; // Moma's line, valid while today's wins don't change
    lastBreakAt?: number; // 🔋 "time since your last break"
    keeps?: (Keep | null)[]; // 🗿 index = keepsake number (one per 10 wins, D-791); null / missing = never moved, the page picks a spot
  };
  settings: Settings; // ⚙ (D-197)
  tags: Record<string, Tag>; // 🏷️ (D-234)
  lenses: Record<string, Lens>; // 🕶️ saved filters, made on ⚙ only (D-241)
  lens?: string; // the one that's on; none = 🌐 All
  blindSpots?: BlindSpot[]; // 🧠 Moma's second memory (D-274)
  blindUndo?: BlindSpot[]; // 🧹 the list before the last tidy → one ↩ Undo
  learnSuggestion?: Suggestion & { until: number }; // 📚 Moma's learning idea (max 1 a day, D-276)
  learnOffered?: string; // 📚 the day (YYYY-MM-DD) Moma last offered a learning task → max 1 a day (D-276)
  untangleNah?: string[]; // 🧶 put-off items already offered for untangling → never again (D-284)
  bedCard?: { night: string; done?: boolean; snoozeUntil?: number }; // 💤 tonight's card: Going, or snoozed (D-407)
  breakHalved?: boolean; // 💟 D-886 applied once: your ⚙ break ratio doubled (half the reward)
  jugglerDay?: string; // 🤹🏻‍♂️ the day its card was answered → once a day at most (D-481)
  blockNudged?: Record<string, string | number>; // 🚧 manual blocker step id → when its nudge was answered "Not yet" (ms; a day string if saved before D-614)
  /** 🪬 one chat per retro'd item (D-506); past ones are read back from Retrox's own chat files (D-537) */
  retrox?: { retros: Record<string, RetroMeta>; open?: string };
  /** ♾️ Redox profiles (D-587): their items + each item's tags when you clicked Write → the router's suggestions (D-590) */
  redox?: { profiles: Record<string, RedoxProfile> };
  lazer?: { sessionId?: string; model?: string; mode?: string; costToday?: number; costDate?: string; commands?: string[]; workingOn?: WorkingOn; templates?: LazerTemplate[] }; // 👽 the ONE Lazer session · 🪵 "Working on" (D-752) · 📋 your own templates (D-713)
  worklogs?: Record<string, number>; // 🪵 how many work-log lines each item has in the audit log: the card shows its 🪵 section only then (D-764)
  daysOff: string[]; // ⛱️ 'YYYY-MM-DD', sorted (D-296); never touched by work-day changes (D-478)
  reminders: Reminder[]; // 🎗️ (D-312)
  loose?: { cards: LooseCard[]; ignored: Record<string, string[]> }; // 🫧 cards + Ignore Forever per repo (lower-cased root → files) (D-624)
  ghosts?: { active?: { start: number; draft?: string; pausedTask?: string }; log: { start: number; end: number; reason?: string }[] }; // 👻 kept 90 days (D-640)
  brainDump?: DumpNote[]; // 📬 notes kept as typed, newest first (D-770, D-781)
  aboutMe?: AboutMeView; // 🪪 your words about you + 👽 Lazer's last change (Undo) / a change waiting for your click (D-813, D-816)
  usage?: UsageLimits; // ⛽ the last plan limits a run of ours reported (D-648)
  scheduled?: ScheduledMessage[]; // ⏰ messages that go into a session later (D-1186)
  bedtimes: Record<string, string>; // 💤 day → the bedtime set from that day on; that night's = the latest key ≤ it (D-479, D-409)
  /** 🎃 trick of the week (D-776, D-786, D-790): `week` = the Monday ('YYYY-MM-DD') the pick belongs to; `log` = one line per pick, for the 8-week rule */
  /** 🎐 today's naps being watched: "from-to" → work seen in their watched part (D-859) · the ones already judged */
  napWatch?: { day: string; worked: Record<string, boolean>; done: string[] };
  trick?: { week: string; id?: string; why?: string; review?: { week: string; id: string; verdict: 'helped' | 'no change'; before?: number; after?: number }; log: { week: string; id: string; skipped?: boolean; kept?: boolean; verdict?: 'helped' | 'no change' }[] };
}

export interface RetroMeta {
  sessionId: string; // this retro's own chat (Retrox's folder)
  kind: 'task' | 'session';
  startedAt: number;
  cost: number; // US$, the running cost shown on the tab (D-540)
  writtenAt?: number; // ✅ retro'd: you clicked Write → the dropdown marks it (D-511)
  writtenKey?: string; // which ♾️ answer was written (a later ✅ Final gives a new one)
  before?: number; // an earlier retro of the same item was written then (its chat may be gone, D-537)
  profile?: string; // ♾️ the profile it was written into (one retro → one profile, D-588)
  seen?: Record<string, string>; // 🔀 each profile's fingerprint when this retro opened (D-756)
  checks?: RetroChecks; // 🧪 the checks of the newest ✅ Final answer (D-747)
  final?: boolean; // 🧪 you pressed ✅ Final (or 🔀 Merge latest) and his answer to it hasn't come yet: that answer starts round 1
}

export interface RedoxProfile {
  line: string; // when it applies, in one line: the router's index + the skill's description
  createdAt: number;
  items: { id: string; kind: 'task' | 'session'; title: string; emoji: string; tags: string[]; at: number }[]; // tags as they were at Write
  uses?: { loaded: number; go: number; lastAt: number }; // 🔢 counted by `stagent redox use` / `go` (D-688, D-757)
}

export const fresh = (): State => ({
  breakHalved: true, // (a new install starts on the new default)
  sessionAnimals: {},
  sessions: {},
  moma: {
    auto: true,
    dailyBudgetUsd: 0.5,
    weights: { blaze: 1, drift: 1, sage: 1, muse: 1 },
    picks: {},
    today: { date: '', runs: 0, cost: 0, wakeRuns: 0 },
    scores: {},
    wakeups: [],
    muted: [],
  },
  steering: [],
  ledger: {},
  tasks: {},
  trash: [],
  wellness: { off: false, last: {}, snoozed: {} },
  nah: [],
  settings: { ...DEFAULT_SETTINGS },
  tags: {},
  lenses: {},
  daysOff: [],
  reminders: [],
  bedtimes: {},
});

/** Phase 15: one `target` → a list of links (D-348). Trash too, else Undo brings back the old shape. */
function migrateTask(t: Task & { target?: JumpTarget }): void {
  if (!t.target) return;
  t.links ??= [t.target];
  delete t.target;
}

/** Phase 17 (D-461, D-548): the old flat index → the animal + colour it showed, saved as-is. Sessions that never had an
 * index (they showed a hashed one) are saved by the store the first time it sees them. */
function migrateAnimals(s: State): void {
  s.sessionAnimals ??= {};
  for (const [id, i] of Object.entries(s.animals ?? {})) if (LEGACY[i]) s.sessionAnimals[id] ??= LEGACY[i];
  delete s.animals;
}

function prepare(disk: any): State {
  const base = fresh();
  const settings = cleanSettings(disk.settings); // missing or bad → the defaults (D-225)
  const s: State = { ...base, ...disk, moma: { ...base.moma, ...disk.moma }, settings };
  // 💧 🧘 one switch for both → a checkbox each (D-652): "off" carries over to both, once
  if (s.wellness?.off) Object.assign(s.settings, { waterOn: false, stretchOn: false }), (s.wellness.off = false);
  for (const t of Object.values(s.tasks)) migrateTask(t);
  migrateAnimals(s);
  // 🎨 Phase 17: open tasks get a card colour once, like new ones (D-565); finished ones keep the theme's task colour
  const open = Object.values(s.tasks).filter((t) => !t.archived && t.state !== 'done');
  for (const t of open) t.color ??= freeColor(open.map((x) => x.color));
  for (const x of s.trash) migrateTask(x.task);
  // 💟 half the break reward (D-886): whatever ratio you had, once (read from disk: the fresh base says "done")
  if (!disk.breakHalved) (s.settings.breakRatio = Math.min(20, s.settings.breakRatio * 2)), (s.breakHalved = true);
  return s;
}

const loaded = readState(prepare);
export const state: State = loaded.state ?? fresh();
applySettings(state.settings); // 🕗 the ledger, urgency and "by fri" read this
setDaysOffLive(state.daysOff); // ⛱️ …and skip these (D-298)

export function meta(id: string): SessionMeta {
  return (state.sessions[id] ??= {});
}

let timer: NodeJS.Timeout | undefined;
export function saveState(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      saveStateNow();
    } catch (e) {
      console.error('💾 state.json not saved, trying again in 5 s:', e); // a full disk must not take the server down
      clearTimeout(timer);
      timer = setTimeout(saveState, 5_000);
    }
  }, 500);
}

/** On shutdown: a save still waiting out its 500 ms would be lost to process.exit */
export function saveStateNow({ backup = true } = {}): void {
  clearTimeout(timer);
  if (backup) backupIfDue();
  writeFileSafely(STATE_FILE, JSON.stringify(state, null, 2));
}

if (loaded.recovered) {
  state.recovered = loaded.recovered;
  saveStateNow({ backup: false });
}
