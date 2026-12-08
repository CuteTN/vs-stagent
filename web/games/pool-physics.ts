// 🎱 Billiard Pool's table, without the drawing: cushions, pockets, rolling balls. Kept free of the page (no canvas, no
// imports) so a test script can run breaks and pots through the very same physics the game uses.
// All numbers are field px (the 720 × 560 play field, the bottom 56 px kept for the score row) and seconds.

/** ball radius: bigger than a real table's proportion (about 7 px here), so the animal on each ball can be read */
export const R = 13;
/** the felt (the playing surface inside the cushion noses) */
export const L = 45, T = 87, RT = 675, B = 417;
export const W = RT - L, H = B - T, CX = (L + RT) / 2, CY = (T + B) / 2;
/**
 * Where the cushions stop either side of a pocket. Sized against the ball, not the table (the balls are oversized):
 * a real corner mouth is ~2.1 ball widths and a side one ~2.3; these are ~2.7 and ~3.1, about 1.35× real, as agreed
 * ("a little bit easier to score").
 */
export const CORNER_M = 50, SIDE_M = 40;

export interface Pocket { x: number; y: number; r: number; side: boolean }
/**
 * Capture circles, not the drawn holes: a ball whose centre gets inside drops. A corner one sits just inside the felt's
 * corner so a ball snug in the corner, or rolling along a rail into it, goes down; a ball that gets its centre past the
 * cushion line anywhere else in a mouth drops too (see step), so a slow ball can never stall in a pocket's throat.
 */
export const POCKETS: readonly Pocket[] = [
  { x: L + 4, y: T + 4, r: 24, side: false },
  { x: CX, y: T - 2, r: 22, side: true },
  { x: RT - 4, y: T + 4, r: 24, side: false },
  { x: L + 4, y: B - 4, r: 24, side: false },
  { x: CX, y: B + 2, r: 22, side: true },
  { x: RT - 4, y: B - 4, r: 24, side: false },
];

/** the cushion noses as segments [ax, ay, bx, by]; their ends are the pocket jaws a ball can rattle off */
export const CUSHIONS: readonly (readonly [number, number, number, number])[] = [
  [L + CORNER_M, T, CX - SIDE_M, T],
  [CX + SIDE_M, T, RT - CORNER_M, T],
  [L + CORNER_M, B, CX - SIDE_M, B],
  [CX + SIDE_M, B, RT - CORNER_M, B],
  [L, T + CORNER_M, L, B - CORNER_M],
  [RT, T + CORNER_M, RT, B - CORNER_M],
];

/** a cushion gives back 72% of the speed into it and 95% along it; balls are nearly perfectly elastic */
const E_RAIL = 0.72, RAIL_GRIP = 0.95, E_BALL = 0.95;
/**
 * Slowing down: a constant roll drag plus a part that grows with speed. Constant alone made a hard break bounce round
 * for ages; with the speed part a full-power break settles in about 4–5 s.
 */
const DRAG = 95, DAMP = 0.62, STOP = 5;

/** a pull (pointer minus cue ball) up to MAX_PULL; the first DEAD px are the ball itself, so a press on it is no shot */
export const MAX_PULL = 140, DEAD = R, MIN_PULL = 6, POWER = 11.5;

export interface Ball { x: number; y: number; vx: number; vy: number; /** -1 = the cue ball, else the animal's index */ kind: number }
export interface Pot { ball: Ball; pocket: Pocket }

export const speed = (b: Ball) => Math.hypot(b.vx, b.vy);
export const moving = (balls: readonly Ball[]) => balls.some((b) => b.vx !== 0 || b.vy !== 0);

/** the pull kept within reach */
export function clampPull(dx: number, dy: number): [number, number] {
  const l = Math.hypot(dx, dy);
  return l > MAX_PULL ? [(dx / l) * MAX_PULL, (dy / l) * MAX_PULL] : [dx, dy];
}
/** 0…1 of full power for a pull */
export const power = (dx: number, dy: number) => Math.max(0, Math.min(1, (Math.hypot(dx, dy) - DEAD) / (MAX_PULL - DEAD)));
/** the cue ball's velocity for a pull: away from the pull, faster the further; undefined = too short to be a shot */
export function shot(dx: number, dy: number): [number, number] | undefined {
  const l = Math.hypot(dx, dy);
  if (l - DEAD < MIN_PULL) return undefined;
  const v = (Math.min(l, MAX_PULL) - DEAD) * POWER;
  return [(-dx / l) * v, (-dy / l) * v];
}

/** 10 balls in a 1-2-3-4 triangle at the foot, apex towards the cue ball; `kinds` already shuffled */
export function rack(kinds: number[]): Ball[] {
  const gap = 0.6; // a hair apart: touching balls would count as a collision before the break
  const d = 2 * R + gap, dx = (d * Math.sqrt(3)) / 2, x0 = L + W * 0.72;
  const out: Ball[] = [];
  let k = 0;
  for (let col = 0; col < 4; col++)
    for (let j = 0; j <= col; j++) out.push({ x: x0 + col * dx, y: CY + (j - col / 2) * d, vx: 0, vy: 0, kind: kinds[k++] });
  return out;
}
export const cueStart = (): Ball => ({ x: L + W * 0.25, y: CY, vx: 0, vy: 0, kind: -1 });

/** a random spot for the cue ball after a scratch: on the felt, clear of every ball, away from the pockets */
export function freeSpot(balls: readonly Ball[], rnd: () => number = Math.random): [number, number] {
  const m = R + 18;
  for (let k = 0; k < 600; k++) {
    const x = L + m + rnd() * (W - 2 * m), y = T + m + rnd() * (H - 2 * m);
    if (POCKETS.some((p) => Math.hypot(x - p.x, y - p.y) < p.r + 3 * R)) continue;
    if (balls.some((b) => Math.hypot(x - b.x, y - b.y) < 2 * R + 10)) continue;
    return [x, y];
  }
  return [L + W * 0.25, CY]; // a table so crowded nothing fits is not reachable with 10 balls, but never loop forever
}

