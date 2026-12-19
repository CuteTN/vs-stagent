import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { repoDir, TestServer, until } from './helpers.ts';

// The real server on a throwaway data folder. The tests run in order and share it.
const server = new TestServer();
before(() => server.start());
after(() => server.cleanUp());

const taskNamed = async (title: string) => (await server.get('/api/sessions')).tasks.find((t: any) => t.title === title);
const statusOf = (rawPath: string, headers: Record<string, string> = {}) =>
  new Promise<number>((resolve, reject) => http.get({ host: '127.0.0.1', port: server.port, path: rawPath, headers }, (res) => (res.resume(), resolve(res.statusCode!))).on('error', reject));

test('a task: add, start, finish → it is a win', async () => {
  await server.post('/api/task/create', { title: 'Water the plants' });
  const task = await until('the task shows', () => taskNamed('Water the plants'));
  await server.post('/api/task/action', { id: task.id, action: 'start' });
  await until('it is doing', async () => (await taskNamed('Water the plants')).state === 'doing');
  await server.post('/api/task/action', { id: task.id, action: 'done' });
  await until('a win', async () => (await server.get('/api/pond')).wins.length === 1);
});

test('a deleted task comes back with Undo', async () => {
  await server.post('/api/task/create', { title: 'Delete me' });
  const { id } = await until('the task shows', () => taskNamed('Delete me'));
  await server.post('/api/task/delete', { ids: [id] });
  await until('it is gone', async () => !(await taskNamed('Delete me')));
  await server.post('/api/task/restore', { ids: [id] });
  await until('it is back', () => taskNamed('Delete me'));
});

test('a broken address gets an error and the server lives on', async () => {
  assert.equal(await statusOf('/%'), 500);
  assert.equal(await statusOf('/api/setup'), 200);
});

test('other web pages are kept out', async () => {
  assert.equal(await statusOf('/api/sessions', { host: 'evil.example' }), 403);
  assert.equal((await server.post('/api/task/create', { title: 'evil' }, { origin: 'https://evil.example' })).error, 'origin');
  assert.ok((await server.post('/api/danger/clear', { kinds: ['tasks'], phrase: 'Clear selected' })).error); // not from the ⚙ page
  assert.equal(await statusOf('/api/chat/file?who=lazer&f=uploads/../../state.json'), 404);
});

test('killed right after a save: the data is there after a restart', async () => {
  await server.post('/api/task/create', { title: 'Survives a crash' });
  await until('it is on disk', () => JSON.stringify(server.readState()).includes('Survives a crash'));
  await server.kill();
  await server.start();
  assert.ok(await until('the task is back', () => taskNamed('Survives a crash')));
  assert.equal((await server.get('/api/sessions')).health, undefined);
  assert.ok(server.backups().length >= 1);
});

test('a damaged state.json: back to the copy, a notice until [Got it]', async () => {
  await server.kill();
  const copies = path.join(server.dataDir, 'backups');
  for (const name of fs.readdirSync(copies)) fs.unlinkSync(path.join(copies, name));
  fs.copyFileSync(server.stateFile, path.join(copies, 'state-2026-01-01T08-00-00.json'));
  fs.truncateSync(server.stateFile, 200);
  await server.start();
  assert.ok(await until('the task is back', () => taskNamed('Survives a crash')));
  const { health } = await server.get('/api/sessions');
  assert.equal(health.recovered.backupAt, Date.UTC(2026, 0, 1, 8));
  assert.equal(fs.statSync(health.recovered.brokenFile).size, 200);
  await server.post('/api/health/seen');
  await until('the notice is gone', async () => !(await server.get('/api/sessions')).health);
});

test('🖥️ start with Windows: on, off, and another copy is told apart', { skip: process.platform !== 'win32' }, async () => {
  assert.equal((await server.get('/api/startup')).on, false);
  try {
    assert.equal((await server.post('/api/startup', { on: true })).on, true);
    assert.equal((await server.get('/api/startup')).on, true);
    const runKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
    spawnSync('reg.exe', ['add', runKey, '/v', server.env.VS_STAGENT_STARTUP_NAME, '/d', 'c:\\other\\start.cmd', '/f']);
    const other = await server.get('/api/startup');
    assert.deepEqual([other.on, other.elsewhere], [false, 'c:\\other\\start.cmd']);
  } finally {
    assert.equal((await server.post('/api/startup', { on: false })).on, false);
  }
});

test('stop-server.mjs: the server saves what is still waiting, then goes with code 0', async () => {
  await server.post('/api/task/create', { title: 'Last second' });
  const exit = new Promise((resolve) => server.child!.once('exit', resolve));
  const stop = spawnSync(process.execPath, ['scripts/stop-server.mjs'], { cwd: repoDir, env: server.env, encoding: 'utf8' });
  assert.match(stop.stdout, /stopped VS-Stagent/);
  assert.equal(await exit, 0);
  assert.ok(JSON.stringify(server.readState()).includes('Last second'));
});

test('stop-server.mjs leaves a reused pid and a foreign port alone', async () => {
  const stranger = http.createServer((_req, res) => res.writeHead(404).end());
  await new Promise<void>((resolve) => stranger.listen(server.port, '127.0.0.1', resolve));
  fs.writeFileSync(path.join(server.dataDir, 'server.pid'), String(process.pid)); // "reused": this test run itself
  const { spawn } = await import('node:child_process');
  const stop = spawn(process.execPath, ['scripts/stop-server.mjs'], { cwd: repoDir, env: server.env });
  let said = '';
  stop.stdout.on('data', (text) => (said += text));
  await new Promise((resolve) => stop.once('exit', resolve));
  stranger.close();
  assert.match(said, /belongs to another program/);
});
