import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type { Snapshot } from '../shared/types.ts';
import { DIST_DIR } from './paths.ts';
import { deviceByKey, nameFromAgent, onDeviceRemoved, onDevicesChange, pairingStatus, requestPairing, setPush, type Device } from './devices.ts';
import { deviceName, phoneHost } from './tailscale.ts';
import { cleanSub, vapidPublicKey } from './webpush.ts';
import { testPush } from './push.ts';
import { phoneAct, phoneView } from './phoneView.ts';
import { finishLock, lockState, startLock, usedNow } from './phoneLock.ts';
import { phoneAnswer, phonePermit, phoneRecap, phoneReply, phoneSchedule, phoneSent, phoneSession } from './phoneSession.ts';
import { lazerPermit, lazerSayOnce, lazerStop, lazerUndoLog, readLazer } from './phoneLazer.ts';
import { findNamed, listChanged, listFolder, readChanges, readLines, searchFiles, sendMedia } from './phoneFiles.ts';
import { fileOf } from './store.ts';
import { readTalk } from './phoneTalk.ts';
import { checkUsage } from './usageCheck.ts';

// 📱 The phone's door (Phase 29b…29d, D-1080). Requests whose Host is this PC's Tailscale name came through `tailscale
// serve` (D-1079) and are handled here, and only here: they never reach the PC page's routes. An allowlist:
//   GET  /                     the phone page (dist/phone.html) · /assets/* its files
//   GET  /sw.js · /manifest.webmanifest · /icon-*.png · /apple-touch-icon.png   the phone app's own files (29c)
//   GET  /phone/api/me         paired or not, and 🔐 its lock
//   POST /phone/api/pair       ask to pair (D-1083) · GET /phone/api/pair?id= its answer (the key comes as a cookie, once)
// Paired devices only (the device key in its cookie), else 401:
//   POST /phone/api/lock/start · /phone/api/lock/finish   🔐 set up or open the lock (30b, server/phoneLock.ts)
//   POST /phone/api/act {seen | cont}                     the buttons on a notification work without it (D-1133)
// … and unlocked, else 423 (D-1132):
//   POST /phone/api/here       you're using the app: the 15 min start over
//   GET  /phone/api/state      what waits, the top of the queue, your 💟 bank (29d) · GET /phone/api/events  the same, live
//   GET  /phone/api/push       the PC's push key + is it on · POST /phone/api/push {sub} or {off} · POST /phone/api/push/test
//   POST /phone/api/act        ⏸ pause · 💟 break · 👁️ seen · 📬 dump · 👻 ghost (29d) · 📝 tasks (30a)
// … and allowed by [May use Claude and see its files] on the PC, else 403 (D-1127, D-1155):
//   GET  /phone/api/session?id= · /phone/api/reply?id=  one session, Claude's whole last reply (30b)
//   GET  /phone/api/sent?id=    💬 your last 20 messages from the phone, read or not (33, server/phoneMessages.ts)
//   GET  /phone/api/talk?id=    💬 what Claude says while it works, and how far your messages got, live (36, server/phoneTalk.ts)
//   POST /phone/api/answer {id, text, messageId} · /phone/api/recap {id}
//   POST /phone/api/permit {id, ask, decision, answers}   🔐 Allow / Deny, ❓ a choice (30c, server/permits.ts)
//   GET  /phone/api/files/list · /text · /media ?root=<session id, or lazer>&path=   📄 its project's files (33c, server/phoneFiles.ts)
//   GET  /phone/api/files/named ?root=&path=<a file name in a reply>   where it is · /changed ?root=   what changed (33d)
//        … /find ?root=&path=<words>   by name (33e) · /diff ?root=&path=   red and green (33f)
//   /phone/api/lazer/*   👽 his chat, live, your words, his cards, ⏹, 🪵 undo (30d, server/phoneLazer.ts)
// Everything else is a 404, whoever asks. Every POST must come from the phone page itself (Origin = https://<host>), as JSON.

export const COOKIE = 'stagent_device';
const CLAUDE_ROUTES = ['/phone/api/session', '/phone/api/reply', '/phone/api/sent', '/phone/api/talk', '/phone/api/answer', '/phone/api/recap', '/phone/api/permit', '/phone/api/schedule'];
const FILES = '/phone/api/files/';
const FILE_ROUTES = ['list', 'text', 'media', 'named', 'changed', 'find', 'diff'].map((what) => FILES + what);
const LAZER = '/phone/api/lazer/';
const LAZER_ROUTES = ['allowed', 'events', 'send', 'permit', 'stop', 'undo-log'].map((what) => LAZER + what);
const YEAR_S = 400 * 86_400; // browsers cap cookies at 400 days; every visit renews it

