import { useEffect, useRef, useState } from 'react';
import type { Keep, Win } from '../shared/types.ts';
import { thankYou } from './thanks.ts';
import { dur, getJson, post } from './bits.tsx';
import { TimeField } from './DateField.tsx';
import { demo, useDemo } from './demo.ts';
import { openQuiz } from './Quiz.tsx';
import { VERIFIED } from './quizzes/index.ts';
import { FEATURES } from '../shared/features.ts';
import { emit } from './events.ts';
import { ANIMALS, pondIcon } from '../server/animals.ts'; // pure list, shared with the page for the 👀 preview
import { drawDusk, drawFireflies, drawMountains, drawSky, pondClock, pondNow, skyAt } from './pondSky.ts';
import { isOnDuty } from '../shared/settings.ts';
import { auraClock, buildWorld, drawAgent, drawFx, drawKeep, drawPads, drawTree, KEEP_SIZE, keepBand, keepDepth, keepF, keepMed, keepScrape, keepSurface, keepY, KEEP_THROW_MAX, nightTint, quakeAt, pondStats, pondWidth, SAND, scare, stepWorld, waveAt, type Agent, type Geo, type Item, type Keepsake, type World } from './pondSim.ts';

// 🐠 The Pond (wiki/coach.md → build spec, D-159…D-163): every win becomes a creature, forever.
// Speed rules (D-163): ONE <canvas>, ONE loop, sprites drawn once and reused, only what's on screen moves,
// max 30 fps, the loop stops while the tab is hidden. A crowded pond grows sideways (D-572). No Claude calls.

/** FNV-1a: similar ids (task1, task4…) still land far apart */
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
const FISH = ['🐟', '🐠', '🐡'];
/** Task wins from this day on can also be a 🪼 (1 in 5); older task wins keep the fish they always were. */
const JELLY_SINCE = Date.parse('2026-11-14T00:00:00');
const taskCreature = (w: Win) => (FISH.includes(w.emoji) ? w.emoji : w.emoji === '🪼' || (w.at >= JELLY_SINCE && hash(w.id + '🪼') % 5 === 0) ? '🪼' : FISH[hash(w.id) % 3]);

// world geometry (CSS px): sky · bank · surface · home water · deep bands
const SKY = 90;
/** Each pond's own layout (the tab and the break screen differ in height): sky · land = ¼ of the view · water. */
const geoFor = (viewH: number): Geo => {
  const surface = SKY + Math.max(90, Math.round(viewH / 4));
  return { sky: SKY, bank: surface - 22, surface };
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const day = (t: number) => new Date(t).toLocaleDateString('en-CA');
const nice = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }); // Sat 14/11/2026 (D-203)

/** A heavy day: 6+ wins or 4 h+ of focus. It earns no creature; every 🐋 in the pond shows as 🐳 that day only. */
const isHeavy = (ws: Win[]) => ws.length >= 6 || ws.reduce((n, w) => n + w.focusMin, 0) >= 240;
const heavyToday = (wins: Win[]) => isHeavy(wins.filter((w) => day(w.at) === day(Date.now())));

/** 🐉 the streak dragon (D-177): only ever a bonus, never a penalty for a bad day. The 🦆 family is gone: it crowded the pond (D-279). */
export function rares(wins: Win[]): { creatures: { emoji: string; at: number; tip: string; size: number; grow?: number; key?: string }[] } {
  const byDay = new Map<string, Win[]>();
  for (const w of wins) byDay.set(day(w.at), [...(byDay.get(day(w.at)) ?? []), w]);
  const creatures: { emoji: string; at: number; tip: string; size: number; grow?: number; key?: string }[] = [];
  const days = [...byDay.keys()].sort();
  // 🐉 THE streak dragon (D-177): at most one, not tied to any task. A working day with a win = +1 streak day; up to 2 quiet
  // working days in a row are forgiven, the 3rd ends the streak and the dragon flies off. Hatches at 5 streak days, grows after.
  // Today only counts as quiet once it's over. Days off (⚙ work days) don't count either way.
  const winDays = new Set([...byDay.keys()]);
  const today = day(Date.now());
  let streak = 0, quiet = 0, since = '';
  if (days.length) {
    for (const d = new Date(days[0] + 'T12:00:00'); day(d.getTime()) <= today; d.setDate(d.getDate() + 1)) {
      if (!isOnDuty(d)) continue; // not a work day (⚙, D-202) or a ⛱️ day off (D-297, D-550): counts neither way
      const k = day(d.getTime());
      if (winDays.has(k)) {
        if (quiet >= 3 || !streak) (streak = 0), (since = k);
        streak++;
        quiet = 0;
      } else if (k !== today) quiet++;
    }
  }
  if (streak >= 5 && quiet < 3) {
    const grow = Math.min(1.45, 0.62 + (streak - 5) * 0.03); // hatchling at 5 days → full-grown around a month and a half
    creatures.push({ emoji: '🐉', at: Date.now(), size: 0, grow, key: `streak-dragon-${since}`, tip: `🐉 Streak · ${streak} working days, since ${nice(new Date(since + 'T12:00:00').getTime())}${quiet ? ` · ${3 - quiet} quiet day${3 - quiet > 1 ? 's' : ''} left before it flies off` : ''}` });
  }
  return { creatures };
}

/** Fake wins for the speed test: `?pond-demo=500` (D-163: test with 500 before shipping). */
function demoWins(n: number): Win[] {
  const animals = ['🦊', '🐸', '🐬', '🦀', '🦆', '🦉', '🐻', '🐢', '🦋', '🐙', '🦒', '🐌', '🦈', '🐝', '🦭', '🐼'];
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => {
    const task = i % 3 === 0;
    return { id: `demo${i}`, kind: task ? 'task' : 'session', title: task ? `Demo task ${i}` : `Demo · repo-${i % 9}`, emoji: task ? '📝' : animals[i % animals.length], at: now - (n - i) * 3 * 3600_000, focusMin: Math.round(rnd(5, 180)) };
  });
}


/**
 * 👀 One of every creature (never saved): the session animals, the 3 old task fish, and wins arranged so the 🐉 shows up
 * too (working days in a row). (A 6-win day earns nothing.)
 */
