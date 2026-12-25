import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { SideCard, SideQueue } from '../shared/vscode.ts';
import { openBrowser, skipPages } from './browser.ts';
import { standInSession } from './claudeStandIn.ts';
import { QUIET_STATE, repoDir, TestServer, until } from './helpers.ts';

// 🧩 The real extension and the real server, in pretend VS Code windows: no VS Code starts.

const built = path.join(repoDir, 'dist', 'vscode-extension');
const skip = !fs.existsSync(built) ? 'run npm run build first' : false;
const FOX = 'aaaaaaaa-0000-4000-8000-000000000001', OWL = 'aaaaaaaa-0000-4000-8000-000000000002', OLD = 'aaaaaaaa-0000-4000-8000-000000000003';

// the way without the extension would start your real VS Code: here it can't find one
const NO_VSCODE = { LOCALAPPDATA: 'C:\\nowhere', ProgramFiles: 'C:\\nowhere', 'ProgramFiles(x86)': 'C:\\nowhere', PATH: (process.env.PATH ?? '').split(';').filter((dir) => !/vs ?code/i.test(dir)).join(';') };
const server = new TestServer(QUIET_STATE, NO_VSCODE);
const api = path.join(server.dir, 'api'), web = path.join(server.dir, 'web');

type Window = ReturnType<typeof openWindow>;
/** one window with the extension in it; `ran` = the VS Code commands it was told to run */
function openWindow(folders: string[], { focused = false, claudeWorks = true, tabs = [] as string[], port = server.port, remembered = {} as Record<string, unknown>, workspaceFile = '' } = {}) {
  const ran: [string, ...unknown[]][] = [];
  const shown: any[] = [];
  const disposables: { dispose(): void }[] = [];
  const nothing = { dispose() {} };
  let onState: (state: { focused: boolean }) => void = () => {};
  let provider: any;
  let toExtension: (message: object) => void = () => {};
  const file = (fsPath: string) => ({ scheme: 'file', fsPath, toString: () => fsPath });
  const vscode = {
    TabInputText: class {},
    Uri: { file, parse: (address: string) => address, joinPath: (_: unknown, name: string) => name },
    env: { openExternal: async (address: string) => void ran.push(['external', address]) },
    extensions: { getExtension: () => ({ activate: async () => {} }) },
    commands: {
      registerCommand: () => nothing,
      executeCommand: async (name: string, ...args: any[]) => {
        ran.push([name, ...args.map((a) => a?.fsPath ?? a)]);
        if (name === 'claude-vscode.editor.open' && !claudeWorks) throw new Error('no such command');
      },
    },
    workspace: {
      workspaceFolders: folders.map((folder) => ({ uri: file(folder) })),
      workspaceFile: workspaceFile ? file(workspaceFile) : undefined,
      getConfiguration: () => ({ get: () => port }),
      onDidChangeWorkspaceFolders: () => nothing,
    },
    window: {
      state: { focused },
      tabGroups: { all: [{ tabs: tabs.map((label) => ({ label })) }] },
      onDidChangeWindowState: (listener: typeof onState) => ((onState = listener), nothing),
      registerWebviewViewProvider: (_: string, given: unknown) => ((provider = given), nothing),
    },
  };
  const realRequire = createRequire(import.meta.url);
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', fs.readFileSync(path.join(built, 'extension.cjs'), 'utf8'))((name: string) => (name === 'vscode' ? vscode : realRequire(name)), module, module.exports);
  module.exports.activate({ subscriptions: disposables, extensionUri: '', globalState: { get: (key: string) => remembered[key], update: async (key: string, value: unknown) => void (remembered[key] = value) } });
  provider.resolveWebviewView({
    webview: { asWebviewUri: (name: string) => name, cspSource: 'self', postMessage: async (message: object) => void shown.push(message), onDidReceiveMessage: (listener: typeof toExtension) => (toExtension = listener) },
    onDidDispose: () => nothing,
  });
  toExtension({ type: 'ready' });
  const window = {
    ran,
    remembered,
    focus: (now: boolean) => ((vscode.window.state.focused = now), onState({ focused: now })),
    from: (message: object) => toExtension(message),
    last: () => shown.filter((m) => m.type === 'show').at(-1) as { up: boolean; queue?: SideQueue; canStart: boolean },
    /** click a card, and what the side bar hears back */
    go: async (id: string): Promise<{ problem?: string }> => {
      const before = shown.length;
      toExtension({ type: 'go', id });
      return until('an answer to the click', () => shown.slice(before).find((m) => m.type === 'went'));
    },
    close: () => disposables.forEach((d) => d.dispose()),
  };
  return window;
}
const opened: Window[] = [];
async function windowOn(...args: Parameters<typeof openWindow>): Promise<Window> {
  const window = openWindow(...args);
  opened.push(window);
  await until('the list arrives', () => window.last()?.queue?.waiting.length);
  return window;
}
const closeAll = async () => {
  opened.splice(0).forEach((w) => w.close());
};
const titles = (cards: SideCard[]) => cards.map((c) => c.title);

