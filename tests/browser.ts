import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { repoDir, until } from './helpers.ts';

// A hidden Edge, driven over its DevTools line: no browser package needed.

const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].map((dir) => path.join(dir ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find((file) => fs.existsSync(file));
export const skipPages = !edge ? 'Edge not found' : !fs.existsSync(path.join(repoDir, 'dist', 'index.html')) ? 'run npm run build first' : false;

export async function openBrowser(profile: string, extraArgs: string[] = []) {
  const browser = spawn(edge!, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,950', ...extraArgs, 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const port = await until('Edge starts', () => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0]);
  const tab = await until('a tab', async () => ((await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as any[]).find((t) => t.type === 'page'));
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  const waiting = new Map<number, (message: any) => void>();
  const errors: string[] = [];
  let lastId = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  const send = (method: string, params: object = {}) => new Promise<any>((resolve) => (waiting.set(++lastId, resolve), socket.send(JSON.stringify({ id: lastId, method, params }))));
  await send('Runtime.enable');
  await send('Page.enable');

  const run = async (expression: string) => {
    const { result } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  return {
    errors,
    send,
    run,
    shows: (text: string) => until(`the page shows "${text}"`, () => run(`document.body.innerText.includes(${JSON.stringify(text)})`)),
    hides: (text: string) => until(`"${text}" goes away`, () => run(`!document.body.innerText.includes(${JSON.stringify(text)})`)),
    /** click the first button / link / summary inside `within` whose text contains `text` */
    click: (text: string, within = 'body') =>
      run(`(() => {
        const found = [...document.querySelector(${JSON.stringify(within)}).querySelectorAll('button, a, summary')].find((el) => el.innerText.includes(${JSON.stringify(text)}) && !el.disabled);
        if (!found) throw new Error('no button: ' + ${JSON.stringify(text)});
        found.click();
      })()`),
    screenshot: async (file: string) => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64')),
    close: async () => {
      const gone = new Promise((resolve) => browser.once('exit', resolve));
      await Promise.race([send('Browser.close'), gone]);
      await gone;
    },
  };
}
export type Browser = Awaited<ReturnType<typeof openBrowser>>;
