// 👋 Demo mode (D-166): during a tour the page shows this fixed, made-up world instead of your real data.
// Shaped exactly like the real API data so every view renders it with no special cases (D-164).
// Your real data stays untouched: writes are blocked in one place (`post` in bits.tsx), reads swap here.
import { useSyncExternalStore } from 'react';
import type { LazerState, RedoxProfileView, RetroPick, RetroxState, MindName, MindVote, MomaScore, SessionView, Snapshot, StatsView, TaskView, Win } from '../shared/types.ts';
import { DEFAULT_SETTINGS } from '../shared/settings.ts';

// ---- the switch ------------------------------------------------------------
let on = false;
const subs = new Set<() => void>();
export const demo = {
  get on() {
    return on;
  },
  set(v: boolean) {
    if (on === v) return;
    on = v;
    if (v) world = build(Date.now()); // fresh relative times each tour
    subs.forEach((f) => f());
  },
  sub(f: () => void) {
    subs.add(f);
    return () => void subs.delete(f);
  },
};
export const useDemo = () => useSyncExternalStore(demo.sub, () => on);
export const DEMO_BLOCKED = '🎭 Demo: nothing changed. Your real data comes back when the tour ends.';

// ---- the world -------------------------------------------------------------
const MIN = 60_000;
const H = 60 * MIN;
let world: ReturnType<typeof build> | undefined; // built on first use (helpers below must exist first)
const w = () => (world ??= build(Date.now()));
export const demoSnapshot = (): Snapshot => w().snap;
export const demoLazer = (): LazerState => w().lazer;
export const demoPondWins = (): Win[] => w().pond;
export const demoStats = (days: number): StatsView => ({ ...w().stats, days });
/** 🪬 a retro mid-way (the tour's Retrox step): no real Retrox run, no tokens; the list + profiles behind it */
export const demoRetrox = (): RetroxState => w().retrox;
export const demoRetroPicks = (): RetroPick[] => w().retroPicks;
export const demoRedoxProfiles = (): RedoxProfileView[] => w().redoxProfiles;

const vote = (mind: MindName, score: number, why: string): MindVote => ({ mind, score, why });
function score(at: number, s: number, votes: MindVote[], extra: Partial<MomaScore> = {}): MomaScore {
  const xs = votes.map((v) => v.score);
  return { score: s, estimateMin: 10, difficulty: 2, why: votes[0].why, spread: Math.max(...xs) - Math.min(...xs), votes, pickedBy: [], at, ...extra };
}

