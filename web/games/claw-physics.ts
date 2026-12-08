// ---- ✴️ Claw Dash: the world, the cube's physics and the course builder (D-982…D-1000) -----------------------------------
// Pure (no DOM, no imports), so a node script can fly the cube through chunks to check jumps and floor changes.
//
// The world is 5 floors stacked up, each a band ROWS cells tall. Row 0 of a band is its ground, which is also the
// ceiling of the band below. A course is COLUMNS of chunks side by side, one chunk per floor per column. Every chunk's
// ground starts with a MOUTH (a gap) on floors 1+: jump it to stay, fall in to drop a floor, or come up through it from
// the floor below. That's what lets any hand-made chunk sit next to any other on any floor.

export const CELL = 30;
export const ROWS = 12;
export const BAND = ROWS * CELL;
export const FLOORS = 5;
export const CHUNK_COLS = 40;
export const CHUNK_W = CHUNK_COLS * CELL;
/** the gap at the start of every chunk's ground (floors 1+): 4 cells, so a cube that doesn't jump falls clean through */
export const MOUTH = 4;
/** ~89 s at SPEED (D-987) */
export const COLUMNS = 23;
export const HALL_COLS = 40;
/** the animal stands this many cells into its hall */
export const ANIMAL_COL = 26;
export const CUBE = 30;
export const SPEED = 311;
/** low-ish gravity = a floaty jump: a triple spike clears with room to spare, like the original's */
export const G = 2100;
/** a fresh life starts this far into its chunk: past the mouth, in the clear landing zone */
export const SPAWN_DX = MOUTH * CELL + 15;
/** a course starts with this much empty ground before its first chunk (D-1018): a breath before the first jump */
export const START_X = -18 * CELL;

// launch speeds come from the HEIGHT each one reaches (px), so tuning G changes how floaty, not how high:
// jump ≈ 2.6 cells, pink orb ≈ 1.5, red orb 5, yellow pad ≈ 4.6, pink pad ≈ 1.8, red pad ≈ 9.3 (clears a floor's ceiling)
const up = (h: number) => Math.round(Math.sqrt(2 * G * h));
const k = Math.sqrt(G / 2700);
export const V = {
  jump: up(78), orbY: up(78), orbP: up(46), orbR: up(150), padY: up(137), padP: up(54), padR: up(280),
  slam: Math.round(1300 * k), flip: Math.round(320 * k), maxFall: Math.round(1600 * k),
};

/** what a cell holds */
export const T = { Empty: 0, Block: 1, SpikeUp: 2, SpikeDown: 3, OrbY: 10, OrbP: 11, OrbR: 12, OrbK: 13, OrbB: 14, OrbG: 15, PadY: 20, PadP: 21, PadR: 22, PadB: 23, PortalY: 30, PortalB: 31, PortalG: 32 } as const;
export type T = (typeof T)[keyof typeof T];
const CHAR: Record<string, T> = { '#': T.Block, '^': T.SpikeUp, v: T.SpikeDown, y: T.OrbY, p: T.OrbP, r: T.OrbR, k: T.OrbK, b: T.OrbB, g: T.OrbG, Y: T.PadY, P: T.PadP, R: T.PadR, B: T.PadB, '1': T.PortalY, '2': T.PortalB, '3': T.PortalG };
export const isOrb = (t: number) => t >= 10 && t < 20;
export const isPad = (t: number) => t >= 20 && t < 30;
export const isPortal = (t: number) => t >= 30 && t < 40;

export interface Chunk { id: string; cells: T[][] /* [row 1..ROWS-1][col] (row 0 = ground, always solid) */ }

/**
 * A chunk drawn as text: 11 lines, top row first (row 11 … row 1); the ground (row 0) is implied. Short lines are
 * padded with empty cells. A portal letter marks its bottom cell; it stands 3 cells tall.
 */
