import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Every test runs on throwaway folders and a free port: never your data, your ~/.claude, or the server on 4777.

export const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const tempDir = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `vs-stagent-test-${name}-`));
export const removeDir = (dir: string) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });

export async function until<Value>(what: string, read: () => Value | Promise<Value>, timeoutMs = 20_000): Promise<NonNullable<Value>> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`timed out: ${what}`);
}

export const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

/** Moma off: a test never starts a Claude run. No intro on the page. */
export const QUIET_STATE = { moma: { auto: false }, introAt: 1 };

export class TestServer {
  readonly dir = tempDir('server');
  readonly dataDir = path.join(this.dir, 'data');
  readonly claudeDir = path.join(this.dir, 'claude');
  readonly stateFile = path.join(this.dataDir, 'state.json');
  port = 0;
  output = '';
  child?: ChildProcess;

  constructor(state: object = QUIET_STATE, readonly extraEnv: Record<string, string> = {}) {
    for (const dir of [this.dataDir, path.join(this.claudeDir, 'projects'), path.join(this.claudeDir, 'sessions')]) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(this.stateFile, JSON.stringify(state));
  }

  get env() {
    return { ...process.env, VS_STAGENT_DATA: this.dataDir, CLAUDE_CONFIG_DIR: this.claudeDir, PORT: String(this.port), VS_STAGENT_STARTUP_NAME: `VS-Stagent test ${process.pid}`, VS_STAGENT_TRAY: path.join(repoDir, 'tests', 'silentTray.mjs'), ...this.extraEnv };
  }
  get url() {
    return `http://127.0.0.1:${this.port}`;
  }

  async start(): Promise<this> {
    this.port ||= await freePort();
    this.child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { cwd: repoDir, env: this.env, windowsHide: true });
    this.child.stdout!.on('data', (text) => (this.output += text));
    this.child.stderr!.on('data', (text) => (this.output += text));
    await this.untilUp();
    return this;
  }
  async untilUp() {
    await until('the server answers', () => fetch(`${this.url}/api/setup`).then((res) => res.ok, () => false)).catch((e) => {
      throw new Error(`${e.message}\n${this.output}`);
    });
  }
  /** like a crash or a power cut: no time to save */
  async kill() {
    if (!this.child || this.child.exitCode !== null || this.child.signalCode) return;
    const gone = new Promise((resolve) => this.child!.once('exit', resolve));
    this.child.kill('SIGKILL');
    await gone;
  }
  async cleanUp() {
    await this.kill();
    removeDir(this.dir);
  }

  get = async (route: string): Promise<any> => (await fetch(this.url + route)).json();
  post = async (route: string, body: object = {}, headers: Record<string, string> = {}): Promise<any> =>
    (await fetch(this.url + route, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
  readState = (): any => JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
  backups = () => (fs.existsSync(path.join(this.dataDir, 'backups')) ? fs.readdirSync(path.join(this.dataDir, 'backups')) : []);
}