function previewWins(): Win[] {
  const fishIds: string[] = [];
  for (let i = 0; fishIds.length < 3; i++) if (hash(`fish${i}`) % 3 === fishIds.length) fishIds.push(`fish${i}`); // 🐟 🐠 🐡 in order
  const items = [
    ...ANIMALS.map((a, i) => ({ id: `animal${i}`, kind: 'session' as const, title: a.name, emoji: a.emoji })),
    ...fishIds.map((id, i) => ({ id, kind: 'task' as const, title: ['A task', 'Another task', 'One more task'][i], emoji: '📝' })),
    { id: 'jelly0', kind: 'task' as const, title: 'A task, jellied', emoji: '🪼' }, // the 🪼 a task win can be
    // 🐟 schools: the same species keeps together (flocking), so give them company
    ...Array.from({ length: 14 }, (_, i) => ({ id: `school-fish${i}`, kind: 'task' as const, title: 'A school of tasks', emoji: '🐟' })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `school-reef${i}`, kind: 'task' as const, title: 'A reef of tasks', emoji: '🐠' })),
    ...Array.from({ length: 2 }, (_, i) => ({ id: `puffer${i}`, kind: 'task' as const, title: 'A prickly task', emoji: '🐡' })),
    ...Array.from({ length: 2 }, (_, i) => ({ id: `jelly${i + 1}`, kind: 'task' as const, title: 'A task, jellied', emoji: '🪼' })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `squad${i}`, kind: 'session' as const, title: 'Squid', emoji: '🦑' })),
    ...Array.from({ length: 2 }, (_, i) => ({ id: `pod${i}`, kind: 'session' as const, title: 'Dolphin', emoji: '🐬' })),
    { id: 'orca2', kind: 'session' as const, title: 'Orca', emoji: '🫍' },
  ];
  // at least two of everyone (company for the herds, a mate for the loners) — the 🐉 stays one of a kind
  const have = new Map<string, number>();
  for (const x of items) if (x.kind === 'session') have.set(x.emoji, (have.get(x.emoji) ?? 0) + 1);
  ANIMALS.forEach((a, i) => {
    for (let k = have.get(a.emoji) ?? 0; k < 2; k++) items.push({ id: `twin${i}-${k}`, kind: 'session' as const, title: a.name, emoji: a.emoji });
  });
  // day 0: 4 wins · day 1: 6 wins (a heavy day: no creature) · then one win per working day (a long streak → 🐉)
  const dayOf = (i: number) => (i < 4 ? 0 : i < 10 ? 1 : i - 8);
  const days: number[] = []; // working days going back from yesterday, noon
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  while (days.length <= dayOf(items.length - 1)) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) days.push(d.getTime());
  }
  return items.map((x, i) => ({ ...x, at: days[dayOf(i)] + i * 60_000, focusMin: 15 + ((i * 37) % 150) }));
}

// ✨ the aura clock (D-558): one for the whole Pond, saved, so a reload, a resize or a tab switch never restarts it.
// A tour's demo pond has its own (a peek must not move your real one).
/** 🐠 Export: every win as one file you place yourself (D-159). Also offered before 🧨 clearing wins (D-669).
 *  Returns how many creatures were saved, or undefined when you closed the save dialog. */
export async function exportPondFile(): Promise<number | undefined> {
  const data = await getJson('/api/pond?all=1'); // 🐠 the backup keeps real names, even under a 🕶️ lens
  const text = JSON.stringify({ app: 'vs-stagent-pond', version: 1, exportedAt: new Date().toISOString(), wins: data.wins ?? [], daysOff: data.daysOff ?? [], keeps: data.keeps ?? [] }, null, 1); // ⛱️ D-550 · 🗿 where your keepsakes stand
  const name = `vs-stagent-pond-${day(Date.now())}.json`;
  const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (t: string) => Promise<void>; close: () => Promise<void> }> }> }).showSaveFilePicker;
  try {
    if (picker) {
      const h = await picker({ suggestedName: name, types: [{ description: 'Pond backup', accept: { 'application/json': ['.json'] } }] });
      const w = await h.createWritable();
      await w.write(text);
      await w.close();
    } else {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
      a.click();
      URL.revokeObjectURL(a.href);
    }
    return data.wins?.length ?? 0;
  } catch {
    return undefined;
  }
}

const AURA_KEY = 'stagent:aura-clock';
const savedAura = Number(localStorage.getItem(AURA_KEY));
if (Number.isFinite(savedAura) && savedAura > 0) auraClock.left = savedAura;
function saveAuraClock(): void {
  if (!demo.on && !FEATURES.spamAura && auraClock.left !== undefined) localStorage.setItem(AURA_KEY, String(Math.round(auraClock.left)));
}
addEventListener('pagehide', saveAuraClock);
/** 🧨 wins cleared (D-667): the clock starts over; clearing only the saved copy wouldn't do, pagehide writes it back */
export function resetAuraClock(): void {
  auraClock.left = undefined;
  localStorage.removeItem(AURA_KEY);
}
// 👋 a tour may say a retro earns an aura, never show what one does (D-607): its pond never glows, and yours resumes after
let auraParked: number | undefined;
demo.sub(() => {
  if (demo.on) (auraParked = auraClock.left), (auraClock.left = Infinity);
  else auraClock.left = auraParked;
});

/** The animal a win lives as in the Pond. A task / 🎓 win rolled its animal once (D-278); older task wins keep their fish;
 *  🐋 is the only whale (old wins saved 🐳); 🐉 is only the streak dragon (old Wyvern wins → 🪲); the Pond draws pond icons
 *  only: old wins saved a face (🐷 🐮 🐥…) → its whole-body icon (D-342). */
export const winCreature = (w: Win): string => pondIcon(w.creature ?? (w.kind === 'task' ? taskCreature(w) : w.emoji === '🐳' ? '🐋' : w.emoji === '🐉' ? '🪲' : w.emoji));
/** its name for people: the animal list's, else the emoji alone (the old task fish have no list entry) */
export const creatureName = (pond: string): string => {
  const a = ANIMALS.find((x) => x.pond === pond || x.emoji === pond);
  return a ? `${pond} ${a.name}` : pond;
};

/** Wins (+ the rare ones) → the creatures of a realistic world (web/pondSim.ts does the living). */
function build(wins: Win[], W: number, homeH: number, g: Geo): World {
  const { creatures: extra } = rares(wins);
  const items: Item[] = [
    ...wins.filter((w) => !w.coin).map((w) => ({ // 🪙 still waiting for its game: not here yet
      key: `${w.id}|${w.at}`,
      emoji: winCreature(w),
      grow: w.grow ?? ((w.creature ?? w.emoji) === '🪸' ? 0.55 + (hash(w.id) % 110) / 100 : undefined), // 🪸 its own size (D-339); older / preview ones from their id
      focusMin: w.focusMin,
      at: w.at,
      tip: `${w.kind === 'task' ? '📝' : w.kind === 'learn' ? '🎓' : w.emoji === '🐳' ? '🐋' : w.emoji} ${w.title} · ${w.kind === 'learn' ? 'nailed it' : dur(w.focusMin)} · ${nice(w.at)}${w.aura || FEATURES.spamAura ? ' · ✨ aura' : ''}`, // ✨ the hover is the only sign between events (D-530)
      aura: w.aura || FEATURES.spamAura, // 🚩 spamAura: everyone
    })),
    ...extra.map((r, i) => ({ key: r.key ?? `rare${i}`, emoji: r.emoji, tip: r.tip, at: r.at, focusMin: 120, grow: r.grow, aura: FEATURES.spamAura })),
  ];
  return buildWorld(items, W, g, homeH);
}

/** 🗿 where a keepsake you never moved stands: its own spot in the first 1000 px (the narrowest a Pond gets), so it
 *  shows where the Pond opens (D-574) and a wider Pond never shifts it. Mostly on the meadow, now and then underwater. */
const homeKeep = (n: number): Keep => {
  const h = hash(`keep${n}`);
  return { x: 120 + (h % 780), med: h % 3 === 0 ? 'water' : 'land', f: 0.15 + ((h >>> 12) % 70) / 100 };
};

