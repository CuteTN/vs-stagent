import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { sleep, TestServer, until } from './helpers.ts';

// 👋 The icon next to the clock + the daily hello (Phase 31), with stand-ins: nothing shows on your screen, nothing restarts.
const server = new TestServer();
const file = (name: string) => path.join(server.dir, name);
const linesOf = (name: string) => (fs.existsSync(file(name)) ? fs.readFileSync(file(name), 'utf8').split(/\r?\n/).filter(Boolean) : []);
const today = () => new Date().toLocaleDateString('en-CA');

before(async () => {
  // the icon: notes what it's told, "clicks" what we put in clicks.txt, and says so when its line ends
  fs.writeFileSync(
    file('tray.cjs'),
    `const fs = require('node:fs');
     const note = (text) => fs.appendFileSync(${JSON.stringify(file('tray.txt'))}, text + '\\n');
     const clicks = ${JSON.stringify(file('clicks.txt'))};
     note('start ' + process.env.STAGENT_TRAY_ICON + ' ' + process.env.STAGENT_TRAY_URL);
     require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
       const [word, dot, tip] = line.split(' ');
       note(word + ' ' + dot + ' ' + Buffer.from(tip, 'base64').toString('utf8'));
     }).on('close', () => (note('gone'), process.exit()));
     setInterval(() => {
       if (!fs.existsSync(clicks)) return;
       const word = fs.readFileSync(clicks, 'utf8');
       fs.rmSync(clicks);
       console.log(word);
     }, 50);`,
  );
  fs.writeFileSync(file('toast.cjs'), `require('node:fs').appendFileSync(${JSON.stringify(file('toast.txt'))}, [process.env.STAGENT_TOAST_TITLE, process.env.STAGENT_TOAST_BODY, process.env.STAGENT_TOAST_URL].join(' | ') + '\\n');`);
  fs.writeFileSync(file('start.cmd'), `@echo %1 [%VS_STAGENT_AT_LOGIN%] [%VS_STAGENT_CRASHED_AT%]>>"${file('start.txt')}"\r\n`);
  Object.assign(server.extraEnv, { VS_STAGENT_TRAY: file('tray.cjs'), VS_STAGENT_TOAST: file('toast.cjs'), VS_STAGENT_START: file('start.cmd') });
  await server.start();
});
after(async () => {
  await server.cleanUp();
  // our own value in the Run key, also when a test failed half-way
  spawnSync('reg.exe', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', server.env.VS_STAGENT_STARTUP_NAME, '/f'], { stdio: 'ignore', windowsHide: true });
});

const click = (word: string) => fs.writeFileSync(file('clicks.txt'), word);
const last = () => linesOf('tray.txt').at(-1);

test('the icon comes and goes with Start with Windows and its own switch', async () => {
  assert.deepEqual(linesOf('tray.txt'), []);
  await server.post('/api/startup', { on: true });
  await until('it shows', () => last() === 'show 0 VS-Stagent · nothing waits for you');
  assert.ok(linesOf('tray.txt')[0].endsWith(`vs-stagent.ico ${server.url}/`));
  await server.post('/api/settings', { trayIcon: false });
  await until('it goes', () => last() === 'gone');
  await server.post('/api/settings', { trayIcon: true });
  await until('it is back', () => last()?.startsWith('show'));
  assert.equal(linesOf('tray.txt').filter((line) => line.startsWith('start')).length, 2);
});

test('Restart runs the start script once, not as a sign-in; Stop stops it and the icon goes', async () => {
  click('restart');
  await until('restarting', () => last() === 'show 0 VS-Stagent is restarting…');
  await until('the script ran', () => linesOf('start.txt').length);
  click('restart'); // an impatient second click
  await sleep(1000);
  assert.deepEqual(linesOf('start.txt'), ['--no-open [] []']);
  click('stop');
  await until('it stopped', () => server.child!.exitCode !== null);
  assert.equal(server.child!.exitCode, 0); // asked to stop: the keeper leaves it down
  await until('the icon went', () => last() === 'gone');
});

test('a crash takes the icon along', async () => {
  await server.start();
  await until('it shows', () => last()?.startsWith('show'));
  await server.kill();
  await until('it goes', () => last() === 'gone');
});

const signIn = async () => {
  await server.kill();
  server.extraEnv.VS_STAGENT_AT_LOGIN = '1';
  await server.start();
  await until('it is up', () => server.get('/api/sessions'));
  await sleep(700);
};

test('👋 hello: the first sign-in of the day, once, and not if you were here already', async () => {
  await server.start();
  assert.deepEqual(linesOf('toast.txt'), []); // a normal start says nothing
  await server.post('/api/task/create', { title: 'Call mum today 23:59' });
  await until('saved', () => JSON.stringify(server.readState()).includes('Call mum'));
  await signIn();
  const [hello] = await until('hello', () => (linesOf('toast.txt').length ? linesOf('toast.txt') : undefined));
  assert.match(hello, /^👋 Your list is ready \| 1 task due today · Next: .*Call mum.* \| http:\/\/127\.0\.0\.1:\d+\/$/);
  await until('remembered', () => server.readState().helloDay === today());
  await signIn();
  assert.equal(linesOf('toast.txt').length, 1);

  // another day, but the page was open already
  const changeState = async (change: object) => {
    await server.kill();
    fs.writeFileSync(server.stateFile, JSON.stringify({ ...server.readState(), ...change }));
  };
  await changeState({ helloDay: '2020-01-01' });
  delete server.extraEnv.VS_STAGENT_AT_LOGIN;
  await server.start();
  await server.post('/api/settings', { theme: 'dark' }, { origin: server.url }); // a click in the page
  await until('noted', () => server.readState().openedDay === today());
  await signIn();
  assert.equal(linesOf('toast.txt').length, 1);

  // switched off
  await changeState({ helloDay: undefined, openedDay: undefined, settings: { ...server.readState().settings, helloNote: false } });
  await signIn();
  assert.equal(linesOf('toast.txt').length, 1);
});