let fox: Awaited<ReturnType<typeof standInSession>>, owl: typeof fox;
before(async () => {
  if (skip) return;
  await server.start();
  fox = await standInSession(server, FOX, 'Fix the login', ['Done'], 'api');
  owl = await standInSession(server, OWL, 'New colours', ['Done'], 'web');
  await (await standInSession(server, OLD, 'Old idea', ['Done'], 'web')).close();
  await until('three sessions', async () => (await server.get('/api/sessions')).sessions.filter((s: any) => (s.id === OLD ? s.state === 'ended' : s.state !== 'ended')).length === 3);
});
after(async () => {
  await closeAll();
  await fox?.close();
  await owl?.close();
  await server.cleanUp();
});

test('🧩 the side bar has the Queue’s sessions, in its order; ended ones apart', { skip }, async () => {
  const window = await windowOn([api]);
  await server.post('/api/priority', { id: OWL, priority: 200 });
  const { queue } = await until('Owl on top', () => (window.last().queue!.waiting[0].id === OWL ? window.last() : undefined));
  assert.deepEqual(titles(queue!.waiting), ['New colours', 'Fix the login']);
  assert.deepEqual(titles(queue!.ended), ['Old idea']);
  owl.setStatus('busy');
  await until('Owl is running', () => window.last().queue!.running[0]?.id === OWL);
  owl.setStatus('idle');
  await until('Owl waits again', () => window.last().queue!.waiting.length === 2);
  await closeAll();
});

test('🧩 a click opens the tab in its own window, and only there', { skip }, async () => {
  const here = await windowOn([api], { focused: true }), there = await windowOn([web]);
  assert.equal((await here.go(FOX)).problem, undefined);
  assert.deepEqual(here.ran, [['claude-vscode.editor.open', FOX]]);
  assert.deepEqual(there.ran, []);

  assert.equal((await here.go(OWL)).problem, undefined);
  assert.deepEqual(here.ran.slice(1), [['vscode.openFolder', web, { forceNewWindow: true }]]);
  assert.deepEqual(there.ran, [['claude-vscode.editor.open', OWL]]);
  await closeAll();
});

test('🧩 a saved workspace comes to the front by its file, not by a folder in it', { skip }, async () => {
  const here = await windowOn([api], { focused: true }), file = path.join(server.dir, 'both.code-workspace');
  await windowOn([web, server.dataDir], { workspaceFile: file });
  await here.go(OWL);
  assert.deepEqual(here.ran, [['vscode.openFolder', file, { forceNewWindow: true }]]);
  await closeAll();
});

