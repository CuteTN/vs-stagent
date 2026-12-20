// Makes every icon file from our drawings:
//   assets/vs-stagent.svg + vs-stagent-small.svg (16-24 px) → assets/vs-stagent.ico (Windows shortcut, the icon next to the clock)
//   web/phone/icon.svg → web/public/icon-192.png, icon-512.png, apple-touch-icon.png (phone app, Windows notification)
// Run again only after changing an SVG: node scripts/icons.mjs
// It draws the SVG in a headless Edge (Windows) and saves screenshots of it at each size: no image package needed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
if (!edge) throw new Error('Microsoft Edge not found');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'stagent-icons-'));
const port = 9400 + Math.floor(Math.random() * 400);
const browser = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let tabs;
  for (let i = 0; i < 40 && !tabs; i++) {
    try {
      tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    } catch {
      await sleep(250);
    }
  }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) waiting.get(m.id)(m);
  });
  const send = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); // see-through corners
  const draw = async (svgFile, size) => {
    const svg = fs.readFileSync(path.join(root, svgFile), 'utf8').replace(/(<svg [^>]*?) width="\d+" height="\d+"/, '$1');
    const html = `<html><body style="margin:0">${svg.replace('<svg ', '<svg width="100%" height="100%" style="display:block;position:fixed;inset:0" ')}</body></html>`;
    await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
    await sleep(600);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size, height: size, scale: 1 } });
    return Buffer.from(shot.result.data, 'base64');
  };
  const write = (file, bytes) => (fs.writeFileSync(path.join(root, file), bytes), console.log(`wrote ${file}`));

  for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) write(`web/public/${name}`, await draw('web/phone/icon.svg', size));

  // .ico = a 6-byte header, 16 bytes about each picture, then the pictures (PNG; server/tray.ps1 counts on that)
  const pictures = [];
  for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) pictures.push({ size, png: await draw(size <= 24 ? 'assets/vs-stagent-small.svg' : 'assets/vs-stagent.svg', size) });
  const header = Buffer.alloc(6 + 16 * pictures.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pictures.length, 4);
  let offset = header.length;
  pictures.forEach(({ size, png }, index) => {
    const entry = 6 + 16 * index;
    header[entry] = header[entry + 1] = size % 256; // 256 is written as 0
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  write('assets/vs-stagent.ico', Buffer.concat([header, ...pictures.map((picture) => picture.png)]));
  ws.close();
} finally {
  browser.kill();
  await sleep(500);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
