import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.ts';
import { writeFileSafely } from './safeFile.ts';
import type { PushSub } from './webpush.ts';

// 📱 Your devices + pairing (Phase 29b, D-1070, D-1083). A new device always needs your OK on the PC:
// 1. the phone asks (POST /phone/api/pair) → it gets a short code to show, like "🦊 47", and a secret request id
// 2. the PC shows "📱 A new device wants in · 🦊 47 · <its name> · [Approve] [Deny]": same code on both = it's you.
//    The code is for your eyes; your click is the lock
// 3. approved: the phone's next look (GET /phone/api/pair) gets a long random device key, once, in a Secure, HttpOnly,
//    SameSite=Strict cookie. Only the key's hash is kept here
// One request at a time: a second one while another waits cancels both (someone else may be trying). A request is gone
// after 2 min, and only 6 can be made in 10 min. [Remove] forgets a device: its key stops working at once.

export interface Device {
  id: string;
  name: string;
  keyHash: string; // sha256 of the key, hex: the key itself is never stored
  addedAt: number;
  lastSeenAt?: number;
  push?: PushSub & { at: number }; // 🔔 its Web Push subscription (Phase 29c): where its notifications go
  claude?: boolean; // 💬 [May use Claude and see its files], off at first (D-1127)
  lock?: { credentialId: string; publicKey: string; at: number }; // 🔐 its passkey: the public half only (D-1132)
}

export type PairStatus = 'waiting' | 'approved' | 'denied' | 'expired' | 'cancelled' | 'collected';
interface PairRequest {
  id: string; // secret: only the phone that asked knows it
  code: string; // "🦊 47": for comparing by eye, not a secret
  name: string;
  at: number;
  status: PairStatus;
  key?: string; // set on approve, handed out once, then dropped
  deviceId?: string;
}

export const PAIR_TTL_MS = 2 * 60_000;
const RATE_WINDOW_MS = 10 * 60_000, RATE_MAX = 6;
const CODE_ANIMALS = ['🦊', '🐸', '🦉', '🐙', '🦀', '🐢', '🦔', '🐝', '🦜', '🐳', '🦒', '🐼'];
const FILE = path.join(DATA_DIR, 'devices.json');

let devices: Device[] = load();
let requests: PairRequest[] = [];
let asked: number[] = []; // when pairing requests were made (rate limit)
const listeners: (() => void)[] = [];

function load(): Device[] {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(d.devices) ? d.devices : [];
  } catch {
    return [];
  }
}

function save(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileSafely(FILE, JSON.stringify({ devices }));
  } catch (e) {
    console.error('📱 devices.json not saved:', e);
  }
}

const changed = () => {
  for (const fn of listeners) {
    try {
      fn();
    } catch (e) {
      console.error('📱 a devices listener failed:', e);
    }
  }
};
export const onDevicesChange = (fn: () => void) => listeners.push(fn);

const token = (bytes: number) => crypto.randomBytes(bytes).toString('base64url');
export const hashKey = (key: string) => crypto.createHash('sha256').update(key).digest('hex');

/** requests past their 2 min stop waiting */
function expire(now: number): void {
  let any = false;
  for (const r of requests) if (r.status === 'waiting' && now - r.at > PAIR_TTL_MS) (r.status = 'expired'), (any = true);
  requests = requests.filter((r) => now - r.at < 10 * 60_000); // forget old ones entirely
  if (any) changed();
}

/** a phone asks to pair */
export function requestPairing(name: string, now = Date.now()): { ok: true; id: string; code: string } | { ok: false; status: number; message: string } {
  expire(now);
  asked = asked.filter((t) => now - t < RATE_WINDOW_MS);
  if (asked.length >= RATE_MAX) return { ok: false, status: 429, message: 'Too many tries. Wait a few minutes, then try again.' };
  asked.push(now);
  const other = requests.find((r) => r.status === 'waiting');
  if (other) {
    other.status = 'cancelled';
    changed();
    return { ok: false, status: 409, message: 'Two devices asked at the same time, so both were stopped. Try again.' };
  }
  const code = `${CODE_ANIMALS[crypto.randomInt(CODE_ANIMALS.length)]} ${String(crypto.randomInt(10, 100))}`;
  const r: PairRequest = { id: token(24), code, name: name.slice(0, 60) || 'A new device', at: now, status: 'waiting' };
  requests.push(r);
  changed();
  return { ok: true, id: r.id, code: r.code };
}

/** the phone looks again: its status, and the key once if you approved */
export function pairingStatus(id: string, now = Date.now()): { status: PairStatus | 'unknown'; key?: string; name?: string } {
  expire(now);
  const r = requests.find((x) => x.id === id);
  if (!r) return { status: 'unknown' };
  if (r.status === 'approved' && r.key) {
    const key = r.key;
    delete r.key; // once only
    r.status = 'collected';
    return { status: 'approved', key, name: r.name };
  }
  return { status: r.status === 'collected' ? 'unknown' : r.status };
}