export function chunk(id: string, art: string): Chunk {
  // a template literal brings a blank first and last line along: drop those only (empty rows are real rows)
  const lines = art.split('\n').map((l) => l.trimEnd());
  if (lines.length > ROWS - 1 && lines[0] === '') lines.shift();
  if (lines.length > ROWS - 1 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length !== ROWS - 1) throw new Error(`${id}: ${lines.length} rows, want ${ROWS - 1}`);
  const cells: T[][] = Array.from({ length: ROWS }, () => new Array(CHUNK_COLS).fill(T.Empty));
  lines.forEach((line, k) => {
    if (line.length > CHUNK_COLS) throw new Error(`${id}: row ${ROWS - 1 - k} is ${line.length} long`);
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '.' || ch === ' ') continue;
      const t = CHAR[ch];
      if (t === undefined) throw new Error(`${id}: unknown "${ch}"`);
      cells[ROWS - 1 - k][c] = t;
    }
  });
  return { id, cells };
}

export interface World {
  cols: number;
  rows: number;
  g: Uint8Array;
  /** [floor][column] chunk id */
  course: string[][];
  /** where the halls start (px), = the course's length */
  hallX: number;
  animalX: number;
}

export function buildWorld(course: string[][], chunks: Map<string, Chunk>): World {
  const C = course[0].length;
  const cols = C * CHUNK_COLS + HALL_COLS;
  const rows = FLOORS * ROWS + 1; // + the top floor's ceiling
  const g = new Uint8Array(cols * rows);
  const set = (c: number, r: number, t: T) => (g[r * cols + c] = t);
  for (let f = 0; f < FLOORS; f++) {
    const base = f * ROWS;
    for (let c = 0; c < cols; c++) {
      // no mouth in the first column: nothing comes before it to rise from, and the run-in shouldn't open with a gap
      const inMouth = c >= CHUNK_COLS && c < C * CHUNK_COLS && c % CHUNK_COLS < MOUTH;
      // floor 0 has nowhere to drop to: its ground is whole; the halls' ground is whole too, so a floor stays locked
      if (f === 0 || !inMouth) set(c, base, T.Block);
    }
    for (let j = 0; j < C; j++) {
      const ch = chunks.get(course[f][j]);
      if (!ch) throw new Error(`no chunk ${course[f][j]}`);
      for (let r = 1; r < ROWS; r++) for (let c = 0; c < CHUNK_COLS; c++) if (ch.cells[r][c]) set(j * CHUNK_COLS + c, base + r, ch.cells[r][c]);
    }
  }
  for (let c = 0; c < cols; c++) set(c, FLOORS * ROWS, T.Block);
  const hallX = C * CHUNK_W;
  return { cols, rows, g, course, hallX, animalX: hallX + ANIMAL_COL * CELL };
}

// left of the course is the run-in: every floor's ground (and the top ceiling) goes on, nothing else
export const at = (w: World, c: number, r: number): number =>
  r < 0 || r >= w.rows ? T.Block : c < 0 ? (r % ROWS === 0 ? T.Block : 0) : c >= w.cols ? 0 : w.g[r * w.cols + c];

export interface Cube {
  x: number; // left edge
  y: number; // bottom edge (y grows upward)
  vy: number;
  /** 1 = falls down, -1 = upside down */
  grav: 1 | -1;
  ground: boolean;
  dead: boolean;
  /** orbs / pads / portals already used in this life (by cell index): each works once per pass */
  used: Set<number>;
  /** the button was down last tick: orbs need a fresh click: a hold left over from a jump or an orb never fires one */
  wasHeld: boolean;
  /** seconds left on a mid-air click that touched no orb yet: an orb met within that time, or while the button is
   *  still held (a buffer click), still takes it */
  buf: number;
  /** an orb fired while the button is down: holding doesn't jump again on landing until you let go (D-1014) */
  noAuto: boolean;
}

