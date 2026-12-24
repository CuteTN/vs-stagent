// 🌽 How long is a Corn Maze? Makes many, checks each one can be won everywhere, and lets a simple explorer walk them: it only
// knows the paths it has seen, and heads for its favourite's exit. Run: npx tsx scripts/check-maze.ts
import { distances, makeMaze, pathTo, SIGHT, START, WIDTH } from '../web/games/maze-grid.ts';

const MAZES = 300, CELLS_PER_SECOND = 4.6; // = WALK in web/games/Maze.tsx
const shortest: number[] = [], walked: number[] = [], spread: number[] = [];
const began = performance.now();
let making = 0;
const manhattan = (a: number, b: number) => Math.abs((a % WIDTH) - (b % WIDTH)) + Math.abs(Math.floor(a / WIDTH) - Math.floor(b / WIDTH));

for (let count = 0; count < MAZES; count++) {
  const start = performance.now();
  const { open, exits } = makeMaze(5);
  making += performance.now() - start;
  const fromStart = distances(open, START);
  const lengths = exits.map((exit) => fromStart[exit]);
  if (new Set(exits).size !== 5 || lengths.some((steps) => steps < 0)) throw new Error('an exit is missing or walled in');
  shortest.push(...lengths);
  spread.push(Math.max(...lengths) - Math.min(...lengths));

  const favourite = exits[count % 5];
  const seen = new Set<number>(), been = new Set<number>();
  let at = START, steps = 0;
  while (at !== favourite) {
    been.add(at);
    distances(open, at).forEach((far, cell) => far >= 0 && far <= SIGHT && seen.add(cell));
    const known = (cell: number) => seen.has(cell) && (cell === favourite || !exits.includes(cell));
    const reach = distances(open, at, known);
    let goal = -1, goalCost = Infinity;
    for (const cell of seen) {
      if (reach[cell] <= 0 || (been.has(cell) && cell !== favourite)) continue;
      const cost = cell === favourite ? -1 : reach[cell] + 1.2 * manhattan(cell, favourite);
      if (cost < goalCost) (goal = cell), (goalCost = cost);
    }
    at = pathTo(open, at, goal, known)[0];
    if (++steps > 5000) throw new Error('the explorer got lost');
  }
  walked.push(steps);
}
const line = (name: string, list: number[], per = 1) => {
  list.sort((a, b) => a - b);
  const pick = (share: number) => (list[Math.floor(share * (list.length - 1))] / per).toFixed(per === 1 ? 0 : 1);
  console.log(`${name.padEnd(42)} min ${pick(0)} · 10% ${pick(0.1)} · half ${pick(0.5)} · 90% ${pick(0.9)} · max ${pick(1)}`);
};
line('cells to an exit, the shortest way', shortest);
line('nearest vs farthest exit in one maze', spread);
line('the explorer: seconds of walking', walked, CELLS_PER_SECOND);
console.log(`🌽 ${MAZES} mazes OK · ${(making / MAZES).toFixed(1)} ms to make one · ${((performance.now() - began) / 1000).toFixed(1)} s`);
