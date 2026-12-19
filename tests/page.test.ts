import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { QUIET_STATE, repoDir, TestServer, until } from './helpers.ts';

// The built page in a hidden Edge: every page opens without an error, and the basics work by click.
const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].map((dir) => path.join(dir ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find((file) => fs.existsSync(file));
const skip = !edge ? 'Edge not found' : !fs.existsSync(path.join(repoDir, 'dist', 'index.html')) ? 'run npm run build first' : false;

const server = new TestServer({ ...QUIET_STATE, recovered: { at: Date.now(), backupAt: Date.now() - 3600_000, brokenFile: 'c:\\x\\state-broken.json' } });
let browser: ChildProcess | undefined;
let send: (method: string, params?: object) => Promise<any>;
const errors: string[] = [];

const run = async (expression: string) => {
  const { result } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
const shows = (text: string) => until(`the page shows "${text}"`, () => run(`document.body.innerText.includes(${JSON.stringify(text)})`));
const open = async (route: string) => {
  await send('Page.navigate', { url: server.url + route });
  await until(`${route} loads`, () => run(`location.pathname === ${JSON.stringify(route)} && document.readyState === 'complete' && !!document.querySelector('main')`).catch(() => false));
};

before(async () => {
  if (skip) return;
  await server.start();
  const profile = path.join(server.dir, 'edge');
  browser = spawn(edge!, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,950', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const port = await until('Edge starts', () => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0]);
  const tab = await until('a tab', async () => ((await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as any[]).find((t) => t.type === 'page'));
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  const waiting = new Map<number, (message: any) => void>();
  let lastId = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  send = (method, params = {}) => new Promise((resolve) => (waiting.set(++lastId, resolve), socket.send(JSON.stringify({ id: lastId, method, params }))));
  await send('Runtime.enable');
  await send('Page.enable');
});
after(async () => {
  if (browser) {
    const gone = new Promise((resolve) => browser!.once('exit', resolve));
    await Promise.race([send?.('Browser.close'), gone]);
    await gone;
  }
  await server.cleanUp();
});

test('a damaged data file is told once: [Got it] closes the notice', { skip }, async () => {
  await open('/queue');
  await shows('Your data file was damaged');
  await run(`[...document.querySelectorAll('.notice .btn')].find((b) => b.textContent.trim() === 'Got it').click()`);
  await until('the notice goes', () => run(`!document.body.innerText.includes('Your data file was damaged')`));
});

test('Back shows a live page again', { skip }, async () => {
  await open('/stats');
  await run('history.back()');
  await until('the Queue is back', () => run(`location.pathname === '/queue' && document.readyState === 'complete'`).catch(() => false));
  await server.post('/api/task/create', { title: 'Seen after Back' });
  await shows('Seen after Back');
});

test('a new task shows up by itself', { skip }, async () => {
  await server.post('/api/task/create', { title: 'Buy a birthday card' });
  await shows('Buy a birthday card');
});

// D-1115: more pages than the 6 connections a browser allows per address
for (const route of ['/queue', '/quorum', '/calendar', '/lazer', '/retrox', '/stats', '/settings', '/guide', '/quizzes', '/redox'])
  test(`${route} opens without an error`, { skip }, async () => {
    errors.length = 0;
    const from = Date.now();
    await open(route);
    assert.ok(Date.now() - from < 10_000, `took ${Date.now() - from} ms`); // pages left behind must give their live line back
    await until('something to read', () => run(`document.querySelector('main').innerText.trim().length > 20`));
    assert.deepEqual(errors, []);
  });