function build(now: number): { snap: Snapshot; lazer: LazerState; pond: Win[]; stats: StatsView; retrox: RetroxState; retroPicks: RetroPick[]; redoxProfiles: RedoxProfileView[] } {
  const frog: SessionView = {
    id: 'demo-frog',
    cwd: 'C:/code/weather-app',
    folder: 'weather-app',
    title: 'Add a 7-day forecast',
    lastPrompt: 'add a 7-day forecast under the current temperature',
    needsYou: 'Claude needs your permission to use Bash: npm install chart.js',
    lastUserAt: now - 18 * MIN,
    lastActivityAt: now - 6 * MIN,
    gitBranch: 'forecast',
    state: 'needs-you',
    stateSince: now - 6 * MIN,
    animal: { emoji: '🐸', name: 'Frog', color: '#4FD36B' },
    windowOpen: true,
    priority: 100,
    score: 88,
    moma: score(
      now - 2 * MIN,
      91,
      [
        vote('blaze', 96, 'Frog has waited 6 minutes for one click. Hostage negotiators get less time to answer.'),
        vote('drift', 90, 'One Allow and Frog runs alone for 20 minutes. Best skip on the whole route.'),
        vote('sage', 84, 'Promised Friday, it is Thursday. The interest on this one is already showing.'),
        vote('muse', 88, 'A forecast chart, finally something with composition. Approve the canvas, darling.'),
      ],
      {
        estimateMin: 2,
        difficulty: 1,
        pickedBy: ['blaze', 'drift', 'muse'],
        crewPick: true,
        debateAt: now - 2 * MIN,
        debate: [
          { who: 'blaze', say: 'SIX MINUTES. Frog asked for one npm install. Glaciers merge faster.' },
          { who: 'sage', say: 'Passport is 23 days open. Frog is 6 minutes old. Seniority, Blaze.', to: 'blaze' },
          { who: 'drift', say: 'Approve Frog, then do the passport while it builds. That is called a route, Sage.', to: 'sage' },
          { who: 'muse', say: 'A chart library? Bold. Derivative, but bold.', to: 'drift' },
          { who: 'moma', say: 'Frog first: one click buys 20 quiet minutes. Sage, your passport is next. Nobody is getting deported today.' },
        ],
      },
    ),
    recap: { lines: ['Built the forecast card layout', 'Wants chart.js for the temperature line'], needsFromYou: 'Allow the npm install', doneness: 'in-progress', fresh: true, at: now - 6 * MIN },
  };
  const fox: SessionView = {
    id: 'demo-fox',
    cwd: 'C:/code/shop-api',
    folder: 'shop-api',
    title: 'Speed up the product search',
    lastPrompt: 'search is slow when the catalog has 50k items, find out why',
    lastUserAt: now - 31 * MIN,
    gitBranch: 'search-index',
    state: 'working',
    stateSince: now - 9 * MIN,
    animal: { emoji: '🦊', name: 'Fox', color: '#FF8A3D' },
    windowOpen: true,
    priority: 100,
    score: 40,
    agents: [
      { id: 'a1', type: 'Explore', description: 'Find the search query code', activity: '✅', finished: true },
      { id: 'a2', type: 'general-purpose', description: 'Benchmark the index', activity: '💻', finished: false },
      { id: 'a3', parentId: 'a2', type: 'Explore', description: 'Read the database docs', activity: '🔍', finished: false },
    ],
  };
  const owl: SessionView = {
    id: 'demo-owl',
    cwd: 'C:/code/scripts',
    folder: 'scripts',
    title: 'Resize photos to passport size',
    lastPrompt: 'write a script that crops my photo to 35x45 mm',
    lastReply: 'Done: crop-photo.ps1 makes a 35×45 mm copy next to the original.',
    lastUserAt: now - 50 * MIN,
    state: 'done',
    stateSince: now - 12 * MIN,
    animal: { emoji: '🦉', name: 'Owl', color: '#A57BFF' },
    windowOpen: true,
    priority: 100,
    score: 62,
    moma: score(now - 2 * MIN, 64, [
      vote('sage', 78, 'The script is done and unchecked. A finished thing nobody looks at is a rumour.'),
      vote('blaze', 55, 'Done 12 minutes ago. Not on fire, just smouldering.'),
      vote('drift', 58, 'Thirty-second check, then archive. Free split.'),
      vote('muse', 65, 'A cropping script: small, tidy, a haiku of a task.'),
    ]),
    recap: { lines: ['Wrote crop-photo.ps1', 'Tested it on one photo'], doneness: 'done', at: now - 12 * MIN },
    task: { id: 'demo-passport', title: 'Renew passport', due: now + 2 * 24 * H, closed: false, startBy: now + 2 * 24 * H - 3 * H, workMin: 15, learnMin: 30 },
  };
  const passport: TaskView = {
    id: 'demo-passport',
    title: 'Renew passport',
    notes: 'Expires next month. Form online, photo needed.',
    subtasks: [
      { id: 'p1', title: 'Fill the online form', done: true },
      { id: 'p2', title: 'Get a photo that fits', done: false },
      { id: 'p3', title: 'Pay the fee', done: false },
    ],
    state: 'todo',
    createdAt: now - 23 * 24 * H,
    touchedAt: now - 3 * 24 * H,
    due: now + 2 * 24 * H,
    priority: 100,
    score: 70,
    moma: score(now - 2 * MIN, 74, [
      vote('sage', 92, 'Open 23 days. Even the photo you planned to use has aged.'),
      vote('blaze', 70, 'Due in 2 days. The countdown is polite now. It will not stay polite.'),
      vote('drift', 60, 'Two steps, ten minutes. Do it while Frog installs.'),
      vote('muse', 52, 'Paperwork. Beige on beige. I will look away.'),
    ], { estimateMin: 15, learnMin: 30, pickedBy: ['sage'] }),
    sessions: [{ id: 'demo-owl', emoji: '🦉', name: 'Owl', folder: 'scripts', state: 'done', archived: false }],
    learning: true, // ☑️ new to me (Phase 13)
    startBy: now + 2 * 24 * H - 3 * H,
  };
  const reply: TaskView = {
    id: 'demo-reply',
    title: 'Reply to Sam about Friday',
    subtasks: [],
    state: 'todo',
    createdAt: now - 26 * H,
    touchedAt: now - 26 * H,
    priority: 100,
    score: 45,
    moma: score(now - 2 * MIN, 48, [
      vote('blaze', 58, 'Sam asked yesterday. Silence is also an answer, just a rude one.'),
      vote('drift', 50, 'Two-minute reply. Squeeze it into a loading screen.'),
      vote('sage', 44, 'Small debt, but debts like company.'),
      vote('muse', 38, 'A calendar reply. The museum is closed for this one.'),
    ], { estimateMin: 3 }),
  };
  const followed = { blaze: 0.33, drift: 0.22, sage: 0.22, muse: 0.11 };
  const wins: Win[] = [
    { id: 'demo-w1', kind: 'session', title: 'Penguin · blog', emoji: '🐧', at: now - 3 * H, focusMin: 45, est: 40 },
    { id: 'demo-w2', kind: 'task', title: 'Book the dentist', emoji: '📝', creature: '🦒', at: now - 90 * MIN, focusMin: 5, est: 5 },
  ];
  // 🏷️ 🕶️ a small tag world (Phase 12): the lens is 🌐 All, so everything shows
  const tags = [
    { id: 'demo-tag-home', name: 'home', square: '🟩' as const },
    { id: 'demo-tag-code', name: 'code', square: '🟦' as const },
  ];
  frog.tags = ['demo-tag-code'];
  fox.tags = ['demo-tag-code'];
  owl.tags = ['demo-tag-code'];
  owl.taskTags = ['demo-tag-home']; // from its task, faded + 📦
  passport.tags = ['demo-tag-home'];
  reply.tags = ['demo-tag-home'];
  const snap: Snapshot = {
    settings: DEFAULT_SETTINGS,
    sessions: [frog, fox, owl],
    tasks: [passport, reply],
    suggestions: [],
    apps: [],
    wellnessOff: false,
    generatedAt: now,
    hooks: { installed: true, lastEventAt: now - MIN },
    moma: {
      auto: true,
      muted: [],
      budgetUsd: 2,
      state: 'idle',
      lastRunAt: now - 2 * MIN,
      runsToday: 14,
      costToday: 0.41,
      weights: { blaze: 0.95, drift: 1.03, sage: 1.03, muse: 1.1 },
      followed,
      followN: 9,
    },
    steering: [{ id: 'demo-steer', text: 'backend work first', until: now + 2 * H }], // 🎯 for the tour's steer step
    tags,
    lenses: [
      { id: 'demo-lens-office', name: 'Office', expr: { t: 'and', of: [{ t: 'tag', id: 'demo-tag-code' }, { t: 'not', e: { t: 'tag', id: 'demo-tag-home' } }] }, newItemsGet: ['demo-tag-code'] },
      { id: 'demo-lens-evening', name: 'Evening', expr: { t: 'or', of: [{ t: 'tag', id: 'demo-tag-home' }, { t: 'untagged' }] }, newItemsGet: ['demo-tag-home'] },
    ],
    blindSpots: [
      { id: 'demo-b1', text: 'Government forms: I freeze at the first unclear field', at: now - 5 * 24 * H, practised: 1 },
      { id: 'demo-b2', text: 'Regex lookbehinds', at: now - 9 * 24 * H, practised: 2 },
      { id: 'demo-b3', text: 'Asking for help early instead of after a day', at: now - 12 * 24 * H, practised: 0 },
      { id: 'demo-b4', text: 'Git rebase conflicts', at: now - 30 * 24 * H, practised: 4, improvedAt: now - 2 * 24 * H },
    ],
    tidyUndo: false,
    // ⛱️ next Friday off, so the tour's Calendar has one to show
    daysOff: (() => {
      const f = new Date(now);
      f.setDate(f.getDate() + (((5 - f.getDay() + 7) % 7) || 7));
      return [f.toLocaleDateString('en-CA')];
    })(),
    reminders: [],
    coach: { wins, winsLine: 'Two down before lunch. Frog is one click from making it three.', bank: 15, coins: 0, meterMin: 20, meterRunning: true },
    energy: { level: 2, auto: 2, override: false, why: ['Break 40 min ago', '3 h worked today'], signals: { sinceBreakMin: 40, todayMin: 180, switches15: 1, bestHours: [9, 10, 15] } },
  };
  const lazer: LazerState = {
    status: 'idle',
    model: '',
    mode: 'default',
    autoLog: true,
    pendingLogs: [],
    items: [
      { kind: 'user', text: "what's left on the passport thing?", at: now - 20 * MIN },
      { kind: 'tool', id: 't1', name: 'stagent', input: 'task show passport', ok: true, output: '2 of 3 steps left', at: now - 20 * MIN },
      {
        kind: 'assistant',
        text: 'Two steps: a photo and the fee. 🦉 Owl already wrote you a crop script, so the photo is one selfie away. The fee I cannot pay. I am an alien, not a sugar daddy.',
        at: now - 19 * MIN,
      },
    ],
  };
  // ~10 creatures: today's 2 wins + a few days back. Never 5 working days in a row: the 🐉 stays a secret (D-227)
  const pondAnimals: [string, string][] = [['🐬', 'Dolphin · api'], ['🦀', 'Crab · infra'], ['🐢', 'Turtle · docs'], ['🦆', 'Duck · tests'], ['🐙', 'Octopus · ui'], ['🦒', 'Giraffe · build']];
  const pond: Win[] = [
    ...pondAnimals.map(([emoji, title], i) => ({ id: `demo-p${i}`, kind: 'session' as const, title, emoji, at: now - (i < 2 ? (i + 1) * 26 : (i + 8) * 24) * H, focusMin: 30 + i * 12 })), // yesterday, the day before, then a week+ back
    ...[0, 1].map((i) => ({ id: `demo-pt${i}`, kind: 'task' as const, title: ['Pay the electricity bill', 'Return the parcel'][i], emoji: '📝', at: now - (i + 10) * 24 * H, focusMin: 10, ...(i === 1 ? { aura: true } : {}) })), // ✨ the parcel was retro'd (the tour's 🪬 list shows it)
    ...wins,
  ];
  return { snap, lazer, pond, stats: stats(now, snap), ...demoRetro(now) };
}

