import http from 'node:http';
import type { ToExtension, WindowInfo } from '../shared/vscode.ts';

// The line to VS-Stagent on this PC. It comes back by itself: VS-Stagent may start later, or restart.

const RETRY_MS = 3000;
const SILENT_MS = 60_000; // the server pings every 25 s; longer silence = the line is dead (the PC slept)

export class Link {
  private windowKey?: string;
  private request?: http.ClientRequest;
  private retry?: NodeJS.Timeout;
  private closed = false;

  constructor(
    private port: number,
    private info: () => WindowInfo,
    private heard: (message: ToExtension) => void,
    private onUp: (up: boolean) => void,
  ) {
    this.connect();
  }

  private connect(): void {
    let over = false;
    const lost = () => {
      if (over) return;
      over = true;
      this.windowKey = undefined;
      request.destroy();
      if (this.closed) return;
      this.onUp(false);
      this.retry = setTimeout(() => this.connect(), RETRY_MS);
    };
    const request = http.get({ host: '127.0.0.1', port: this.port, path: `/api/vscode/events?window=${encodeURIComponent(JSON.stringify(this.info()))}` }, (res) => {
      if (res.statusCode !== 200) return lost(); // another program on this port, or an older VS-Stagent
      res.setEncoding('utf8');
      let rest = '';
      res.on('data', (text: string) => {
        const parts = (rest + text).split('\n\n');
        rest = parts.pop()!;
        for (const part of parts) if (part.startsWith('data: ')) this.hear(JSON.parse(part.slice(6)));
      });
      res.on('close', lost);
    });
    request.setTimeout(SILENT_MS, lost);
    request.on('error', lost);
    this.request = request;
  }

  private hear(message: ToExtension): void {
    if (message.type === 'hello') {
      this.windowKey = message.windowKey;
      this.onUp(true);
    }
    this.heard(message);
  }

  /** Tells the server something about this window. */
  async say(route: 'window' | 'switch', body: object): Promise<any> {
    if (!this.windowKey) return { ok: false, message: "VS-Stagent isn't running." };
    try {
      return await this.post(`/api/vscode/${route}`, { windowKey: this.windowKey, ...body });
    } catch {
      return { ok: false, message: "VS-Stagent didn't answer." };
    }
  }

  private post(path: string, body: object): Promise<any> {
    return new Promise((resolve, reject) => {
      const request = http.request({ host: '127.0.0.1', port: this.port, path, method: 'POST', headers: { 'content-type': 'application/json' } }, (res) => {
        let text = '';
        res.setEncoding('utf8').on('data', (part) => (text += part));
        res.on('end', () => {
          try {
            resolve(JSON.parse(text));
          } catch (e) {
            reject(e);
          }
        });
      });
      request.setTimeout(30_000, () => request.destroy(new Error('timeout')));
      request.on('error', reject);
      request.end(JSON.stringify(body));
    });
  }

  dispose(): void {
    this.closed = true;
    clearTimeout(this.retry);
    this.request?.destroy();
  }
}