test('🧩 a jump on the page goes through the window in front', { skip }, async () => {
  const here = await windowOn([api], { focused: true }), there = await windowOn([web]);
  assert.deepEqual(await server.post('/api/jump', { id: FOX }), { ok: true, status: 'opened' });
  assert.deepEqual(here.ran, [['claude-vscode.editor.open', FOX]]);

  // no VS Code window in front (the page is in your browser), or words to fill in: the way that works without the extension
  assert.equal((await server.post('/api/jump', { id: FOX, prompt: 'go on' })).ok, false);
  here.focus(false);
  await until('the server knows', async () => !(await server.post('/api/jump', { id: FOX })).ok);
  assert.deepEqual(there.ran, []);
  await closeAll();
});

test('🧩 Claude’s command is gone, or the session’s window is closed: the other way is tried, and you hear about it', { skip }, async () => {
  const broken = await windowOn([api], { focused: true, claudeWorks: false });
  assert.ok((await broken.go(FOX)).problem);
  assert.ok((await broken.go(OWL)).problem); // no window has its folder
  assert.equal(broken.ran.length, 1);
  await closeAll();
});

test('🧩 the page as a tab: opened once, then shown again as you left it', { skip }, async () => {
  const page = `http://127.0.0.1:${server.port}`;
  const first = await windowOn([api]), again = await windowOn([web], { tabs: ['(2) VS-Stagent'] });
  first.from({ type: 'page' });
  again.from({ type: 'page' });
  assert.deepEqual(first.ran, [['workbench.action.browser.open', { url: `${page}/`, reuseUrlFilter: `${page}/**` }]]);
  assert.deepEqual(again.ran, [['workbench.action.browser.open', { reuseUrlFilter: `${page}/**` }]]);
  await closeAll();
});

test('🧩 no web page can use the extension’s door', { skip }, async () => {
  const status = async (headers: Record<string, string>) => {
    const stop = new AbortController();
    const res = await fetch(`${server.url}/api/vscode/events?window=${encodeURIComponent('{"folders":["c:\\\\"]}')}`, { headers, signal: stop.signal });
    stop.abort();
    return res.status;
  };
  assert.equal(await status({ 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await status({ origin: server.url }), 403);
  assert.equal((await server.post('/api/vscode/switch', { id: FOX }, { origin: server.url })).ok, undefined);
});

test('🧩 VS-Stagent off: the side bar says so, and finds it again by itself', { skip }, async () => {
  const window = await windowOn([api]);
  assert.equal(window.remembered.startScript, path.join(repoDir, 'start-vs-stagent.cmd'));
  await server.kill();
  await until('it says off', () => window.last().up === false);
  assert.equal(window.last().canStart, true);
  await server.start();
  await until('it is back', () => window.last().up);
  await closeAll();
});

test('🧩 ⚙ installs, updates and removes it with VS Code’s own command line', { skip }, async () => {
  const home = path.join(server.dir, 'home'), bin = path.join(home, 'Programs', 'Microsoft VS Code', 'bin');
  const list = path.join(home, '.vscode', 'extensions', 'extensions.json'), log = path.join(home, 'ran.txt');
  for (const dir of [bin, path.dirname(list)]) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(bin, 'code.cmd'), `@echo %*>>"${log}"\r\n`); // a stand-in: writes down what it's asked
  const own = new TestServer(QUIET_STATE, { ...NO_VSCODE, LOCALAPPDATA: home, USERPROFILE: home });
  try {
    await own.start();
    const { version, editions } = await own.get('/api/extension');
    assert.deepEqual(editions, [{ edition: 'stable', name: 'VS Code' }]);
    assert.equal((await own.post('/api/extension', { edition: 'stable', on: true })).error, undefined);
    fs.writeFileSync(list, JSON.stringify([{ identifier: { id: 'cutetn.vs-stagent' }, version }]));
    assert.equal((await own.get('/api/extension')).editions[0].installed, version);
    await own.post('/api/extension', { edition: 'stable', on: false });
    assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split(/\r?\n/), [`"--install-extension" "${path.join(repoDir, 'dist', 'vs-stagent.vsix')}" "--force"`, '"--uninstall-extension" "cutetn.vs-stagent"']);
    assert.match((await own.post('/api/extension', { edition: 'insiders', on: true })).error, /isn’t on this PC/);
  } finally {
    await own.cleanUp();
  }
});

