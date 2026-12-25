import { spawn } from 'node:child_process';
import fs from 'node:fs';
import * as vscode from 'vscode';
import type { SideQueue, ToExtension, WindowInfo } from '../shared/vscode.ts';
import { Link } from './link.ts';

// 🧩 VS-Stagent in VS Code (Phase 34, wiki/vscode-extension.md): your Queue in the side bar, one click to any session, and the
// page as a tab. The server decides everything; this only shows the list and does what needs VS Code from the inside.

const CLAUDE = 'anthropic.claude-code';
const START_SCRIPT = 'startScript'; // remembered from the last time VS-Stagent ran

export function activate(context: vscode.ExtensionContext): void {
  const port = vscode.workspace.getConfiguration('vsStagent').get<number>('port', 4777);
  const page = `http://127.0.0.1:${port}`;
  let queue: SideQueue | undefined;
  let up = false;
  let view: vscode.WebviewView | undefined;

  const startScript = () => {
    const file = context.globalState.get<string>(START_SCRIPT);
    return file && fs.existsSync(file) ? file : undefined;
  };
  const show = () => void view?.webview.postMessage({ type: 'show', up, queue, canStart: !!startScript() });

  // ---- this window, as the server sees it ----
  const info = (): WindowInfo => ({
    folders: (vscode.workspace.workspaceFolders ?? []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath),
    workspaceFile: vscode.workspace.workspaceFile?.scheme === 'file' ? vscode.workspace.workspaceFile.fsPath : undefined,
    focused: vscode.window.state.focused,
  });

  async function hear(message: ToExtension): Promise<void> {
    if (message.type === 'hello') return void context.globalState.update(START_SCRIPT, message.startScript);
    if (message.type === 'queue') return void ((queue = message.queue), show());
    const work = message.type === 'open' ? openSession(message.sessionId) : bringToFront(message.target);
    const worked = await work.then(() => true, () => false);
    await link.say('window', { request: message.request, worked });
  }

  /** Claude's own command: shows the tab if it's open, else opens it. No copy. Not in its docs: the server has another way. */
  async function openSession(sessionId: string): Promise<void> {
    await vscode.extensions.getExtension(CLAUDE)?.activate();
    await vscode.commands.executeCommand('claude-vscode.editor.open', sessionId);
  }

  /** VS Code goes to the window that already has it open, instead of opening it twice. */
  const bringToFront = async (target: string) => void (await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target), { forceNewWindow: true }));

  const link = new Link(port, info, (message) => void hear(message), (isUp) => ((up = isUp), show()));
  context.subscriptions.push(
    link,
    vscode.window.onDidChangeWindowState((state) => void link.say('window', { focused: state.focused })),
    vscode.workspace.onDidChangeWorkspaceFolders(() => void link.say('window', { folders: info().folders })),
  );

  // ---- the page as a tab ----
  async function openPage(): Promise<void> {
    // an open page tab comes back as you left it: no address, or it would load again
    const isPage = (tab: vscode.Tab) => !(tab.input instanceof vscode.TabInputText) && /^(\(\d+\) )?VS-Stagent$/.test(tab.label);
    const isOpen = vscode.window.tabGroups.all.some((group) => group.tabs.some(isPage));
    try {
      await vscode.commands.executeCommand('workbench.action.browser.open', { ...(isOpen ? {} : { url: `${page}/` }), reuseUrlFilter: `${page}/**` });
    } catch {
      await vscode.env.openExternal(vscode.Uri.parse(page)); // an older VS Code has no browser of its own
    }
  }
  context.subscriptions.push(vscode.commands.registerCommand('vsStagent.openPage', openPage));

  function start(): void {
    const script = startScript();
    if (!script) return;
    // VS Code's own switches must not reach the server: it starts VS Code's command line itself
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VSCODE|ELECTRON)_/i.test(name)));
    spawn('cmd.exe', ['/d', '/s', '/c', `""${script}" --app --no-open"`], { env, detached: true, windowsHide: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
  }

  // ---- the side bar ----
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('vsStagent.queue', {
      resolveWebviewView(created) {
        view = created;
        created.webview.options = { enableScripts: true, localResourceRoots: [context.extensionUri] };
        created.webview.onDidReceiveMessage(async (message) => {
          if (message.type === 'ready') show();
          if (message.type === 'page') void openPage();
          if (message.type === 'start') start();
          if (message.type === 'go') {
            const result = await link.say('switch', { id: String(message.id) });
            void created.webview.postMessage({ type: 'went', id: message.id, problem: result.ok ? undefined : (result.message ?? "Couldn't go there.") });
          }
        });
        created.onDidDispose(() => view === created && (view = undefined));
        created.webview.html = html(created.webview, context.extensionUri);
      },
    }),
  );
}

function html(webview: vscode.Webview, home: vscode.Uri): string {
  const file = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(home, name));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src ${webview.cspSource}">
<link rel="stylesheet" href="${file('queue.css')}">
</head>
<body>
<script src="${file('queue.js')}"></script>
</body>
</html>`;
}
