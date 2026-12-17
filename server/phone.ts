import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type { Snapshot } from '../shared/types.ts';
import { DIST_DIR } from './paths.ts';
import { deviceByKey, nameFromAgent, onDeviceRemoved, pairingStatus, requestPairing, setPush, type Device } from './devices.ts';
import { deviceName, phoneHost } from './tailscale.ts';
import { cleanSub, vapidPublicKey } from './webpush.ts';
import { testPush } from './push.ts';
import { phoneAct, phoneView } from './phoneView.ts';

// 📱 The phone's door (Phase 29b…29d, D-1080). Requests whose Host is this PC's Tailscale name came through `tailscale
// serve` (D-1079) and are handled here, and only here: they never reach the PC page's routes. An allowlist:
//   GET  /                     the phone page (dist/phone.html) · /assets/* its files
//   GET  /sw.js · /manifest.webmanifest · /icon-*.png · /apple-touch-icon.png   the phone app's own files (29c)
//   GET  /phone/api/me         paired or not
//   POST /phone/api/pair       ask to pair (D-1083) · GET /phone/api/pair?id= its answer (the key comes as a cookie, once)
// Paired devices only (the device key in its cookie), else 401:
//   GET  /phone/api/state      what waits, the top of the queue, your 💟 bank (29d) · GET /phone/api/events  the same, live
//   GET  /phone/api/push       the PC's push key + is it on · POST /phone/api/push {sub} or {off} · POST /phone/api/push/test
//   POST /phone/api/act        ⏸ pause · 💟 break · 👁️ seen · 📬 dump · 👻 ghost (29d)
// Everything else is a 404, whoever asks. Every POST must come from the phone page itself (Origin = https://<host>), as JSON.

export const COOKIE = 'stagent_device';
const YEAR_S = 400 * 86_400; // browsers cap cookies at 400 days; every visit renews it

/** what the phone door needs from the server: the lens view, and "something changed" after an action */
let hooks: { snap: () => Snapshot; changed: () => void } | undefined;
export const setPhoneHooks = (h: typeof hooks) => (hooks = h);

/** is this request for the phone's door? Host = the Tailscale name, nothing else */
export function isPhoneRequest(req: http.IncomingMessage): boolean {
  const host = phoneHost();
  return !!host && (req.headers.host ?? '').toLowerCase() === host;
}

const cookieFor = (key: string) => `${COOKIE}=${encodeURIComponent(key)}; Path=/; Max-Age=${YEAR_S}; Secure; HttpOnly; SameSite=Strict`;

export function cookieKey(req: http.IncomingMessage): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

function send(res: http.ServerResponse, code: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function file(res: http.ServerResponse, rel: string, cache: string): void {
  const f = path.join(DIST_DIR, rel);
  if (!f.startsWith(DIST_DIR + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, { error: 'not found' });
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': cache, 'x-content-type-options': 'nosniff' });
  fs.createReadStream(f).pipe(res);
}

function readBody(req: http.IncomingMessage, max = 8_000): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => (raw += c).length > max && req.destroy());
    req.on('end', () => {
      try {
        const v = JSON.parse(raw || '{}');
        resolve(v && typeof v === 'object' ? v : {});
      } catch {
        resolve({});
      }
    });
  });
}

// ---- the live stream (29d): each paired phone that has the page open -----------------------------------------------
const streams = new Map<http.ServerResponse, string>(); // → device id
export const PING_MS = 20_000; // the app calls the line dead after ~2.5 pings without a word (web/phone/main.tsx)
let lastSent = '';

/** after every rebuild: the phone view to every open phone page, if it changed */
export function phoneBroadcast(): void {
  if (!streams.size || !hooks) return;
  const data = JSON.stringify(phoneView(hooks.snap()));
  if (data === lastSent) return;
  lastSent = data;
  for (const res of streams.keys()) res.write(`event: view\ndata: ${data}\n\n`);
}

// [Remove] on the PC: that phone's live stream is cut at once (D-1083)
onDeviceRemoved((id) => {
  for (const [res, dev] of streams) if (dev === id) (streams.delete(res), res.end());
});

// the app's own files: the service worker must sit at the root to look after the whole page
const APP_FILES = new Set(['/sw.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png']);

