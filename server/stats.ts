import { MINDS, type EnergyView, type MindName, type Snapshot, type StatsView } from '../shared/types.ts';
import { isOnDuty } from '../shared/settings.ts';
import { allWins, workedToday } from './coach.ts';
import { saveState, state } from './state.ts';
import { HIDDEN, isHidden } from './lens.ts';
import { ghostStats } from './ghosts.ts';
import { bedtimeStats } from './nudges.ts';

// 📊 Stats + 🔋 energy (D-178…D-184). Stats-only logs live 60 days, then they're pruned (D-184).
// The wins log (the pond, forever) and the time ledger (Moma's memory) are read here, never cut.

const KEEP = 60 * 86_400_000;
const MIND_NAMES = Object.keys(MINDS) as MindName[];

function logs() {
  const s = (state.stats ??= { act: [], replies: [], tickets: [] });
  const cut = Date.now() - KEEP;
  if (s.act.length && s.act[0].t < cut) s.act = s.act.filter((x) => x.t >= cut);
  if (s.replies.length && s.replies[0].t < cut) s.replies = s.replies.filter((x) => x.t >= cut);
  if (s.tickets.length && s.tickets[0].t < cut) s.tickets = s.tickets.filter((x) => x.t >= cut);
  s.care ??= [];
  if (s.care.length && s.care[0].t < cut) s.care = s.care.filter((x) => x.t >= cut);
  s.spend ??= [];
  if (s.spend.length && s.spend[0].t < cut) s.spend = s.spend.filter((x) => x.t >= cut);
  s.naps ??= [];
  if (s.naps.length && s.naps[0].t < cut) s.naps = s.naps.filter((x) => x.t >= cut);
  return s as typeof s & { care: NonNullable<typeof s.care>; spend: NonNullable<typeof s.spend>; naps: NonNullable<typeof s.naps> };
}

/** You did something with an item (prompted a session, jumped, started a task). Feeds best hours + switching. */
export function logActivity(id: string, kind: 'prompt' | 'jump' | 'task'): void {
  const s = logs();
  s.act.push({ t: Date.now(), id, kind });
  saveState();
}
/** How long a needs-you waited for you (permission answered / prompt sent). */
export function logReply(ms: number): void {
  if (!(ms > 0) || ms > 8 * 3600_000) return;
  logs().replies.push({ t: Date.now(), ms });
  saveState();
}
export type SpendWho = 'crew' | 'moma' | 'lazer' | 'retrox';
/** 🛸 one headless run's cost: the crew's (4 minds, their replies to you) or Moma's own (fights, recaps) (D-229). */
export function logSpend(usd: number, who: SpendWho): void {
  if (!(usd > 0)) return;
  logs().spend.push({ t: Date.now(), usd, who });
  saveState();
}
/** 💧 / 🧘 reminder → ✅ Done (D-228). */
export function logCare(kind: 'water' | 'stretch'): void {
  logs().care.push({ t: Date.now(), kind });
  saveState();
}
/** 🎐 a nap ended: gone through (no work in its last 3/4) or not (D-859, D-863) */
export function logNap(day: string, from: string, to: string, through: boolean): void {
  logs().naps.push({ t: Date.now(), day, from, to, through });
  saveState();
}
export function logTicket(kind: 'earned' | 'taken', min: number): void {
  if (!(min > 0)) return;
  logs().tickets.push({ t: Date.now(), kind, min });
  saveState();
}

const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);
const day = (t: number) => new Date(t).toLocaleDateString('en-CA');
const isWorkday = isOnDuty; // ⚙ your work days (D-202), minus ⛱️ days off: they count neither way (D-297)

/** ❤️‍🔥 the streak, same rule as the 🐉: 1–2 quiet working days forgiven, the 3rd ends it. Shared by 📊 and the 🏅 badges */
export function streakNow(now = Date.now()): number {
  return streakRun(now).now;
}

/** the longest the ❤️‍🔥 streak has ever been (same rule), for the 🏅 badges' first run */
export function streakBest(now = Date.now()): number {
  return streakRun(now).best;
}

