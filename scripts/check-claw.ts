// ✴️ Claw Dash chunk checker (D-1022). Every rule a chunk must keep so that ANY chunk can follow ANY other, checked
// once per chunk (no pair checks: the work grows with the number of chunks, not with every pair). Run it after adding
// or changing a chunk; it exits non-zero if any chunk breaks a rule.
//   npm run check:claw                 all chunks, 200 sloppy runs each
//   npm run check:claw -- c07 c5       only chunks whose id starts with c07 or c5
//   npm run check:claw -- --runs 30    a quicker pass
//
// The rules:
//  1. landing zone: cells 0–8 are empty (you land there from above, from below, or after the previous chunk)
//  2. exit zone: cells 34–39 are empty except the way-up platform, and from cell 34 on you're running on the ground
//     (or the platform) or in a plain jump from it, whatever you did in the chunk, on every floor: right side up, no
//     orb / pad boost or portal fall still carrying you. From there on every chunk is the same, so joints can't differ
//  3. own floor: inside the chunk you never leave your floor, so the floors above and below can't change a run
//  4. timing: a slightly sloppy bot (taps anywhere in the middle of each window, holds 4–9 frames) gets through every
//     route (stay, up if there's a way up, down) with at least 5 frames (1/12 s) of room for every click (D-1001, D-1023)
//  5. every orb and pad is needed: take any one away and some route that worked no longer does (a skip window under
//     5 frames doesn't count: nobody can aim for it) (D-1015, D-1020)
//  6. a hanging spike below the ceiling hangs from a block (D-1016)
//  7. a portal never sends you straight into a spike: after any flip you don't click yourself (a portal or a blue pad),
//     reached however you got there, doing nothing lands you safely and lets you run REACT frames (D-1025). An orb
//     flip is your own click: the next orb of a chain may be what saves you, and rule 8 covers its timing
//  8. an orb never needs a late click (D-1029): when a bot run clicks an orb, a buffer click (pressed in the air up to
//     BUFFER frames early and held into it) must work, and so must a click on the first TOUCH frames of touching it.
//     A later click is a free bonus: the game takes it, but nothing is built to need it (or to punish it on purpose)
//  9. no rushed clicks (D-1028): on the careful run no two clicks take effect within MIN_GAP frames (a buffer click
//     takes effect at the touch), so a chain gives a beginner time to see the next orb
import { CHUNKS, KIT, make } from '../web/games/claw-chunks.ts';
import {
  BAND, CELL, CHUNK_COLS, CHUNK_W, COLUMNS, CUBE, FLOORS, G, ROWS, SPAWN_DX, T, V,
  at, buildWorld, chunk, floorOf, isOrb, isPad, newCube, orbBox, step, type Chunk, type Cube, type World,
} from '../web/games/claw-physics.ts';

const args = process.argv.slice(2);
const runsAt = args.indexOf('--runs');
const RUNS = runsAt >= 0 ? Number(args[runsAt + 1]) : 200;
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--runs');
const MIN_OK = 5, MIN_SKIP = 5, LANDING = 9, EXIT = 34, REACT = 10, TOUCH = 5, BUFFER = 10, MIN_GAP = 15;
const SUB = 4, DT = 1 / 240, HOLD = 6, LOOK = 400;
const JUMP_H = V.jump ** 2 / (2 * G);

const flat = chunk('flat', Array(ROWS - 1).fill('').join('\n'));
const kitCells = make('kit', KIT).cells;
const clone = (c: Cube): Cube => ({ ...c, used: new Set(c.used) });
const keyOf = (c: Cube) => `${c.wasHeld ? 1 : 0}${c.noAuto ? 1 : 0}|${Math.ceil(c.buf * 240 - 1e-6)}|${Math.round(c.y / 2)}|${Math.round(c.vy / 25)}|${c.grav}|${c.ground ? 1 : 0}|${[...c.used].sort().join(',')}`;
const fineKey = (c: Cube) => `${c.wasHeld ? 1 : 0}${c.noAuto ? 1 : 0}|${Math.ceil(c.buf * 240 - 1e-6)}|${Math.round(c.y * 4)}|${Math.round(c.vy * 4)}|${c.grav}|${c.ground ? 1 : 0}|${[...c.used].sort().join(',')}`;
const hasWayUp = (ch: Chunk) => ch.cells.some((row) => row.includes(T.PadR));
/** the chunk on floor f, column 1, empty chunks everywhere else */
const worldFor = (ch: Chunk, f: number) => {
  const course = Array.from({ length: FLOORS }, () => Array(COLUMNS).fill('flat'));
  course[f][1] = ch.id;
  return buildWorld(course, new Map([['flat', flat], [ch.id, ch]]));
};
// a fixed seed: the same chunks give the same report every time
let seed = 1;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