/** the PC side: the one request waiting for your OK, if any (never its secret id) */
export function waitingRequest(now = Date.now()): { code: string; name: string; expiresInS: number; at: number } | undefined {
  expire(now);
  const r = requests.find((x) => x.status === 'waiting');
  return r && { code: r.code, name: r.name, at: r.at, expiresInS: Math.max(0, Math.round((r.at + PAIR_TTL_MS - now) / 1000)) };
}

/** [Approve] / [Deny] on the PC: always the one waiting request (the PC never sees its id) */
export function answerPairing(approve: boolean, now = Date.now()): boolean {
  expire(now);
  const r = requests.find((x) => x.status === 'waiting');
  if (!r) return false;
  if (approve) {
    const key = token(32);
    const d: Device = { id: token(9), name: r.name, keyHash: hashKey(key), addedAt: now };
    devices.push(d);
    save();
    Object.assign(r, { status: 'approved', key, deviceId: d.id });
  } else r.status = 'denied';
  changed();
  return true;
}

/** a request's key → the device, or nothing. Updates "last seen" (saved at most once a minute) */
export function deviceByKey(key: string | undefined, now = Date.now()): Device | undefined {
  if (!key || key.length < 20) return undefined;
  const h = hashKey(key);
  const d = devices.find((x) => crypto.timingSafeEqual(Buffer.from(x.keyHash), Buffer.from(h)));
  if (d && now - (d.lastSeenAt ?? 0) > 60_000) (d.lastSeenAt = now), save();
  return d;
}

/** [Remove]: its key stops working now. (29c: its push subscription goes too; 29d: its live stream is cut) */
export function removeDevice(id: string): boolean {
  const n = devices.length;
  devices = devices.filter((d) => d.id !== id);
  if (devices.length === n) return false;
  save();
  for (const fn of removeHooks) fn(id);
  changed();
  return true;
}
const removeHooks: ((id: string) => void)[] = [];
export const onDeviceRemoved = (fn: (id: string) => void) => removeHooks.push(fn);

/** 🔔 a device switched notifications on (a subscription) or off (undefined). Another device's same subscription moves here */
export function setPush(id: string, sub: PushSub | undefined, now = Date.now()): boolean {
  const d = devices.find((x) => x.id === id);
  if (!d) return false;
  if (sub) for (const o of devices) if (o !== d && o.push?.endpoint === sub.endpoint) delete o.push;
  if (sub) d.push = { ...sub, at: now };
  else delete d.push;
  save();
  changed();
  return true;
}

/** 💬 [May use Claude and see its files] on the PC */
export function setClaude(id: string, on: boolean): boolean {
  return update(id, (d) => void (d.claude = on || undefined));
}
/** 📱 is there a phone that may answer Claude at all? (the PermissionRequest hook only waits for one, D-1125) */
export const phoneMayAnswer = (): boolean => devices.some((d) => d.claude && d.lock);
/** 🔐 its lock's key, or undefined = set it up again (server/phoneLock.ts) */
export function setLockKey(id: string, lock: Device['lock']): boolean {
  return update(id, (d) => void (d.lock = lock));
}
function update(id: string, change: (device: Device) => void): boolean {
  const device = devices.find((x) => x.id === id);
  if (!device) return false;
  change(device);
  save();
  changed();
  return true;
}

/** the devices that get notifications */
export const pushDevices = (): (Device & { push: PushSub })[] => devices.filter((d): d is Device & { push: PushSub & { at: number } } => !!d.push);

/** for the ⚙ 📱 Devices list (no hashes, no push keys) */
export function devicesView(): { id: string; name: string; addedAt: number; lastSeenAt?: number; notifications: boolean; claude: boolean; locked: boolean }[] {
  return devices.map(({ id, name, addedAt, lastSeenAt, push, claude, lock }) => ({ id, name, addedAt, lastSeenAt, notifications: !!push, claude: !!claude, locked: !!lock }));
}

/** a short name from the browser when Tailscale doesn't say (iPhone / Android phone / …) */
export function nameFromAgent(ua: string | undefined): string {
  const u = ua ?? '';
  if (/iPhone/.test(u)) return 'iPhone';
  if (/iPad/.test(u)) return 'iPad';
  if (/Android/.test(u)) return /Mobile/.test(u) ? 'Android phone' : 'Android tablet';
  if (/Windows/.test(u)) return 'Windows PC';
  if (/Mac OS X/.test(u)) return 'Mac';
  return 'A new device';
}

/** for tests: forget everything in memory and on disk */
export function resetDevices(): void {
  devices = [];
  requests = [];
  asked = [];
  save();
}
