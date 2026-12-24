import fs from 'node:fs';
import path from 'node:path';
import type { AppEvent } from '../../shared/events.ts';
import type { BadgesView, BadgeWon } from '../../shared/badges.ts';
import { NAP_WRAP_UP, THEMES, work } from '../../shared/settings.ts';
import { ANIMALS } from '../animals.ts';
import { allWins } from '../coach.ts';
import { on } from '../events.ts';
import { bedtimeAt, nightOf } from '../nudges.ts';
import { DATA_DIR } from '../paths.ts';
import { writeFileSafely } from '../safeFile.ts';
import { state } from '../state.ts';
import { streakBest, streakNow } from '../stats.ts';
import { FAMILIES, familyById, SECRETS, secretById } from './catalog.ts';

// 🏅 The badge module (D-796…D-864). It only LISTENS (D-822): `initBadges()` subscribes to the event bus, and nothing in
// the app's own code imports this folder (server/index.ts wires it up, like a plug). It reads the app's state to judge
// a fact (a bedtime, a day off), never writes it. Its tallies live in their own file: 📊 logs keep 60 days and
// 🧨 Clear data never touches this file, so a badge, once won, is kept forever (D-806, D-845).

const FILE = path.join(DATA_DIR, 'badges.json');
const DAY = 86_400_000;
const MIN = 60_000;
const KEEP_DAYS = 10; // per-day tallies older than this are gone: nothing can still add to them

interface Store {
  v: 1;
  since: number; // the module's first run: nights / days before it are never judged (no data for them)
  won: Record<string, number>; // "family:tierIndex" or a secret id → when
  past: string[]; // won on the first run, from your history (one toast, D-806)
  seenAt: number; // you last opened the 🏅 page
  n: Record<string, number>; // a family's count (or best value); "_x" = a private tally
  day: Record<string, Record<string, number>>; // per-day tallies, pruned to KEEP_DAYS
  sets: Record<string, string[]>; // distinct things: animal kinds, tagged items, themes…
  times: Record<string, number[]>; // recent moments, for "N within a minute" secrets
  asked: Record<string, Record<string, number>>; // 💘 / 🧶 asked on an item → when (it counts once that item moves)
  work: number[]; // recent moments of work (a win, a prompt, a task in doing), 3 days
  checked: Record<string, string>; // the last night / day each end-of-day rule judged
  renamed?: string[]; // badge ids whose meaning moved, already carried over (D-878)
}

let db: Store;
const listeners: (() => void)[] = [];
let saveTimer: NodeJS.Timeout | undefined;

const dayKey = (t: number) => new Date(t).toLocaleDateString('en-CA');
const atClock = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();
const nextDay = (day: string) => dayKey(new Date(`${day}T12:00:00`).getTime() + DAY);

function load(): Store {
  try {
    const s = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Partial<Store>;
    // 🦴 a 'necro' won before D-878 was the old rule (an old task finished): it's Fossil hunter now
    if (s?.won?.necro && !s.renamed?.includes('necro')) ((s.won.fossil = s.won.necro), delete s.won.necro, (s.past = (s.past ?? []).map((k) => (k === 'necro' ? 'fossil' : k))));
    if (s) s.renamed = [...new Set([...(s.renamed ?? []), 'necro'])];
    if (s && s.v === 1) return { v: 1, since: 0, past: [], n: {}, day: {}, sets: {}, times: {}, asked: {}, work: [], checked: {}, won: {}, seenAt: 0, ...s };
  } catch {
    /* none yet → the first run */
  }
  return { v: 1, since: 0, won: {}, past: [], seenAt: 0, n: {}, day: {}, sets: {}, times: {}, asked: {}, work: [], checked: {}, renamed: ['necro'] }; // new: nothing to carry over
}

function changed(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}

function save(): void {
  saveTimer = undefined;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileSafely(FILE, JSON.stringify(db));
  } catch (err) {
    console.error('🏅 could not save badges.json:', err);
  }
  for (const fn of listeners) fn();
}

// ---- tallies + awards ------------------------------------------------------------------------------------------------

function award(key: string, at = Date.now()): void {
  if (db.won[key]) return; // forever, and never twice
  db.won[key] = at;
  changed();
}

