import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { REPO_DIR } from './paths.ts';

// 📱 Are you at the PC? (Phase 29a, D-1084) One long-lived PowerShell helper (server/idle.ps1) prints, every 10 s, the
// ms since your last mouse / keyboard input and whether the screen is locked. Not a new PowerShell per check: one
// process for the server's whole life, restarted 30 s after it dies. No reading (helper not running, or silent for a
// minute) = unknown, and unknown is never "away": better no buzz than a buzz while you sit there.

export interface DeskReading {
  idleMs: number;
  locked: boolean;
  at: number; // when we read it
}

const EVERY_S = 10;
const STALE_MS = 60_000;
let last: DeskReading | undefined;
let child: ChildProcess | undefined;
let stopped = false;
let warned = false;
const listeners: ((d: DeskReading) => void)[] = [];

/** the latest reading, if it's fresh */
export function deskReading(now = Date.now()): DeskReading | undefined {
  return last && now - last.at < STALE_MS ? last : undefined;
}

export function onDesk(fn: (d: DeskReading) => void): void {
  listeners.push(fn);
}

/** one helper line, "<idleMs> <0|1>"; anything else is ignored */
export function parseDeskLine(line: string, now = Date.now()): DeskReading | undefined {
  const m = /^(\d+) ([01])$/.exec(line.trim());
  return m ? { idleMs: Number(m[1]), locked: m[2] === '1', at: now } : undefined;
}

export function startDesk(): void {
  if (process.platform !== 'win32' || child) return;
  stopped = false;
  const script = path.join(REPO_DIR, 'server', 'idle.ps1');
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, String(EVERY_S)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child = p;
  let buf = '';
  p.stdout.setEncoding('utf8').on('data', (s: string) => {
    buf += s;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const r = parseDeskLine(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (!r) continue;
      last = r;
      for (const fn of listeners) {
        try {
          fn(r);
        } catch (e) {
          console.error('📱 a desk listener failed:', e);
        }
      }
    }
  });
  p.stderr.setEncoding('utf8').on('data', (s: string) => {
    if (!warned) (warned = true), console.warn(`📱 the away check (idle.ps1) complained: ${s.trim().slice(0, 300)}`);
  });
  p.on('error', (e) => !warned && ((warned = true), console.warn(`📱 can't start the away check: ${e.message}`)));
  p.on('exit', () => {
    if (child === p) child = undefined;
    if (!stopped) setTimeout(startDesk, 30_000).unref();
  });
}

export function stopDesk(): void {
  stopped = true;
  child?.kill();
  child = undefined;
}

process.on('exit', () => child?.kill());
