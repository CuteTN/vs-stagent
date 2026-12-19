import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { removeDir, repoDir, tempDir } from './helpers.ts';

// scripts/keep-running.mjs with a stand-in server: it exits with the next code of a list, and notes what it was told.
const dir = tempDir('keeper');
after(() => removeDir(dir));

async function keep(codes: number[]) {
  const dataDir = fs.mkdtempSync(path.join(dir, 'run-'));
  const runs = path.join(dataDir, 'runs.txt');
  const standIn = path.join(dataDir, 'server.mjs');
  fs.writeFileSync(
    standIn,
    `import fs from 'node:fs';
     const runs = ${JSON.stringify(runs)};
     const before = fs.existsSync(runs) ? fs.readFileSync(runs, 'utf8').trim().split('\\n').length : 0;
     fs.appendFileSync(runs, (process.env.VS_STAGENT_CRASHES ?? 'first') + '\\n');
     process.exit(${JSON.stringify(codes)}[before]);`,
  );
  const keeper = spawn(process.execPath, ['scripts/keep-running.mjs'], { cwd: repoDir, env: { ...process.env, VS_STAGENT_DATA: dataDir, VS_STAGENT_SERVER: standIn, VS_STAGENT_RETRY_MS: '10' } });
  const exitCode = await new Promise((resolve) => keeper.once('exit', resolve));
  return { exitCode, runs: fs.readFileSync(runs, 'utf8').trim().split('\n'), log: fs.readFileSync(path.join(dataDir, 'server.log'), 'utf8'), pidFile: fs.existsSync(path.join(dataDir, 'keeper.pid')) };
}

test('a crash → started again, and told how often; asked to stop (0) → stays down', async () => {
  const { exitCode, runs, log, pidFile } = await keep([1, 1, 0]);
  assert.deepEqual(runs, ['first', '1', '2']);
  assert.equal(exitCode, 0);
  assert.match(log, /crash 2 in a row/);
  assert.equal(pidFile, false);
});

test('a taken port → no second try', async () => {
  const { exitCode, runs } = await keep([3]);
  assert.deepEqual([exitCode, runs.length], [3, 1]);
});