/** The world's keepsakes from your saved spots; the same object per keepsake across rebuilds (its turn and breath go on). */
function syncKeeps(w: World, count: number, spots: (Keep | null)[], cache: Map<number, Keepsake>): void {
  const out: Keepsake[] = [];
  for (let n = 0; n < count; n++) {
    const s = spots[n] ?? homeKeep(n);
    const k = cache.get(n) ?? { n, x: 0, y: 0, med: s.med, size: KEEP_SIZE, turn: -1, phase: Math.random() * 20 };
    // underwater it always rests on the sand (f = 1), whatever an older save says: stones sink
    const y = keepY(w, s.med, s.med === 'water' ? 1 : s.f);
    // in your hand, or still flying / sliding / sinking after you let go: the saved spot is stale until it rests
    if (!k.drag && k.sinkTo === undefined && !k.vx) ((k.med = s.med), (k.x = Math.max(k.size * 0.5, Math.min(w.W - k.size * 0.5, s.x))), (k.y = y));
    cache.set(n, k);
    out.push(k);
  }
  w.keeps = out;
}
const KEEP_TIP = (n: number) => `🗿 Keepsake · one for every 10 wins, this one for win ${(n + 1) * 10} · drag it anywhere, it stays`;

// 🛸👽 Moma with Lazer riding on top. Nothing earns them, they were always here: now and then they flicker into the
// sky for a while, then flicker out. Rates are in seconds of pond time on screen (the loop stops while the tab is hidden).
const UFO_EVERY = 300; // average gap between visits; random (exponential), never a rhythm you could predict
const UFO_STAY: [number, number] = [40, 80]; // how long one visit lasts
const FLICKER = [0.12, 0.3, 0.45, 0.62, 0.74, 0.86, 0.94, 1, 1.05]; // on → off → on … switch times, then it holds
const FLICKER_T = FLICKER[FLICKER.length - 1];
const expT = (mean: number) => -mean * Math.log(1 - Math.random() * 0.999);
/** 1 = there, 0.12 = a ghost; `u` = seconds since it began arriving (or until it's gone) */
const flicker = (u: number) => {
  let on = true;
  for (const s of FLICKER) {
    if (u < s) return on ? 1 : 0.12;
    on = !on;
  }
  return 1;
};
interface Ufo { clock: number; next: number; from: number; until: number; x: number; y: number; vx: number; tx: number; ty: number; retarget: number; zip: number }
const newUfo = (soon: boolean): Ufo => ({ clock: 0, next: soon ? 2 : expT(UFO_EVERY), from: 0, until: -1, x: 0, y: 0, vx: 0, tx: 0, ty: 0, retarget: 0, zip: 60 });
const UFO_SIZE = 46;
const UFO_TIP = '🛸 Moma, with 👽 Lazer riding on top · just checking on you. Act natural.';

/** Moves the visit along; returns how visible they are (0 = not here). */
function visit(u: Ufo, dt: number, W: number, skyH: number): number {
  u.clock += dt;
  if (u.clock >= u.until) {
    if (u.clock < u.next) return 0;
    // ✨ arrive: somewhere new in the sky, for a while; the next visit is booked from when this one ends
    Object.assign(u, { from: u.clock, until: u.clock + rnd(...UFO_STAY), x: rnd(60, W - 60), y: rnd(48, skyH), vx: 0, retarget: rnd(2, 5) });
    Object.assign(u, { tx: u.x, ty: u.y, next: u.until + expT(UFO_EVERY) });
  }
  // hover, drift somewhere else, now and then a sudden UFO zip
  if ((u.retarget -= dt) <= 0) {
    Object.assign(u, { tx: rnd(60, W - 60), ty: rnd(48, skyH + 10), retarget: expT(6) + 2, zip: Math.random() < 0.25 ? 420 : 60 });
  }
  const want = Math.max(-u.zip, Math.min(u.zip, (u.tx - u.x) * 0.8));
  u.vx += (want - u.vx) * Math.min(1, dt * 2.5);
  u.x += u.vx * dt;
  u.y += (u.ty - u.y) * Math.min(1, dt * 0.8);
  const since = u.clock - u.from, left = u.until - u.clock;
  return since < FLICKER_T ? flicker(since) : left < FLICKER_T ? flicker(left) : 1;
}

/** 👽 rides on top of the dome (drawn after the saucer: behind it, the dome hid his face). */
function drawUfo(ctx: CanvasRenderingContext2D, u: Ufo, alpha: number, time: number, dpr: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(u.x, u.y + Math.sin(time * 1.7) * 3);
  ctx.rotate(Math.max(-0.25, Math.min(0.25, u.vx / 500)) + Math.sin(time * 1.1) * 0.04);
  const glow = ctx.createRadialGradient(0, UFO_SIZE * 0.2, 2, 0, UFO_SIZE * 0.2, UFO_SIZE * 0.8);
  glow.addColorStop(0, '#9dffb040');
  glow.addColorStop(1, '#9dffb000');
  ctx.fillStyle = glow;
  ctx.fillRect(-UFO_SIZE, -UFO_SIZE * 0.6, UFO_SIZE * 2, UFO_SIZE * 1.6);
  const s = sprite('🛸', UFO_SIZE, dpr);
  const sw = s.width / dpr;
  ctx.drawImage(s, -sw / 2, -sw / 2, sw, sw);
  const al = sprite('👽', UFO_SIZE * 0.5, dpr);
  const aw = al.width / dpr;
  ctx.drawImage(al, -aw / 2, -UFO_SIZE * 0.46 - aw / 2, aw, aw);
  ctx.restore();
}

