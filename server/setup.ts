import { execFile } from 'node:child_process';
import path from 'node:path';
import { claudeExe, runHeadless } from './claudeBin.ts';
import { hooksInstalled, hooksMissing } from './hooks.ts';
import { PORT, REPO_DIR } from './paths.ts';
import { saveState, state } from './state.ts';

// 👋 First-start setup checklist (D-170): ✓ / ✗ per requirement, with a fix where we can do it ourselves.

export interface SetupView {
  firstRun: boolean; // you haven't finished or skipped the intro yet
  node: string; // the server runs → Node is fine
  claude: boolean; // claude.exe found: the Claude Code extension (VSCode / Insiders), `claude` on PATH, or VS_STAGENT_CLAUDE_EXE (D-200)
  hooks: boolean; // our hooks are in ~/.claude/settings.json
  hooksMissing: string[]; // installed, but an older set: [Update] adds these (e.g. ⛽ StopFailure)
  login: 'ok' | 'fail' | 'unknown'; // a headless Claude run worked (Moma's own runs count)
  loginError?: string;
}

let loginTest: { ok: boolean; error?: string } | undefined;

export function setupView(): SetupView {
  const m = state.moma as { lastRunAt?: number; lastError?: string } | undefined;
  const momaWorked = !!m?.lastRunAt && !m.lastError;
  return {
    firstRun: !state.introAt,
    node: process.version,
    claude: !!claudeExe(),
    hooks: hooksInstalled(),
    hooksMissing: hooksMissing(),
    login: loginTest ? (loginTest.ok ? 'ok' : 'fail') : momaWorked ? 'ok' : 'unknown',
    loginError: loginTest?.error,
  };
}

/** One tiny headless run with your normal login (a fraction of a cent on haiku). */
export async function testLogin(): Promise<SetupView> {
  try {
    await runHeadless({ agent: 'setup-check', systemPrompt: 'Reply with the single word: ok', input: 'ok?', timeoutMs: 60_000 });
    loginTest = { ok: true };
  } catch (e) {
    loginTest = { ok: false, error: String((e as Error).message ?? e).slice(0, 200) };
  }
  return setupView();
}

/** [Install] = the same script as `node scripts/install-hooks.mjs` (backs up settings.json first). */
export function installHooks(): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) =>
    execFile(process.execPath, [path.join(REPO_DIR, 'scripts', 'install-hooks.mjs')], { env: { ...process.env, PORT: String(PORT) }, timeout: 15_000, windowsHide: true }, (err, out, errOut) =>
      resolve({ ok: !err, output: String(out || errOut || err?.message || '').trim() }),
    ),
  );
}

/** You finished or skipped the intro → it won't open by itself again (❔ replays it any time). */
export function introSeen(): void {
  state.introAt = Date.now();
  saveState();
}