// ---- rules 1, 2 (cells) and 6 ----------------------------------------------------------------------------------------
function cellRules(ch: Chunk): string[] {
  const out: string[] = [];
  for (let r = 1; r < ROWS; r++)
    for (let c = 0; c < CHUNK_COLS; c++) {
      const t = ch.cells[r][c];
      if (t && c < LANDING) out.push(`landing zone: something at cell ${c}, row ${r}`);
      if (c >= EXIT && t !== (hasWayUp(ch) ? kitCells[r][c] : 0)) out.push(`exit zone: ${t ? 'something' : 'a missing platform piece'} at cell ${c}, row ${r}`);
      if (t === T.SpikeDown && r < ROWS - 1 && ch.cells[r + 1][c] !== T.Block) out.push(`hanging spike at cell ${c}, row ${r} hangs from nothing`);
    }
  return out;
}

// ---- rule 7: doing nothing after a flip ---------------------------------------------------------------------------------
/** from this state, with no input: no crash before you've stood on your (new) ground for REACT frames */
function idleSafe(w: World, c0: Cube): boolean {
  const c = clone(c0);
  let stood = 0;
  for (let fr = 0; fr < 150; fr++) {
    for (let k = 0; k < SUB; k++) if (step(w, c, false, DT)) return false;
    stood = c.ground ? stood + 1 : 0;
    if (stood >= REACT || c.x >= 2 * CHUNK_W) return true;
  }
  return true;
}

// ---- rules 2 (motion), 3 and 7: every input pattern, merged per frame by state ----------------------------------------
function exitRules(ch: Chunk): string[] {
  const out = new Set<string>();
  const kit = hasWayUp(ch);
  const badFlips = new Set<number>();
  for (let f = 0; f < FLOORS; f++) {
    const w = worldFor(ch, f);
    const s = newCube(CHUNK_W + SPAWN_DX, f);
    let frame = new Map([[fineKey(s), s]]);
    const flipSeen = new Set<string>();
    while (frame.size && [...frame.values()][0].x < CHUNK_W + EXIT * CELL) {
      const next = new Map<string, Cube>();
      for (const c0 of frame.values())
        for (const held of [false, true]) {
          const c = clone(c0);
          let dead = false;
          for (let k = 0; k < SUB && !dead; k++) dead = step(w, c, held, DT);
          if (dead) continue;
          if (floorOf(c.y) !== f) out.add(`own floor: you can leave floor ${f} at cell ${((c.x - CHUNK_W) / CELL).toFixed(0)}`);
          const key = fineKey(c);
          const byOrb = [...c.used].some((id) => !c0.used.has(id) && isOrb(at(w, id % w.cols, Math.floor(id / w.cols))));
          if (c.grav !== c0.grav && !byOrb && !flipSeen.has(key)) {
            flipSeen.add(key);
            if (!idleSafe(w, c)) badFlips.add(Math.floor((c.x - CHUNK_W) / CELL));
          }
          next.set(key, c);
        }
      frame = next;
    }
    const bases = [f * BAND + CELL, ...(kit ? [f * BAND + 6 * CELL] : [])];
    for (const c of frame.values()) {
      const at = `exit zone: at cell ${EXIT} (floor ${f}) you can be`;
      if (c.grav !== 1) out.add(`${at} upside down`);
      else if (c.ground) { if (!bases.some((b) => Math.abs(c.y - b) < 0.5)) out.add(`${at} standing at height ${((c.y - bases[0]) / CELL).toFixed(1)}`); }
      // in the air: a plain jump from a base peaks one jump height above it
      else if (!bases.some((b) => c.y - b > -1 && Math.abs(c.y - b + (c.vy * c.vy) / (2 * G) - JUMP_H) <= 6))
        out.add(`${at} in the air on an arc peaking at ${((c.y - bases[0] + (c.vy * c.vy) / (2 * G)) / CELL).toFixed(1)} (a plain jump peaks at ${(JUMP_H / CELL).toFixed(1)})`);
    }
  }
  if (badFlips.size) {
    const cs = [...badFlips].sort((a, b) => a - b);
    out.add(`flip: doing nothing after the portal or pad flip at cell ${cs[0]}${cs.length > 1 ? `–${cs[cs.length - 1]}` : ''} crashes before you've landed and run ${REACT} frames`);
  }
  return [...out];
}