export const newCube = (x: number, floor: number): Cube => ({ x, y: floor * BAND + CELL, vy: 0, grav: 1, ground: true, dead: false, used: new Set(), wasHeld: false, buf: 0, noAuto: false });
export const floorOf = (y: number): number => Math.max(0, Math.min(FLOORS - 1, Math.floor((y + CUBE / 2) / BAND)));

/** running onto a block edge that's at most this far above your feet lifts you onto it instead of crashing */
const SNAP = 10;
const E = 0.01;

function overlapping(c: Cube, fn: (col: number, row: number) => boolean | void): boolean {
  const c0 = Math.floor((c.x + E) / CELL), c1 = Math.floor((c.x + CUBE - E) / CELL);
  const r0 = Math.floor((c.y + E) / CELL), r1 = Math.floor((c.y + CUBE - E) / CELL);
  for (let col = c0; col <= c1; col++) for (let row = r0; row <= r1; row++) if (fn(col, row)) return true;
  return false;
}

const boxHit = (c: Cube, x0: number, y0: number, x1: number, y1: number, inset = 0) =>
  c.x + inset < x1 && c.x + CUBE - inset > x0 && c.y + inset < y1 && c.y + CUBE - inset > y0;

/** a click this early before touching an orb still counts (a human clicks a hair early far more than late) */
const ORB_BUFFER = 0.1;

/** where an orb takes a click: while the cube visibly touches it, and 8 px after it has run past (a late click still
 *  counts). Nothing before the touch, from any side: an early click is a buffer click that waits for the touch
 *  (D-1029), so it never fires the orb early and launches you short */
export const orbBox = (c: Cube, col: number, row: number) => boxHit(c, col * CELL, row * CELL, (col + 1) * CELL + 8, (row + 1) * CELL);

function fireOrb(c: Cube, t: number, id: number) {
  c.noAuto = true;
  c.used.add(id);
  c.ground = false;
  c.buf = 0;
  const up = c.grav;
  if (t === T.OrbY) c.vy = up * V.orbY;
  else if (t === T.OrbP) c.vy = up * V.orbP;
  else if (t === T.OrbR) c.vy = up * V.orbR;
  else if (t === T.OrbK) c.vy = -up * V.slam;
  else if (t === T.OrbB) (c.grav = -up as 1 | -1), (c.vy = up * V.flip);
  else if (t === T.OrbG) (c.grav = -up as 1 | -1), (c.vy = -up * V.orbY);
}

/** the unused orb the cube touches now, as [type, cell id], or null */
function touchedOrb(w: World, c: Cube): [number, number] | null {
  const c0 = Math.floor(c.x / CELL) - 1, c1 = Math.floor((c.x + CUBE) / CELL) + 1;
  const r0 = Math.floor(c.y / CELL) - 1, r1 = Math.floor((c.y + CUBE) / CELL) + 1;
  for (let col = c0; col <= c1; col++)
    for (let row = r0; row <= r1; row++) {
      const t = at(w, col, row), id = row * w.cols + col;
      if (isOrb(t) && !c.used.has(id) && orbBox(c, col, row)) return [t, id];
    }
  return null;
}

