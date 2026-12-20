import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { removeDir, tempDir } from './helpers.ts';
import { SoftPasskey } from './softPasskey.ts';

const dataDir = (process.env.VS_STAGENT_DATA = tempDir('lock'));
after(() => removeDir(dataDir));
const { requestPairing, answerPairing, pairingStatus, deviceByKey } = await import('../server/devices.ts');
const { startLock, finishLock, lockState, usedNow, resetLock, LOCK_AFTER_MS } = await import('../server/phoneLock.ts');

// 🔐 The phone app's lock, with a passkey made of plain node:crypto
const HOST = 'pc.example.ts.net';
const MINUTE = 60_000;
const start = Date.now();

function newPhone(name: string) {
  const asked = requestPairing(name);
  assert.ok(asked.ok);
  answerPairing(true);
  return deviceByKey(pairingStatus(asked.id).key)!;
}
const phone = newPhone('Phone');
const finger = new SoftPasskey(HOST);

test('a new phone must set it up; then it opens, and closes after 15 min without use', () => {
  assert.equal(lockState(phone, start), 'setup');
  assert.deepEqual(finishLock(phone, HOST, finger.answer(startLock(phone, HOST, start)), start), { ok: true });
  assert.equal(lockState(phone, start + 14 * MINUTE), 'open');
  usedNow(phone, start + 14 * MINUTE);
  assert.equal(lockState(phone, start + 28 * MINUTE), 'open'); // used: the time started over
  assert.equal(lockState(phone, start + 14 * MINUTE + LOCK_AFTER_MS), 'locked');
  usedNow(phone, start + 60 * MINUTE); // a touch never opens it
  assert.equal(lockState(phone, start + 60 * MINUTE), 'locked');
});

test('only the right finger, our number, our address, checked by the phone, once', () => {
  const now = start + 2 * 60 * MINUTE;
  const refused = (body: object, at = now) => {
    assert.equal(finishLock(phone, HOST, body as Record<string, unknown>, at).ok, false);
    assert.equal(lockState(phone, at), 'locked');
  };
  const ask = () => startLock(phone, HOST, now);
  refused({});
  ask(), refused({ credentialId: 5, clientData: 'x', signature: null });
  refused(new SoftPasskey(HOST, finger.credentialId).answer(ask())); // another key under the same name
  refused(finger.answer({ ...ask(), challenge: 'AAAA' }));
  refused(finger.answer(ask(), { origin: 'https://evil.example' }));
  refused(finger.answer(ask(), { rpId: 'evil.example' }));
  refused(finger.answer(ask(), { verified: false })); // touched, but not checked who
  refused(finger.answer(ask()), now + 10 * MINUTE); // too late
  refused(finger.answer({ ...ask(), mode: 'setup' })); // a new key can't replace the one that's there

  const good = finger.answer(ask());
  assert.equal(finishLock(phone, HOST, good, now).ok, true);
  assert.equal(lockState(phone, now), 'open');
  refused(good, now + 20 * MINUTE); // the same answer again
});

test('one phone’s lock says nothing about another’s; [Reset lock] starts over', () => {
  const now = start + 5 * 60 * MINUTE;
  const other = newPhone('Other');
  assert.equal(finishLock(phone, HOST, finger.answer(startLock(phone, HOST, now)), now).ok, true);
  assert.equal(lockState(other, now), 'setup');
  resetLock(phone.id);
  assert.equal(lockState(phone, now), 'setup');
});
