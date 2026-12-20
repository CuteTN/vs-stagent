import { execFile } from 'node:child_process';
import path from 'node:path';
import type { HealthView } from '../shared/types.ts';
import { DATA_DIR, REPO_DIR } from './paths.ts';
import { listBackups } from './safeFile.ts';
import { saveState, state } from './state.ts';

// 🖥️ Start with Windows (D-1114) + what the page says after a crash (D-1113).
// One value under the user's own Run key: no admin rights, and it shows in Task Manager → Startup apps.

const CURRENT_VERSION = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion';
const RUN_KEY = `${CURRENT_VERSION}\\Run`;
const APPROVED_KEY = `${CURRENT_VERSION}\\Explorer\\StartupApproved\\Run`; // Task Manager's own on / off per app
const VALUE_NAME = process.env.VS_STAGENT_STARTUP_NAME ?? 'VS-Stagent'; // tests use their own name

const system32 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
/** conhost --headless = no console window flashes up at login */
export const startupCommand = (folder = REPO_DIR) =>
  `${system32}\\conhost.exe --headless ${system32}\\cmd.exe /c ""${path.join(folder, 'start-vs-stagent.cmd')}" --at-login"`;

const reg = (...args: string[]): Promise<string | undefined> =>
  new Promise((resolve) => execFile(path.join(system32, 'reg.exe'), args, { windowsHide: true, timeout: 10_000 }, (err, out) => resolve(err ? undefined : out)));

const valueIn = (out: string | undefined, type: string) => out?.match(new RegExp(`\\s${type}\\s+(.*)`))?.[1].trim();

export interface StartupView {
  on: boolean;
  elsewhere?: string; // it starts another copy of VS-Stagent: that command
  backups: { count: number; newestAt?: number };
}

let isOn = false;
/** as last read from Windows: at the start, and whenever ⚙ shows or changes it */
export const startsWithWindows = () => isOn;

export async function startupView(): Promise<StartupView> {
  const [run, approved] = await Promise.all([reg('query', RUN_KEY, '/v', VALUE_NAME), reg('query', APPROVED_KEY, '/v', VALUE_NAME)]);
  const command = valueIn(run, 'REG_SZ');
  const offInTaskManager = /^.[13579BDF]/i.test(valueIn(approved, 'REG_BINARY') ?? ''); // an odd first byte = disabled there
  const ours = command?.toLowerCase() === startupCommand().toLowerCase();
  const backups = listBackups();
  isOn = ours && !offInTaskManager;
  return {
    on: isOn,
    elsewhere: command && !ours && !offInTaskManager ? command : undefined,
    backups: { count: backups.length, newestAt: backups[0]?.at },
  };
}

export async function setStartup(on: boolean): Promise<StartupView & { error?: string }> {
  const done = on ? await reg('add', RUN_KEY, '/v', VALUE_NAME, '/t', 'REG_SZ', '/d', startupCommand(), '/f') : await reg('delete', RUN_KEY, '/v', VALUE_NAME, '/f');
  await reg('delete', APPROVED_KEY, '/v', VALUE_NAME, '/f'); // switched off in Task Manager before → our switch decides again
  const view = await startupView();
  return done === undefined && view.on !== on ? { ...view, error: 'Windows refused the change.' } : view;
}

// scripts/keep-running.mjs tells a server it restarted that the one before it crashed
const crashedAt = Number(process.env.VS_STAGENT_CRASHED_AT) || 0;
let crashed: HealthView['crashed'] = crashedAt ? { at: crashedAt, times: Number(process.env.VS_STAGENT_CRASHES) || 1, log: path.join(DATA_DIR, 'server.log') } : undefined;

export const healthView = (): HealthView | undefined => (crashed || state.recovered ? { crashed, recovered: state.recovered } : undefined);

export function healthSeen(): void {
  crashed = undefined;
  delete state.recovered;
  saveState();
}