// sprites: each emoji at each size is drawn ONCE onto its own little canvas, then stamped (D-163)
const sprites = new Map<string, HTMLCanvasElement>();
function sprite(emoji: string, size: number, dpr: number): HTMLCanvasElement {
  const px = Math.round(size * dpr);
  const k = `${emoji}|${px}`;
  let s = sprites.get(k);
  if (!s) {
    s = document.createElement('canvas');
    s.width = s.height = Math.ceil(px * 1.35);
    const g = s.getContext('2d')!;
    g.font = `${px}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, s.width / 2, s.height / 2 + px * 0.06);
    sprites.set(k, s);
  }
  return s;
}

/**
 * The pond: a scrolling world drawn on one sticky canvas. `background` = behind the 🧘 break timer
 * (no scrolling, no hover, just the home water).
 */
export function Pond({ wins, background = false, ufoSoon = false, think = false, keepCount = 0, keeps = [], onKeep }: { wins: Win[]; background?: boolean; ufoSoon?: boolean; think?: boolean; keepCount?: number; keeps?: (Keep | null)[]; onKeep?: (n: number, k: Keep) => void }) {
  // 💭 one creature at a time thinks for ~40 s, every ~2–3 min; click it → a 🧩 quiz or a 💬 thank-you, 50 / 50 (D-367, D-795).
  // A ref: toggling it mustn't rebuild the world.
  const thinking = useRef<{ on: boolean; key?: string; until: number; next: number }>({ on: think, until: 0, next: rnd(10, 30) });
  thinking.current.on = think;
  // 💬 the thank-you on screen: who says it (it follows them), and when it starts to fade
  const [say, setSay] = useState<{ key: string; text: string; from: string; id: number; x: number; y: number } | null>(null);
  const sayBox = useRef<HTMLDivElement>(null);
  const sayRef = useRef<{ key: string; until: number; going: boolean; id: number } | null>(null); // until: performance.now() ms
  // 🗿 keepsakes: your saved spots (a ref, so a drop doesn't rebuild the world), the live objects, the one in your hand
  const keepSpots = useRef(keeps);
  keepSpots.current = keeps;
  const keepCache = useRef(new Map<number, Keepsake>());
  const held = useRef<{ k: Keepsake; dx: number; dy: number; vx: number; vy: number; at: number } | null>(null); // vx / vy: your hand's speed, for the throw
  const onKeepRef = useRef(onKeep);
  onKeepRef.current = onKeep;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const world = useRef<ReturnType<typeof build> & { viewH: number; viewW: number }>(undefined);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const ufo = useRef<Ufo>(newUfo(ufoSoon)); // outlives world rebuilds (a new win doesn't reset their schedule)
  useEffect(() => {
    if (ufoSoon && ufo.current.until < ufo.current.clock) ufo.current.next = ufo.current.clock + 2; // 👀 meeting everyone: they show up too
  }, [ufoSoon]);

  useEffect(() => {
    const el = box.current!;
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    let last = 0;
    let time = 0;
    let auraSavedAt = 0; // ✨ the aura clock is saved every few seconds (D-558)
    let heavyAt = -99; // 🐳 is today a heavy day? checked every few seconds (midnight turns it back)
    let afloat: { since: number; told: boolean } | undefined; // 📣 3+ 🗿 off the seabed together: since when (pond time)
    // 🌤 the scene's own life, so an empty pond still breathes: clouds, bubbles (a fixed handful, reused)
    const clouds = Array.from({ length: 3 }, (_, i) => ({ x: rnd(0, 1400), y: 18 + i * 20, size: 26 + i * 8, v: rnd(4, 9) }));
    const bubbles = Array.from({ length: 16 }, () => ({ x: rnd(0, 1400), y: rnd(0, 900), r: rnd(1.5, 3.5), v: rnd(12, 28), wob: rnd(0, 6.28) }));

    const layout = () => {
      const viewW = el.clientWidth;
      const viewH = el.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(viewW * dpr);
      cv.height = Math.round(viewH * dpr);
      cv.style.width = `${viewW}px`;
      cv.style.height = `${viewH}px`;
      const geo = geoFor(viewH);
      const homeH = Math.max(260, viewH - geo.surface - 24);
      // 🐠 crowded = a wider pond, scrolled sideways (D-572); it opens at the left end (D-574)
      const W = pondWidth(wins.length + 1, viewW);
      world.current = { ...build(wins, W, homeH, geo), viewH, viewW };
      world.current.report = (f) => emit(f.type === 'scare' ? { type: 'pond:scare', animal: f.emoji } : { type: f.type === 'bounce' ? 'keep:bounce' : 'keep:quake' });
      syncKeeps(world.current, keepCount, keepSpots.current, keepCache.current);
      if (spacer.current) spacer.current.style.width = `${Math.max(0, W - viewW)}px`;
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(el);
    // 🖱 the wheel belongs to the pond and scrolls it sideways; the page never moves under it
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      el.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    };
    if (!background) el.addEventListener('wheel', wheel, { passive: false });

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 1000 / 30 - 4) return; // max 30 fps (D-163); a little slack so 60 Hz screens get every 2nd frame
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      time += dt;
      const w = world.current!;
      const { W, viewH, viewW } = w;
      const { sky: SKY_, bank: BANK, surface: SURFACE } = w.geo;
      const scroll = background ? 0 : el.scrollLeft; // the pond scrolls sideways (D-572)
      const dpr = window.devicePixelRatio || 1;
      const top = 0;
      const bottom = viewH;
      const left = scroll;
      const right = scroll + viewW;
      const drawTrees = () => { for (const t of w.trees) if (t.x + 200 > left && t.x - 200 < right) drawTree(ctx, t, w.time); }; // (world time: a bird on a branch rides the same sway)
      // ⛰ above the horizon stays put while you scroll (D-575): sky, mountains, sun / moon and clouds are drawn in screen px
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = skyAt(pondNow(), viewW, SKY_); // 🌗 the sky keeps your clock, or the one you set above the pond (web/pondSky.ts)
      if (top < SURFACE) {
        drawSky(ctx, sky, viewW, SKY_, time);
        drawMountains(ctx, sky, viewW, SKY_);
        ctx.globalAlpha = 0.5 - 0.22 * sky.night;
        for (const c of clouds) {
          c.x += c.v * dt;
          if (c.x > viewW + 60) c.x = -60;
          const s = sprite('☁️', c.size, dpr);
          ctx.drawImage(s, c.x - s.width / dpr / 2, c.y - s.height / dpr / 2, s.width / dpr, s.height / dpr);
        }
        ctx.globalAlpha = 1;
      }
      // everything from the meadow down lives in world px and scrolls
      ctx.setTransform(dpr, 0, 0, dpr, -scroll * dpr, 0);
      if (top < SURFACE) {
        const land = ctx.createLinearGradient(0, SKY_, 0, SURFACE);
        land.addColorStop(0, '#34452c'); // far meadow
        land.addColorStop(1, '#2a3424'); // near the water
        ctx.fillStyle = land;
        ctx.fillRect(0, SKY_, W, SURFACE - SKY_);
        ctx.fillStyle = '#4d6b3a';
        ctx.fillRect(0, SKY_, W, 4); // grass edge
        ctx.fillStyle = '#3b3326';
        ctx.fillRect(0, BANK + 4, W, SURFACE - BANK - 4); // mud down to the water
        const landH = BANK - SKY_ - 14; // where things can stand (the mud strip by the water stays bare)
        // 🪨 land rocks: grey-brown domes, some with a mossy top; same spots every visit
        for (let k = 0; k < Math.ceil(W / 240); k++) {
          const h0 = hash(`lr${k}`);
          const x = ((h0 % 1000) / 1000) * (W - 60) + 30;
          const gy = SKY_ + 16 + ((h0 >>> 10) % Math.max(1, landH));
          const rx = 10 + (h0 % 14) * (0.6 + (gy - SKY_) / Math.max(1, landH) * 0.6); // nearer the water = bigger
          const ry = rx * 0.7;
          const g = ctx.createLinearGradient(0, gy - ry, 0, gy);
          g.addColorStop(0, '#8a877c');
          g.addColorStop(1, '#4e4b44');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(x, gy, rx, ry, 0, Math.PI, 0);
          ctx.fill();
          if (h0 % 3 === 0) {
            ctx.fillStyle = '#5f8a4699'; // moss
            ctx.beginPath();
            ctx.ellipse(x - rx * 0.15, gy - ry * 0.75, rx * 0.55, ry * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // 🌱 grass tufts all over the meadow, bending a little in the wind (one path per shade = cheap)
        const shades = ['#4d7a3c', '#5f8a46', '#73a052'];
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        for (let sh = 0; sh < shades.length; sh++) {
          ctx.strokeStyle = shades[sh];
          ctx.beginPath();
          for (let k = sh; k < Math.ceil(W / 26); k += shades.length) {
            const h0 = hash(`gt${k}`);
            const x = ((h0 % 1000) / 1000) * W;
            const gy = SKY_ + 10 + ((h0 >>> 10) % Math.max(1, landH + 4));
            const sway = Math.sin(time * 1.5 + k) * 1.5;
            const blades = 4 + (h0 % 4);
            for (let b = 0; b < blades; b++) {
              const len = 6 + ((h0 >>> (b * 2)) % 9);
              const lean = (b - blades / 2) * 1.6;
              ctx.moveTo(x + b * 1.4, gy);
              ctx.quadraticCurveTo(x + b * 1.4 + lean * 0.3, gy - len * 0.6, x + b * 1.4 + lean + sway, gy - len);
            }
          }
          ctx.stroke();
        }
        drawDusk(ctx, sky, W, SKY_, SURFACE);
      }
      const water = ctx.createLinearGradient(0, SURFACE, 0, Math.max(SURFACE + 1, w.worldH));
      water.addColorStop(0, '#2a6688');
      water.addColorStop(Math.min(1, 700 / Math.max(700, w.worldH)), '#12293b');
      water.addColorStop(1, '#070d15');
      ctx.fillStyle = water;
      ctx.fillRect(0, Math.max(SURFACE, top), W, bottom - Math.max(SURFACE, top));
      drawDusk(ctx, sky, W, Math.max(SURFACE, top), bottom); // the water darkens with the sky
      // ☀ light rays swaying under the surface: sunlight only, gone at night
      if (top < SURFACE + 420 && sky.night < 0.98) {
        ctx.globalAlpha = 1 - sky.night;
        const rays = Math.max(4, Math.round(W / 350));
        for (let i = 0; i < rays; i++) {
          const x = ((i + 0.6) * W) / rays + Math.sin(time * 0.25 + i * 1.7) * 40;
          const ray = ctx.createLinearGradient(0, SURFACE, 0, SURFACE + 380);
          ray.addColorStop(0, '#bfe6ff1c');
          ray.addColorStop(1, '#bfe6ff00');
          ctx.fillStyle = ray;
          ctx.beginPath();
          ctx.moveTo(x - 22, SURFACE);
          ctx.lineTo(x + 22, SURFACE);
          ctx.lineTo(x + 90, SURFACE + 380);
          ctx.lineTo(x - 30, SURFACE + 380);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // 🫧 bubbles rise wherever you're looking
      ctx.strokeStyle = '#d8f1ff40';
      ctx.lineWidth = 1;
      for (const b of bubbles) {
        b.y -= b.v * dt;
        if (b.y < Math.max(SURFACE + 6, top) || b.y > bottom + 20 || b.x < left - 20 || b.x > right + 20) ((b.y = bottom + rnd(0, 120)), (b.x = rnd(left + 10, right - 10))); // 🫧 wherever you scrolled to
        ctx.beginPath();
        ctx.arc(b.x + Math.sin(time * 2 + b.wob) * 3, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (top < SURFACE + 20) {
        // the surface line, riding the same swell as everything afloat
        ctx.strokeStyle = '#9fd6ff33';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = Math.max(0, left - 16); x <= Math.min(W, right + 16); x += 8) ctx.lineTo(x, SURFACE + 1 + waveAt(w, x));
        ctx.stroke();
        ctx.fillStyle = '#d8f1ff2a'; // shimmer
        for (let i = 0; i < Math.ceil((9 * W) / viewW); i++) {
          const x = ((i * 157 + time * 14) % (W + 80)) - 40;
          ctx.fillRect(x, SURFACE + 5 + (i % 3) * 5 + waveAt(w, x) * 0.6, 26 + (i % 4) * 8, 1.5);
        }
        // 🌾 reeds at both ends of the bank, bending in the wind
        ctx.strokeStyle = nightTint(95, 138, 70, sky.night);
        ctx.lineWidth = 2;
        for (let i = 0; i < 14; i++) {
          const x = i < 7 ? 8 + i * 7 : W - 8 - (i - 7) * 7;
          const h = 26 + ((i * 7) % 5) * 5;
          ctx.beginPath();
          ctx.moveTo(x, SURFACE + 2);
          ctx.quadraticCurveTo(x, SURFACE - h / 2, x + Math.sin(time * 1.3 + i) * 5, SURFACE - h);
          ctx.stroke();
        }
        drawPads(ctx, w, left, right, sky.night, sprite, dpr);
      }

      // 🏖 sand: a wavy bed with pebbles + the odd shell; deeper ledges get darker. Only the visible ones are drawn
      w.floors.forEach((y, i) => {
        if (y + 30 < top || y - SAND - 130 > bottom) return; // + room for the tallest kelp
        const last = i === w.floors.length - 1;
        const shade = Math.max(0.35, 1 - i * 0.18);
        const mix = (r: number, g: number, b: number) => `rgb(${Math.round(r * shade)},${Math.round(g * shade)},${Math.round(b * shade)})`;
        // 🌿 seaweed first, so the sand covers its roots: clumps of strands swaying in the current
        ctx.lineCap = 'round';
        for (let k = 0, x = 40 + ((i * 97) % 90); x < W - 20; k++, x += 120 + (hash(`w${i}|${k}`) % 140)) {
          const h0 = hash(`s${i}|${k}`);
          const strands = 4 + (h0 % 3);
          const tall = 45 + (h0 % 70);
          const green = h0 % 4 === 0 ? mix(122, 92, 60) : h0 % 3 === 0 ? mix(46, 120, 92) : mix(62, 138, 72); // kelp brown · teal · green
          ctx.strokeStyle = green;
          for (let n = 0; n < strands; n++) {
            const bx = x + (n - strands / 2) * 7;
            const h = tall * (0.6 + ((h0 >>> (n * 3)) % 5) / 10);
            ctx.lineWidth = 6 - n * 0.6;
            ctx.beginPath();
            ctx.moveTo(bx, y - SAND + 6);
            for (let seg = 1; seg <= 6; seg++) {
              const u = seg / 6; // higher up = more sway
              ctx.lineTo(bx + Math.sin(time * 1.1 + k + n * 0.7 + u * 2.2) * 9 * u, y - SAND + 6 - h * u);
            }
            ctx.stroke();
          }
        }
        ctx.fillStyle = mix(176, 148, 98);
        ctx.beginPath();
        ctx.moveTo(0, y + (last ? 40 : 8));
        for (let x = 0; x <= W; x += 24) ctx.lineTo(x, y - SAND + Math.sin(x / 47 + i) * 3 + Math.sin(x / 13) * 1.2);
        ctx.lineTo(W, y + (last ? 40 : 8));
        ctx.fill();
        if (!last) {
          ctx.fillStyle = mix(120, 98, 62); // the ledge's shadowed underside
          ctx.fillRect(0, y + 4, W, 4);
        }
        ctx.fillStyle = mix(138, 116, 80);
        for (let x = 17 + i * 11; x < W; x += 61) {
          ctx.beginPath();
          ctx.ellipse(x, y - SAND / 2 + ((x * 7) % 9) - 2, 3 + (x % 3), 2, 0, 0, Math.PI * 2); // pebbles
          ctx.fill();
        }
        for (let x = 90 + i * 53; x < W; x += 330) {
          const shell = sprite(x % 2 ? '🐚' : '🪨', 16, dpr);
          ctx.drawImage(shell, x - 11, y - SAND - 4, shell.width / dpr, shell.height / dpr);
        }
        // 🪨 rock clusters sitting on the sand: two or three rounded stones, lit from above
        for (let k = 0, x = 160 + ((i * 131) % 200); x < W - 30; k++, x += 260 + (hash(`r${i}|${k}`) % 220)) {
          const h0 = hash(`rk${i}|${k}`);
          const big = 16 + (h0 % 18);
          const stones: [number, number, number][] = [
            [x, big, big * 0.75],
            [x + big * 0.9, big * 0.6, big * 0.5],
            ...(h0 % 2 ? [[x - big * 0.8, big * 0.5, big * 0.42] as [number, number, number]] : []),
          ];
          for (const [sx, rx, ry] of stones) {
            const g = ctx.createLinearGradient(0, y - SAND - ry * 2, 0, y - SAND + 4);
            g.addColorStop(0, mix(124, 132, 142));
            g.addColorStop(1, mix(62, 68, 78));
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(sx, y - SAND + 3 - ry * 0.8, rx, ry, 0, Math.PI, 0); // a dome sitting in the sand
            ctx.lineTo(sx + rx, y - SAND + 6);
            ctx.lineTo(sx - rx, y - SAND + 6);
            ctx.fill();
          }
        }
      });

      // creatures: the simulation moves what you can see (D-163), then each is drawn in depth order
      w.night = sky.night; // who sleeps, who wakes
      if (time - heavyAt > 5) ((w.heavy = heavyToday(wins)), (heavyAt = time));
      w.cursor = !background && mouse.current ? { x: mouse.current.x + scroll, y: mouse.current.y } : undefined; // rest it: the curious come over
      stepWorld(w, dt, top, bottom, left, right);
      const up = (w.keeps ?? []).filter((k) => k.med === 'water' && k.y < keepY(w, 'water', 1) - 2).length;
      if (up < 3) afloat = undefined;
      else if (!afloat) afloat = { since: time, told: false };
      else if (!afloat.told && time - afloat.since >= 3) ((afloat.told = true), emit({ type: 'keep:afloat', n: up, ms: Math.round((time - afloat.since) * 1000) }));
      // 🗿 a thud from the sky: the whole pond trembles a few px for a moment (moved as one, so nothing tears apart)
      for (const k of w.keeps ?? []) if (k.rest) (k.rest = false), onKeepRef.current?.(k.n, { x: Math.round(k.x), med: k.med, f: k.med === 'water' ? 1 : keepF(w, 'land', k.y) }); // a throw / fall ended: save where it lies
      const [qx, qy] = quakeAt(w);
      const shake = qx || qy ? `translate(${qx.toFixed(1)}px, ${qy.toFixed(1)}px)` : "";
      if (cv.style.transform !== shake) cv.style.transform = shake;
      if (time - auraSavedAt > 4) ((auraSavedAt = time), saveAuraClock());
      (window as unknown as { __pond?: unknown }).__pond = { w, stats: pondStats }; // for the test harness
      const m = mouse.current;
      let hover: Agent | undefined;
      drawFx(ctx, w, 'under'); // 🐙 / 🦑 fresh ink comes out BEHIND them, then drifts on top (drawFx below)
      // 🌳 the old trees stand in the meadow: animals behind their roots go behind them, the ones in front pass in front
      let treeDone = top > SURFACE;
      // 🗿 keepsakes slot into the same depth order: an animal behind one passes behind it
      const ks = (w.keeps ?? []).filter((k) => k.x + k.size > left && k.x - k.size < right).sort((p, q) => keepDepth(p) - keepDepth(q));
      let ki = 0;
      let keepHover: Keepsake | undefined;
      const keepsUpTo = (d: number) => {
        for (; ki < ks.length && keepDepth(ks[ki]) <= d; ki++) {
          const k = ks[ki];
          drawKeep(ctx, w, k, dpr, sprite);
          if (m && Math.abs(m.x + scroll - k.x) < k.size * 0.42 && m.y > k.y - k.size * 0.95 && m.y < k.y + 4) keepHover = k;
        }
      };
      for (const c of w.agents) {
        if (!treeDone && c.depth >= 3000 + w.trees[0].base) (drawTrees(), (treeDone = true));
        keepsUpTo(c.depth);
        const r = c.size * c.scale;
        if (c.y + r < top - 20 || c.y - r > bottom + 20 || c.x + r < left - 20 || c.x - r > right + 20) continue;
        drawAgent(ctx, w, c, dpr, sprite);
        if (m && Math.abs(m.x + scroll - c.x) < r / 2 && Math.abs(m.y - c.y) < r / 2) hover = c;
      }
      if (!treeDone) drawTrees();
      keepsUpTo(Infinity);
      if (held.current) keepHover = held.current.k;
      if (keepHover) hover = undefined; // what's in front wins the hover; a keepsake over an animal is in front of it
      if (!background) el.style.cursor = held.current ? 'grabbing' : keepHover ? 'grab' : '';
      const th = thinking.current;
      if (th.key && (time > th.until || !th.on)) th.key = undefined;
      if (th.on && !th.key && time > th.next) {
        const seen = w.agents.filter((c) => c.emoji !== '🐉' && c.y > top + 40 && c.y < bottom - 20 && c.x > left + 30 && c.x < right - 30); // only someone you can see
        const pick = seen[Math.floor(Math.random() * seen.length)];
        if (pick) ((th.key = pick.key), (th.until = time + 40));
        // nobody in view (an empty stretch, everyone off-screen): try again soon, not in 2–3 min
        th.next = time + (pick ? rnd(120, 180) : rnd(5, 10));
      }
      const thinker = th.key ? w.agents.find((c) => c.key === th.key) : undefined;
      if (thinker) {
        const r = thinker.size * thinker.scale;
        const px = Math.max(18, r * 0.55);
        ctx.font = `${px}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 2.4);
        ctx.fillText('💭', thinker.x + r * 0.4, thinker.y - r * 0.45 + Math.sin(time * 1.6) * 2);
        ctx.globalAlpha = 1;
      }
      // 💬 the thank-you rides above whoever says it, then fades (DOM, so it can wrap; moved here, never re-rendered)
      const sr = sayRef.current, sb = sayBox.current;
      if (sr && sb) {
        const who = w.agents.find((c) => c.key === sr.key);
        if (who) ((sb.style.left = `${Math.max(left + 160, Math.min(right - 160, who.x))}px`), (sb.style.top = `${Math.max(100, who.y - who.size * who.scale * 0.5)}px`));
        if (!sr.going && (now > sr.until || !who)) {
          const id = sr.id;
          (sr.going = true), sb.classList.add('going');
          setTimeout(() => setSay((s) => (s?.id === id ? null : s)), 650); // (a newer one may have taken its place)
        }
      }
      drawFx(ctx, w);
      if (top < SURFACE) drawFireflies(ctx, sky, W, SKY_ - 6, SURFACE - 6, time);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // 🛸 they visit the sky, which stays put
      const seen = visit(ufo.current, dt, viewW, SKY_);
      if (seen && top < SKY_ + 60) drawUfo(ctx, ufo.current, seen, time, dpr);
      (window as unknown as { __pondFrames?: number }).__pondFrames = ((window as unknown as { __pondFrames?: number }).__pondFrames ?? 0) + 1;
      if (!background) {
        const u = ufo.current;
        const onUfo = m && seen > 0.5 && Math.abs(m.x - u.x) < UFO_SIZE * 0.6 && Math.abs(m.y - u.y + UFO_SIZE * 0.15) < UFO_SIZE * 0.6;
        const orb = m && !hover && Math.hypot(m.x - sky.orb.x, m.y - sky.orb.y) < sky.orb.r + 6 ? sky.orb : null; // ☀️ / 🌙 say the time
        const text = onUfo ? UFO_TIP : keepHover ? (held.current ? undefined : KEEP_TIP(keepHover.n)) : hover && hover === thinker ? `💭 ${hover.tip} is thinking… click to find out what about` : (hover ?? orb)?.tip;
        const next = m && text ? { x: m.x, y: m.y, text } : null;
        setTip((prev) => (prev?.text === next?.text && prev?.x === next?.x && prev?.y === next?.y ? prev : next));
      }
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(draw); // hidden tab → no loop at all
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('wheel', wheel);
      document.removeEventListener('visibilitychange', start);
    };
  }, [wins, background, keepCount]);
  // 🗿 spots changed from outside (an import): move them without rebuilding the world
  useEffect(() => {
    if (world.current) syncKeeps(world.current, keepCount, keeps, keepCache.current);
  }, [keeps, keepCount]);

  return (
    <div
      ref={box}
      className={background ? 'pond-scroll bg' : 'pond-scroll'}
      onMouseMove={(e) => {
        const r = box.current!.getBoundingClientRect();
        mouse.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      }}
      onMouseLeave={() => ((mouse.current = null), setTip(null))}
      onPointerMove={(e) => {
        // 🗿 in your hand: it goes where the pointer goes, kept on the meadow or in the water (D-792)
        const h = held.current, w = world.current;
        if (!h || !w) return;
        const r = box.current!.getBoundingClientRect();
        const x = e.clientX - r.left + box.current!.scrollLeft - h.dx, y = e.clientY - r.top - h.dy;
        // anywhere from the sky down to the sand, no snapping between the meadow and the water: where it is decides which it's in
        const ny = Math.max(h.k.size + 4, Math.min(keepBand(w, 'water')[1], y));
        const med = keepMed(w, ny);
        const nx = Math.max(h.k.size * 0.5, Math.min(w.W - h.k.size * 0.5, x));
        // your hand's speed, smoothed over the last few moves: the throw (one jerky event shouldn't fling it)
        const ddt = (e.timeStamp - h.at) / 1000;
        if (ddt > 0.004) {
          const cap = (v: number) => Math.max(-KEEP_THROW_MAX, Math.min(KEEP_THROW_MAX, v));
          (h.vx = h.vx * 0.4 + cap((nx - h.k.x) / ddt) * 0.6), (h.vy = h.vy * 0.4 + cap((ny - h.k.y) / ddt) * 0.6), (h.at = e.timeStamp);
        }
        keepSurface(w, h.k, h.k.y, ny, Math.abs(h.vy)); // dipped in / lifted out by hand: a ring too
        const sand = keepBand(w, 'water')[1] - 0.5;
        const wasUp = h.k.y < sand;
        (h.k.med = med), (h.k.x = nx), (h.k.y = ny);
        if (med === 'water' && ny >= sand) keepScrape(w, h.k, Math.max(0, h.vy), h.vx, wasUp); // 🗿 pushed into the sand by hand: silt, like a drop (after the move: the cloud is where it hit, not where it was)
      }}
      onPointerUp={(e) => {
        const h = held.current, w = world.current;
        if (!h || !w) return;
        held.current = null;
        h.k.drag = false;
        box.current!.releasePointerCapture?.(e.pointerId);
        const k = h.k;
        // the throw: your hand's speed carries on, unless the hand had already stopped before letting go
        const still = e.timeStamp - h.at > 90;
        (k.vx = still ? 0 : h.vx), (k.vy = still ? 0 : h.vy);
        const lim = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
        // water is thick and a stone is heavy: a throw carries a short way; up too: a flick lifts it a little, your hardest about halfway up
        if (k.med === 'water') (k.vx = lim(k.vx * 0.3, -260, 260)), (k.vy = lim(k.vy * 0.5, -700, 90)), (k.sinkTo = keepY(w, 'water', 1)); // let go in the water: it sinks to the sand
        else if (k.y < keepBand(w, 'land')[0]) k.sinkTo = keepY(w, 'land', 0.2 + Math.random() * 0.55); // let go in the sky: it drops onto the meadow (thud)
        else if (k.vy < -300) k.sinkTo = k.y; // flung upward off the meadow: it flies, and comes down where it took off from
        else (k.vy = 0), (k.vx = lim(k.vx * 0.6, -700, 700)); // on the meadow: it can only slide, and grass grabs a stone
        if (k.sinkTo === undefined && Math.abs(k.vx) < 3) (k.vx = 0), onKeepRef.current?.(k.n, { x: Math.round(k.x), med: k.med, f: keepF(w, k.med, k.y) }); // set down: it stays there
        // anything still moving is saved by the draw loop once it comes to rest (k.rest)
      }}
      onPointerDown={(e) => {
        // 👆 a click startles whoever is close: fish dart, birds take off, frogs jump, 🦔 rolls up
        if (background || !world.current) return;
        const r = box.current!.getBoundingClientRect();
        const [sx, y] = [e.clientX - r.left, e.clientY - r.top];
        const x = sx + box.current!.scrollLeft; // world px
        // 🗿 grab a keepsake (the front-most one under the pointer)
        const grab = (world.current.keeps ?? []).filter((k) => Math.abs(x - k.x) < k.size * 0.42 && y > k.y - k.size * 0.95 && y < k.y + 4).sort((p, q) => keepDepth(q) - keepDepth(p))[0];
        if (grab) {
          held.current = { k: grab, dx: x - grab.x, dy: y - grab.y, vx: 0, vy: 0, at: e.timeStamp };
          (grab.vx = 0), (grab.vy = 0);
          (grab.drag = true), (grab.sinkTo = undefined); // caught mid-sink: it goes where your hand goes
          box.current!.setPointerCapture?.(e.pointerId);
          return;
        }
        let hit: Agent | undefined; // the front-most under the pointer, as the hover picks it
        for (const a of world.current.agents) if (Math.abs(x - a.x) < (a.size * a.scale) / 2 && Math.abs(y - a.y) < (a.size * a.scale) / 2) hit = a;
        if (hit) emit({ type: 'pond:click', animal: hit.key });
        const u = ufo.current;
        if (u.until > u.clock + FLICKER_T && Math.abs(sx - u.x) < UFO_SIZE * 0.6 && Math.abs(y - u.y + UFO_SIZE * 0.15) < UFO_SIZE * 0.6) u.until = u.clock + FLICKER_T; // 🛸 poked: they flicker off early
        // 💭 the thinker (or its bubble) opens a 🧩 quiz or says 💬 thank you, 50 / 50, instead of scaring the pond (D-795)
        const th = thinking.current;
        const c = th.key ? world.current.agents.find((a) => a.key === th.key) : undefined;
        if (c) {
          const r = c.size * c.scale;
          if (Math.abs(x - c.x - r * 0.15) < r * 0.75 && y > c.y - r && y < c.y + r / 2) {
            th.key = undefined;
            const win = wins.find((w) => `${w.id}|${w.at}` === c.key);
            if (VERIFIED.length && (!win || Math.random() < 0.5)) return void openQuiz(); // no verified quiz yet → always a thank-you
            if (!win) return;
            const id = Date.now();
            sayRef.current = { key: c.key, until: performance.now() + 12_000, going: false, id };
            return void setSay({ key: c.key, id, x: Math.max(box.current!.scrollLeft + 160, Math.min(box.current!.scrollLeft + box.current!.clientWidth - 160, c.x)), y: Math.max(100, c.y - r * 0.5), text: thankYou(win), from: `${creatureName(winCreature(win))} · ${win.title} · ${nice(win.at)}` });
          }
        }
        if (say) sayRef.current && (sayRef.current.until = 0); // a click elsewhere sends the thank-you off
        scare(world.current, x, y);
      }}
    >
      <canvas ref={canvas} className="pond-canvas" />
      <div ref={spacer} />
      {say && (
        <div key={say.id} ref={sayBox} className="pond-say" style={{ left: say.x, top: say.y }} onPointerDown={(e) => (e.stopPropagation(), sayRef.current && (sayRef.current.until = 0))}>
          <div className="pond-say-in">
            💬 {say.text}
            <span className="pond-say-from">{say.from}</span>
          </div>
        </div>
      )}
      {tip && (
        <div className="pond-tip" style={{ left: tip.x + (box.current?.scrollLeft ?? 0), top: tip.y }}>
          {tip.text}
        </div>
      )}
    </div>
  );
}

