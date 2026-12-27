import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { claudeExe } from './claudeBin.ts';
import { DATA_DIR } from './paths.ts';
import { noteUsageAnswer, usageView } from './usage.ts';

// ⛽ Ask Claude for your limits right now (D-1185): the question its own VS Code panel asks (`get_usage`), over stream-json.
// No model run, so it costs nothing and works when you're out of tokens. ~2 s: `skip_behaviors` leaves out the part that
// reads every chat on this PC, which made `/usage` take 90 s here (2026-12-27).

const TIMEOUT_MS = 30_000;
const FRESH_MS = 20_000; // two taps, or two phones: one question
const RUN_DIR = path.join(DATA_DIR, 'moma-run'); // an empty folder

let asking: Promise<boolean> | undefined;

/** true = the numbers are fresh now */
export function checkUsage(): Promise<boolean> {
  const known = usageView();
  if (known?.source === 'asked' && Date.now() - known.at < FRESH_MS) return Promise.resolve(true);
  return (asking ??= ask().finally(() => (asking = undefined)));
}

function ask(): Promise<boolean> {
  const exe = claudeExe();
  if (!exe) return Promise.resolve(false);
  fs.mkdirSync(RUN_DIR, { recursive: true });
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', 'user', '--settings', JSON.stringify({ disableAllHooks: true })];
  return new Promise((resolve) => {
    let fresh = false;
    const child = spawn(exe, args, { cwd: RUN_DIR, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.on('error', () => (clearTimeout(timer), resolve(false)));
    child.on('close', () => (clearTimeout(timer), resolve(fresh)));
    child.stdin.on('error', () => undefined); // it closed first: 'close' tells
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      let message: any;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (message.type !== 'control_response') return;
      fresh = noteUsageAnswer(message.response?.response?.rate_limits);
      child.stdin.end();
      resolve(fresh); // it needs another second or two to close
    });
    child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage', skip_behaviors: true } })}\n`);
  });
}
