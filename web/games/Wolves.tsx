import { useEffect, useRef } from 'react';
import { emit } from '../events.ts';
import { drawEmoji, FH, FW, board, fieldPoint, outline, setupCanvas, type GameProps } from './kit.ts';

// ---- 🐺 Hunting Wolves ---------------------------------------------------------------------------------------------
// 15 sheep, 3 per animal, 2 wolves: yours and a bot. The animal on the last sheep left is the prize. There's no losing:
// the bot keeps eating until one is left, so the only question is which one.

// ---- sim: pure (no DOM), so it can be run headless to check the game's length ----------------------------------------
const SCORE_H = 56;
/** the paddock's inside, where centres may go (the fence is drawn just outside it) */
const L = 30, T = 30, R = FW - 30, B = FH - SCORE_H - 28;
const PER_ANIMAL = 3;
// bodies drawn at SIZE× their sketch (the field felt empty at 1×); the radii follow so catches and crowding still fit what you see
const SIZE = 1.4;
const WOLF_MAX = 195, WOLF_ACC = 480, WOLF_R = 15 * SIZE;
// a wolf with nothing to chase slows to a stop lazily: braking as hard as it speeds up felt like turning on a dime
const WOLF_BRAKE = 320;
// ~90% of a wolf: a sheep in the open escapes for a while but loses on a straight run, and a fence corner ends it
const SHEEP_MAX = WOLF_MAX * 0.9, SHEEP_WALK = 16, SHEEP_R = 13 * SIZE;
const FLEE_R = 165, SEP_R = 28 * SIZE, NEIGH_R = 95, FENCE_R = 48;
const CATCH_D = WOLF_R + SHEEP_R - 6;
/** the wolf eats: it slows right down for this long and can't catch another, so kills never chain in one frame */
export const CHOMP_T = 0.25;
const RETARGET = 1;
// after a meal the bot only trots for a while: without it two wolves cleared the flock in well under a minute, and the
// lull is the player's window to get between the bot and their favourite
const FULL_T = 9, FULL_SLOW = 0.35;

export interface Sheep { i: number; x: number; y: number; vx: number; vy: number; fear: number; wander: number; walk: boolean; walkIn: number; face: number; dead: number }
export interface Wolf { x: number; y: number; vx: number; vy: number; face: number; chomp: number; full: number; bite: [number, number]; target: number; retarget: number }
/** mine = sheep your wolf ate: 0 at the end earns the 🦥 Lazy Wolf secret · bites = when it ate them (sim seconds) */
export interface Sim { sheep: Sheep[]; wolves: Wolf[]; alive: number; winner: number; time: number; mine: number; bites: number[] }

const len = (x: number, y: number) => Math.hypot(x, y) || 1;

export function makeSim(animals: number, rand = Math.random): Sim {
  const sheep: Sheep[] = [];
  const cx = (L + R) / 2, cy = (T + B) / 2;
  for (let k = 0; k < animals * PER_ANIMAL; k++) {
    // one loose flock in the middle; the animals interleaved so no colour starts bunched on one side
    const a = rand() * Math.PI * 2, r = 20 + rand() * 90;
    sheep.push({ i: k % animals, x: cx + Math.cos(a) * r * 1.3, y: cy + Math.sin(a) * r * 0.8, vx: 0, vy: 0, fear: 0, wander: rand() * Math.PI * 2, walk: rand() < 0.5, walkIn: rand() * 3, face: rand() < 0.5 ? -1 : 1, dead: -1 });
  }
  const wolf = (x: number, face: number): Wolf => ({ x, y: cy, vx: 0, vy: 0, face, chomp: 0, full: 0, bite: [0, 0], target: -1, retarget: 0 });
  return { sheep, wolves: [wolf(L + 20, 1), wolf(R - 20, -1)], alive: sheep.length, winner: -1, time: 0, mine: 0, bites: [] };
}

/** the bot's pick: one of the 3 sheep nearest it, at random; the one it's already after counts twice, so it mostly
 * keeps its line but still sometimes switches to a neighbour (and can't be lured forever by one sheep) */