function check(fam: string): void {
  const f = familyById.get(fam);
  if (!f) return;
  const n = db.n[fam] ?? 0;
  f.tiers.forEach((t, i) => n >= t && award(`${fam}:${i}`));
}

const add = (fam: string, k = 1) => ((db.n[fam] = (db.n[fam] ?? 0) + k), check(fam), changed());
const best = (fam: string, v: number) => v > (db.n[fam] ?? 0) && ((db.n[fam] = v), check(fam), changed());

/** adds to one day's tally; true the moment it reaches `goal` (once per day) */
function onDay(key: string, day: string, amount: number, goal: number): boolean {
  const d = (db.day[key] ??= {});
  const before = d[day] ?? 0;
  d[day] = before + amount;
  changed();
  return before < goal && d[day] >= goal;
}

/** a "different days" family: the day counts once its tally reaches `goal` */
const countDay = (fam: string, day: string, amount = 1, goal = 1) => onDay(fam, day, amount, goal) && add(fam);

function addToSet(key: string, item: string): number {
  const s = (db.sets[key] ??= []);
  if (!s.includes(item)) (s.push(item), changed());
  return s.length;
}

/** true when `count` moments fell within `ms` (the newest included) */
function burst(key: string, at: number, count: number, ms: number): boolean {
  const list = (db.times[key] = [...(db.times[key] ?? []), at].filter((t) => at - t < ms));
  changed();
  return list.length >= count;
}

const working = (at: number) => {
  if (db.work.at(-1) !== undefined && at - db.work.at(-1)! < MIN / 2) return;
  db.work.push(at);
  db.work = db.work.filter((t) => at - t < 3 * DAY);
  changed();
};
const workedIn = (from: number, to: number) => db.work.some((t) => t >= from && t < to);

const speciesOf = (emoji: string) => ANIMALS.find((a) => a.emoji === emoji || a.pond === emoji)?.name;
const offDay = (day: string, daysOff: Set<string>) => daysOff.has(day) || !work.days.includes(new Date(`${day}T12:00:00`).getDay());

/** 🏝️ 5+ days off in a row around `day`, weekends included, at least one of them a ⛱️ day off */
function longRest(day: string, daysOff: Set<string>): boolean {
  if (!offDay(day, daysOff)) return false;
  let run = 1;
  for (let d = day, i = 0; i < 30; i++) ((d = dayKey(new Date(`${d}T12:00:00`).getTime() - DAY)), offDay(d, daysOff) ? run++ : (i = 30));
  for (let d = day, i = 0; i < 30; i++) ((d = nextDay(d)), offDay(d, daysOff) ? run++ : (i = 30));
  return run >= 5;
}

// ---- the rules: one fact in, tallies out ---------------------------------------------------------------------------

function onWin(e: Extract<AppEvent, { type: 'win' }>): void {
  const day = dayKey(e.at);
  working(e.at);
  add('wins');
  best('keeps', Math.floor((db.n.wins ?? 0) / 10)); // 🗿 one per 10 wins (D-791)
  if (e.kind === 'task') add('tasks');
  if (e.kind === 'session') add('sessions');
  if (e.kind === 'learn') add('nailed');
  if (e.kind === 'task' && e.ugh) add('crust');
  const sp = speciesOf(e.animal);
  if (sp) best('kinds', addToSet('kinds', sp));
  countDay('windays', day);
  best('streak', streakNow(e.at));
  if (e.createdAt && e.at - e.createdAt > 100 * DAY) award('fossil');
  if (state.settings.bedtimeOn) {
    const b = bedtimeAt(nightOf(e.at));
    if (e.at >= b && e.at < b + 60 * MIN) award('nightowl'); // never later than an hour (D-805)
  }
  if (state.daysOff.includes(day)) award('ruined');
}

/** 🎐 a pause in a nap's heads-up time or its first quarter (D-855, D-862) */
function napPause(at: number): boolean {
  const day = dayKey(at);
  return state.settings.naps.some((n) => {
    const from = atClock(day, n.from), to = atClock(day, n.to);
    return to > from && at >= from - state.settings.napWarnMin * MIN && at < from + (to - from) * NAP_WRAP_UP;
  });
}

