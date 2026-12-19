// Stops VS-Stagent; start-vs-stagent (before a restart) and stop-vs-stagent both run this.
// First it asks (the server saves and closes its Claude runs); a server that doesn't answer, or an older one, is killed.
// A pid is only trusted if that process really is VS-Stagent's: Windows gives old pids to other programs.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const port = Number(process.env.PORT ?? 4777);
const dataDir = process.env.VS_STAGENT_DATA ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'VS-Stagent');
const pidFiles = ['keeper.pid', 'server.pid'].map((name) => path.join(dataDir, name)); // the keeper first, or it starts the server again

const portOpen = () =>
  new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    const answer = (open) => (socket.destroy(), resolve(open));
    socket.setTimeout(1000, () => answer(false));
    socket.on('connect', () => answer(true)).on('error', () => answer(false));
  });

async function askToQuit() {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/quit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  for (let tries = 0; tries < 40; tries++) {
    if (!(await portOpen())) return true;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

const readPid = (file) => {
  try {
    return Number(fs.readFileSync(file, 'utf8').trim()) || 0;
  } catch {
    return 0;
  }
};

function powershell(script) {
  try {
    return execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

const portOwner = () => Number(powershell(`(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`)) || 0;
const isOurs = (pid) => /node(\.exe)?"?\s.*(server[\\/]index\.ts|keep-running\.mjs)/i.test(powershell(`(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`));

function kill(pid) {
  if (!pid || !isOurs(pid)) return false;
  try {
    execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

let stopped = (await portOpen()) && (await askToQuit());
// the keeper goes right after its server; if it's still there it was between two tries, or the server didn't listen
await new Promise((resolve) => setTimeout(resolve, stopped ? 300 : 0));
for (const file of pidFiles) {
  if (kill(readPid(file))) stopped = true;
  fs.rmSync(file, { force: true });
}
if (await portOpen()) if (kill(portOwner())) stopped = true;

if (stopped) console.log('stopped VS-Stagent');
else if (await portOpen()) console.log(`port ${port} belongs to another program: left alone`);
else if (process.argv.includes('--say')) console.log(`VS-Stagent wasn't running (port ${port} is free)`);