/** Loads the whole wins log (today's wins arrive with every snapshot; `version` changes → reload). */
export function usePondWins(version: number): { wins: Win[]; keeps: (Keep | null)[]; setKeeps: (k: (Keep | null)[]) => void } {
  const demo = Number(new URLSearchParams(location.search).get('pond-demo') ?? 0);
  const [wins, setWins] = useState<Win[]>(() => (demo ? demoWins(demo) : []));
  const [keeps, setKeeps] = useState<(Keep | null)[]>([]); // 🗿 where you put them (D-792)
  const tour = useDemo(); // 👋 during a tour: the demo pond
  useEffect(() => {
    if (demo) return;
    getJson('/api/pond')
      .then((d) => (setWins(Array.isArray(d.wins) ? d.wins : []), setKeeps(Array.isArray(d.keeps) ? d.keeps : [])))
      .catch(() => {});
  }, [version, demo, tour]);
  return { wins, keeps, setKeeps };
}

/** 🕓 The pond's clock (digital): it always runs. Click it to set a time (the sky follows), ↺ Now = back to your real time. */
function PondClock() {
  const [, tick] = useState(0);
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const now = pondNow();
  const pad = (n: number) => String(n).padStart(2, '0');
  const set = (v: string) => {
    const [h, m] = v.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return;
    const real = new Date();
    const target = new Date(real);
    target.setHours(h, m, 0, 0);
    pondClock.offset = target.getTime() - real.getTime();
    tick((n) => n + 1);
  };
  const off = Math.abs(pondClock.offset) > 60_000;
  return (
    <span className="pond-clock">
      {edit ? (
        <TimeField className="pond-clock-input" autoFocus value={`${pad(now.getHours())}:${pad(now.getMinutes())}`} onChange={set} onDone={() => setEdit(false)} onCancel={() => setEdit(false)} />
      ) : (
        <button className={`btn pond-clock-time ${off ? 'on' : ''}`} title="The pond's clock. Click to set any time, the sky follows (and keeps running from there)" onClick={() => setEdit(true)}>
          🕓 {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </button>
      )}
      {off && (
        <button className="btn" title="Back to your real time" onClick={() => ((pondClock.offset = 0), tick((n) => n + 1))}>
          ↺ Now
        </button>
      )}
    </span>
  );
}

/** 🐠 Pond tab: the pond + Export / Import (D-159: the only backup, by hand, never OneDrive). */
export function PondTab({ version }: { version: number }) {
  const [reload, setReload] = useState(0); // an import can bring 🗿 spots without a single new win
  const { wins: mine, keeps, setKeeps } = usePondWins(version + reload * 1e6);
  const [preview, setPreview] = useState(false); // 👀 one of every creature, never saved
  const [everyone] = useState(previewWins);
  const wins = preview ? everyone : mine;
  const dragon = !preview && rares(mine).creatures.some((c) => c.emoji === '🐉');
  useEffect(() => void (dragon && emit({ type: 'pond:dragon-seen' })), [dragon]);
  const [note, setNote] = useState('');
  const file = useRef<HTMLInputElement>(null);
  // 🗿 one per 10 wins, every win ever counted (D-791); the 👀 preview shows one, to meet it
  const keepCount = preview ? 1 : Math.floor(mine.length / 10);
  const [peekKeep, setPeekKeep] = useState<(Keep | null)[]>([]);
  const placeKeep = (n: number, k: Keep) => {
    if (preview) return setPeekKeep([k]); // 👀 nothing is saved there
    const next = [...keeps];
    while (next.length < n) next.push(null);
    next[n] = k;
    setKeeps(next);
    void post('/api/coach/keep', { n, ...k });
  };
  // 💭 thinking animals: on by default, a small switch here turns them off (D-449). The bubble is a 🧩 quiz or a 💬 thank-you
  // (D-795); with no verified quiz it's always a thank-you, so the switch no longer waits for one (D-464 was about quizzes)
  const [think, setThink] = useState(() => localStorage.getItem('stagent:pond-think') !== 'off');
  const toggleThink = () => setThink((on) => (localStorage.setItem('stagent:pond-think', on ? 'off' : 'on'), !on));

  async function exportPond() {
    const n = await exportPondFile();
    if (n !== undefined) emit({ type: 'pond:export' });
    setNote(n === undefined ? '' : `🐠 Saved ${n} creature${n === 1 ? '' : 's'}. Your pond is safe.`); // undefined = you closed the save dialog
  }

  async function importPond(f: File) {
    try {
      const d = JSON.parse(await f.text());
      const r = await post('/api/coach/import', { wins: Array.isArray(d) ? d : d.wins, daysOff: Array.isArray(d) ? undefined : d.daysOff, keeps: Array.isArray(d) ? undefined : d.keeps });
      setReload((n) => n + 1);
      const off = r.daysOff ? ` ⛱️ ${r.daysOff} day${r.daysOff === 1 ? '' : 's'} off came back too.` : '';
      setNote(r.ok ? (r.added ? `🐠 ${r.added} creature${r.added === 1 ? '' : 's'} came home.${off}` : `🐠 Everyone in that file already lives here.${off}`) : '🐠 That file isn\'t a pond backup.');
    } catch {
      setNote('🐠 That file isn\'t a pond backup.');
    }
  }

  const first = wins.length ? Math.min(...wins.map((w) => w.at)) : 0;
  return (
    <main className="pond-tab" data-tour="pond">
      <div className="pond-head">
        <b>🐠 Pond</b>
        <span className="muted small">
          {preview
            ? `👀 Preview: one of every creature (${wins.length}) + the rare ones. Not your real pond, nothing is saved.`
            : wins.length
              ? `${wins.length} creature${wins.length > 1 ? 's' : ''} · since ${nice(first)}`
              : 'Empty for now. Finish something: every win moves in.'}
        </span>
        <span className="pond-note small">{note}</span>
        <PondClock />
        <button className={`btn ${think ? 'on' : ''}`} title={think ? `Now and then a creature thinks 💭: click it for ${VERIFIED.length ? 'a 🧩 quiz or a 💬 thank-you' : 'a 💬 thank-you'}. Click to turn off.` : 'Thinking creatures are off. Click to turn them back on.'} onClick={toggleThink}>
          💭 {think ? 'On' : 'Off'}
        </button>
        {FEATURES.meetEveryone && (
          <button id="meet-everyone" className={`btn ${preview ? 'on' : ''}`} title="See every creature the pond can have, including the rare ones" onClick={() => (setPreview((p) => !p), setNote(''))}>
            {preview ? '↩ My pond' : '👀 Meet everyone'}
          </button>
        )}
        {!preview && (
          <>
            <button className="btn" title="Save every creature as one file, wherever you want" onClick={exportPond}>
              🐠 Export
            </button>
            <button className="btn" title="Bring a saved pond back. Creatures already here aren't doubled." onClick={() => file.current?.click()}>
              Import
            </button>
          </>
        )}
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => (e.target.files?.[0] && importPond(e.target.files[0]), (e.target.value = ''))} />
      </div>
      <Pond wins={wins} ufoSoon={preview} think={think} keepCount={keepCount} keeps={preview ? peekKeep : keeps} onKeep={placeKeep} />
    </main>
  );
}