/** 🤫 the game bonus badges: win from every spot, and the flags a game reports with its win */
const ALL_SPOTS: Record<string, string> = { brick: 'topspin', bubble: 'popall', ice: 'unslipped', claw: 'elevator' };
const FLAG_BADGE: Record<string, string> = { sticky: 'sticky', heavy: 'heavyrain', couple: 'couple', lazy: 'lazywolf', lock: 'lockcup', oneshot: 'oneshot', calm: 'calmer' };
const GAME_FAMILIES = ['brick', 'memory', 'rain', 'bubble', 'ice', 'wolves', 'pool', 'cups', 'paw', 'kraken', 'maze', 'claw'];

function handle(e: AppEvent): void {
  const now = Date.now();
  if (e.type === 'game:won') {
    add(e.game); // the game's own family (D-891)
    add('progamer');
    // 🤫 every one of the 5 spots won at least once (each game keeps its animals in fixed spots: columns, rows)
    const allSpots = ALL_SPOTS[e.game];
    if (allSpots && Number.isInteger(e.pick) && addToSet(`spots-${e.game}`, String(e.pick)) >= 5) award(allSpots);
    for (const f of e.flags ?? []) if (FLAG_BADGE[f]) award(FLAG_BADGE[f]);
    const sp = speciesOf(e.animal);
    if (sp) best('kinds', addToSet('kinds', sp)); // a coin's animal counts like any other
    return;
  }
  switch (e.type) {
    case 'app:open': return void countDay('open', dayKey(now));
    case 'win': return onWin(e);
    case 'task:start': {
      working(e.at);
      const asked = db.asked.interesting?.[e.id];
      if (asked && e.at - asked < 7 * DAY) (delete db.asked.interesting![e.id], add('spice'));
      return;
    }
    case 'task:pause': return void (napPause(e.at) && add('halfday'));
    case 'task:restore': return award('oops');
    case 'task:steps-added': {
      const asked = db.asked.untangle?.[e.id];
      if (e.by === 'lazer' && asked && now - asked < 2 * DAY) (delete db.asked.untangle![e.id], add('untangle'));
      return;
    }
    case 'session:prompt': return working(e.at);
    case 'session:revived': return award('necro');
    case 'sessions:open': return void (e.count >= 10 && award('juggler'));
    case 'priority:set': return void (e.highest && award('first'), e.lowest && award('last'));
    case 'break:end':
      countDay('breaks', dayKey(e.at), e.min, 10);
      return void (e.early && award('emergency'));
    case 'bank:full': return award('stacker');
    case 'care:done': return void (e.kind === 'water' ? countDay('water', dayKey(e.at), 1, 5) : countDay('stretch', dayKey(e.at), 1, 2));
    case 'bedtime:snooze': return void (onDay('_snooze', e.night, 1, 3) && award('bedpusher'));
    case 'nap:end':
      if (!e.through) return;
      add('revival');
      return void (onDay('_naps', e.day, 1, 2) && award('dreams'));
    case 'ghost:end':
      countDay('ghosts', dayKey(e.start));
      return void (e.end - e.start < MIN && award('blink'));
    case 'dump:add': return void countDay('dump', dayKey(e.at));
    case 'trick:verdict': return add('tricks');
    case 'trick:skip': return void (onDay('_skips', e.week, 1, 3) && award('picky'));
    case 'crew:used': return void countDay('crew', dayKey(e.at));
    case 'crew:mute': return void (e.muted.length >= 1 && award('boss'), e.muted.length >= 3 && award('dictator'));
    case 'moma:auto-off': return void (e.overBudget && award('broke'));
    case 'moma:slept': return award('afk');
    case 'usage:limit-hit': return award('helpless');
    case 'lazer:message': return void countDay('lazer', dayKey(e.at));
    case 'lazer:template': return void countDay('lazer', dayKey(now));
    case 'worklog:add': return void countDay('lazer', dayKey(e.at));
    case 'leftoff:written': return add('leftoff');
    case 'loose:dealt': return add('loose');
    case 'blocker:cleared': return add('walls');
    case 'redox:used':
    case 'redox:created':
    case 'skill:built': return add('habit');
    case 'retro:written': return add('retros');
    case 'tags:set': return void (e.tags.length && best('labels', addToSet('labels', e.id)));
    case 'lenses:changed': return void best('lenses', e.count);
    case 'calendar:add': return add('planner');
    case 'reminder:done': return add('reminders');
    case 'dayoff:set': {
      if (!e.on) return;
      if (e.day > dayKey(e.at) && !db.sets._planned?.includes(e.day)) (addToSet('_planned', e.day), add('plannedrest')); // ahead of time, never the late grace mark (D-847)
      return void (longRest(e.day, new Set(e.daysOff)) && award('vacation'));
    }
    case 'settings:theme': return void (addToSet('_themes', e.theme) >= THEMES.length && award('clothes'));
    case 'settings:spice': return void (addToSet('_spices', String(e.level)) >= 3 && award('spicerack'));
    case 'aboutme:saved':
      if (e.text.trim()) award('intro');
      return void (/\b[IE][NS][TF][JP](-[AT])?\b/i.test(e.text) && award('jung')); // the text is read here, never kept
    case 'tick':
      if (e.doing) working(e.at);
      return endOfDay(e.at);
    // ---- facts from the page ----
    case 'quiz:answered': return void (e.right && add('quiz'));
    case 'quiz:learn': return add('quiz');
    case 'quizbank:filter': return void ((e.show === 'unverified' || e.show === 'stale') && award('nerd'));
    case 'history:open': return void best('history', addToSet('_history', e.id));
    case 'key:action': return add('keys');
    case 'stats:open': return void countDay('statsdays', dayKey(now));
    case 'calendar:month': return void (Math.abs(e.offset) >= 12 && award('timetravel'));
    case 'interesting:asked': return void (((db.asked.interesting ??= {})[e.id] = now), changed());
    case 'untangle:asked': return void (((db.asked.untangle ??= {})[e.id] = now), changed());
    case 'tour:finished': return void (e.full && (add('_tours'), (db.n._tours ?? 0) >= 2 && award('again')));
    case 'prereq:all': return award('ready');
    case 'danger:confirm-shown': return award('fearless');
    case 'pond:click': return void (burst(`fish:${e.animal}`, now, 10, MIN) && award('fish'));
    case 'pond:scare': return void ((e.animal === '🦥' || e.animal === '🐨') && burst('scare', now, 5, MIN) && award('reckless'));
    case 'pond:dragon-seen': return award('dragon');
    case 'pond:export': return award('ark');
    case 'keep:bounce': return award('skipper');
    case 'game:slingback': return award('slingback');
    case 'game:bigpop': return award('bigpop');
    case 'game:hungry': return award('hungry');
    case 'game:doubledip': return award('doubledip');
    case 'game:inspector': return award('inspector');
    case 'game:linecut': return award('linecut');
    case 'game:wipeout': return award('wipeout');
    case 'game:kaboom': return award('kaboom');
    case 'game:inkbath': return award('inkbath');
    case 'game:mapped': return award('mapped');
    case 'keep:quake': return void (burst('quake', now, 5, 10 * MIN) && award('quakes'));
    case 'keep:afloat': return void (e.n >= 3 && e.ms >= 3000 && award('lava'));
    default:
  }
}