export async function handlePhone(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
  const host = phoneHost()!;
  const p = url.pathname;
  if (req.method === 'POST' && req.headers.origin !== `https://${host}`) return send(res, 403, { error: 'origin' });
  if (req.method === 'POST' && !req.headers['content-type']?.includes('application/json')) return send(res, 415, { error: 'json only' });
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'method' });

  if (req.method === 'GET' && (p === '/' || p === '/phone.html')) return file(res, 'phone.html', 'no-cache');
  if (req.method === 'GET' && /^\/assets\/[\w.-]+$/.test(p)) return file(res, p.slice(1), 'public, max-age=31536000, immutable');
  if (req.method === 'GET' && APP_FILES.has(p)) return file(res, p.slice(1), 'no-cache');

  if (req.method === 'GET' && p === '/phone/api/me') {
    const key = cookieKey(req);
    const d = deviceByKey(key);
    if (!d) return send(res, 200, { paired: false });
    return send(res, 200, { paired: true, name: d.name }, { 'set-cookie': cookieFor(key!) }); // renewed on every visit
  }
  if (req.method === 'POST' && p === '/phone/api/pair') {
    const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    const name = (await deviceName(fwd)) ?? nameFromAgent(req.headers['user-agent']);
    const r = requestPairing(name);
    return r.ok ? send(res, 200, { id: r.id, code: r.code }) : send(res, r.status, { error: r.message });
  }
  if (req.method === 'GET' && p === '/phone/api/pair') {
    const r = pairingStatus(url.searchParams.get('id') ?? '');
    if (r.status === 'approved' && r.key) {
      return send(res, 200, { status: 'approved', name: r.name }, { 'set-cookie': cookieFor(r.key) });
    }
    return send(res, 200, { status: r.status });
  }

  // ---- paired devices only ----
  if (!p.startsWith('/phone/api/')) return send(res, 404, { error: 'not found' });
  const d: Device | undefined = deviceByKey(cookieKey(req));
  const known = ['/phone/api/state', '/phone/api/events', '/phone/api/push', '/phone/api/push/test', '/phone/api/act'];
  if (!known.includes(p)) return send(res, 404, { error: 'not found' });
  if (!d) return send(res, 401, { paired: false });
  if (!hooks) return send(res, 503, { error: 'starting' });

  if (req.method === 'GET' && p === '/phone/api/state') return send(res, 200, phoneView(hooks.snap()));
  if (req.method === 'GET' && p === '/phone/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write(`event: view\ndata: ${JSON.stringify(phoneView(hooks.snap()))}\n\n`);
    streams.set(res, d.id);
    // a real event, not an SSE comment: the app sees it, so a line that died quietly shows as one (D-1106)
    const ping = setInterval(() => res.write(`event: ping\ndata: ${Date.now()}\n\n`), PING_MS);
    req.on('close', () => (clearInterval(ping), streams.delete(res)));
    return;
  }
  if (req.method === 'GET' && p === '/phone/api/push') return send(res, 200, { key: vapidPublicKey(), on: !!d.push, endpoint: d.push?.endpoint });
  if (req.method === 'POST' && p === '/phone/api/push') {
    const body = await readBody(req);
    if (body.off === true) return send(res, 200, { ok: setPush(d.id, undefined) });
    const sub = cleanSub(body.sub);
    if (!sub) return send(res, 400, { error: 'That subscription doesn’t look right.' });
    return send(res, 200, { ok: setPush(d.id, sub) });
  }
  if (req.method === 'POST' && p === '/phone/api/push/test') {
    const body = await readBody(req);
    const test = typeof body.test === 'string' && /^[a-z0-9]{1,32}$/i.test(body.test) ? body.test : undefined;
    const r = await testPush(d.id, test);
    return send(res, r.ok ? 200 : 502, r.ok ? { ok: true } : { ok: false, error: r.error ?? `HTTP ${r.status}` });
  }
  if (req.method === 'POST' && p === '/phone/api/act') {
    const r = phoneAct(hooks.snap(), await readBody(req));
    hooks.changed();
    return send(res, r.ok ? 200 : 400, r);
  }
  return send(res, 405, { error: 'method' });
}