// ---- rule 4: the friendliness bot (D-1001) -----------------------------------------------------------------------------
interface Node { c: Cube; kids: [string | null, string | null]; goal: 0 | 1 | 2; good?: boolean }
/** route target: 2 = stay on the middle floor, 3 = up, 1 = down. Returns the window of every click, or null */
function analyse(ch: Chunk, target: number, runs: number, reach = true): { ok: boolean; worst: number; where: string[]; reach: string[]; gap: number } {
  const w = worldFor(ch, 2);
  const goalX = 2 * CHUNK_W + 9 * CELL;
  const frames: Map<string, Node>[] = [];
  const start = newCube(CHUNK_W + SPAWN_DX, 2);
  frames.push(new Map([[keyOf(start), { c: start, kids: [null, null], goal: 0 }]]));
  for (let t = 0; t < 900 && frames[t].size; t++) {
    const next = new Map<string, Node>();
    for (const node of frames[t].values()) {
      if (node.goal) continue;
      for (const held of [0, 1] as const) {
        const c = clone(node.c);
        let dead = false;
        for (let k = 0; k < SUB && !dead; k++) dead = step(w, c, !!held, DT);
        if (dead) continue;
        const key = keyOf(c);
        node.kids[held] = key;
        if (!next.has(key)) next.set(key, { c, kids: [null, null], goal: c.x >= goalX ? (floorOf(c.y) === target ? 1 : 2) : 0 });
      }
    }
    frames.push(next);
  }
  for (let t = frames.length - 1; t >= 0; t--)
    for (const n of frames[t].values()) n.good = n.goal === 1 || (!n.goal && [0, 1].some((h) => { const k = n.kids[h]; return !!k && !!frames[t + 1]?.get(k)?.good; }));
  if (!frames[0].values().next().value!.good) return { ok: false, worst: 0, where: [], reach: [], gap: 0 };
  const walk = (t: number, key: string, bits: number[]) => {
    let k: string | null = key;
    for (const b of bits) {
      const n = frames[t]?.get(k!);
      if (!n || n.goal) return n ? { t, n } : null;
      k = n.kids[b];
      t++;
      if (!k) return null;
    }
    const n = frames[t]?.get(k!);
    return n ? { t, n } : null;
  };
  // like walk, but on a crash it returns the last node alive: two crashes in different places are different outcomes
  const walkLast = (t: number, key: string, bits: number[]) => {
    let n = frames[t].get(key)!;
    for (const b of bits) {
      if (n.goal) break;
      const kk = n.kids[b];
      if (!kk) return { t, n, dead: true };
      t++;
      n = frames[t].get(kk)!;
    }
    return { t, n, dead: false };
  };
  const phys = (z: { t: number; n: Node; dead: boolean }) => (z.dead ? 'dead:' : '') + keyOf(z.n.c).split('|').slice(2).join('|') + '@' + z.t;
  const zeros = (n: number) => new Array(Math.max(0, n)).fill(0);
  const tapBits = (wait: number, hold: number, after = 0) => [...zeros(wait), ...new Array(hold).fill(1), ...zeros(after)];
  // one line per orb and kind, frames merged over every bot run
  const reachBad = new Map<string, Set<number>>();
  const addBad = (k: string, frames: number[]) => { const set = reachBad.get(k) ?? new Set<number>(); frames.forEach((x) => set.add(x)); reachBad.set(k, set); };
  const reachIssues = () => [...reachBad].map(([k, set]) => {
    const [kind, where] = k.split('|');
    const fs = [...set].sort((a, b) => a - b).join(', ');
    return kind === 'touch' ? `orb touch: a click on frame ${fs} of touching ${where} crashes (the first ${TOUCH} must work)` : `orb buffer: a click held into ${where} from ${fs} frame(s) before touching it crashes`;
  });
  /** rule 8: the orb this tap fired, and whether a buffer click into it and a click on its first touch frames work too */
  const checkReach = (t: number, key: string, f: number, hold: number, validAt: (f: number) => boolean) => {
    const idleUsed = walkLast(t, key, zeros(f - t + hold + 30)).n.c.used;
    const fired = [...walkLast(t, key, tapBits(f - t, hold, 30)).n.c.used].filter((id) => !idleUsed.has(id) && isOrb(at(w, id % w.cols, Math.floor(id / w.cols))));
    for (const id of fired.slice(0, 1)) {
      const col = id % w.cols, row = Math.floor(id / w.cols);
      // the game's own touch box: a held buffer click fires the moment the cube enters it
      const touch = (c: Cube) => orbBox(c, col, row);
      let t0 = -1, lastGround = t;
      for (let i = 0; i <= LOOK; i++) {
        const z = walk(t, key, zeros(i));
        if (!z || z.n.goal) break;
        if (touch(z.n.c)) { t0 = t + i; break; }
        if (z.n.c.ground) lastGround = t + i;
      }
      if (t0 < 0) continue;
      const name = { [T.OrbY]: 'yellow', [T.OrbP]: 'pink', [T.OrbR]: 'red', [T.OrbK]: 'black', [T.OrbB]: 'blue', [T.OrbG]: 'green' }[at(w, col, row)] ?? '';
      const where = `the ${name} orb at cell ${col - CHUNK_COLS}, row ${row % ROWS}`;
      // touch frames: the first one and TOUCH - 1 more, while the cube is still on the orb; later is a free bonus
      const touchBad: number[] = [];
      // a frame while the last click is still held can't be a fresh click: the touch frames start after it lets go
      for (let fr = Math.max(t0, t + 1); fr < t0 + TOUCH; fr++) {
        const z = walk(t, key, zeros(fr - t));
        if (!z || z.n.goal || !touch(z.n.c)) break;
        if (!validAt(fr)) touchBad.push(fr - t0);
      }
      if (touchBad.length) addBad(`touch|${where}`, touchBad.map((x) => x + 1));
      // buffer clicks: pressed in the air up to BUFFER frames early (after the last click let go: a fresh press) and held
      // until just after the touch. Pressing on the ground is a jump, not a buffer
      const bufBad: number[] = [];
      for (let p = Math.max(t + 1, lastGround + 1, t0 - BUFFER); p < t0; p++) {
        const bits = tapBits(p - t, t0 - p + 3);
        // a press that does something before the touch (holding as you graze a ledge is a jump) isn't a buffer click
        if (phys(walkLast(t, key, zeros(t0 - t))) !== phys(walkLast(t, key, bits.slice(0, t0 - t)))) continue;
        const r = walk(t, key, bits);
        const idle = walkLast(t, key, zeros(bits.length + 30)), tapped = walkLast(t, key, [...bits, ...zeros(30)]);
        const firedIt = tapped.n.c.used.has(id) && !idle.n.c.used.has(id);
        if (!(r && firedIt && phys(idle) !== phys(tapped) && (r.n.good || r.n.goal === 1))) bufBad.push(t0 - p);
      }
      if (bufBad.length) addBad(`buffer|${where}`, bufBad);
    }
  };
  const plan = (jitter: boolean) => {
    const taps: number[] = [], where: string[] = [], presses: number[] = [];
    let t = 0, key = keyOf(start);
    for (let guard = 0; guard < 60; guard++) {
      if (walk(t, key, new Array(LOOK).fill(0))?.n.goal === 1) break;
      // the deadline: the last frame doing nothing can still be saved
      let deadline = t;
      for (let d = 0; d <= LOOK; d++) { const r = walk(t, key, new Array(d).fill(0)); if (r && (r.n.good || r.n.goal === 1)) deadline = t + d; else break; }
      const hold = jitter ? 4 + Math.floor(rnd() * 6) : HOLD;
      const validAt = (f: number) => {
        const r = walk(t, key, tapBits(f - t, hold));
        // a press that changes nothing (mid-air, touching nothing) isn't a click
        const idle = walkLast(t, key, zeros(f - t + hold + 30));
        const tapped = walkLast(t, key, tapBits(f - t, hold, 30));
        return !!r && phys(idle) !== phys(tapped) && (!!r.n.good || r.n.goal === 1);
      };
      const valid: boolean[] = [];
      for (let f = t; f <= deadline; f++) valid.push(validAt(f));
      // the window that counts is the LAST one before the deadline: a human waits for the obstacle
      let a = -1, b = -1;
      for (let i = 0; i < valid.length; ) {
        if (!valid[i]) { i++; continue; }
        let j = i;
        while (j + 1 < valid.length && valid[j + 1]) j++;
        (a = i), (b = j), (i = j + 1);
      }
      if (a === 0 && b - a + 1 > 40) a = b - 39; // open-ended: only its late part is the real click
      if (a < 0) return { ok: false, taps, where, presses };
      taps.push(b - a + 1);
      const f = t + (jitter ? a + Math.round((b - a) * (0.2 + 0.6 * rnd())) : Math.round((a + b) / 2));
      // pace counts when a click takes effect, not when it's pressed: a buffer click pressed early still acts at the touch
      let effect = f;
      for (let i = 1; i <= hold + 30; i++) {
        const bits = tapBits(f - t, hold, 30).slice(0, f - t + i);
        if (phys(walkLast(t, key, zeros(bits.length))) !== phys(walkLast(t, key, bits))) { effect = f + i; break; }
      }
      presses.push(effect);
      if (reach) checkReach(t, key, f, hold, (fr) => (fr - t < valid.length ? valid[fr - t] : validAt(fr)));
      const at = walk(t, key, new Array(f - t).fill(0))!;
      where.push(`${b - a + 1}@${((at.n.c.x - CHUNK_W) / CELL).toFixed(0)}`);
      const r = walk(t, key, [...new Array(f - t).fill(0), ...new Array(hold).fill(1)])!;
      (t = r.t), (key = keyOf(r.n.c));
      if (r.n.goal === 1) break;
    }
    return { ok: true, taps, where, presses };
  };
  const main = plan(false);
  if (!main.ok) return { ok: false, worst: 0, where: main.where, reach: [], gap: 0 };
  // the pace of the careful run: frames from one click taking effect to the next
  const gap = Math.min(Infinity, ...main.presses.slice(1).map((p, i) => p - main.presses[i]));
  let worst = Math.min(Infinity, ...main.taps);
  for (let i = 0; i < runs; i++) {
    const r = plan(true);
    if (!r.ok) return { ok: false, worst: 0, where: r.where, reach: [], gap: 0 };
    worst = Math.min(worst, ...r.taps);
  }
  return { ok: true, worst, where: main.where, reach: reachIssues(), gap };
}
const routesOf = (ch: Chunk) => [['stay', 2], ...(hasWayUp(ch) ? [['up', 3]] : []), ['down', 1]] as [string, number][];
/** frames between two presses of the careful run, per route (measuring only) */
export const paceOf = (ch: Chunk) => routesOf(ch).map(([name, target]) => [name, analyse(ch, target, 0, false).gap] as const);

