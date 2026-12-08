// 🧊 Ice Slinger's world, without the drawing: the mountain, its ice blocks and a flying stone. Kept free of the page
// (no canvas, no imports) so a test script can fly stones through the very same physics the game uses.
// All numbers are field px (the 720 × 560 play field) and seconds.

/** the snowy ground left of the mountain, where the slingshot stands */
export const GROUND = 522;
/** the ice wall high on the mountain: one row per animal, the animal frozen in the deepest block of its row */
export const COLS = 3, ROWS = 5, CW = 64, CH = 62, GX = 470, GY = 48, GW = COLS * CW, GH = ROWS * CH;

/**
 * The mountain's face, top to bottom, as [y, x]: right of it is rock. A craggy cliff straight above the ice (leaning out
 * a little higher up), the ice wall as the face, then a rough slope down to the snow. Fixed, not rolled:
 * a test flies stones against the same mountain the player sees.
 */
export const FACE: readonly (readonly [number, number])[] = [
  [-200, GX - 40], [0, GX - 16], [10, GX - 6], [20, GX + 10], [30, GX + 4], [40, GX + 12], [GY - 2, GX + 6],
  [GY, GX + 2], [GY + GH, GX + 2], // just behind the ice: the wall is the face here
  [GY + GH + 4, GX - 6], [384, 452], [398, 432], [422, 420], [446, 398], [462, 388], [488, 364], [506, 356], [GROUND, 344], [700, 330],
];
export function faceX(y: number): number {
  for (let k = 1; k < FACE.length; k++) {
    const [y1, x1] = FACE[k];
    if (y <= y1) {
      const [y0, x0] = FACE[k - 1];
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0 || 1);
    }
  }
  return FACE[FACE.length - 1][1];
}
/** hits to break a block: the two in front, then the animal's own (tuned by real play) */
export const HP_ICE = 3, HP_ANIMAL = 4;

export const ROCK_R = 9, GRAVITY = 620;
/** a bounce keeps 30% of the speed into the wall and 80% of the speed along it */
const BOUNCE = 0.3, GRIP = 0.8;
/** a hit slower than this (into the surface) doesn't crack the ice: a stone rolling along a tunnel floor is no hit */
export const CRACK_SPEED = 220;

/** the stone at rest in the pouch; pulled back up to MAX_PULL, it flies off at POWER × the pull */
export const POUCH: readonly [number, number] = [97, 424];
export const MAX_PULL = 85, POWER = 11.2, MIN_PULL = 14;

export interface Block { c: number; r: number; hp: number; cracks: number; broken: boolean }
export interface Rock { x: number; y: number; vx: number; vy: number }
export interface Hit { b?: Block; x: number; y: number; speed: number }

export function makeBlocks(): Block[] {
  const out: Block[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) out.push({ c, r, hp: c === COLS - 1 ? HP_ANIMAL : HP_ICE, cracks: 0, broken: false });
  return out;
}

/** a pull (pointer minus pouch) kept within the band's reach */
export function clampPull(dx: number, dy: number): [number, number] {
  const l = Math.hypot(dx, dy);
  return l > MAX_PULL ? [(dx / l) * MAX_PULL, (dy / l) * MAX_PULL] : [dx, dy];
}
export const launch = (dx: number, dy: number): [number, number] => [-dx * POWER, -dy * POWER];

/** what is solid at a point: a block that's still ice, `true` for rock / ground, nothing for air (a broken block is a hole) */
export function solidAt(blocks: Block[], x: number, y: number): Block | true | undefined {
  if (x >= GX && x < GX + GW && y >= GY && y < GY + GH) {
    const b = blocks[Math.floor((y - GY) / CH) * COLS + Math.floor((x - GX) / CW)];
    return b.broken ? undefined : b;
  }
  if (y >= GROUND || x >= faceX(y)) return true;
  return undefined;
}

const PROBES = Array.from({ length: 12 }, (_, k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)]);

/**
 * Moves a stone by dt: gravity, then bounces off whatever it touches. In steps of ≤ 3 px, so a fast stone can't skip
 * through a block. The wall's direction comes from which points round the stone's edge are inside something, so
 * corners and the slanted face need no special case. Returns every touch with its speed into the surface.
 */
export function stepRock(blocks: Block[], r: Rock, dt: number): Hit[] {
  const hits: Hit[] = [];
  const n = Math.max(1, Math.ceil((Math.hypot(r.vx, r.vy) * dt) / 3));
  const h = dt / n;
  for (let s = 0; s < n; s++) {
    r.vy += GRAVITY * h;
    const nx = r.x + r.vx * h, ny = r.y + r.vy * h;
    let mx = 0, my = 0, touched = false;
    const count = new Map<Block, number>();
    for (const [px, py] of PROBES) {
      const hit = solidAt(blocks, nx + px * ROCK_R, ny + py * ROCK_R);
      if (!hit) continue;
      touched = true;
      (mx -= px), (my -= py);
      if (hit !== true) count.set(hit, (count.get(hit) ?? 0) + 1);
    }
    if (!touched) {
      (r.x = nx), (r.y = ny);
      continue;
    }
    let l = Math.hypot(mx, my);
    // wedged evenly on both sides (a gap its own size): push back the way it came
    if (l < 1e-6) (mx = -r.vx), (my = -r.vy), (l = Math.hypot(mx, my) || 1);
    const ux = mx / l, uy = my / l;
    const vn = r.vx * ux + r.vy * uy;
    if (vn >= 0) {
      (r.x = nx), (r.y = ny);
      continue;
    }
    let b: Block | undefined, most = 0;
    for (const [k, v] of count) if (v > most) (b = k), (most = v);
    hits.push({ b, x: nx - ux * ROCK_R, y: ny - uy * ROCK_R, speed: -vn });
    const tx = r.vx - vn * ux, ty = r.vy - vn * uy;
    // a real bounce scuffs it; resting on something, it only slides to a stop
    const grip = -vn > 40 ? GRIP : 1 - 3 * h;
    r.vx = tx * grip - BOUNCE * vn * ux;
    r.vy = ty * grip - BOUNCE * vn * uy;
  }
  return hits;
}
