import type { CoachView, Keep, Win } from '../shared/types.ts';
import { live } from '../shared/settings.ts';
import { FEATURES } from '../shared/features.ts';
import { autoFocus } from './ledger.ts';
import { saveState, state } from './state.ts';
import { effectiveTags } from './lens.ts';
import { clearEnergyOverride, logTicket } from './stats.ts';
import { ANIMALS } from './animals.ts';
import { emit } from './events.ts';
import { randomUUID } from 'node:crypto';

/** 🎮 a game's prizes: n DIFFERENT normal animals (the list holds no specials: 🐉, visitors). Never two of a kind
 *  (D-1004): in a game where you track or choose an animal, a twin makes the choice a lie */
const rollPrizes = (n: number) => {
  const pool = ANIMALS.map((a) => a.pond);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
};

// Phase 7 coach (wiki/coach.md → build spec, D-151…D-158): 🏆 wins · 💟 break tickets · 🧘 breaks.
// No Claude calls here. Moma's one-liner about the wins rides along in her next scoring run (D-152).

const TICKET_MIN = 5; // below this (< 5 × ratio min of work) → no ticket; the minutes stay on the meter (D-156)
// ticket size = work ÷ live.breakRatio, max live.ticketMax; the bank holds live.bankMax (⚙ D-206; defaults 5 / 20 / 60, D-157)
const AWAY_KEEP = 2 * 3600_000; // the "while you were away" card fades after this

let onUpdate: () => void = () => {};
let workSource: () => [number, number][] = () => [];
/** The store tells us your work stretches (sessions + tasks) — set once at start. */
export const setWorkSource = (fn: () => [number, number][]) => void (workSource = fn);
let breakTimer: NodeJS.Timeout | undefined;

const dayKey = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA'); // YYYY-MM-DD, local
const midnight = (t = Date.now()) => new Date(t).setHours(0, 0, 0, 0);

function coach() {
  const c = (state.coach ??= { wins: [], meterFrom: midnight(), bank: { date: dayKey(), min: 0 } }); // first run: today's work counts
  if (c.bank.date !== dayKey()) c.bank = { date: dayKey(), min: 0 }; // the bank empties at midnight (D-157)
  return c;
}

export function initCoach(update: () => void): void {
  onUpdate = update;
  armBreakTimer(); // a break that was running when the server stopped
}

// ---- 🏆 wins (D-151) --------------------------------------------------------------------------------------
/**
 * A task ✓ done, or a session archived as `done`. Logged forever (the Pond feeds on it later, D-160).
 * Every win also turns the work meter into a 💟 ticket.
 */
export function recordWin(w: Omit<Win, 'at' | 'creature'>, opts: { undoable?: boolean } = {}): void {
  const c = coach();
  const now = Date.now();
  c.wins = c.wins.filter((x) => !(x.id === w.id && dayKey(x.at) === dayKey(now))); // same item twice today → one win
  const tags = effectiveTags(w.id); // 🏷️ so it stays "Hidden item" under a lens even after the item is gone (D-246)
  const coin = w.kind !== 'session'; // 🪙 a task / 🎓 win: a coin, its animal comes from a game (D-873, D-880); a session brings its own
  const creature = coin ? undefined : w.emoji;
  const grow = creature === '🪸' ? Math.round((0.55 + Math.random() * 1.1) * 100) / 100 : undefined; // 🪸 every coral its own size (D-339)
  c.wins.push({ ...w, at: now, est: state.moma.scores[w.id]?.estimateMin, ...(w.kind === 'task' && state.tasks[w.id]?.startEst ? { startEst: state.tasks[w.id].startEst } : {}), ...(coin ? { coin: true as const } : {}), ...(tags.length ? { tags } : {}), ...(grow ? { grow } : {}), ...(state.moma.auto ? { thanksDue: true } : {}) }); // 💬 Auto Moma on at the win → she writes its thank-yous (D-794)
  // 💟 the meter becomes a ticket (D-156): below 5 min it stays on the meter for the next win
  const ticket = Math.min(live.ticketMax, Math.floor(meterMinutes(workSource()) / live.breakRatio));
  let added = 0;
  if (ticket >= TICKET_MIN) {
    added = Math.min(ticket, live.bankMax - c.bank.min);
    c.bank.min += added;
    c.meterFrom = now;
    logTicket('earned', added);
    if (added && c.bank.min >= live.bankMax) emit({ type: 'bank:full', min: c.bank.min }); // added > 0 = it wasn't full before
  }
  // every win says so — who moved into the 🐠 pond, plus the ticket if one was printed (min 0 = none)
  c.lastTicket = { id: w.id, at: now, min: added, bank: c.bank.min, title: w.title, creature, ...(coin ? { coin } : {}), ...(opts.undoable ? { undoId: w.id } : {}) };
  saveState();
  const task = w.kind === 'task' ? state.tasks[w.id] : undefined;
  emit({ type: 'win', id: w.id, kind: w.kind, at: now, animal: creature ?? '', ...(task ? { createdAt: task.createdAt, ugh: task.feel === 'ugh' } : {}) });
}

