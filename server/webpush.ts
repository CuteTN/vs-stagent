import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.ts';
import { writeFileSafely } from './safeFile.ts';

// 📱 Web Push on node:crypto (Phase 29c, D-1064, D-1079): no package. Two standards, both small:
// - VAPID (RFC 8292): the PC signs a short token with its own key pair, so the push service (Apple's, Google's) knows
//   the pushes come from the server the phone subscribed to. The key pair is made once and kept in vapid.json.
// - Message encryption (RFC 8291, aes128gcm): the text is encrypted for that one phone, with the keys its browser gave
//   when it subscribed; Apple / Google carry it but can't read it.
// The push itself goes PC → push service → phone over the plain internet (not through Tailscale): the phone's
// Tailscale can be off and the buzz still comes.

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const FILE = path.join(DATA_DIR, 'vapid.json');
// who runs this server, for the push service's eyes only: a neutral placeholder, never a real address
const CONTACT = 'mailto:vs-stagent@example.com';
// where a subscription may point: the browsers' own push services, nothing else (the server POSTs there)
// 🧪 VS_STAGENT_FAKE_PUSH=http://127.0.0.1:<port>: tests point pushes at a stand-in push service on this PC instead
const FAKE_PUSH = process.env.VS_STAGENT_FAKE_PUSH;
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];

const b64u = (b: Buffer) => b.toString('base64url');
const unb64u = (s: string) => Buffer.from(s, 'base64url');

let keys: { publicKey: string; privateKey: crypto.KeyObject } | undefined;

function vapid(): { publicKey: string; privateKey: crypto.KeyObject } {
  if (keys) return keys;
  let jwk: crypto.JsonWebKey | undefined;
  try {
    jwk = JSON.parse(fs.readFileSync(FILE, 'utf8')).privateJwk;
  } catch {
    /* first run */
  }
  if (!jwk?.d) {
    jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
    fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileSafely(FILE, JSON.stringify({ privateJwk: jwk }), 0o600);
  }
  const publicKey = b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x!), unb64u(jwk.y!)]));
  keys = { publicKey, privateKey: crypto.createPrivateKey({ key: jwk, format: 'jwk' }) };
  return keys;
}

/** the PC's public key, for the phone's `pushManager.subscribe({ applicationServerKey })` */
export const vapidPublicKey = () => vapid().publicKey;

/** may we POST to this endpoint? https + a known push service */
export function pushEndpointOk(endpoint: unknown): boolean {
  try {
    const u = new URL(String(endpoint));
    if (FAKE_PUSH && u.origin === new URL(FAKE_PUSH).origin) return true;
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

/** a clean subscription from what the phone sent, or undefined */
export function cleanSub(x: unknown): PushSub | undefined {
  const s = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  if (!s || !pushEndpointOk(s.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return undefined;
  if (unb64u(s.keys.p256dh).length !== 65 || unb64u(s.keys.auth).length !== 16) return undefined;
  return { endpoint: String(s.endpoint), keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

const jwts = new Map<string, { token: string; exp: number }>();

/** the VAPID token for one push service (reused for an hour) */
function vapidToken(aud: string, now = Date.now()): string {
  const hit = jwts.get(aud);
  if (hit && hit.exp - now > 60 * 60_000) return hit.token;
  const exp = now + 12 * 60 * 60_000; // the spec allows up to 24 h
  const head = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(Buffer.from(JSON.stringify({ aud, exp: Math.floor(exp / 1000), sub: CONTACT })));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: vapid().privateKey, dsaEncoding: 'ieee-p1363' });
  const token = `${head}.${body}.${b64u(sig)}`;
  jwts.set(aud, { token, exp });
  return token;
}

const hmac = (key: Buffer, data: Buffer) => crypto.createHmac('sha256', key).update(data).digest();

/** RFC 8291: encrypt `plain` for one subscription. `as` (our one-time key) and `salt` are only given by the tests */
export function encryptPush(sub: PushSub, plain: Buffer, test?: { asPrivate: Buffer; salt: Buffer }): Buffer {
  const uaPublic = unb64u(sub.keys.p256dh);
  const authSecret = unb64u(sub.keys.auth);
  const ecdh = crypto.createECDH('prime256v1');
  if (test) ecdh.setPrivateKey(test.asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const salt = test?.salt ?? crypto.randomBytes(16);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([plain, Buffer.from([2])])), c.final(), c.getAuthTag()]); // 2 = the last (only) record
  const head = Buffer.alloc(21);
  salt.copy(head, 0);
  head.writeUInt32BE(4096, 16); // record size
  head[20] = asPublic.length;
  return Buffer.concat([head, asPublic, body]);
}

export interface PushResult {
  ok: boolean;
  status: number;
  gone: boolean; // the phone unsubscribed or the browser dropped it: forget this subscription
  error?: string;
}

/** send one push. `topic` lets the push service replace an older one for the same item that hasn't arrived yet */
export async function sendPush(sub: PushSub, payload: object, opts: { ttlS?: number; urgency?: 'normal' | 'high'; topic?: string } = {}): Promise<PushResult> {
  if (!pushEndpointOk(sub.endpoint)) return { ok: false, status: 0, gone: true, error: 'not a push service' };
  const plain = Buffer.from(JSON.stringify(payload));
  if (plain.length > 3000) return { ok: false, status: 0, gone: false, error: 'too long' };
  const headers: Record<string, string> = {
    authorization: `vapid t=${vapidToken(new URL(sub.endpoint).origin)}, k=${vapidPublicKey()}`,
    'content-encoding': 'aes128gcm',
    'content-type': 'application/octet-stream',
    ttl: String(opts.ttlS ?? 86_400),
    urgency: opts.urgency ?? 'high',
  };
  if (opts.topic) headers.topic = crypto.createHash('sha256').update(opts.topic).digest('base64url').slice(0, 32);
  try {
    const r = await fetch(sub.endpoint, { method: 'POST', headers, body: new Uint8Array(encryptPush(sub, plain)), signal: AbortSignal.timeout(15_000) });
    const ok = r.status >= 200 && r.status < 300;
    const error = ok ? undefined : (await r.text().catch(() => '')).slice(0, 200) || `HTTP ${r.status}`;
    return { ok, status: r.status, gone: r.status === 404 || r.status === 410, error };
  } catch (e) {
    return { ok: false, status: 0, gone: false, error: (e as Error).message };
  }
}