function pickTarget(s: Sim, w: Wolf, rand: () => number): number {
  const near = s.sheep
    .map((sh, k) => ({ k, d: sh.dead < 0 ? Math.hypot(sh.x - w.x, sh.y - w.y) : Infinity }))
    .filter((o) => o.d < Infinity)
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);
  if (!near.length) return -1;
  const weights = near.map((o) => (o.k === w.target ? 2 : 1));
  let pick = rand() * weights.reduce((a, b) => a + b, 0);
  for (let j = 0; j < near.length; j++) if ((pick -= weights[j]) < 0) return near[j].k;
  return near[near.length - 1].k;
}

function steerWolf(w: Wolf, dx: number, dy: number, dt: number) {
  // (dx, dy) = wanted direction × throttle (length ≤ 1); velocity changes at a capped rate = inertia, no instant turns
  const m = Math.hypot(dx, dy);
  const slow = w.chomp > 0 ? 0.25 : w.full > 0 ? FULL_SLOW + (1 - FULL_SLOW) * (1 - w.full / FULL_T) ** 2 : 1;
  const tx = dx * WOLF_MAX * slow, ty = dy * WOLF_MAX * slow;
  let ex = tx - w.vx, ey = ty - w.vy;
  const e = Math.hypot(ex, ey);
  const cap = (m > 0.05 ? WOLF_ACC : WOLF_BRAKE) * dt;
  if (e > cap && e > 0) (ex *= cap / e), (ey *= cap / e);
  w.vx += ex;
  w.vy += ey;
  w.x += w.vx * dt;
  w.y += w.vy * dt;
  if (w.x < L) (w.x = L), (w.vx = Math.max(0, w.vx));
  if (w.x > R) (w.x = R), (w.vx = Math.min(0, w.vx));
  if (w.y < T) (w.y = T), (w.vy = Math.max(0, w.vy));
  if (w.y > B) (w.y = B), (w.vy = Math.min(0, w.vy));
  if (Math.abs(w.vx) > 12) w.face = Math.sign(w.vx);
  w.chomp = Math.max(0, w.chomp - dt);
  w.full = Math.max(0, w.full - dt);
}