/** Undo the same day (task reopened, session unarchived) → the win disappears from today (D-152). */
export function dropWin(id: string): void {
  const c = coach();
  const before = c.wins.length;
  c.wins = c.wins.filter((x) => !(x.id === id && dayKey(x.at) === dayKey()));
  if (c.wins.length !== before) saveState();
}

/** Changes whenever today's wins change → Moma writes a fresh line only then (no extra call). */
export function winsKey(): string {
  const today = coach().wins.filter((w) => dayKey(w.at) === dayKey());
  return today.length ? `${dayKey()}|${today.map((w) => w.id).join(',')}` : '';
}

/** Moma's input when her line is stale; undefined → she skips it. */
export function winsForMoma(): { count: number; totalMin: number; items: string[] } | undefined {
  const key = winsKey();
  if (!key || state.coach?.winsLine?.key === key) return undefined;
  const today = coach().wins.filter((w) => dayKey(w.at) === dayKey());
  const title = (w: Win) => (w.kind === 'learn' && state.settings.hideBlindSpots ? 'something private they nailed' : w.title); // 🙈 D-291
  return { count: today.length, totalMin: today.reduce((n, w) => n + winMin(w), 0), items: today.map((w) => `${title(w)} (${winMin(w)} min)`) };
}

export function setWinsLine(text: unknown, key: string): void {
  if (typeof text !== 'string' || !text.trim() || !key) return;
  coach().winsLine = { key, text: text.trim().slice(0, 200) };
  saveState();
}

// ---- 💬 thank-yous (D-794) ---------------------------------------------------------------------------------
const THANKS_MAX = 6; // per run: a busy day must not swell her reply
const THANKS_AGE = 3 * 86_400_000; // older and still unwritten → it stays generic (Auto Moma was off for days, say)

/** The wins waiting for Moma's 3 lines; `ref` = how she names them back. Undefined → nothing asked. */
export function thanksForMoma(): { ref: string; title: string; min: number }[] | undefined {
  const due = coach().wins.filter((w) => w.thanksDue && Date.now() - w.at < THANKS_AGE).slice(-THANKS_MAX);
  const title = (w: Win) => (w.kind === 'learn' && state.settings.hideBlindSpots ? 'something private they nailed' : w.title); // 🙈 D-291
  return due.length ? due.map((w) => ({ ref: `${w.id}|${w.at}`, title: title(w), min: winMin(w) })) : undefined;
}

/** After a run that asked: good lines are saved with their win; anything else (a failed run, junk, missing) → the
 *  win just stops waiting and the page uses the generic bank (D-794). `outs` = every mind's "thanks" field. */
export function settleThanks(asked: { ref: string }[] | undefined, outs: unknown[]): void {
  if (!asked?.length) return;
  const got = new Map<string, string[]>();
  for (const out of outs)
    for (const t of Array.isArray(out) ? out : []) {
      const lines = Array.isArray(t?.lines) ? t.lines.filter((l: unknown) => typeof l === 'string' && l.trim()).map((l: string) => l.trim().slice(0, 160)) : [];
      if (typeof t?.ref === 'string' && lines.length >= 3 && !got.has(t.ref)) got.set(t.ref, lines.slice(0, 3));
    }
  const refs = new Set(asked.map((a) => a.ref));
  for (const w of coach().wins) {
    const k = `${w.id}|${w.at}`;
    if (!refs.has(k)) continue;
    delete w.thanksDue;
    const lines = got.get(k);
    if (lines) w.thanks = lines;
  }
  saveState();
}