/** one tick. `held` = the jump button is down (click, Space or ↑). Returns true on a crash */
export function step(w: World, c: Cube, held: boolean, dt: number): boolean {
  if (c.dead) return true;
  const press = held && !c.wasHeld;
  c.wasHeld = held;
  if (!held) c.noAuto = false;
  // a buffer click (D-1029): click before the orb and keep holding, and the orb fires the moment you touch it. Only a
  // click that did nothing else stays ready, so a held jump or a held orb never fires the next orb by itself. A buffer
  // click held through a landing stays ready across the jump that holding makes: you still meant the orb
  if (!(held && c.buf > 0)) c.buf = Math.max(0, c.buf - dt);
  // a click on an orb takes the orb, even standing on the ground (as in the original); holding only ever jumps
  const orbNow = press ? touchedOrb(w, c) : null;
  if (orbNow) fireOrb(c, orbNow[0], orbNow[1]);
  else if (held && c.ground && !c.noAuto) (c.vy = c.grav * V.jump), (c.ground = false);
  else if (press) c.buf = ORB_BUFFER;
  c.vy -= c.grav * G * dt;
  if (Math.abs(c.vy) > V.maxFall) c.vy = Math.sign(c.vy) * V.maxFall;

  // ---- forward: hitting a block's face is a crash, unless its top is close enough under your feet to step onto
  const chunkBefore = Math.floor(c.x / CHUNK_W);
  c.x += SPEED * dt;
  // every chunk ends with gravity pointing down (D-1008): whatever flipped you, you can't carry it into the next chunk
  // and get stuck on the ceiling (or fall UP through the next floor's mouth)
  if (c.grav === -1 && Math.floor(c.x / CHUNK_W) > chunkBefore) (c.grav = 1), (c.vy *= 0.5), (c.ground = false);
  if (
    overlapping(c, (col, row) => {
      if (at(w, col, row) !== T.Block) return;
      const top = (row + 1) * CELL, bottom = row * CELL;
      if (c.grav === 1 && top - c.y <= SNAP) return void ((c.y = top), (c.vy = Math.min(c.vy, 0)));
      if (c.grav === -1 && c.y + CUBE - bottom <= SNAP) return void ((c.y = bottom - CUBE), (c.vy = Math.max(c.vy, 0)));
      return true;
    })
  )
    return (c.dead = true);

  // ---- up / down: land on what's below you (in your gravity), bump your head on what's above
  c.y += c.vy * dt;
  c.ground = false;
  // decided once: after a head bump on the first cell vy is 0, and re-reading it per cell would call the bump a
  // landing and lift the cube on top of the ceiling it just hit
  const falling = c.grav * c.vy <= 0;
  overlapping(c, (col, row) => {
    if (at(w, col, row) !== T.Block) return;
    const top = (row + 1) * CELL, bottom = row * CELL;
    if (!boxHit(c, col * CELL, bottom, (col + 1) * CELL, top)) return; // an earlier cell already pushed us clear
    if (c.grav === 1) {
      if (falling) (c.y = top), (c.vy = 0), (c.ground = true);
      else (c.y = bottom - CUBE), (c.vy = 0);
    } else {
      if (falling) (c.y = bottom - CUBE), (c.vy = 0), (c.ground = true);
      else (c.y = top), (c.vy = 0);
    }
  });
  // a head bump can push you back into a block beside you: that's a crash too
  if (overlapping(c, (col, row) => at(w, col, row) === T.Block)) return (c.dead = true);

  // ---- spikes, orbs, pads, portals
  let crash = false;
  const c0 = Math.floor(c.x / CELL) - 1, c1 = Math.floor((c.x + CUBE) / CELL) + 1;
  const r0 = Math.floor(c.y / CELL) - 3, r1 = Math.floor((c.y + CUBE) / CELL) + 1;
  for (let col = c0; col <= c1; col++)
    for (let row = r0; row <= r1; row++) {
      const t = at(w, col, row);
      if (!t || t === T.Block) continue;
      const x = col * CELL, y = row * CELL, id = row * w.cols + col;
      // spikes: a small box in the middle of the triangle, and a cube box inset by 3, so grazing a tip is forgiven
      if (t === T.SpikeUp && boxHit(c, x + 10, y + 1, x + 20, y + 16, 3)) crash = true;
      // a hanging spike kills where it's drawn (D-1016): a sliver of a box let a cube pass visibly through its teeth
      else if (t === T.SpikeDown && boxHit(c, x + 6, y + 6, x + 24, y + 29, 3)) crash = true;
      // a buffered click (a tap just before, or a click still held) fires the orb the moment you touch it
      else if (isOrb(t) && c.buf > 0 && !c.used.has(id) && orbBox(c, col, row)) fireOrb(c, t, id);
      else if (isPad(t) && !c.used.has(id) && c.x + CUBE / 2 >= x + 4 && c.x + CUBE / 2 <= x + CELL - 4 && boxHit(c, x, y, x + CELL, y + 10)) {
        // fires once your middle is over it, not at first touch: the up-exit's launch is timed to that
        // (a floor-crossing launch has ~10 px to spare either side of the next floor's mouth)
        // a pad lies on the block under it and always launches upward (pads are only ever drawn on a floor)
        c.used.add(id);
        c.ground = false;
        if (t === T.PadY) c.vy = V.padY;
        else if (t === T.PadP) c.vy = V.padP;
        else if (t === T.PadR) c.vy = V.padR;
        else if (t === T.PadB) (c.grav = -1), (c.vy = V.padP);
      } else if (isPortal(t) && !c.used.has(id) && boxHit(c, x + 8, y, x + CELL - 8, y + CELL)) {
        // each cell touches only itself: a box reaching above the portal poked through the ground into the floor above
        // and flipped a cube that never went near it
        // a portal is a column of cells: spend all of it, or a swap portal's next cell would flip you straight back
        for (let r = row; at(w, col, r) === t; r--) c.used.add(r * w.cols + col);
        for (let r = row + 1; at(w, col, r) === t; r++) c.used.add(r * w.cols + col);
        const g2 = t === T.PortalY ? -1 : t === T.PortalB ? 1 : (-c.grav as 1 | -1);
        if (g2 !== c.grav) (c.grav = g2), (c.vy *= 0.5), (c.ground = false);
      }
    }
  if (crash) return (c.dead = true);
  if (c.y < -2 * BAND || c.y > (FLOORS + 1) * BAND) return (c.dead = true);
  return false;
}