/** one tick. `player` = the player's wolf's wanted direction × throttle, or null to let it coast to a stop */
export function stepSim(s: Sim, dt: number, player: [number, number] | null, rand = Math.random): void {
  s.time += dt;
  const over = s.winner >= 0;
  const [pw, bot] = s.wolves;

  // ---- wolves
  steerWolf(pw, over || !player ? 0 : player[0], over || !player ? 0 : player[1], dt);
  bot.retarget -= dt;
  if (!over && (bot.retarget <= 0 || bot.target < 0 || s.sheep[bot.target].dead >= 0)) (bot.target = pickTarget(s, bot, rand)), (bot.retarget = RETARGET);
  let bx = 0, by = 0;
  if (!over && bot.target >= 0) {
    const t = s.sheep[bot.target];
    // aims a little ahead of the sheep: aiming at where it is makes a pursuer trail behind forever
    const ax = t.x + t.vx * 0.3 - bot.x, ay = t.y + t.vy * 0.3 - bot.y;
    const d = len(ax, ay);
    (bx = ax / d), (by = ay / d);
  }
  steerWolf(bot, bx, by, dt);
  // the two wolves bump instead of overlapping: that's also how you shoulder the bot off your favourite
  const wx = bot.x - pw.x, wy = bot.y - pw.y, wd = Math.hypot(wx, wy);
  if (wd < WOLF_R * 2 + 4 && wd > 0.01) {
    const push = (WOLF_R * 2 + 4 - wd) / 2, nx = wx / wd, ny = wy / wd;
    (pw.x -= nx * push), (pw.y -= ny * push), (bot.x += nx * push), (bot.y += ny * push);
    const rel = (bot.vx - pw.vx) * nx + (bot.vy - pw.vy) * ny;
    if (rel < 0) (pw.vx += rel * nx * 0.5), (pw.vy += rel * ny * 0.5), (bot.vx -= rel * nx * 0.5), (bot.vy -= rel * ny * 0.5);
  }

  // ---- sheep
  for (const sh of s.sheep) {
    if (sh.dead >= 0) {
      sh.dead += dt;
      continue;
    }
    let sx = 0, sy = 0, cx = 0, cy = 0, ax = 0, ay = 0, nn = 0;
    for (const o of s.sheep) {
      if (o === sh || o.dead >= 0) continue;
      const dx = sh.x - o.x, dy = sh.y - o.y, d = Math.hypot(dx, dy);
      if (d < SEP_R && d > 0.01) (sx += (dx / d) * (1 - d / SEP_R)), (sy += (dy / d) * (1 - d / SEP_R));
      if (d < NEIGH_R) (cx += o.x), (cy += o.y), (ax += o.vx), (ay += o.vy), nn++;
    }
    if (nn) {
      (cx = cx / nn - sh.x), (cy = cy / nn - sh.y);
      const cd = len(cx, cy);
      (cx /= cd), (cy /= cd);
      const ad = Math.hypot(ax, ay);
      if (ad > 1) (ax /= ad), (ay /= ad);
      else (ax = 0), (ay = 0);
    }
    let fx = 0, fy = 0, scare = 0;
    if (!over) {
      for (const w of s.wolves) {
        const dx = sh.x - w.x, dy = sh.y - w.y, d = Math.hypot(dx, dy);
        if (d >= FLEE_R) continue;
        const k = 1 - d / FLEE_R;
        (fx += (dx / len(dx, dy)) * k * k), (fy += (dy / len(dx, dy)) * k * k);
        scare = Math.max(scare, Math.min(1, k * 1.6));
      }
    }
    // fear jumps up at once and settles slowly: a flock stays jumpy for a while after a wolf passes
    sh.fear += (scare - sh.fear) * Math.min(1, dt * (scare > sh.fear ? 8 : 0.7));
    const calm = 1 - sh.fear;
    sh.walkIn -= dt;
    if (sh.walkIn <= 0) (sh.walk = !sh.walk), (sh.walkIn = sh.walk ? 1.5 + rand() * 3 : 1 + rand() * 4);
    sh.wander += (rand() - 0.5) * 3 * dt;
    // the fence push is deliberately weaker than a close wolf's: pressed hard enough, a sheep ends up cornered
    let ex = 0, ey = 0;
    if (sh.x < L + FENCE_R) ex += 1 - (sh.x - L) / FENCE_R;
    if (sh.x > R - FENCE_R) ex -= 1 - (R - sh.x) / FENCE_R;
    if (sh.y < T + FENCE_R) ey += 1 - (sh.y - T) / FENCE_R;
    if (sh.y > B - FENCE_R) ey -= 1 - (B - sh.y) / FENCE_R;
    const dx = fx * 3.2 + sx * 1.8 + cx * (0.15 + 0.35 * calm) + ax * 0.45 + Math.cos(sh.wander) * 0.55 * calm + ex * 1.3;
    const dy = fy * 3.2 + sy * 1.8 + cy * (0.15 + 0.35 * calm) + ay * 0.45 + Math.sin(sh.wander) * 0.55 * calm + ey * 1.3;
    const dm = Math.hypot(dx, dy);
    // a grazing sheep stands still half the time, but still shuffles aside when crowded
    const graze = sh.walk ? SHEEP_WALK : Math.min(SHEEP_WALK, Math.hypot(sx, sy) * 40);
    const speed = graze + (SHEEP_MAX - graze) * Math.min(1, sh.fear * 1.15);
    const tx = dm > 0.01 ? (dx / dm) * speed * Math.min(1, dm) : 0;
    const ty = dm > 0.01 ? (dy / dm) * speed * Math.min(1, dm) : 0;
    // eased toward the wanted velocity rather than set: that's what keeps the headings smooth instead of jittery
    const ease = Math.min(1, dt * (2.5 + sh.fear * 3.5));
    sh.vx += (tx - sh.vx) * ease;
    sh.vy += (ty - sh.vy) * ease;
    const v = Math.hypot(sh.vx, sh.vy);
    if (v > SHEEP_MAX) (sh.vx *= SHEEP_MAX / v), (sh.vy *= SHEEP_MAX / v);
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    if (sh.x < L) (sh.x = L), (sh.vx = Math.max(0, sh.vx));
    if (sh.x > R) (sh.x = R), (sh.vx = Math.min(0, sh.vx));
    if (sh.y < T) (sh.y = T), (sh.vy = Math.max(0, sh.vy));
    if (sh.y > B) (sh.y = B), (sh.vy = Math.min(0, sh.vy));
    if (Math.abs(sh.vx) > 6) sh.face = Math.sign(sh.vx);
  }

  // ---- catches: one at a time, so two wolves biting together can never leave zero sheep
  if (over) return;
  for (const w of s.wolves) {
    if (w.chomp > 0 || s.alive <= 1) continue;
    for (const sh of s.sheep) {
      if (sh.dead >= 0 || Math.hypot(sh.x - w.x, sh.y - w.y) > CATCH_D) continue;
      sh.dead = 0;
      sh.vx = sh.vy = 0;
      w.chomp = CHOMP_T;
      if (w === s.wolves[1]) w.full = FULL_T; // only the bot: yours slowing after each catch felt sluggish
      w.bite = [sh.x, sh.y];
      s.alive--;
      if (w === s.wolves[0]) s.mine++, s.bites.push(s.time);
      break;
    }
  }
  if (s.alive === 1) s.winner = s.sheep.findIndex((sh) => sh.dead < 0);
}
// ---- end of sim ------------------------------------------------------------------------------------------------------