// ---- 🗿 keepsakes (D-791, D-792) ---------------------------------------------------------------------------
export const keeps = (): (Keep | null)[] => coach().keeps ?? [];

const cleanKeep = (k: unknown): Keep | null => {
  const o = k as Partial<Keep> | null;
  const x = Number(o?.x), f = Number(o?.f);
  return o && (o.med === 'land' || o.med === 'water') && Number.isFinite(x) && Number.isFinite(f) ? { x: Math.max(0, Math.min(100_000, Math.round(x))), med: o.med, f: Math.max(0, Math.min(1, Math.round(f * 1000) / 1000)) } : null;
};

/** You dropped keepsake n somewhere: it stays there (D-792). Only earned ones (one per 10 wins, D-791). */
export function placeKeep(n: unknown, at: unknown): boolean {
  const i = Math.floor(Number(n));
  const k = cleanKeep(at);
  const c = coach();
  if (!k || !Number.isFinite(i) || i < 0 || i >= Math.floor(c.wins.length / 10)) return false;
  const list = (c.keeps ??= []);
  while (list.length < i) list.push(null);
  list[i] = k;
  saveState();
  return true;
}

/** 🐠 Import: a backup's spots fill only keepsakes you never moved here (your own placing wins). */
export function importKeeps(list: unknown): void {
  if (!Array.isArray(list)) return;
  const c = coach();
  const mine = (c.keeps ??= []);
  let changed = false;
  list.slice(0, 10_000).forEach((x, i) => {
    const k = cleanKeep(x);
    if (k && !mine[i]) {
      while (mine.length < i) mine.push(null);
      mine[i] = k;
      changed = true;
    }
  });
  if (changed) saveState();
}

/** The ledger is the truth (your edits count); the logged minutes are the fallback. */
const winMin = (w: Win) => state.ledger[w.id]?.focusMin ?? w.focusMin;

