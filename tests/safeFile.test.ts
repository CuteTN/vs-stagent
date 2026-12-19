import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { removeDir, tempDir } from './helpers.ts';

const dataDir = (process.env.VS_STAGENT_DATA = tempDir('safe-file'));
const { BACKUP_DIR, STATE_FILE, backupIfDue, backupsToDrop, listBackups, readState, setAsideCopies, writeFileSafely } = await import('../server/safeFile.ts');

const HOUR = 3600_000;
const same = (disk: any) => disk;

beforeEach(() => {
  removeDir(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
});
after(() => removeDir(dataDir));

test('a write replaces the file whole and leaves no temp file', () => {
  writeFileSafely(STATE_FILE, '{"n":1}');
  writeFileSafely(STATE_FILE, '{"n":2}');
  assert.equal(fs.readFileSync(STATE_FILE, 'utf8'), '{"n":2}');
  assert.deepEqual(fs.readdirSync(dataDir), ['state.json']);
});

test('a new install: nothing to read, nothing to report', () => {
  assert.deepEqual(readState(same), {});
});

for (const [name, text] of [['cut in half', '{"tasks":{"a":'], ['empty', ''], ['zeros', '\0\0\0\0'], ['not an object', 'null']] as const) {
  test(`a broken state.json (${name}) is kept, and the newest copy that reads is used`, () => {
    fs.mkdirSync(BACKUP_DIR);
    fs.writeFileSync(path.join(BACKUP_DIR, 'state-2026-01-01T08-00-00.json'), '{"n":"old"}');
    fs.writeFileSync(path.join(BACKUP_DIR, 'state-2026-01-02T08-00-00.json'), '{"n":"good"}');
    fs.writeFileSync(path.join(BACKUP_DIR, 'state-2026-01-03T08-00-00.json'), '{"n":');
    fs.writeFileSync(STATE_FILE, text);
    const { state, recovered } = readState(same);
    assert.deepEqual(state, { n: 'good' });
    assert.equal(recovered?.backupAt, Date.UTC(2026, 0, 2, 8));
    assert.equal(fs.readFileSync(recovered!.brokenFile!, 'utf8'), text);
  });
}

test('a broken state.json without a copy: starts empty, and says so', () => {
  fs.writeFileSync(STATE_FILE, '{');
  const { state, recovered } = readState(same);
  assert.equal(state, undefined);
  assert.ok(recovered?.brokenFile && !recovered.backupAt);
});

test('a missing state.json comes back from its copy', () => {
  writeFileSafely(STATE_FILE, '{"n":1}');
  backupIfDue();
  fs.unlinkSync(STATE_FILE);
  const { state, recovered } = readState(same);
  assert.deepEqual(state, { n: 1 });
  assert.equal(recovered?.brokenFile, undefined);
});

test('a bug of ours while reading never touches a good file', () => {
  fs.writeFileSync(STATE_FILE, '{"n":1}');
  assert.throws(() => readState(() => { throw new Error('our bug'); }), /our bug/);
  assert.equal(fs.readFileSync(STATE_FILE, 'utf8'), '{"n":1}');
});

test('a byte-order mark from an editor is fine', () => {
  fs.writeFileSync(STATE_FILE, '\uFEFF{"n":1}');
  assert.deepEqual(readState(same), { state: { n: 1 } });
});

test('at most one copy an hour, also when the clock was set back', () => {
  const now = Date.UTC(2026, 5, 1, 12);
  writeFileSafely(STATE_FILE, '{}');
  backupIfDue(now);
  backupIfDue(now + HOUR / 2);
  backupIfDue(now + HOUR);
  assert.equal(listBackups().length, 2);
  backupIfDue(now - 5 * HOUR);
  backupIfDue(now - 5 * HOUR + 1000);
  assert.equal(listBackups().length, 3);
});

test('keeps the newest 6 + the last one of each of 7 days', () => {
  const newest = new Date(2026, 5, 20, 18).getTime();
  const hourly = Array.from({ length: 24 * 20 }, (_, i) => ({ file: String(i), at: newest - i * HOUR }));
  const dropped = new Set(backupsToDrop(hourly));
  const kept = hourly.filter((b) => !dropped.has(b));
  assert.deepEqual(kept.slice(0, 6), hourly.slice(0, 6));
  assert.equal(kept.length, 6 + 6); // today's last one is among the newest 6
  assert.equal(new Set(kept.map((b) => new Date(b.at).toDateString())).size, 7);
});

test('🧨 Clear data gets every copy, and a save meanwhile starts a new folder', () => {
  writeFileSafely(STATE_FILE, '{"secret":1}');
  backupIfDue();
  fs.writeFileSync(path.join(dataDir, 'state-broken-x.json'), '{');
  const copies = setAsideCopies();
  assert.equal(copies.length, 2);
  assert.ok(copies.every((file) => fs.existsSync(file)));
  assert.equal(listBackups().length, 0);
});
