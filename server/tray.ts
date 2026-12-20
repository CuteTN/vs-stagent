import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import type { Snapshot } from '../shared/types.ts';
import { lazerQueue } from './lazerApi.ts';
import { REPO_DIR } from './paths.ts';
import { startsWithWindows } from './startup.ts';
import { saveState, state } from './state.ts';

// 👋 Less silent (Phase 31, D-1140…D-1145): started with Windows, VS-Stagent has no window and no tab, so you forget it.
// - the icon next to the clock (server/tray.ps1): a click opens the page, right-click = Open · Restart · Stop, a dot when a
//   session waits for you
// - one Windows notification a day, right after you sign in (server/toast.ps1), unless you already opened the page that day
// Both only while ⚙ Start with Windows is on, each with its own switch under it.
// 🧪 VS_STAGENT_TRAY / VS_STAGENT_TOAST = a node script that stands in for the .ps1 (tests: nothing shows on your screen)

const URL_OF_PAGE = `http://127.0.0.1:${process.env.PORT ?? 4777}/`;
const AGAIN_MS = 30_000, RESTART_TAKES_MS = 90_000;
const today = () => new Date().toLocaleDateString('en-CA');

// start-vs-stagent --at-login says so. Read once, then gone: a restart from the icon must not look like a sign-in or a crash
const atLogin = process.env.VS_STAGENT_AT_LOGIN === '1' && !process.env.VS_STAGENT_CRASHED_AT;
const NOT_FOR_A_RESTART = ['VS_STAGENT_AT_LOGIN', 'VS_STAGENT_CRASHED_AT', 'VS_STAGENT_CRASHES'];

/** the same number as on the browser tab: sessions that need you, or finished with something for you to see */
export const waitingCount = (snap: Snapshot): number =>
  snap.sessions.filter((s) => !s.archived && (s.state === 'needs-you' || (s.state === 'done' && !(s.recap?.doneness === 'nothing-for-you' && !s.recap.old)))).length;

const POWERSHELL = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File'];

// ---- the icon -------------------------------------------------------------------------------------------------------
let tray: ChildProcess | undefined;
let shown = '';
let stopping = false;
let notBefore = 0; // it failed: not again at once
let restartingUntil = 0;

const wanted = () => !stopping && process.platform === 'win32' && startsWithWindows() && state.settings.trayIcon;

function startTray(onStop: () => void): void {
  // Through cmd on purpose: when a server is killed, Windows kills what it started along with it, and a killed icon stays
  // next to the clock as a dead picture. This way only cmd dies; the icon sees its line end and goes properly
  const command = process.env.VS_STAGENT_TRAY ? `"${process.execPath}" "${process.env.VS_STAGENT_TRAY}"` : `powershell.exe ${POWERSHELL.join(' ')} server\\tray.ps1`;
  const child = spawn('cmd.exe', ['/d', '/s', '/c', `"${command}"`], {
    cwd: REPO_DIR,
    windowsHide: true,
    windowsVerbatimArguments: true,
    env: { ...process.env, STAGENT_TRAY_ICON: path.join(REPO_DIR, 'assets', 'vs-stagent.ico'), STAGENT_TRAY_URL: URL_OF_PAGE },
  });
  tray = child;
  shown = '';
  readline.createInterface({ input: child.stdout! }).on('line', (word) => {
    if (word === 'restart') restart();
    if (word === 'stop') onStop();
  });
  child.stdin!.on('error', () => undefined); // it went a moment before we wrote
  child.stderr!.setEncoding('utf8').once('data', (text: string) => console.warn(`👋 the icon next to the clock complained: ${text.trim().slice(0, 300)}`));
  child.on('error', (e) => console.warn(`👋 no icon next to the clock: ${e.message}`));
  child.on('close', () => {
    if (tray !== child) return; // we sent it away
    tray = undefined;
    notBefore = Date.now() + AGAIN_MS;
  });
}

/** its line ends → it takes the icon away and goes. Killed, it would leave a dead icon behind */
export function stopTray(): void {
  stopping = true;
  hideTray();
}
function hideTray(): void {
  const child = tray;
  tray = undefined;
  child?.stdin?.end();
}