/** 💤 🌙 ⛱️ judged once their window has passed: nights / days since the module's first run only */
function endOfDay(now: number): void {
  const start = dayKey(db.since);
  const next = (key: string) => nextDay(db.checked[key] ?? dayKey(db.since - DAY));
  if (state.settings.bedtimeOn) {
    // 💤 Lights out: nothing done from bedtime until the night ends (06:00)
    for (let n = next('lightsout'); n < dayKey(now); n = nextDay(n)) {
      const from = bedtimeAt(n), to = atClock(nextDay(n), '06:00');
      if (to > now) break;
      if (n >= start && !workedIn(from, to)) add('lightsout');
      db.checked.lightsout = n;
      changed();
    }
    // 🌙 Wind down: nothing done in the hour before bedtime
    for (let n = next('winddown'); n <= dayKey(now); n = nextDay(n)) {
      const b = bedtimeAt(n);
      if (b > now) break;
      if (n >= start && !workedIn(b - 60 * MIN, b)) countDay('winddown', n);
      db.checked.winddown = n;
      changed();
    }
  }
  // ⛱️ Freedom is freedom: a day off with no work done
  for (let d = next('freedom'); d < dayKey(now); d = nextDay(d)) {
    const from = atClock(d, '00:00');
    if (d >= start && state.daysOff.includes(d) && !workedIn(from, from + DAY)) add('freedom');
    db.checked.freedom = d;
    changed();
  }
  // per-day tallies nobody can add to any more
  const cut = dayKey(now - KEEP_DAYS * DAY);
  for (const d of Object.values(db.day)) for (const k of Object.keys(d)) if (k < cut) delete d[k];
}

