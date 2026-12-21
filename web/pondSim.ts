// 🐠 The Pond, realistic edition. Only the Pond uses this file. Priorities: looks alive > tidy code.
// Every creature: position + velocity + rotation + a tiny state machine. Decisions happen at RANDOM moments
// (exponential waits, never a fixed rhythm); steering eases into changes. Sizes and speeds follow real life,
// squashed so a bee and a whale fit on one screen (size ∝ length^0.34, speed ∝ √(m/s)).
// Hunts: a predator sometimes goes `hunt` (e.g. 🐻 huntingFor fish); prey flee; the hunter ALWAYS misses.
import { FEATURES } from '../shared/features.ts';

export type Geo = { sky: number; bank: number; surface: number };
type Med = 'water' | 'floor' | 'land' | 'air' | 'surface' | 'tree' | 'jump';
type Beh =
  | 'fish' | 'puffer' | 'shrimp' | 'jelly' | 'shark' | 'whale' | 'dolphin' | 'jet' | 'crab' | 'lobster' | 'snail' | 'turtle'
  | 'seal' | 'penguin' | 'otter' | 'croc' | 'hippo' | 'frog' | 'duck' | 'duckling' | 'wader'
  | 'walker' | 'grazer' | 'heavy' | 'dog' | 'cat' | 'pecker' | 'hopper' | 'darter' | 'hedgehog' | 'slither' | 'goat'
  | 'peacock' | 'caterpillar' | 'panda' | 'climber' | 'sloth' | 'koala'
  | 'bird' | 'owl' | 'bat' | 'butterfly' | 'bee' | 'ladybug' | 'cricket' | 'dragon' | 'coral';

interface Sp {
  cm: number; // real body length
  beh: Beh;
  cruise: number; // m/s
  burst: number; // m/s
  face: 'L' | 'R' | 'F' | 'U' | 'D'; // which way the emoji looks: left · right · at you · up · down
  group?: string; // they keep together (school, herd, flock, pack, colony)
  tags?: string[]; // what hunters look for
  hunts?: string[]; // tags this one sometimes goes after
}

const S = (cm: number, beh: Beh, cruise: number, burst: number, face: Sp['face'], extra: Partial<Sp> = {}): Sp => ({ cm, beh, cruise, burst, face, ...extra });

const SPECIES: Record<string, Sp> = {
  // water
  '🐟': S(25, 'fish', 0.5, 3, 'L', { group: 'fish', tags: ['fish'] }),
  '🐠': S(12, 'fish', 0.4, 2.5, 'L', { group: 'reef', tags: ['fish'] }),
  '🐡': S(30, 'puffer', 0.15, 0.9, 'L', { tags: ['fish'] }),
  '🦐': S(6, 'shrimp', 0.08, 1.2, 'L', { tags: ['shrimp'] }),
  '🦈': S(350, 'shark', 1, 7, 'L', { hunts: ['fish', 'seal'] }),
  '🐋': S(2500, 'whale', 1.1, 3.5, 'L'), // the only whale; on a heavy day it's drawn as 🐳 (drawAgent)
  '🐬': S(250, 'dolphin', 2.5, 9, 'L', { group: 'pod', hunts: ['fish'] }),
  '🐙': S(60, 'jet', 0.25, 2, 'F', { tags: ['octopus'], hunts: ['crab'] }),
  '🦑': S(50, 'jet', 0.5, 3, 'U', { group: 'squid', tags: ['fish'] }),
  '🦀': S(15, 'crab', 0.08, 0.6, 'F', { tags: ['crab'] }),
  '🦞': S(40, 'lobster', 0.06, 1.2, 'F', { tags: ['crab'] }),
  '🐌': S(4, 'snail', 0.002, 0.004, 'L'),
  '🐢': S(90, 'turtle', 0.35, 1.2, 'L'),
  '🦭': S(180, 'seal', 1.4, 7, 'L', { tags: ['seal'], hunts: ['fish'] }),
  '🐧': S(70, 'penguin', 1.2, 4, 'F', { group: 'penguin', tags: ['seal'], hunts: ['fish'] }),
  '🦦': S(110, 'otter', 0.8, 3, 'L', { hunts: ['crab', 'fish'] }),
  '🦫': S(100, 'seal', 0.7, 2.5, 'L'), // rests on the bank, slips in, swims, climbs back out
  '🐊': S(400, 'croc', 0.4, 7, 'D', { hunts: ['fish', 'duck'] }),
  '🦛': S(400, 'hippo', 0.5, 6, 'L'),
  '🐸': S(8, 'frog', 0.2, 2, 'F', { tags: ['frog'] }),
  '🦆': S(55, 'duck', 0.45, 2, 'L', { tags: ['duck'] }),
  '🪸': S(160, 'coral', 0, 0, 'F'), // lives on the floor, sways; every coral rolled its own size (D-339); big enough for 🐠 to hide behind
  '🦩': S(130, 'wader', 0.25, 1.2, 'L', { group: 'flamingo' }),
  '🫍': S(700, 'dolphin', 2.2, 12, 'L', { group: 'orca', hunts: ['fish', 'seal'] }), // pods; breaches like a dolphin, hunts seals
  '🪼': S(30, 'jelly', 0.05, 0.3, 'F'), // drifts; the bell pulses
  '🪿': S(80, 'duck', 0.5, 2.5, 'L', { group: 'geese', tags: ['duck'] }),
  // land
  '🦊': S(70, 'walker', 1, 13, 'F', { hunts: ['poultry', 'rabbit', 'mouse'] }),
  '🐅': S(250, 'walker', 1.1, 15, 'L', { hunts: ['grazer'] }),
  '🦁': S(220, 'walker', 1.1, 15, 'F', { group: 'pride', hunts: ['grazer'] }),
  '🐺': S(140, 'walker', 1.2, 15, 'F', { group: 'pack', hunts: ['sheep', 'grazer'] }),
  '🐻': S(200, 'walker', 0.8, 12, 'F', { hunts: ['fish'] }),
  '🦝': S(60, 'walker', 0.6, 4, 'F', { hunts: ['frog', 'fish'] }),
  '🐈': S(46, 'cat', 0.7, 10, 'L', { hunts: ['mouse', 'smallbird'] }),
  '🐕': S(60, 'dog', 1.4, 10, 'L', { hunts: ['poultry'] }),
  '🐩': S(60, 'dog', 1.3, 9, 'L', { hunts: ['poultry'] }),
  '🦌': S(170, 'grazer', 1, 15, 'L', { group: 'deer', tags: ['grazer'] }),
  '🦒': S(450, 'grazer', 1.1, 14, 'L', { group: 'giraffe', tags: ['grazer'] }),
  '🐪': S(300, 'grazer', 1, 10, 'L', { tags: ['grazer'] }),
  '🦄': S(220, 'grazer', 1.6, 17, 'L', { tags: ['grazer'] }),
  '🐎': S(230, 'grazer', 1.5, 17, 'L', { group: 'horse', tags: ['grazer'] }),
  '🦓': S(250, 'grazer', 1.2, 17, 'L', { group: 'zebra', tags: ['grazer'] }),
  '🐑': S(140, 'grazer', 0.6, 10, 'L', { group: 'sheep', tags: ['sheep'] }),
  '🦙': S(200, 'grazer', 0.8, 12, 'L', { group: 'llama', tags: ['grazer'] }),
  '🐐': S(130, 'goat', 0.8, 8, 'L', { group: 'goat', tags: ['grazer'] }),
  '🐘': S(600, 'heavy', 1.3, 7, 'L', { group: 'elephant' }),
  '🦖': S(1200, 'heavy', 1.4, 8, 'L', { hunts: ['grazer'] }),
  '🦕': S(2000, 'heavy', 1, 4, 'L'),
  '🐓': S(50, 'pecker', 0.4, 4, 'L', { group: 'poultry', tags: ['poultry'] }),
  '🐔': S(45, 'pecker', 0.4, 4, 'L', { group: 'poultry', tags: ['poultry'] }),
  '🐤': S(12, 'pecker', 0.3, 1.5, 'L', { group: 'poultry', tags: ['poultry'] }), // the chick's pond icon: pecks with the poultry
  '🦃': S(110, 'pecker', 0.4, 6, 'L', { group: 'poultry', tags: ['poultry'] }),
  '🦚': S(200, 'peacock', 0.5, 4, 'L', { tags: ['poultry'] }),
  '🐇': S(40, 'hopper', 0.6, 12, 'L', { tags: ['rabbit'] }),
  '🐁': S(9, 'darter', 0.4, 3.5, 'L', { tags: ['mouse'] }),
  '🐹': S(15, 'darter', 0.3, 2, 'F', { tags: ['mouse'] }),
  '🐿️': S(20, 'darter', 0.6, 5, 'L', { tags: ['mouse'] }),
  '🦎': S(25, 'darter', 0.3, 4, 'U', { tags: ['lizard'] }),
  '🦔': S(22, 'hedgehog', 0.12, 0.6, 'L', { tags: ['mouse'] }),
  '🐍': S(150, 'slither', 0.3, 2, 'L', { hunts: ['mouse', 'frog'] }),
  '🐛': S(4, 'caterpillar', 0.003, 0.005, 'L', { tags: ['bug'] }),
  '🐼': S(150, 'panda', 0.3, 2, 'F'),
  '🦍': S(170, 'walker', 0.7, 11, 'L', { group: 'troop' }),
  '🦘': S(150, 'hopper', 2, 15, 'L', { group: 'mob', tags: ['grazer'] }),
  '🐻‍❄️': S(240, 'walker', 0.9, 11, 'F', { hunts: ['fish', 'seal'] }), // fishes from the shore like 🐻
  '🐖': S(150, 'walker', 0.5, 4, 'L'),
  '🐗': S(140, 'grazer', 0.8, 12, 'L', { tags: ['grazer'] }), // roots around (the graze head-dip)
  '🫎': S(280, 'grazer', 1.2, 15, 'L', { tags: ['grazer'] }),
  '🐄': S(240, 'grazer', 0.5, 6, 'L', { group: 'cow', tags: ['grazer'] }), // joins the 🐮 herd
  '🐂': S(250, 'grazer', 0.6, 8, 'L', { group: 'cow', tags: ['grazer'] }),
  '🦏': S(350, 'grazer', 1.1, 12, 'L'), // grazes, sometimes charges (the run)
  '🦧': S(130, 'climber', 0.7, 3, 'F'),
  '🐒': S(55, 'climber', 1, 5, 'L'),
  '🦥': S(60, 'sloth', 0.002, 0.004, 'F'),
  '🐨': S(75, 'koala', 0.02, 0.3, 'F'),
  // air
  '🐦': S(15, 'bird', 8, 15, 'L', { tags: ['smallbird'], hunts: ['bug'] }),
  '🦜': S(45, 'bird', 8, 16, 'L', { group: 'parrot' }),
  '🦉': S(50, 'owl', 5, 11, 'F', { hunts: ['mouse'] }),
  '🦇': S(12, 'bat', 5, 9, 'R', { hunts: ['bug'] }),
  '🦋': S(8, 'butterfly', 1.5, 3, 'F', { tags: ['bug'] }),
  '🐝': S(1.5, 'bee', 3, 6, 'L', { group: 'bee', tags: ['bug'] }),
  '🐞': S(0.8, 'ladybug', 0.02, 1, 'F', { tags: ['bug'] }),
  '🪲': S(2, 'ladybug', 0.02, 0.8, 'F', { tags: ['bug'] }), // trundles in the grass, now and then a short flight
  '🦗': S(4, 'cricket', 0.05, 1.5, 'L', { tags: ['bug'] }),
  '🦅': S(85, 'bird', 11, 30, 'L', { hunts: ['fish', 'rabbit', 'mouse'] }), // soars; dives at fish near the surface
  // 🆕 Phase 17 (D-338, D-377): closest existing behaviour, plus the 🦨 spray, 🦡 dig and 🪸 sway in stepWorld
  '🐆': S(140, 'cat', 0.9, 16, 'L', { hunts: ['grazer'] }), // stalks grazers, pounces, naps up on a branch
  '🦬': S(300, 'grazer', 0.8, 10, 'L', { group: 'bison', tags: ['grazer'] }),
  '🐃': S(280, 'grazer', 0.6, 8, 'L', { group: 'buffalo', tags: ['grazer'] }),
  '🐏': S(140, 'goat', 0.8, 8, 'L', { group: 'ram', tags: ['sheep'] }),
  '🐫': S(300, 'grazer', 0.6, 7, 'L', { tags: ['grazer'] }), // slow and steady
  '🦣': S(650, 'heavy', 1.1, 6, 'L', { group: 'elephant' }), // walks with the 🐘 herd
  '🐀': S(22, 'darter', 0.5, 3.5, 'L', { tags: ['mouse'] }),
  '🦨': S(60, 'walker', 0.4, 3, 'L', { tags: ['rabbit'] }), // hunters come for it; it sprays
  '🦡': S(70, 'walker', 0.5, 4, 'L'), // digs in, pops up somewhere else
  '🕊️': S(30, 'bird', 7, 14, 'L', { group: 'dove', tags: ['smallbird'] }), // flies in pairs, perches
  '🦢': S(140, 'duck', 0.3, 1.8, 'L', { tags: ['duck'] }), // glides, slower and grander than ducks
  '🦤': S(70, 'pecker', 0.3, 2, 'L', { tags: ['poultry'] }), // flightless, waddles
  '🐜': S(1.2, 'caterpillar', 0.03, 0.06, 'L', { group: 'ant', tags: ['bug'] }), // tiny, marches with its colony
  '🐉': S(600, 'dragon', 7, 18, 'L'),
};
const FALLBACK = S(60, 'walker', 0.8, 6, 'F');

const WATERY: Beh[] = ['coral', 'fish', 'puffer', 'shrimp', 'jelly', 'shark', 'whale', 'dolphin', 'jet', 'crab', 'lobster', 'snail', 'turtle', 'seal', 'penguin', 'otter', 'croc', 'hippo'];

// ---- tiny helpers ---------------------------------------------------------------------------------------------
const R = Math.random;
const rnd = (a: number, b: number) => a + R() * (b - a);
const expT = (mean: number) => -mean * Math.log(1 - R() * 0.999); // random waits: no rhythm anyone could notice
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const pxs = (mps: number) => 22 * Math.sqrt(Math.max(0, mps)); // m/s → px/s, squashed
const sizeOf = (cm: number) => clamp(9.4 * Math.pow(cm, 0.32), 12, 104); // 🐭 19 · 🐱 32 · 🐻 51 · 🐘 73 · 🐳 97
export const SAND = 16;
const G = 560; // gravity for jumps, px/s²
const pick = <T,>(xs: T[]) => xs[Math.floor(R() * xs.length)];
const has = (a?: string[], b?: string[]) => !!a && !!b && a.some((x) => b.includes(x));

// ---- the world ------------------------------------------------------------------------------------------------
export interface Fx {
  kind: 'drop' | 'ripple' | 'spout' | 'click' | 'z' | 'bubble' | 'ink' | 'fire' | 'smoke' | 'ember' | 'stink' | 'mist' | 'hiss' | 'dirt' | 'dust' | 'silt' | 'leaf';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  seed?: number; // ink: each puff's own shape and turn
  tint?: number; // ink: 0 = 🐙 brown-black · 1 = 🦑 blue-black · 🍂 leaf: its colour
  rest?: boolean; // 🍂 lying in the grass
  floor?: number; // 🦨 spray / 🦡 dirt: the ground it lands on (and is gone)
}
/** 🪷 a lily pad: rooted by a long stem, so it floats about its root, turns a little, rides the swell, dips when a 🐸 lands */
export interface Pad {
  x0: number; // where the stem comes up from the bottom
  x: number;
  r: number; // half-width
  turn: number; // which way its notch points, on average
  phase: number;
  dip: number; // pushed under (px) and springing back
  dipV: number;
  flower: boolean; // 🪷 a few have a flower (closed at night)
}
/** 🐏 one ram's side of a fight (they're never in step: each has its own waits, speed and distance) */
interface Butt {
  foe: Agent;
  stage: 'size' | 'away' | 'turn' | 'rear' | 'charge' | 'clash' | 'shove';
  t: number;
  wait: number; // how long this stage lasts for this ram
  v: number; // charge speed now (px/s) · after a hit: the recoil
  top: number; // its top charge speed
  dist: number; // how far it walks off before turning
  hits: number;
  rounds: number;
  x: number; // where it stands: the fight owns it
  gy: number;
  cx: number; // horns locked: the point they push about
  seed: number;
}
interface Perch {
  treeX: number; // which 🌳 it belongs to (the Pond grows a tree every ~2000 px, D-575)
  x: number;
  y: number;
  kind: 'sit' | 'hang' | 'trunk';
  br?: number; // which of its tree's branches (sit / hang)
  by?: Agent;
}
export interface Tree {
  x: number;
  base: number;
  top: number;
  branches: { y: number; x1: number }[];
  perches: Perch[];
  seed: number; // its own pace in the wind
  wind: number; // the breeze as this crown feels it now (it lags the pond's a little)
  shake: number; // a click or a quake: how hard it's still trembling
  shed: number; // leaves knocked loose, still to come off
  near?: { x: number; y: number }; // where the click was: those leaves go first
}
export interface Agent {
  key: string;
  emoji: string;
  sp: Sp;
  size: number;
  tip: string;
  far: boolean; // older land/air creatures: the far meadow (smaller, slower, behind)
  band: number; // water: 0 = home, 1… deep
  x: number;
  y: number;
  vx: number;
  vy: number;
  ang: number; // body rotation (radians)
  face: 1 | -1; // 1 = looking right
  sx: number; // squash & stretch
  sy: number;
  scale: number;
  alpha: number;
  med: Med;
  st: string; // what it's doing
  t: number; // until the next decision
  tx: number;
  ty: number;
  gy: number; // land: where its feet are (depth on the meadow)
  phase: number; // tail / wing / step phase
  hunt?: { tags: string[]; until: number; target?: Agent; stage?: string };
  huntCd: number;
  fleeT: number;
  fear?: Agent;
  inflate: number;
  leader?: Agent;
  gap: number;
  perch?: Perch;
  jumpTo?: 'land' | 'water' | 'pad' | 'perch' | 'surface';
  landY: number;
  pad: number;
  tilt: number;
  spin: number; // rolling (hedgehog, panda, dog on its back)
  flapT: number;
  depth: number; // draw order
  turn: number; // -1…1, eases toward `face`: a turn swings through edge-on instead of snapping
  inkAt?: number; // 🐙 / 🦑: when it last squirted ink (one cloud per fright)
  inkJet?: { left: number; ux: number; uy: number }; // the siphon is still squirting: seconds left + which way
  quirk: number; // 0…1, its own constant: where it likes to hang around a resting cursor, when it breathes…
  wing?: { on: boolean; left: number; amt: number; bobV: number; bob: number }; // birds: beating or gliding, for how long, how hard (eased), the songbird bounce
  fire?: { t: number; scare: Agent; ran: Set<Agent> };
  fireIn?: number; // 🐉: seconds until it's due to breathe fire again // 🐉 breathing fire: seconds in (a breath in, then the blast) + what the meadow runs from + who already ran
  dig?: number; // 🦡 0…1 going under, 1…2 coming up out of another hole of its sett
  tailUp?: { t: number; from: Agent; x: number }; // 🦨 the warning, then the spray (tailStep)
  butt?: Butt; // 🐏 in a fight
  fightAt?: number; // 🐏 when its last fight ended
  hiss?: { t: number; at: number }; // 🦢 busking at whatever came too close (at = which way, world x)
  hissAt?: number; // 🦢 not before this again
  trip?: number; // 🦤 seconds into a fall flat on its face
  reef?: Agent; // 🐠 the 🪸 it's heading for / hanging about
  behind?: Agent; // 🐠 drawn behind this 🪸 (kept until it's clear of it: never a pop to the front)
  wade?: number; // 🐃 0 = on the bank … 1 = in up to its nose
  dust?: number; // 🦬 seconds into a dust bath
  kneel?: { k: number; x: number }; // 🐫 0 = standing … 1 = kneeling, and where
  pin?: { x: number; gy: number }; // 🐜 where the line put it (the normal walk mustn't drag it about)
  trail?: { x: number; gy: number }[]; // 🐜 the lead ant's path, newest first: the others walk exactly this
  safe?: number; // running from the fire: how far from it (px) is far enough to stop and look back
  aura?: boolean; // ✨ its item was retro'd (D-521)
  visit?: Keepsake; // 🗿 the keepsake it's walking / swimming over to, or looking at (D-787)
  clim?: { k: number; y0: number; dy: number; hold: number; x0: number; a0: number; n?: number }; // 🐒 a climb in strides: progress of this one, where it began, how far, a pause to look round
  drop?: { y0: number; how: 'fall' | 'leap' | 'hop' }; // 🐒 off a tree: lost its grip (a click), 🐆 jumped down, or the last hop of a climb down
  ring?: { mode: 'circle' | 'spin'; dir: 1 | -1; t: number; delay: number; r: number; ry: number; cx: number; cy: number; until: number; spinFor?: number }; // ✨ joining an aura event
}
export interface World {
  W: number;
  geo: Geo;
  floors: number[];
  bandTops: number[];
  pads: Pad[]; // left to right, in clumps
  trees: Tree[]; // left to right, every ~2000 px (D-575)
  agents: Agent[];
  fx: Fx[];
  time: number;
  worldH: number;
  /** 0 = day … 1 = night (the Pond sets it from the sky every frame): who sleeps, who wakes */
  night: number;
  /** the pointer, in world px (the Pond sets it); resting a moment = the curious come and look */
  cursor?: { x: number; y: number };
  lastC?: { x: number; y: number };
  still: number;
  shyUntil: number; // after a click nobody is curious for a bit
  /** today is a heavy day (the Pond sets it): every 🐋 shows as 🐳 until midnight */
  heavy?: boolean;
  /** 🫍 the orcas that are on a chase right now (set every tick): the whole water runs from them */
  orcas?: Agent[];
  /** 🪸 the corals (set every tick): other swimmers go round them */
  corals?: Agent[];
  /** 🗿 the keepsakes (the page owns them and their spots; the sim lets them breathe, turn, and be visited) */
  keeps?: Keepsake[];
  /** 🗿 a keepsake just thudded down from the sky: when (world time) and how hard */
  quake?: { t: number; amp: number };
  /** 🌳 the breeze: now, where it's heading, and for how long */
  wind?: number;
  windTo?: number;
  windT?: number;
  /** ✨ the aura event going on now: who glows, seconds in (D-522) */
  auraEv?: { who: Agent; t: number; dir: 1 | -1 }; // dir: the one way round for everyone, ✨ sparkles too
  /** 📣 the page hooks in here to report what happened (the sim itself never talks to the server; headless tests leave it unset) */
  report?: (fact: { type: 'scare'; emoji: string } | { type: 'bounce' } | { type: 'quake' }) => void;
}

export interface Item {
  key: string;
  emoji: string;
  tip: string;
  at: number;
  focusMin: number;
  grow?: number; // extra size: only the streak dragon grows (D-286)
  aura?: boolean; // ✨ (D-521)
}

// ---- 🗿 keepsakes (D-787, D-791…D-793) -----------------------------------------------------------------------------
/** One 🗿 in the world. The page places it (your drag, saved); the sim only breathes, turns and draws it. */
export interface Keepsake {
  n: number; // which one (the 1st is earned at 10 wins, the 2nd at 20…)
  x: number;
  y: number; // where its base stands (land: on the meadow · water: anywhere down to the sand)
  med: 'land' | 'water';
  size: number;
  turn: number; // -1…1: eases toward `face`, through edge-on, never a flip (D-793)
  face?: 1 | -1; // the side it has decided to look at
  pend?: { dir: 1 | -1; since: number }; // the cursor went to the other side at `since` (world time); it turns only if that lasts
  phase: number; // its own breathing beat, so two of them never breathe in step
  drag?: boolean; // in your hand right now: visitors give up on it
  sinkTo?: number; // dropped in the water: the sand it's sinking to (a stone doesn't float where you let go)
  vy?: number; // its sinking / falling speed (negative = still going up after a throw)
  vx?: number; // thrown: the sideways speed it keeps after you let go
  rest?: boolean; // it just came to rest after a throw / fall: the page saves the spot, then clears this
  rippleAt?: number; // world time of its last ring on the surface (going in, then its head going under, is one splash, not two)
}
/** how long the cursor must stay on its other side before it turns: a pointer moving about made it flip back and forth */
const KEEP_TURN_WAIT = 1;
/** sinking: picks up speed, then a steady fall, slowed by the water */
const KEEP_SINK_ACC = 140, KEEP_SINK_MAX = 90;
/** thrown upward underwater: how fast the water eats the throw (per second) */
const KEEP_WATER_DRAG = 2.2;
/** let go in the sky: it drops like a stone, then the meadow shakes for a moment */
const KEEP_FALL_G = 1600, KEEP_QUAKE_T = 0.7;
/** a thrown 🗿 sliding over the grass: px/s² of slowing down; and the fastest throw we take */
const KEEP_FRICTION = 3200; // grass, not ice: a hard flick slides it a hand or two, no more
export const KEEP_THROW_MAX = 1600;
export const KEEP_SIZE = 46;
/** top → bottom of where a keepsake's base may stand: the meadow, or the water from just under the surface to the sand */
export const keepBand = (w: World, med: Keepsake['med']): [number, number] =>
  med === 'land' ? [w.geo.sky + 20, w.geo.bank] : [w.geo.surface + KEEP_SIZE * 0.95, w.floors[0] - SAND + 4];
/** saved as a fraction down its band: the meadow and the water change height with the window */
export const keepY = (w: World, med: Keepsake['med'], f: number): number => {
  const [a, b] = keepBand(w, med);
  return a + clamp(f, 0, 1) * (b - a);
};
export const keepF = (w: World, med: Keepsake['med'], y: number): number => {
  const [a, b] = keepBand(w, med);
  return clamp((y - a) / Math.max(1, b - a), 0, 1);
};
/** below the meadow's edge = the water: the mud strip and the shallows count too, so nothing lands in between, it sinks */
export const keepMed = (w: World, y: number): Keepsake['med'] => (y > w.geo.bank ? 'water' : 'land');
/** a ring on the surface when the 🗿 breaks it: its base going in / coming out, or its head going under / coming up.
 *  y0 → y1 = where its base was and is; speed (px/s) sizes the ring, and a hard drop throws drops too */
export function keepSurface(w: World, k: Keepsake, y0: number, y1: number, speed: number): void {
  const s = w.geo.surface, head = s + KEEP_SIZE * 0.95;
  const cross = (at: number) => (y0 - at) * (y1 - at) < 0 || (y1 === at && y0 !== at);
  if (!cross(s) && !cross(head)) return;
  if (k.rippleAt !== undefined && w.time - k.rippleAt < 0.35) return;
  k.rippleAt = w.time;
  const r = 6 + Math.min(14, speed / 40);
  if (cross(s) && y1 > y0 && speed > 350) splash(w, k.x, Math.min(50, speed / 14)); // dropped in from high: a splash (it brings its own ring)
  else if (w.fx.length < 220) w.fx.push({ kind: 'ripple', x: k.x, y: s + 2, vx: 0, vy: 0, life: 0, max: rnd(1.1, 1.6), r });
}
/** depth: on the meadow by where it stands (animals walk in front and behind), in the water by its middle */
export const keepDepth = (k: Keepsake): number => (k.med === 'land' ? 3000 + k.y : 6000 + k.y - k.size * 0.5);

/** who goes to look: the meadow's walkers and the free swimmers (not the tree-dwellers, fliers, bugs or bottom crawlers) */
const KEEP_LAND = new Set<Beh>(['grazer', 'goat', 'heavy', 'walker', 'panda', 'dog', 'cat', 'pecker', 'peacock', 'hopper', 'darter', 'hedgehog', 'penguin', 'wader', 'slither']);
const KEEP_SWIM = new Set<Beh>(['fish', 'puffer', 'turtle', 'dolphin', 'seal', 'penguin', 'shark']);
/** a keepsake worth wandering over to: same world (land / water), not too far, not already mobbed */
function keepNear(w: World, a: Agent, med: Keepsake['med'], maxD: number): Keepsake | undefined {
  let best: Keepsake | undefined, bd = maxD;
  for (const k of w.keeps ?? []) {
    const d = Math.abs(k.x - a.x);
    if (k.med !== med || k.drag || d >= bd) continue;
    if (w.agents.filter((o) => o.visit === k).length >= 3) continue; // three at a time is a visit, more is a queue
    (bd = d), (best = k);
  }
  return best;
}