/** start-vs-stagent as if you double-clicked it, hidden: it builds, then stops this server and starts a new one */
function restart(): void {
  if (Date.now() < restartingUntil) return;
  restartingUntil = Date.now() + RESTART_TAKES_MS;
  show('VS-Stagent is restarting…', false);
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !NOT_FOR_A_RESTART.includes(name)));
  const script = process.env.VS_STAGENT_START ?? path.join(REPO_DIR, 'start-vs-stagent.cmd');
  spawn('cmd.exe', ['/d', '/s', '/c', `""${script}" --no-open"`], { cwd: REPO_DIR, env, detached: true, windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' })
    .on('error', (e) => console.warn(`👋 could not restart: ${e.message}`))
    .unref();
}

function show(tip: string, dot: boolean): void {
  const line = `show ${dot ? 1 : 0} ${Buffer.from(tip).toString('base64')}`;
  if (!tray || line === shown) return;
  shown = line;
  tray.stdin!.write(`${line}\n`);
}

/** after every change of the list, and once a switch moved. `snap` = the lens view: hidden sessions never show (D-1087) */
export function trayStep(snap: Snapshot, onStop: () => void): void {
  if (!wanted()) return hideTray();
  if (!tray && Date.now() >= notBefore) startTray(onStop);
  if (Date.now() < restartingUntil) return;
  const waiting = waitingCount(snap);
  show(`VS-Stagent · ${waiting ? `${waiting} ${waiting === 1 ? 'waits' : 'wait'} for you` : 'nothing waits for you'}`, waiting > 0);
}

// ---- the daily hello --------------------------------------------------------------------------------------------------
/** the page is open, or you clicked something in it: no hello needed today */
export function pageOpened(): void {
  if (state.openedDay === today()) return;
  state.openedDay = today();
  saveState();
}

export function helloText(snap: Snapshot, now = Date.now()): { title: string; body: string } {
  const waiting = waitingCount(snap);
  const tonight = new Date(now).setHours(24, 0, 0, 0);
  const due = snap.tasks.filter((t) => (t.state === 'todo' || t.state === 'doing') && t.due !== undefined && t.due < tonight).length;
  const next = lazerQueue(snap).items[0]?.label;
  const parts = [waiting && `${waiting} ${waiting === 1 ? 'session waits' : 'sessions wait'} for you`, due && `${due} ${due === 1 ? 'task' : 'tasks'} due today`, next && `Next: ${next.length > 80 ? `${next.slice(0, 79)}…` : next}`].filter(Boolean);
  return { title: '👋 Your list is ready', body: parts.length ? parts.join(' · ') : 'Nothing on it yet. Click to open it.' };
}

/** once, after the server started: says hello if this was a sign-in, the first one today, and you haven't been here yet */
export function sayHello(snap: Snapshot): void {
  if (!atLogin || process.platform !== 'win32' || !state.settings.helloNote || state.helloDay === today() || state.openedDay === today()) return;
  state.helloDay = today();
  saveState();
  const { title, body } = helloText(snap);
  const standIn = process.env.VS_STAGENT_TOAST;
  const env = {
    ...process.env,
    STAGENT_TOAST_APP: 'VS-Stagent',
    STAGENT_TOAST_ICON: path.join(REPO_DIR, 'web', 'public', 'icon-192.png'),
    STAGENT_TOAST_URL: URL_OF_PAGE,
    STAGENT_TOAST_TITLE: title,
    STAGENT_TOAST_BODY: body,
  };
  const child = spawn(standIn ? process.execPath : 'powershell.exe', standIn ? [standIn] : [...POWERSHELL, path.join(REPO_DIR, 'server', 'toast.ps1')], { windowsHide: true, env });
  child.stderr!.setEncoding('utf8').once('data', (text: string) => console.warn(`👋 the hello notification complained: ${text.trim().slice(0, 300)}`));
  child.on('error', (e) => console.warn(`👋 no hello notification: ${e.message}`));
}