function timingRules(ch: Chunk, runs = RUNS): { problems: string[]; passed: [string, number][]; summary: string; gap: number } {
  const problems: string[] = [], passed: [string, number][] = [], parts: string[] = [];
  let gap = Infinity;
  for (const [name, target] of routesOf(ch)) {
    const r = analyse(ch, target, runs);
    if (!r.ok) problems.push(`timing: no way through on the ${name} route`);
    else if (r.worst < MIN_OK) problems.push(`timing: ${name} route has a click with only ${r.worst} frames of room (needs ${MIN_OK})`);
    if (r.ok) for (const x of r.reach) problems.push(`${x} (${name} route)`);
    if (r.ok && r.gap < MIN_GAP) problems.push(`pace: two clicks only ${r.gap} frames apart on the ${name} route (needs ${MIN_GAP})`);
    if (r.ok) gap = Math.min(gap, r.gap);
    if (r.ok) passed.push([name, target]);
    parts.push(`${name} ${r.ok ? r.worst : '✗'}`);
  }
  return { problems, passed, summary: parts.join(' · '), gap };
}

// ---- rule 5: every orb and pad is needed -------------------------------------------------------------------------------
function neededRules(ch: Chunk, passed: [string, number][]): string[] {
  const out: string[] = [];
  for (let r = 1; r < ROWS; r++)
    for (let c = 0; c < CHUNK_COLS; c++) {
      const t = ch.cells[r][c];
      if (!isOrb(t) && !isPad(t)) continue;
      const cells = ch.cells.map((row) => [...row]) as T[][];
      cells[r][c] = T.Empty;
      const without: Chunk = { id: `${ch.id}~`, cells };
      const stillAll = passed.every(([, target]) => { const z = analyse(without, target, 0, false); return z.ok && z.worst >= MIN_SKIP; });
      if (stillAll) out.push(`needed: the ${isOrb(t) ? 'orb' : 'pad'} at cell ${c}, row ${r} can be skipped (every route still works without it)`);
    }
  return out;
}