/** breathing + turning: every frame, on screen or not (it's cheap and it must never look frozen when you scroll to it) */
function keepTick(w: World, dt: number): void {
  for (const k of w.keeps ?? []) {
    const c = w.cursor;
    k.face ??= k.turn > 0 ? 1 : -1;
    const want: 1 | -1 = c && Math.abs(c.x - k.x) > k.size * 0.25 ? (c.x > k.x ? 1 : -1) : k.face; // right above it: keep looking where it looks
    // debounced: the cursor has to stay on the other side for KEEP_TURN_WAIT s; back sooner = the turn is called off
    if (want === k.face) k.pend = undefined;
    else if (!k.pend || k.pend.dir !== want) k.pend = { dir: want, since: w.time };
    else if (w.time - k.pend.since >= KEEP_TURN_WAIT) (k.face = want), (k.pend = undefined);
    k.turn += (k.face - k.turn) * Math.min(1, dt * 2.2); // slower than an animal's turn: a heavy head
    if (k.drag) continue;
    const wet = k.med === 'water';
    const moving = k.sinkTo !== undefined || !!k.vx;
    if (k.sinkTo !== undefined) {
      // air (let go in the sky, above the shallows, or thrown up): real gravity
      // water: picks up speed, then a slow steady fall; going up, thick water drags the throw out of it (gently, so a
      // good throw still rises); coming in fast from the air, the water brakes it over a moment, not in one frame
      const y0 = k.y, inWater = wet && k.y >= w.geo.surface;
      const up = inWater && (k.vy ?? 0) < 0 ? (k.vy ?? 0) * (1 - Math.min(1, dt * KEEP_WATER_DRAG)) : (k.vy ?? 0);
      if (!inWater) k.vy = up + KEEP_FALL_G * dt;
      else {
        k.vy = up + KEEP_SINK_ACC * dt;
        if (k.vy > KEEP_SINK_MAX) k.vy = KEEP_SINK_MAX + (k.vy - KEEP_SINK_MAX) * (1 - Math.min(1, dt * 6));
      }
      k.y += k.vy * dt;
      // thrown up from under the water: its head stops at the surface (a stone doesn't jump out); otherwise the top of the picture
      const top = keepBand(w, 'water')[0];
      const ceil = wet && y0 >= top ? top : k.size + 4;
      if (k.y < ceil) (k.y = ceil), (k.vy = Math.max(0, k.vy));
      if (wet) keepSurface(w, k, y0, k.y, Math.abs(k.vy || (y0 - k.y) / dt));
      if (k.y >= k.sinkTo) {
        const v = k.vy;
        (k.y = k.sinkTo), (k.sinkTo = undefined), (k.vy = 0); // a stone stops dead (down, at least: it may still slide)
        if (!wet && k.vx) k.vx *= 0.25; // a stone thuds into the grass: it hardly rolls on
        keepLanded(w, k, v);
      }
    }
    if (k.vx) {
      // the throw's sideways speed: the water slows it fast, the air hardly, the meadow by friction (it slides to a stop)
      k.x += k.vx * dt;
      if (wet && k.y >= w.geo.surface) k.vx *= 1 - Math.min(1, dt * 1.8);
      else if (k.sinkTo !== undefined) k.vx *= 1 - Math.min(1, dt * 0.25);
      else k.vx -= Math.sign(k.vx) * Math.min(Math.abs(k.vx), KEEP_FRICTION * dt);
      const lo = k.size * 0.5, hi = w.W - k.size * 0.5;
      if (k.x < lo || k.x > hi) (k.x = clamp(k.x, lo, hi)), (k.vx = -k.vx * 0.35), w.report?.({ type: 'bounce' }); // the pond's edge: a dull bounce
      if (Math.abs(k.vx) < 3 && (wet || k.sinkTo === undefined)) k.vx = 0;
    }
    if (moving && k.sinkTo === undefined && !k.vx) k.rest = true; // still: time to save where it ended up
  }
}

/** 🗿 held in your hand and pushed into the sand: the same cloud as a drop (more for a hard slam); dragged along it, small puffs */
export function keepScrape(w: World, k: Keepsake, down: number, side: number, hit: boolean): void {
  const s = k.size;
  if (hit) {
    const hard = Math.min(1, down / 900);
    for (let i = 0; i < Math.round(8 + 10 * hard); i++) w.fx.push({ kind: 'silt', x: k.x + rnd(-0.5, 0.5) * s, y: k.y - rnd(1, 5), vx: rnd(-40, 40) * (0.7 + 0.8 * hard), vy: -rnd(4, 12) * (0.7 + 0.6 * hard), life: 0, max: rnd(1.6, 2.8), r: rnd(5, 9) });
    return;
  }
  if (Math.abs(side) > 40 && R() < Math.min(0.8, Math.abs(side) / 1200)) {
    const dir = Math.sign(side);
    w.fx.push({ kind: 'silt', x: k.x - dir * s * rnd(0.2, 0.45), y: k.y - rnd(1, 4), vx: -dir * rnd(5, 25), vy: -rnd(2, 8), life: 0, max: rnd(1.2, 2.2), r: rnd(4, 7) }); // pushed up behind it
  }
}

/** 🗿 the landing: a sand cloud on the bottom; on the meadow a thud: dust, clods, a small shake, and the close ones jump */
function keepLanded(w: World, k: Keepsake, v: number): void {
  const s = k.size;
  if (k.med === 'water') {
    // the same low, even cloud as the dust on the meadow (all along the base, the middle too), just sand-coloured and slower
    for (let i = 0; i < 12; i++) w.fx.push({ kind: 'silt', x: k.x + rnd(-0.5, 0.5) * s, y: k.y - rnd(1, 5), vx: rnd(-40, 40), vy: -rnd(4, 12), life: 0, max: rnd(1.6, 2.8), r: rnd(5, 9) });
    return;
  }
  const hard = Math.min(1, v / 900); // a drop from high up lands harder
  for (let i = 0; i < 4 + Math.round(6 * hard); i++) w.fx.push({ kind: 'dust', x: k.x + rnd(-0.5, 0.5) * s, y: k.y - rnd(1, 5), vx: rnd(-40, 40) * (0.5 + hard), vy: -rnd(4, 14), life: 0, max: rnd(1.2, 2.2), r: rnd(5, 9) });
  for (let i = 0; i < Math.round(8 * hard); i++) w.fx.push({ kind: 'dirt', x: k.x + rnd(-0.3, 0.3) * s, y: k.y - 2, vx: rnd(-90, 90), vy: -rnd(60, 150), life: 0, max: 1.5, r: rnd(1.1, 2.3), floor: k.y + rnd(-3, 4) });
  if (hard < 0.25) return; // set down gently: no quake
  w.quake = { t: w.time, amp: 1.2 + 2.3 * hard }; // subtle: a few px, gone in under a second
  for (const t of w.trees) shakeTree(t, 0.5 + 0.7 * hard, Math.round(rnd(5, 10) + 18 * hard)); // the ground shook: every tree drops leaves
  w.report?.({ type: 'quake' });
  const n = w.fx.length;
  scare(w, k.x, k.y - s * 0.3); // the close ones jump, each its own way (scare's code, not a copy)
  w.fx = w.fx.filter((f, i) => i < n || f.kind !== 'click'); // ...minus the 👆 rings a click leaves: nobody clicked
}

/** the shake, as a page offset (px): a fast tremble that dies out */
export function quakeAt(w: World): [number, number] {
  const q = w.quake;
  if (!q) return [0, 0];
  const t = w.time - q.t;
  if (t > KEEP_QUAKE_T) return (w.quake = undefined), [0, 0];
  const a = q.amp * Math.pow(1 - t / KEEP_QUAKE_T, 2);
  return [Math.sin(t * 71) * a, Math.sin(t * 53 + 1.7) * a * 0.6];
}

