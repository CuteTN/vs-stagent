import { CHUNK_COLS, ROWS, T, type Chunk } from './claw-physics.ts';

// ---- ✴️ Claw Dash chunks (D-995, D-1021, D-1024, D-1027): hand-made, 100 ---------------------------------------------------------
// A chunk is 40 cells long, 11 rows above its ground (row 1 = just above the ground, row 11 = just under the ceiling).
// Rules every chunk keeps, so any chunk can sit next to any other on any floor:
// - columns 0–8 stay empty: that's where you land after dropping in from above or coming up from below;
// - columns 34–39 are empty but for the way-up platform, and from column 34 on you're running on the ground (or the
//   platform) or in a plain jump from it, whatever you did in the chunk (D-1022). So any chunk can follow any other:
//   no pair is ever checked. `npm run check:claw` checks every rule here, once per chunk;
// - a chunk ends with normal gravity;
// - the way up a floor is the KIT: a platform on row 5 (columns 31–39) whose red pad at column 39 launches you through
//   the next chunk's mouth on the floor above. You run onto its pad: never a jump to land on it.
// - a chunk ends with normal gravity: a gravity trick ends with a passive down portal, or with a flip-back orb whose
//   miss is a crash (ceiling spikes or a hanging wall), so nothing leaves you upside down (you'd fall UP through the
//   next floor's mouth);
// - upside down, everything mirrors (D-1024): a hanging platform or step is a floor to jump onto, ceiling spikes are
//   ground spikes, and a jump goes down.
// Friendly rules (D-1001), each one learned from the friendliness bot, which plays every chunk like a slightly sloppy
// human: every click must have at least 5 frames (1/12 s, D-1023) of room, even right after an off-centre click before it:
// - a plain jump faces at most 3 spikes in a row (it clears a triple with room to spare); a pad or orb skip faces 4+,
//   so the pad or orb is clearly THE way (D-1015). Pink pads / orbs are too weak for 4: teeth above force them instead;
// - every hanging spike below the ceiling hangs from a block (hs adds it);
// - a step is 1 block high; steps are 6+ cells apart (closer and one jump's arc has to land exactly) and the top
//   tread is 5+ cells long before you jump off it;
// - no spike under a block on rows 2–4: a head bump drops you onto it;
// - an orb you click while running sits ON the ground (or on the block
//   you run on) and one click on it = the orb (D-1017); an orb up in the air is part of a jump chain (D-1020): it sits
//   at the top of the arc before it, and every orb of a chain is needed (a bot check removes each one in turn);
// - a black orb sits up high (D-1019): it slams you under a wall that hangs from the ceiling;
// - a pad sits on the running line (never a pad you must land on); a portal you jump into is 3 cells tall, so any
//   jump near it counts; both always land you on clear ground;
// - the way up is one of the 5 below (D-1010); reaching it needs a click, never "do nothing";
// - right after a flip the ceiling stays clear for a few cells: there is no time to react. A portal or a blue pad
//   never drops you straight onto a spike: doing nothing after one lands you safely (D-1025);
// - an orb takes a buffer click (click early, keep holding, it fires at the touch) and a click on its first 5 touch
//   frames; all of those must work, and nothing ever needs a late click (D-1029). So an orb sits where the cube moves
//   slowly up or down (the top of an arc, the ceiling run): a fast pass leaves too few touch frames;
// - no rushed clicks: two clicks take effect at least 1/4 s apart (D-1028), so a chain is spread out, not packed;
// - gravity is forced back down where a chunk ends (D-1008), but every flip here still ends in a down portal or a flip-back orb.
// The id is what the test panel shows: tell me "c07 is too tight at the triple" and I know where to look.