// ---- proofs: which chunks your play tests have cleared (D-984, D-992; no joints, D-1022) --------------------------------
export interface Proofs {
  chunks: Record<string, number>;
  /** "chunk:id" → your note (D-999): a course skips it until fixed */
  reported: Record<string, string>;
}
export const emptyProofs = (): Proofs => ({ chunks: {}, reported: {} });

/**
 * A new course (D-984). Any chunk can follow any other (D-1022: strict entry and exit rules, `npm run check:claw`).
 * Both modes: any chunk that isn't reported, and a way up from every floor (but the top) at least every 3 columns; a
 * drop needs nothing, every chunk opens with a mouth. Test mode puts the least-proven chunks first (D-993).
 */
export function buildCourse(chunks: Chunk[], p: Proofs, test: boolean, rnd: () => number = Math.random): string[][] {
  const ids = chunks.map((c) => c.id);
  const ok = ids.filter((id) => !p.reported[`chunk:${id}`]);
  const pool = ok.length ? ok : ids;
  const wayUp = new Set(chunks.filter((c) => c.cells.some((row) => row.includes(T.PadR))).map((c) => c.id).filter((id) => pool.includes(id)));
  const pick = (from: string[]) => {
    if (!test) return from[Math.floor(rnd() * from.length)];
    const ws = from.map((id) => 1 / (1 + (p.chunks[id] ?? 0)) ** 2);
    let k = rnd() * ws.reduce((s, x) => s + x, 0);
    for (let i = 0; i < from.length; i++) if ((k -= ws[i]) < 0) return from[i];
    return from[from.length - 1];
  };
  return Array.from({ length: FLOORS }, (_, f) => {
    const row = Array.from({ length: COLUMNS }, () => pick(pool));
    // never trapped on a floor: a way up inside every 3 columns (the top floor has nowhere to go up to)
    if (f < FLOORS - 1 && wayUp.size) for (let j = 0; j < COLUMNS; j++) if (!row.slice(Math.max(0, j - 2), j + 1).some((id) => wayUp.has(id))) row[j] = pick([...wayUp]);
    return row;
  });
}