export function drawKeep(ctx: CanvasRenderingContext2D, w: World, k: Keepsake, dpr: number, sprite: SpriteFn): void {
  const t = w.time + k.phase;
  const wet = k.med === 'water';
  // the idle loop (D-793): a slow breath (squash + stretch about its base) and a sway; underwater the current sways it more
  const br = Math.sin(t * (wet ? 0.9 : 1.25));
  const sy = 1 + br * 0.035, sx = 1 - br * 0.028;
  let ang = Math.sin(t * (wet ? 0.55 : 0.7) + 1.3) * (wet ? 0.06 : 0.035);
  if (k.drag) ang += Math.sin(w.time * 7) * 0.06; // dangling from your hand
  const s = sprite('🗿', k.size, dpr);
  const sw = s.width / dpr;
  if (!wet && !k.drag) {
    // falling: the shadow waits on the ground and grows darker as it comes down
    const gy = k.sinkTo ?? k.y, near = Math.max(0.25, 1 - (gy - k.y) / 400);
    ctx.fillStyle = `rgba(0,0,0,${(0.22 * near).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(k.x, gy + 1, k.size * 0.36 * sx * near, k.size * 0.09 * near, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const thin = Math.max(0.14, Math.abs(k.turn)); // the turn swings through edge-on, like the animals
  const flip = k.turn > 0; // the emoji looks left: looking right = mirrored
  ctx.save();
  ctx.globalAlpha = wet ? 0.88 : 1;
  ctx.translate(k.x, k.y);
  ctx.rotate(ang);
  ctx.scale((flip ? -1 : 1) * thin * sx, sy);
  ctx.drawImage(s, -sw / 2, -sw / 2 - k.size * 0.47, sw, sw); // its base on (x, y): the breath and the sway pivot there
  ctx.restore();
}

/** Pond width for n creatures (D-572): 1000 px holds ~100; every 50 more add 500 px. Wider screens just use their width. */
export const pondWidth = (n: number, viewW: number) => Math.max(viewW, n <= 100 ? 1000 : 1000 + Math.ceil((n - 100) / 50) * 500);

/** 🌊 the surface at x (px below the flat line): a long slow swell + a short chop. Everything afloat rides it. */
export const waveAt = (w: World, x: number) => Math.sin(x / 61 - w.time * 0.9) * 1.1 + Math.sin(x / 23 + w.time * 1.7) * 0.45;
/** where a pad's top is right now */
export const padY = (w: World, p: Pad) => w.geo.surface + 1 + waveAt(w, p.x) + p.dip;
/** the pad a 🐸 can reach from x: the nearest one, or a random one within a leap (never across the pond) */
const padNear = (w: World, x: number, leap = 0): number => {
  if (leap) {
    const ok = w.pads.map((p, i) => i).filter((i) => Math.abs(w.pads[i].x - x) > 12 && Math.abs(w.pads[i].x - x) < leap);
    return ok.length ? pick(ok) : -1;
  }
  return w.pads.reduce((bi, p, i) => (Math.abs(p.x - x) < Math.abs(w.pads[bi].x - x) ? i : bi), 0);
};
/** an x near `x` with no lily pad within `room` (a 🐃 doesn't wallow in the middle of a clump) */
const clearOfPads = (w: World, x: number, room: number): number => {
  for (let d = 0; d < 400; d += 20) for (const c of [x + d, x - d]) if (c > room && c < w.W - room && w.pads.every((p) => Math.abs(p.x0 - c) > p.r + room)) return c;
  return x;
};
function stepPads(w: World, dt: number): void {
  for (const p of w.pads) {
    p.x = p.x0 + Math.sin(w.time * 0.05 + p.phase) * 6; // the breeze tugs it about its stem
    p.dipV += (-55 * p.dip - 4.5 * p.dipV) * dt; // a springy little bob after a landing
    p.dip += p.dipV * dt;
  }
}

/** An old tree by the water: tall, five big branches, room for a crowd (sitters on top, hangers underneath). */
function makeTree(x: number, g: Geo): Tree {
  const base = g.bank - 6; // its roots near the water: it stands in front of most of the meadow
  const top = 2;
  const H = base - top;
  const reach = [160, -150, 140, -125, 105];
  const branches = [0.16, 0.3, 0.44, 0.58, 0.7].map((f, i) => ({ y: Math.round(top + H * f), x1: x + reach[i] }));
  const perches: Perch[] = [];
  const t: Tree = { x, base, top, branches, perches, seed: R() * 1000, wind: 0.4, shake: 0, shed: 0 };
  branches.forEach((b, br) => {
    const n = 4;
    for (let i = 1; i <= n; i++) {
      const px = x + ((b.x1 - x) * i) / (n + 0.3);
      perches.push({ treeX: x, x: px, y: branchY(t, b, px) - 4, kind: 'sit', br }); // on top of the wood, not floating over it
      if (i < n) { const hx = px + (b.x1 > x ? 10 : -10); perches.push({ treeX: x, x: hx, y: branchY(t, b, hx) + 4, kind: 'hang', br }); }
    }
  });
  for (const f of [0.82, 0.62, 0.42]) perches.push({ treeX: x, x: x + (f > 0.6 ? 4 : -4), y: Math.round(top + H * f), kind: 'trunk' });
  return t;
}

// the shapes drawTree paints, so a climber's hands are on the bark, not in the air next to it
/** half the trunk's width at height y: 22 px at the roots, 8 under the crown */
function trunkHalf(t: Tree, y: number): number {
  const y0 = t.base + 4, y1 = t.top + 14;
  const v = clamp((y0 - y) / (y0 - y1), 0, 1);
  return (1 - v) ** 2 * 22 + 2 * v * (1 - v) * 11 + v * v * 8;
}
/** the middle of a branch's wood at x (it leaves the trunk low and curves up to its tip; ±1 px of sway left out) */
function branchY(t: Tree, b: Tree['branches'][number], x: number): number {
  const u = clamp((x - t.x) / (b.x1 - t.x), 0, 1);
  return (1 - u) ** 2 * (b.y + 12) + 2 * u * (1 - u) * (b.y - 2) + u * u * (b.y - 6);
}

/** 🌳 the leaf clumps drawTree paints: the crown, then one at each branch tip (index = branch + 1) */
function clumps(t: Tree): [number, number, number][] {
  return [[t.x, t.top + 10, 52], ...t.branches.map((b) => [b.x1, b.y - 12, 38] as [number, number, number])];
}
/**
 * 🌳 how far part of a crown is pushed right now: the lean of the breeze, a slow sway and a quicker flutter (both grow
 * with the wind, each clump on its own beat), and the tremble of a shake. u: 0 at the trunk … 1 at a branch tip.
 */
export function swayAt(t: Tree, i: number, u: number, time: number): [number, number] {
  const own = ((t.seed * (i + 3) * 0.618) % 1) * 0.6; // its own pace
  const sway = Math.sin(time * (0.7 + own) + i * 1.9 + t.seed) * (0.5 + t.wind * 1.3) + Math.sin(time * (2.1 + own * 2) + i * 2.7) * t.wind * 0.45;
  const tremble = t.shake * Math.sin(time * (15 + i * 1.7) + i) * 3.5;
  return [(t.wind * 1.6 + sway + tremble) * u, (Math.abs(sway) * 0.12 + tremble * 0.3) * u];
}
const LEAF_TINTS = ['#3a6b37', '#447a3e', '#5a8a3c', '#2f5a2f', '#c9a43a', '#b8752e', '#9a6a2e', '#d4b24c'];
/** 🍂 one leaf lets go: from anywhere in a clump (or near your click), its own colour, size, swing and spin */
function leafOff(w: World, t: Tree, knocked: boolean): void {
  if (w.fx.length > 450) return;
  const cl = clumps(t);
  const n = t.near;
  const c = n ? [...cl].sort((a, b) => Math.hypot(a[0] - n.x, a[1] - n.y) - Math.hypot(b[0] - n.x, b[1] - n.y))[Math.floor(R() * R() * 3)] : cl[Math.floor(R() * cl.length)];
  const a = R() * Math.PI * 2, rr = Math.sqrt(R());
  w.fx.push({
    kind: 'leaf', x: c[0] + Math.cos(a) * c[2] * 0.7 * rr, y: c[1] + Math.sin(a) * c[2] * 0.4 * rr,
    vx: knocked ? rnd(-30, 30) : 0, vy: knocked ? rnd(10, 45) : rnd(0, 8), life: 0, max: 90, r: rnd(3.6, 6), seed: R() * 1000,
    floor: t.base + rnd(-18, 6), tint: R() < 0.55 ? Math.floor(R() * 4) : 4 + Math.floor(R() * 4), // half still green, half turned
  });
}
/** 🌳 the breeze (it wanders, now and then a gust: never the same twice), shakes dying out, and leaves letting go */
function stepTrees(w: World, dt: number): void {
  w.windT = (w.windT ?? 0) - dt;
  if (w.windT <= 0) {
    const gust = R() < 0.25;
    (w.windTo = gust ? rnd(1.3, 2.4) : rnd(0.15, 0.9)), (w.windT = gust ? rnd(2, 5) : rnd(5, 14));
  }
  w.wind = (w.wind ?? 0.4) + ((w.windTo ?? 0.4) - (w.wind ?? 0.4)) * Math.min(1, dt * 0.6);
  for (const t of w.trees) {
    t.wind += (w.wind - t.wind) * Math.min(1, dt * (0.3 + 0.3 * ((t.seed % 1) + 0)));  // each crown answers the gust at its own pace
    t.shake *= Math.exp(-dt * 2.2);
    if (R() < dt * (0.04 + 0.22 * t.wind * t.wind)) leafOff(w, t, false); // a gust strips more
    if (t.shed > 0 && R() < dt * 14) (leafOff(w, t, true), t.shed--); // knocked loose: they come off over a moment, not all at once
    if (t.shed <= 0) t.near = undefined;
  }
}
/** 👆 did the click land on this tree: its leaves, a branch or the trunk */
function onTree(t: Tree, x: number, y: number): boolean {
  if (clumps(t).some(([cx, cy, r]) => ((x - cx) / r) ** 2 + ((y - cy) / (r * 0.75)) ** 2 < 1)) return true;
  if (y > t.top && y < t.base && Math.abs(x - t.x) < trunkHalf(t, y) + 3) return true;
  return t.branches.some((b) => (x - t.x) * (b.x1 - t.x) > 0 && Math.abs(x - t.x) < Math.abs(b.x1 - t.x) && Math.abs(y - branchY(t, b, x)) < 7);
}
/** 🌳 a shake: it trembles and drops leaves (a click: a few, near it · a quake: plenty, from all over) */
function shakeTree(t: Tree, hard: number, leaves: number, near?: { x: number; y: number }): void {
  t.shake = Math.max(t.shake, hard);
  t.shed += leaves;
  t.near = near;
}

/** The nearest free perch of the given kind, trying the closest 🌳 first */
function freePerch(w: World, x: number, kinds: Perch['kind'][]): Perch | undefined {
  for (const t of [...w.trees].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))) {
    const p = t.perches.find((q) => !q.by && kinds.includes(q.kind));
    if (p) return p;
  }
  return undefined;
}

/** Bugs this small vanish next to a bear: drawn 20% bigger (D-460) */
const SMALL_BUGS = new Set(['🐜', '🐛', '🐝', '🐞', '🦋', '🦗']);

/**
 * Everyone lives in one wide pond (D-572, D-574): no deep end, no far meadow. Placed at random across the whole width
 * on every build (a visit or a resize), free to roam all of it.
 */
export function buildWorld(items: Item[], W: number, viewGeo: Geo, homeH: number): World {
  const g = viewGeo;
  const trees: Tree[] = [];
  for (let x = Math.max(130, Math.round(Math.min(W, 1400) * 0.1) + 60); x < W - 80; x += 2000) trees.push(makeTree(x, g)); // 🌳 one more every ~2000 px (D-575)
  // 🪷 lily pads grow in clumps of 1–4, odd sizes, with open water between (clear of the reeds at both ends)
  const pads: Pad[] = [];
  for (let cx = rnd(90, 240); cx < W - 90; cx += rnd(240, 520)) {
    let x = cx;
    for (let n = 1 + Math.floor(R() * 4), i = 0; i < n && x < W - 70; i++) {
      const r = rnd(14, 27);
      if (i) x += r + rnd(4, 22);
      pads.push({ x0: x, x, r, turn: rnd(0, 6.28), phase: rnd(0, 6.28), dip: 0, dipV: 0, flower: R() < 0.2 });
      x += r;
    }
  }
  if (!pads.length) pads.push({ x0: W / 2, x: W / 2, r: 22, turn: 1, phase: 0, dip: 0, dipV: 0, flower: false });
  const agents = items.map((it) => {
    const sp = SPECIES[it.emoji] ?? FALLBACK;
    // every creature at its natural size (D-286): focus time doesn't make it bigger; the 🐉 grows with the streak, a 🪸 rolled its own size
    const a = spawn(it.key, it.emoji, sp, sizeOf(sp.cm) * (it.grow ?? 1) * (SMALL_BUGS.has(it.emoji) ? 1.2 : 1), it.tip, false, 0);
    if (it.aura) a.aura = true;
    return a;
  });
  const floors = [g.surface + homeH];
  const w: World = { W, geo: g, floors, bandTops: [g.surface], pads, trees, agents, fx: [], time: 0, worldH: floors[0] + 24, night: 0, still: 0, shyUntil: 0 };
  for (const a of agents) place(w, a);
  // 🐜 ants start out already in their line, behind the first one (antStep keeps them in it)
  const ants = agents.filter((a) => a.emoji === '🐜').sort((p, q) => (p.key < q.key ? -1 : 1));
  if (ants.length) {
    const [lead] = ants;
    ants.forEach((a, i) => {
      (a.x = clamp(lead.x - lead.face * i * a.size * 1.15, a.size, W - a.size)), (a.gy = lead.gy), (a.y = feetY(a)), (a.face = lead.face), (a.turn = lead.face);
    });
    lead.trail = ants.map((a) => ({ x: a.x, gy: a.gy }));
  }
  return w;
}

function spawn(key: string, emoji: string, sp: Sp, size: number, tip: string, far: boolean, band: number): Agent {
  const face = R() < 0.5 ? 1 : -1;
  return {
    key, emoji, sp, size, tip, far, band,
    x: 0, y: 0, vx: 0, vy: 0, ang: 0, face, sx: 1, sy: 1, scale: far ? 0.6 : 1, alpha: far ? 0.82 : 1,
    med: 'land', st: 'idle', t: rnd(0.2, 3), tx: 0, ty: 0, gy: 0, phase: rnd(0, 6.28),
    huntCd: rnd(15, 70), fleeT: 0, inflate: 0, gap: 0, landY: 0, pad: 0, tilt: 0, spin: 0, flapT: 0, depth: 0,
    turn: face, quirk: R(),
  };
}

// ---- 🌗 the day's rhythm ------------------------------------------------------------------------------------------
/** Up at night. On the ground they just skip the night's sleep; 🦉 🦇 also roost in the tree by day. */
const NOCTURNAL = new Set(['🦉', '🦇', '🦊', '🦝', '🐺', '🦔', '🐸', '🦗', '🐈', '🐁', '🐹', '🐀', '🦡', '🦨']);
/** Sleepy right now: the day animals at night, the 🦉 and 🦇 by day. (Swimmers never fully stop, they just slow down.) */
const drowsy = (w: World, a: Agent): boolean => (a.sp.beh === 'owl' || a.sp.beh === 'bat' ? w.night < 0.35 : !NOCTURNAL.has(a.emoji) && w.night > 0.65);
const asleep = (w: World, a: Agent): boolean => !(a.fleeT > 0) && (a.st === 'sleep' || (a.med === 'tree' && drowsy(w, a)));
/** The pointer has rested a moment near this one (and nobody clicked just now): worth a look. */
const curious = (w: World, a: Agent, range: number): { x: number; y: number } | undefined =>
  w.cursor && w.still > 1 && w.time > w.shyUntil && !a.hunt && !(a.fleeT > 0) && Math.hypot(w.cursor.x - a.x, w.cursor.y - a.y) < range ? w.cursor : undefined;

// ---- zones ------------------------------------------------------------------------------------------------------
const waterTop = (w: World, a: Agent) => (a.band === 0 ? w.geo.surface + 8 + a.size * 0.3 : w.bandTops[a.band] + 14 + a.size / 2);
const floorY = (w: World, a: Agent) => w.floors[a.band] - SAND;
const waterBottom = (w: World, a: Agent) => floorY(w, a) - a.size * 0.45;
const landLo = (w: World, a: Agent) => (a.far ? w.geo.sky + 8 : w.geo.sky + 20);
const landHi = (w: World, a: Agent) => (a.far ? w.geo.sky + 30 : w.geo.bank);
const airHi = (w: World, a: Agent) => (a.far ? 6 : 10) + a.size * a.scale * 0.5;
const airLo = (w: World, a: Agent) => (a.far ? w.geo.sky - 4 : a.sp.beh === 'dragon' ? w.geo.sky + 10 : w.geo.surface - 30); // big fliers keep to the sky
const feetY = (a: Agent) => a.gy - a.size * a.scale * 0.42;

function place(w: World, a: Agent): void {
  const { W } = w;
  const b = a.sp.beh;
  a.x = rnd(a.size, W - a.size);
  const inWater = () => {
    a.med = 'water';
    a.y = rnd(waterTop(w, a), waterBottom(w, a));
  };
  const onLandAt = (gy?: number) => {
    a.med = 'land';
    a.gy = gy ?? rnd(landLo(w, a), landHi(w, a));
    a.y = feetY(a);
  };
  const perch = (kinds: Perch['kind'][]) => {
    const p = freePerch(w, a.x, kinds);
    if (!p || a.far) return false;
    p.by = a;
    a.perch = p;
    a.med = 'tree';
    a.t = expT(25); // settled in for a while
    a.x = p.x;
    a.y = p.kind === 'hang' ? p.y + a.size * 0.45 : p.kind === 'trunk' ? p.y : p.y - a.size * 0.42;
    return true;
  };
  switch (b) {
    case 'coral':
      a.med = 'floor';
      a.y = floorY(w, a) - a.size * 0.4;
      break;
    case 'crab': case 'lobster': case 'snail':
      a.med = 'floor';
      a.y = floorY(w, a) - a.size * 0.38;
      break;
    case 'fish': case 'puffer': case 'shrimp': case 'jelly': case 'shark': case 'whale': case 'dolphin': case 'jet': case 'turtle': case 'hippo':
      inWater();
      if (b === 'shrimp') a.y = waterBottom(w, a) - rnd(0, 30);
      if (b === 'hippo' && a.band === 0) (a.med = 'surface'), (a.y = w.geo.surface + a.size * 0.3);
      break;
    case 'seal': case 'penguin':
      if (a.band > 0 || R() < 0.5) inWater();
      else onLandAt(rnd(w.geo.bank - 14, w.geo.bank));
      break;
    case 'otter': case 'croc':
      if (a.band > 0) inWater();
      else (a.med = 'surface'), (a.y = w.geo.surface + a.size * (b === 'croc' ? 0.22 : 0.05));
      break;
    case 'frog':
      if (a.band > 0) inWater();
      else (a.med = 'surface'), (a.pad = Math.floor(R() * w.pads.length)), (a.x = w.pads[a.pad].x), (a.y = padY(w, w.pads[a.pad]) - a.size * 0.32), (a.st = 'pad');
      break;
    case 'duck': case 'duckling':
      if (a.far) onLandAt();
      else (a.med = 'surface'), (a.y = w.geo.surface - a.size * 0.22);
      break;
    case 'wader':
      onLandAt(a.far ? undefined : rnd(w.geo.bank - 8, w.geo.bank));
      break;
    case 'sloth':
      if (!perch(['hang'])) onLandAt();
      break;
    case 'koala':
      if (!perch(['trunk', 'sit'])) onLandAt();
      break;
    case 'climber':
      if (R() < 0.5 && perch(['sit'])) break;
      onLandAt();
      break;
    case 'owl':
      if (!perch(['sit'])) (a.med = 'air'), (a.y = rnd(airHi(w, a), airLo(w, a)));
      break;
    case 'bat':
      if (R() < 0.6 && perch(['hang'])) break;
      (a.med = 'air'), (a.y = rnd(airHi(w, a), airLo(w, a)));
      break;
    case 'bird':
      if (R() < 0.35 && perch(['sit'])) break;
      (a.med = 'air'), (a.y = rnd(airHi(w, a), airLo(w, a)));
      break;
    case 'butterfly': case 'bee': case 'dragon':
      (a.med = 'air'), (a.y = rnd(airHi(w, a), airLo(w, a)));
      break;
    default:
      onLandAt();
  }
  a.tx = a.x;
  a.ty = a.y;
}

/** Counters for the test harness (and the curious): what actually happened. */
export const pondStats = { hunts: 0, misses: 0, splashes: 0, leaps: 0, perches: 0, takeoffs: 0 };

// ---- effects ----------------------------------------------------------------------------------------------------
function splash(w: World, x: number, power: number): void {
  pondStats.splashes++;
  const y = w.geo.surface;
  for (let i = 0; i < Math.min(14, 4 + power / 12); i++)
    w.fx.push({ kind: 'drop', x: x + rnd(-6, 6), y, vx: rnd(-1, 1) * (30 + power), vy: -rnd(60, 120 + power * 2), life: 0, max: rnd(0.5, 0.9), r: rnd(1.2, 2.6) });
  w.fx.push({ kind: 'ripple', x, y: y + 2, vx: 0, vy: 0, life: 0, max: rnd(1.1, 1.6), r: 6 + power / 6 });
}
function ripple(w: World, x: number, r = 4): void {
  if (w.fx.length < 220) w.fx.push({ kind: 'ripple', x, y: w.geo.surface + 2, vx: 0, vy: 0, life: 0, max: rnd(0.9, 1.4), r });
}
function spout(w: World, x: number): void {
  for (let i = 0; i < 16; i++) w.fx.push({ kind: 'spout', x: x + rnd(-3, 3), y: w.geo.surface - 4, vx: rnd(-18, 18), vy: -rnd(110, 190), life: 0, max: rnd(0.8, 1.3), r: rnd(1.4, 3) });
}

// ---- steering ---------------------------------------------------------------------------------------------------
function steer(a: Agent, dvx: number, dvy: number, k: number, dt: number): void {
  const f = Math.min(1, k * dt);
  a.vx += (dvx - a.vx) * f;
  a.vy += (dvy - a.vy) * f;
}
function toward(a: Agent, tx: number, ty: number, speed: number): [number, number] {
  const dx = tx - a.x, dy = ty - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const slow = clamp(d / (a.size * 1.5 + 10), 0.15, 1); // ease in on arrival
  return [(dx / d) * speed * slow, (dy / d) * speed * slow];
}
function setFace(a: Agent, vx: number, eps = 2): void {
  if (vx > eps) a.face = 1;
  else if (vx < -eps) a.face = -1;
}

/** Same-group neighbours: keep a little apart, swim/walk the same way, drift toward the middle. */
function flock(w: World, a: Agent, radius: number, out: [number, number]): number {
  if (!a.sp.group) return 0;
  let n = 0, cx = 0, cy = 0, ax = 0, ay = 0, sx = 0, sy = 0;
  for (const o of w.agents) {
    if (o === a || o.sp.group !== a.sp.group || o.med !== a.med || o.band !== a.band || o.far !== a.far) continue;
    const dx = o.x - a.x, dy = (a.med === 'land' ? o.gy - a.gy : o.y - a.y);
    const d = Math.hypot(dx, dy);
    if (d > radius) continue;
    n++;
    cx += dx;
    cy += dy;
    ax += o.vx;
    ay += o.vy;
    const near = (a.size + o.size) * 0.6;
    if (d < near && d > 0) (sx -= (dx / d) * (near - d)), (sy -= (dy / d) * (near - d));
  }
  if (!n) return 0;
  out[0] = (cx / n) * 0.35 + (ax / n - a.vx) * 0.5 + sx * 2.2;
  out[1] = (cy / n) * 0.35 + (ay / n - a.vy) * 0.5 + sy * 2.2;
  return n;
}

// ---- hunts: chase, never catch ------------------------------------------------------------------------------------
const huntable = (h: Agent, p: Agent, w: World): boolean => {
  if (p.far || h.far || p === h || !has(h.sp.hunts, p.sp.tags)) return false;
  const hb = h.sp.beh;
  if (h.emoji === '🐻' || h.emoji === '🐻‍❄️' || h.emoji === '🦝') return (p.med === 'water' || p.med === 'surface') && p.band === 0 && p.y < w.geo.surface + 140; // fishing from the shore
  if (hb === 'owl') return p.med === 'land';
  if (WATERY.includes(hb)) return (h.med === 'water' || h.med === 'surface' || h.med === 'floor') && (p.med === 'water' || p.med === 'floor' || p.med === 'surface') && p.band === h.band;
  if (h.emoji === '🦅') return p.med === 'land' || ((p.med === 'water' || p.med === 'surface') && p.band === 0 && p.y < w.geo.surface + 50);
  if (hb === 'bird' || hb === 'bat') return p.med === 'air' || p.med === 'land';
  return p.med === 'land' && h.med === 'land';
};

function maybeHunt(w: World, a: Agent, dt: number): void {
  if (!a.sp.hunts || a.far || (!a.hunt && asleep(w, a))) return;
  if (a.hunt) {
    const p = a.hunt.target;
    if (!p || w.time > a.hunt.until || p.far || p.med === 'tree' || (p.st === 'lurk' && p.behind)) endHunt(a); // (gone up a tree, or into the coral: not worth it)
    return;
  }
  a.huntCd -= dt;
  if (a.huntCd > 0 || R() > dt / 18) return;
  let best: Agent | undefined;
  let bd = Infinity;
  for (const p of w.agents) {
    if (!huntable(a, p, w)) continue;
    const d = Math.hypot(p.x - a.x, p.y - a.y);
    if (d < bd) (bd = d), (best = p);
  }
  if (!best) {
    a.huntCd = rnd(20, 50);
    return;
  }
  a.hunt = { tags: a.sp.hunts, until: w.time + rnd(6, 13), target: best, stage: 'chase' };
  pondStats.hunts++;
}
function endHunt(a: Agent): void {
  a.hunt = undefined;
  a.huntCd = rnd(45, 130);
  a.st = 'rest';
  a.t = rnd(2, 5);
}
/** Too close: the prey slips away (burst + a scare), the hunter fumbles. Nobody gets eaten in this pond. */
function miss(w: World, h: Agent, p: Agent): void {
  pondStats.misses++;
  p.fear = h;
  p.fleeT = 2;
  const dx = p.x - h.x || rnd(-1, 1), dy = p.y - h.y || rnd(-1, 1);
  const d = Math.hypot(dx, dy) || 1;
  const kick = pxs(p.sp.burst) * 1.4;
  p.vx += (dx / d) * kick;
  if (p.med !== 'land' && p.med !== 'floor') p.vy += (dy / d) * kick;
  if (p.sp.beh === 'puffer') p.inflate = 3;
  h.vx *= 0.3;
  h.vy *= 0.3;
  endHunt(h);
}

/** Prey look around: anything hunting their kind and close → run. */
function fear(w: World, a: Agent, hunters: Agent[]): void {
  if (a.far) return;
  // 🫍 an orca on the chase: everything in that water clears out, whatever it is hunting (sharks and whales too —
  // they really do). Not its own pod, not the 🪼 (no brain), not a 🐸 sitting dry on its pad.
  if (w.orcas?.length && a.emoji !== '🫍' && a.sp.beh !== 'jelly' && (a.med === 'water' || a.med === 'floor' || (a.med === 'surface' && a.sp.beh !== 'frog'))) {
    for (const h of w.orcas) {
      if (h.band !== a.band || Math.hypot(h.x - a.x, h.y - a.y) > 340 + h.size) continue;
      if (a.fear !== h) {
        if (a.hunt) endHunt(a); // nobody keeps hunting with an orca around
        a.t = a.sp.beh === 'jet' ? 0 : a.med === 'floor' ? Math.min(a.t, 0.05) : a.t; // 🐙 / 🦑 jet off now, 🦀 stops lazing
      }
      a.fear = h;
      a.fleeT = Math.max(a.fleeT, 1.4);
      if (a.sp.beh === 'puffer') a.inflate = 3;
      return;
    }
  }
  if (!a.sp.tags) return;
  for (const h of hunters) {
    if (!h.hunt || !has(h.hunt.tags, a.sp.tags)) continue; // that hunt may have just ended this frame
    const d = Math.hypot(h.x - a.x, (h.med === 'land' ? h.gy : h.y) - (a.med === 'land' ? a.gy : a.y));
    if (d < 120 + h.size * 1.4) {
      a.fear = h;
      a.fleeT = Math.max(a.fleeT, 1.4);
      if (a.sp.beh === 'puffer') a.inflate = 3;
    }
  }
}
function fleeVec(a: Agent): [number, number] {
  const h = a.fear!;
  const dx = a.x - h.x || rnd(-1, 1), dy = (a.med === 'land' ? a.gy - h.gy : a.y - h.y) || rnd(-1, 1);
  const d = Math.hypot(dx, dy) || 1;
  const s = pxs(a.sp.burst) * (a.far ? 0.6 : 1);
  return [(dx / d) * s + rnd(-8, 8), (dy / d) * s + rnd(-8, 8)];
}

// ---- the movers -----------------------------------------------------------------------------------------------------
const tmp: [number, number] = [0, 0];

function water(w: World, a: Agent, dt: number): void {
  const b = a.sp.beh;
  const top = waterTop(w, a), bottom = waterBottom(w, a);
  const deep = a.band > 0 ? 0.55 : 1;
  a.t -= dt;
  // 🫍 the ones that can leave the water do: 🦭 🐧 🦫 race for the bank and haul out, 🐸 goes up to a pad
  const orcaFear = a.fleeT > 0 && a.fear?.emoji === '🫍';
  const getOut = orcaFear && a.band === 0 && (b === 'seal' || b === 'penguin' || b === 'frog');
  if (getOut && a.st !== 'home' && a.st !== 'up') {
    a.st = b === 'frog' ? 'up' : 'home';
    a.tx = b === 'frog' ? w.pads[padNear(w, a.x)].x : clamp(a.x + (Math.sign(a.x - a.fear!.x) || 1) * 90, a.size, w.W - a.size);
    a.ty = top - 30;
    a.t = 6;
  }
  // where to: depth taste per species
  const surfacing = a.st === 'breach' || a.st === 'blow' || a.st === 'air' || a.st === 'home' || a.st === 'up'; // heading up on purpose: don't wander off
  const reefy = a.emoji === '🐠';
  const atReef = reefy && !!a.reef && (a.st === 'reef' || a.st === 'lurk'); // (arriving there isn't "arrived, pick a new spot")
  const atKeep = !!a.visit && (a.st === 'keep' || a.st === 'eye'); // 🗿 the same: circling it never "arrives"
  if (a.visit?.drag && atKeep) (a.visit = undefined), (a.st = 'cruise'), (a.t = Math.min(a.t, rnd(0.3, 1.4))); // you picked it up: off they go, each on its own beat
  if (a.t <= 0 || (!surfacing && !atReef && !atKeep && !a.ring && Math.hypot(a.tx - a.x, a.ty - a.y) < a.size)) { // (✨ circling: its target moves on round, it never arrives)
    const pref = b === 'shrimp' ? [bottom - 40, bottom] : b === 'dolphin' ? [top, top + (bottom - top) * 0.5] : b === 'whale' ? [top + 10, bottom] : b === 'turtle' ? [top, bottom] : [top, bottom];
    a.tx = rnd(a.size, w.W - a.size);
    a.ty = rnd(Math.max(top, pref[0]), Math.min(bottom, pref[1]));
    a.t = expT(b === 'whale' ? 14 : b === 'shark' ? 9 : 5);
    a.st = R() < (b === 'fish' ? 0.12 : 0.05) ? 'dart' : 'cruise';
    if (a.st === 'dart') a.t = rnd(0.4, 1.1);
    a.reef = undefined;
    // 🐠 a reef fish: now and then the next place to go is a 🪸 (it swims there like anywhere else, then hangs about)
    if (reefy && a.st === 'cruise' && R() < 0.12) {
      const c = coralNear(w, a, 700);
      if (c) (a.reef = c), (a.st = 'reef'), (a.t = 40);
    }
    a.visit = undefined;
    // 🗿 or, now and then, a keepsake down here: it swims over and has a slow look round it (D-787)
    if (a.st === 'cruise' && a.band === 0 && KEEP_SWIM.has(b) && R() < 0.07) {
      const k = keepNear(w, a, 'water', 700);
      if (k) (a.visit = k), (a.st = 'keep'), (a.t = 40);
    }
  }
  if (a.visit && (a.st === 'keep' || a.st === 'eye')) {
    // its own lazy loop round it, the way it likes (some clockwise, some not), now in front, now behind
    const k = a.visit, mid = k.y - k.size * 0.5;
    const r = k.size * 0.55 + a.size * 0.6 + a.quirk * 22;
    const th = a.quirk * 6.28 + w.time * (0.12 + a.quirk * 0.1) * (a.quirk < 0.5 ? 1 : -1);
    a.tx = clamp(k.x + Math.cos(th) * r, a.size, w.W - a.size);
    a.ty = clamp(mid + Math.sin(th) * r * 0.45, top, bottom);
    if (a.st === 'keep' && Math.hypot(k.x - a.x, mid - a.y) < r * 1.4) (a.st = 'eye'), (a.t = expT(9) + 4);
  }
  // 🐠 a fright with a 🪸 nearby (on this side of the danger): it darts into the coral instead of out into the open
  if (reefy && a.fleeT > 0 && a.fear && !(a.reef && (a.st === 'reef' || a.st === 'lurk'))) {
    const c = coralNear(w, a, 260, a.fear);
    if (c) (a.reef = c), (a.st = 'reef'), (a.t = 15);
  }
  if (reefy && a.reef && (a.st === 'reef' || a.st === 'lurk')) {
    // its own slow loop in and out of the branches: hidden one moment, peeking out the next
    const c = a.reef, cs = c.size * c.scale;
    const th = a.quirk * 6.28 + w.time * (0.08 + a.quirk * 0.1);
    a.tx = c.x + Math.cos(th) * cs * 0.36;
    a.ty = clamp(c.y - cs * 0.06 + Math.sin(th * 1.6 + a.quirk * 3) * cs * 0.18, top, bottom);
    if (a.st === 'reef' && Math.hypot(c.x - a.x, c.y - a.y) < cs * 0.5) (a.st = 'lurk'), (a.t = a.fleeT > 0 ? rnd(6, 12) : expT(10));
  }
  // 👀 the pointer rests in the water: the curious ones drift over and circle it slowly (a click still scares them off)
  if (!surfacing && a.st !== 'lurk' && (b === 'fish' || b === 'puffer' || b === 'dolphin' || b === 'turtle' || b === 'seal' || b === 'penguin')) {
    const c = curious(w, a, 230);
    if (c && c.y > top - 24 && c.y < bottom + 24) {
      const th = a.quirk * 6.283 + w.time * 0.15;
      const r = 24 + a.size * 0.5 + a.quirk * 34;
      a.tx = clamp(c.x + Math.cos(th) * r, a.size / 2, w.W - a.size / 2);
      a.ty = clamp(c.y + Math.sin(th) * r * 0.6, top, bottom);
      a.t = Math.max(a.t, 1);
      a.st = 'cruise';
    }
  }
  let speed = pxs(a.sp.cruise) * deep * (a.st === 'dart' ? 2.4 : 1);
  if (a.ring) speed = Math.max(speed, pxs(a.sp.burst) * 0.5 * deep); // ✨ round the light: a real turn of speed
  if (a.st === 'lurk') speed *= a.fleeT > 0 ? 0.2 : 0.4; // hanging about: barely finning (tucked in and scared: hardly at all)
  if (a.st === 'eye') speed *= 0.45; // 🗿 a slow look round
  if (a.st === 'reef' && a.fleeT > 0) speed = pxs(a.sp.burst); // the dash for cover
  if (b === 'puffer' && a.inflate > 0) speed *= 0.4;
  if (b !== 'shark' && b !== 'shrimp') speed *= 1 - 0.4 * w.night; // the night water is slow; sharks don't sleep
  let [dvx, dvy] = toward(a, a.tx, a.ty, speed);
  if (surfacing) {
    const d = Math.hypot(a.tx - a.x, a.ty - a.y) || 1;
    const go = a.st === 'breach' || a.st === 'home' || getOut ? pxs(a.sp.burst) * 0.9 : speed * 1.3; // a run-up for the leap
    (dvx = ((a.tx - a.x) / d) * go), (dvy = ((a.ty - a.y) / d) * go);
  }
  // hunting
  if (a.hunt?.target) {
    const p = a.hunt.target;
    const s = Math.min(pxs(a.sp.burst), pxs(p.sp.burst) * 1.05) * deep;
    [dvx, dvy] = toward(a, p.x + p.vx * 0.4, p.y + p.vy * 0.4, s);
    if (Math.hypot(p.x - a.x, p.y - a.y) < (a.size + p.size) * 0.38) miss(w, a, p);
  }
  if (a.fleeT > 0 && a.fear && !(getOut && surfacing) && !(reefy && a.reef && (a.st === 'reef' || a.st === 'lurk'))) {
    [dvx, dvy] = fleeVec(a);
    // cornered against the side: slip away along it (up or down), don't push into the wall
    if ((a.x < a.size * 1.5 && dvx < 0) || (a.x > w.W - a.size * 1.5 && dvx > 0)) {
      const s = Math.hypot(dvx, dvy);
      dvx = 0;
      dvy = (Math.sign(a.y - a.fear.y) || 1) * s;
      if (a.y < top + 12) dvy = s;
      if (a.y > bottom - 12) dvy = -s;
    }
  }
  if (!a.ring && flock(w, a, b === 'fish' ? 90 : 160, tmp)) (dvx += tmp[0]), (dvy += tmp[1]); // ✨ circling the light: the school can wait
  // walls: soft
  if (a.x < a.size) dvx += 40;
  if (a.x > w.W - a.size) dvx -= 40;
  if (a.y < top) dvy += 30;
  if (a.y > bottom) dvy -= 30;
  const accel = b === 'whale' ? 0.35 : b === 'shark' ? 0.9 : b === 'turtle' ? 0.8 : b === 'shrimp' ? 3 : 2.2;
  // 🦐 a fright = the real escape: eyes on the danger, tail snapped under the body, and it shoots off BACKWARDS —
  // a few flicks, a short glide after each (never a somersault, never toward what scared it)
  const flicking = b === 'shrimp' && a.fleeT > 0 && !!a.fear;
  if (flicking) {
    const away = Math.sign(a.x - a.fear!.x) || -a.face;
    a.face = -away as 1 | -1;
    a.flapT -= dt;
    if (a.flapT <= 0) {
      const s = pxs(a.sp.burst) * rnd(4.2, 5.4);
      const d = Math.hypot(a.x - a.fear!.x, a.y - a.fear!.y) || 1;
      a.vx = away * s;
      a.vy = clamp((a.y - a.fear!.y) / d, -0.5, 0.5) * s * 0.5 - 6; // mostly straight back, a little up
      a.spin = 0.7; // the curl: tail under, head ducked
      a.tilt = 0;
      a.flapT = rnd(0.3, 0.5);
    }
    const drag = 1 - Math.min(1, dt * 4); // each flick dies quickly in the water
    (a.vx *= drag), (a.vy *= drag);
    if (a.y > bottom) a.vy -= 240 * dt;
    if (a.y < top) a.vy += 240 * dt;
  } else {
    if (b === 'shrimp') a.flapT = 0;
    steer(a, dvx, dvy, a.fleeT > 0 ? accel * 2.5 : accel, dt);
  }
  // turtles row: strokes at random moments
  if (b === 'turtle' && R() < dt * 0.9) (a.vx += Math.sign(dvx || a.face) * 10), (a.flapT = 0.4);
  if (b === 'shrimp') {
    if (!flicking && R() < dt * 0.5) a.tilt = R() < 0.55 ? rnd(0.25, 0.7) : rnd(-0.25, 0.1); // nose down to pick at the sand… or up to drift
    a.spin *= 1 - Math.min(1, dt * 5);
  }
  a.x += a.vx * dt;
  a.y += a.vy * dt;
  if (a.y < top - 6) (a.y += (top - 6 - a.y) * Math.min(1, dt * 4)), (a.vy = Math.max(a.vy, 0)); // just back in from a leap: it sinks to its depth, no snap
  a.y = Math.min(a.y, bottom + 4);
  if (a.fleeT > 0) a.x = clamp(a.x, a.size / 2, w.W - a.size / 2); // a long fright never takes it off the screen
  if (!flicking) setFace(a, a.vx, b === 'shrimp' && Math.abs(a.spin) > 0.05 ? 9999 : 2); // (still gliding backwards out of a flick: don't spin round)
  const sp = Math.hypot(a.vx, a.vy);
  // 🫧 going fast (a dart, a chase, a fright): a few bubbles off the tail
  if (sp > 44 && sp > pxs(a.sp.cruise) * deep * 1.6 && R() < dt * 5 && w.fx.length < 220) // (a school's jostling doesn't count)
    w.fx.push({ kind: 'bubble', x: a.x - a.face * a.size * 0.4, y: a.y + rnd(-3, 3), vx: rnd(-4, 4), vy: -rnd(14, 30), life: 0, max: rnd(0.6, 1.1), r: rnd(1, 2.4) });
  // body: nose follows the path, tail beats faster when faster (with jitter, never a metronome)
  a.phase += dt * (4 + sp * 0.35) * rnd(0.8, 1.2);
  const tilt = b === 'whale' ? 0.25 : b === 'turtle' ? 0.35 : 0.55;
  a.ang = clamp(Math.atan2(a.vy, Math.abs(a.vx) + 4), -tilt, tilt) + Math.sin(a.phase) * (b === 'fish' ? 0.07 : 0.03) * Math.min(1, sp / 30);
  if (b === 'shrimp') a.ang += a.tilt * 0.8 + a.spin + Math.sin(a.phase * 2.3) * 0.05; // legs paddling, never still
  a.inflate = Math.max(0, a.inflate - dt);
  const puff = b === 'puffer' && a.inflate > 0 ? 1.35 : 1;
  a.sx += (puff - a.sx) * Math.min(1, dt * 6);
  a.sy = a.sx;
  // dolphins breach, whales come up to blow, seals & penguins go home to the shore
  if (a.band === 0 && !a.hunt) {
    if (b === 'dolphin' && R() < dt * 0.045) (a.st = 'breach'), (a.tx = a.x + a.face * 160), (a.ty = top - 30), (a.t = 4);
    if (b === 'whale' && R() < dt * 0.025) (a.st = 'blow'), (a.tx = a.x + a.face * 120), (a.ty = top - 10), (a.t = 9);
    if (b === 'turtle' && R() < dt * 0.02) (a.st = 'air'), (a.tx = a.x + a.face * 60), (a.ty = top - 10), (a.t = 8);
    if ((b === 'seal' || b === 'penguin') && R() < dt * 0.035) (a.st = 'home'), (a.tx = a.x + a.face * 100), (a.ty = top - 30), (a.t = 6);
    if (b === 'otter' && R() < dt * 0.06) (a.st = 'up'), (a.tx = a.x), (a.ty = top - 20), (a.t = 5);
    if (b === 'hippo' && R() < dt * 0.05) (a.st = 'up'), (a.tx = a.x), (a.ty = top - 20), (a.t = 6);
    if (b === 'frog' && R() < dt * 0.08) (a.st = 'up'), (a.tx = w.pads[padNear(w, a.x)].x), (a.ty = top - 20), (a.t = 8); // swims up under a pad
    if (a.y <= top + 2) {
      if (a.st === 'breach' || ((b === 'penguin' || b === 'seal') && a.st !== 'home' && Math.abs(a.vy) > 30 && R() < 0.08)) {
        pondStats.leaps++;
        a.med = 'jump'; // 🐬 out of the water in an arc, nose first
        a.jumpTo = 'water';
        a.vy = -rnd(160, 260);
        a.vx = a.face * rnd(90, 150);
        splash(w, a.x, 24);
      } else if (a.st === 'blow') {
        spout(w, a.x + a.face * a.size * 0.3);
        a.st = 'cruise';
        a.ty = rnd(top + 40, bottom);
        a.t = expT(14);
      } else if (a.st === 'air') {
        ripple(w, a.x, 6);
        a.st = 'cruise';
        a.ty = rnd(top + 20, bottom);
      } else if (a.st === 'home') {
        a.med = 'jump'; // 🦭 / 🐧 pop out onto the bank
        a.jumpTo = 'land';
        a.landY = rnd(w.geo.bank - 14, w.geo.bank);
        a.vy = -rnd(300, 360);
        a.vx = a.face * rnd(30, 70);
        splash(w, a.x, 30);
      } else if (a.st === 'up' && (b === 'otter' || b === 'hippo' || b === 'frog')) {
        if (b === 'frog') {
          const p = padNear(w, a.x);
          a.med = 'jump';
          a.jumpTo = 'pad';
          a.pad = p;
          a.landY = padY(w, w.pads[p]) - a.size * 0.32;
          a.vy = -220;
          a.vx = clamp((w.pads[p].x - a.x) * 1.2, -150, 150);
          splash(w, a.x, 10);
        } else {
          a.med = 'surface';
          a.st = b === 'otter' ? 'backfloat' : 'wallow';
          a.t = expT(b === 'otter' ? 14 : 20);
          ripple(w, a.x, 10);
        }
      }
    }
  }
  if (b === 'hippo' && a.st === 'cruise' && a.band === 0 && R() < dt * 0.03) (a.ty = bottom), (a.t = 8); // hippos walk the bottom
}

/** 🐠 the nearest 🪸 within maxD — when running from `from`, only one on this side of it (never toward the danger) */
function coralNear(w: World, a: Agent, maxD: number, from?: Agent): Agent | undefined {
  let best: Agent | undefined, bd = maxD;
  for (const c of w.agents) {
    if (c.sp.beh !== 'coral' || c.band !== a.band) continue;
    const d = Math.hypot(c.x - a.x, c.y - a.y);
    if (d < bd && !(from && Math.hypot(c.x - from.x, c.y - from.y) < d)) (bd = d), (best = c);
  }
  return best;
}

/** The sand's top at x — the same ripples Pond draws (floors[i] - SAND + two sine waves). */
const sandAt = (w: World, band: number, x: number) => w.floors[band] - SAND + Math.sin(x / 47 + band) * 3 + Math.sin(x / 13) * 1.2;
const sandSlope = (band: number, x: number) => Math.atan((Math.cos(x / 47 + band) * 3) / 47 + (Math.cos(x / 13) * 1.2) / 13);

function floor(w: World, a: Agent, dt: number): void {
  const b = a.sp.beh;
  const fy = sandAt(w, a.band, a.x) - a.size * 0.32; // feet on the ripples, not on a flat line
  a.t -= dt;
  if (a.t <= 0) {
    const r = R();
    a.st = b === 'snail' ? (r < 0.25 ? 'crawl' : 'still') : r < 0.45 ? 'walk' : r < 0.6 ? 'scuttle' : 'still';
    a.tx = clamp(a.x + rnd(-1, 1) * (b === 'snail' ? 20 : 140), a.size, w.W - a.size);
    a.t = b === 'snail' ? expT(25) : a.st === 'scuttle' ? rnd(0.4, 1.2) : expT(4);
  }
  let speed = a.st === 'still' ? 0 : pxs(a.st === 'scuttle' ? a.sp.burst : a.sp.cruise) * (a.band ? 0.6 : 1);
  if (b === 'snail') speed = a.st === 'crawl' ? 1.2 : 0;
  let dvx = Math.sign(a.tx - a.x) * speed * clamp(Math.abs(a.tx - a.x) / 10, 0, 1);
  if (a.fleeT > 0 && a.fear) {
    dvx = Math.sign(a.x - a.fear.x || 1) * pxs(a.sp.burst) * (b === 'lobster' ? 2.6 : 1.3);
    if (b === 'lobster') a.face = (Math.sign(a.fear.x - a.x) || 1) as 1 | -1; // tail-flick: shoots off backwards
  }
  steer(a, dvx, 0, b === 'crab' ? 6 : 3, dt);
  a.x = clamp(a.x + a.vx * dt, a.size / 2, w.W - a.size / 2);
  a.vy = 0;
  if (b === 'lobster' && !(a.fleeT > 0)) setFace(a, a.vx, 1);
  if (b === 'snail') setFace(a, a.vx, 0.3); // 🐌 slow, but it does turn round (a click = it heads the other way)
  // crabs: little legs; tiny bounce while moving
  a.phase += dt * Math.abs(a.vx) * 0.6;
  a.y = fy - (b === 'crab' && Math.abs(a.vx) > 2 ? Math.abs(Math.sin(a.phase)) * 1.5 : 0);
  // body: the slope under it + a gait rock (random, while moving) + a lean into a scuttle; a lobster's tail-flick curls it
  const moving = Math.abs(a.vx) > 1.5;
  if (moving && R() < dt * 6) a.tilt = rnd(-1, 1) * (b === 'crab' ? 0.12 : 0.06);
  if (!moving) a.tilt *= 1 - Math.min(1, dt * 3);
  if (b === 'crab' && !moving && R() < dt * 0.15) a.tilt = -0.28; // claws up for a moment
  const lean = b === 'crab' ? clamp(a.vx / 90, -0.2, 0.2) : 0;
  const flick = b === 'lobster' && a.fleeT > 0 ? -0.6 * a.face : 0;
  const want = sandSlope(a.band, a.x) + a.tilt + lean + flick;
  a.ang += (want - a.ang) * Math.min(1, dt * 8);
  a.sx = 1;
  a.sy = b === 'snail' && a.st === 'crawl' ? 1 + Math.sin(a.phase * 4) * 0.03 : 1;
}

/**
 * 🐙 / 🦑 ink, the way it really goes (ux, uy = out of the siphon, i.e. opposite the jet):
 * 1. a dense blob about the animal's size stays where it WAS (the decoy a hunter bites at),
 * 2. the siphon keeps squirting for a moment, so a dark rope trails after the animal as it shoots off,
 * 3. the water then pulls it all into strands and curls; it thins as it spreads and hangs there for a long while.
 */
function ink(w: World, a: Agent, ux: number, uy: number): void {
  if (w.fx.length > 200) return;
  const s = a.size * a.scale;
  const tint = a.emoji === '🦑' ? 1 : 0;
  for (let i = 0; i < 4; i++) {
    const sp = rnd(4, 22);
    w.fx.push({ kind: 'ink', x: a.x + rnd(-0.12, 0.12) * s, y: a.y + rnd(-0.12, 0.12) * s, vx: ux * sp + rnd(-9, 9), vy: uy * sp + rnd(-9, 9), life: 0, max: rnd(8, 11), r: s * rnd(0.2, 0.3), seed: rnd(0, 6.283), tint });
  }
  a.inkJet = { left: 0.4, ux, uy };
}
/** The siphon is still open: small fast puffs, a narrow cone, each a little weaker than the last. */
function inkStream(w: World, a: Agent, dt: number): void {
  const j = a.inkJet!;
  const s = a.size * a.scale;
  const k = j.left / 0.4; // 1 → 0: the pressure runs out
  const n = w.fx.length > 260 ? 0 : Math.floor(42 * dt + R());
  for (let i = 0; i < n; i++) {
    const sp = rnd(35, 120) * (0.35 + 0.65 * k);
    const side = rnd(-1, 1) * sp * 0.28;
    w.fx.push({
      kind: 'ink', x: a.x + rnd(-0.06, 0.06) * s, y: a.y + rnd(-0.06, 0.06) * s,
      vx: j.ux * sp - j.uy * side + a.vx * 0.2, vy: j.uy * sp + j.ux * side + a.vy * 0.2,
      life: 0, max: rnd(5, 9), r: s * rnd(0.07, 0.16), seed: rnd(0, 6.283), tint: a.emoji === '🦑' ? 1 : 0,
    });
  }
  if ((j.left -= dt) <= 0) a.inkJet = undefined;
}

function jet(w: World, a: Agent, dt: number): void {
  // 🐙 / 🦑: a squeeze → a shove, then a slow glide (and a slow sink); 🐙 sometimes sits on the bottom
  const top = waterTop(w, a), bottom = waterBottom(w, a);
  a.t -= dt;
  const squid = a.emoji === '🦑';
  if (a.st === 'rest') {
    a.vx *= 1 - Math.min(1, dt * 3);
    a.y = Math.min(bottom + a.size * 0.3, a.y + 20 * dt);
    if (a.t <= 0 || (a.fleeT > 0 && a.fear)) (a.st = 'glide'), (a.t = 0);
  } else {
    a.vy += (squid ? 4 : 14) * dt; // sinking
    a.vx *= 1 - Math.min(1, dt * 1.6); // water drag
    a.vy *= 1 - Math.min(1, dt * 1.6);
    if (a.t <= 0) {
      let [dx, dy] = [rnd(-1, 1), rnd(-1, squid ? 0.3 : 0.1) - 0.2];
      if (a.hunt?.target) [dx, dy] = [a.hunt.target.x - a.x, a.hunt.target.y - a.y];
      if (a.fleeT > 0 && a.fear) [dx, dy] = [a.x - a.fear.x, a.y - a.fear.y];
      if (a.sp.beh === 'jelly') [dx, dy] = [rnd(-0.4, 0.4), -1]; // the bell only pushes up; the current does the rest
      if (a.y > bottom - 20) dy = -Math.abs(dy) - 0.6;
      if (a.y < top + 20) dy = Math.abs(dy);
      const d = Math.hypot(dx, dy) || 1;
      const startled = a.fleeT > 0 && !!a.fear;
      const kick = a.sp.beh === 'jelly' ? (startled ? rnd(34, 44) : rnd(14, 26)) : pxs(a.fleeT > 0 ? a.sp.burst : a.sp.cruise) * (squid ? 3.2 : 4) * (a.band ? 0.6 : 1);
      a.vx += (dx / d) * kick;
      a.vy += (dy / d) * kick;
      a.flapT = 0.25;
      if (a.sp.beh === 'jelly' && startled) ((a.flapT = 0.4), (a.fleeT = 0), (a.fear = undefined)); // 🪼 one startled pulse, then back to drifting (no brain to stay scared)
      if (a.sp.beh === 'jet' && startled && w.time - (a.inkAt ?? -99) > 3) ((a.inkAt = w.time), ink(w, a, -dx / d, -dy / d)); // 🐙 / 🦑 leave an ink cloud behind
      a.t = a.sp.beh === 'jelly' ? expT(2.6) : a.fleeT > 0 ? rnd(0.25, 0.5) : expT(squid ? 1.4 : 2.2);
      if (!squid && a.sp.beh !== 'jelly' && !a.hunt && R() < 0.12 && a.y > bottom - 60) (a.st = 'rest'), (a.t = expT(12));
    }
    if (a.hunt?.target && Math.hypot(a.hunt.target.x - a.x, a.hunt.target.y - a.y) < (a.size + a.hunt.target.size) * 0.4) miss(w, a, a.hunt.target);
  }
  a.x = clamp(a.x + a.vx * dt, a.size / 2, w.W - a.size / 2);
  a.y = clamp(a.y + a.vy * dt, top - 4, bottom + a.size * 0.3);
  if (a.inkJet) inkStream(w, a, dt);
  a.flapT = Math.max(0, a.flapT - dt);
  const squeeze = a.flapT > 0 ? 1 - a.flapT * 1.2 : 1; // mantle squeeze
  a.sx = squid ? 1 : 1 / Math.max(0.75, squeeze);
  a.sy = squid ? Math.max(0.75, squeeze) : Math.max(0.75, squeeze);
  // 🦑 points where it goes (mantle first); 🐙 just leans
  a.ang = squid ? Math.atan2(a.vy, a.vx) + Math.PI / 2 : clamp(a.vx / 120, -0.3, 0.3) + (a.sp.beh === 'jelly' ? Math.sin((a.phase += dt * rnd(0.3, 0.9))) * 0.12 : 0);
  if (a.sp.beh === 'jelly') (a.alpha = a.far ? 0.6 : 0.78), (a.vy -= a.vy > 6 ? 6 * dt : 0); // see-through, sinks slowly
}

function surface(w: World, a: Agent, dt: number): void {
  const b = a.sp.beh;
  const sy = w.geo.surface;
  a.t -= dt;
  if (b === 'duckling' && a.leader) {
    const m = a.leader;
    const want = m.x - m.face * a.gap;
    a.vx += ((want - a.x) * 2.2 - a.vx) * Math.min(1, dt * 2.5);
    a.x += a.vx * dt;
    setFace(a, a.vx, 3);
    a.y = sy + waveAt(w, a.x) - a.size * 0.22 + Math.sin(a.phase += dt * rnd(1, 3)) * 0.5;
    a.ang = m.tilt ? 0 : a.vx * 0.002;
    if (R() < dt * 0.6 && Math.abs(a.vx) > 8) ripple(w, a.x + a.face * -a.size * 0.4, 3);
    return;
  }
  if (b === 'frog') {
    // 🐸 sits on its pad, gulps air; jumps to another pad or plops into the water
    const pad = w.pads[a.pad] ?? w.pads[0];
    a.y = padY(w, pad) - a.size * 0.32; // rides its pad: the swell, the dip
    a.gap += (clamp(a.gap, -pad.r * 0.45, pad.r * 0.45) - a.gap) * Math.min(1, dt * 3); // landed near the edge: shuffles in
    a.x = pad.x + a.gap;
    a.sy = 1 + Math.max(0, Math.sin(a.phase += dt * rnd(2, 6))) * 0.04; // throat
    if (a.t <= 0 || (a.fleeT > 0 && a.fear)) {
      a.med = 'jump';
      a.sy = 1;
      pad.dipV += 14; // the kick-off pushes the pad under a little
      const to = a.fleeT > 0 && a.fear ? -1 : padNear(w, a.x, 190); // a pad within a leap, or into the water
      if (to < 0 || R() < 0.3) {
        a.jumpTo = 'water';
        a.vx = rnd(-60, 60);
        a.vy = -rnd(120, 180);
      } else {
        a.jumpTo = 'pad';
        a.pad = to;
        a.landY = padY(w, w.pads[to]) - a.size * 0.32;
        const air = 0.5 + Math.abs(w.pads[to].x - a.x) / 380; // a longer leap = a higher arc
        a.vx = (w.pads[to].x - a.x) / air;
        a.vy = -G * air * 0.5;
      }
      setFace(a, a.vx, 1);
      a.t = expT(w.night > 0.65 ? 3.5 : 8); // frogs are busiest at night
    }
    return;
  }
  if (b === 'duck' && a.fleeT > 0 && a.fear?.emoji === '🫍' && !hasKids(w, a)) {
    a.med = 'air'; // 🦆 an orca underneath: off the water (a mother stays and paddles her ducklings away)
    a.vy = -90;
    a.vx = (Math.sign(a.x - a.fear.x) || a.face) * 70;
    a.flapT = 0;
    a.st = 'fly';
    a.t = expT(5);
    splash(w, a.x, 16);
    return;
  }
  if (a.t <= 0 && drowsy(w, a) && R() < 0.7) (a.st = 'sleep'), (a.tx = a.x), (a.t = expT(30)); // 🦆 bill tucked in, just bobbing
  // ducks paddle in little shoves; dabble tail-up; 🦦 floats on its back; 🐊 / 🦛 lurk with eyes out
  if (a.t <= 0) {
    const r = R();
    if (b === 'duck') a.st = r < 0.18 ? 'dabble' : r < 0.25 && !hasKids(w, a) ? 'fly' : r < 0.6 ? 'paddle' : 'drift';
    else if (b === 'otter') a.st = r < 0.35 ? 'dive' : r < 0.55 ? 'paddle' : 'backfloat';
    else if (b === 'croc') a.st = r < 0.18 ? 'bask' : r < 0.55 ? 'glide' : 'lurk';
    else if (b === 'hippo') a.st = r < 0.3 ? 'dive' : 'wallow';
    else a.st = 'drift';
    a.tx = clamp(a.x + rnd(-1, 1) * 260, a.size, w.W - a.size);
    a.t = a.st === 'dabble' ? rnd(1.5, 3.5) : expT(b === 'croc' ? 16 : 7);
    if (a.st === 'dive') {
      a.med = 'water';
      a.vy = 40;
      a.tx = a.x + rnd(-120, 120);
      a.ty = waterBottom(w, a) - rnd(0, 60);
      a.st = 'cruise';
      a.t = expT(8);
      ripple(w, a.x, 8);
      return;
    }
    if (a.st === 'bask') {
      a.med = 'jump'; // 🐊 hauls out onto the bank
      a.jumpTo = 'land';
      a.landY = rnd(w.geo.bank - 10, w.geo.bank);
      a.vy = -260;
      a.vx = a.face * 40;
      splash(w, a.x, 20);
      return;
    }
    if (a.st === 'fly') {
      a.med = 'air'; // 🦆 runs on the water and takes off
      a.vy = -90;
      a.vx = a.face * 70;
      a.flapT = 0;
      splash(w, a.x, 16);
      return;
    }
  }
  let speed = a.st === 'paddle' || a.st === 'glide' ? pxs(a.sp.cruise) : a.st === 'drift' || a.st === 'backfloat' || a.st === 'lurk' || a.st === 'wallow' ? pxs(a.sp.cruise) * 0.2 : 0;
  let dvx = Math.sign(a.tx - a.x) * speed;
  if (a.hunt?.target) {
    const p = a.hunt.target;
    dvx = Math.sign(p.x - a.x) * pxs(a.sp.burst) * 0.8;
    if (Math.abs(p.x - a.x) < (a.size + p.size) * 0.45 && Math.abs(p.y - a.y) < 60) {
      // 🐊 lunge: up out of the water, snap — and miss
      splash(w, a.x + a.face * a.size * 0.4, 40);
      miss(w, a, p);
    }
  }
  if (a.fleeT > 0 && a.fear) dvx = Math.sign(a.x - a.fear.x || 1) * pxs(a.sp.burst);
  // paddle shoves: random little pushes, not a constant glide
  if (b === 'duck' && a.st === 'paddle' && R() < dt * 2.5) (a.vx += Math.sign(dvx || a.face) * 6), ripple(w, a.x - a.face * a.size * 0.4, 3);
  steer(a, dvx, 0, 1.2, dt);
  a.x = clamp(a.x + a.vx * dt, a.size / 2, w.W - a.size / 2);
  setFace(a, a.vx, 3);
  const lift = b === 'croc' ? 0.22 : b === 'hippo' ? 0.3 : b === 'otter' ? 0.05 : -0.22;
  a.y += (sy + waveAt(w, a.x) + a.size * lift - a.y) * Math.min(1, dt * 3) + (R() - 0.5) * 0.3; // rides the swell, a beat behind it
  const want = a.st === 'dabble' ? 1.25 : a.st === 'sleep' && b === 'duck' ? 0.14 : 0; // `ang` = nose-down pitch, whichever way it faces
  a.tilt += (want - a.tilt) * Math.min(1, dt * 4);
  a.ang = a.tilt + (R() - 0.5) * 0.01;
  if (a.st === 'dabble' && R() < dt * 2) ripple(w, a.x, 4);
}
const hasKids = (w: World, a: Agent) => w.agents.some((o) => o.leader === a);

function jump(w: World, a: Agent, dt: number): void {
  // ballistic: x, y, gravity; the body follows its path (nose first for swimmers, a tumble for hoppers)
  a.vy += G * dt;
  a.x += a.vx * dt;
  a.y += a.vy * dt;
  if (a.x < a.size / 2 || a.x > w.W - a.size / 2) (a.vx = -a.vx * 0.5), (a.x = clamp(a.x, a.size / 2, w.W - a.size / 2));
  const b = a.sp.beh;
  const nose = ['dolphin', 'seal', 'fish', 'whale', 'otter'].includes(b) || (b === 'penguin' && a.jumpTo === 'water'); // 🐧 hopping out onto the bank stays upright
  if (nose) {
    setFace(a, a.vx, 1);
    a.ang = Math.atan2(a.vy, Math.abs(a.vx) + 1); // full rotation through the arc
  } else if (a.drop) {
    // off a tree: eased out of the climbing pose, never a snap. A fall twists and flails, then rights itself in time
    // to land on its feet; a jump or a hop just tips with the arc
    const k = clamp((a.y - a.drop.y0) / Math.max(1, a.landY - a.size * a.scale * 0.42 - a.drop.y0), 0, 1);
    const fall = a.drop.how === 'fall';
    const want = fall ? a.face * (a.sp.face === 'F' ? 0.5 : 1.3) * Math.sin(Math.PI * k) : clamp(a.vy / 900, -0.4, 0.5) * (a.sp.face === 'F' ? 0.4 : 1);
    a.ang += (want - a.ang) * Math.min(1, dt * (fall ? 7 : 10));
  } else a.ang = clamp(a.vy / 900, -0.4, 0.5) * (a.sp.face === 'F' ? 0.4 : 1);
  a.sx = a.drop?.how === 'fall' ? 1 + 0.08 * Math.sin(w.time * 26) : 1; // arms and legs everywhere
  a.sy = 1 + clamp(-a.vy / 1200, -0.12, 0.12);
  const sy = w.geo.surface;
  if (a.jumpTo === 'pad') {
    const p = w.pads[a.pad];
    a.landY = p ? padY(w, p) - a.size * 0.32 : sy; // the pad bobs while the frog is in the air
    if (!p || (a.vy > 0 && a.y >= a.landY && Math.abs(a.x - p.x) > p.r + 6)) a.jumpTo = 'water'; // fell short: plop
  }
  if (a.jumpTo === 'water' && a.vy > 0 && a.y >= sy) {
    splash(w, a.x, Math.min(60, a.size * 0.5 + Math.abs(a.vy) / 8));
    a.med = 'water';
    a.vy *= 0.35;
    a.vx *= 0.6;
    a.st = 'cruise';
    a.t = rnd(1, 3);
    a.ty = a.y + 60;
  } else if ((a.jumpTo === 'land' || a.jumpTo === 'pad') && a.vy > 0 && a.y >= (a.jumpTo === 'land' ? a.landY - a.size * a.scale * 0.42 : a.landY)) {
    if (a.jumpTo === 'pad') {
      a.med = 'surface';
      a.st = 'pad';
      a.y = a.landY;
      w.pads[a.pad].dipV += 20 + a.vy * 0.03; // the pad gives under it, then bobs back up
      a.gap = a.x - w.pads[a.pad].x; // sits where it came down
      ripple(w, a.x, 7);
    } else {
      a.med = 'land';
      a.gy = a.landY;
      a.y = feetY(a);
      a.st = b === 'seal' ? 'haul' : 'idle';
      a.t = expT(b === 'seal' || b === 'croc' ? 18 : 6);
      if (b === 'croc') a.st = 'bask';
    }
    a.vx = a.vy = 0;
    a.ang = 0;
    a.sy = a.drop?.how === 'fall' ? 0.72 : 0.85; // landing squash (a fall lands hard)
    a.drop = undefined;
  } else if (a.jumpTo === 'perch' && a.perch && a.vy > 0 && a.y >= a.landY) {
    a.med = 'tree';
    a.x = a.perch.x;
    a.y = a.landY;
    a.vx = a.vy = 0;
    a.ang = 0;
    a.st = 'sit';
    a.t = a.emoji === '🐆' ? expT(40) : expT(10); // 🐆 came up for a long nap
  }
  if (a.y > w.floors[0]) (a.med = 'water'), (a.y = w.floors[0] - 30); // safety
}

/** Land: graze, walk, run, rest — each species its own mix; herds keep together, prey bolt from hunters. */
function land(w: World, a: Agent, dt: number): void {
  const b = a.sp.beh;
  const lo = landLo(w, a), hi = landHi(w, a);
  const far = a.far ? 0.6 : 1;
  a.t -= dt;
  if (a.sy < 1) a.sy = Math.min(1, a.sy + dt * 3);
  if (a.fear?.emoji === '🫍') (a.fear = undefined), (a.fleeT = 0); // made it out: safe on the bank
  // amphibians on the bank: back into the water now and then (never while an orca is on the chase down there)
  const orcaOut = !!w.orcas?.some((o) => o.band === 0);
  if ((b === 'seal' || b === 'penguin' || b === 'croc' || b === 'otter' || b === 'duck' || b === 'frog' || b === 'turtle') && !a.far && ((a.t <= 0 && !orcaOut && R() < (b === 'penguin' ? 0.35 : 0.45)) || (a.fleeT > 0 && a.fear))) {
    a.med = 'jump';
    a.jumpTo = 'water';
    a.vx = a.face * rnd(40, 90);
    a.vy = -rnd(140, 220); // a hop off the edge, head first
    return;
  }
  if (a.st === 'sleep' && !drowsy(w, a) && R() < dt * 0.15) a.t = 0; // morning: they wake one by one
  // 🗿 you picked it up: each visitor notices on its own beat and wanders off (never towed along behind your drag)
  if (a.visit?.drag && (a.st === 'toKeep' || a.st === 'admire')) (a.visit = undefined), (a.t = Math.min(a.t, rnd(0.3, 1.4)));
  if (a.t <= 0) chooseLand(w, a);
  // 🐶 the pointer rests on the meadow: the dog trots over and sits by it
  if (b === 'dog' && !a.far && a.st !== 'sleep') {
    const c = curious(w, a, 320);
    if (c && c.y > lo - 30 && c.y < hi + 14) {
      a.tx = clamp(c.x, a.size, w.W - a.size);
      a.ty = clamp(c.y + a.size * 0.3, lo, hi);
      a.st = Math.hypot(a.tx - a.x, a.ty - a.gy) > 26 ? 'trot' : 'sit';
      a.t = Math.max(a.t, 0.6);
    }
  }
  // what speed does this state want
  let speed = 0;
  switch (a.st) {
    case 'walk': case 'waddle': case 'flop': case 'strut': case 'inch': case 'toWallow': case 'toKeep': speed = pxs(a.sp.cruise); break;
    case 'trot': speed = pxs(a.sp.cruise) * 1.8; break;
    case 'toTree': speed = a.fleeT > 0 ? pxs(a.sp.burst) * 0.9 : pxs(a.sp.cruise) * 1.8; break;
    case 'run': case 'zoom': case 'dash': speed = pxs(a.sp.burst) * 0.8; break;
    case 'stalk': speed = pxs(a.sp.cruise) * 0.45; break;
    case 'roll': speed = pxs(a.sp.cruise) * 1.5; break;
  }
  if (b === 'caterpillar' && a.st === 'inch') speed = 2;
  let dvx = 0, dgy = 0;
  if (speed > 0) {
    const dx = a.tx - a.x, dy = a.ty - a.gy;
    const d = Math.hypot(dx, dy) || 1;
    dvx = (dx / d) * speed * clamp(d / 12, 0, 1);
    dgy = (dy / d) * speed * (a.ring ? 0.9 : 0.4) * clamp(d / 12, 0, 1); // ✨ round the light they use the meadow's depth too
    if (d < 6) a.t = Math.min(a.t, 0.2);
  }
  // hunting on land: approach, (🐱 stalk low), then a dash or a pounce; always a miss
  const h = a.hunt;
  if (h?.target) {
    const p = h.target;
    const fishing = a.emoji === '🐻' || a.emoji === '🐻‍❄️' || a.emoji === '🦝';
    if (fishing) {
      // 🐻 walks to the edge above the fish, waits, swipes: a splash, the fish bolt
      a.tx = p.x;
      a.ty = hi;
      const dx = p.x - a.x;
      dvx = Math.sign(dx) * pxs(a.sp.cruise) * 2 * clamp(Math.abs(dx) / 30, 0, 1);
      dgy = (hi - a.gy) * 2;
      if (Math.abs(dx) < 24 && a.gy > hi - 4 && p.y < w.geo.surface + 110) {
        a.tilt = a.face * 0.5;
        splash(w, a.x + a.face * a.size * 0.4, 36);
        miss(w, a, p);
      }
    } else {
      const dx = p.x - a.x, dy = p.gy - a.gy;
      const d = Math.hypot(dx, dy);
      const cat = b === 'cat';
      if (cat && d > 70) (a.st = 'stalk'), (speed = pxs(a.sp.cruise) * 0.45);
      else speed = Math.min(pxs(a.sp.burst), pxs(p.sp.burst) * 1.04) * far;
      dvx = (dx / (d || 1)) * speed;
      dgy = (dy / (d || 1)) * speed * 0.5;
      if (cat && d < 70 && a.st === 'stalk') {
        a.med = 'jump'; // 🐱 pounce
        a.jumpTo = 'land';
        a.landY = a.gy;
        a.vx = Math.sign(dx) * 140;
        a.vy = -210;
        setFace(a, a.vx, 1);
        p.fear = a;
        p.fleeT = 2;
        endHunt(a);
        return;
      }
      if (d < (a.size + p.size) * 0.4) miss(w, a, p);
    }
  }
  // 🔥 got clear of the fire (or hit the edge of the meadow): stop, turn round and watch it for a few seconds
  if (a.fleeT > 0 && a.fear?.key === '🔥' && (Math.abs(a.x - a.fear.x) >= (a.safe ?? FIRE_SAFE) || a.x < a.size || a.x > w.W - a.size)) {
    a.face = (Math.sign(a.fear.x - a.x) || a.face) as 1 | -1;
    (a.fleeT = 0), (a.fear = undefined), (a.safe = undefined);
    (a.st = 'idle'), (a.tx = a.x), (a.ty = a.gy), (a.t = rnd(2.5, 6));
    dvx = dgy = 0;
  }
  if (a.fleeT > 0 && a.fear && climbsTrees(a) && !a.far && a.st !== 'toTree' && a.fear.key !== '🔥' && refuge(w, a)) dvx = dgy = 0; // (not from fire: a tree is no place to be then)
  if (a.fleeT > 0 && a.fear && !(a.st === 'toTree' && a.perch)) {
    const [fx, fy] = fleeVec(a);
    dvx = fx;
    dgy = fy * 0.5;
    if (b === 'hedgehog') (a.st = 'roll'), (a.t = 2); // curls into a ball and rolls off
    else if (b === 'hopper' || b === 'darter') a.st = 'dash';
    else a.st = 'run';
  }
  if (a.sp.group && !h && !a.ring) {
    const n = flock(w, a, a.sp.group === 'poultry' ? 90 : 170, tmp);
    if (n) (dvx += tmp[0] * (speed > 0 ? 0.8 : 0.25)), (dgy += tmp[1] * 0.3);
  }
  // hoppers & crickets: real jumps, with gravity
  if ((b === 'hopper' || b === 'cricket' || b === 'goat') && !a.butt && Math.abs(dvx) > 4 && R() < dt * (b === 'cricket' ? 1.2 : 3)) {
    a.med = 'jump';
    a.jumpTo = 'land';
    a.landY = clamp(a.gy + dgy * 0.3, lo, hi);
    a.vx = Math.sign(dvx) * Math.max(Math.abs(dvx), b === 'cricket' ? 90 : 60);
    a.vy = -(b === 'cricket' ? 260 : b === 'goat' ? 240 : 170) * (a.far ? 0.6 : 1);
    setFace(a, a.vx, 1);
    return;
  }
  const accel = b === 'heavy' ? 1 : b === 'darter' ? 9 : b === 'dog' ? 4 : 2.5;
  steer(a, dvx, 0, accel, dt);
  a.x += a.vx * dt;
  a.gy = clamp(a.gy + dgy * dt, lo, hi);
  if (a.x < a.size / 2) (a.x = a.size / 2), (a.tx = a.x + 60), (a.vx = Math.max(0, a.vx)); // (no running on the spot against the edge)
  if (a.x > w.W - a.size / 2) (a.x = w.W - a.size / 2), (a.tx = a.x - 60), (a.vx = Math.min(0, a.vx));
  if (speed > 0 || a.fleeT > 0 || h) setFace(a, a.vx, 1.5); // standing still (e.g. skidding to a stop to look back): keep looking where it looks
  // gait: steps bounce the body; rolls spin it; pecks & grazing dip the head; penguins rock
  const sp = Math.abs(a.vx);
  a.phase += dt * (sp / Math.max(6, a.size * 0.35)) * Math.PI * rnd(0.9, 1.1);
  let bob = sp > 3 ? Math.abs(Math.sin(a.phase)) * Math.min(4, a.size * 0.06) : 0;
  let tilt = 0;
  if (a.st === 'roll') a.spin += (a.vx / (a.size * 0.5)) * dt;
  else a.spin += (Math.round(a.spin / (2 * Math.PI)) * 2 * Math.PI - a.spin) * Math.min(1, dt * 5);
  const nose = a.sp.face === 'F' ? a.face * 0.4 : 1; // side-on sprites: + = nose down whichever way they face · face-on: lean that way
  if (a.st === 'graze' || a.st === 'drink') tilt = nose * (0.12 + (R() < dt * 2 ? 0.1 : 0));
  if (a.st === 'admire') tilt = nose * Math.max(0, Math.sin(w.time * 0.8 + a.quirk * 6.28) - 0.4) * 0.22; // 🗿 a slow sniff now and then
  if (a.st === 'peck') tilt = R() < dt * 4 ? (a.sp.face === 'F' ? a.face : 1) * 0.45 : a.tilt * 0.8;
  if (a.st === 'sleep') (tilt = nose * 0.16), (a.sy = 0.88 + Math.sin(w.time * 1.5 + a.quirk * 6.28) * 0.025); // curled up low, breathing
  if (a.st === 'waddle') tilt = Math.sin(a.phase) * 0.18;
  if (a.st === 'stalk') a.sy = 0.88;
  if (a.st === 'belly') (tilt = 0), (a.spin = Math.PI); // 🐶 on its back
  if (a.st === 'tumble') a.spin += a.face * dt * 4;
  if (b === 'caterpillar') a.sx = 1 + Math.sin(a.phase * 3) * 0.1;
  if (b === 'peacock') a.sx = a.sy = a.st === 'display' ? Math.min(1.18, a.sx + dt) : Math.max(1, a.sx - dt);
  if (b === 'slither') tilt = Math.sin(a.phase * 0.7) * 0.08;
  a.tilt += (tilt - a.tilt) * Math.min(1, dt * 8);
  a.ang = a.tilt + a.spin;
  if (a.st !== 'stalk' && a.st !== 'sleep' && b !== 'peacock' && b !== 'caterpillar') (a.sy += (1 - a.sy) * Math.min(1, dt * 6)), (a.sx = 1);
  a.y = feetY(a) - bob + (a.st === 'sleep' ? (1 - a.sy) * a.size * a.scale * 0.5 : 0); // lying down = still on the ground
}

/** 🐵 / 🐆 head for the nearest free branch (landTakeoff does the climb once at the trunk) */
function toTree(w: World, a: Agent): boolean {
  if (a.fleeT > 0) return false; // a calm stroll only: a scared one runs (or goes up a safe tree: refuge)
  const p = freePerch(w, a.x, ['sit']);
  if (!p) return false;
  goUp(w, a, p, 60); // the nearest tree can be ~1000 px off
  return true;
}
/** off to the foot of the trunk, on the side its branch is on */
function goUp(w: World, a: Agent, p: Perch, secs: number): void {
  (a.st = 'toTree'), (a.perch = p), (p.by = a);
  (a.tx = footX(w, a, p)), (a.ty = treeOf(w, p).base);
  a.t = secs;
}
function footX(w: World, a: Agent, p: Perch): number {
  const t = treeOf(w, p);
  return t.x + (Math.sign(p.x - t.x) || 1) * (trunkHalf(t, t.base) + a.size * 0.3);
}
/**
 * 🐒 a fright on the ground: up the nearest tree, which is what trees are for. Not one the fright is in or at the foot
 * of, or one it would have to run past, and not one too far to reach in a dash; then it just runs.
 */
function refuge(w: World, a: Agent): boolean {
  const f = a.fear!;
  for (const t of [...w.trees].sort((m, n) => Math.abs(m.x - a.x) - Math.abs(n.x - a.x))) {
    const d = t.x - a.x;
    if (Math.abs(d) > 500) break;
    const up = Math.abs(f.x - t.x) < 180 && f.y < t.base - 40; // the fright is up in that tree (it just fell out of it)
    const atFoot = Math.abs(f.x - t.x) < 40;
    const between = Math.sign(f.x - a.x) === Math.sign(d) && Math.abs(f.x - a.x) > 40 && Math.abs(f.x - a.x) < Math.abs(d); // a click right on the animal isn't "in the way"
    if (up || atFoot || between) continue;
    const p = t.perches.find((q) => !q.by && q.kind === 'sit'); // the highest branches come first: up high
    if (p) return goUp(w, a, p, 20), (a.fleeT = Math.max(a.fleeT, 7)), true; // still in a panic all the way up (fast, no stops)
  }
  return false;
}

function chooseLand(w: World, a: Agent): void {
  if (a.st === 'toTree' && a.perch?.by === a) (a.perch.by = undefined), (a.perch = undefined); // gave up on the walk: free the branch
  const b = a.sp.beh;
  const lo = landLo(w, a), hi = landHi(w, a);
  const r = R();
  const go = (range: number, gyRange = 30) => {
    a.tx = clamp(a.x + rnd(-1, 1) * range, a.size, w.W - a.size);
    a.ty = clamp(a.gy + rnd(-1, 1) * gyRange, lo, hi);
  };
  // 🗿 got there: stop beside it and look at it a while (land() nods the head now and then)
  const k = a.visit;
  a.visit = undefined;
  if (k && a.st === 'toKeep' && !k.drag && Math.abs(a.x - a.tx) < 16 && Math.abs(a.gy - a.ty) < 10) {
    (a.st = 'admire'), (a.visit = k), (a.face = (Math.sign(k.x - a.x) || a.face) as 1 | -1);
    (a.tx = a.x), (a.ty = a.gy), (a.t = rnd(4, 13));
    return;
  }
  // 🗿 now and then, on its own clock, the next place to go is a keepsake nearby (D-787)
  if (!a.far && KEEP_LAND.has(b) && a.emoji !== '🐜' && !drowsy(w, a) && R() < 0.06) {
    const to = keepNear(w, a, 'land', 650);
    if (to) {
      const side = Math.sign(a.x - to.x) || (R() < 0.5 ? -1 : 1); // stops on the side it came from
      a.visit = to;
      a.st = 'toKeep';
      a.tx = clamp(to.x + side * (to.size * 0.42 + a.size * 0.5 + rnd(0, 10)), a.size, w.W - a.size);
      a.ty = clamp(to.y + rnd(-6, 8), lo, hi);
      a.t = 45; // a long walk is fine; it gives up after this
      return;
    }
  }
  if (drowsy(w, a) && R() < 0.72) {
    // 🌙 night on the meadow: most settle where they stand (the rest potter about a little longer)
    a.st = 'sleep';
    a.t = expT(35);
    a.tx = a.x;
    a.ty = a.gy;
    return;
  }
  switch (b) {
    case 'grazer': case 'goat':
      if (a.emoji === '🐃' && !a.far && r > 0.92) { // 🐃 down to the water for a long wallow (quirks takes over at the edge)
        (a.st = 'toWallow'), (a.tx = clearOfPads(w, a.x, a.size * 0.6)), (a.ty = hi), (a.t = 25);
        break;
      }
      if (a.emoji === '🦬' && !a.far && r > 0.93) { // 🦬 a roll in the dust (quirks)
        (a.st = 'dust'), (a.tx = a.x), (a.ty = a.gy), (a.t = 99);
        break;
      }
      if (a.emoji === '🐫' && !a.far && r < 0.15) { // 🐫 kneels for a long rest (quirks)
        (a.st = 'kneel'), (a.tx = a.x), (a.ty = a.gy), (a.t = expT(18));
        break;
      }
      a.st = r < 0.5 ? 'graze' : r < 0.82 ? 'walk' : r < 0.9 ? 'trot' : r < 0.93 ? 'run' : 'idle';
      if (r > 0.97) (a.st = 'drink'), (a.tx = a.x), (a.ty = hi);
      a.t = a.st === 'graze' ? expT(8) : expT(4);
      go(a.st === 'run' ? 300 : 140);
      break;
    case 'heavy':
      a.st = r < 0.45 ? 'idle' : 'walk';
      a.t = expT(9);
      go(200);
      break;
    case 'walker':
      a.st = r < 0.35 ? 'idle' : r < 0.5 ? 'sit' : r < 0.85 ? 'walk' : 'trot';
      a.t = expT(a.st === 'sit' ? 12 : 5);
      go(220);
      break;
    case 'panda':
      a.st = r < 0.55 ? 'sit' : r < 0.85 ? 'walk' : 'tumble';
      a.t = a.st === 'tumble' ? rnd(1, 1.6) : expT(10);
      go(90);
      break;
    case 'dog':
      a.st = r < 0.2 ? 'sit' : r < 0.45 ? 'walk' : r < 0.6 ? 'trot' : r < 0.75 ? 'zoom' : r < 0.85 ? 'belly' : 'idle';
      a.t = a.st === 'zoom' ? rnd(1.5, 3) : a.st === 'belly' ? rnd(1.2, 2.5) : expT(4);
      go(a.st === 'zoom' ? 400 : 160, 60);
      break;
    case 'cat':
      if (a.emoji === '🐆' && !a.far && r < 0.3 && toTree(w, a)) break; // 🐆 naps up on a branch, not in the grass
      a.st = r < 0.45 ? 'lie' : r < 0.75 ? 'walk' : r < 0.85 ? 'sit' : 'trot';
      a.t = expT(a.st === 'lie' ? 16 : 5);
      go(160);
      break;
    case 'pecker':
      a.st = r < 0.55 ? 'peck' : r < 0.9 ? 'walk' : 'run';
      a.t = expT(a.st === 'peck' ? 3 : 2);
      go(80, 20);
      break;
    case 'peacock':
      a.st = r < 0.12 ? 'display' : r < 0.6 ? 'strut' : 'peck';
      a.t = expT(6);
      go(120);
      break;
    case 'hopper':
      a.st = r < 0.5 ? 'idle' : r < 0.8 ? 'walk' : 'dash';
      a.t = expT(3);
      go(150, 40);
      break;
    case 'darter':
      a.st = r < 0.55 ? 'freeze' : 'dash'; // dash… freeze… dash
      a.t = a.st === 'dash' ? rnd(0.3, 0.9) : expT(2.5);
      go(120, 30);
      break;
    case 'hedgehog':
      a.st = r < 0.5 ? 'idle' : 'walk';
      a.t = expT(6);
      go(50, 15);
      break;
    case 'slither':
      a.st = r < 0.5 ? 'idle' : 'walk';
      a.t = expT(7);
      go(120, 20);
      break;
    case 'caterpillar':
      a.st = r < 0.6 ? 'idle' : 'inch';
      a.t = expT(12);
      go(16, 4);
      break;
    case 'cricket': case 'ladybug':
      a.st = r < 0.7 ? 'idle' : 'walk';
      if (b === 'ladybug' && r > 0.93) {
        a.med = 'air'; // short flight
        a.vy = -40;
        a.t = rnd(2, 5);
        a.st = 'flit';
        return;
      }
      a.t = expT(5);
      go(40, 15);
      break;
    case 'climber':
      if (!a.far && r < 0.3 && toTree(w, a)) break;
      a.st = r < 0.6 ? 'walk' : 'sit';
      a.t = expT(6);
      go(160);
      break;
    case 'seal':
      a.st = r < 0.75 ? 'haul' : 'flop';
      a.t = expT(14);
      go(40, 4);
      break;
    case 'penguin':
      a.st = r < 0.5 ? 'idle' : 'waddle';
      a.t = expT(6);
      go(90, 10);
      break;
    case 'wader':
      a.st = r < 0.7 ? 'idle' : r < 0.95 ? 'walk' : 'peck';
      a.t = expT(9);
      go(70, 6);
      break;
    default:
      a.st = r < 0.5 ? 'idle' : 'walk';
      a.t = expT(6);
      go(100, 10);
  }
  if (a.st === 'freeze' || a.st === 'idle' || a.st === 'sit' || a.st === 'lie' || a.st === 'haul' || a.st === 'graze' || a.st === 'peck') (a.tx = a.x), (a.ty = a.gy);
  if (a.st === 'flop') a.tx = clamp(a.x + rnd(-30, 30), a.size, w.W - a.size);
}

/** 🌳 sitting or hanging on a branch: it moves with the branch in the wind */
function ride(w: World, a: Agent, p: Perch): void {
  if (p.br === undefined) return;
  const t = treeOf(w, p), b = t.branches[p.br];
  const [dx, dy] = swayAt(t, p.br + 1, clamp((a.x - t.x) / (b.x1 - t.x), 0, 1), w.time);
  (a.x += dx), (a.y += dy);
}

function tree(w: World, a: Agent, dt: number): void {
  // 🦥 hangs and barely moves · 🐨 hugs the trunk · 🐵 climbs down to play · 🦉 / 🐦 perch and take off · 🦇 hangs upside down
  const b = a.sp.beh;
  const p = a.perch!;
  a.t -= dt;
  const climbs = climbsTrees(a);
  if (climbs && CLIMBING.has(a.st)) return climb(w, a, p, dt); // (before the resets below: a climb eases its own pose)
  a.ang = b === 'bat' ? Math.PI : 0;
  a.sx = 1;
  const base = p.kind === 'hang' ? p.y + a.size * 0.45 : p.kind === 'trunk' ? p.y : p.y - a.size * 0.42;
  if (b === 'sloth') {
    // inches along its branch over minutes, sways a hair
    if (a.t <= 0) (a.tx = clamp(p.x + rnd(-14, 14), p.treeX - 90, p.treeX + 96)), (a.t = expT(40));
    a.x += clamp(a.tx - a.x, -1, 1) * 0.8 * dt;
    a.y = base;
    a.ang = (R() - 0.5) * 0.004 + Math.sin((a.phase += dt * 0.15)) * 0.04;
    return;
  }
  if (b === 'koala') {
    a.y += (base - a.y) * Math.min(1, dt);
    a.x = p.x;
    if (a.t <= 0) (a.t = expT(60)), (a.y -= rnd(-3, 3));
    return;
  }
  a.x = p.x;
  a.y = base;
  a.sy = 1 + (R() < dt * 0.6 ? -0.06 : 0);
  if (a.emoji === '🐆') (a.sy = 0.86 + Math.sin(w.time * 1.3 + a.quirk * 6.28) * 0.025), (a.y = base + a.size * 0.07); // draped over the branch, breathing
  ride(w, a, p);
  if (a.t <= 0 && drowsy(w, a) && R() < 0.85) a.t = expT(25); // roosting: sleeps on (now and then one still stretches its wings)
  // a fright up a tree: a climber stays put (up there IS the safe place); fliers take off
  const leave = a.t <= 0 || (!climbs && a.fleeT > 0 && a.fear) || (a.hunt && !a.far);
  if (!leave) return;
  if (climbs) return void ((a.st = 'back'), (a.clim = undefined));
  p.by = undefined;
  a.perch = undefined;
  pondStats.takeoffs++;
  a.med = 'air';
  a.vy = -40;
  a.vx = rnd(-1, 1) * 60;
  a.t = expT(b === 'owl' ? 8 : 6);
  a.st = 'fly';
}

const CLIMBING = new Set(['climb', 'onto', 'out', 'back', 'off', 'descend']);
const climbsTrees = (a: Agent): boolean => a.sp.beh === 'climber' || a.emoji === '🐆';
const treeOf = (w: World, p: Perch): Tree => w.trees.find((t) => t.x === p.treeX) ?? w.trees[0];

/**
 * 🐒 / 🦧 / 🐆 up a tree the way they really do it: a spring onto the bark, then strides (reach, pull, grip; now and
 * then a stop to look round), hugging the side of the trunk its branch is on, belly to the bark. Under the branch it
 * scrambles up on top and walks out along the wood, following its curve. Down is the same backwards, slower and more
 * careful: all back down nose up (a head-first 🐆 looked like it was falling: the emoji can't show the grip); the last
 * bit is a hop, the 🐆 leaps off from higher up, as big cats do.
 */
function climb(w: World, a: Agent, p: Perch, dt: number): void {
  const t = treeOf(w, p);
  const br = t.branches[p.br ?? 0];
  const side = (Math.sign(p.x - t.x) || 1) as 1 | -1;
  const s = a.size;
  const front = a.sp.face === 'F'; // 🦧 faces us: it climbs upright, no side-on tilt
  const leopard = a.emoji === '🐆';
  const scared = a.fleeT > 0;
  const hug = (y: number) => t.x + side * (trunkHalf(t, y) + s * (front ? 0.12 : 0.24)); // body centre, belly on the bark
  const onWood = (x: number) => branchY(t, br, x) - 4.5 - s * 0.42; // standing on top of the branch
  const woodAng = (x: number) => Math.atan2(onWood(x + side * 4) - onWood(x), 4); // nose up where it rises (draw mirrors it)
  const joinX = t.x + side * (trunkHalf(t, br.y + 12) + s * 0.3); // where it steps up onto the branch
  const topY = br.y + 12 + s * 0.12; // clinging just under the branch, head at its level
  const hopY = t.base - s * (leopard ? 1.8 : 1.3); // low enough to hop down
  const upAng = front ? 0 : -1.2;
  const period = (leopard ? 0.6 : front ? 0.95 : 0.42) * (scared ? 0.7 : 1);
  const stride = s * (leopard ? 0.3 : front ? 0.26 : 0.5);
  const walkV = (leopard ? 30 : front ? 22 : 45) * (scared ? 1.6 : 1);
  const c = (a.clim ??= { k: 1, y0: a.y, dy: 0, hold: 0, x0: a.x, a0: a.ang });
  const restart = () => (a.clim = { k: 0, y0: a.y, dy: 0, hold: 0, x0: a.x, a0: a.ang });
  const hand = (c.n ?? 0) % 2 ? 1 : -1; // 🦧 hand over hand: leans to one side, then the other
  const wobble = (to: number) => (a.ang += (to + (front ? 0.12 * hand * Math.sin(Math.PI * c.k) : 0.07 * Math.sin(2 * Math.PI * c.k)) - a.ang) * Math.min(1, dt * 8));
  // one stride: reach (body long), pull (body short), grip. Never a steady lift
  const strides = (dir: -1 | 1, until: number, slow: number): boolean => {
    if (c.hold > 0) return (c.hold -= dt), false;
    c.k += dt / (period * slow);
    if (c.k >= 1) {
      c.k = 0;
      c.n = (c.n ?? 0) + 1;
      c.y0 = a.y;
      c.dy = stride * rnd(0.7, 1.2) * (dir < 0 && a.y > t.base - s * 0.6 ? 1.6 : 1); // the first one up is a spring onto the bark
      if (!scared && R() < 0.12) c.hold = rnd(0.4, 1.3); // a stop to look round
    }
    const pull = smooth(Math.min(1, c.k / 0.6));
    a.y = dir < 0 ? Math.max(until, c.y0 - c.dy * pull) : Math.min(until, c.y0 + c.dy * pull);
    a.x += (hug(a.y) + (front ? hand * 3 : side * 1.5) * Math.sin(Math.PI * pull) - a.x) * Math.min(1, dt * 12); // swings out a hair with each pull
    a.sx = front ? 1 : 1 + 0.06 * Math.cos(Math.PI * pull);
    a.sy = front ? 1 + 0.05 * Math.cos(Math.PI * pull) : 1;
    return a.y === until;
  };
  // along the top of the branch, feet on the wood
  const walk = (to: number): boolean => {
    const dx = to - a.x;
    a.x += Math.sign(dx) * Math.min(Math.abs(dx), walkV * dt);
    a.phase += dt * (walkV / (s * 0.3));
    a.y = onWood(a.x) - Math.abs(Math.sin(a.phase)) * 1.5;
    a.ang += (woodAng(a.x) - a.ang) * Math.min(1, dt * 8);
    (a.sx = 1), (a.sy = 1);
    return Math.abs(dx) < 0.5;
  };
  // the scramble between bark and branch: a short arc, the body swings round from upright to level
  const scramble = (x1: number, y1: number, ang1: number, secs: number): boolean => {
    c.k = Math.min(1, c.k + dt / (secs * (scared ? 0.7 : 1)));
    const k = smooth(c.k);
    a.x = c.x0 + (x1 - c.x0) * k;
    a.y = c.y0 + (y1 - c.y0) * k - s * 0.12 * Math.sin(Math.PI * k);
    a.ang = c.a0 + (ang1 - c.a0) * k;
    return c.k >= 1;
  };
  switch (a.st) {
    case 'climb':
      if (!front) a.face = (-side) as 1 | -1; // belly to the bark
      wobble(upAng);
      if (strides(-1, topY, 1)) (a.st = 'onto'), restart();
      return;
    case 'onto':
      if (c.k > 0.5) a.face = side; // out along the branch
      if (scramble(joinX, onWood(joinX), woodAng(joinX), 0.45)) a.st = 'out';
      return;
    case 'out':
      a.face = side;
      if (walk(p.x)) (a.st = 'sit'), (a.t = leopard ? expT(40) : expT(10) + (scared ? 8 : 0)), (a.clim = undefined), (a.y = p.y - a.size * 0.42), (a.ang = 0);
      return;
    case 'back':
      a.face = (-side) as 1 | -1;
      if (walk(joinX)) (a.st = 'off'), restart();
      return;
    case 'off':
      if (scramble(hug(topY), topY, upAng, 0.55)) (a.st = 'descend'), (a.clim = { k: 1, y0: a.y, dy: 0, hold: 0, x0: a.x, a0: a.ang });
      return;
    case 'descend':
      wobble(upAng);
      if (!strides(1, hopY, 1.15)) return;
      // the last bit: a push off the bark, a hop down, away from the trunk
      p.by = undefined;
      a.perch = undefined;
      a.clim = undefined;
      a.face = side;
      a.med = 'jump';
      a.jumpTo = 'land';
      a.landY = clamp(t.base + rnd(-6, 10), landLo(w, a), landHi(w, a));
      a.vx = side * rnd(40, 70);
      a.vy = -rnd(40, 80);
      a.drop = { y0: a.y, how: 'hop' };
      return;
  }
}

/** 👆 startled up a tree: a 🐒 / 🦧 loses its grip and falls, a 🐆 jumps down. Either way it lands on its feet and runs. */
function dropOff(w: World, a: Agent, from: Agent): void {
  const p = a.perch!;
  const t = treeOf(w, p);
  p.by = undefined;
  a.perch = undefined;
  a.clim = undefined;
  const away = Math.sign(a.x - from.x) || Math.sign(a.x - t.x) || 1;
  const leap = a.emoji === '🐆';
  a.med = 'jump';
  a.jumpTo = 'land';
  a.landY = clamp(t.base + rnd(-8, 8), landLo(w, a), landHi(w, a));
  a.vx = away * (leap ? rnd(90, 130) : rnd(15, 40));
  a.vy = leap ? -rnd(90, 140) : rnd(-50, 0);
  if (leap) setFace(a, a.vx, 1);
  a.drop = { y0: a.y, how: leap ? 'leap' : 'fall' };
  if (a.hunt) endHunt(a);
  a.fear = from;
  a.fleeT = Math.max(a.fleeT, 3.5); // still scared when it lands: it runs
}

// ---- 🐉 fire ---------------------------------------------------------------------------------------------------------
const FIRE_IN = 0.55, FIRE_OUT = 1.5; // a breath in (chest up, smoke at the nostrils), then the blast
/** Everything flees the fire — except 🐨 and 🦥 (can't be bothered) and 🪼 (no brain). 🛸 Moma / 👽 Lazer aren't creatures at all. */
const UNFAZED = new Set(['🐨', '🦥', '🪼']);
/** Where the fire leaves the mouth, and which way (a slow sweep, ~30° below level). */
function fireMouth(a: Agent): [number, number, number, number] {
  const s = a.size * a.scale;
  const th = 0.5 + Math.sin((a.fire?.t ?? 0) * 5.3) * 0.09;
  return [a.x + a.face * s * 0.4, a.y - s * 0.12, a.face * Math.cos(th), Math.sin(th)];
}
/** 1 at full roar: the jet builds in a blink and tails off at the end of the breath. */
const firePower = (a: Agent): number => {
  const u = ((a.fire?.t ?? 0) - FIRE_IN) / FIRE_OUT;
  return u <= 0 || u >= 1 ? 0 : Math.min(1, u * 8) * Math.min(1, (1 - u) * 5);
};
/**
 * 🐉 now and then (about once a minute): it slows, rears and fills its chest, then a long jet of fire goes down across
 * the meadow — white-hot at the mouth, yellow, orange, red, then smoke that rolls up and away; sparks fall out of it.
 * The meadow runs: the ones next to it first, the panic spreading outward (see UNFAZED for who stays put).
 */
function dragonFire(w: World, a: Agent, dt: number): void {
  const s = a.size * a.scale;
  if (!a.fire) {
    // a countdown, not a dice roll (dice gave 3–4 minute droughts): due every 25–50 s, first one soon after you open the
    // pond; once due it waits for a good spot (over the middle of the meadow, flying, not spooked)
    a.fireIn = (a.fireIn ?? rnd(6, 15)) - dt;
    if (a.fireIn > 0 || a.far || a.fleeT > 0 || a.x < w.W * 0.18 || a.x > w.W * 0.82 || Math.abs(a.vx) < 8) return;
    a.fireIn = rnd(25, 50);
    a.fire = { t: 0, scare: spawn('🔥', '', FALLBACK, 24, '', false, 0), ran: new Set() }; // what the meadow runs from: the spot the fire hits
    a.ty = a.y; // holds its height
  }
  const f = a.fire;
  f.t += dt;
  a.tx = a.x + a.face * 200; // straight on, no turning mid-breath
  a.t = Math.max(a.t, 0.5);
  const [mx, my, dx, dy] = fireMouth(a);
  if (f.t < FIRE_IN) {
    if (R() < dt * 14) w.fx.push({ kind: 'smoke', x: mx, y: my, vx: a.vx + a.face * rnd(4, 18), vy: -rnd(8, 20), life: 0, max: rnd(0.8, 1.4), r: s * rnd(0.035, 0.06), seed: rnd(0, 6.283) });
    return;
  }
  const power = firePower(a);
  if (f.t >= FIRE_IN + FIRE_OUT) {
    a.fire = undefined;
    return;
  }
  const k = s / 70;
  const n = w.fx.length > 520 ? 0 : Math.floor(115 * dt * power + R());
  for (let i = 0; i < n; i++) {
    const sp = rnd(280, 430) * k * (0.6 + 0.4 * power);
    const side = rnd(-1, 1) * sp * 0.13; // a tight cone at the mouth; the drag opens it up
    w.fx.push({ kind: 'fire', x: mx + rnd(-1, 1) * s * 0.03, y: my + rnd(-1, 1) * s * 0.03, vx: dx * sp - dy * side + a.vx, vy: dy * sp + dx * side, life: 0, max: rnd(0.55, 0.95), r: s * rnd(0.05, 0.09), seed: rnd(0, 6.283) });
  }
  if (R() < dt * 18 * power) {
    const sp = rnd(150, 330) * k;
    w.fx.push({ kind: 'ember', x: mx, y: my, vx: dx * sp + rnd(-40, 40), vy: dy * sp + rnd(-70, 20), life: 0, max: rnd(0.7, 1.5), r: rnd(0.7, 1.5) });
  }
  // 🏃 the meadow near the fire runs (near and far meadow): a wave of panic out from where it lands, up to FIRE_REACH.
  // Each runs only until it's far enough away (see `land`), then stops and turns to watch — nobody piles up at the edges.
  const g = f.scare;
  g.x = clamp(mx + dx * 130 * k, 0, w.W);
  g.gy = g.y = (w.geo.sky + 20 + w.geo.bank) / 2;
  const wave = Math.min(FIRE_REACH, 80 + (f.t - FIRE_IN) * 800);
  for (const o of w.agents) {
    if (f.ran.has(o) || o.sp.beh === 'dragon' || UNFAZED.has(o.emoji) || !seesFire(w, o)) continue;
    const d = Math.abs(o.x - g.x);
    if (d > wave) continue;
    f.ran.add(o); // one run each per breath (it doesn't keep re-scaring the ones that already got clear)
    if (o.med === 'land') {
      frighten(o, g, 6); // the cap: on land the distance ends the run long before this
      o.safe = Math.max(FIRE_SAFE + o.quirk * 90, d + 110); // the closer it was, the shorter the run; never just a step
    } else frighten(o, g, rnd(2, 3.5)); // birds scatter up and away, ducks paddle off, fish dive, 🐙 / 🦑 jet and ink
  }
}
/** Who notices the fire: everything on land, in the air, in the tree, on the water, and the home water's shallows. */
const seesFire = (w: World, o: Agent): boolean =>
  o.med !== 'water' && o.med !== 'floor' ? true : o.band === 0 && o.y < w.geo.surface + 170;
const FIRE_REACH = 400; // px either side of where the fire lands: who notices and runs
const FIRE_SAFE = 230; // px: far enough to stop and look back (each animal adds a bit of its own nerve)

/**
 * 🐉 flight: big and heavy, so nothing about it is sudden. Long sweeping passes across the whole sky; speed and height
 * change through smooth accelerations (momentum); the wings beat in a steady rhythm while it climbs or turns and it
 * glides the rest of the time; the body bobs with each beat and pitches with its path. Turning round = swinging
 * toward you (edge-on, a touch bigger) instead of flipping; it turns before the edge, never wraps round.
 */
function dragonFly(w: World, a: Agent, dt: number): void {
  const hiY = airHi(w, a), loY = airLo(w, a);
  const s = a.size * a.scale;
  const swoopY = Math.max(loY, w.geo.bank - s * 0.55); // a low pass right over the meadow
  // where to next, height-wise: mostly the open sky, now and then a long swoop down low (it has to beat hard to climb back)
  const height = () => (R() < 0.35 ? rnd((loY + swoopY) / 2, swoopY) : R() < 0.5 ? rnd(hiY, hiY + (loY - hiY) * 0.4) : rnd(hiY, loY));
  a.t -= dt;
  dragonFire(w, a, dt);
  const firing = !!a.fire;
  const margin = Math.min(w.W * 0.2, s * 0.8 + 40);
  const turnBack = (a.x < margin && a.tx < a.x) || (a.x > w.W - margin && a.tx > a.x);
  if (!firing && (a.t <= 0 || Math.abs(a.tx - a.x) < 40 || turnBack)) {
    // the next pass: mostly carries on the way it's going, all the way across; turns round near the edges
    const right = a.x < w.W * 0.3 ? true : a.x > w.W * 0.7 ? false : R() < 0.75 ? a.vx >= 0 : a.vx < 0;
    const lo = right ? Math.min(w.W - margin, Math.max(a.x + 250, w.W * 0.55)) : margin;
    const hi = right ? w.W - margin : Math.max(margin, Math.min(a.x - 250, w.W * 0.45));
    a.tx = rnd(lo, hi);
    a.ty = height();
    a.t = expT(8);
  }
  if (!firing && R() < dt * 0.4) a.ty = height(); // climbs and swoops along the way
  const V = pxs(a.sp.cruise) * 2.1 * (a.far ? 0.6 : 1) * (firing ? 0.3 : 1) * (a.fleeT > 0 ? 1.5 : 1); // ~120 px/s
  let dir = Math.sign(a.tx - a.x) || a.face;
  if (a.fleeT > 0 && a.fear) dir = Math.sign(a.x - a.fear.x) || dir;
  const ax = a.vx * dir < 0 || firing ? 150 : 60; // banking round / braking to breathe fire: firm · speeding up or slowing: gentle
  a.vx += clamp(dir * V - a.vx, -ax * dt, ax * dt);
  // height: dives are quick (it folds a little and drops), climbs are slow, hard work; and a slow swell on top, so it's
  // never quite flying a ruler-straight line
  const wantVy = clamp((a.ty - a.y) * 1.1, -60, 110) + (firing ? 0 : Math.sin(w.time * 0.9 + a.quirk * 6.3) * 22);
  a.vy += clamp(wantVy - a.vy, -75 * dt, 120 * dt);
  // wings: work harder climbing, turning or hovering for the fire; glide when cruising level or sinking
  const effort = clamp(0.2 + -a.vy / 35 + (1 - Math.abs(a.vx) / (V + 1)) * 0.8 + (firing ? 0.6 : 0), 0, 1);
  a.flapT += (effort - a.flapT) * Math.min(1, dt * 2); // (for the 🐉, flapT = how hard the wings work, 0…1)
  const dph = dt * 2 * Math.PI * (0.6 + 0.9 * a.flapT); // ~0.6–1.5 beats a second
  a.phase += dph;
  const amp = 6 * a.flapT * (s / 70);
  a.x += a.vx * dt;
  a.y += a.vy * dt + Math.cos(a.phase) * amp * dph; // each downstroke lifts it
  if (a.y < hiY - amp) (a.y = hiY - amp), (a.vy = Math.max(0, a.vy));
  if (a.y > swoopY) (a.y = swoopY), (a.vy = Math.min(0, a.vy));
  a.x = clamp(a.x, -s * 0.3, w.W + s * 0.3);
  if (!firing) setFace(a, a.vx, 2);
  a.turn = firing ? a.face : clamp(a.vx / (V * 0.55 + 1), -1, 1); // swings edge-on as it turns round
  // body: pitch follows the path (eased), a nod with each beat; the downstroke squashes it a hair
  const pitch = clamp(Math.atan2(a.vy, Math.abs(a.vx) + 25) * 0.9, -0.45, 0.55) - Math.cos(a.phase) * 0.05 * a.flapT;
  a.tilt += (pitch - a.tilt) * Math.min(1, dt * 4);
  a.ang = a.tilt;
  const near = 1 + 0.1 * (1 - Math.abs(a.turn)); // swinging toward you
  a.sy = (1 - Math.sin(a.phase) * 0.06 * a.flapT) * near;
  a.sx = (1 + Math.sin(a.phase) * 0.02 * a.flapT) * near;
  if (a.fire) {
    // rears back as the chest fills, then the head snaps forward and down with the blast
    const ft = a.fire.t, end = FIRE_IN + FIRE_OUT;
    a.ang += ft < FIRE_IN ? -0.22 * Math.sin((ft / FIRE_IN) * 1.571) : -0.22 + 0.56 * Math.min(1, (ft - FIRE_IN) * 6) * Math.min(1, (end - ft) * 4 + 0.4);
    if (ft < FIRE_IN) a.sy *= 1 + 0.07 * (ft / FIRE_IN);
  }
}

function air(w: World, a: Agent, dt: number): void {
  // flight = gravity + wing beats at random moments (not a metronome) + glides; bats & butterflies zig-zag
  const b = a.sp.beh;
  if (b === 'dragon') return dragonFly(w, a, dt);
  const hiY = airHi(w, a), loY = airLo(w, a);
  a.t -= dt;
  if (a.st !== 'toGround' && a.st !== 'toPerch') a.ty = clamp(a.ty, hiY, loY); // (a 🦆 just off the water still aims where it sat)
  const far = a.far ? 0.6 : 1;
  const landing = a.st === 'toPerch' || a.st === 'toGround';
  if (a.t <= 0 || (!landing && !a.ring && Math.hypot(a.tx - a.x, a.ty - a.y) < 10)) {
    if (a.perch && a.st === 'toPerch') (a.perch.by = undefined), (a.perch = undefined); // gave up on that branch: free it
    a.tx = rnd(-40, w.W + 40);
    a.ty = rnd(hiY, loY);
    a.t = b === 'bat' ? rnd(0.3, 0.9) : b === 'butterfly' ? rnd(0.6, 2) : b === 'bee' ? rnd(0.5, 2.5) : expT(5);
    // time to sit down?
    if (!a.far && !a.hunt) {
      const r = R();
      const dz = drowsy(w, a); // bedtime: straight to a branch, or down into the grass
      const perchP = dz ? 0.9 : b === 'owl' ? (w.night > 0.65 ? 0.15 : 0.5) : b === 'bat' && w.night > 0.65 ? 0.1 : 0.22;
      const p = (b === 'bird' || b === 'owl' || b === 'bat') && r < perchP ? freePerch(w, a.x, [b === 'bat' ? 'hang' : 'sit']) : undefined;
      if (p) {
        p.by = a;
        a.perch = p;
        a.st = 'toPerch';
        a.tx = p.x;
        a.ty = p.kind === 'hang' ? p.y + a.size * 0.45 : p.y - a.size * 0.42;
        a.t = 45; // long enough to cross the whole pond to the tree
      } else if ((b === 'butterfly' || b === 'bird' || b === 'bee' || b === 'ladybug') && (dz || r < 0.3)) {
        a.st = 'toGround';
        a.tx = rnd(a.size, w.W - a.size);
        a.ty = rnd(landLo(w, a), landHi(w, a));
        a.t = 20;
      } else if (b === 'ladybug') {
        a.st = 'toGround';
        a.ty = rnd(landLo(w, a), landHi(w, a));
      } else a.st = 'fly';
    }
  }
  let speed = pxs(a.sp.cruise) * far;
  let [dvx, dvy] = toward(a, a.tx, a.ty, speed);
  if (a.hunt?.target) {
    const p = a.hunt.target;
    // 🦉 glides over, drops on the mouse… and comes up empty
    const wet = p.med === 'water' || p.med === 'surface';
    const ty = wet ? Math.min(p.y, w.geo.surface - a.size * 0.3) : p.y - (b === 'owl' ? 4 : 0); // 🦅 talons skim the water, the body stays dry
    [dvx, dvy] = toward(a, p.x, ty, pxs(a.sp.burst));
    if (wet && Math.abs(p.x - a.x) < a.size * 0.6 && a.y > w.geo.surface - a.size * 0.6) (splash(w, a.x, 30), miss(w, a, p), (a.vy = -140));
    else if (Math.hypot(p.x - a.x, p.y - a.y) < (a.size + p.size) * 0.45) miss(w, a, p);
  }
  if (a.fleeT > 0 && a.fear) [dvx, dvy] = fleeVec(a);
  if (!a.ring && flock(w, a, 120, tmp)) (dvx += tmp[0] * 0.6), (dvy += tmp[1] * 0.6);
  const wings = WINGS[a.emoji] ?? (b === 'owl' ? WINGS['🦉'] : b === 'duck' ? WINGS['🦆'] : b === 'bird' ? WINGS['🐦'] : undefined);
  if (wings) birdFly(w, a, dvx, dvy, wings, dt, hiY, loY);
  else bugFly(w, a, dvx, dvy, dt, hiY, loY);
  // final approach: wings spread, brake, settle onto the branch / the grass
  if ((a.st === 'toPerch' || a.st === 'toGround') && Math.hypot(a.tx - a.x, a.ty - a.y) < 46) {
    const k = Math.min(1, dt * 4);
    a.x += (a.tx - a.x) * k;
    a.y += (a.ty - a.y) * k;
    a.vx *= 1 - k;
    a.vy *= 1 - k;
    a.sy = 1;
  }
  airArrive(w, a, dt);
}

/** How each kind of bird flies: wingbeats a second, how long it beats / glides, songbird bounding, how fast it changes height. */
interface Wings { hz: number; burst: [number, number]; pause: [number, number]; bound: boolean; acc: number; squash: number }
const WINGS: Record<string, Wings> = {
  '🐦': { hz: 7, burst: [0.25, 0.5], pause: [0.2, 0.45], bound: true, acc: 260, squash: 0.12 }, // a few quick beats, wings tucked, a dip: the bouncy songbird path
  '🦜': { hz: 5, burst: [1.5, 4], pause: [0.25, 0.6], bound: false, acc: 220, squash: 0.1 }, // steady, fast, straight
  '🦅': { hz: 2, burst: [0.6, 1.3], pause: [3, 8], bound: false, acc: 160, squash: 0.08 }, // soars: a few slow strokes, long glides
  '🦉': { hz: 2.6, burst: [0.7, 1.5], pause: [0.8, 2], bound: false, acc: 160, squash: 0.1 }, // slow deep beats, silent glides
  '🦆': { hz: 5.5, burst: [3, 7], pause: [0.2, 0.5], bound: false, acc: 200, squash: 0.1 }, // ducks and geese never stop beating for long
  '🕊️': { hz: 4.5, burst: [1, 2.5], pause: [0.4, 1], bound: false, acc: 210, squash: 0.1 }, // doves: clappy beats, short glides
};

/**
 * Birds: no more kicks. Height changes through smooth acceleration (a glide can sink but hardly climb — a bird that
 * needs height starts beating), the wings beat at their own speed and stop for glides, the body squashes with each
 * beat and pitches with its path (eased). Songbirds bound: up on a burst of beats, a dip with wings tucked.
 */
function birdFly(w: World, a: Agent, dvx: number, dvy: number, P: Wings, dt: number, hiY: number, loY: number): void {
  const g = (a.wing ??= { on: true, left: rnd(...P.burst), amt: 1, bobV: 0, bob: 0 });
  if (!g.on && !P.bound && dvy < -25) g.left = Math.min(g.left, 0.08); // needs to climb: wings back to work
  g.left -= dt;
  if (g.left <= 0) (g.on = !g.on), (g.left = rnd(...(g.on ? P.burst : P.pause)));
  g.amt += ((g.on ? 1 : 0) - g.amt) * Math.min(1, dt * 8);
  steer(a, dvx, a.vy, 2, dt);
  const want = g.on || P.bound ? dvy : Math.max(dvy, 8); // gliding: a gentle sink at best
  a.vy += clamp(want - a.vy, -P.acc * dt, P.acc * dt);
  a.vy = clamp(a.vy, -160, 220);
  if (P.bound) {
    g.bobV += ((g.on ? -150 : 170) - g.bob * 6 - g.bobV * 0.8) * dt;
    g.bob += g.bobV * dt;
  } else (g.bobV *= 1 - Math.min(1, dt * 4)), (g.bob = 0);
  a.x += a.vx * dt;
  a.y += (a.vy + g.bobV) * dt;
  if (a.y < hiY) (a.y = hiY), (a.vy = Math.max(0, a.vy));
  // too low (just took off from the water, or got pushed down): climb back up smoothly, no snapping
  if (a.y > loY && ((a.st !== 'toGround' && a.st !== 'toPerch' && !a.hunt) || a.fleeT > 0)) a.vy = Math.min(a.vy, -Math.min(70, 20 + (a.y - loY) * 3));
  if (a.fleeT > 0 && a.y > w.geo.bank - a.size * 0.3) (a.vy = Math.min(a.vy, -60)), (a.y += (w.geo.bank - a.size * 0.3 - a.y) * Math.min(1, dt * 5)); // a fright never sends it into the ground or the pond (up and away, not a snap)
  if (a.x < -60) a.x = w.W + 50; // off the screen: comes back round the other side
  if (a.x > w.W + 60) a.x = -50;
  setFace(a, a.vx, 3);
  a.phase += dt * 2 * Math.PI * P.hz * g.amt; // the wings hold still in a glide
  const tuck = P.bound ? 1 - g.amt : 0; // songbird between bursts: wings folded, body sleek
  a.sy = (1 - Math.sin(a.phase) * P.squash * g.amt) * (1 - 0.05 * tuck);
  a.sx = 1 + 0.05 * tuck;
  const want2 = a.sp.face === 'F' ? clamp(a.vx / 400, -0.2, 0.2) : clamp(Math.atan2(a.vy + g.bobV, Math.abs(a.vx) + 20) * 0.5, -0.5, 0.5);
  a.ang += (want2 - a.ang) * Math.min(1, dt * 6);
}

/** Bats, butterflies, bees, ladybugs: quick, jerky little fliers (that's how they really go). */
function bugFly(w: World, a: Agent, dvx: number, dvy: number, dt: number, hiY: number, loY: number): void {
  const b = a.sp.beh;
  // horizontal: steer; vertical: real-ish lift
  steer(a, dvx, a.vy, b === 'bat' ? 6 : 2, dt);
  const glide = b === 'owl' || a.emoji === '🦅' ? 0.55 : 1;
  a.vy += 180 * glide * dt; // gravity (gliders sink slower)
  a.flapT -= dt;
  const below = a.y > a.ty + 4;
  const flapChance = a.emoji === '🦅' ? 1.5 : b === 'bee' ? 40 : b === 'bat' ? 14 : b === 'butterfly' ? 6 : b === 'owl' ? 2 : 5;
  if ((below || (a.vy > 60 && a.y > a.ty - 30)) && a.flapT <= 0 && R() < dt * flapChance * (below ? 2 : 1)) { // beat only to climb or to stop a drop near its height
    const strength = b === 'bee' ? 30 : b === 'butterfly' ? rnd(40, 80) : b === 'bat' ? rnd(50, 90) : rnd(55, 85);
    a.vy -= strength * (dvy < 0 ? 1.2 : 0.8);
    a.flapT = b === 'bee' ? 0.02 : 0.12; // the downstroke
  }
  if (b === 'bee' || b === 'butterfly') (a.vx += (R() - 0.5) * (b === 'bee' ? 90 : 120) * dt * 10), (a.vy += (R() - 0.5) * 40 * dt * 10); // jitter / flutter
  a.vy = clamp(a.vy, -200, 200);
  a.x += a.vx * dt;
  a.y += a.vy * dt;
  if (a.y < hiY) (a.y = hiY), (a.vy = Math.abs(a.vy) * 0.3);
  if (a.y > loY && ((a.st !== 'toGround' && a.st !== 'toPerch' && !a.hunt) || a.fleeT > 0)) (a.y += (loY - a.y) * Math.min(1, dt * 6)), (a.vy = Math.min(a.vy, -Math.abs(a.vy) * 0.3 - 20)); // back up to its height (no snap)
  if (a.x < -60) a.x = w.W + 50;
  if (a.x > w.W + 60) a.x = -50;
  setFace(a, a.vx, 3);
  // body: banks into turns, wings squash on the downstroke
  const down = a.flapT > 0;
  a.sy = down ? 0.86 : 1;
  a.sx = b === 'butterfly' ? (down ? 0.55 : 1) : 1;
  a.ang = a.sp.face === 'F' ? clamp(a.vx / 400, -0.2, 0.2) : clamp(Math.atan2(a.vy, Math.abs(a.vx) + 20) * 0.5, -0.5, 0.5);
}

/** Landed on its branch / in the grass; 🦆 back down on the water. */
function airArrive(w: World, a: Agent, dt: number): void {
  const b = a.sp.beh;
  if (a.st === 'toPerch' && a.perch && Math.hypot(a.tx - a.x, a.ty - a.y) < 8) {
    pondStats.perches++;
    a.med = 'tree';
    a.vx = a.vy = 0;
    a.st = 'sit';
    a.t = expT(b === 'owl' ? 40 : b === 'bat' ? 30 : 12);
  }
  if (a.st === 'toGround' && Math.hypot(a.tx - a.x, a.ty - a.y) < 8) {
    a.med = 'land';
    a.gy = a.ty + a.size * a.scale * 0.42;
    a.vx = a.vy = 0;
    a.st = b === 'bird' ? 'peck' : 'idle';
    a.t = expT(b === 'butterfly' ? 6 : 4);
    if (drowsy(w, a)) (a.st = 'sleep'), (a.t = expT(35));
  }
  if (b === 'duck' && !w.orcas?.length && R() < dt * 0.15 && a.y > w.geo.surface - 80) {
    // 🦆 back down on the water with a skid
    a.med = 'surface';
    a.vy = 0;
    a.st = 'drift';
    a.t = expT(8);
    splash(w, a.x, 14);
  }
}

/** Land creatures that fly away (birds on the ground) or ducks on the bank: back to their element. */
function landTakeoff(w: World, a: Agent): boolean {
  const b = a.sp.beh;
  const flier = b === 'bird' || b === 'butterfly' || b === 'bee' || b === 'owl' || b === 'bat' || b === 'ladybug' || b === 'dragon';
  if (flier && a.t <= 0 && !(a.fleeT > 0) && drowsy(w, a) && R() < 0.85) (a.st = 'sleep'), (a.t = expT(30)); // asleep in the grass till morning
  if (flier && (a.t <= 0 || (a.fleeT > 0 && a.fear))) {
    a.med = 'air';
    a.vy = -80;
    a.vx = rnd(-1, 1) * 40;
    a.st = 'fly';
    a.t = expT(5);
    return true;
  }
  if (climbsTrees(a) && a.st === 'toTree' && a.perch) {
    if (Math.abs(footX(w, a, a.perch) - a.x) < 8 && Math.abs(a.gy - treeOf(w, a.perch).base) < 12) {
      (a.med = 'tree'), (a.st = 'climb'), (a.vx = 0), (a.clim = undefined); // up the trunk (tree → climb)
      return true;
    }
  }
  return false;
}

/** A fright from `from`, for `secs`: each runs its own way (the behaviours already know how to flee). */
function frighten(a: Agent, from: Agent, secs: number): void {
  if (a.hunt) endHunt(a); // the chase is off
  if (a.st === 'toTree' && a.perch?.by === a) (a.perch.by = undefined), (a.perch = undefined), (a.st = 'run'); // a new fright: is that tree still safe? (refuge looks again)
  a.fear = from;
  a.fleeT = Math.max(a.fleeT, secs);
  if (a.sp.beh === 'puffer') a.inflate = 3;
  if (a.med === 'floor' || a.med === 'land') a.t = Math.min(a.t, 0.05); // no more lazing about (awake or asleep: up and gone)
  if (a.sp.beh === 'jet' || a.sp.beh === 'jelly') a.t = 0; // 🐙 / 🦑 jet off now (not after the glide they're in); 🪼 gives one startled pulse
}

// ---- 👆 a click: everyone close by bolts (each its own way — the behaviours already know how to flee) ----------------
/** Returns how many got a fright. 🦥 and 🐨 don't care: their tree code never runs away. */
export function scare(w: World, x: number, y: number): number {
  const ghost = spawn('👆', '', FALLBACK, 24, '', false, 0); // an invisible "hunter" where you clicked
  Object.assign(ghost, { x, y, gy: y, med: 'land' as Med });
  let n = 0;
  const kinds = new Set<string>(); // 📣 reported once per kind: a crowd of 🐟 is one fact, not twenty
  for (const a of w.agents) {
    const d = Math.hypot(a.x - x, a.y - y);
    if (d > 150 + a.size * a.scale) continue;
    n++;
    kinds.add(a.emoji);
    if (a.emoji === '🦢' && !a.far && (a.med === 'surface' || a.med === 'land')) { startHiss(w, a, x); continue; } // a swan doesn't run: it hisses back
    if (a.med === 'tree' && a.perch && climbsTrees(a)) { dropOff(w, a, ghost); continue; } // startled up a tree: off it goes
    frighten(a, ghost, rnd(1.4, 2.4)); // a bit of a shock, then they calm down
  }
  for (const a of w.agents) if (a.emoji === '🦨' && Math.hypot(a.x - x, a.y - y) < 110) spray(w, a, ghost); // 🦨 poked: it sprays (D-375)
  for (const t of w.trees) if (onTree(t, x, y)) shakeTree(t, rnd(0.7, 1.1), 2 + Math.floor(R() * 5), { x, y }); // 🌳 a few leaves come down
  w.fx.push({ kind: 'click', x, y, vx: 0, vy: 0, life: 0, max: 0.55, r: 3 }, { kind: 'click', x, y, vx: 0, vy: 0, life: -0.12, max: 0.6, r: 2 }); // 👆 two quick rings
  w.shyUntil = w.time + 5; // nobody comes to look at the pointer for a bit
  if (w.report) for (const emoji of kinds) w.report({ type: 'scare', emoji });
  const s = w.geo.surface;
  if (y > s - 6 && y < s + 40) ripple(w, x, 10); // clicked the water: a ring on the surface too
  return n;
}

/** Slow eddies (a flow with no sources: what's in it gets stretched and folded, never bunched up). Per px of drift. */
function eddy(x: number, y: number, t: number, out: [number, number]): void {
  const ax = x / 38 + t * 0.23, ay = y / 31 - t * 0.17, bx = x / 17 - t * 0.31 + 1.7, by = y / 14 + t * 0.27;
  out[0] = -(Math.sin(ax) * Math.sin(ay)) / 31 - (0.5 * Math.sin(bx) * Math.sin(by)) / 14;
  out[1] = -(Math.cos(ax) * Math.cos(ay)) / 38 - (0.5 * Math.cos(bx) * Math.cos(by)) / 17;
}

// ---- 🆕 Phase 17 quirks (D-340, D-375, D-377): per-animal extras that run after the normal move, and override it -----
const SPRAY_EVERY = 12; // s: a skunk refills before it can spray again
const SPRAY_AT = 0.9; // s into the warning: stamping at the threat, turning round, tail up… then the spray
const smooth = (k: number) => k * k * (3 - 2 * k);
/** what notices the 🦨 haze: it hangs in the air, nothing under the water does */
const smells = (o: Agent) => o.med !== 'water' && o.med !== 'floor';
/** a haze or dust puff's size now: spreads fast at first, then slowly */
const puffR = (f: Fx) => f.r * (1 + 3.2 * (1 - Math.exp(-Math.max(0, f.life) * 0.7)));
const calm = (o: Agent) => !(o.fleeT > 0) && !o.hunt && o.st !== 'sleep';

/** 🦨 a threat: first the warning (a skunk would much rather not spray), then the spray (D-340) */
function spray(w: World, a: Agent, from: Agent): void {
  if (a.tailUp || (a.inkAt ?? -99) > w.time - SPRAY_EVERY) return;
  a.inkAt = w.time;
  a.tailUp = { t: 0, from, x: a.x };
}

/**
 * 🦨 as real skunks do it: faces the threat stamping its front feet, then turns its back, tail high, and sprays — a
 * fine oily jet aimed at the face (droplets that arc down and are gone), leaving a faint yellowish haze that spreads
 * and drifts off. The jet sends a predator packing; everyone keeps out of the haze.
 */
function tailStep(w: World, a: Agent, dt: number): void {
  const tu = a.tailUp!;
  const was = tu.t;
  const t = (tu.t += dt);
  const s = a.size * a.scale;
  a.x = tu.x; // stands its ground, however scared
  a.vx = 0;
  const at = (Math.sign(tu.from.x - a.x) || a.face) as 1 | -1;
  a.face = t < 0.5 ? at : ((-at) as 1 | -1); // at it… then its back to it
  const up = t < 0.5 ? 0 : t < 0.75 ? smooth((t - 0.5) / 0.25) : t < 1.6 ? 1 : Math.max(0, 1 - (t - 1.6) / 0.4);
  const hop = t < 0.45 ? Math.abs(Math.sin(t * 25)) : 0; // stamping
  a.ang = -0.1 * hop + 0.28 * up; // a stamp lifts the front · then the rump goes up
  a.sy = 1 + 0.06 * up;
  if (a.med === 'land') a.y = feetY(a) - hop * s * 0.05 - up * s * 0.05;
  if (was < SPRAY_AT && t >= SPRAY_AT) {
    const dir = -a.face;
    const ox = a.x + dir * s * 0.42, oy = a.y - s * 0.1; // from under the tail
    const f = tu.from, fy = f.med === 'land' ? f.y - f.size * f.scale * 0.2 : f.y;
    const aim = clamp(Math.atan2(fy - oy, Math.abs(f.x - ox) + 30), -0.45, 0.2); // at the face, more or less
    for (let i = 0; i < 28; i++) {
      const th = aim + rnd(-0.13, 0.13), v = rnd(190, 300);
      w.fx.push({ kind: 'mist', x: ox, y: oy, vx: dir * Math.cos(th) * v, vy: Math.sin(th) * v, life: -i * 0.011, max: rnd(0.35, 0.6), r: rnd(0.7, 1.5), floor: a.gy + rnd(-4, 6) });
    }
    for (let i = 0; i < 6; i++) {
      const d = 10 + i * 17;
      w.fx.push({ kind: 'stink', x: ox + dir * d, y: oy + Math.sin(aim) * d - 3, vx: dir * rnd(5, 14), vy: -rnd(1, 4), life: -i * 0.04, max: rnd(5.5, 8.5), r: rnd(7, 11), seed: R() * 10 });
    }
    for (const o of w.agents) if (o !== a && smells(o) && Math.hypot(o.x - a.x, o.y - a.y) < 190) frighten(o, a, rnd(2.5, 4));
  }
  if (t >= 2) a.tailUp = undefined;
}

/** 🐏 two rams meet (now and then, by day): it starts with sizing each other up */
function startButt(a: Agent, foe: Agent): void {
  const rounds = 1 + Math.floor(R() * R() * 4); // mostly one or two clashes, now and then a long fight
  for (const [r, f] of [[a, foe], [foe, a]] as const) {
    r.butt = { foe: f, stage: 'size', t: 0, wait: rnd(0.8, 2.6), v: 0, top: rnd(125, 185), dist: rnd(55, 110), hits: 0, rounds, x: r.x, gy: r.gy, cx: 0, seed: 0 };
    (r.st = 'butt'), (r.t = 99);
  }
}
/** the fight's over: back to grazing as if nothing happened — and the one that's had enough walks off */
function endButt(w: World, a: Agent, quitter?: Agent): void {
  for (const r of [a, a.butt?.foe]) {
    if (!r?.butt) continue;
    const other = r.butt.foe;
    r.butt = undefined;
    r.fightAt = w.time;
    (r.ang = 0), (r.tx = r.x), (r.ty = r.gy), (r.st = 'graze'), (r.t = rnd(3, 9));
    if (r !== quitter) continue;
    r.face = (Math.sign(r.x - other.x) || 1) as 1 | -1;
    (r.st = 'walk'), (r.t = rnd(4, 7)), (r.tx = clamp(r.x + r.face * rnd(140, 260), r.size, w.W - r.size));
  }
}
/** 🐏 the hit: a crack and a puff of dust; mostly they bounce apart, sometimes the horns lock */
function clash(w: World, a: Agent, f: Agent): void {
  const lock = R() < 0.35, hold = rnd(1.2, 2.8), seed = R() * 6;
  const mx = (a.x + f.x) / 2, s = a.size * a.scale;
  w.fx.push({ kind: 'click', x: mx, y: (a.y + f.y) / 2 - s * 0.2, vx: 0, vy: 0, life: 0, max: 0.4, r: 2 });
  for (let i = 0; i < 5; i++) w.fx.push({ kind: 'dust', x: mx + rnd(-12, 12), y: (a.gy + f.gy) / 2 - 3, vx: rnd(-22, 22), vy: -rnd(3, 10), life: 0, max: rnd(1.2, 2), r: rnd(4, 7) });
  for (const r of [a, f]) {
    const rb = r.butt!;
    (rb.hits += 1), (rb.t = 0);
    if (lock) (rb.stage = 'shove'), (rb.wait = hold), (rb.cx = mx), (rb.seed = seed);
    else (rb.stage = 'clash'), (rb.v = rb.v * rnd(0.25, 0.4) + 20), (rb.wait = rnd(1.1, 2.1));
  }
}
/**
 * 🐏 a fight the way bighorns have it, and never in step: they size each other up, turn and walk apart, turn back,
 * rear up and charge — whoever is ready first goes first. A crack; recoil, a daze, a shake of the head; sometimes the
 * horns lock and they shove. Then again, or one has had enough.
 */
function buttStep(w: World, a: Agent, dt: number): void {
  const b = a.butt!, f = b.foe, fb = f.butt;
  if (!fb || fb.foe !== a || a.med !== 'land' || f.med !== 'land' || a.fleeT > 0 || f.fleeT > 0) return endButt(w, a);
  (a.x = b.x), (a.gy = b.gy); // the fight owns where it stands (the normal walk mustn't drag it about)
  b.t += dt;
  const s = a.size * a.scale;
  const gap = Math.abs(f.x - a.x);
  const at = (Math.sign(f.x - a.x) || a.face) as 1 | -1;
  let ang = 0, rise = 0, bounce = 0, move = 0;
  switch (b.stage) {
    case 'size': // face to face, heads high
      a.face = at;
      ang = -0.07 + Math.sin(b.t * 1.4 + a.quirk * 6) * 0.04;
      if (b.t > b.wait) {
        if (R() < 0.12) return endButt(w, a, a); // not today
        (b.stage = 'away'), (b.t = 0);
      }
      break;
    case 'away': // turns its back and walks off a few lengths, not quite straight
      a.face = (-at) as 1 | -1;
      move = -at * pxs(a.sp.cruise) * 1.2;
      a.gy += Math.sin(b.t * 1.7 + a.quirk * 9) * 5 * dt;
      a.phase += dt * 7;
      bounce = Math.abs(Math.sin(a.phase)) * 0.02;
      if (gap > b.dist * 2 || b.t > 3.5 || a.x < s || a.x > w.W - s) (b.stage = 'turn'), (b.t = 0), (b.wait = rnd(0.3, 1.4));
      break;
    case 'turn': // round again, head up, eyes on it; goes once the other one is ready too
      a.face = at;
      ang = -0.06;
      if (b.t > b.wait && fb.stage !== 'size' && fb.stage !== 'away') (b.stage = 'rear'), (b.t = 0), (b.wait = rnd(0.4, 0.65));
      break;
    case 'rear': // up on the hind legs…
      a.face = at;
      rise = Math.sin(Math.min(1, b.t / b.wait) * Math.PI);
      ang = -0.6 * rise;
      if (b.t >= b.wait) (b.stage = 'charge'), (b.t = 0), (b.v = pxs(a.sp.cruise) * 2);
      break;
    case 'charge': // …down and in, head low, faster and faster
      a.face = at;
      b.v = Math.min(b.top, b.v + rnd(200, 300) * dt);
      move = at * b.v;
      a.phase += dt * (8 + b.v * 0.05);
      ang = 0.2 + Math.sin(a.phase) * 0.05;
      bounce = Math.abs(Math.sin(a.phase)) * 0.05;
      a.gy += (f.gy - a.gy) * Math.min(1, dt * 3); // lining up on the other one
      if (gap - (b.v + (fb.stage === 'charge' ? fb.v : 0)) * dt < (s + f.size * f.scale) * 0.34) clash(w, a, f);
      else if (b.t > 4) (b.stage = 'size'), (b.t = 0), (b.wait = rnd(0.5, 1.5)); // never met: start over
      break;
    case 'clash': { // knocked back, a daze, then a shake of the head
      const k = Math.max(0, 1 - b.t / 0.45);
      a.face = at;
      move = -at * b.v * k;
      ang = -0.22 * k + (b.t > 0.6 ? Math.sin(b.t * 17) * 0.1 * Math.max(0, 1 - (b.t - 0.6) / 0.7) : 0);
      if (b.t > b.wait) {
        if (b.hits >= b.rounds) return endButt(w, a, R() < 0.5 ? a : f); // one has had enough
        (b.stage = 'size'), (b.t = 0), (b.wait = rnd(0.6, 2.2));
      }
      break;
    }
    case 'shove': { // horns locked: pushing, the line between them giving one way, then the other
      a.face = at;
      const mid = b.cx + Math.sin(b.t * 1.9 + b.seed) * 9 + Math.sin(b.t * 4.3 + b.seed * 2) * 3;
      move = clamp((mid - at * (s + f.size * f.scale) * 0.17 - a.x) * 8, -60, 60);
      ang = 0.28 + Math.sin(b.t * 6 + a.quirk * 5) * 0.03;
      if (b.t > b.wait) (b.stage = 'clash'), (b.t = 0), (b.v = rnd(25, 45)), (b.wait = rnd(0.9, 1.6));
      break;
    }
  }
  a.x = clamp(a.x + move * dt, s * 0.5, w.W - s * 0.5);
  a.gy = clamp(a.gy, landLo(w, a), landHi(w, a));
  (b.x = a.x), (b.gy = a.gy);
  a.vx = move; // (the turn and the gait read it)
  a.ang = ang;
  a.y = feetY(a) - rise * s * 0.14 - bounce * s;
}

/** 🦢 something came too close (or poked it) */
function startHiss(w: World, a: Agent, atX: number): void {
  if (a.hiss) return;
  a.hiss = { t: 0, at: atX };
  a.hissAt = w.time + rnd(15, 30); // (a swan doesn't do it on a timer)
}
/** 🦢 the mute swan's threat: wings raised, neck drawn back (busking)… then a lunge, neck out low, hissing */
function hissStep(w: World, a: Agent, dt: number): void {
  const h = a.hiss!;
  const was = h.t;
  const t = (h.t += dt);
  a.face = (Math.sign(h.at - a.x) || a.face) as 1 | -1;
  const busk = t < 0.4 ? smooth(t / 0.4) : t < 1.3 ? 1 : Math.max(0, 1 - (t - 1.3) / 0.45);
  const lunge = t > 0.45 && t < 1.05 ? Math.sin(((t - 0.45) / 0.6) * Math.PI) : 0;
  a.x += a.face * 75 * lunge * dt;
  a.sx = 1 + 0.08 * busk + 0.1 * lunge;
  a.sy = 1 + 0.14 * busk - 0.05 * lunge;
  a.ang = -0.1 * busk * (1 - lunge) + 0.26 * lunge;
  if (lunge > 0.25 && Math.floor(t * 7) !== Math.floor(was * 7)) {
    const s = a.size * a.scale;
    w.fx.push({ kind: 'hiss', x: a.x + a.face * s * 0.5, y: a.y - s * 0.18, vx: 0, vy: 0, life: 0, max: 0.5, r: 3, seed: a.face });
  }
  if (t >= 1.75) a.hiss = undefined;
}

/** 🦤 trips over its own feet: a stumble, flat on its face, a moment down there, back up */
function tripStep(w: World, a: Agent, dt: number): void {
  const t = (a.trip! += dt);
  const k = t < 0.25 ? smooth(t / 0.25) : t < 1.4 ? 1 : Math.max(0, 1 - (t - 1.4) / 0.5);
  if (t < 0.25) a.x += a.face * 30 * dt;
  a.vx = 0;
  a.ang = 1.3 * k; // nose in the dirt
  a.st = 'trip';
  a.t = Math.max(a.t, 0.3);
  if (a.med === 'land') a.y = feetY(a) + a.size * 0.12 * k;
  if (t >= 1.9) (a.trip = undefined), (a.ang = 0), (a.st = 'idle'), (a.t = rnd(1, 2.5));
}

/** 🐃 down the bank and in, slowly, till only its back and head are out; and out again just as slowly */
function wadeStep(w: World, a: Agent, dt: number): void {
  const s = a.size * a.scale;
  if (a.st === 'toWallow' && a.gy > landHi(w, a) - 6 && Math.abs(a.x - a.tx) < 8) (a.st = 'wallow'), (a.t = expT(22)), (a.tx = a.x), (a.ty = a.gy);
  const into = a.st === 'wallow';
  if (!into && !a.wade) return;
  a.wade = clamp((a.wade ?? 0) + (into ? dt / 3.5 : -dt / (a.fleeT > 0 ? 1.2 : 2.5)), 0, 1);
  const k = smooth(a.wade);
  a.y += (w.geo.surface + waveAt(w, a.x) + s * 0.1 - a.y) * k; // from where it stands on the bank down into the water, till only its back and head are out
  a.ang += (into ? 0.12 : -0.12) * Math.sin(Math.PI * a.wade); // nose down going in · nose up climbing out
  if (a.wade > 0.3 && R() < dt * (a.wade < 1 ? 3 : 0.4)) ripple(w, a.x + rnd(-0.4, 0.4) * s, 5);
  if (!a.wade) a.wade = undefined;
}

/** 🦡 digs in (dirt flying back between its legs) and comes up out of another hole of its sett, not far off */
function digStep(w: World, a: Agent, dt: number): void {
  const was = a.dig!;
  a.dig = was + dt * 0.55;
  const s = a.size * a.scale;
  if (was < 1 && a.dig >= 1) {
    a.x = clamp(a.x + (R() < 0.5 ? -1 : 1) * rnd(90, 240), s, w.W - s);
    a.gy = clamp(a.gy + rnd(-14, 14), landLo(w, a), landHi(w, a));
    a.face = R() < 0.5 ? 1 : -1;
    a.turn = a.face;
  }
  const down = a.dig < 1 ? smooth(a.dig) : 1 - smooth(Math.min(1, a.dig - 1)); // 0 = up top … 1 = all the way under
  a.y = feetY(a) + down * s * 0.95;
  a.ang = a.dig < 1 ? 0.55 * Math.min(1, a.dig * 4) : -0.35 * Math.min(1, (2 - a.dig) * 3); // nose first going in · head up coming out
  (a.alpha = 1), (a.sy = 1), (a.vx = 0);
  if (down > 0.05 && down < 0.97 && R() < dt * 16) {
    const out = a.dig < 1 ? -a.face : rnd(-1, 1); // kicked out behind it · shoved aside coming up
    w.fx.push({ kind: 'dirt', x: a.x + rnd(-0.2, 0.2) * s, y: a.gy - 2, vx: out * rnd(25, 75), vy: -rnd(70, 140), life: 0, max: 1.5, r: rnd(1.1, 2.3), floor: a.gy + rnd(-2, 3) });
  }
  if (a.dig >= 2) (a.dig = undefined), (a.ang = 0), (a.t = rnd(1, 3)), (a.st = 'idle');
  a.depth = layer(w, a);
}

/** 🦬 a dust bath: down, over onto its back, a good wriggle, up again and a shake — in its own little cloud */
function dustStep(w: World, a: Agent, dt: number): void {
  const T = 3.5 + a.quirk * 2;
  const t = (a.dust = (a.dust ?? 0) + dt);
  const s = a.size * a.scale;
  const down = smooth(clamp(t / 0.7, 0, 1)) * (1 - smooth(clamp((t - T + 0.7) / 0.7, 0, 1)));
  const over = smooth(clamp((t - 0.7) / 0.45, 0, 1)) * (1 - smooth(clamp((t - T + 1.2) / 0.45, 0, 1)));
  a.vx = 0;
  a.ang = over * (Math.PI + Math.sin(t * 5.5) * 0.3) + down * 0.1 * (1 - over);
  a.y = feetY(a) + s * 0.2 * down;
  if (R() < dt * (over > 0.3 ? 9 : 2)) w.fx.push({ kind: 'dust', x: a.x + rnd(-0.5, 0.5) * s, y: a.gy - rnd(1, 5), vx: rnd(-14, 14), vy: -rnd(3, 9), life: 0, max: rnd(1.5, 2.6), r: rnd(5, 9) });
  if (t < T) return;
  for (let i = 0; i < 6; i++) w.fx.push({ kind: 'dust', x: a.x + rnd(-0.5, 0.5) * s, y: a.y + rnd(-0.3, 0.3) * s, vx: rnd(-30, 30), vy: -rnd(5, 15), life: 0, max: rnd(1.2, 2), r: rnd(5, 8) }); // the shake
  (a.dust = undefined), (a.ang = 0), (a.st = 'graze'), (a.t = expT(6)), (a.tx = a.x), (a.ty = a.gy);
}

/** 🐫 kneels to rest the way camels do: front knees first (the nose dips), then the back; up again back legs first */
function kneelStep(w: World, a: Agent, dt: number): void {
  const into = a.st === 'kneel' || a.st === 'sleep';
  if (!into && !a.kneel) return;
  const kn = (a.kneel ??= { k: 0, x: a.x });
  kn.k = clamp(kn.k + (into ? dt / 2.4 : -dt / (a.fleeT > 0 ? 0.9 : 2)), 0, 1);
  (a.x = kn.x), (a.vx = 0); // no walking off half-way up
  a.ang = 0.3 * Math.sin(Math.PI * kn.k);
  a.y = feetY(a) + a.size * a.scale * 0.3 * smooth(kn.k); // (drawAgent hides the folded legs below the ground line)
  if (!kn.k && !into) a.kneel = undefined;
}

/**
 * 🐜 ants in single file: the first one picks the way (stop-go, never straight for long); each of the others walks
 * exactly where the one ahead walked, a step behind.
 */
function antStep(w: World, a: Agent, dt: number): void {
  if (a.fleeT > 0) return void (a.pin = undefined); // scattered: the normal run, then back in line
  const ants = w.agents.filter((o) => o.emoji === '🐜' && o.med === 'land' && !o.far && !(o.fleeT > 0)).sort((p, q) => (p.key < q.key ? -1 : 1));
  const i = ants.indexOf(a);
  if (i < 0 || !dt) return;
  if (a.pin) (a.x = a.pin.x), (a.gy = a.pin.gy);
  (a.st = 'march'), (a.t = 99);
  const s = a.size * a.scale, x0 = a.x;
  const lead = ants[0];
  if (i === 0) {
    if (a.flapT > 0) a.flapT -= dt; // a stop to feel about
    else if (!drowsy(w, a)) {
      // mostly on ahead, a little to one side or the other; only now and then a turn back (the line folds onto itself)
      if (Math.abs(a.tx - a.x) < 3 || R() < dt * 0.1) (a.tx = clamp(a.x + (R() < 0.15 ? -a.face : a.face) * rnd(50, 200), s, w.W - s)), (a.ty = clamp(a.gy + rnd(-14, 14), landLo(w, a), landHi(w, a)));
      const dx = a.tx - a.x, dg = a.ty - a.gy, d = Math.hypot(dx, dg) || 1;
      (a.x += (dx / d) * 12 * dt), (a.gy += (dg / d) * 6 * dt);
      if (R() < dt * 0.35) a.flapT = rnd(0.3, 1.2);
    }
    const tr = (a.trail ??= []);
    if (!tr.length || Math.hypot(tr[0].x - a.x, tr[0].gy - a.gy) > 1.5) tr.unshift({ x: a.x, gy: a.gy });
    if (tr.length > 600) tr.length = 600;
  } else {
    // where along the leader's trail this one belongs: i steps back
    const tr = lead.trail ?? [];
    const want = i * s * 1.15;
    let acc = tr.length ? Math.hypot(lead.x - tr[0].x, lead.gy - tr[0].gy) : 0;
    let k = 0;
    while (k + 1 < tr.length && acc < want) (acc += Math.hypot(tr[k + 1].x - tr[k].x, tr[k + 1].gy - tr[k].gy)), k++;
    if (acc >= want) {
      const dx = tr[k].x - a.x, dg = tr[k].gy - a.gy, d = Math.hypot(dx, dg);
      const v = Math.min(d * 4, 22); // catches up, never overtakes
      if (d > 0.3) (a.x += (dx / d) * v * dt), (a.gy += (dg / d) * v * dt);
    }
  }
  a.gy = clamp(a.gy, landLo(w, a), landHi(w, a));
  a.vx = (a.x - x0) / dt;
  setFace(a, a.vx, 1);
  a.pin = { x: a.x, gy: a.gy };
  a.ang = 0;
  a.y = feetY(a) - (Math.abs(a.vx) > 1 ? Math.abs(Math.sin((a.phase += dt * 30))) * 0.6 : 0);
}

/** 🐠 drawn behind its 🪸 from just before it reaches it until it's clear of it again (so never a pop to the front) */
function reefDepth(a: Agent): void {
  const clear = (c: Agent) => Math.hypot(a.x - c.x, a.y - c.y) > c.size * c.scale * 0.5 + a.size * 0.6 + 6;
  const c = a.med === 'water' && (a.st === 'reef' || a.st === 'lurk') ? a.reef : undefined;
  if (c && !clear(c)) a.behind = c;
  else if (a.behind && clear(a.behind)) a.behind = undefined;
  if (a.behind) a.depth = a.behind.depth - 0.01;
}

/** per-animal extras after the normal move (they override it) · everyone on land or afloat keeps out of the 🦨 haze */
function quirks(w: World, a: Agent, dt: number): void {
  const e = a.emoji;
  if (e === '🦨') {
    const h = w.agents.find((o) => o.hunt?.target === a && Math.hypot(o.x - a.x, o.y - a.y) < 170);
    if (h) spray(w, a, h);
    if (a.tailUp) tailStep(w, a, dt);
  } else if (e === '🦡') {
    if (a.med === 'land' && calm(a) && R() < dt / 45) a.dig = 0;
  } else if (e === '🐏') {
    if (a.butt) buttStep(w, a, dt);
    else if (a.med === 'land' && !a.far && calm(a) && !drowsy(w, a) && w.time - (a.fightAt ?? -999) > 60 && R() < dt / 50) {
      const foe = w.agents.find((o) => o !== a && o.emoji === '🐏' && o.med === 'land' && !o.far && !o.butt && calm(o) && Math.hypot(o.x - a.x, o.gy - a.gy) < 200);
      if (foe) startButt(a, foe);
    }
  } else if (e === '🦢') {
    if (a.hiss) hissStep(w, a, dt);
    else if (!a.far && (a.med === 'surface' || a.med === 'land') && w.time > (a.hissAt ?? 0) && R() < dt * 2) {
      const s = a.size * a.scale;
      const o = w.agents.find((o) => o !== a && !o.far && o.emoji !== '🦢' && o.sp.beh !== 'duckling' && (o.med === 'surface' || o.med === 'land') && Math.abs(o.x - a.x) < s * 0.9 && Math.abs(o.y - a.y) < s * 0.7);
      const c = w.cursor;
      if (o) startHiss(w, a, o.x), frighten(o, a, rnd(1.2, 2));
      else if (c && w.still > 0.6 && w.time > w.shyUntil && Math.hypot(c.x - a.x, c.y - a.y) < s) startHiss(w, a, c.x);
    }
  } else if (e === '🦤' && a.med === 'land') {
    if (a.trip !== undefined) tripStep(w, a, dt);
    else if (Math.abs(a.vx) > 8 && R() < dt / (a.fleeT > 0 ? 8 : 90)) a.trip = 0;
  } else if (e === '🐠') reefDepth(a);
  else if (a.med === 'water' && !a.hunt) {
    // 🪸 everyone else swims round a coral, not through it: a gentle turn away as it comes close
    for (const c of w.corals ?? []) {
      const dx = a.x - c.x, dy = a.y - c.y, d = Math.hypot(dx, dy) || 1, R = c.size * c.scale * 0.6 + a.size * 0.5;
      if (d < R) (a.vx += (dx / d) * (1 - d / R) * 140 * dt), (a.vy += (dy / d) * (1 - d / R) * 140 * dt);
    }
  }
  else if (e === '🐃' && a.med === 'land') wadeStep(w, a, dt);
  else if (e === '🦬' && a.med === 'land') {
    if (a.st === 'dust') dustStep(w, a, dt);
    else if (a.dust !== undefined) (a.dust = undefined), (a.ang = 0); // up and off (a fright)
  } else if (e === '🐫' && a.med === 'land') kneelStep(w, a, dt);
  else if (e === '🐜' && a.med === 'land' && !a.far) antStep(w, a, dt);
  if ((a.med !== 'land' && a.med !== 'surface') || e === '🦨') return;
  for (const f of w.fx) {
    if (f.kind !== 'stink' || f.life < 0) continue;
    const r = puffR(f), dx = a.x - f.x;
    if (Math.abs(dx) < r + a.size * 0.4 && Math.abs(a.y - f.y) < r) a.x += (Math.sign(dx) || 1) * 40 * dt; // nobody walks into it
  }
}

// ---- one tick ------------------------------------------------------------------------------------------------------
// ---- ✨ aura (Phase 19, wiki/retrox.md): the reward for a retro ----------------------------------------------------
// Now and then one aura animal glows for 5 s and the animals around it circle it, all the same way (Retrox's one flow);
// ones from another habitat turn a small circle where they are, then stand and watch. Nobody is pulled: each one gets a
// point a little ahead on its ring as its target and goes there with its own gait, speed and reaction time.

/** One clock for the whole Pond, outside any World: a rebuild (resize, a new win, a tab switch) must not restart it.
 *  The Pond saves it, so a reload doesn't either (D-558). `left` = Pond seconds until the next one. */
export const auraClock: { left?: number } = {};
export const AURA_GLOW = 20; // s: long enough for the far ones to come over and go round (D-612, was 5 s in D-522)
const AURA_REACH = 400; // px, like the fire (D-527)
/** ~15 min, 5 s less per aura animal, never under a minute (D-523); the next one anywhere in ⅔–1⅓ of that (D-533) */
const auraWait = (n: number) => (FEATURES.spamAura ? 5 : Math.max(60, 900 - 5 * n) * rnd(2 / 3, 4 / 3)); // 🚩 spamAura: 5 s after the last one ends (the real one never under a minute)
/** where an animal lives, for "the same habitat" (D-522): the far meadow is its own place */
const habitat = (a: Agent) => (a.far ? 'far' : a.med === 'jump' ? (a.jumpTo === 'water' ? 'water0' : 'land') : a.med === 'water' || a.med === 'floor' ? `${a.med}${a.band}` : a.med); // (each water layer keeps to its own depth)
/** 0 → 1 → 0 over the glow: it comes up, holds, and fades (never a switch) */
export const auraLight = (t: number) => clamp(Math.min(t / 1.6, (AURA_GLOW - t) / 2.6, 1), 0, 1);

function auraTick(w: World, dt: number, viewTop: number, viewBottom: number, viewLeft: number, viewRight: number): void {
  const ev = w.auraEv;
  if (ev) {
    ev.t += dt;
    if (ev.t >= AURA_GLOW || !w.agents.includes(ev.who)) w.auraEv = undefined;
    return; // one at a time (D-523)
  }
  const glowers = w.agents.filter((a) => a.aura);
  if (!glowers.length) return; // no aura yet: the clock waits for the first retro
  auraClock.left ??= auraWait(glowers.length);
  if (FEATURES.spamAura && Number.isFinite(auraClock.left) && auraClock.left > 5) auraClock.left = auraWait(glowers.length); // (a saved 10-min wait; a tour's parked clock stays parked)
  auraClock.left -= dt; // Pond time only: this runs only while the Pond is drawn (D-532)
  if (auraClock.left > 0 || w.agents.some((a) => a.fire)) return; // 🔥 the fire goes first (D-531)
  auraClock.left = auraWait(glowers.length);
  // any aura animal, wherever it is (D-573): out of view it still glows, the clock still restarts, nobody moves
  const who = pick(glowers);
  const wy = who.med === 'land' ? who.gy : who.y;
  const dir: 1 | -1 = R() < 0.5 ? 1 : -1; // one way round for everyone, new each time (D-529)
  w.auraEv = { who, t: 0, dir };
  if (wy < viewTop || wy > viewBottom || who.x < viewLeft || who.x > viewRight) return;
  const home = habitat(who);
  for (const o of w.agents) {
    if (o === who || o.ring || o.sp.beh === 'coral' || o.sp.beh === 'dragon' || o.dig !== undefined || o.butt || o.trip || o.med === 'tree' || asleep(w, o) || o.fleeT > 0) continue;
    const oy = o.med === 'land' ? o.gy : o.y;
    const d = Math.hypot(o.x - who.x, oy - wy);
    if (d > AURA_REACH) continue;
    if (pxs(o.sp.cruise) < 4 || o.sp.beh === 'jelly') {
      o.face = (Math.sign(who.x - o.x) || o.face) as 1 | -1; // 🐌 🦥 🐛 can't get round in time, 🪼 can't steer: they turn to look (or just drift)
      continue;
    }
    if (o.hunt) endHunt(o);
    const same = habitat(o) === home;
    const delay = rnd(0.15, 1.1); // each notices in its own moment
    if (same) {
      const r = clamp(d * 0.6, (who.size + o.size) * 0.7 + 18, 130); // they close in a little, each to its own distance
      o.ring = { mode: 'circle', dir, t: 0, delay, r, ry: r, cx: who.x, cy: wy, until: AURA_GLOW + rnd(2, 5) };
    } else {
      const r = o.size * rnd(0.5, 0.8);
      // the small circle starts where it stands: the centre is beside it, not under it
      o.ring = { mode: 'spin', dir, t: 0, delay, r, ry: r, cx: o.x - r * dir, cy: oy, spinFor: rnd(1.6, 2.8), until: AURA_GLOW + rnd(0.6, 2.4) };
    }
  }
}

/** One aura joiner's step. true = it moved itself this tick (holding still in the water); false = its normal
 *  behaviour runs, steering for the target set here. */
function auraStep(w: World, o: Agent, dt: number): boolean {
  const g = o.ring!;
  const ev = w.auraEv;
  g.t += dt;
  if (g.t < g.delay) return false;
  if (g.t > g.until) {
    o.ring = undefined;
    o.t = Math.min(o.t, rnd(0.2, 1.4)); // back to its own life, each at its own moment
    return false;
  }
  const med = o.med;
  if (med === 'jump') return false; // mid-leap: carry on with it
  if (med === 'tree') return (o.ring = undefined), false; // went up a tree after all: it watches from there
  if (g.mode === 'spin' && g.t > g.delay + (g.spinFor ?? 0)) {
    // done turning round: it stands and watches the light (D-528)
    if (ev) o.face = (Math.sign(ev.who.x - o.x) || o.face) as 1 | -1;
    if (med === 'air') return (o.ring = undefined), false; // nobody stands still in the air: back to flying
    if (med === 'land') return (o.st = 'idle'), (o.tx = o.x), (o.ty = o.gy), (o.t = Math.max(o.t, 1)), false;
    // in the water: a slow glide to a stop, fins only
    const k = 1 - Math.min(1, dt * 2.2);
    (o.vx *= k), (o.vy *= k);
    o.x += o.vx * dt;
    if (med === 'water') o.y += o.vy * dt;
    o.phase += dt * 1.5;
    return true;
  }
  const land = med === 'land';
  if (g.mode === 'circle' && ev) (g.cx = ev.who.x), (g.cy = ev.who.med === 'land' ? ev.who.gy : ev.who.y); // it may wander a little: they follow
  let lo: number, hi: number, ry: number;
  if (land) (lo = landLo(w, o)), (hi = landHi(w, o)), (ry = clamp(g.r * 0.3, 6, (hi - lo) * 0.45)); // the meadow is shallow: a flat ring, passing in front and behind
  else if (med === 'air') (lo = airHi(w, o)), (hi = airLo(w, o)), (ry = g.r * 0.55);
  else if (med === 'water') (lo = waterTop(w, o)), (hi = waterBottom(w, o)), (ry = g.r * 0.6);
  else (lo = -Infinity), (hi = Infinity), (ry = g.r); // floor / surface: they go back and forth round it
  g.ry = ry;
  // the ring stays inside the meadow / water and the Pond's ends: by a bank or an edge they circle a spot just inside
  const cy = (g.cy = clamp(g.cy, lo + ry, Math.max(lo + ry, hi - ry)));
  g.cx = clamp(g.cx, g.r + o.size, Math.max(g.r + o.size, w.W - g.r - o.size));
  const py = land ? o.gy : o.y;
  const th = Math.atan2((py - cy) / ry, (o.x - g.cx) / g.r);
  const ahead = th + g.dir * clamp((o.size * 1.6) / g.r, 0.5, 1.2); // aim a little ahead: its own gait does the rest
  o.tx = clamp(g.cx + Math.cos(ahead) * g.r, o.size, w.W - o.size);
  o.ty = clamp(cy + Math.sin(ahead) * ry, lo, hi);
  o.t = Math.max(o.t, 0.6);
  // brisk, not a stampede: walkers trot (the big ones walk), swimmers put on a turn of speed
  if (land) o.st = o.sp.beh === 'heavy' || o.sp.beh === 'caterpillar' ? 'walk' : pxs(o.sp.cruise) * 1.8 < 45 ? 'run' : 'trot';
  else if (med === 'water') o.st = 'dart';
  else if (med === 'air') o.st = 'fly';
  else if (med === 'floor') o.st = 'walk';
  else if (med === 'surface') o.st = 'paddle';
  return false;
}

export function stepWorld(w: World, dt: number, viewTop: number, viewBottom: number, viewLeft = 0, viewRight = Infinity): void {
  w.time += dt;
  // the pointer: how long has it rested (a little drift still counts as resting)
  if (w.cursor && w.lastC && Math.hypot(w.cursor.x - w.lastC.x, w.cursor.y - w.lastC.y) < 6) w.still += dt;
  else w.still = 0;
  w.lastC = w.cursor;
  stepPads(w, dt);
  stepTrees(w, dt);
  keepTick(w, dt);
  auraTick(w, dt, viewTop, viewBottom, viewLeft, viewRight);
  const hunters = w.agents.filter((a) => a.hunt?.target);
  w.orcas = hunters.filter((a) => a.emoji === '🫍' && !a.far);
  w.corals = w.agents.filter((a) => a.sp.beh === 'coral');
  for (const a of w.agents) {
    // only what you can see (+ a margin) moves (D-163, D-572); the 🐉 always does: it roams the whole sky
    const ay = a.med === 'land' ? a.gy : a.y;
    if (a.sp.beh !== 'dragon' && (ay < viewTop - 200 || ay > viewBottom + 200 || a.x < viewLeft - 300 || a.x > viewRight + 300)) continue;
    a.fleeT = Math.max(0, a.fleeT - dt);
    if (a.fleeT <= 0) a.fear = undefined;
    if (a.sp.beh === 'coral') { a.ang = Math.sin(w.time * 0.7 + a.quirk * 6.28) * 0.07; a.depth = layer(w, a); continue; } // 🪸 sways with the current, never moves
    if (a.dig !== undefined) { a.ring = undefined; digStep(w, a, dt); continue; } // ✨ gone underground: out of the circle
    if (a.ring && auraStep(w, a, dt)) { a.depth = layer(w, a); a.turn += (a.face - a.turn) * Math.min(1, dt * 9); continue; }
    if (!a.ring) (fear(w, a, hunters), maybeHunt(w, a, dt)); // ✨ circling the light: no hunts, no new frights
    switch (a.med) {
      case 'water':
        if (a.sp.beh === 'jet' || a.sp.beh === 'jelly') jet(w, a, dt);
        else water(w, a, dt);
        break;
      case 'floor':
        floor(w, a, dt);
        break;
      case 'surface':
        surface(w, a, dt);
        break;
      case 'jump':
        jump(w, a, dt);
        break;
      case 'tree':
        if (a.perch) tree(w, a, dt);
        else a.med = 'air';
        break;
      case 'air':
        air(w, a, dt);
        break;
      case 'land':
        if (!landTakeoff(w, a)) land(w, a, dt);
        break;
    }
    a.depth = layer(w, a);
    quirks(w, a, dt);
    if (!(a.sp.beh === 'dragon' && a.med === 'air')) a.turn += (a.face - a.turn) * Math.min(1, dt * 9); // (the 🐉 sets its own: it swings round slowly)
    // 💤 sleepers breathe out little z's (🐨 and 🦥 doze at any hour)
    const snore = asleep(w, a) && !CLIMBING.has(a.st) ? 0.3 : (a.sp.beh === 'koala' || a.sp.beh === 'sloth' || (a.emoji === '🐆' && a.st === 'sit')) && a.med === 'tree' ? 0.1 : 0;
    if (snore && R() < dt * snore && w.fx.length < 220) {
      const s = a.size * a.scale;
      w.fx.push({ kind: 'z', x: a.x + s * 0.3, y: a.y - s * 0.3, vx: rnd(3, 9), vy: -rnd(9, 15), life: 0, max: rnd(1.8, 2.6), r: rnd(9, 13) * (a.far ? 0.7 : 1) });
    }
  }
  // effects
  for (const f of w.fx) {
    f.life += dt;
    if (f.life < 0) continue; // not out yet (a jet comes out over a beat)
    if (f.kind === 'leaf') {
      // 🍂 a falling leaf swings like a pendulum (it hangs at each end, drops fastest mid-swing); some tumble instead
      // and fall faster; the breeze carries them. In the grass, a strong gust can still skid one along
      const sd = f.seed!;
      if (f.rest) {
        if ((w.wind ?? 0) > 1.3) f.x += ((w.wind ?? 0) - 1.3) * (6 + (sd % 10)) * dt;
        continue;
      }
      const ph = f.life * (1.6 + (sd % 1.7)) + sd;
      const tumble = sd % 10 < 3;
      const swing = (tumble ? 6 : 16 + (sd % 22)) * Math.cos(ph);
      f.vx += ((w.wind ?? 0) * 20 + swing - f.vx) * Math.min(1, dt * 3);
      const fall = (tumble ? 44 : 22 + (sd % 14)) * (tumble ? 1 : 0.45 + 1.1 * Math.sin(ph) ** 2);
      f.vy += (fall - f.vy) * Math.min(1, dt * 3);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.y >= f.floor!) (f.y = f.floor!), (f.rest = true), (f.vx = f.vy = 0), (f.max = f.life + rnd(5, 12));
      continue;
    }
    if (f.kind === 'silt') {
      // 🗿 sand kicked up underwater: the push dies fast, then it hangs and slowly settles back (no breeze down here)
      const drag = 1 - Math.min(1, dt * 2.4);
      (f.vx *= drag), (f.vy *= drag);
      f.x += f.vx * dt;
      f.y += (f.vy + 4) * dt;
      continue;
    }
    if (f.kind === 'stink' || f.kind === 'dust') {
      // 🦨 haze / 🦬 dust: the push dies at once, then it just hangs in the air, rising a little, carried off by the breeze
      const drag = 1 - Math.min(1, dt * 1.8);
      (f.vx *= drag), (f.vy *= drag);
      eddy(f.x * 0.5, f.y * 0.5, w.time * 0.6, tmp);
      f.x += (f.vx + tmp[0] * 50 + 2.5) * dt;
      f.y += (f.vy + tmp[1] * 25 - (f.kind === 'dust' ? 3 : 1.5)) * dt;
      continue;
    }
    if (f.kind === 'mist' || f.kind === 'dirt') {
      f.vy += G * (f.kind === 'mist' ? 0.6 : 0.9) * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.vy > 0 && f.y >= (f.floor ?? Infinity)) f.life = f.max; // landed: soaked in · settled
      continue;
    }
    if (f.kind === 'ink') {
      // the squirt dies fast in the water; after that the ink only goes where the water goes: slow eddies that
      // every puff shares (so neighbours stay together and stretch into strands), plus a very slow sink
      const drag = 1 - Math.min(1, dt * 2.6);
      (f.vx *= drag), (f.vy *= drag);
      const stir = 110 * (0.45 + 0.55 * Math.exp(-f.life * 0.7)); // the jet's own churn settles
      eddy(f.x, f.y, w.time, tmp);
      f.x += (f.vx + tmp[0] * stir) * dt;
      f.y += (f.vy + tmp[1] * stir + 1.4) * dt;
      if (f.y < w.geo.surface + 5) (f.y = w.geo.surface + 5), (f.vy = Math.abs(f.vy) * 0.2); // ink stays in the water
    } else if (f.kind === 'fire' || f.kind === 'smoke') {
      // 🔥 a jet: fast out of the mouth, the air stops it within a couple of body lengths; as it burns out it turns
      // light and rolls upward; some of it ends as smoke that keeps rising and drifts apart
      const hot = f.kind === 'fire';
      const drag = 1 - Math.min(1, dt * (hot ? 2.6 : 1.4));
      (f.vx *= drag), (f.vy *= drag);
      f.vy -= (hot ? 170 * (f.life / f.max) : 26) * dt;
      eddy(f.x, f.y, w.time, tmp);
      f.x += (f.vx + tmp[0] * (hot ? 170 : 90)) * dt;
      f.y += (f.vy + tmp[1] * (hot ? 170 : 90)) * dt;
      if (hot && f.y > w.geo.bank) (f.y = w.geo.bank), (f.vy = -Math.abs(f.vy) * 0.25); // hits the ground: licks along it
      if (hot && f.life >= f.max && R() < 0.3) (f.kind = 'smoke'), (f.life = 0), (f.max = rnd(2.2, 3.8)), (f.r *= 2.8), (f.vx *= 0.4), (f.vy = -rnd(14, 30));
    } else if (f.kind === 'ember') {
      f.vy += 90 * dt; // sparks: light, but they do fall
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      (f.vx *= 1 - Math.min(1, dt * 0.9)), (f.vy *= 1 - Math.min(1, dt * 0.9));
      if (f.y > w.geo.bank) f.life = f.max; // out on the ground
    } else if (f.kind === 'z' || f.kind === 'bubble') {
      f.x += (f.vx + (f.kind === 'z' ? Math.sin(f.life * 3) * 6 : 0)) * dt; // drifting up, no gravity
      f.y += f.vy * dt;
      if (f.kind === 'bubble' && f.y < w.geo.surface + 3) f.life = f.max; // pops at the surface
    } else if (f.kind !== 'ripple' && f.kind !== 'click' && f.kind !== 'hiss') {
      f.vy += G * 0.8 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
    }
  }
  w.fx = w.fx.filter((f) => f.life < f.max && !((f.kind === 'drop' || f.kind === 'spout') && f.y > w.geo.surface + 4 && f.vy > 0));
  w.agents.sort((p, q) => p.depth - q.depth);
}

/** Draw order: far meadow · tree · meadow (by where the feet are) · water · surface · air. */
function layer(w: World, a: Agent): number {
  if (a.far) return (a.med === 'air' ? 1000 : 0) + a.y * 0.001;
  switch (a.med) {
    case 'tree': return 3000 + w.trees[0].base + 0.5;
    case 'land': return 3000 + a.gy;
    case 'floor': return 6000 + a.y;
    case 'water': return 6000 + a.y;
    case 'surface': return 9000;
    case 'jump': return 9500;
    case 'air': return 10000;
  }
  return 0;
}

// ---- drawing --------------------------------------------------------------------------------------------------------
/** Some emoji are drawn tilted (🐬 mid-leap, 🦈 curving): this brings the nose level before anything else. */
const ROT0: Record<string, number> = { '🐬': -0.75, '🫍': -0.6, '🦈': -0.25 };

type SpriteFn = (emoji: string, size: number, dpr: number) => HTMLCanvasElement;

/** things drawn after the water's own dusk overlay (pads, stems) get the same night tint mixed in */
export const nightTint = (r: number, g: number, b: number, night: number, al = 1) => {
  const k = 0.38 * night;
  return `rgba(${Math.round(r + (8 - r) * k)},${Math.round(g + (12 - g) * k)},${Math.round(b + (30 - b) * k)},${al})`;
};

/** 🪷 lily pads: a thin disc seen almost edge-on, lying along the swell, its notch slowly turning; the odd flower */
export function drawPads(ctx: CanvasRenderingContext2D, w: World, left: number, right: number, night: number, sprite: SpriteFn, dpr: number): void {
  for (const p of w.pads) {
    if (p.x + p.r < left - 10 || p.x - p.r > right + 10) continue;
    const y = padY(w, p);
    const ry = p.r * 0.24;
    const notch = p.turn + Math.sin(w.time * 0.05 + p.phase * 2) * 0.8; // it turns a little on its stem, back and forth
    ctx.save();
    ctx.translate(p.x, y);
    ctx.rotate(Math.atan((waveAt(w, p.x + p.r) - waveAt(w, p.x - p.r)) / (2 * p.r)));
    ctx.fillStyle = nightTint(34, 74, 42, night); // the rim, just showing under the top
    ctx.beginPath();
    ctx.ellipse(0, 1.3, p.r, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createLinearGradient(0, -ry, 0, ry);
    g.addColorStop(0, nightTint(92, 150, 84, night)); // the far half catches the sky
    g.addColorStop(1, nightTint(54, 112, 64, night));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.ellipse(0, 0, p.r, ry, 0, notch + 0.2, notch + Math.PI * 2 - 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = nightTint(128, 184, 112, night, 0.35); // veins
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let i = 1; i < 6; i++) {
      const th = notch + (i / 6) * Math.PI * 2;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(th) * p.r * 0.85, Math.sin(th) * ry * 0.85);
    }
    ctx.stroke();
    ctx.restore();
    if (p.flower) {
      const fs = p.r * 0.95 * (1 - 0.4 * night); // water lilies close up at night
      const s = sprite('🪷', fs, dpr), sw = s.width / dpr;
      if (night > 0.02) ctx.filter = `brightness(${(1 - 0.45 * night).toFixed(2)})`;
      ctx.drawImage(s, p.x + p.r * 0.35 - sw / 2, y - fs * 0.3 - sw / 2, sw, sw);
      ctx.filter = 'none';
    }
  }
}

export function drawTree(ctx: CanvasRenderingContext2D, t: Tree, time: number): void {
  // trunk (it barely moves)
  const g = ctx.createLinearGradient(t.x - 12, 0, t.x + 12, 0);
  g.addColorStop(0, '#4a3524');
  g.addColorStop(0.5, '#6b4c33');
  g.addColorStop(1, '#3d2b1d');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(t.x - 22, t.base + 4);
  ctx.quadraticCurveTo(t.x - 11, (t.base + t.top) / 2, t.x - 8, t.top + 14);
  ctx.lineTo(t.x + 8, t.top + 14);
  ctx.quadraticCurveTo(t.x + 11, (t.base + t.top) / 2, t.x + 22, t.base + 4);
  ctx.fill();
  // branches: the tips go with the wind, the middle half as much
  ctx.strokeStyle = '#59402b';
  ctx.lineCap = 'round';
  t.branches.forEach((b, i) => {
    const [tx, ty] = swayAt(t, i + 1, 1, time), [mx, my] = swayAt(t, i + 1, 0.45, time);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(t.x, b.y + 12);
    ctx.quadraticCurveTo((t.x + b.x1) / 2 + mx, b.y - 2 + my, b.x1 + tx, b.y - 6 + ty);
    ctx.stroke();
  });
  // leaves: soft clumps round the crown and the branch tips; each moves with its branch, and its parts ripple a little
  // on their own in the breeze (the crown sits on the trunk: it moves least)
  clumps(t).forEach(([cx, cy, r], i) => {
    const [dx, dy] = swayAt(t, i, i ? 1 : 0.5, time);
    for (let j = 0; j < 4; j++) {
      const rip = Math.sin(time * (2.6 + j * 0.7) + i * 3.1 + j * 1.3 + t.seed) * (0.4 + t.wind * 0.9);
      ctx.fillStyle = ['#2f5a2f', '#3a6b37', '#2a4f2a', '#447a3e'][j];
      ctx.beginPath();
      ctx.ellipse(cx + dx + Math.cos(j * 1.7) * r * 0.45 + rip, cy + dy + Math.sin(j * 2.3) * r * 0.3 + rip * 0.3, r * (0.7 - j * 0.08), r * (0.5 - j * 0.05), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** One soft puff (ink, flame, smoke), drawn once per colour and reused. */
const blobs = new Map<string, HTMLCanvasElement>();
function blob(rgb: string): HTMLCanvasElement {
  const had = blobs.get(rgb);
  if (had) return had;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.3, `rgba(${rgb},0.82)`);
  grad.addColorStop(0.55, `rgba(${rgb},0.4)`);
  grad.addColorStop(0.8, `rgba(${rgb},0.1)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  blobs.set(rgb, c);
  return c;
}

/** 🐙 / 🦑 fresh ink sits BEHIND the animals (it comes out of the siphon, not out of thin air), then drifts on top so they can hide in it */
const INK_BEHIND = 0.8; // seconds a puff stays behind
const INK_SWAP = 0.6; // seconds it takes to cross over (a soft fade, never a pop)

/**
 * The effects, in two layers: 'under' (drawn before the creatures: only fresh ink) and 'over' (after them: everything,
 * ink once it has crossed over). Each puff fades from one layer into the other, so the total stays about the same.
 */
export function drawFx(ctx: CanvasRenderingContext2D, w: World, layer: 'under' | 'over' = 'over'): void {
  // 🔥 the fire lights up what's around it (you see it most at night)
  for (const a of layer === 'over' ? w.agents : []) {
    const p = a.fire ? firePower(a) : 0;
    if (!p) continue;
    const [mx, my, dx, dy] = fireMouth(a);
    const s = a.size * a.scale, cx = mx + dx * s * 1.2, cy = my + dy * s * 1.2, r = s * 3.2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,170,70,${(0.2 * p * (0.45 + 0.55 * w.night) * (0.9 + 0.1 * Math.sin(w.time * 31))).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }
  for (const f of w.fx) {
    if (f.life < 0) continue; // the second ring waits a beat
    if (layer === 'under' && f.kind !== 'ink') continue;
    const k = 1 - f.life / f.max;
    if (f.kind === 'fire') {
      // white-hot at the mouth → yellow → orange → dull red as it cools; tongues stretch along the way they fly
      const u = 1 - k;
      const r = f.r * (1 + 4.2 * u);
      const stretch = 1 + Math.min(1, Math.hypot(f.vx, f.vy) / 260) * 0.9;
      const img = blob(u < 0.18 ? '255,246,205' : u < 0.42 ? '255,196,70' : u < 0.7 ? '255,112,28' : '176,48,16');
      const al = Math.min(1, f.life / 0.03) * Math.pow(k, 0.8);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(Math.atan2(f.vy, f.vx));
      ctx.scale(stretch, 1 / Math.sqrt(stretch));
      ctx.globalAlpha = al * 0.6;
      ctx.drawImage(img, -r * 1.5, -r * 1.5, r * 3, r * 3);
      ctx.globalCompositeOperation = 'lighter'; // overlapping flame adds up: the core burns out to white
      ctx.globalAlpha = al * 0.5;
      ctx.drawImage(img, -r * 1.5, -r * 1.5, r * 3, r * 3);
      ctx.restore();
      continue;
    }
    if (f.kind === 'smoke') {
      const u = 1 - k;
      const r = f.r * (1 + 1.4 * u) + f.life * 1.5;
      ctx.save();
      ctx.globalAlpha = 0.36 * Math.min(1, u * 6) * k;
      ctx.translate(f.x, f.y);
      ctx.rotate((f.seed ?? 0) + f.life * 0.4);
      ctx.scale(1.2, 0.85);
      ctx.drawImage(blob('54,50,48'), -r * 1.5, -r * 1.5, r * 3, r * 3);
      ctx.restore();
      continue;
    }
    if (f.kind === 'ember') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,${Math.round(120 + 110 * k)},${Math.round(40 + 60 * k)},${(0.4 + 0.6 * k).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }
    if (f.kind === 'leaf') {
      const sd = f.seed!;
      const ph = f.life * (1.6 + (sd % 1.7)) + sd;
      const tumble = sd % 10 < 3;
      // falling: tilts with its swing (a tumbler spins) and turns edge-on and back; in the grass: flat, at its own angle
      const ang = f.rest ? sd % 6.28 : tumble ? f.life * (4 + (sd % 3)) * (sd % 2 < 1 ? 1 : -1) : 0.75 * Math.sin(ph) + ((sd % 1.2) - 0.6);
      const flip = f.rest ? 0.55 : 0.2 + 0.8 * Math.abs(Math.cos(ph * 1.3 + sd));
      const al = f.rest ? Math.min(1, (f.max - f.life) / 1.5) : Math.min(1, f.life / 0.15);
      const r = f.r, ry = r * 0.55 * flip;
      ctx.save();
      ctx.globalAlpha = al;
      ctx.translate(f.x, f.y);
      ctx.rotate(ang);
      ctx.fillStyle = LEAF_TINTS[f.tint ?? 0];
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.quadraticCurveTo(0, -ry * 2, r, 0);
      ctx.quadraticCurveTo(0, ry * 2, -r, 0);
      ctx.fill();
      ctx.restore();
      continue;
    }
    if (f.kind === 'silt') {
      // 🗿 a sandy cloud on the bottom: grows and thins out
      const r = f.r * (1 + 1.6 * (1 - k));
      const al = 0.42 * Math.min(1, f.life / 0.12) * Math.min(1, k / 0.5);
      ctx.save();
      ctx.globalAlpha = al;
      ctx.translate(f.x, f.y);
      ctx.scale(1.5, 0.7); // flat: it rolls along the sand
      ctx.drawImage(blob('214,190,142'), -r * 1.5, -r * 1.5, r * 3, r * 3);
      ctx.restore();
      continue;
    }
    if (f.kind === 'stink' || f.kind === 'dust') {
      // 🦨 a faint yellowish haze (the smell itself you'd never see) · 🦬 dust: soft puffs that spread thin and go
      const r = puffR(f);
      const peak = f.kind === 'stink' ? 0.2 : 0.32;
      const al = peak * Math.pow(f.r / r, 0.5) * Math.min(1, f.life / 0.15) * Math.min(1, k / 0.4);
      if (al < 0.004) continue;
      const seed = f.seed ?? f.r;
      ctx.save();
      ctx.globalAlpha = al;
      ctx.translate(f.x, f.y);
      ctx.scale(1.25 + 0.2 * Math.sin(seed * 5), 0.8); // wider than tall: it spreads along the ground
      ctx.drawImage(blob(f.kind === 'stink' ? '206,204,122' : '204,180,136'), -r * 1.5, -r * 1.5, r * 3, r * 3);
      ctx.restore();
      continue;
    }
    if (f.kind === 'mist' || f.kind === 'dirt') {
      ctx.fillStyle = f.kind === 'mist' ? `rgba(238,228,160,${(0.8 * Math.min(1, k * 2)).toFixed(3)})` : `rgba(96,70,44,${Math.min(1, k * 3).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    if (f.kind === 'hiss') {
      // 🦢 short arcs out of the beak, spreading
      const d = f.seed ?? 1;
      ctx.strokeStyle = `rgba(245,248,255,${(0.75 * k).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) {
        const r = f.r + i * 5 + (1 - k) * 9;
        ctx.beginPath();
        ctx.arc(f.x - d * f.r, f.y, r, d > 0 ? -0.55 : Math.PI - 0.55, d > 0 ? 0.55 : Math.PI + 0.55);
        ctx.stroke();
      }
      continue;
    }
    if (f.kind === 'click') {
      ctx.strokeStyle = `rgba(240,248,255,${0.9 * k})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r + (1 - k) * 30, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    if (f.kind === 'z') {
      ctx.fillStyle = `rgba(232,238,255,${0.85 * Math.sin(Math.PI * (1 - k))})`; // fades in, fades out
      ctx.font = `italic 600 ${(f.r * (0.7 + 0.5 * (1 - k))).toFixed(1)}px system-ui, sans-serif`;
      ctx.fillText('z', f.x, f.y);
      continue;
    }
    if (f.kind === 'ink') {
      // billows out fast, then only creeps wider; the same ink over more water = thinner (dense core, smoky edge)
      const r = f.r * (1 + 2.4 * (1 - Math.exp(-f.life * 1.1))) + f.life * 0.5;
      const t = Math.min(1, Math.max(0, (f.life - INK_BEHIND) / INK_SWAP));
      const over = t * t * (3 - 2 * t); // smoothstep: 0 = all behind the animals, 1 = all on top
      const alpha = 0.92 * Math.pow(f.r / r, 1.1) * Math.min(1, f.life / 0.05) * Math.min(1, k / 0.4) * (layer === 'over' ? over : 1 - over);
      if (alpha < 0.004) continue;
      const seed = f.seed ?? 0;
      const e = 0.28 * Math.sin(seed * 7); // no puff is a perfect circle
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(f.x, f.y);
      ctx.rotate(seed + f.life * 0.25 * Math.cos(seed * 3));
      ctx.scale(1 + e, 1 - e);
      ctx.drawImage(blob(f.tint ? '9,12,24' : '20,13,12'), -r * 1.5, -r * 1.5, r * 3, r * 3); // 🦑 blue-black · 🐙 brown-black
      ctx.restore();
      continue;
    }
    if (f.kind === 'bubble') {
      ctx.strokeStyle = `rgba(216,241,255,${0.5 * k})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    if (f.kind === 'ripple') {
      ctx.strokeStyle = `rgba(210,240,255,${0.45 * k})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, f.r + (1 - k) * 34, (f.r + (1 - k) * 34) * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(220,245,255,${0.85 * k})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** One creature: flip to face its way, rotate with its body, squash & stretch; half under water looks under water. */
export function drawAgent(ctx: CanvasRenderingContext2D, w: World, a: Agent, dpr: number, sprite: SpriteFn): void {
  const size = a.size * a.scale;
  const s = sprite(a.sp.beh === 'whale' && w.heavy ? '🐳' : a.emoji, size, dpr); // 🐳 spouting for joy, today only
  const sw = s.width / dpr;
  const native = a.sp.face;
  // side-on sprites turn like a real body: they swing through edge-on (a.turn eases -1 ↔ 1) instead of snapping over
  const side = native === 'L' || native === 'R';
  const f = side ? (a.turn >= 0 ? 1 : -1) : a.face;
  const thin = side ? Math.max(0.14, Math.abs(a.turn)) : 1;
  const draw = () => {
    ctx.save();
    ctx.translate(a.x, a.y);
    if (a.sp.beh === 'jet' && native === 'U') ctx.rotate(a.ang); // 🦑 already points along its jet
    else if (native === 'U' || native === 'D') {
      // sprites drawn standing: 🦎 head up, 🐊 head down. Laid down head-first (mirror for the other way)
      if (a.face === 1) ctx.scale(-1, 1);
      ctx.rotate((native === 'U' ? -1 : 1) * Math.PI / 2 - a.ang);
    }
    else if (a.sp.beh === 'penguin' && (a.med === 'water' || (a.med === 'jump' && a.jumpTo === 'water'))) {
      // 🐧 swims lying down, head first (the sprite stands face-on): turning round swings it up through upright, then over
      ctx.rotate(a.turn * Math.PI / 2 + Math.sign(a.turn || 1) * Math.abs(a.turn) * a.ang);
    }
    else ctx.rotate(native === 'F' ? a.ang : f === 1 ? a.ang : -a.ang);
    const flip = native === 'L' ? f === 1 : native === 'R' ? f === -1 : false;
    if (side) ctx.rotate((ROT0[a.emoji] ?? 0) * (flip ? -1 : 1)); // sprites drawn mid-leap: level them out
    ctx.scale((flip ? -1 : 1) * a.sx * thin, a.sy);
    ctx.drawImage(s, -sw / 2, -sw / 2, sw, sw);
    ctx.restore();
  };
  // a soft shadow where the feet are (or will land): walkers sit on the ground, hops and pounces read as real jumps
  if (a.dig !== undefined) {
    // 🦡 the hole it's going down (or coming out of)
    ctx.fillStyle = `rgba(38,26,16,${(0.85 * a.alpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(a.x, a.gy - 1, size * 0.36, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if ((a.med === 'land' && !a.wade) || (a.med === 'jump' && a.jumpTo === 'land')) {
    const ground = a.med === 'land' ? a.gy : a.landY;
    const up = ground - (a.y + size * 0.42); // how high the feet are
    if (up > -3) {
      const k = clamp(1 - up / 140, 0.35, 1);
      ctx.fillStyle = `rgba(0,0,0,${0.2 * k * a.alpha})`;
      ctx.beginPath();
      ctx.ellipse(a.x, ground + size * 0.05, size * 0.34 * k, size * 0.085 * k, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // ✨ the aura event: a warm light round it that comes up, breathes, and fades (it looks normal otherwise, D-530)
  if (w.auraEv?.who === a) {
    const k = auraLight(w.auraEv.t) * (0.8 + 0.2 * w.night) * a.alpha;
    const r = size * (1.35 + 0.08 * Math.sin(w.time * 3.1 + a.quirk * 6.28));
    const g = ctx.createRadialGradient(a.x, a.y, size * 0.12, a.x, a.y, r);
    g.addColorStop(0, `rgba(255,246,210,${(0.62 * k).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(255,214,120,${(0.3 * k).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,196,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 🪼 glows a little in the dark
  if (a.sp.beh === 'jelly' && w.night > 0.2) {
    ctx.fillStyle = `rgba(140,220,255,${0.09 * w.night})`;
    for (const r of [0.9, 0.6]) {
      ctx.beginPath();
      ctx.arc(a.x, a.y, size * r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = a.alpha;
  const surf = w.geo.surface + waveAt(w, a.x);
  const top = a.y - size / 2, bottom = a.y + size / 2;
  if (a.dig !== undefined || a.kneel) {
    // 🦡 what's down the hole is out of sight · 🐫 the folded legs are under it
    ctx.save();
    ctx.beginPath();
    ctx.rect(a.x - size, top - size, size * 2, a.gy + (a.kneel ? 2 : -1) - (top - size));
    ctx.clip();
    draw();
    ctx.restore();
  } else if (!a.far && a.band === 0 && top < surf && bottom > surf && (a.med !== 'land' || !!a.wade) && a.med !== 'tree' && a.med !== 'air') {
    // the bit above the waterline: as is · the bit below: through the water
    ctx.save();
    ctx.beginPath();
    ctx.rect(a.x - size, top - size, size * 2, surf - top + size);
    ctx.clip();
    draw();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(a.x - size, surf, size * 2, bottom - surf + size);
    ctx.clip();
    ctx.globalAlpha = a.alpha * 0.45;
    draw();
    ctx.restore();
  } else draw();
  // ✨ a few sparkles drift round it while it glows, each twinkling on its own beat: the sign that this is an aura
  if (w.auraEv?.who === a) {
    const k = auraLight(w.auraEv.t) * a.alpha;
    const ring = size * 1.05;
    const SIZES = [1, 0.62, 0.82, 0.5]; // each its own size, so they never read as a pattern
    for (let i = 0; i < 4; i++) {
      // round it the same way the animals go (the event's one direction), each at its own pace
      const th = w.auraEv.dir * w.auraEv.t * (0.55 + i * 0.09) + i * 1.57 + a.quirk * 6.28;
      const tw = 0.5 + 0.5 * Math.sin(w.time * (1.9 + i * 0.45) + i * 2.1 + a.quirk * 9);
      const px = Math.max(8, size * 0.42 * SIZES[i] * (0.85 + 0.15 * tw));
      const sp = sprite('✨', px, dpr);
      const sw = sp.width / dpr;
      ctx.globalAlpha = k * (0.25 + 0.55 * tw); // twinkles between 25 % and 80 %: never quite solid (always at least 20 % see-through)
      ctx.drawImage(sp, a.x + Math.cos(th) * ring - sw / 2, a.y + Math.sin(th) * ring * 0.8 - sw / 2, sw, sw);
    }
  }
  ctx.globalAlpha = 1;
}