test('🧩 the side bar’s page: cards, search, a click, off', { skip: skip || skipPages }, async () => {
  const card = (id: string, emoji: string, name: string, title: string, rest: Partial<SideCard> = {}): SideCard => ({ id, emoji, name, title, color: '#ff8630', folder: 'api', icon: '⚪', word: 'Idle', since: Date.now() - 300_000, ...rest });
  const queue: SideQueue = {
    waiting: [card('one', '🦊', 'Fox', 'Fix the login', { icon: '🔴', word: 'Needs you', gist: 'Claude needs your permission to use Bash' }), card('two', '🦉', 'Owl', 'New colours <b>x</b>', { icon: '🟢', word: 'Done', color: '#7aa2f7', gist: '👉 Pick a colour for the header, then the buttons can follow the same one everywhere on the page' })],
    running: [card('three', '🐢', 'Turtle', 'A very long title that does not fit in a narrow side bar at all', { icon: '🔵', word: 'Working', color: '#4fd36b' })],
    ended: [card('four', '🐻', 'Bear', 'Old idea', { icon: '⚫', word: 'Ended' })],
  };
  const html = path.join(server.dir, 'side.html');
  const colours = '--vscode-foreground:#ccc;--vscode-descriptionForeground:#9d9d9d;--vscode-input-background:#313131;--vscode-list-inactiveSelectionBackground:#2a2d2e;--vscode-font-size:13px;--vscode-font-family:Segoe UI;--vscode-focusBorder:#0078d4;--vscode-button-background:#0078d4;--vscode-button-foreground:#fff;--vscode-errorForeground:#f85149';
  fs.writeFileSync(html, `<!doctype html><html style="${colours};background:#181818"><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(built, 'queue.css'))}"><body><script>window.said=[];window.acquireVsCodeApi=()=>({postMessage:(m)=>said.push(m),getState:()=>undefined,setState(){}})</script><script src="${pathToFileURL(path.join(built, 'queue.js'))}"></script></body></html>`);
  const page = await openBrowser(path.join(server.dir, 'edge'), ['--window-size=320,640']);
  const show = (message: object) => page.run(`window.postMessage(${JSON.stringify(message)}, '*')`);
  const type = (text: string) => page.run(`(() => { const box = document.querySelector('.search'); box.focus(); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event('input')); })()`);
  try {
    await page.send('Page.navigate', { url: pathToFileURL(html).href });
    await until('it asks for the list', () => page.run(`window.said?.[0]?.type === 'ready'`));
    await show({ type: 'show', up: true, queue, canStart: true });
    await page.shows('New colours <b>x</b>');
    assert.equal(await page.run(`[...document.querySelectorAll('.card')].map((c) => c.dataset.id).join()`), 'one,two,three');
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    if (process.env.SHOTS) await page.screenshot(path.join(process.env.SHOTS, 'vscode-side-bar.png'));

    await type('old');
    await page.shows('1 found');
    await page.run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))`);
    assert.deepEqual(await page.run('said.at(-1)'), { type: 'go', id: 'four' });
    await show({ type: 'went', id: 'four', problem: 'Couldn’t confirm the window.' });
    await page.shows('Couldn’t confirm the window.');
    await type('nothing like this');
    await page.shows('No session with that name.');

    await show({ type: 'show', up: false, queue, canStart: true });
    await page.shows('isn\'t running');
    await page.click('Start VS-Stagent');
    assert.deepEqual(await page.run('said.at(-1)'), { type: 'start' });
    await page.shows('Starting VS-Stagent');
    assert.deepEqual(page.errors, []);
  } finally {
    await page.close();
  }
});
