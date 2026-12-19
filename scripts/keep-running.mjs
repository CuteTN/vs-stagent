// Keeps the VS-Stagent server running (D-1113): starts it, and starts it again if it crashes. start-vs-stagent
// --background runs this, hidden. It stays down when the server was asked to stop (exit code 0: stop-vs-stagent)
// or when another program owns the port. Output of both → server.log in your data folder (the one before: server.log.1).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.VS_STAGENT_DATA ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'VS-Stagent');
const pidFile = path.join(dataDir, 'keeper.pid');
const logFile = path.join(dataDir, 'server.log');

const EXIT_PORT_BUSY = 3; // server/index.ts
const FIRST_WAIT_MS = Number(process.env.VS_STAGENT_RETRY_MS) || 1000; // tests make this short
const WAITS_MS = [1, 5, 15, 60, 300].map((times) => times * FIRST_WAIT_MS);
const HEALTHY_AFTER_MS = 10 * 60_000; // ran this long → the next crash counts as a first one again

fs.mkdirSync(dataDir, { recursive: true });
try {
  fs.renameSync(logFile, `${logFile}.1`); // a restart right after a crash must not wipe what happened
} catch {
  /* none yet, or still open: append */
}
const log = fs.openSync(logFile, 'a');
const say = (text) => fs.writeSync(log, `[${new Date().toLocaleString('sv')}] ${text}\n`);

fs.writeFileSync(pidFile, String(process.pid));
process.on('exit', () => {
  try {
    if (fs.readFileSync(pidFile, 'utf8') === String(process.pid)) fs.unlinkSync(pidFile);
  } catch {
    /* already gone */
  }
});

// tests run a stand-in server
const serverArgs = process.env.VS_STAGENT_SERVER ? [process.env.VS_STAGENT_SERVER] : ['--import', 'tsx', 'server/index.ts'];
let crashesInARow = 0;

function start(crash) {
  const startedAt = Date.now();
  const server = spawn(process.execPath, serverArgs, { cwd: repoDir, stdio: ['ignore', log, log], windowsHide: true, env: { ...process.env, ...crash } });
  server.on('error', (e) => {
    say(`could not start the server: ${e.message}`);
    process.exit(1);
  });
  server.on('exit', (code) => {
    if (code === 0) return process.exit(0);
    if (code === EXIT_PORT_BUSY) {
      say('the port is taken: not trying again');
      return process.exit(EXIT_PORT_BUSY);
    }
    if (Date.now() - startedAt >= HEALTHY_AFTER_MS) crashesInARow = 0;
    const wait = WAITS_MS[Math.min(crashesInARow, WAITS_MS.length - 1)];
    crashesInARow++;
    say(`the server stopped by itself (exit code ${code}), crash ${crashesInARow} in a row: starting it again in ${wait / 1000} s`);
    const crashedAt = Date.now();
    setTimeout(() => start({ VS_STAGENT_CRASHED_AT: String(crashedAt), VS_STAGENT_CRASHES: String(crashesInARow) }), wait);
  });
}

start({});