/** every rule for one chunk; quick = stop at the first kind of problem (for a search that tries many layouts) */
export function checkChunk(ch: Chunk, runs = RUNS, quick = false): { problems: string[]; summary: string; worst: number; gap: number } {
  const problems = [...cellRules(ch)];
  if (quick && problems.length) return { problems, summary: '', worst: 0, gap: 0 };
  problems.push(...exitRules(ch));
  if (quick && problems.length) return { problems, summary: '', worst: 0, gap: 0 };
  const timing = timingRules(ch, runs);
  problems.push(...timing.problems);
  if (quick && problems.length) return { problems, summary: timing.summary, worst: 0, gap: timing.gap };
  problems.push(...neededRules(ch, timing.passed));
  const worst = Math.min(...[...timing.summary.matchAll(/ (\d+)/g)].map((m) => Number(m[1])));
  return { problems, summary: timing.summary, worst, gap: timing.gap };
}

// ---- run ---------------------------------------------------------------------------------------------------------------
// a search script imports checkChunk with CLAW_LIB set, and runs nothing here
if (!process.env.CLAW_LIB) main();
function main() {
const picked = CHUNKS.filter((ch) => !only.length || only.some((p) => ch.id.startsWith(p)));
console.log(`✴️ checking ${picked.length} chunk${picked.length === 1 ? '' : 's'}, ${RUNS} sloppy runs per route\n`);
let bad = 0;
const t0 = Date.now();
for (const ch of picked) {
  const { problems, summary } = checkChunk(ch);
  const timing = { summary };
  if (problems.length) bad++;
  console.log(`${problems.length ? '✗' : '✓'} ${ch.id.padEnd(36)} worst click: ${timing.summary}`);
  // the same problem on several floors, routes or bot runs is one problem: show it once
  const groups = new Map<string, string[]>();
  for (const p of problems) {
    const fl = p.match(/\(floor (\d)\)/)?.[1];
    const k = p
      .replace(/ \(floor \d\)/, '')
      .replace(/peaking at [\d.]+/, 'peaking too high or low')
      .replace(/ \(\d+ of \d+ frames of its reach work\)/, '')
      .replace(/ \((stay|up|down) route\)/, '');
    groups.set(k, [...(groups.get(k) ?? []), ...(fl ? [fl] : [])]);
  }
  for (const [p, fls] of groups) console.log(`    · ${p}${fls.length ? ` (floors ${[...new Set(fls)].join(', ')})` : ''}`);
}
console.log(`\n${bad ? `✗ ${bad} of ${picked.length} chunks break a rule` : `✓ all ${picked.length} chunks keep every rule`} (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(bad ? 1 : 0);
}