const nearestPocket = (x: number, y: number) => POCKETS.reduce((a, p) => (Math.hypot(x - p.x, y - p.y) < Math.hypot(x - a.x, y - a.y) ? p : a));

/**
 * Moves every ball by dt and returns those that dropped (already taken out of `balls`, in the order they fell). Sub-steps
 * so no ball moves more than a third of its radius at a time: a full-power shot can't skip through a ball or a cushion.
 */
export function step(balls: Ball[], dt: number): Pot[] {
  const pots: Pot[] = [];
  const top = balls.reduce((m, b) => Math.max(m, speed(b)), 0);
  if (top === 0) return pots;
  const n = Math.max(1, Math.ceil((top * dt) / (R / 3)));
  const h = dt / n;
  for (let s = 0; s < n; s++) {
    for (const b of balls) {
      const v = speed(b);
      if (v === 0) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      const nv = v - (DRAG + DAMP * v) * h;
      if (nv < STOP) (b.vx = 0), (b.vy = 0);
      else (b.vx *= nv / v), (b.vy *= nv / v);
    }
    for (const b of balls) {
      for (const [ax, ay, bx, by] of CUSHIONS) {
        const sx = bx - ax, sy = by - ay;
        const t = Math.max(0, Math.min(1, ((b.x - ax) * sx + (b.y - ay) * sy) / (sx * sx + sy * sy)));
        const qx = ax + sx * t, qy = ay + sy * t;
        const dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy);
        if (d >= R || d === 0) continue;
        const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
        (b.x = qx + nx * R), (b.y = qy + ny * R);
        if (vn >= 0) continue;
        const tx = b.vx - vn * nx, ty = b.vy - vn * ny;
        b.vx = tx * RAIL_GRIP - E_RAIL * vn * nx;
        b.vy = ty * RAIL_GRIP - E_RAIL * vn * ny;
      }
    }
    for (let i = 0; i < balls.length; i++)
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i], c = balls[j];
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
        if (d >= 2 * R) continue;
        const nx = d ? dx / d : 1, ny = d ? dy / d : 0;
        const push = (2 * R - d) / 2;
        (a.x -= nx * push), (a.y -= ny * push), (c.x += nx * push), (c.y += ny * push);
        const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
        if (rel <= 0) continue;
        // equal masses: the normal parts swap (less a touch of loss); the sideways parts stay, hence the 90° split
        const j2 = ((1 + E_BALL) / 2) * rel;
        (a.vx -= j2 * nx), (a.vy -= j2 * ny), (c.vx += j2 * nx), (c.vy += j2 * ny);
      }
    const fell: Pot[] = [];
    for (let k = balls.length - 1; k >= 0; k--) {
      const b = balls[k];
      let p = POCKETS.find((q) => Math.hypot(b.x - q.x, b.y - q.y) < q.r);
      // past the cushion line = through a mouth (the cushions keep it in everywhere else); a squeeze that ever pushed
      // a ball out far from a pocket is put back rather than counted as a pot
      if (!p && (b.x < L || b.x > RT || b.y < T || b.y > B)) {
        const q = nearestPocket(b.x, b.y);
        if (Math.hypot(b.x - q.x, b.y - q.y) < 75) p = q;
        else (b.x = Math.max(L + R, Math.min(RT - R, b.x))), (b.y = Math.max(T + R, Math.min(B - R, b.y)));
      }
      if (!p) continue;
      balls.splice(k, 1);
      fell.unshift({ ball: b, pocket: p });
    }
    pots.push(...fell);
  }
  return pots;
}

export type Aim =
  | { kind: 'ball'; x: number; y: number; hit: Ball; dirX: number; dirY: number }
  | { kind: 'rail'; x: number; y: number };

/**
 * Where a shot from the cue ball along (ux, uy) (a unit vector) first touches something: the ghost-ball spot where it
 * meets the first ball, and the way that ball will roll (along the line of centres), or the point where it meets a
 * rail. Straight only: it doesn't follow bounces, and treats the pockets as rail.
 */
export function aim(balls: readonly Ball[], cue: Ball, ux: number, uy: number): Aim {
  let best = Infinity, hit: Ball | undefined;
  for (const b of balls) {
    if (b === cue) continue;
    const fx = cue.x - b.x, fy = cue.y - b.y;
    const fu = fx * ux + fy * uy, disc = fu * fu - (fx * fx + fy * fy - 4 * R * R);
    if (disc < 0) continue;
    const t = -fu - Math.sqrt(disc);
    if (t >= 0 && t < best) (best = t), (hit = b);
  }
  let rail = Infinity;
  if (ux > 0) rail = Math.min(rail, (RT - R - cue.x) / ux);
  if (ux < 0) rail = Math.min(rail, (L + R - cue.x) / ux);
  if (uy > 0) rail = Math.min(rail, (B - R - cue.y) / uy);
  if (uy < 0) rail = Math.min(rail, (T + R - cue.y) / uy);
  rail = Math.max(0, rail);
  if (hit && best <= rail) {
    const x = cue.x + ux * best, y = cue.y + uy * best;
    const d = Math.hypot(hit.x - x, hit.y - y) || 1;
    return { kind: 'ball', x, y, hit, dirX: (hit.x - x) / d, dirY: (hit.y - y) / d };
  }
  return { kind: 'rail', x: cue.x + ux * rail, y: cue.y + uy * rail };
}
