import crypto from 'node:crypto';
import { onDeviceRemoved, setLockKey, type Device } from './devices.ts';

// 📱 🔐 The phone app's lock (Phase 30b, D-1132): fingerprint / face (or the phone's PIN) when the app opens, again after
// 15 min without use. It's a passkey (WebAuthn): the phone keeps a private key behind its own lock and signs our one-time
// number with it; here we only hold the public key. Nothing about your finger or face ever leaves the phone.
// The server holds the lock: while it's closed the phone door gives out no titles and takes no actions (server/phone.ts).

export type LockState = 'setup' | 'locked' | 'open';
export const LOCK_AFTER_MS = 15 * 60_000;
const CHALLENGE_TTL_MS = 3 * 60_000; // a slow PIN is fine

const lastUse = new Map<string, number>(); // device id → when it was last used, unlocked. In memory: a restart locks every phone
const challenges = new Map<string, { value: string; mode: 'setup' | 'unlock'; at: number }>(); // one per device, used once

export function lockState(device: Device, now = Date.now()): LockState {
  if (!device.lock) return 'setup';
  return now - (lastUse.get(device.id) ?? 0) < LOCK_AFTER_MS ? 'open' : 'locked';
}

/** you did something in the app: the 15 min start over. Never opens a closed lock */
export function usedNow(device: Device, now = Date.now()): void {
  if (lockState(device, now) === 'open') lastUse.set(device.id, now);
}

export function closeLock(deviceId: string): void {
  lastUse.delete(deviceId);
  challenges.delete(deviceId);
}
onDeviceRemoved(closeLock);

/** [Reset lock] on the PC: the phone sets up a new one */
export function resetLock(deviceId: string): boolean {
  closeLock(deviceId);
  return setLockKey(deviceId, undefined);
}

/** what the phone needs to ask for your finger: a fresh one-time number, and which key */
export function startLock(device: Device, host: string, now = Date.now()) {
  const value = crypto.randomBytes(32).toString('base64url');
  const mode = device.lock ? 'unlock' : 'setup';
  challenges.set(device.id, { value, mode, at: now });
  return { mode, challenge: value, rpId: host, userId: Buffer.from(device.id).toString('base64url'), name: device.name, credentialId: device.lock?.credentialId };
}

const ALGORITHMS = new Set([-7, -257]); // ES256, RS256: what phones use
const USER_PRESENT = 1, USER_VERIFIED = 4;

/** the phone's answer, checked: our number, our address, a finger / face / PIN, and (unlocking) the right key */
export function finishLock(device: Device, host: string, body: Record<string, unknown>, now = Date.now()): { ok: true } | { ok: false; message: string } {
  const no = (message = 'That didn’t check out. Try again.') => ({ ok: false as const, message });
  const challenge = challenges.get(device.id);
  challenges.delete(device.id);
  const mode = device.lock ? 'unlock' : 'setup';
  if (!challenge || challenge.mode !== mode || now - challenge.at > CHALLENGE_TTL_MS) return no('That took too long. Try again.');
  const bytes = (name: string) => Buffer.from(typeof body[name] === 'string' ? (body[name] as string) : '', 'base64url');
  try {
    const clientData = bytes('clientData'), authenticatorData = bytes('authenticatorData');
    const said = JSON.parse(clientData.toString('utf8'));
    if (said.type !== (mode === 'setup' ? 'webauthn.create' : 'webauthn.get') || said.challenge !== challenge.value || said.origin !== `https://${host}` || said.crossOrigin === true) return no();
    if (authenticatorData.length < 37 || !authenticatorData.subarray(0, 32).equals(crypto.createHash('sha256').update(host).digest())) return no();
    if ((authenticatorData[32] & USER_PRESENT) === 0 || (authenticatorData[32] & USER_VERIFIED) === 0) return no('Your phone didn’t check that it’s you. Try again.');

    if (mode === 'setup') {
      const credentialId = String(body.credentialId ?? ''), publicKey = String(body.publicKey ?? '');
      if (!/^[\w-]{16,1400}$/.test(credentialId) || !ALGORITHMS.has(Number(body.algorithm))) return no();
      crypto.createPublicKey({ key: bytes('publicKey'), format: 'der', type: 'spki' }); // throws when it isn't one
      if (!setLockKey(device.id, { credentialId, publicKey, at: now })) return no();
    } else {
      if (body.credentialId !== device.lock!.credentialId) return no();
      const key = crypto.createPublicKey({ key: Buffer.from(device.lock!.publicKey, 'base64url'), format: 'der', type: 'spki' });
      const signed = Buffer.concat([authenticatorData, crypto.createHash('sha256').update(clientData).digest()]);
      if (!crypto.verify('sha256', signed, key, bytes('signature'))) return no();
    }
  } catch {
    return no();
  }
  lastUse.set(device.id, now);
  return { ok: true };
}
