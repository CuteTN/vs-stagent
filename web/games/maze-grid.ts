// 🌽 Corn Maze: the maze itself, pure (no DOM), so its length can be checked headless (scripts/check-maze.ts).
// Cells sit in a COLS × ROWS block with one ring of cells around it. A ring cell is only ever an exit, with an animal on
// it: you can't pass through one by accident, you step out onto it.

export const COLS = 25, ROWS = 17;
export const WIDTH = COLS + 2, HEIGHT = ROWS + 2;
export const START = Math.floor(HEIGHT / 2) * WIDTH + Math.floor(WIDTH / 2);

/** up, right, down, left: how the cell number changes, and the bit that says "open this way" */
export const STEPS = [-WIDTH, 1, WIDTH, -1];
export const opposite = (dir: number) => (dir + 2) % 4;

/** how far you see along the open paths, in cells */
export const SIGHT = 3;
/** a few dead ends get a second way out: fewer long walks back */
const LOOP_CHANCE = 0.12;
/** cells from the middle to an exit, the shortest way: far enough to be a walk, and no exit much closer than another */
const NEAREST = 80, FARTHEST = 140, TRIES = 150;

export interface Maze {
  open: Uint8Array; // per cell: bit `dir` set = no hedge that way
  exits: number[]; // the ring cell each prize waits on, in the order of the prizes
}

const inside = (cell: number) => {
  const col = cell % WIDTH, row = Math.floor(cell / WIDTH);
  return col >= 1 && col <= COLS && row >= 1 && row <= ROWS;
};

/** steps from `from` to every cell along open paths (-1 = not reached); `may` says which cells may be walked on */
export function distances(open: Uint8Array, from: number, may: (cell: number) => boolean = () => true): Int16Array {
  const dist = new Int16Array(WIDTH * HEIGHT).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (let dir = 0; dir < 4; dir++) {
      const next = cell + STEPS[dir];
      if (open[cell] & (1 << dir) && dist[next] < 0 && may(next)) (dist[next] = dist[cell] + 1), queue.push(next);
    }
  }
  return dist;
}

/** the cells to walk, one by one, from `from` to `to`; empty when there's no way over cells you `may` use */
export function pathTo(open: Uint8Array, from: number, to: number, may: (cell: number) => boolean): number[] {
  const dist = distances(open, to, may);
  const path: number[] = [];
  let cell = from;
  // `from` itself may be anything: you're standing there
  while (cell !== to) {
    let best = -1;
    for (let dir = 0; dir < 4; dir++) {
      const next = cell + STEPS[dir];
      if (open[cell] & (1 << dir) && dist[next] >= 0 && (best < 0 || dist[next] < dist[best])) best = next;
    }
    if (best < 0 || path.length > WIDTH * HEIGHT) return [];
    path.push((cell = best));
  }
  return path;
}

function carve(random: () => number): Uint8Array {
  const open = new Uint8Array(WIDTH * HEIGHT);
  const join = (cell: number, dir: number) => ((open[cell] |= 1 << dir), (open[cell + STEPS[dir]] |= 1 << opposite(dir)));
  const been = new Uint8Array(WIDTH * HEIGHT);
  const stack = [START];
  been[START] = 1;
  while (stack.length) {
    const cell = stack[stack.length - 1];
    const ways = [0, 1, 2, 3].filter((dir) => inside(cell + STEPS[dir]) && !been[cell + STEPS[dir]]);
    if (!ways.length) {
      stack.pop();
      continue;
    }
    const dir = ways[Math.floor(random() * ways.length)];
    join(cell, dir);
    been[cell + STEPS[dir]] = 1;
    stack.push(cell + STEPS[dir]);
  }
  for (let cell = 0; cell < open.length; cell++) {
    if (!inside(cell) || ![1, 2, 4, 8].includes(open[cell]) || random() > LOOP_CHANCE) continue;
    const shut = [0, 1, 2, 3].filter((dir) => !(open[cell] & (1 << dir)) && inside(cell + STEPS[dir]));
    join(cell, shut[Math.floor(random() * shut.length)]);
  }
  return open;
}

/** the way round, corners left out: every place an exit could be, as [cell just inside, direction out] */
const RIM: [number, number][] = [
  ...Array.from({ length: COLS - 2 }, (_, i): [number, number] => [WIDTH + 2 + i, 0]),
  ...Array.from({ length: ROWS - 2 }, (_, i): [number, number] => [(2 + i) * WIDTH + COLS, 1]),
  ...Array.from({ length: COLS - 2 }, (_, i): [number, number] => [ROWS * WIDTH + COLS - 1 - i, 2]),
  ...Array.from({ length: ROWS - 2 }, (_, i): [number, number] => [(ROWS - 1 - i) * WIDTH + 1, 3]),
];

/** a new maze: exits spread all the way round, and none much nearer than the others (the best of many tries) */
export function makeMaze(exitCount: number, random: () => number = Math.random): Maze {
  let best: Maze | undefined, bestMiss = Infinity;
  for (let attempt = 0; attempt < TRIES && bestMiss > 0; attempt++) {
    const open = carve(random);
    const dist = distances(open, START);
    const share = RIM.length / exitCount, turn = random() * RIM.length;
    let miss = 0;
    const exits = Array.from({ length: exitCount }, (_, i) => {
      const spot = Math.floor(turn + (i + (random() - 0.5) * 0.4) * share + RIM.length) % RIM.length;
      const [cell, dir] = RIM[spot];
      const steps = dist[cell] + 1;
      miss += Math.max(0, NEAREST - steps, steps - FARTHEST);
      open[cell] |= 1 << dir;
      open[cell + STEPS[dir]] |= 1 << opposite(dir);
      return cell + STEPS[dir];
    });
    if (miss < bestMiss) (best = { open, exits }), (bestMiss = miss);
  }
  return best!;
}
