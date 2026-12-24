import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { Snapshot } from '../shared/types.ts';
import { removeDir, tempDir } from './helpers.ts';

// 📱 🚪 Every way out of the folder we could think of. Throwaway folders only.
const dir = tempDir('files');
process.env.VS_STAGENT_DATA = path.join(dir, 'data');
process.env.CLAUDE_CONFIG_DIR = path.join(dir, 'claude');
const { locate, rootRefused, secretName, holdsPrivateKey } = await import('../server/fileDoor.ts');
const { listFolder, pieceOf, readLines } = await import('../server/phoneFiles.ts');

const project = path.join(dir, 'project');
const write = (file: string, text: string | Buffer = 'x') => {
  const full = path.join(dir, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
};
write('project/src/app.ts', 'first\r\nsecond\nthird\n');
write('project/.env', 'PASSWORD=hunter2');
write('project/.git/config', '[remote]');
write('project-two/other.ts');
write('outside.txt');
write('data/devices.json');
write('data/lazer/note.md');
write('claude/sessions/12.json');
write('claude/skills/helper/SKILL.md');
after(() => removeDir(dir));

const refusalOf = async (wanted: string, root = project) => {
  const found = await locate(root, wanted);
  return 'refused' in found ? found.refused : 'open';
};
const snap = { sessions: [{ id: 'fox', cwd: project }, { id: 'old', cwd: project, archived: { at: 1 } }, { id: 'blank', cwd: '' }, { id: 'home', cwd: os.homedir() }] } as unknown as Snapshot;

test('inside the folder it opens, however it’s spelled', async () => {
  for (const wanted of ['', 'src', 'src/app.ts', 'src\\app.ts', '/src//app.ts', './src/./app.ts', 'SRC/APP.TS']) assert.equal(await refusalOf(wanted), 'open', wanted);
});

test('no way up or out', async () => {
  for (const wanted of ['..', '../outside.txt', 'src/../../outside.txt', '..\\outside.txt', 'src/..', '../project-two/other.ts']) assert.equal(await refusalOf(wanted), 'outside', wanted);
  const elsewhere = path.join(dir, 'outside.txt');
  for (const wanted of [elsewhere, `\\\\?\\${elsewhere}`, `file:///${elsewhere}`, '\\\\localhost\\c$\\Windows\\win.ini', 'C:', 'C:outside.txt', 'CON', 'nul.txt', 'COM1', 'src/app.ts:stream', 'src/app.ts::$DATA', 'src/app.ts.', 'src/app.ts ', 'src/app.ts\0.png', 'src/*', 'x'.repeat(3_000), 'nope.ts']) assert.notEqual(await refusalOf(wanted), 'open', wanted);
});

test('a link out of the folder stays shut, one inside works', async () => {
  fs.symlinkSync(path.join(dir, 'project-two'), path.join(project, 'way-out'), 'junction');
  fs.symlinkSync(path.join(project, 'src'), path.join(project, 'way-in'), 'junction');
  fs.symlinkSync(path.join(project, '.git'), path.join(project, 'innocent'), 'junction');
  assert.equal(await refusalOf('way-out'), 'outside');
  assert.equal(await refusalOf('way-out/other.ts'), 'outside');
  assert.equal(await refusalOf('way-in/app.ts'), 'open');
  assert.equal(await refusalOf('innocent/config'), 'secret');
  const list = await listFolder(snap, 'fox', '');
  assert.ok(list.ok);
  assert.deepEqual(list.entries.map(({ name, shut }) => `${name} ${shut ?? 'open'}`).sort(), ['.env secret', '.git secret', 'innocent secret', 'src open', 'way-in open', 'way-out outside']);
});

test('secrets: the name, never the content', async () => {
  for (const wanted of ['.env', '.ENV', '.git/config', '.env::$DATA', '.env ']) assert.notEqual(await refusalOf(wanted), 'open', wanted);
  assert.equal(await refusalOf('.env'), 'secret');
  // Windows’ short name for the same file, where the drive has them
  const short = execFileSync('cmd.exe', ['/d', '/c', 'for %I in (.env) do @echo %~snxI'], { cwd: project, encoding: 'utf8', windowsHide: true }).trim();
  assert.equal(await refusalOf(short), 'secret', short);

  const shut = ['.env', '.env.local', '.env.production', 'prod.env', '.env.bak', '.env~', '.env.swp', 'server.key', 'server.key.old', 'cert.PEM', 'login.pfx', 'id_rsa', 'id_ed25519', 'id_ed25519_work', '.npmrc', '.netrc', '.git-credentials', '.credentials.json', 'credentials', 'client_secret_12.json', 'secrets.yaml', 'aws-credentials.csv', 'passwords.txt', 'passwords - Copy.txt', 'passwords (1).txt', 'token.json', 'api_key.txt', 'service-account.json', 'prod.tfvars', 'vault.kdbx', '.ssh', '.aws', 'settings.local.json'];
  for (const name of shut) assert.ok(secretName(name), name);
  const open = ['.env.example', '.env.sample', 'env.ts', 'environment.ts', 'id_rsa.pub', 'password-input.tsx', 'token.ts', 'tokens.css', 'tokenizer.json', 'secretary.md', 'keyboard.ts', 'key.ts', 'monkey.txt', 'package.json', 'README.md', '.gitignore', '.github', 'settings.json', 'docker-compose.yml', 'LICENSE'];
  for (const name of open) assert.ok(!secretName(name), name);

  write('project/readme.txt', `see below\n-----BEGIN OPENSSH ${'PRIVATE'} KEY-----\nabc`);
  assert.ok(holdsPrivateKey(fs.readFileSync(path.join(project, 'readme.txt'), 'utf8')));
  const read = await readLines(snap, 'fox', 'readme.txt', 1);
  assert.ok(!read.ok && read.why === 'secret');
});

test('VS-Stagent’s own data and Claude’s logins stay shut, whatever folder a session is in; 👽 Lazer’s is open', async () => {
  assert.equal(await refusalOf('data/devices.json', dir), 'secret');
  assert.equal(await refusalOf('devices.json', path.join(dir, 'data')), 'secret');
  assert.equal(await refusalOf('claude/sessions/12.json', dir), 'secret');
  assert.equal(await refusalOf('claude/skills/helper/SKILL.md', dir), 'open');
  assert.ok((await readLines(snap, 'lazer', 'note.md', 1)).ok);
  assert.ok(!(await readLines(snap, 'lazer', '../devices.json', 1)).ok);
});

test('only a session in your list, and never one open in your whole user folder or drive', async () => {
  for (const root of ['old', 'blank', 'home', 'nope', '', project]) assert.equal((await listFolder(snap, root, '')).ok, false, root);
  for (const root of ['', 'project', os.homedir(), path.dirname(os.homedir()), path.parse(os.homedir()).root, path.join(os.homedir(), '.ssh')]) assert.ok(rootRefused(root), root);
  assert.ok(!rootRefused(project));
});

test('lines: 500 at a time, long ones cut, other files said to be what they are', async () => {
  const first = await readLines(snap, 'fox', 'src/app.ts', 1);
  assert.ok(first.ok);
  assert.deepEqual(first.lines, ['first', 'second', 'third']);
  write('project/long.txt', Array.from({ length: 1_200 }, (_, index) => (index === 700 ? 'y'.repeat(9_000) : `line ${index + 1}`)).join('\n'));
  const second = await readLines(snap, 'fox', 'long.txt', 501);
  assert.ok(second.ok);
  assert.deepEqual([second.from, second.total, second.lines.length, second.lines[0], second.cut], [501, 1_200, 500, 'line 501', [701]]);
  const past = await readLines(snap, 'fox', 'long.txt', 5_000);
  assert.ok(past.ok && !past.lines.length);
  write('project/wide.txt', Buffer.from('\ufeffchào', 'utf16le'));
  const wide = await readLines(snap, 'fox', 'wide.txt', 1);
  assert.deepEqual(wide.ok && wide.lines, ['chào']);
  write('project/empty.txt', '');
  assert.ok((await readLines(snap, 'fox', 'empty.txt', 1)).ok);
  write('project/program.exe', Buffer.from([77, 90, 0, 0]));
  write('project/huge.log', Buffer.alloc(10_000_001, 97));
  for (const [file, why] of [['program.exe', 'not-text'], ['huge.log', 'too-big'], ['src', 'folder'], ['nope', 'gone']]) {
    const read = await readLines(snap, 'fox', file, 1);
    assert.equal(!read.ok && read.why, why, file);
  }
});

test('pieces of a video', () => {
  assert.deepEqual(pieceOf('bytes=0-', 10), { start: 0, end: 9 });
  assert.deepEqual(pieceOf('bytes=4-6', 10), { start: 4, end: 6 });
  assert.deepEqual(pieceOf('bytes=-3', 10), { start: 7, end: 9 });
  assert.deepEqual(pieceOf('bytes=0-', 5_000_000), { start: 0, end: 1_999_999 });
  for (const range of ['bytes=10-', 'bytes=6-4', 'bytes=-', 'bytes=-0', 'bytes=0-1,4-5', 'lines=0-1', 'bytes=a-b']) assert.equal(pieceOf(range, 10), undefined, range);
  assert.equal(pieceOf('bytes=0-', 0), undefined);
});
