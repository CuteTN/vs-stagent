import assert from 'node:assert/strict';
import test from 'node:test';
import { distances, HEIGHT, makeMaze, pathTo, START, STEPS, WIDTH } from '../web/games/maze-grid.ts';

test('🌽 every Corn Maze can be won at every exit, and no exit is on the way to another', () => {
  for (let count = 0; count < 100; count++) {
    const { open, exits } = makeMaze(5);
    assert.equal(new Set(exits).size, 5);
    const isExit = (cell: number) => exits.includes(cell);
    for (const exit of exits) {
      const col = exit % WIDTH, row = Math.floor(exit / WIDTH);
      assert.ok(col === 0 || row === 0 || col === WIDTH - 1 || row === HEIGHT - 1, 'an exit is outside the corn');
      const path = pathTo(open, START, exit, (cell) => !isExit(cell) || cell === exit);
      assert.equal(path.at(-1), exit, 'reachable without stepping out to another animal');
      assert.equal(path.length, distances(open, START)[exit], 'the shortest way');
      assert.ok(path.length >= 40, `never a short walk (${path.length})`);
      [START, ...path].reduce((from, to) => {
        const dir = STEPS.indexOf(to - from);
        assert.ok(dir >= 0 && open[from] & (1 << dir), 'never through the corn');
        return to;
      });
    }
  }
});

test('🌽 a click outside what you know leads nowhere', () => {
  const { open, exits } = makeMaze(5);
  assert.deepEqual(pathTo(open, START, exits[0], (cell) => cell === START), []);
});