// ---- 💟 the work meter (D-156) ----------------------------------------------------------------------------
/** Focus minutes since your last ticket or break: the union of your work stretches, overlaps once, counted like the ledger (working hours; after-hours work = its real time, D-88). */
function meterMinutes(intervals: [number, number][]): number {
  const from = Math.max(coach().meterFrom, midnight()); // a new day starts a fresh meter
  const clipped = intervals
    .map(([a, b]) => [Math.max(a, from), b] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let cur: [number, number] | undefined;
  for (const iv of clipped) {
    if (cur && iv[0] <= cur[1]) cur[1] = Math.max(cur[1], iv[1]);
    else {
      if (cur) total += autoFocus(cur[0], cur[1]);
      cur = [...iv];
    }
  }
  if (cur) total += autoFocus(cur[0], cur[1]);
  return total;
}

/** 🔋 Work today: the same union of stretches as the meter, from midnight. */
export function workedToday(): number {
  const keep = coach().meterFrom;
  coach().meterFrom = midnight();
  const m = meterMinutes(workSource());
  coach().meterFrom = keep;
  return m;
}

// ---- 🧘 breaks (D-154) -------------------------------------------------------------------------------------
export function takeBreak(min: unknown): boolean {
  const c = coach();
  const m = Math.floor(Number(min));
  if (c.brk || !Number.isFinite(m) || m < 1 || m > (FEATURES.freeBreaks ? live.bankMax : c.bank.min)) return false;
  const now = Date.now();
  if (!FEATURES.freeBreaks) c.bank.min -= m;
  c.brk = { start: now, until: now + m * 60_000, min: m };
  delete c.lastTicket; // the toast did its job
  saveState();
  armBreakTimer();
  return true;
}

/** Early → unused minutes (rounded) go back to the bank. Either way: the meter restarts and the "away" card shows. */
export function endBreak(): boolean {
  const c = coach();
  if (!c.brk) return false;
  const early = Date.now() < c.brk.until - 1000; // the timer's own end may fire a hair before `until`: that isn't 🚑
  const now = Math.min(Date.now(), c.brk.until);
  const unused = Math.round((c.brk.until - now) / 60_000); // nearest minute: ending 1 s in gives all of it back
  const test = FEATURES.freeBreaks; // 🚩 a test break: no refund, no 📊 log
  if (!test && unused > 0 && c.bank.date === dayKey()) c.bank.min = Math.min(live.bankMax, c.bank.min + unused);
  c.away = { from: c.brk.start, to: now };
  c.meterFrom = now;
  c.lastBreakAt = now;
  if (!test) logTicket('taken', c.brk.min - Math.max(0, unused)); // 📊 only what you really used (the rest went back to the bank)
  emit({ type: 'break:end', min: c.brk.min - Math.max(0, unused), at: now, early });
  clearEnergyOverride(); // 🔋 your tap lasted until this break (D-179)
  delete c.brk;
  clearTimeout(breakTimer);
  saveState();
  onUpdate();
  return true;
}

function armBreakTimer(): void {
  clearTimeout(breakTimer);
  const b = state.coach?.brk;
  if (b) breakTimer = setTimeout(endBreak, Math.max(0, b.until - Date.now()));
}

/** "Not done" on a win we guessed (archived in VSCode): no win, no creature, and its ticket leaves the bank. */
export function notAWin(id: string): boolean {
  const c = coach();
  const t = c.lastTicket;
  if (!t || t.undoId !== id) return false;
  dropWin(id);
  c.bank.min = Math.max(0, c.bank.min - t.min);
  delete c.lastTicket;
  saveState();
  return true;
}

export function awaySeen(): void {
  if (!state.coach?.away) return;
  delete state.coach.away;
  saveState();
}

export function ticketSeen(): void {
  if (!state.coach?.lastTicket) return;
  delete state.coach.lastTicket;
  saveState();
}

// ---- the page's view ---------------------------------------------------------------------------------------
export function coachView(now = Date.now()): CoachView {
  const c = coach();
  const intervals = workSource();
  const key = winsKey();
  const today = c.wins.filter((w) => dayKey(w.at) === dayKey(now));
  if (c.away && now - c.away.to > AWAY_KEEP) delete c.away;
  return {
    wins: today.map((w) => ({ ...w, focusMin: winMin(w) })),
    winsLine: c.winsLine?.key === key ? c.winsLine.text : undefined,
    bank: FEATURES.freeBreaks ? live.bankMax : c.bank.min, // 🚩 shown full, never saved full
    coins: FEATURES.freeCoins ? 1 : c.wins.filter((w) => w.coin).length,
    ...(FEATURES.freeCoins ? { freeCoins: true } : {}),
    meterMin: meterMinutes(intervals),
    meterRunning: intervals.some(([a, b]) => b >= now - 60_000 && a <= now), // something is open right now → it keeps growing
    brk: c.brk,
    away: c.away,
    lastTicket: c.lastTicket,
  };
}

// ---- 🎮 games (wiki/games.md): a coin buys one game; the animal you reach becomes its item's animal ------------
const GAMES = ['brick', 'memory', 'rain', 'bubble', 'ice', 'wolves', 'pool', 'cups', 'paw', 'kraken', 'maze', 'claw'] as const;
export type GameId = (typeof GAMES)[number];
const PRIZES: Record<string, number> = { rain: 6, cups: 6 }; // 🌧️ eggs of 6 animals (D-937), 🥤 6 cups (D-971); the rest show 5
/** started, not yet won: kept in memory only, so quitting or F5 just forgets it and the coin was never spent (D-883) */
const playing = new Map<string, { game: GameId; prizes: string[]; at: number }>();

/** 🪙 the coin a game spends: the oldest (D-943) */
export const oldestCoin = (): Win | undefined => coach().wins.find((w) => w.coin);

export function startGame(game: unknown): { id: string; prizes: string[] } | undefined {
  if (!GAMES.includes(game as GameId) || (!FEATURES.freeCoins && !oldestCoin())) return undefined;
  for (const [k, g] of playing) if (Date.now() - g.at > 3600_000) playing.delete(k); // abandoned tabs
  const id = randomUUID();
  const prizes = rollPrizes(PRIZES[game as string] ?? 5);
  playing.set(id, { game: game as GameId, prizes, at: Date.now() });
  return { id, prizes };
}

/** the 🤫 bonus badges a game can report with its win: anything else in `flags` is dropped */
const GAME_FLAGS: Partial<Record<GameId, string[]>> = { bubble: ['sticky'], rain: ['heavy'], memory: ['couple'], wolves: ['lazy'], cups: ['lock'], claw: ['oneshot'], kraken: ['calm'] };

/** You reached prize `pick`: the coin is spent now, and its item gets that animal (D-940; a retro'd item's ✨ follows by itself, D-941).
 *  🚩 With test coins nothing is saved at all: no win, no animal, no badge (D-1054). */
export function claimGame(id: unknown, pick: unknown, flags?: unknown): { animal: string; title: string; test?: true } | undefined {
  const g = typeof id === 'string' ? playing.get(id) : undefined;
  const animal = g && Number.isInteger(pick) ? g.prizes[pick as number] : undefined;
  if (!g || !animal) return undefined;
  if (FEATURES.freeCoins) return playing.delete(id as string), { animal, title: '', test: true };
  const now = Date.now();
  const w = oldestCoin();
  if (!w) return undefined;
  playing.delete(id as string);
  delete w.coin;
  w.creature = animal;
  if (animal === '🪸') w.grow = Math.round((0.55 + Math.random() * 1.1) * 100) / 100; // 🪸 every coral its own size (D-339)
  saveState();
  onUpdate();
  const ok = GAME_FLAGS[g.game] ?? [];
  const said = Array.isArray(flags) ? flags.filter((f): f is string => typeof f === 'string' && ok.includes(f)) : [];
  emit({ type: 'game:won', game: g.game, animal, at: now, pick: pick as number, flags: said });
  return { animal, title: w.title };
}

// ---- 🐠 the Pond (D-159…D-163): the whole wins log, export / import -----------------------------------------
export function allWins(): Win[] {
  return coach().wins;
}

/** Merge an exported pond back in: same item + same moment = the same win (no duplicates). Returns how many were new. */
export function importWins(list: unknown): number {
  if (!Array.isArray(list)) return -1;
  const c = coach();
  const have = new Set(c.wins.map((w) => `${w.id}|${w.at}`));
  let added = 0;
  for (const x of list.slice(0, 100_000)) {
    if (!x || typeof x !== 'object') continue;
    const w = x as Partial<Win>;
    const at = Number(w.at), focusMin = Number(w.focusMin ?? 0);
    if (typeof w.id !== 'string' || !Number.isFinite(at) || (w.kind !== 'task' && w.kind !== 'session' && w.kind !== 'learn')) continue;
    const key = `${w.id}|${at}`;
    if (have.has(key)) continue;
    have.add(key);
    const tags = Array.isArray(w.tags) ? w.tags.map(String).slice(0, 20) : undefined; // 🏷️ kept, so a lens still masks it
    c.wins.push({ id: w.id.slice(0, 80), kind: w.kind, title: String(w.title ?? '').slice(0, 120), emoji: String(w.emoji ?? '🐟').slice(0, 8), ...(typeof w.creature === 'string' ? { creature: w.creature.slice(0, 8) } : {}), ...(Number(w.grow) >= 0.3 && Number(w.grow) <= 2 ? { grow: Number(w.grow) } : {}), at, focusMin: Number.isFinite(focusMin) ? Math.max(0, Math.round(focusMin)) : 0, ...(tags?.length ? { tags } : {}), ...(w.aura === true ? { aura: true } : {}), ...(w.coin === true && typeof w.creature !== 'string' ? { coin: true as const } : {}), ...(w.fake === true ? { fake: true as const } : {}), ...(Array.isArray(w.thanks) && w.thanks.length ? { thanks: w.thanks.slice(0, 3).map((l) => String(l).slice(0, 160)) } : {}) }); // ✨ a backup keeps its aura (D-521) · 💬 its thank-yous
    added++;
  }
  c.wins.sort((a, b) => a.at - b.at);
  if (added) saveState();
  return added;
}