// ---- 📜 the first run: what your history already earned (D-806) ----------------------------------------------------

function backfill(): void {
  const now = Date.now();
  const before = new Set(Object.keys(db.won));
  const wins = allWins();
  const winDays = new Set<string>();
  for (const w of wins) {
    db.n.wins = (db.n.wins ?? 0) + 1;
    if (w.kind === 'task') db.n.tasks = (db.n.tasks ?? 0) + 1;
    if (w.kind === 'session') db.n.sessions = (db.n.sessions ?? 0) + 1;
    if (w.kind === 'learn') db.n.nailed = (db.n.nailed ?? 0) + 1;
    const sp = speciesOf(w.creature ?? w.emoji);
    if (sp) addToSet('kinds', sp);
    winDays.add(dayKey(w.at));
    const t = state.tasks[w.id];
    if (w.kind === 'task' && t?.feel === 'ugh') db.n.crust = (db.n.crust ?? 0) + 1;
    if (w.kind === 'task' && t?.createdAt && w.at - t.createdAt > 100 * DAY) award('fossil', now);
    if (state.daysOff.includes(dayKey(w.at))) award('ruined', now);
    if (state.settings.bedtimeOn) {
      const b = bedtimeAt(nightOf(w.at));
      if (w.at >= b && w.at < b + 60 * MIN) award('nightowl', now);
    }
  }
  db.n.windays = winDays.size;
  db.n.keeps = Math.floor((db.n.wins ?? 0) / 10);
  db.n.kinds = db.sets.kinds?.length ?? 0;
  db.n.streak = streakBest(now);
  db.n.retros = Object.values(state.retrox?.retros ?? {}).filter((r) => r.writtenAt).length;
  // 📊 the 60-day logs: what they still hold
  const perDay = <T>(list: T[] | undefined, at: (x: T) => number, amount: (x: T) => number) => {
    const m = new Map<string, number>();
    for (const x of list ?? []) m.set(dayKey(at(x)), (m.get(dayKey(at(x))) ?? 0) + amount(x));
    return m;
  };
  const daysWith = (m: Map<string, number>, goal: number) => [...m.values()].filter((v) => v >= goal).length;
  db.n.breaks = daysWith(perDay(state.stats?.tickets.filter((x) => x.kind === 'taken'), (x) => x.t, (x) => x.min), 10);
  db.n.water = daysWith(perDay(state.stats?.care?.filter((x) => x.kind === 'water'), (x) => x.t, () => 1), 5);
  db.n.stretch = daysWith(perDay(state.stats?.care?.filter((x) => x.kind === 'stretch'), (x) => x.t, () => 1), 2);
  const ghosts = state.ghosts?.log ?? [];
  db.n.ghosts = new Set(ghosts.map((g) => dayKey(g.start))).size;
  if (ghosts.some((g) => g.end - g.start < MIN)) award('blink', now);
  db.n.crew = new Set((state.moma.follows ?? []).filter((f) => f.minds.length).map((f) => dayKey(f.at))).size;
  const log = state.trick?.log ?? [];
  db.n.tricks = log.filter((x) => x.verdict).length;
  const skips = new Map<string, number>();
  for (const x of log) if (x.skipped) skips.set(x.week, (skips.get(x.week) ?? 0) + 1);
  if ([...skips.values()].some((v) => v >= 3)) award('picky', now);
  const profiles = Object.values(state.redox?.profiles ?? {});
  db.n.habit = profiles.length + profiles.reduce((t, p) => t + (p.uses?.loaded ?? 0), 0);
  for (const t of Object.values(state.tasks)) if (t.tags?.length) addToSet('labels', t.id);
  for (const [id, s] of Object.entries(state.sessions)) if (s.tags?.length) addToSet('labels', id);
  db.n.labels = db.sets.labels?.length ?? 0;
  db.n.lenses = Object.keys(state.lenses).length;
  const about = state.aboutMe?.text ?? '';
  if (about.trim()) award('intro', now);
  if (/\b[IE][NS][TF][JP](-[AT])?\b/i.test(about)) award('jung', now);
  if (state.moma.muted.length >= 1) award('boss', now);
  if (state.moma.muted.length >= 3) award('dictator', now);
  const off = new Set(state.daysOff);
  if (state.daysOff.some((d) => longRest(d, off))) award('vacation', now);
  addToSet('_themes', state.settings.theme);
  addToSet('_spices', String(state.settings.spice));
  for (const f of FAMILIES) check(f.id);
  for (const k of Object.keys(db.won)) if (!before.has(k)) ((db.won[k] = now), db.past.push(k));
  db.since = now;
  db.seenAt = 0;
  for (const k of ['lightsout', 'winddown', 'freedom']) db.checked[k] = dayKey(now - DAY);
}