type Op = (cells: T[][]) => void;
const put = (cells: T[][], col: number, row: number, t: T) => {
  if (col < 0 || col >= CHUNK_COLS || row < 1 || row >= ROWS) throw new Error(`cell ${col},${row} is outside a chunk`);
  cells[row][col] = t;
};
/** n spikes in a row on `row` (row 1 = on the ground; on a block top: the row above it) */
export const sp = (col: number, n = 1, row = 1): Op => (c) => { for (let k = 0; k < n; k++) put(c, col + k, row, T.SpikeUp); };
/** n spikes hanging from `row` (11 = from the ceiling); lower down they hang from a block above each (D-1016) */
export const hs = (col: number, n = 1, row = 11): Op => (c) => {
  for (let k = 0; k < n; k++) {
    put(c, col + k, row, T.SpikeDown);
    if (row < ROWS - 1) put(c, col + k, row + 1, T.Block);
  }
};
/** a block w wide, h tall, its bottom-left cell at (col, row) */
export const bl = (col: number, row: number, w = 1, h = 1): Op => (c) => { for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) put(c, col + x, row + y, T.Block); };
const ORB = { y: T.OrbY, p: T.OrbP, r: T.OrbR, k: T.OrbK, b: T.OrbB, g: T.OrbG } as const;
const PAD = { Y: T.PadY, P: T.PadP, R: T.PadR, B: T.PadB } as const;
const GATE = { up: T.PortalY, down: T.PortalB, swap: T.PortalG } as const;
export const orb = (k: keyof typeof ORB, col: number, row: number): Op => (c) => put(c, col, row, ORB[k]);
/** a pad lies on whatever is under it: row 1 = on the ground */
export const pad = (k: keyof typeof PAD, col: number, row = 1): Op => (c) => put(c, col, row, PAD[k]);
/** a portal 3 cells tall, its bottom at (col, row): up = fall upward, down = fall downward again, swap = the other way */
export const gate = (k: keyof typeof GATE, col: number, row = 1): Op => (c) => { for (let y = 0; y < 3; y++) put(c, col, row + y, GATE[k]); };
/** the way up a floor (see the rules above) */
export const KIT: Op[] = [bl(31, 5, 9), pad('R', 39, 6)];

export function make(id: string, ...ops: (Op | Op[])[]): Chunk {
  const cells: T[][] = Array.from({ length: ROWS }, () => new Array(CHUNK_COLS).fill(T.Empty));
  for (const op of ops.flat()) op(cells);
  for (let r = 1; r < ROWS; r++) for (let col = 0; col < 9; col++) if (cells[r][col]) throw new Error(`${id}: column ${col} must stay empty`);
  // the exit (D-1022): empty from column 34, except the way-up platform, so every chunk ends the same
  const kit = cells.some((row) => row.includes(T.PadR));
  for (let r = 1; r < ROWS; r++)
    for (let col = 34; col < CHUNK_COLS; col++)
      if (cells[r][col] !== (kit && ((r === 5 && col >= 31) || (r === 6 && col === 39)) ? (r === 5 ? T.Block : T.PadR) : T.Empty))
        throw new Error(`${id}: column ${col}, row ${r} breaks the exit zone`);
  return { id, cells };
}

// the 5 ways up (D-1010), each its own look; every one needs a click to choose it and ends on the KIT platform
/** floating stairs: jump onto row 2, then row 4, then the platform */
const STAIRS: Op[] = [bl(19, 2, 4), bl(25, 4, 3)];
const STAIRS2: Op[] = [bl(19, 2, 5), bl(26, 4, 3)];
/** a ledge you jump onto; its yellow pad throws you onto the platform */
const LEDGE_PAD: Op[] = [bl(20, 2, 6), pad('Y', 25, 3)];
/** jump into the floating up-portal, run on the ceiling, the down-portal drops you onto the platform */
const CEILING: Op[] = [gate('up', 20, 2), gate('down', 29, 9)];
/** click the blue orb at running height: the same ceiling run, flipped by the orb */
const BLUE_FLIP: Op[] = [orb('b', 20, 1), gate('down', 29, 9)];
/** click the green orb at running height: it flips you up like the blue one, just without the push */
const GREEN_FLIP: Op[] = [orb('g', 20, 1), gate('down', 29, 9)];
/** a red orb at running height on a 1-high block: one click lands you on the platform */
const BOOSTER: Op[] = [bl(22, 1, 6), orb('r', 26, 2)];