/** A small, believable week for the 📊 tab, in case you click it mid-tour. */
function stats(now: number, snap: Snapshot): StatsView {
  const day = (back: number) => new Date(now - back * 24 * H).toLocaleDateString('en-CA');
  const hours = Array.from({ length: 7 }, (_, d) =>
    Array.from({ length: 24 }, (_, h) => (d > 4 || h < 8 || h > 18 ? 0 : h === 13 ? 10 : h >= 9 && h <= 11 ? 50 : h >= 15 && h <= 17 ? 40 : 25)),
  );
  return {
    days: 7,
    hours,
    where: [
      { label: 'weather-app', kind: 'repo', min: 340 },
      { label: 'shop-api', kind: 'repo', min: 260 },
      { label: 'Renew passport', kind: 'task', min: 25 },
      { label: 'blog', kind: 'repo', min: 90 },
    ],
    wins: [6, 5, 4, 3, 2, 1, 0].map((b, i) => ({ day: day(b), count: [2, 3, 0, 0, 4, 1, 2][i], min: [70, 110, 0, 0, 150, 40, 50][i] })),
    ghosts: {
      days: [6, 5, 4, 3, 2, 1, 0].map((b, i) => ({ day: day(b), count: [3, 1, 0, 0, 4, 2, 1][i], min: [35, 10, 0, 0, 55, 20, 8][i] })),
      reasons: [
        { reason: 'Slack', count: 5, min: 60 },
        { reason: 'a “quick” question', count: 3, min: 40 },
        { reason: 'unknown', count: 3, min: 28 },
      ],
      perWorkDay: 26,
    },
    streak: 3,
    estimates: [
      { title: 'Write the blog post', est: 40, real: 45 },
      { title: 'Book the dentist', est: 5, real: 5 },
      { title: 'Fix the login bug', est: 30, real: 55 },
      { title: 'Tidy the infra notes', est: 60, real: 50 },
    ],
    estimateBias: 12,
    estimateError: 18,
    crew: [{ week: day(6), blaze: 3, drift: 2, sage: 2, muse: 1, you: 1 }],
    breaks: [6, 5, 4, 3, 2, 1, 0].map((b, i) => ({ day: day(b), earned: [15, 20, 0, 0, 25, 10, 15][i], taken: [10, 20, 0, 0, 15, 0, 0][i] })),
    spend: [6, 5, 4, 3, 2, 1, 0].map((b, i) => ({ day: day(b), crew: [0.04, 0.06, 0, 0, 0.03, 0.05, 0.02][i], moma: [0.11, 0.16, 0, 0, 0.08, 0.14, 0.06][i], runs: [24, 33, 0, 0, 17, 29, 12][i] })),
    care: [6, 5, 4, 3, 2, 1, 0].map((b, i) => ({ day: day(b), water: [5, 7, 0, 0, 4, 6, 3][i], stretch: [2, 3, 0, 0, 1, 3, 1][i] })),
    drag: [
      { title: 'Renew passport', waitedH: 23 * 24, started: false },
      { title: 'Reply to Sam about Friday', waitedH: 26, started: false },
    ],
    energy: snap.energy,
    since: now - 30 * 24 * H,
  };
}