const COLORS = ['#ff6b77', '#ffa94d', '#ffd84a', '#72dd8c', '#4cc3ff', '#c3a8ff'];
const YOU = '#4cc3ff';
const PUFF_T = 0.6;
/** after the last bite: the chomp, the puff, then a moment on the survivor */
const WIN_BEAT = 1.6;
const KEYS: Record<string, number> = { ArrowUp: 1, w: 1, W: 1, ArrowDown: 2, s: 2, S: 2, ArrowLeft: 4, a: 4, A: 4, ArrowRight: 8, d: 8, D: 8 };
const FLUFF: [number, number, number][] = [[-8, 1, 7.5], [-3, -4, 8], [4, -4, 8], [9, 1, 7], [-4, 5, 7.5], [4, 5, 7.5], [0, 0, 9]];

// a fixed seed so the grass looks the same each game (and on every resize)
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

export function HuntingWolves({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const n = prizes.length;
    const sim = makeSim(n);
    const slots = prizes.map((emoji, i) => ({ emoji, c: COLORS[i % COLORS.length], left: PER_ANIMAL, pulse: 0 }));
    let ptr: [number, number] | undefined;
    let keys = 0;
    let raf = 0, last = performance.now(), time = 0, overT = -1, paid = false, hungry = false;

    // the grass and fence never change: painted once, then copied each frame
    const bg = document.createElement('canvas');
    bg.width = FW * dpr;
    bg.height = FH * dpr;
    {
      const g = bg.getContext('2d')!;
      g.scale(dpr, dpr);
      board(g);
      const gx = L - 18, gy = T - 18, gw = R - L + 36, gh = B - T + 36;
      const grass = g.createLinearGradient(0, gy, 0, gy + gh);
      grass.addColorStop(0, '#2f4a3c');
      grass.addColorStop(1, '#263d33');
      g.fillStyle = grass;
      g.beginPath();
      g.roundRect(gx, gy, gw, gh, 10);
      g.fill();
      const rnd = seeded(7);
      g.strokeStyle = 'rgba(150,200,150,0.16)';
      g.lineWidth = 1.2;
      for (let k = 0; k < 260; k++) {
        const x = gx + 8 + rnd() * (gw - 16), y = gy + 8 + rnd() * (gh - 16);
        g.beginPath();
        g.moveTo(x - 3, y + 2);
        g.lineTo(x - 2, y - 3);
        g.moveTo(x, y + 2);
        g.lineTo(x + 0.5, y - 4);
        g.moveTo(x + 3, y + 2);
        g.lineTo(x + 3.5, y - 2);
        g.stroke();
      }
      for (let k = 0; k < 14; k++) {
        g.fillStyle = ['#ffe9a8', '#f4f1ea', '#c3a8ff'][k % 3];
        g.globalAlpha = 0.55;
        g.beginPath();
        g.arc(gx + 12 + rnd() * (gw - 24), gy + 12 + rnd() * (gh - 24), 1.8, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      // the fence: two rails and posts, a touch outside where centres may go so bodies just touch it
      const fx = L - 16, fy = T - 16, fw = R - L + 32, fh = B - T + 32;
      g.lineCap = 'round';
      for (const [off, c] of [[0, '#8a6440'], [5, '#a77b52']] as const) {
        g.strokeStyle = c;
        g.lineWidth = 3;
        g.strokeRect(fx - off / 2 + 2.5, fy + off - 1, fw - 5 + off, fh - 2);
      }
      g.fillStyle = '#c69766';
      const post = (x: number, y: number) => {
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(x - 3, y - 4, 7, 12);
        g.fillStyle = '#c69766';
        g.fillRect(x - 3.5, y - 6, 7, 12);
      };
      const STEP = 48;
      for (let x = fx; x <= fx + fw + 0.5; x += fw / Math.round(fw / STEP)) post(x, fy), post(x, fy + fh);
      for (let y = fy; y <= fy + fh + 0.5; y += fh / Math.round(fh / STEP)) post(fx, y), post(fx + fw, y);
    }

    const move = (e: PointerEvent) => (ptr = fieldPoint(cv, e));
    const leave = () => (ptr = undefined);
    const key = (e: KeyboardEvent, down: boolean) => {
      const k = KEYS[e.key];
      if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      // W A S D are also the app's shortcuts (A archives, D marks done…): caught on the way down and stopped here, so
      // steering the wolf never also acts on a task behind the game
      e.preventDefault();
      e.stopPropagation();
      keys = down ? keys | k : keys & ~k;
    };
    const kd = (e: KeyboardEvent) => key(e, true), ku = (e: KeyboardEvent) => key(e, false);
    const blur = () => (keys = 0);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerdown', move);
    cv.addEventListener('pointerleave', leave);
    window.addEventListener('keydown', kd, true);
    window.addEventListener('keyup', ku, true);
    window.addEventListener('blur', blur);

    const input = (): [number, number] | null => {
      if (keys) {
        const x = (keys & 8 ? 1 : 0) - (keys & 4 ? 1 : 0), y = (keys & 2 ? 1 : 0) - (keys & 1 ? 1 : 0);
        const m = Math.hypot(x, y);
        return m ? [x / m, y / m] : null;
      }
      if (!ptr) return null;
      const w = sim.wolves[0];
      const dx = ptr[0] - w.x, dy = ptr[1] - w.y, d = Math.hypot(dx, dy);
      if (d < 4) return null;
      // throttle falls off near the pointer, so the wolf settles on it instead of circling round it
      const k = Math.min(1, d / 70) / d;
      return [dx * k, dy * k];
    };

    const drawSheep = (sh: Sheep, k: number) => {
      const s = slots[sh.i];
      const moving = Math.min(1, Math.hypot(sh.vx, sh.vy) / 40);
      const hop = sh.fear > 0.4 ? Math.abs(Math.sin(time * 14 + k)) * 2.5 * sh.fear : 0;
      const squish = sh.dead >= 0 ? 1 - Math.min(1, sh.dead / CHOMP_T) * 0.35 : 1;
      const win = sim.winner === k;
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.scale(SIZE, SIZE);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 14, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      if (win) {
        const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 34);
        glow.addColorStop(0, `rgba(255,230,140,${0.5 * Math.min(1, overT * 2)})`);
        glow.addColorStop(1, 'rgba(255,230,140,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(-36, -36, 72, 72);
      }
      ctx.translate(0, -hop);
      ctx.scale(1, squish);
      ctx.strokeStyle = '#3a3440';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      for (const [j, lx] of [-7, -3, 4, 8].entries()) {
        const swing = Math.sin(time * 12 + k + j * Math.PI) * 2.5 * moving;
        ctx.beginPath();
        ctx.moveTo(lx, 5);
        ctx.lineTo(lx + swing, 12);
        ctx.stroke();
      }
      const f = sh.face;
      ctx.fillStyle = '#3a3440';
      ctx.beginPath();
      ctx.ellipse(f * 13, -3, 5.5, 6.5, f * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(f * 10, -8, 3.5, 2, -f * 0.5, 0, Math.PI * 2);
      ctx.fill();
      // a bright white rim round the whole fleece: without it a sheep blurred into the grass and read as just its badge
      ctx.fillStyle = '#ffffff';
      for (const [x, y, r] of FLUFF) {
        ctx.beginPath();
        ctx.arc(x * f, y + 0.5, r + 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#d8d3c7';
      for (const [x, y, r] of FLUFF) {
        ctx.beginPath();
        ctx.arc(x * f, y + 1.5, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f6f3ec';
      for (const [x, y, r] of FLUFF) {
        ctx.beginPath();
        ctx.arc(x * f, y, r - 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.arc(-f * 2, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,19,32,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // un-scaled for the badge: a sprite blown up by the canvas goes soft
      ctx.scale(1 / SIZE, 1 / SIZE);
      drawEmoji(ctx, s.emoji, -f * 2 * SIZE, 0.5 * SIZE, 10 * SIZE, OUTLINE);
      ctx.restore();
    };

    const drawPuff = (sh: Sheep, k: number) => {
      const p = (sh.dead - CHOMP_T) / PUFF_T;
      const e = 1 - (1 - p) * (1 - p);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p) * 0.9;
      ctx.fillStyle = '#f6f3ec';
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2 + k;
        const r = (4 + e * 22) * SIZE;
        ctx.beginPath();
        ctx.arc(sh.x + Math.cos(a) * r, sh.y + Math.sin(a) * r * 0.7 - e * 8, (5 + e * 6) * SIZE, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawWolf = (w: Wolf, you: boolean) => {
      const c = w.chomp > 0 ? 1 - w.chomp / CHOMP_T : -1;
      const pop = c >= 0 ? Math.sin(c * Math.PI) : 0;
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.scale(SIZE, SIZE);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 15, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      if (you) {
        ctx.strokeStyle = YOU;
        ctx.lineWidth = 2.5;
        ctx.fillStyle = 'rgba(76,195,255,0.18)';
        ctx.beginPath();
        ctx.ellipse(0, 14, 21 + Math.sin(time * 4) * 1.5, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // the bite: a lunge toward the sheep and a bob, rather than a real chew
      if (c >= 0) ctx.translate(((w.bite[0] - w.x) * 0.3 * pop) / SIZE, ((w.bite[1] - w.y) * 0.3 * pop) / SIZE - pop * 4);
      ctx.scale((w.face * (1 + pop * 0.25)) / SIZE, (1 + pop * 0.25) / SIZE);
      drawEmoji(ctx, '🐺', 0, -2 * SIZE, 34 * SIZE, OUTLINE);
      ctx.restore();
    };

    const drawBite = (w: Wolf) => {
      if (w.chomp <= 0) return;
      const c = 1 - w.chomp / CHOMP_T;
      const close = Math.min(1, c / 0.6);
      const [x, y] = w.bite;
      ctx.save();
      ctx.globalAlpha = c < 0.7 ? 1 : 1 - (c - 0.7) / 0.3;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(15,19,32,0.4)';
      ctx.lineWidth = 1;
      for (const side of [-1, 1]) {
        const jy = y + side * (16 - close * 12);
        ctx.beginPath();
        ctx.moveTo(x - 15, jy + side * 3);
        for (let t = 0; t < 5; t++) (ctx.lineTo(x - 15 + t * 6 + 3, jy - side * 6), ctx.lineTo(x - 15 + (t + 1) * 6, jy + side * 3));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd84a';
      ctx.fillText('CHOMP!', x, y - 30 - c * 8);
      ctx.restore();
    };

    /** where your wolf is heading: the mouse point, while the mouse (not the keys) is steering */
    const drawTarget = () => {
      if (!ptr || keys || sim.winner >= 0) return;
      const [x, y] = ptr, r = 9 + Math.sin(time * 5) * 1.5;
      ctx.save();
      ctx.strokeStyle = YOU;
      ctx.fillStyle = 'rgba(76,195,255,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = YOU;
      ctx.fill();
      ctx.restore();
    };

    const drawScore = () => {
      const y0 = FH - SCORE_H;
      ctx.fillStyle = 'rgba(15,19,32,0.45)';
      ctx.fillRect(0, y0, FW, SCORE_H);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, y0, FW, 1);
      const colW = FW / n, cy = y0 + SCORE_H / 2;
      const won = sim.winner >= 0 ? sim.sheep[sim.winner].i : -1;
      slots.forEach((s, i) => {
        const cx = colW * (i + 0.5);
        if (won === i) {
          const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, colW * 0.55);
          glow.addColorStop(0, `rgba(255,230,140,${0.45 * Math.min(1, overT * 3)})`);
          glow.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(cx - colW / 2, y0, colW, SCORE_H);
        }
        ctx.globalAlpha = s.left === 0 ? 0.28 : won >= 0 && won !== i ? 0.45 : 1;
        const k = won === i ? 1 + Math.min(1, overT * 3) * 0.25 : 1 + s.pulse * 0.2;
        drawEmoji(ctx, s.emoji, cx - 14, cy, 26 * k, OUTLINE);
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = s.c;
        ctx.fillText(`×${s.left}`, cx + 6, cy + 1);
        ctx.globalAlpha = 1;
      });
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(bg, 0, 0, FW, FH);
      drawTarget();
      for (const [k, sh] of sim.sheep.entries()) if (sh.dead > CHOMP_T && sh.dead < CHOMP_T + PUFF_T) drawPuff(sh, k);
      // painted back to front by height, so whoever is lower on the field stands in front
      const items: { y: number; f: () => void }[] = [];
      sim.sheep.forEach((sh, k) => (sh.dead < 0 || sh.dead < CHOMP_T) && items.push({ y: sh.y, f: () => drawSheep(sh, k) }));
      sim.wolves.forEach((w, k) => items.push({ y: w.y, f: () => drawWolf(w, k === 0) }));
      items.sort((a, b) => a.y - b.y).forEach((o) => o.f());
      for (const w of sim.wolves) drawBite(w);
      drawScore();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      // clamped at 0 too: the first rAF stamp can be a hair before performance.now() at setup, and a negative step turns positions into NaN (a NaN sheep counts as caught)
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000));
      last = now;
      time += dt;
      // two half steps: at a 30 fps hitch a full step lets a sheep slip past a wolf's mouth
      stepSim(sim, dt / 2, input());
      stepSim(sim, dt / 2, input());
      const b = sim.bites;
      // 🍖 5 of your own catches inside 10 s: fires as it happens, so test coins count too
      if (!hungry && b.length >= 5 && b[b.length - 1] - b[b.length - 5] <= 10) (hungry = true), emit({ type: 'game:hungry' });
      slots.forEach((s, i) => {
        const left = sim.sheep.filter((sh) => sh.i === i && sh.dead < 0).length;
        if (left < s.left) s.pulse = 1;
        s.left = left;
        s.pulse = Math.max(0, s.pulse - dt * 2.5);
      });
      if (sim.winner >= 0) {
        overT = overT < 0 ? 0 : overT + dt;
        if (!paid && overT > WIN_BEAT) (paid = true), done.current(sim.sheep[sim.winner].i, sim.mine === 0 ? ['lazy'] : []);
      }
      draw();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerdown', move);
      cv.removeEventListener('pointerleave', leave);
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku, true);
      window.removeEventListener('blur', blur);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" />;
}