// ---- what the app's wiring (server/index.ts) calls --------------------------------------------------------------------

export function initBadges(): void {
  db = load();
  if (!db.since) (backfill(), save());
  // 🕹️ Pro Gamer came after the per-game families: it starts from their counts, once
  if (!db.renamed?.includes('progamer')) {
    db.n.progamer = (db.n.progamer ?? 0) + GAME_FAMILIES.reduce((s, g) => s + (db.n[g] ?? 0), 0);
    db.renamed = [...(db.renamed ?? []), 'progamer'];
    check('progamer');
    save();
  }
  on((e) => handle(e));
}

export function onBadgesChange(fn: () => void): void {
  listeners.push(fn);
}

/** 🏅 the page opened: the "new" dot goes (D-798) */
export function badgesSeen(): void {
  db.seenAt = Date.now();
  changed();
}

export function badgesView(): BadgesView {
  const latest: BadgeWon[] = [];
  const families = FAMILIES.map((f) => {
    const tiers = f.tiers.map((n, i) => ({ n, label: f.label?.(n) ?? String(n), rule: f.rule(n), at: db.won[`${f.id}:${i}`] }));
    for (const t of tiers) if (t.at) latest.push({ key: `${f.id}:${t.n}`, emoji: f.emoji, name: f.name, label: t.label, at: t.at, past: db.past.includes(`${f.id}:${f.tiers.indexOf(t.n)}`) });
    const open = !!tiers[0].at;
    return { id: f.id, kind: f.kind, emoji: f.emoji, name: f.name, open, ...(open ? { count: db.n[f.id] ?? 0, tiers } : {}) };
  });
  // every secret shows by name; its emoji + rule only once found (D-869)
  const secrets = SECRETS.map((s) => (db.won[s.id] ? { id: s.id, emoji: s.emoji, name: s.name, rule: s.rule, at: db.won[s.id] } : { id: s.id, name: s.name }));
  for (const s of SECRETS) if (db.won[s.id]) latest.push({ key: s.id, emoji: s.emoji, name: s.name, at: db.won[s.id], past: db.past.includes(s.id) });
  latest.sort((a, b) => b.at - a.at);
  return { families, secrets, won: Object.keys(db.won).length, newSince: Object.values(db.won).filter((t) => t > db.seenAt).length, latest: latest.slice(0, 40), past: db.past.length, seenAt: db.seenAt };
}

/** 🐠 the Export file carries the badges (D-806): what was won, and the counts behind it */
export function badgesExport(): { won: Record<string, number>; n: Record<string, number>; sets: Record<string, string[]> } {
  return { won: db.won, n: db.n, sets: db.sets };
}

/** 🐠 an imported backup: its badges join yours (the earliest date wins), its counts only ever raise yours */
export function badgesImport(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  const r = raw as { won?: Record<string, unknown>; n?: Record<string, unknown>; sets?: Record<string, unknown> };
  let added = 0;
  for (const [k, v] of Object.entries(r.won ?? {})) {
    if (!(familyById.has(k.split(':')[0]) || secretById.has(k)) || typeof v !== 'number') continue;
    if (!db.won[k]) added++;
    db.won[k] = Math.min(db.won[k] ?? Infinity, v);
  }
  for (const [k, v] of Object.entries(r.n ?? {})) if (typeof v === 'number' && v > (db.n[k] ?? 0)) db.n[k] = v;
  for (const [k, v] of Object.entries(r.sets ?? {})) if (Array.isArray(v)) for (const x of v.slice(0, 5000)) if (typeof x === 'string') addToSet(k, x);
  changed();
  return added;
}