/** 🪬 The tour's retro: a small finished task, two rounds of his cold questions, and the chart he drew. */
function demoRetro(now: number): { retrox: RetroxState; retroPicks: RetroPick[]; redoxProfiles: RedoxProfileView[] } {
  const D = 24 * H;
  const chart = [
    '```flow',
    'title "Pay a bill"',
    '',
    'you open "Open the bill email"',
    'agent fetch "Pull the amount, due date + reference"   prompt "Read the PDF; give amount, due date, reference, payee"',
    'check sure "Context-free agent: same numbers as the PDF?"',
    'if "Over 200?":',
    '    wait ok "The other half says yes"',
    'you pay "Pay it in the bank app"',
    'agent file "File the receipt in Bills/"',
    '```',
  ].join('\n');
  const retrox: RetroxState = {
    status: 'idle',
    model: 'opus',
    open: { id: 'demo-pt0', kind: 'task', title: 'Pay the electricity bill', emoji: '📝', startedAt: now - 12 * MIN, cost: 0.31 },
    items: [
      { kind: 'note', text: '🪬 Retro of 📝 Pay the electricity bill', at: now - 12 * MIN },
      { kind: 'tool', id: 'r1', name: 'Bash', input: 'node stagent.mjs retro item demo-pt0', ok: true, output: 'Task "Pay the electricity bill" · 3 steps · 2 chats', at: now - 12 * MIN },
      { kind: 'assistant', text: 'Two chats, three days, one bill. Most of it was finding the PDF again.\n\n1. Where do the bills arrive?\n2. Did anything stop you, or was it just waiting?', at: now - 11 * MIN },
      { kind: 'user', text: '1. email, always the same sender\n2. needed my partner to OK it, it was a big one', at: now - 9 * MIN },
      { kind: 'assistant', text: `Then the OK is your only real blocker, and only for big ones. The rest is an agent's job.\n\n${chart}\n\n1. What counts as "big"?`, at: now - 8 * MIN },
    ],
  };
  const retroPicks: RetroPick[] = [
    { id: 'demo-pt0', kind: 'task', title: 'Pay the electricity bill', emoji: '📝', at: now - 10 * D, hasRetro: true, unfinished: true },
    { id: 'demo-pt1', kind: 'task', title: 'Return the parcel', emoji: '📝', at: now - 11 * D, retroAt: now - 3 * D, hasRetro: true },
    { id: 'demo-p0', kind: 'session', title: 'Dolphin · api', emoji: '🐬', at: now - 26 * H },
  ];
  const redoxProfiles: RedoxProfileView[] = [{ name: 'errands', line: 'Small admin: parcels, forms, bookings', items: [{ id: 'demo-pt1', title: 'Return the parcel', emoji: '📝', at: now - 3 * D }] }];
  return { retrox, retroPicks, redoxProfiles };
}