function streakRun(now: number): { now: number; best: number } {
  const wins = allWins();
  const winSet = new Set(wins.map((w) => day(w.at)));
  let streak = 0, quiet = 0, best = 0;
  const first = wins.length ? Math.min(...wins.map((w) => w.at)) : now;
  for (const d = new Date(first); day(d.getTime()) <= day(now); d.setDate(d.getDate() + 1)) {
    if (!isWorkday(d)) continue;
    const k = day(d.getTime());
    if (winSet.has(k)) ((streak = quiet >= 3 ? 0 : streak), streak++, (quiet = 0), (best = Math.max(best, streak)));
    else if (k !== day(now)) quiet++;
  }
  return { now: quiet >= 3 ? 0 : streak, best };
}

// ---- 🔋 energy (D-179…D-181) --------------------------------------------------------------------------------------
/** The one-tap override wins until your next break (coach clears it when a break ends). */
export function setEnergy(level: unknown): boolean {
  if (level === null || level === 'auto') {
    delete state.energyOverride;
  } else {
    const n = Number(level);
    if (![1, 2, 3].includes(n)) return false;
    state.energyOverride = { level: n as 1 | 2 | 3, at: Date.now(), date: day(Date.now()) };
  }
  saveState();
  return true;
}
export function clearEnergyOverride(): void {
  if (state.energyOverride) (delete state.energyOverride, saveState());
}

/**
 * 💧🧘 When your current sitting began (D-224): your last 💟 break, a 30-min gap in your activity (lunch counts),
 * or your first activity today. All from saved data → a server restart doesn't reset it. undefined = not sitting.
 */
const SITTING_GAP = 30 * 60_000; // same as Moma's "away"
export function sittingSince(now = Date.now()): number | undefined {
  const act = logs().act.filter((x) => day(x.t) === day(now) && x.t <= now);
  if (!act.length || now - act[act.length - 1].t >= SITTING_GAP) return undefined;
  let start = act[0].t;
  for (let i = 1; i < act.length; i++) if (act[i].t - act[i - 1].t >= SITTING_GAP) start = act[i].t;
  const brk = state.coach?.lastBreakAt;
  return brk && brk <= now && day(brk) === day(now) ? Math.max(start, brk) : start;
}

/** Guessed from what VS-Stagent already sees — no questionnaire. Starts at 🔋🔋, signals push it up or down. */
export function energyView(now = Date.now()): EnergyView {
  const s = logs();
  const why: string[] = [];
  let score = 2;
  // since your last break (or since you started today)
  const startToday = s.act.find((x) => day(x.t) === day(now))?.t;
  const lastBreak = state.coach?.lastBreakAt && day(state.coach.lastBreakAt) === day(now) ? state.coach.lastBreakAt : startToday;
  const sinceBreak = lastBreak ? Math.round((now - lastBreak) / 60_000) : 0;
  if (sinceBreak >= 100) (score -= 1), why.push(`${fmt(sinceBreak)} since a break`);
  // how much today already
  const today = workedToday();
  if (today >= 360) (score -= 1), why.push(`${fmt(today)} of work today`);
  // switching: how often you jumped from one item to another in the last 15 min
  const recent = s.act.filter((x) => now - x.t < 15 * 60_000);
  let switches = 0;
  for (let i = 1; i < recent.length; i++) if (recent[i].id !== recent[i - 1].id) switches++;
  if (switches >= 4) (score -= 1), why.push(`${switches} switches in 15 min`);
  // reply speed vs your usual
  const usual = median(s.replies.map((r) => r.ms));
  const last = s.replies.slice(-5).map((r) => r.ms);
  if (last.length >= 3 && usual && median(last) > usual * 1.6) (score -= 0.5), why.push('slower to answer than usual');
  // your hour: when you usually finish things
  const byHour = new Array(24).fill(0);
  for (const w of allWins()) if (now - w.at < KEEP) byHour[new Date(w.at).getHours()]++;
  const top = [...byHour.keys()].filter((h) => byHour[h] >= 3).sort((a, b) => byHour[b] - byHour[a]).slice(0, 3);
  if (top.includes(new Date(now).getHours()) && sinceBreak < 60) (score += 1), why.push('your best hour');
  if (!why.length) why.push(switches ? `${switches} switch${switches > 1 ? 'es' : ''} in 15 min` : 'nothing unusual');
  const auto = Math.max(1, Math.min(3, Math.round(score))) as 1 | 2 | 3;
  const o = state.energyOverride && state.energyOverride.date === day(now) ? state.energyOverride : undefined;
  return { level: o?.level ?? auto, auto, override: !!o, why, signals: { sinceBreakMin: sinceBreak, todayMin: today, switches15: switches, replyMs: last.length ? median(last) : undefined, usualReplyMs: usual || undefined, bestHours: top } };
}
const fmt = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