/** what the phone door needs from the server: the lens view, and "something changed" after an action */
let hooks: { snap: () => Snapshot; changed: () => void; answered: (id: string) => void; sayToLazer: (text: string) => { ok: boolean; message?: string } } | undefined;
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

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function file(res: http.ServerResponse, rel: string, cache: string): void {
  const f = path.join(DIST_DIR, rel);
  if (!f.startsWith(DIST_DIR + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, { error: 'not found' });
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': cache, 'x-content-type-options': 'nosniff' });
  fs.createReadStream(f).pipe(res);
}

function readBody(req: http.IncomingMessage, max = 8_000): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    req.setEncoding('utf8'); // a letter cut in two between chunks stays whole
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
const streams = new Map<http.ServerResponse, Device>();
const claudeStreams = new Map<http.ServerResponse, Device>(); // 👽 his tab (30d) or a session's page (36) is open: needs the PC's switch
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

function openStream(req: http.IncomingMessage, res: http.ServerResponse, device: Device, open: Map<http.ServerResponse, Device>): void {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  open.set(res, device);
  // a real event, not an SSE comment: the app sees it, so a line that died quietly shows as one (D-1106)
  const ping = setInterval(() => res.writableEnded || res.write(`event: ping\ndata: ${Date.now()}\n\n`), PING_MS);
  req.on('close', () => (clearInterval(ping), open.delete(res)));
}

// [Remove] on the PC: that phone's live stream is cut at once (D-1083)
onDeviceRemoved((id) => {
  for (const open of [streams, claudeStreams]) for (const [res, device] of open) if (device.id === id) (open.delete(res), res.end());
});

/** 🔐 15 min without use, or [Reset lock] on the PC: the page is told, and its stream ends */
function closeLocked(): void {
  for (const [res, device] of streams) {
    if (lockState(device) === 'open') continue;
    streams.delete(res);
    res.end('event: locked\ndata: 1\n\n');
  }
  // 👽 also when [May use Claude and see its files] goes off
  for (const [res, device] of claudeStreams) if (lockState(device) !== 'open' || !device.claude) (claudeStreams.delete(res), res.end());
}
setInterval(closeLocked, 10_000).unref();
// a switch or a lock changed on the PC: open pages look again
onDevicesChange(() => (closeLocked(), (lastSent = ''), phoneBroadcast()));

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
  if (req.method === 'GET' && /^\/pdfjs\/(cmaps|standard_fonts|wasm)\/[\w.-]+$/.test(p)) return file(res, p.slice(1), 'public, max-age=86400'); // what the PDF reader loads by itself (33e)
  if (req.method === 'GET' && APP_FILES.has(p)) return file(res, p.slice(1), 'no-cache');

  if (req.method === 'GET' && p === '/phone/api/me') {
    const key = cookieKey(req);
    const d = deviceByKey(key);
    if (!d) return send(res, 200, { paired: false });
    return send(res, 200, { paired: true, name: d.name, lock: lockState(d) }, { 'set-cookie': cookieFor(key!) }); // renewed on every visit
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
  const known = ['/phone/api/state', '/phone/api/events', '/phone/api/push', '/phone/api/push/test', '/phone/api/act', '/phone/api/lock/start', '/phone/api/lock/finish', '/phone/api/here', '/phone/api/usage', ...CLAUDE_ROUTES, ...FILE_ROUTES, ...LAZER_ROUTES];
  if (!known.includes(p)) return send(res, 404, { error: 'not found' });
  if (!d) return send(res, 401, { paired: false });
  if (!hooks) return send(res, 503, { error: 'starting' });

  if (req.method === 'POST' && p === '/phone/api/lock/start') return send(res, 200, startLock(d, host));
  if (req.method === 'POST' && p === '/phone/api/lock/finish') {
    const r = finishLock(d, host, await readBody(req));
    return send(res, r.ok ? 200 : 400, r);
  }
  const body = req.method === 'POST' ? await readBody(req, p === '/phone/api/answer' || p === '/phone/api/permit' || p === '/phone/api/schedule' || p.startsWith(LAZER) ? 150_000 : 8_000) : {};
  const fromNotification = p === '/phone/api/act' && (body.action === 'seen' || body.action === 'cont');
  const lock = lockState(d);
  if (lock !== 'open' && !fromNotification) return send(res, 423, { lock });

  // ---- unlocked ----
  if (req.method === 'POST' && p === '/phone/api/here') return usedNow(d), send(res, 200, { ok: true });
  if (!d.claude && (CLAUDE_ROUTES.includes(p) || FILE_ROUTES.includes(p) || LAZER_ROUTES.includes(p))) return send(res, 403, { allowed: false });
  if (req.method === 'GET' && p === `${LAZER}allowed`) return send(res, 200, { allowed: true });
  if (req.method === 'GET' && p === `${LAZER}events`) {
    openStream(req, res, d, claudeStreams);
    return readLazer(res);
  }
  if (req.method === 'POST' && LAZER_ROUTES.includes(p)) {
    usedNow(d);
    const what = p.slice(LAZER.length);
    const r = what === 'send' ? lazerSayOnce(body, hooks.sayToLazer) : what === 'permit' ? lazerPermit(body) : what === 'stop' ? lazerStop() : what === 'undo-log' ? lazerUndoLog(body) : undefined;
    return r ? send(res, r.ok ? 200 : 400, r) : send(res, 405, { error: 'method' });
  }
  if (FILE_ROUTES.includes(p)) {
    if (req.method !== 'GET') return send(res, 405, { error: 'method' });
    usedNow(d); // you scroll, you skip on, the video plays: that's use
    const root = url.searchParams.get('root') ?? '', wanted = url.searchParams.get('path') ?? '';
    const what = p.slice(FILES.length), snap = hooks.snap();
    if (what === 'media') return sendMedia(req, res, snap, root, wanted);
    const read: Record<string, () => Promise<{ ok: boolean }>> = {
      list: () => listFolder(snap, root, wanted),
      text: () => readLines(snap, root, wanted, Number(url.searchParams.get('from') ?? 1)),
      named: () => findNamed(snap, root, wanted),
      changed: () => listChanged(snap, root, fileOf(root)),
      find: () => searchFiles(snap, root, wanted),
      diff: () => readChanges(snap, root, wanted, fileOf(root)),
    };
    const r = await read[what]();
    return send(res, r.ok ? 200 : 400, r);
  }
  if (CLAUDE_ROUTES.includes(p)) {
    const id = url.searchParams.get('id') ?? '';
    if (req.method === 'GET' && p === '/phone/api/session') {
      const session = await phoneSession(hooks.snap(), id, fileOf(id));
      return session ? send(res, 200, session) : send(res, 404, { error: 'gone' });
    }
    if (req.method === 'GET' && p === '/phone/api/talk') {
      const { snap } = hooks;
      if (!snap().sessions.some((s) => s.id === id && !s.archived)) return send(res, 404, { error: 'gone' });
      openStream(req, res, d, claudeStreams);
      return readTalk(res, id, snap, fileOf);
    }
    if (req.method === 'GET' && p === '/phone/api/reply') {
      const reply = await phoneReply(hooks.snap(), id, fileOf(id));
      return reply === undefined ? send(res, 404, { error: 'gone' }) : send(res, 200, { reply });
    }
    if (req.method === 'GET' && p === '/phone/api/sent') {
      const sent = await phoneSent(hooks.snap(), id, fileOf(id));
      return sent ? send(res, 200, { sent }) : send(res, 404, { error: 'gone' });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    usedNow(d);
    const r = p === '/phone/api/answer' ? await phoneAnswer(hooks.snap(), body, hooks.answered) : p === '/phone/api/permit' ? phonePermit(hooks.snap(), body) : p === '/phone/api/schedule' ? await phoneSchedule(hooks.snap(), body) : phoneRecap(hooks.snap(), String(body.id ?? ''));
    hooks.changed();
    return send(res, r.ok ? 200 : 400, r);
  }

  if (req.method === 'POST' && p === '/phone/api/usage') {
    // ⛽ fresh numbers: no Claude run, no tokens (D-1185). They come with the next view
    usedNow(d);
    const ok = await checkUsage();
    hooks.changed();
    return send(res, ok ? 200 : 502, ok ? { ok } : { ok, message: 'Claude didn’t answer. Try again in a moment.' });
  }
  if (req.method === 'GET' && p === '/phone/api/state') return send(res, 200, phoneView(hooks.snap()));
  if (req.method === 'GET' && p === '/phone/api/events') {
    openStream(req, res, d, streams);
    res.write(`event: view\ndata: ${JSON.stringify(phoneView(hooks.snap()))}\n\n`);
    return;
  }
  if (req.method === 'GET' && p === '/phone/api/push') return send(res, 200, { key: vapidPublicKey(), on: !!d.push, endpoint: d.push?.endpoint });
  if (req.method === 'POST' && p === '/phone/api/push') {
    if (body.off === true) return send(res, 200, { ok: setPush(d.id, undefined) });
    const sub = cleanSub(body.sub);
    if (!sub) return send(res, 400, { error: 'That subscription doesn’t look right.' });
    return send(res, 200, { ok: setPush(d.id, sub) });
  }
  if (req.method === 'POST' && p === '/phone/api/push/test') {
    const test = typeof body.test === 'string' && /^[a-z0-9]{1,32}$/i.test(body.test) ? body.test : undefined;
    const r = await testPush(d.id, test);
    return send(res, r.ok ? 200 : 502, r.ok ? { ok: true } : { ok: false, error: r.error ?? `HTTP ${r.status}` });
  }
  if (req.method === 'POST' && p === '/phone/api/act') {
    usedNow(d);
    const r = phoneAct(hooks.snap(), body);
    hooks.changed();
    return send(res, r.ok ? 200 : 400, r);
  }
  return send(res, 405, { error: 'method' });
}