// every chunk = an early section + a late one (D-1011) or a way up, picked by the friendliness bot from all pairings
export const CHUNKS: Chunk[] = [
  // ---- with a way up (D-1010): stairs, a pad on a ledge, a ceiling run, a blue-orb flip, the orb booster ----
  make('c01-pink-hop-stairs', orb('p', 10, 1), sp(12), hs(9, 5, 4), STAIRS2, KIT),
  make('c02-pair-stairs-spike', sp(11, 2), STAIRS, sp(31), KIT),
  make('c03-pink-pad-stairs-pair', pad('P', 11), sp(12, 2), hs(10, 5, 4), STAIRS, sp(30, 2), KIT),
  make('c04-spike-stairs-spike', sp(11), STAIRS, sp(31), KIT),
  make('c05-triple-stairs', sp(11, 3), STAIRS, KIT),
  make('c06-block-ledge-pad-pair', bl(10, 1, 4), sp(14), LEDGE_PAD, sp(30, 2), KIT),
  make('c07-hop-ledge-pad', bl(11, 1, 3), LEDGE_PAD, KIT),
  make('c08-spike-ledge-pad-spike', sp(12), LEDGE_PAD, sp(31), KIT),
  make('c09-pair-ledge-pad-pair', sp(11, 2), LEDGE_PAD, sp(30, 2), KIT),
  make('c10-pink-pad-ledge-pad', pad('P', 11), sp(12, 2), hs(10, 5, 4), LEDGE_PAD, KIT),
  make('c11-red-hop-ceiling-spike', orb('r', 10, 1), sp(12, 5), CEILING, sp(31), KIT),
  make('c12-teeth-ceiling-pair', hs(10, 3, 4), sp(15), CEILING, sp(30, 2), KIT),
  make('c13-block-ceiling', bl(10, 1, 4), sp(14), CEILING, KIT),
  make('c14-pink-hop-ceiling-spike', orb('p', 10, 1), sp(12), hs(9, 5, 4), CEILING, sp(31), KIT),
  make('c15-hop-ceiling-pair', bl(11, 1, 3), CEILING, sp(30, 2), KIT),
  make('c16-teeth-blue-flip', hs(10, 3, 4), sp(15), BLUE_FLIP, KIT),
  make('c17-red-hop-blue-flip-spike', orb('r', 10, 1), sp(12, 5), BLUE_FLIP, sp(31), KIT),
  make('c18-triple-blue-flip-pair', sp(11, 3), BLUE_FLIP, sp(30, 2), KIT),
  make('c19-spike-blue-flip', sp(12), BLUE_FLIP, KIT),
  make('c20-pair-blue-flip-spike', sp(11, 2), BLUE_FLIP, sp(31), KIT),
  make('c21-pink-pad-booster', pad('P', 11), sp(12, 2), hs(10, 5, 4), BOOSTER, KIT),
  make('c22-teeth-booster', hs(10, 3, 4), sp(15), BOOSTER, KIT),
  make('c23-block-booster', bl(10, 1, 4), sp(14), BOOSTER, KIT),
  make('c24-pink-hop-booster', orb('p', 10, 1), sp(12), hs(9, 5, 4), BOOSTER, KIT),

  // ---- no way up: 2 sections (D-1011), then stay or drop at the next mouth ----
  make('c25-spike-then-spikes', sp(12), sp(24), sp(31)),
  make('c26-pair-then-yellow-pad', sp(11, 2), pad('Y', 22), sp(23, 5)),
  make('c27-pink-pad-then-teeth', pad('P', 11), sp(12, 2), hs(10, 5, 4), hs(22, 4, 4), sp(28)),
  make('c28-teeth-then-pink-pads', hs(10, 3, 4), sp(15), pad('P', 22), sp(23, 2), pad('P', 28), sp(29, 2), hs(21, 10, 4)),
  make('c29-block-then-swap', bl(10, 1, 4), sp(14), gate('swap', 22), gate('swap', 29, 9)),
  make('c30-pink-hop-then-pairs', orb('p', 10, 1), sp(12), hs(9, 5, 4), sp(22, 2), sp(29, 2)),
  make('c31-hop-then-red-hop', bl(11, 1, 3), orb('r', 23, 1), sp(25, 5)),
  make('c32-yellow-pad-then-hop', pad('Y', 10), sp(11, 5), bl(23, 1, 4)),
  make('c33-red-hop-then-low-roof', orb('r', 10, 1), sp(12, 5), bl(22, 4, 8), sp(25)),
  make('c34-under-teeth-then-block-drop', sp(10), hs(15, 4, 4), bl(22, 1, 4), sp(26, 2)),
  make('c35-triple-then-triple', sp(11, 3), sp(25, 3)),
  make('c36-singles-then-flip-run', sp(10), sp(14), gate('up', 16), hs(25), gate('down', 28, 9)),
  make('c37-pair-spike-then-blue-flip', sp(10, 2), sp(17), orb('b', 22, 1), sp(24, 5), gate('down', 28, 9)),
  make('c38-pink-hops-then-pink-pads', orb('p', 9, 1), sp(11), orb('p', 15, 1), sp(17), hs(9, 10, 4), pad('P', 22), sp(23, 2), pad('P', 28), sp(29, 2), hs(21, 10, 4)),
  make('c39-spike-then-blue-flip', sp(12), orb('b', 22, 1), sp(24, 5), gate('down', 28, 9)),
  make('c40-pair-then-spikes', sp(11, 2), sp(24), sp(31)),
  make('c41-pink-pad-then-yellow-pad', pad('P', 11), sp(12, 2), hs(10, 5, 4), pad('Y', 22), sp(23, 5)),
  make('c42-teeth-then-teeth', hs(10, 3, 4), sp(15), hs(22, 4, 4), sp(28)),
  make('c43-block-then-pairs', bl(10, 1, 4), sp(14), sp(22, 2), sp(29, 2)),
  make('c44-pink-hop-then-swap', orb('p', 10, 1), sp(12), hs(9, 5, 4), gate('swap', 22), gate('swap', 29, 9)),
  make('c45-red-hop-then-red-hop', orb('r', 10, 1), sp(12, 5), orb('r', 23, 1), sp(25, 5)),
  make('c46-hop-then-block-drop', bl(11, 1, 3), bl(22, 1, 4), sp(26, 2)),
  make('c47-under-teeth-then-hop', sp(10), hs(15, 4, 4), bl(23, 1, 4)),
  make('c48-yellow-pad-then-low-roof', pad('Y', 10), sp(11, 5), bl(22, 4, 8), sp(25)),
  make('c49-triple-then-flip-run', sp(11, 3), gate('up', 17), hs(26), gate('down', 28, 9)),
  make('c50-singles-then-triple', sp(10), sp(17), sp(25, 3)),

  // ---- mid-air orb chains (D-1020) and black orbs up high (D-1019): every orb is needed, missing one is a crash ----
  make('c51-yellow-yellow-then-pair', sp(11, 10), orb('y', 12, 3), orb('y', 15, 5), sp(29, 2)),
  make('c52-yellow-pink-then-spike', sp(11, 10), orb('y', 12, 4), orb('p', 16, 5), sp(30)),
  make('c53-pink-pink-pink', sp(11, 14), orb('p', 12, 4), orb('p', 16, 4), orb('p', 20, 4)),
  // a spike before a pillar fixes where you jump from, so its orb comes at the same spot every time
  make('c54-two-pillars', sp(12), orb('y', 13, 4), bl(16, 1, 1, 3), orb('y', 18, 5), sp(19), bl(22, 1, 1, 3)),
  make('c55-air-blue-flip', sp(11, 5), orb('b', 12, 3), gate('down', 24, 9)),
  make('c56-yellow-black-wall-then-pair', sp(11, 5), orb('y', 13, 4), orb('k', 16, 5), bl(19, 3, 3, 9), sp(29, 2)),
  make('c57-yellow-black-wall-then-spike', sp(11, 5), orb('y', 13, 4), orb('k', 16, 6), bl(18, 3, 3, 9), sp(30)),
  make('c58-pink-yellow-then-spike', sp(11, 9), orb('p', 13, 3), orb('y', 16, 4), sp(30)),
  make('c59-yellow-blue-flip', sp(11, 10), orb('y', 12, 3), orb('b', 15, 5), gate('down', 28, 9)),
  make('c60-pillar-then-pair', sp(12), orb('y', 13, 4), bl(16, 1, 1, 4), sp(29, 2)),

  // ---- upside down (D-1024): on the ceiling you jump onto hanging platforms and steps, then flip back ----
  // a hanging platform has ceiling spikes above it, so staying on the ceiling is a crash; a flip-back orb on the
  // platform keeps those spikes going to cell 33, so missing it is a crash too (never upside down at the exit)
  make('c61-portal-platform-portal', gate('up', 9), bl(17, 10, 8), hs(17, 11), gate('down', 25, 7)),
  make('c62-blue-platform-blue', orb('b', 10, 1), sp(12, 6), bl(18, 10, 7), hs(18, 16), orb('b', 24, 9)),
  make('c63-portal-platform-green', gate('up', 9), bl(17, 10, 7), hs(17, 17), orb('g', 23, 9)),
  make('c64-green-platform-blue', orb('g', 10, 1), sp(13, 6), bl(19, 10, 6), hs(19, 15), orb('b', 24, 9)),
  make('c65-blue-pad-platform-portal', pad('B', 11), sp(12, 5), bl(19, 10, 6), hs(19, 9), gate('down', 25, 7)),
  make('c66-portal-hanging-stairs', gate('up', 9), bl(17, 10, 4), bl(23, 8, 3), hs(17, 12), gate('down', 26, 5)),
  // the portal hangs at the step's end: a jump off the step would dive under one on the ceiling
  make('c67-blue-hanging-step', orb('b', 10, 1), sp(12, 6), bl(17, 11, 6), gate('down', 23, 8)),
  make('c68-green-hanging-hop', orb('g', 10, 1), sp(13, 6), bl(19, 11, 3), gate('down', 26, 9)),

  // ---- ceiling spikes and flip-back orbs (D-1024): a missed flip-back runs into a hanging wall or ceiling spikes ----
  make('c69-green-ceiling-pair', orb('g', 10, 1), sp(13, 6), hs(21, 2), gate('down', 28, 9)),
  make('c70-blue-ceiling-spike-blue', orb('b', 10, 1), sp(12, 6), hs(18), orb('b', 24, 11), bl(28, 9, 2, 3)),
  make('c71-green-green-wall', orb('g', 10, 1), sp(13, 5), orb('g', 21, 11), bl(27, 9, 2, 3)),
  make('c72-portal-green-spikes', gate('up', 10), orb('g', 19, 11), hs(23, 7)),
  make('c73-blue-pad-blue-spikes', pad('B', 11), sp(12, 5), orb('b', 21, 11), hs(24, 6)),
  // upside down, a blue orb at the top of a jump off the ceiling (D-1020, mirrored)
  make('c74-portal-air-blue-pair', gate('up', 9), hs(18, 9), orb('b', 20, 9), sp(30, 2)),
  make('c75-air-blue-blue-wall', sp(11, 5), orb('b', 12, 3), orb('b', 20, 11), bl(25, 9, 2, 3)),
  // a green orb in the air dips you a jump's height first: spikes under that dip would kill, so it stays clear
  make('c76-yellow-green-chain', sp(11, 12), orb('y', 12, 3), orb('g', 15, 5), gate('down', 26, 9)),
  make('c77-air-green-over-bed', sp(11), orb('g', 13, 2), sp(18, 8), gate('down', 27, 9)),

  // ---- ways up with a green or blue flip (D-1024) ----
  make('c78-pair-green-flip-up', sp(11, 2), GREEN_FLIP, KIT),
  make('c79-pink-hop-green-flip-up', orb('p', 10, 1), sp(12), hs(9, 5, 4), GREEN_FLIP, KIT),
  make('c80-spike-blue-ceiling-spike-up', sp(11), orb('b', 16, 1), hs(24), gate('down', 29, 9), KIT),

  // ---- three blues in a row and blue chains (D-1027): spread out (D-1028), each orb met where the cube moves slowly
  // (the top of an arc, or on the ceiling run), so a buffer click and the first touch frames all work (D-1029) ----
  make('c81-ground-blue-air-blue-air-blue', orb('b', 10, 1), sp(12, 5), orb('b', 13, 9), orb('b', 17, 2), bl(18, 9, 2, 3), sp(19, 6), gate('down', 27, 9)),
  // a tall portal: a cube still rising from the last blue would slip under a short one and stay upside down
  make('c82-blue-ceiling-blue-air-blue', sp(11, 7), orb('b', 13, 4), orb('b', 18, 11), bl(22, 9, 1, 3), orb('b', 21, 4), sp(22, 5), gate('down', 26, 9), gate('down', 26, 6)),
  make('c83-blue-pad-blue-blue', pad('B', 11), sp(12, 5), orb('b', 14, 8), orb('b', 17, 2), bl(19, 9, 2, 3), sp(20, 4), gate('down', 27, 9)),
  make('c84-air-blue-blue-under-wall', sp(11, 6), orb('b', 13, 4), orb('b', 16, 9), bl(23, 9, 2, 3), sp(26, 2)),
  make('c85-blue-ceiling-green', sp(11, 6), orb('b', 13, 4), orb('g', 20, 11), bl(24, 9, 2, 3), sp(30)),
  make('c86-blue-ceiling-green-air-blue', sp(11, 6), orb('b', 12, 3), orb('g', 17, 11), bl(21, 9, 1, 3), orb('b', 21, 3), sp(22, 6), gate('down', 27, 9)),

  // ---- green chains (D-1027): a green in the air dips you first, so nothing sharp lies under the dip ----
  make('c87-air-green-ceiling-green', sp(11), orb('g', 13, 2), sp(18, 6), orb('g', 23, 11), bl(28, 9, 2, 3)),
  make('c88-air-green-ceiling-blue', sp(11), orb('g', 13, 2), sp(18, 6), orb('b', 23, 11), bl(27, 9, 2, 3)),
  make('c89-green-ceiling-air-blue', orb('g', 10, 1), sp(14, 5), hs(20, 7), orb('b', 21, 9), sp(28, 2)),
  make('c90-green-ceiling-yellow-over-spikes', orb('g', 10, 1), sp(13, 6), hs(19, 7), orb('y', 21, 9), gate('down', 27, 9)),

  // ---- mixed colours (D-1027): a hop, a jump or a launch, then a flip at its top ----
  make('c91-yellow-green', sp(11, 10), orb('y', 12, 4), orb('g', 16, 5), hs(26, 2), gate('down', 28, 9)),
  make('c92-yellow-green-blue', sp(11, 10), orb('y', 12, 3), orb('g', 16, 6), orb('b', 22, 7), bl(26, 9, 2, 3)),
  make('c93-yellow-blue', sp(11, 9), orb('y', 12, 4), orb('b', 15, 6), gate('down', 26, 9)),
  make('c94-pink-green', sp(11, 9), orb('p', 12, 4), orb('g', 15, 5), gate('down', 26, 9)),
  make('c95-pink-blue', sp(11, 9), orb('p', 12, 4), orb('b', 16, 4), gate('down', 26, 9)),
  make('c96-red-green', orb('r', 10, 1), sp(12, 11), orb('g', 14, 6), gate('down', 27, 9)),
  make('c97-red-blue', orb('r', 10, 1), sp(12, 11), orb('b', 15, 6), gate('down', 27, 9)),

  // ---- ways up with a mid-air flip (D-1027) ----
  make('c98-air-green-up', sp(11), orb('g', 13, 2), gate('down', 29, 9), KIT),
  make('c99-air-blue-up', sp(11, 2), sp(18), orb('b', 19, 4), gate('down', 29, 9), KIT),
  make('c100-yellow-green-up', sp(15), orb('y', 16, 3), orb('g', 19, 5), gate('down', 29, 9), KIT),
];