// ---- 📊 the page (D-182…D-184) ------------------------------------------------------------------------------------
export function statsView(daysIn: unknown, snap: Snapshot): StatsView {
  const days = [7, 28, 60].includes(Number(daysIn)) ? Number(daysIn) : 7;
  const now = Date.now();
  const from = new Date(now - (days - 1) * 86_400_000).setHours(0, 0, 0, 0);
  const s = logs();

  // best hours: 5-min slots you were active in (your actions + tasks' doing stretches), weekday × hour
  const hours = Array.from({ length: 7 }, () => new Array(24).fill(0)); // [Mon..Sun][0..23] minutes
  const slots = new Set<number>();
  for (const a of s.act) if (a.t >= from) slots.add(Math.floor(a.t / 300_000));
  for (const t of Object.values(state.tasks))
    for (const [a, b] of [...(t.stints ?? []), ...(t.state === 'doing' && t.doingSince ? [[t.doingSince, now] as [number, number]] : [])])
      for (let x = Math.max(a, from); x < b; x += 300_000) slots.add(Math.floor(x / 300_000));
  for (const k of slots) {
    const d = new Date(k * 300_000);
    hours[(d.getDay() + 6) % 7][d.getHours()] += 5;
  }

  // where time goes: finished items' focus minutes (ledger), by repo folder (sessions) or task title
  const sessById = new Map(snap.sessions.map((x) => [x.id, x]));
  const where = new Map<string, { label: string; kind: 'repo' | 'task'; min: number }>();
  for (const [id, e] of Object.entries(state.ledger)) {
    if (e.end < from || !e.focusMin) continue;
    const ss = sessById.get(id);
    const t = state.tasks[id];
    const won = allWins().find((w) => w.id === id);
    const hidden = isHidden(id, won?.tags); // 🕶️ counted, but not named (D-246)
    const label = hidden ? HIDDEN : ss ? ss.folder : t ? t.title : won?.title;
    if (!label) continue;
    const key = (hidden ? 'h:' : ss ? 'r:' : 't:') + label;
    const cur = where.get(key) ?? { label, kind: ss ? 'repo' : 'task', min: 0 };
    cur.min += e.focusMin;
    where.set(key, cur);
  }
  const whereList = [...where.values()].sort((a, b) => b.min - a.min);
  const whereTop = whereList.slice(0, 8);
  const rest = whereList.slice(8).reduce((t, x) => t + x.min, 0);
  if (rest) whereTop.push({ label: `${whereList.length - 8} others`, kind: 'task', min: rest });

  // wins per day (+ the streak, same rule as the 🐉: 1–2 quiet working days forgiven, the 3rd ends it)
  const wins = allWins();
  const winDays: { day: string; count: number; min: number }[] = [];
  for (let t = from; t <= now; t += 86_400_000) {
    const k = day(t);
    const ws = wins.filter((w) => day(w.at) === k);
    winDays.push({ day: k, count: ws.length, min: ws.reduce((n, w) => n + (state.ledger[w.id]?.focusMin ?? w.focusMin), 0) });
  }
  const streak = streakNow(now);

  // 🎯 Moma's estimate vs what it really took: tasks only, her estimate from their first start vs their doing time (D-819).
  // Every row counts, even a task left in doing all night: fixing the time on the card is yours to do (D-820)
  const estimates = wins
    .filter((w) => w.at >= from && w.kind === 'task' && w.startEst)
    .map((w) => ({ title: isHidden(w.id, w.tags) ? HIDDEN : w.title, est: w.startEst!, real: state.ledger[w.id]?.focusMin ?? w.focusMin }))
    .filter((x) => x.real > 0);
  const ratios = estimates.map((x) => x.real / x.est);

  // crew mirror per week: whose top pick you went for (or nobody's: your own call)
  const weeks = new Map<string, Record<MindName | 'you', number>>();
  for (const f of state.moma.follows ?? []) {
    if (f.at < from) continue;
    const d = new Date(f.at);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // that week's Monday
    const k = day(d.getTime());
    const w = weeks.get(k) ?? ({ blaze: 0, drift: 0, sage: 0, muse: 0, you: 0 } as Record<MindName | 'you', number>);
    if (!f.minds.length) w.you++;
    for (const m of f.minds) w[m]++;
    weeks.set(k, w);
  }

  // breaks: minutes earned vs taken, per day
  const breaks = winDays.map(({ day: k }) => ({
    day: k,
    earned: s.tickets.filter((x) => x.kind === 'earned' && day(x.t) === k).reduce((n, x) => n + x.min, 0),
    taken: s.tickets.filter((x) => x.kind === 'taken' && day(x.t) === k).reduce((n, x) => n + x.min, 0),
  }));

  // 💧 🧘 how often you drank / stretched when reminded, per day (D-228)
  const care = winDays.map(({ day: k }) => ({
    day: k,
    water: s.care.filter((x) => x.kind === 'water' && day(x.t) === k).length,
    stretch: s.care.filter((x) => x.kind === 'stretch' && day(x.t) === k).length,
  }));

  // 🎐 naps you had vs naps you went through (no work in their last 3/4), per day (D-859, D-863)
  const naps = winDays.map(({ day: k }) => {
    const n = s.naps.filter((x) => x.day === k);
    return { day: k, had: n.length, through: n.filter((x) => x.through).length };
  });

  // 🛸 $ per day: the crew vs Moma herself (D-229)
  const spend = winDays.map(({ day: k }) => {
    const runs = s.spend.filter((x) => day(x.t) === k);
    const sum = (who: SpendWho) => Math.round(runs.filter((x) => x.who === who).reduce((n, x) => n + x.usd, 0) * 10000) / 10000;
    const own = (who: SpendWho) => runs.filter((x) => x.who === who).length;
    // 👽 🪬 our own agents' bills (D-540, D-568): runs = Moma's only, so her "a day" average stays hers
    return { day: k, crew: sum('crew'), moma: sum('moma'), runs: runs.length - own('lazer') - own('retrox'), lazer: sum('lazer'), lazerTurns: own('lazer'), retrox: sum('retrox'), retroxTurns: own('retrox') };
  });

  // drag: how long tasks sat before you started them (open ones still counting)
  const drag = Object.values(state.tasks)
    .filter((t) => !t.archived && (t.startedAt ? t.startedAt >= from : t.state !== 'done'))
    .map((t) => ({ title: isHidden(t.id) ? HIDDEN : t.title, waitedH: Math.round(((t.startedAt ?? now) - t.createdAt) / 3_600_000), started: !!t.startedAt }))
    .sort((a, b) => b.waitedH - a.waitedH)
    .slice(0, 8);

  return {
    days,
    hours,
    where: whereTop,
    wins: winDays,
    streak,
    bedtime: state.settings.bedtimeOn ? bedtimeStats() : undefined, // 🌙 D-409
    estimates,
    estimateBias: ratios.length ? Math.round((median(ratios) - 1) * 100) : undefined,
    estimateError: ratios.length ? Math.round(median(ratios.map((r) => Math.abs(r - 1))) * 100) : undefined,
    crew: [...weeks.entries()].sort().map(([week, c]) => ({ week, ...c })),
    breaks,
    care,
    naps,
    spend,
    drag,
    ghosts: ghostStats(winDays.map((d) => d.day), from, day),
    energy: energyView(now),
    since: s.act[0]?.t,
  };
}
export { MIND_NAMES as STAT_MINDS };
