import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { noteStreamLine } from './usage.ts';
import { DATA_DIR } from './paths.ts';

// The VSCode extension ships claude.exe; we run that one, locally, with your normal login (Q-G = a). D-200, in order:
// VS_STAGENT_CLAUDE_EXE → the newest Claude Code extension (VSCode, VSCode Insiders, or VSCODE_EXTENSIONS) → `claude` on PATH.
const EXT_DIRS = [process.env.VSCODE_EXTENSIONS, path.join(os.homedir(), '.vscode', 'extensions'), path.join(os.homedir(), '.vscode-insiders', 'extensions')].filter(
  (d): d is string => !!d,
);

function versionKey(dir: string): number[] {
  return (dir.match(/(\d+)\.(\d+)\.(\d+)/)?.slice(1) ?? ['0', '0', '0']).map(Number);
}

function fromExtensions(): string | undefined {
  const found: { exe: string; v: number[] }[] = [];
  for (const root of EXT_DIRS) {
    try {
      for (const d of fs.readdirSync(root)) {
        if (!d.startsWith('anthropic.claude-code-')) continue;
        const exe = path.join(root, d, 'resources', 'native-binary', 'claude.exe');
        if (fs.existsSync(exe)) found.push({ exe, v: versionKey(d) });
      }
    } catch {
      /* no such extensions folder */
    }
  }
  found.sort(({ v: x }, { v: y }) => y[0] - x[0] || y[1] - x[1] || y[2] - x[2]);
  return found[0]?.exe;
}

function fromPath(): string | undefined {
  try {
    // only a real .exe: a claude.cmd (npm) would need a shell to run
    return execFileSync('where.exe', ['claude'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.toLowerCase().endsWith('.exe'));
  } catch {
    return undefined;
  }
}

let cached: string | undefined;
export function claudeExe(): string | undefined {
  if (cached && fs.existsSync(cached)) return cached;
  const own = process.env.VS_STAGENT_CLAUDE_EXE;
  if (own && fs.existsSync(own)) return (cached = own);
  return (cached = fromExtensions() ?? fromPath());
}

// Empty working folder + all hooks disabled → Moma's runs fire NO user hooks (else: hook → "change" → rescore → loop).
// User settings ARE loaded (D-200): that's where apiKeyHelper / Bedrock / Vertex logins live. Tested: hooks 3 → 0.
const RUN_DIR = path.join(DATA_DIR, 'moma-run');

export interface HeadlessResult {
  text: string;
  costUsd: number;
}

// No bursts (D-145): every claude.exe shares your login; several starting at the same instant (server start:
// 4 minds + recaps + debate) may all refresh the login token at once, which can knock out your OTHER Claude
// sessions (the 403s you saw). So: max 2 at a time, spawns at least 1.5 s apart.
const MAX_PARALLEL = 2;
const SPAWN_GAP_MS = 1_500;
let active = 0;
let lastSpawnAt = 0;
const waiting: (() => void)[] = [];
const children = new Set<ReturnType<typeof spawn>>();
let stoppedAt = 0;

/** 🧨 stop every 🛸 Moma / crew run now (D-674): running ones are killed (they fail like a timeout); queued ones fail
 *  instead of starting. Never just empty the queue: their callers would wait forever (Moma's `running` flag stuck). */
export function stopAllHeadless(): void {
  stoppedAt = Date.now();
  for (const p of children) p.kill();
}

function pump(): void {
  if (!waiting.length || active >= MAX_PARALLEL) return;
  const wait = lastSpawnAt + SPAWN_GAP_MS - Date.now();
  if (wait > 0) return void setTimeout(pump, wait);
  active++;
  lastSpawnAt = Date.now();
  waiting.shift()!();
  pump();
}

/** One stateless `claude -p` run (D-86): inline agent, prompt on stdin, stream-json out (for ⛽, D-648). No session is kept. Queued (D-145). */
export function runHeadless(opts: { agent: string; systemPrompt: string; input: string; model?: string; timeoutMs?: number }): Promise<HeadlessResult> {
  const asked = Date.now();
  return new Promise<void>((go) => (waiting.push(go), pump())).then(() =>
    (asked <= stoppedAt ? Promise.reject(new Error('stopped')) : runHeadlessNow(opts)).finally(() => {
      active--;
      pump();
    }),
  );
}

function runHeadlessNow(opts: { agent: string; systemPrompt: string; input: string; model?: string; timeoutMs?: number }): Promise<HeadlessResult> {
  const exe = claudeExe();
  if (!exe) return Promise.reject(new Error('claude.exe not found: install the Claude Code extension in VSCode (or set VS_STAGENT_CLAUDE_EXE)'));
  fs.mkdirSync(RUN_DIR, { recursive: true });
  const agents = JSON.stringify({ [opts.agent]: { description: opts.agent, prompt: opts.systemPrompt, tools: [] } });
  const args = [
    '-p',
    '--agents', agents,
    '--agent', opts.agent,
    '--model', opts.model ?? 'haiku',
    // stream-json, not json: only the stream carries the ⛽ rate_limit_event (spike S16, D-648); the answer is its `result` line
    '--output-format', 'stream-json', '--verbose',
    '--no-session-persistence',
    '--setting-sources', 'user,project', // your login, whatever kind it is (D-200)
    '--settings', JSON.stringify({ disableAllHooks: true }),
    '--strict-mcp-config', // Moma never needs MCP: she only returns JSON (D-197)
  ];
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd: RUN_DIR, windowsHide: true });
    children.add(p);
    let out = '';
    let err = '';
    const timer = setTimeout(() => p.kill(), opts.timeoutMs ?? 90_000);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => (clearTimeout(timer), reject(e)));
    p.on('close', (code) => {
      clearTimeout(timer);
      children.delete(p);
      try {
        let r: any;
        for (const line of out.split('\n')) {
          if (!line.trim()) continue;
          let m: any;
          try {
            m = JSON.parse(line);
          } catch {
            continue;
          }
          if (!noteStreamLine(m) && m.type === 'result') r = m;
        }
        if (!r) throw new Error('no result');
        if (r.is_error) return reject(new Error(String(r.result ?? 'claude error').slice(0, 300)));
        resolve({ text: String(r.result ?? ''), costUsd: Number(r.total_cost_usd) || 0 });
      } catch {
        // only the last line: the stream's first lines (init, ⛽ event) hold words like "limit" that would trip Moma's LIMIT_ERROR pause
        reject(new Error(`claude exited ${code}: ${(err || out.trim().split('\n').pop() || '').trim().slice(0, 300)}`));
      }
    });
    p.stdin.end(opts.input);
  });
}

/** Models sometimes wrap JSON in prose or ``` fences — take the outermost object. */
export function extractJson(text: string): any {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('no JSON in reply');
  return JSON.parse(text.slice(a, b + 1));
}
