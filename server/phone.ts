import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { DIST_DIR } from './paths.ts';
import { deviceByKey, nameFromAgent, pairingStatus, requestPairing } from './devices.ts';
import { deviceName, phoneHost } from './tailscale.ts';

// 📱 The phone's door (Phase 29b, D-1080). Requests whose Host is this PC's Tailscale name came through `tailscale
// serve` (D-1079) and are handled here, and only here: they never reach the PC page's routes. An allowlist:
//   GET  /                 the phone page (dist/phone.html) · GET /assets/* its files
//   GET  /phone/api/me     paired or not
//   POST /phone/api/pair   ask to pair (D-1083) · GET /phone/api/pair?id= its answer (the key comes as a cookie, once)
// Everything else is a 404, whoever asks. Every POST must come from the phone page itself (Origin = https://<host>).
// 29c adds push subscribe, 29d the queue view + the 5 actions: each gets its line here, behind the device key.

export const COOKIE = 'stagent_device';
const YEAR_S = 400 * 86_400; // browsers cap cookies at 400 days; every visit renews it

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

export async function handlePhone(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
  const host = phoneHost()!;
  const p = url.pathname;
  if (req.method === 'POST' && req.headers.origin !== `https://${host}`) return send(res, 403, { error: 'origin' });
  if (req.method === 'POST' && !req.headers['content-type']?.includes('application/json')) return send(res, 415, { error: 'json only' });
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'method' });

  if (req.method === 'GET' && (p === '/' || p === '/phone.html')) return file(res, 'phone.html', 'no-cache');
  if (req.method === 'GET' && /^\/assets\/[\w.-]+$/.test(p)) return file(res, p.slice(1), 'public, max-age=31536000, immutable');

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
  return send(res, 404, { error: 'not found' });
}
