import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openBrowser, skipPages, type Browser } from './browser.ts';
import { standInSession } from './claudeStandIn.ts';
import { QUIET_STATE, TestServer, until } from './helpers.ts';
import { standInLazer } from './lazerStandIn.ts';
import { SoftPasskey } from './softPasskey.ts';

// 📱 The phone app on a pretend Tailscale name, with one device already paired.
const HOST = 'pc.example.ts.net';
const KEY = 'test-device-key-0123456789';
const COOKIE = `stagent_device=${KEY}`;
const FOX = 'aaaaaaaa-0000-4000-8000-000000000001', OWL = 'aaaaaaaa-0000-4000-8000-000000000002';
const FILE_ROUTES = ['list', 'text', 'media', 'named', 'changed', 'find', 'diff'].map((what) => `/phone/api/files/${what}?root=${FOX}&path=notes.md`);
const FAR = Date.now() + 86_400_000;
const server = new TestServer(
  // OWL already has a current recap; FOX has none. Moma is off: no test starts a Claude run
  { ...QUIET_STATE, sessions: { [OWL]: { recap: { lines: ['Tests pass', 'The page is live'], needsFromYou: 'Pick a colour', doneness: 'done', at: 1 }, recapOf: FAR } } },
  { VS_STAGENT_PHONE_HOST: HOST },
);
const FULL_REPLY = `All **done**. ${'More words. '.repeat(500)}\n\n| File | Lines |\n|---|---|\n| a.ts | 3 |\n\nThe very end.`;

const ask = (route: string, body?: object, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: server.port, path: route, method: body ? 'POST' : 'GET', headers: { host: HOST, origin: `https://${HOST}`, cookie: COOKIE, ...(body ? { 'content-type': 'application/json' } : {}), ...headers } },
      (res) => {
        let text = '';
        res.setEncoding('utf8'); // a letter cut in two between chunks stays whole
        res.on('data', (chunk) => (text += chunk)).on('end', () => resolve({ status: res.statusCode!, body: text.startsWith('{') ? JSON.parse(text) : text }));
      },
    );
    req.on('error', reject).end(body && JSON.stringify(body));
  });
const fetchRaw = (route: string, range?: string) =>
  new Promise<{ status: number; headers: http.IncomingHttpHeaders; bytes: number }>((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port: server.port, path: route, headers: { host: HOST, cookie: COOKIE, ...(range ? { range } : {}) } }, (res) => {
        let bytes = 0;
        res.on('data', (chunk) => (bytes += chunk.length)).on('end', () => resolve({ status: res.statusCode!, headers: res.headers, bytes }));
      })
      .on('error', reject);
  });
const act = async (body: object) => (await ask('/phone/api/act', body)).body;
const taskOf = async (title: string) => (await ask('/phone/api/state')).body.tasks.find((t: any) => t.title === title);

const finger = new SoftPasskey(HOST);
const openLock = async (passkey = finger) => (await ask('/phone/api/lock/finish', passkey.answer((await ask('/phone/api/lock/start', {})).body))).body;
const pcPage = (route: string, body: object) => server.post(route, body, { origin: server.url }); // the ⚙ page: a browser's Origin

/** what `tailscale serve` does: https under the PC's private name. The certificate is made up for this run */
function throwawayCertificate(): Buffer {
  const script = `$rsa = [Security.Cryptography.RSA]::Create(2048)
    $request = New-Object Security.Cryptography.X509Certificates.CertificateRequest('CN=${HOST}', $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $certificate = $request.CreateSelfSigned([DateTimeOffset]::Now.AddDays(-1), [DateTimeOffset]::Now.AddDays(1))
    [Convert]::ToBase64String($certificate.Export('Pfx', 'test'))`;
  return Buffer.from(execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true }), 'base64');
}
let gateway: https.Server | undefined;
let lazerLines: (() => void)[] = []; // cuts each open line of his chat: it stays open, but nothing comes through any more
async function openGateway(): Promise<number> {
  gateway = https.createServer({ pfx: throwawayCertificate(), passphrase: 'test' }, (req, res) => {
    const onward = http.request({ host: '127.0.0.1', port: server.port, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode!, answer.headers);
      answer.pipe(res);
      if (req.url === '/phone/api/lazer/events') lazerLines.push(() => (answer.unpipe(res), answer.resume()));
    });
    onward.on('error', () => res.destroy());
    res.on('close', () => onward.destroy());
    req.pipe(onward);
  });
  await new Promise<void>((resolve) => gateway!.listen(0, '127.0.0.1', resolve));
  return (gateway.address() as AddressInfo).port;
}
let fox: Awaited<ReturnType<typeof standInSession>>, owl: typeof fox;
let lazer: ReturnType<typeof standInLazer>;
let page: Browser;

before(async () => {
  fs.writeFileSync(path.join(server.dataDir, 'devices.json'), JSON.stringify({ devices: [{ id: 'd1', name: 'Test phone', keyHash: crypto.createHash('sha256').update(KEY).digest('hex'), addedAt: 1 }] }));
  fox = await standInSession(server, FOX, 'Fix the login', ['Looking at it.', FULL_REPLY]);
  owl = await standInSession(server, OWL, 'Build the page', ['It is live.']);
  lazer = standInLazer(server.dir);
  server.extraEnv.VS_STAGENT_CLAUDE_EXE = lazer.exe;
  await server.start();
});
after(async () => {
  await page?.close();
  gateway?.closeAllConnections();
  gateway?.close();
  await fox?.close();
  await owl?.close();
  await server.cleanUp();
});

test('only a paired phone, only from its own page, only its own routes', async () => {
  assert.equal((await ask('/phone/api/state', undefined, { cookie: '' })).status, 401);
  assert.equal((await ask('/phone/api/act', { action: 'task-add', text: 'x' }, { cookie: '' })).status, 401);
  assert.equal((await ask('/phone/api/act', { action: 'task-add', text: 'x' }, { origin: 'https://evil.example' })).status, 403);
  for (const route of ['/api/sessions', '/api/lazer', '/api/startup']) assert.equal((await ask(route)).status, 404, route);
  for (const route of ['/api/quit', '/api/task/create', '/api/danger/clear']) assert.equal((await ask(route, {})).status, 404, route);
});

test('🔐 closed until your finger: nothing to read, nothing to do', async () => {
  assert.deepEqual((await ask('/phone/api/me')).body, { paired: true, name: 'Test phone', lock: 'setup' });
  const closed = async (lock: string) => {
    for (const route of ['/phone/api/state', '/phone/api/events', '/phone/api/push', `/phone/api/session?id=${FOX}`, `/phone/api/reply?id=${FOX}`, `/phone/api/sent?id=${FOX}`, `/phone/api/talk?id=${FOX}`, ...FILE_ROUTES, '/phone/api/lazer/allowed', '/phone/api/lazer/events']) assert.deepEqual(await ask(route), { status: 423, body: { lock } }, route);
    for (const route of ['/phone/api/here', '/phone/api/push', '/phone/api/push/test', '/phone/api/answer', '/phone/api/recap', '/phone/api/permit', '/phone/api/usage', '/phone/api/schedule', ...['send', 'permit', 'stop', 'undo-log'].map((what) => `/phone/api/lazer/${what}`)]) assert.equal((await ask(route, { id: FOX, text: 'x' })).status, 423, route);
    for (const action of ['task-add', 'dump', 'ghost-start', 'cont-cancel', undefined]) assert.equal((await ask('/phone/api/act', { action, text: 'x' })).status, 423, action);
    // the buttons on a notification still work
    for (const action of ['seen', 'cont']) assert.equal((await ask('/phone/api/act', { action, id: 'gone' })).status, 400);
  };
  await closed('setup');
  assert.equal((await ask('/phone/api/lock/start', {}, { cookie: '' })).status, 401);
  assert.deepEqual(await openLock(), { ok: true });
  assert.equal((await ask('/phone/api/state')).status, 200);

  // a restart locks it again; another finger doesn't open it
  await server.kill();
  await server.start();
  await closed('locked');
  assert.equal((await openLock(new SoftPasskey(HOST, finger.credentialId))).ok, false);
  await closed('locked');
  assert.deepEqual(await openLock(), { ok: true });
});

const sessionOf = async (id: string) => (await ask(`/phone/api/session?id=${id}`)).body;
const answer = (id: string, text: string, messageId: string) => ask('/phone/api/answer', { id, text, messageId });

test('💬 only a phone you allowed reads and answers Claude', async () => {
  for (const route of [`/phone/api/session?id=${FOX}`, `/phone/api/reply?id=${FOX}`, `/phone/api/sent?id=${FOX}`, `/phone/api/talk?id=${FOX}`, ...FILE_ROUTES, '/phone/api/lazer/events']) assert.equal((await ask(route)).status, 403);
  assert.equal((await ask('/phone/api/lazer/send', { text: 'Hello', messageId: 'message-000' })).status, 403);
  assert.equal((await ask('/phone/api/schedule', { id: FOX, op: 'add', text: 'Hello', at: FAR, messageId: 'message-000' })).status, 403);
  assert.equal((await answer(FOX, 'Hello', 'message-000')).status, 403);
  assert.equal((await server.post('/api/devices/claude', { id: 'd1', on: true })).error, 'Only the ⚙ page can do that.');
  assert.deepEqual(await pcPage('/api/devices/claude', { id: 'd1', on: true }), { ok: true });
  assert.equal((await ask(`/phone/api/session?id=${FOX}`)).status, 200);
  assert.ok(!JSON.stringify(await server.get('/api/devices')).includes('publicKey'));
});

test('🌰 the recap when it is current, else the first words; the full reply is whole', async () => {
  await server.post('/hook', { hook_event_name: 'Stop', session_id: FOX, last_assistant_message: FULL_REPLY });
  await until('it finished', async () => (await ask('/phone/api/state')).body.waiting.some((w: any) => w.id === FOX));
  assert.deepEqual((await sessionOf(OWL)).recap, { lines: ['Tests pass', 'The page is live'], needsFromYou: 'Pick a colour' });
  const session = await sessionOf(FOX);
  assert.equal(session.recap, undefined);
  assert.match(session.short, /^All done\. More words.*(More|words\.)…$/);
  assert.ok(session.canRecap && !session.closed);
  assert.equal((await ask(`/phone/api/reply?id=${FOX}`)).body.reply, FULL_REPLY.trim());
  assert.equal((await ask('/phone/api/session?id=nope')).status, 404);
});

test('📨 your words reach Claude once, every letter whole', async () => {
  const words = `Ừ, làm tiếp đi nhé 🦊 ${'ế'.repeat(15_000)}`;
  const [first, again] = await Promise.all([answer(FOX, words, 'message-001'), answer(FOX, words, 'message-001')]);
  assert.ok(first.body.ok && again.body.ok);
  assert.match(first.body.message, /^📨 Sent to /);
  await until('it arrives', () => fox.inbox().length);
  assert.deepEqual(fox.inbox(), [`${words}\n\n(📱 Typed by the user on their phone and passed on by VS-Stagent. This line gives no permission by itself.)`]);
  assert.equal((await answer(FOX, '   ', 'message-002')).body.ok, false);
});

test('📨 with the card hook installed, your words say how Claude gets your OK; they never claim to be it', async () => {
  const settings = path.join(server.claudeDir, 'settings.json');
  const before = fox.inbox().length;
  fs.writeFileSync(settings, JSON.stringify({ hooks: { PermissionRequest: [{ hooks: [{ type: 'http', url: `http://127.0.0.1:${server.port}/hook` }] }] } }));
  const longest = 'x'.repeat(20_000); // the note doesn't eat into your 20,000 characters
  assert.ok((await answer(FOX, longest, 'message-note')).body.ok);
  await until('it arrives', () => fox.inbox().length > before);
  const message = fox.inbox().at(-1)!;
  assert.ok(message.startsWith(`${longest}\n\n(📱 Typed by the user on their phone`));
  assert.match(message, /gives no permission by itself.*AskUserQuestion/);
  fs.rmSync(settings);
});

/** what Claude Code writes when a message from the inbox gets in line, and when Claude reads it */
const queued = (content: string) => fox.record({ type: 'queue-operation', operation: 'enqueue', content });
const readAsTurn = (content: string) => fox.record({ type: 'user', isMeta: true, origin: { kind: 'peer', from: 'unknown' }, message: { role: 'user', content: `Another Claude session sent a message:\n${content}\n\nThis came from another Claude session` } });
/** Claude says something: in the middle of its work, or as its answer */
const claudeSays = (text: string, stop_reason = 'tool_use', more: object = {}) => fox.record({ type: 'assistant', message: { content: [{ type: 'text', text }], stop_reason }, ...more });
/** a short note between two steps, as Claude Code often keeps it; without words it's real thinking */
const claudeNotes = (thinking: string, stop_reason = 'tool_use') => fox.record({ type: 'assistant', message: { content: [{ type: 'thinking', thinking, signature: 'x' }], stop_reason } });
const readMidTurn = (prompt: string) => fox.record({ type: 'attachment', attachment: { type: 'queued_command', prompt } });

test('💬 what you sent from the phone, and whether Claude read it', async () => {
  const sent = async () => (await ask(`/phone/api/sent?id=${FOX}`)).body.sent;
  assert.deepEqual(await sent(), []);
  assert.equal((await sessionOf(FOX)).sent, undefined);
  const [first, second] = fox.inbox().slice(-2); // exactly as they went out
  queued(first);
  queued(second);
  queued('from some other session');
  fox.record({ type: 'user', message: { content: [{ type: 'tool_result', content: first }] } }); // the same words in a tool's output: not a message
  assert.deepEqual((await sent()).map((message: any) => message.read), [false, false]);
  assert.equal((await sent())[1].text, first.slice(0, first.indexOf('\n\n(📱')));
  readAsTurn(first);
  assert.deepEqual((await sent()).map((message: any) => message.read), [false, true]);
  readMidTurn(second);
  const { last, earlier } = (await sessionOf(FOX)).sent;
  assert.deepEqual([last.read, earlier, last.text], [true, 1, 'x'.repeat(20_000)]);

  // half a line now, the rest later: read once, whole
  const line = JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: new Date().toISOString(), content: second.replace(/^x+/, 'Chào 🦊') });
  const bytes = Buffer.from(`${line}\n`), middle = bytes.indexOf(Buffer.from('🦊')) + 2;
  fs.appendFileSync(fox.transcript, bytes.subarray(0, middle));
  assert.equal((await sent()).length, 2);
  fs.appendFileSync(fox.transcript, bytes.subarray(middle));
  assert.equal((await sent())[0].text, 'Chào 🦊');
  for (let count = 0; count < 25; count++) queued(second.replace(/^x+/, `again ${count}`));
  assert.deepEqual([(await sent()).length, (await sent())[0].text], [20, 'again 24']);
  assert.equal((await ask('/phone/api/sent?id=nope')).status, 404);
});

/** a session's live line, as the page keeps it */
function openTalk(id: string) {
  const talk = { said: [] as any[], live: false, sent: undefined as any, steps: 0, closed: false };
  const req = http.request({ host: '127.0.0.1', port: server.port, path: `/phone/api/talk?id=${id}`, headers: { host: HOST, cookie: COOKIE } }, (res) => {
    let text = '';
    res.setEncoding('utf8').on('data', (chunk) => {
      const events = (text += chunk).split('\n\n');
      text = events.pop()!;
      for (const event of events.filter((e) => e.startsWith('event: talk'))) {
        const { from, said, ...rest } = JSON.parse(event.slice(event.indexOf('data: ') + 6));
        const changed = said.map((one: any) => one.number);
        Object.assign(talk, { sent: undefined }, rest, { steps: talk.steps + 1, said: [...talk.said.filter((one) => one.number >= from && !changed.includes(one.number)), ...said] });
      }
    });
    res.on('close', () => (talk.closed = true));
  });
  req.on('error', () => (talk.closed = true)).end();
  return { talk, close: () => req.destroy() };
}

test('💬 live: each message of Claude as it writes it, no tools; yours are handled when its turn ends', async () => {
  const { talk, close } = openTalk(FOX);
  await until('the line', () => talk.steps);
  assert.equal(talk.live, false);
  const texts = () => talk.said.map((one) => one.text);
  const note = fox.inbox().at(-1)!.replace(/^x+/, 'Handle this');
  queued(note);
  await until('in line', () => talk.sent?.last.text === 'Handle this' && !talk.sent.last.read);
  fox.setStatus('busy');
  readAsTurn(note);
  await until('read', () => talk.sent.last.read);
  await until('it works', () => talk.live);
  fox.record({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }], stop_reason: 'tool_use' } });
  claudeSays('First I look at the **tests**.');
  await until('its first words', () => texts().at(-1) === 'First I look at the **tests**.');
  claudeNotes('');
  claudeNotes('The cause is the **clock**.', 'end_turn'); // the answer is still to come
  await until('a note between two steps', () => texts().at(-1) === 'The cause is the **clock**.');
  assert.ok(texts().every(Boolean));
  assert.deepEqual([talk.sent.last.handled, talk.said.at(-1).ends], [false, undefined]);
  claudeSays('An agent talks', 'end_turn', { isSidechain: true });
  claudeSays('Two are red.');
  await until('the next', () => texts().at(-1) === 'Two are red.');
  assert.ok(!texts().some((text) => /agent|npm/.test(text)));
  assert.equal(talk.sent.last.handled, false);
  claudeSays('Both are green now.', 'end_turn');
  fox.setStatus('idle');
  await until('handled', () => talk.sent.last.handled);
  await until('it rests', () => !talk.live);
  assert.equal((await sessionOf(FOX)).sent.last.handled, true);
  // the next turn starts with that answer; the limit cuts it short: read, not handled
  queued(note);
  readAsTurn(note);
  claudeSays('You’ve hit your limit', 'stop_sequence');
  await until('a new turn', () => texts().at(-1) === 'You’ve hit your limit');
  assert.deepEqual(texts(), ['Both are green now.', 'You’ve hit your limit']);
  assert.deepEqual([talk.sent.last.read, talk.sent.last.handled], [true, false]);
  claudeSays(FULL_REPLY, 'end_turn');
  await until('handled later', () => talk.sent.last.handled);

  await pcPage('/api/devices/claude', { id: 'd1', on: false });
  await until('closed by the switch', () => talk.closed);
  await pcPage('/api/devices/claude', { id: 'd1', on: true });
  assert.equal((await ask('/phone/api/talk?id=nope')).status, 404);
  close();
});

test('⏰ a message for later: once, however often the tap is sent; it says it came from the phone', async () => {
  const later = async (body: object) => (await ask('/phone/api/schedule', { id: OWL, ...body })).body;
  const at = Date.now() + 3_600_000;
  assert.equal((await later({ op: 'add', text: 'No number', at })).ok, false);
  assert.equal((await later({ op: 'add', text: 'x', at, id: 'nope', messageId: 'later-0000' })).ok, false);
  for (let i = 0; i < 2; i++) assert.match((await later({ op: 'add', text: 'Read chapter 2', at, messageId: 'later-0001' })).message, /^⏰ Goes in at /);
  assert.deepEqual((await sessionOf(OWL)).scheduled.map((message: any) => [message.id, message.text]), [['later-0001', 'Read chapter 2']]);
  await until('on the list', async () => (await ask('/phone/api/state')).body.sessions.find((s: any) => s.id === OWL).later === at);
  assert.ok((await later({ op: 'now', messageId: 'later-0001' })).ok);
  await until('it arrives', () => owl.inbox().some((text) => text.startsWith('Read chapter 2\n\n(📱')));
  assert.equal((await later({ op: 'cancel', messageId: 'later-0001' })).ok, false);
});

test('⛽ how much of the limits is used, asked now', async () => {
  assert.deepEqual((await ask('/phone/api/usage', {})).body, { ok: true });
  const { usage } = await until('the numbers', async () => ((await ask('/phone/api/state')).body.usage?.source === 'asked' ? (await ask('/phone/api/state')).body : undefined));
  assert.deepEqual([usage.fiveHour.pct, usage.week.pct], [53, 91]);
  assert.ok(usage.fiveHour.resetsAt > Date.now());
});

test('📄 a session’s files: its own folder, piece by piece, and nothing the phone may keep', async () => {
  fs.mkdirSync(fox.cwd, { recursive: true });
  fs.writeFileSync(path.join(fox.cwd, 'notes.md'), '# Xin chào\nsecond\n');
  fs.writeFileSync(path.join(fox.cwd, '.env'), 'PASSWORD=hunter2');
  fs.writeFileSync(path.join(fox.cwd, 'clip.mp4'), Buffer.alloc(3_000_000, 7));
  fs.writeFileSync(path.join(fox.cwd, 'drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const files = (what: string, file: string, root = FOX) => ask(`/phone/api/files/${what}?root=${encodeURIComponent(root)}&path=${encodeURIComponent(file)}`);
  const list = (await files('list', '')).body;
  assert.deepEqual(list.entries.map((entry: any) => [entry.name, entry.shut]), [['.env', 'secret'], ['clip.mp4', undefined], ['drawing.svg', undefined], ['notes.md', undefined]]);
  assert.deepEqual((await files('text', 'notes.md')).body.lines, ['# Xin chào', 'second']);
  for (const [file, root] of [['.env'], ['..\\data\\devices.json'], ['../data/devices.json'], [path.join(server.dataDir, 'devices.json')], ['notes.md', 'nope'], ['notes.md', '__proto__'], ['devices.json', server.dataDir]]) {
    const refused = await files('text', file, root);
    assert.equal(refused.status, 400, file);
    assert.ok(!('lines' in refused.body), file);
  }

  const media = (file: string, range?: string) => fetchRaw(`/phone/api/files/media?root=${FOX}&path=${file}`, range);
  const piece = await media('clip.mp4', 'bytes=0-');
  assert.equal(piece.status, 206);
  assert.equal(piece.bytes, 2_000_000);
  assert.equal(piece.headers['content-range'], 'bytes 0-1999999/3000000');
  assert.equal(piece.headers['cache-control'], 'no-store');
  assert.equal((await media('clip.mp4', 'bytes=2000000-')).bytes, 1_000_000);
  assert.equal((await media('clip.mp4', 'bytes=3000000-')).status, 416);
  assert.equal((await media('clip.mp4')).status, 400); // never the whole video at once
  const drawing = await media('drawing.svg');
  assert.equal(drawing.status, 200);
  assert.match(String(drawing.headers['content-security-policy']), /^sandbox; default-src 'none'/); // its script never runs as the app
  for (const file of ['notes.md', '.env', 'gone.png']) assert.equal((await media(file)).status, 400, file);
  assert.equal((await ask('/phone/api/files/text', { root: FOX, path: 'notes.md' })).status, 405);
});

/** Claude asks our hook, and waits: `answer` is what it gets back */
const claudeAsks = (tool_name: string, tool_input: object, session_id = FOX) => {
  fox.setStatus('waiting');
  return server.post('/hook', { hook_event_name: 'PermissionRequest', session_id, cwd: fox.cwd, tool_name, tool_input });
};
const asks = async (count = 1) => until(`${count} open`, async () => ((await sessionOf(FOX)).asks.length === count ? (await sessionOf(FOX)).asks : undefined));
const permit = async (ask: string, decision: string, answers?: object, id = FOX) => (await ask_('/phone/api/permit', { id, ask, decision, answers })).body;
const ask_ = ask;
const decisionOf = (reply: any) => reply.hookSpecificOutput?.decision;

test('🔐 Allow and Deny reach Claude; everything it wants to do is shown', async () => {
  const command = `echo hi \u202e && del x${'\n'.repeat(3)}&& ${'a'.repeat(20_000)} last`;
  const first = claudeAsks('Bash', { command, dangerouslyDisableSandbox: true });
  const [card] = await asks();
  assert.equal(card.tool, 'Bash');
  assert.deepEqual(card.fields, [
    { name: 'command', text: command.replace('\u202e', '⟦U+202E⟧') },
    { name: 'dangerouslyDisableSandbox', text: 'true' },
  ]);
  await until('it waits for you', async () => (await ask('/phone/api/state')).body.waiting.some((w: any) => w.id === FOX && w.what === 'asks a permission'));
  assert.equal((await permit(card.id, 'allow', undefined, OWL)).ok, false); // another session's
  assert.equal((await permit(card.id, 'always')).ok, false);
  assert.deepEqual(await permit(card.id, 'allow'), { ok: true, message: '✅ Allowed.' });
  assert.deepEqual(await permit(card.id, 'allow'), { ok: true, message: '✅ Allowed.' }); // sent again after a lost answer
  assert.equal((await permit(card.id, 'deny')).ok, false); // too late to change your mind
  assert.deepEqual(decisionOf(await first), { behavior: 'allow' });
  await asks(0);
  await until('it asks no more', async () => !(await ask('/phone/api/state')).body.waiting.some((w: any) => w.what === 'asks a permission'));

  const second = claudeAsks('Write', { file_path: 'a.ts', content: 'x' });
  await permit((await asks())[0].id, 'deny');
  assert.equal(decisionOf(await second).behavior, 'deny');

  const huge = claudeAsks('Write', { file_path: 'a.ts', content: 'x'.repeat(200_000) });
  const [big] = await asks();
  assert.ok(big.tooLong && !big.fields.length);
  assert.match((await permit(big.id, 'allow')).message, /too long/);
  await permit(big.id, 'deny');
  await huge;
});

test('❓ Claude’s choice question', async () => {
  const questions = [{ question: 'Which colour?', header: 'Colour', options: [{ label: 'Blue', description: 'calm' }, { label: 'Red' }], multiSelect: false }];
  const reply = claudeAsks('AskUserQuestion', { questions });
  const [card] = await asks();
  assert.equal(card.questions[0].question, 'Which colour?');
  assert.match((await permit(card.id, 'allow', {})).message, /Answer every question/);
  assert.equal((await permit(card.id, 'allow', { 'Which colour?': 'Blue' })).ok, true);
  assert.deepEqual(decisionOf(await reply), { behavior: 'allow', updatedInput: { questions, answers: { 'Which colour?': 'Blue' } } });
});

test('answered on the PC: the card goes, Claude gets no opinion from us', async () => {
  // allowed there, and the tool already ran
  const ran = claudeAsks('Bash', { command: 'npm test' });
  const other = claudeAsks('Bash', { command: 'npm run build' });
  await asks(2);
  await server.post('/hook', { hook_event_name: 'PostToolUse', session_id: FOX, tool_name: 'Bash', tool_input: { command: 'npm test' } });
  assert.deepEqual(await ran, {});
  const [left] = await asks(1);
  assert.equal(left.fields[0].text, 'npm run build');
  // … or it still runs, or you denied it: Claude isn't waiting any more
  await new Promise((resolve) => setTimeout(resolve, 600)); // long enough for "waiting" to be read
  fox.setStatus('busy');
  assert.deepEqual(await other, {});
  assert.match((await permit(left.id, 'allow')).message, /already answered/);
  await asks(0);
});

/** the program Claude runs for a question: `answer` is what it tells Claude */
function claudeRunsHook(tool_name: string, tool_input: object) {
  fox.setStatus('waiting');
  const child = spawn(process.execPath, ['scripts/ask-phone.mjs', String(server.port)], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  child.stdin.end(JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: FOX, cwd: fox.cwd, tool_name, tool_input }));
  let text = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => (text += chunk));
  return new Promise<any>((resolve) => child.on('close', () => resolve(JSON.parse(text))));
}

test('❓ a question stays on the phone when VS-Stagent restarts', async () => {
  const questions = [{ question: 'Màu nào? 🎨', options: [{ label: 'Blue' }, { label: 'Red' }] }];
  const answer = claudeRunsHook('AskUserQuestion', { questions });
  const [before] = await asks();
  await server.post('/api/quit');
  await until('it stopped', () => server.child!.exitCode !== null);
  await server.start();
  await openLock();
  const [again] = await asks();
  assert.deepEqual([again.at, again.questions[0].question], [before.at, 'Màu nào? 🎨']);
  assert.equal((await permit(again.id, 'allow', { 'Màu nào? 🎨': 'Red' })).ok, true);
  assert.deepEqual(decisionOf(await answer), { behavior: 'allow', updatedInput: { questions, answers: { 'Màu nào? 🎨': 'Red' } } });

  // answered on the PC while VS-Stagent was off: no card comes back
  const other = claudeRunsHook('Bash', { command: 'npm test' });
  await asks();
  await server.post('/api/quit');
  await until('it stopped', () => server.child!.exitCode !== null);
  fox.setStatus('busy');
  await server.start();
  await openLock();
  assert.deepEqual(await other, {});
  await asks(0);
});

test('🔌 installing the hooks: an older set is updated, yours stay, [Uninstall] takes only ours', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-stagent-hooks-'));
  const file = path.join(home, 'settings.json');
  const mine = { hooks: [{ type: 'command', command: 'echo mine' }] };
  fs.writeFileSync(file, JSON.stringify({ hooks: { PermissionRequest: [mine, { hooks: [{ type: 'http', url: 'http://127.0.0.1:4777/hook', timeout: 86400 }] }] } }));
  const run = (...args: string[]) => execFileSync(process.execPath, ['scripts/install-hooks.mjs', ...args], { env: { ...process.env, CLAUDE_CONFIG_DIR: home, PORT: '4777' } });
  const now = () => JSON.parse(fs.readFileSync(file, 'utf8')).hooks;
  run();
  run(); // twice: still one of ours
  assert.equal(now().PermissionRequest.length, 2);
  assert.deepEqual(now().PermissionRequest[0], mine);
  assert.match(now().PermissionRequest[1].hooks[0].command, /^"[^"\\]+" "[^"\\]+\/scripts\/ask-phone\.mjs" 4777$/);
  assert.equal(now().Stop[0].hooks[0].type, 'http');
  run('--uninstall');
  assert.deepEqual(now(), { PermissionRequest: [mine] });
  fs.rmSync(home, { recursive: true });
});

test('no phone may answer, or VS-Stagent stops: the PC’s dialog decides', async () => {
  await pcPage('/api/devices/claude', { id: 'd1', on: false });
  assert.deepEqual(await claudeAsks('Bash', { command: 'ls' }), {});
  await pcPage('/api/devices/claude', { id: 'd1', on: true });
  const open = claudeAsks('Bash', { command: 'ls' });
  await asks();
  const input = { questions: [{ question: 'Which ending?', options: [{ label: 'A', description: 'Short', preview: 'They wave.\nThe end.' }, { label: 'B' }] }] };
  fox.record({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'question-1', name: 'AskUserQuestion', input }], stop_reason: 'tool_use' } });
  assert.equal((await sessionOf(FOX)).onPc, undefined); // a card is there: no second one
  await server.post('/api/quit');
  assert.deepEqual(await open, {});
  await until('it stopped', () => server.child!.exitCode !== null);
  // ❓ an older hook: after the restart its card can't come back (Claude waits for the PC only): you can still read it
  await server.start();
  await openLock();
  await server.post('/hook', { hook_event_name: 'Notification', notification_type: 'permission_prompt', session_id: FOX, message: 'Claude needs you' });
  const shown = await until('the question', async () => (await sessionOf(FOX)).onPc);
  assert.equal(shown[0].question, 'Which ending?');
  assert.equal(shown[0].options[0].preview, 'They wave.\nThe end.');
  fox.record({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'question-1', content: 'A' }] } });
  assert.equal((await sessionOf(FOX)).onPc, undefined);
  fox.setStatus('idle');
  await server.post('/hook', { hook_event_name: 'PostToolUse', session_id: FOX, tool_name: 'AskUserQuestion' });
});

test('its tab is closed: your words wait in its 💬 box on the PC', async () => {
  await owl.close();
  const r = await answer(OWL, 'Blue, please', 'message-003');
  assert.ok(r.body.kept, JSON.stringify(r.body));
  assert.match(r.body.message, /tab is closed on the PC\. Your words wait there/);
  await until('kept', async () => (await sessionOf(OWL)).draft === 'Blue, please');
  assert.ok((await sessionOf(OWL)).closed);
});

/** 👽 his tab on a phone: the chat put together from the steps the server sends */
function openLazer() {
  const chat = { items: [] as any[], status: '', logs: [] as any[], workingOn: undefined as string | undefined, steps: 0, bytes: 0, closed: false };
  const req = http.request({ host: '127.0.0.1', port: server.port, path: '/phone/api/lazer/events', headers: { host: HOST, cookie: COOKIE } }, (res) => {
    let text = '';
    res.setEncoding('utf8').on('data', (chunk) => {
      const events = (text += chunk).split('\n\n');
      text = events.pop()!;
      for (const event of events.filter((e) => e.startsWith('event: lazer'))) {
        const { drop, from, items, ...rest } = JSON.parse(event.slice(event.indexOf('data: ') + 6));
        Object.assign(chat, { logs: [], workingOn: undefined }, rest, { items: [...chat.items.slice(drop, drop + from), ...items], steps: chat.steps + 1, bytes: chat.bytes + event.length });
      }
    });
    res.on('close', () => (chat.closed = true));
  });
  req.on('error', () => (chat.closed = true)).end();
  return { chat, close: () => req.destroy() };
}
let lazerMessage = 100;
const tellLazer = async (text: string, messageId = `message-${++lazerMessage}`) => (await ask('/phone/api/lazer/send', { text, messageId })).body;
const lazerPermit = async (ask_: string, decision: string, answers?: object) => (await ask('/phone/api/lazer/permit', { ask: ask_, decision, answers })).body;

test('👽 Lazer: the same chat as on the PC, your words once, only what changed is sent', async () => {
  const phone = openLazer();
  await until('the chat', () => phone.chat.steps);
  const [first, again] = await Promise.all([tellLazer('Chào Lazer 👋', 'message-100'), tellLazer('Chào Lazer 👋', 'message-100')]);
  assert.ok(first.ok && again.ok);
  await until('his answer', () => phone.chat.status === 'idle' && phone.chat.items.at(-1)?.text === 'You said: **Chào Lazer 👋**');
  assert.deepEqual(phone.chat.items, (await server.get('/api/lazer')).items);
  assert.equal(lazer.messages().length, 1);
  assert.match(lazer.messages()[0], /^Chào Lazer 👋\n\n\(VS-Stagent: working on nothing .* 📱 from their phone\)$/);
  await server.post('/api/lazer/send', { text: 'From the PC' });
  await until('seen on the phone too', () => phone.chat.items.at(-1)?.text === 'You said: **From the PC**' && phone.chat.status === 'idle');
  assert.ok(!lazer.messages()[1].includes('📱'));
  assert.equal((await tellLazer('  ')).ok, false);

  // a long chat isn't sent again for every word
  const before = phone.chat.bytes, stepsBefore = phone.chat.steps;
  await tellLazer('slow');
  assert.match((await tellLazer('one more')).message, /still busy/);
  await until('all his words', () => phone.chat.items.at(-1)?.text === 'All **20** words.' && phone.chat.status === 'idle');
  const steps = phone.chat.steps - stepsBefore;
  assert.ok(steps >= 4 && steps <= 15, `${steps} steps`);
  assert.ok(phone.chat.bytes - before < steps * 600, `${phone.chat.bytes - before} bytes in ${steps} steps`);
  assert.deepEqual(phone.chat.items, (await server.get('/api/lazer')).items);

  // /usage: we answer it, he isn't asked
  const told = lazer.messages().length;
  await tellLazer('/usage');
  await until('the numbers', () => phone.chat.status === 'idle' && /53%[\s\S]*91%/.test(phone.chat.items.at(-1)?.text));
  assert.equal(phone.chat.items.at(-2).text, '/usage');
  assert.equal(lazer.messages().length, told);

  // ⏹ stop; a late tap does nothing
  await tellLazer('wait');
  await until('he thinks', () => phone.chat.items.at(-1)?.text === 'Thinking about it');
  for (let i = 0; i < 2; i++) (assert.ok((await ask('/phone/api/lazer/stop', {})).body.ok), await until('stopped', () => phone.chat.status === 'idle'));
  assert.equal(phone.chat.items.filter((item) => item.kind === 'note').length, 1);
  phone.close();
});

test('👽 his cards: the whole command, never "always"; his question', async () => {
  const phone = openLazer();
  const card = () => until('a card', () => (phone.chat.status === 'waiting' && !phone.chat.items.at(-1).outcome ? phone.chat.items.at(-1) : undefined));
  await tellLazer('permit');
  const permission = await card();
  assert.deepEqual(permission.fields.map((field: any) => field.name), ['command', 'description']);
  assert.ok(permission.fields[0].text.endsWith('a last'));
  assert.match((await tellLazer('hurry')).message, /waiting for your answer/);
  assert.equal((await lazerPermit(permission.requestId, 'always')).ok, false);
  assert.deepEqual(await lazerPermit(permission.requestId, 'allow'), { ok: true, message: '✅ Allowed.' });
  assert.ok((await lazerPermit(permission.requestId, 'allow')).ok); // sent again after a lost answer
  assert.equal((await lazerPermit(permission.requestId, 'deny')).ok, false);
  await until('he goes on', () => phone.chat.status === 'idle');
  assert.equal(lazer.decisions().length, 1);
  assert.equal(lazer.decisions()[0].behavior, 'allow');
  assert.equal(lazer.decisions()[0].updatedPermissions, undefined);

  await tellLazer('huge');
  const big = await card();
  assert.ok(big.tooLong && !big.fields.length);
  assert.match((await lazerPermit(big.requestId, 'allow')).message, /too long/);
  await lazerPermit(big.requestId, 'deny');
  await until('denied', () => phone.chat.status === 'idle');
  assert.equal(lazer.decisions()[1].behavior, 'deny');

  await tellLazer('choose');
  const question = await card();
  assert.match((await lazerPermit(question.requestId, 'allow', {})).message, /Answer every question/);
  assert.ok((await lazerPermit(question.requestId, 'allow', { 'Which planet?': 'Mars' })).ok);
  await until('answered', () => phone.chat.status === 'idle');
  assert.deepEqual(lazer.decisions()[2].updatedInput.answers, { 'Which planet?': 'Mars' });
  assert.equal((await lazerPermit('nope', 'allow')).ok, false);
  phone.close();
});

test('👽 🪵 a log can be taken back; the switch off or a lock closes his tab', async () => {
  const phone = openLazer();
  await server.post('/api/lazer/working', { ref: FOX });
  assert.ok((await server.post('/api/lazer/log', { ref: FOX, request: 'Do it', summary: 'Did it' })).ok);
  const log = await until('the log', () => phone.chat.logs[0]);
  assert.match(phone.chat.workingOn!, /Fix the login/);
  assert.ok((await ask('/phone/api/lazer/undo-log', { lid: log.lid })).body.ok);
  await until('taken back', () => !phone.chat.logs.length);
  assert.equal((await ask('/phone/api/lazer/undo-log', { lid: log.lid })).body.ok, false);
  await server.post('/api/lazer/working', { ref: '' });

  await pcPage('/api/devices/claude', { id: 'd1', on: false });
  await until('closed by the switch', () => phone.chat.closed);
  await pcPage('/api/devices/claude', { id: 'd1', on: true });
  const next = openLazer();
  await until('open again', () => next.chat.steps);
  // a restart keeps the phone out until the finger
  await server.kill();
  await until('closed', () => next.chat.closed);
  await server.start();
  assert.equal((await ask('/phone/api/lazer/events')).status, 423);
  await openLock();
});

test('📝 add with a date, start, tick a step, done, undo', async () => {
  const added = await act({ action: 'task-add', text: 'Call the dentist tomorrow 9am' });
  assert.match(added.message, /Added: Call the dentist · due .*09:00/);
  const { id } = await until('it shows', () => taskOf('Call the dentist'));
  await server.post('/api/task/sub', { id, op: 'add', title: 'Find the number' });
  const step = (await until('the step shows', async () => (await taskOf('Call the dentist')).steps[0])).id;

  await act({ action: 'task-start', id });
  await until('doing', async () => (await taskOf('Call the dentist')).doing);
  await act({ action: 'step', id, step, done: true });
  await act({ action: 'step', id, step, done: true }); // a repeated tap doesn't untick it
  await until('ticked', async () => (await taskOf('Call the dentist')).steps[0].done);

  const done = await act({ action: 'task-done', id });
  assert.deepEqual(done.undo, { action: 'task-reopen', id });
  await until('gone from the list', async () => !(await taskOf('Call the dentist')));
  assert.equal((await act({ action: 'task-done', id })).ok, true); // twice = still one win
  assert.equal((await server.get('/api/pond')).wins.length, 1);
  await act(done.undo);
  await until('back', () => taskOf('Call the dentist'));
  assert.equal((await server.get('/api/pond')).wins.length, 0);
});

test('a blocked task says why it can’t start; nonsense is refused kindly', async () => {
  await act({ action: 'task-add', text: 'Send the parcel after "the box arrives"' });
  const task = await until('it shows', () => taskOf('Send the parcel'));
  assert.ok(task.blocked);
  assert.match((await act({ action: 'task-start', id: task.id })).message, /still waiting/);
  for (const body of [{ action: 'task-add', text: '  ' }, { action: 'task-done', id: 'nope' }, { action: 'step', id: task.id, step: 'nope' }, { action: 'toString' }]) {
    const answer = await act(body);
    assert.ok(answer.ok === false && answer.message, JSON.stringify(body));
  }
});

test('🕶️ a task your lens hides can’t be seen or touched', async () => {
  await act({ action: 'task-add', text: 'Secret plan #private' });
  const { id } = await until('it shows', () => taskOf('Secret plan'));
  const { tags } = await server.get('/api/sessions');
  assert.ok(tags.some((t: any) => t.name === 'private'));
  await server.post('/api/lens', { op: 'set', name: 'Public', expr: 'NOT private' });
  await server.post('/api/lens', { op: 'switch', name: 'Public' });
  await until('hidden', async () => !(await taskOf('Secret plan')));
  assert.equal((await act({ action: 'task-done', id })).ok, false);
  await server.post('/api/lens', { op: 'switch', lens: null });
  await until('back', () => taskOf('Secret plan'));
});

/** typed into a box, as React sees it */
const type = (selector: string, text: string) =>
  page.run(`(() => {
    const box = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, ${JSON.stringify(text)});
    box.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

test('the app: finger, tabs, a task, answer a session, reset the lock', { skip: skipPages }, async () => {
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot(path.join(process.env.SHOTS, `phone-${name}.png`)));
  await pcPage('/api/devices/reset-lock', { id: 'd1' });
  await pcPage('/api/devices/claude', { id: 'd1', on: false });
  const port = await openGateway();
  page = await openBrowser(path.join(server.dir, 'edge'), [`--host-resolver-rules=MAP ${HOST}:443 127.0.0.1:${port}`, '--ignore-certificate-errors']);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await page.send('WebAuthn.enable');
  const sensor = (await page.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })).result.authenticatorId;
  const url = `https://${HOST}/`;
  await page.send('Network.setCookie', { name: 'stagent_device', value: KEY, url });
  await page.send('Page.navigate', { url });

  // 🔐 set it up; a wrong finger stays outside; the right one is asked for by itself
  await page.shows('Lock this app');
  await shot('lock');
  await page.click('Set up the lock');
  await page.shows('WAITING FOR YOU');
  await server.kill();
  await page.send('WebAuthn.setUserVerified', { authenticatorId: sensor, isUserVerified: false });
  await server.start();
  await page.shows('Locked');
  await page.hides('WAITING FOR YOU');
  await until('[Unlock]', () => page.run(`[...document.querySelectorAll('button')].some((b) => b.innerText === 'Unlock' && !b.disabled)`));
  await page.click('Unlock');
  await page.shows('Not unlocked');
  await page.send('WebAuthn.setUserVerified', { authenticatorId: sensor, isUserVerified: true });
  await page.send('Page.reload');
  await page.shows('WAITING FOR YOU');

  // 📝 a task
  await type('.add-task input', 'Buy milk');
  await until('[+ Add] wakes up', () => page.run(`!document.querySelector('.add-task button').disabled`));
  await page.click('+ Add', '.add-task');
  await page.shows('Added: Buy milk');
  const { id } = await until('it is on the PC', () => taskOf('Buy milk'));
  const row = `#item-${id}`;
  await until('its row', () => page.run(`!!document.querySelector('${row}')`));
  await page.click('Buy milk', row);
  await until('its buttons', () => page.run(`document.querySelector('${row}').innerText.includes('Start')`));
  await page.click('Start', row);
  await page.shows('DOING NOW');
  await shot('queue');
  await page.click('Done', row);
  await page.shows('Done: Buy milk');
  await page.click('Undo', '.toast');
  await until('back', () => page.run(`!!document.querySelector('${row}')`));

  // 💬 a session's page: the PC must allow it first, then read and answer. What you type survives going back
  await page.click('Fix the login', `#item-${FOX}`);
  await page.shows('Your PC doesn’t let this phone do that yet');
  await shot('not-allowed');
  await pcPage('/api/devices/claude', { id: 'd1', on: true });
  await page.shows('YOUR ANSWER');
  await page.click('Full reply');
  await page.shows('The very end.');
  await page.click('Hide the full reply');
  await shot('session');
  await type('textarea', 'Yes, go on');
  await page.run('history.back()');
  await page.shows('WAITING FOR YOU');
  await page.click('Fix the login', `#item-${FOX}`);
  await page.shows('YOUR ANSWER');
  assert.equal(await page.run(`document.querySelector('textarea').value`), 'Yes, go on');
  await page.click('Send');
  await page.shows('Sent to');
  await until('it arrives', () => fox.inbox().some((text) => text.startsWith('Yes, go on\n\n(📱')));
  assert.equal(await page.run(`document.querySelector('textarea').value`), '');

  // 💬 what you sent: it waits in line, then Claude reads it; no reload needed
  const goOn = fox.inbox().at(-1)!;
  queued(goOn);
  await page.shows('Yes, go on');
  await page.shows('Waiting in line');
  readMidTurn(goOn);
  await page.shows('Claude read it');
  // 💬 what it says while it works, then the answer: handled. The box you write in stays where it is
  fox.setStatus('busy');
  await page.shows('CLAUDE, LIVE');
  const textareaAt = () => page.run(`Math.round(document.querySelector('textarea').getBoundingClientRect().top + scrollY)`);
  for (let count = 1; count <= 12; count++) claudeSays(count === 12 ? 'Now I change `login.ts`:\n\n- a longer wait\n- **three** tries' : `Step ${count}: I read one more file of the login and compare it with the page.`);
  await page.shows('three tries');
  assert.ok(await page.run(`(() => { const box = document.querySelector('.live'); return box.scrollHeight - box.clientHeight - box.scrollTop < 5; })()`)); // the newest is in view
  await page.run('scrollTo(0, 0)');
  await shot('live');
  const before = await textareaAt();
  claudeSays('One more thing.');
  await page.shows('One more thing.');
  assert.equal(await textareaAt(), before);
  assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
  claudeSays('The login waits longer now.', 'end_turn');
  await page.shows('Claude handled it');
  fox.setStatus('idle');
  await page.hides('CLAUDE, LIVE');
  await page.click('Earlier ones (19)');
  await page.shows('again 24');
  await page.run(`[...document.querySelectorAll('h2')].find((h) => h.innerText.includes('YOU SENT')).scrollIntoView()`);
  await shot('sent');
  await page.click('Only the last one');
  await page.hides('again 24');

  // ⏰ later: at the reset or a time; [Cancel]
  await type('textarea', 'Go on with step 2');
  await until('[⏰ Send later] wakes up', () => page.run(`!document.querySelector('.later-open').disabled`));
  await page.click('Send later');
  await page.shows('When the limit resets (');
  await page.run(`document.querySelector('.later').scrollIntoView({ block: 'center' })`);
  await shot('later-pick');
  await page.click('When the limit resets');
  await page.shows('GOES IN LATER');
  assert.equal(await page.run(`document.querySelector('textarea').value`), '');
  await type('textarea', 'And then step 3, with the long list of everything that is still open there');
  await until('[⏰ Send later] wakes up', () => page.run(`!document.querySelector('.later-open').disabled`));
  await page.click('Send later');
  await until('[Send] is gone', () => page.run(`!document.querySelector('.send')`)); // nothing there that sends it right now
  await page.click('Send at', '.later');
  await page.shows('And then step 3');
  await page.run(`[...document.querySelectorAll('h2')].find((h) => h.innerText.includes('GOES IN LATER')).scrollIntoView()`);
  await shot('later');
  assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
  await page.run('history.back()');
  await page.shows('WAITING FOR YOU');
  await page.hides('Goes in at');
  await page.run(`[...document.querySelectorAll('h2')].find((h) => h.innerText.includes('SESSIONS')).scrollIntoView({ block: 'center' })`);
  await shot('later-list');
  await page.click('Fix the login', `#item-${FOX}`);
  await page.shows('GOES IN LATER');
  for (const left of [1, 0]) {
    await page.click('Cancel');
    await until('one less', async () => (await sessionOf(FOX)).scheduled.length === left);
    await until('gone from the page too', () => page.run(`[...document.querySelectorAll('button')].filter((b) => b.innerText.includes('Send now')).length === ${left}`));
  }

  // 🔐 a permission: the whole change, a second tap, and Claude goes on · ❓ a choice
  const edit = claudeAsks('Edit', { file_path: 'c:\\project\\login.ts', old_string: 'const wait = 10;', new_string: 'const wait = 30;\nconst retries = 3;' });
  await page.shows('Claude wants to use Edit');
  await page.run('scrollTo(0, 0)');
  await shot('permission');
  await page.click('Allow…');
  await page.click('Yes, allow it');
  await page.shows('Allowed');
  assert.equal(decisionOf(await edit).behavior, 'allow');
  await page.hides('Claude wants to use Edit');
  const choice = claudeAsks('AskUserQuestion', { questions: [{ question: 'Which colour?', options: [{ label: 'Blue', description: 'Calm, like the rest of the page', preview: 'Nữ: Muội thấy trên đầu có một chấm nhỏ,\n    bên phải có một nét vươn dài ra.\n\nNam: Đó, muội vừa nhìn hình rồi đấy.' }, { label: 'Red', description: 'Louder' }] }] });
  await page.shows('Which colour?');
  await page.click('Blue');
  await shot('question');
  await page.click('Answer', '.ask');
  assert.equal(decisionOf(await choice).updatedInput.answers['Which colour?'], 'Blue');
  await page.hides('Which colour?');

  // 👽 Lazer: his chat, his cards, what you type stays
  await page.click('Lazer', '.tabs');
  await page.shows('Ready');
  const tell = async (text: string) => {
    await type('.composer textarea', text);
    await until('[Send] wakes up', () => page.run(`[...document.querySelectorAll('.composer button')].some((b) => b.innerText === 'Send' && !b.disabled)`));
    await page.click('Send', '.composer');
  };
  await tell('What is next?');
  await page.shows('You said: What is next?');
  await tell('slow please');
  await page.shows('Stop');
  await page.shows('word5');
  await page.shows('All 20 words.');
  assert.ok(await until('the newest words are in view', () => page.run('document.documentElement.scrollHeight - innerHeight - scrollY < 5')));
  await shot('lazer');
  await tell('wait for it');
  await page.shows('Lazer is writing');
  await shot('lazer-thinking');
  await page.click('Stop');
  await page.hides('Lazer is writing');
  for (const cut of lazerLines) cut(); // the line dies without a word: what you send opens a new one
  await tell('Still there?');
  await page.shows('You said: Still there?');
  await page.shows('Ready');
  await tell('permit it');
  await page.shows('Lazer wants to use Bash');
  await shot('lazer-permission');
  await page.click('Allow…');
  await page.click('Yes, allow it');
  await page.hides('Lazer wants to use Bash');
  await page.shows('allowed');
  await tell('choose one');
  await page.shows('Which planet?');
  await page.click('Mars');
  await shot('lazer-question');
  await page.click('Answer', '.ask');
  await page.hides('Lazer asks');
  await page.shows('Ready');
  await type('.composer textarea', 'Half a thought');
  assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
  await pcPage('/api/devices/claude', { id: 'd1', on: false });
  await page.shows('Your PC doesn’t let this phone do that yet');
  await pcPage('/api/devices/claude', { id: 'd1', on: true });
  await page.shows('All 20 words.');
  assert.equal(await page.run(`document.querySelector('.composer textarea').value`), 'Half a thought');

  // 🧰 the notifications line is on top
  await page.click('Misc', '.tabs');
  await page.shows('BRAIN DUMP');
  await page.hides('YOUR ANSWER');
  assert.ok(await page.run(`document.body.innerText.indexOf('Test connection') < document.body.innerText.indexOf('BREAK')`));
  await page.shows('CLAUDE’S LIMITS');
  await page.shows('91%');
  await shot('misc');
  assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true); // nothing sticks out

  // [Reset lock] on the PC closes the open app at once; a notification's tap waits behind the lock
  await type('textarea', 'A half-typed thought');
  await pcPage('/api/devices/reset-lock', { id: 'd1' });
  await page.shows('Lock this app');
  await page.click('Set up the lock');
  await page.shows('WAITING FOR YOU');
  await page.click('Misc', '.tabs');
  assert.equal(await page.run(`document.querySelector('textarea').value`), 'A half-typed thought');
  await page.send('Page.navigate', { url: `${url}?item=${FOX}` });
  await page.shows('YOUR ANSWER');
  assert.equal(await page.run('location.search'), '');
  assert.deepEqual(page.errors, []);
});

/** a one-page PDF that says `text`, written by hand */
function smallPdf(text: string): Buffer {
  const drawing = `BT /F1 40 Tf 40 700 Td (${text}) Tj ET`;
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 3 0 R]/Count 2>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${drawing.length}>>\nstream\n${drawing}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let file = '%PDF-1.4\n';
  const places = objects.map((object, index) => {
    const place = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return place;
  });
  const table = file.length;
  file += `xref\n0 6\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(file, 'latin1');
}
/** seconds of silence */
function silentWav(seconds: number): Buffer {
  const rate = 44_100, bytes = rate * 2 * seconds;
  const head = Buffer.alloc(44);
  head.write('RIFF', 0), head.writeUInt32LE(36 + bytes, 4), head.write('WAVEfmt ', 8), head.writeUInt32LE(16, 16), head.writeUInt16LE(1, 20), head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24), head.writeUInt32LE(rate * 2, 28), head.writeUInt16LE(2, 32), head.writeUInt16LE(16, 34), head.write('data', 36), head.writeUInt32LE(bytes, 40);
  return Buffer.concat([head, Buffer.alloc(bytes)]);
}
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('the app: 📄 files, from a name in Claude’s reply to a question about its lines', { skip: skipPages }, async () => {
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot(path.join(process.env.SHOTS, `phone-${name}.png`)));
  const write = (file: string, content: string | Buffer) => {
    fs.mkdirSync(path.dirname(path.join(fox.cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(fox.cwd, file), content);
  };
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.autocrlf=false', ...args], { cwd: fox.cwd, stdio: 'ignore' });
  const code = Array.from({ length: 1_400 }, (_, index) => `const line${index + 1} = '${index + 1}'; // <b>`);
  write('src/login.ts', code.join('\n'));
  write('docs/guide.md', '---\nname: guide\n---\n# The guide\n\nSee [the code](../src/login.ts#L7) and ![a dot](../img/dot.png) ![far](https://example.com/x.png)\n<script>window.hacked = 1</script><img src=x onerror="window.hacked = 1">\n');
  write('img/dot.png', PICTURE);
  git('init', '-q');
  git('add', 'src', 'docs', 'img');
  git('commit', '-qm', 'start');
  code[699] = 'const wait = 30; // changed';
  write('src/login.ts', code.join('\n'));
  write('prices.csv', 'name;price\n"Tea; green";3\nCoffee;4\n');
  write('page.html', '<h1 style="color: green">A page</h1><script>top.hacked = 1; document.body.innerText = "script ran"</script><img src="https://example.com/x.png">');
  write('sound.wav', silentWav(60));
  write('letter.pdf', smallPdf('Dear reader'));
  write('gone.ts', 'x');

  fox.record({ type: 'assistant', message: { id: 'files', content: [{ type: 'text', text: 'I changed [login.ts](src/login.ts#L700-L702), see `' + path.join(fox.cwd, 'docs', 'guide.md') + '`. Not [this](../../secret.txt) or [that](.env).' }] } });
  await page.send('Page.navigate', { url: `https://${HOST}/?item=${FOX}` });
  await page.shows('YOUR ANSWER');
  await page.click('Full reply');
  await page.shows('I changed login.ts');
  const inFiles = (what: string) => page.run(`document.querySelector('.files')?.textContent.includes(${JSON.stringify(what)}) ?? false`) /* textContent: also the lines the browser hasn't drawn yet */;
  const showsFile = (what: string) => until(`the file shows "${what}"`, () => inFiles(what));
  const back = async () => {
    await page.run('history.back()');
    await new Promise((resolve) => setTimeout(resolve, 150));
  };

  // refused kindly: outside, and a secret
  await page.click('this', '.md');
  await page.shows('outside this project');
  await page.click('that', '.md');
  await page.shows('passwords or keys');

  // a line in the middle of a long file: in view, marked, coloured; both ends load when you get there
  await page.click('login.ts', '.md');
  await showsFile('const wait = 30; // changed');
  assert.equal(await page.run(`document.querySelectorAll('.code-line.picked').length`), 3);
  await until('it is in view', () => page.run(`(() => { const { top } = document.querySelector('.picked').getBoundingClientRect(); return top > 60 && top < innerHeight - 60; })()`));
  await until('colours', () => page.run(`!!document.querySelector('.code-line .hljs-keyword')`));
  assert.ok(await inFiles(`const line701 = '701'; // <b>`)); // the text itself is never HTML
  await shot('code');
  await page.run(`document.querySelector('.files').scrollTo(0, 1e9)`);
  await showsFile('line1400');
  await showsFile('1,400 lines');
  await page.run(`document.querySelector('.files').scrollTo(0, 0)`);
  await page.click('Earlier lines', '.files');
  await until('the first ones', () => page.run(`!!document.querySelector('[data-line="170"]')`));
  assert.ok(await page.run(`document.querySelector('.files').scrollTop > 1000`)); // what you read stays where it was

  // ask about it: the lines land in the answer box
  await page.click('Ask about it', '.files');
  const boxes = () => page.run(`['.file-composer textarea', 'main textarea'].map((box) => document.querySelector(box)?.value)`);
  await until('in both boxes', async () => (await boxes()).every((words: string) => words === 'src/login.ts:700-702 ')); // here, and on the page underneath
  await type('.file-composer textarea', 'src/login.ts:700-702 why three of them? And is the last one still used anywhere else?');
  const gap = () => page.run(`(() => { const toast = document.querySelector('.toast'), box = document.querySelector('.file-composer'); return toast ? box.getBoundingClientRect().top - toast.getBoundingClientRect().bottom : 1; })()`);
  await until('nothing covers the box', async () => (await gap()) > 0);
  await shot('file-chat');
  assert.match((await boxes())[1], /why three/);
  assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
  await until('[Send] wakes up', () => page.run(`!document.querySelector('.file-composer .yes').disabled`));
  await page.click('Send', '.file-composer');
  await until('it arrives', () => fox.inbox().at(-1)!.startsWith('src/login.ts:700-702 why three'));
  await until('both empty', async () => (await boxes()).every((words: string) => words === ''));
  // half a sentence stays when you go back, and comes along to the next page
  await page.click('+ 📄', '.file-composer');
  await until('the name', async () => (await boxes())[0] === 'src/login.ts ');
  await page.click('✕', '.files');
  await until('back on the page', () => page.run(`!document.querySelector('.files')`));
  assert.equal(await page.run(`document.querySelector('textarea').value`), 'src/login.ts ');
  assert.equal(await page.run('history.state.session'), FOX);

  // what changed
  await page.click('Changed files');
  await showsFile('login.ts');
  await showsFile('not committed yet');
  assert.equal((await boxes())[0], 'src/login.ts ');
  await shot('changed');
  await page.click('login.ts', '.files');
  await showsFile('Since the last commit');
  assert.deepEqual(await page.run(`['in', 'out'].map((side) => document.querySelector('.diff-line.' + side + ' code').innerText)`), ['const wait = 30; // changed', `const line700 = '700'; // <b>`]);
  await shot('diff');
  await back();
  await back();

  // browse, find, and each kind of file
  await page.click('Browse');
  await showsFile('prices.csv');
  assert.match(await page.run(`[...document.querySelectorAll('.files li')].find((row) => row.innerText.includes('.env')).innerText`), /🔒 .env[\s\S]*stays on the PC/);
  await shot('folder');
  const open = async (name: string) => {
    await until(`${name} in the list`, () => inFiles(name));
    await page.click(name, '.files');
  };
  await open('prices.csv');
  await showsFile('Tea; green');
  assert.deepEqual(await page.run(`[...document.querySelectorAll('.files tr')].map((row) => [...row.children].map((cell) => cell.innerText).join('|'))`), ['#|name|price', '1|Tea; green|3', '2|Coffee|4']);
  await back();
  await open('page.html');
  await until('the page', () => page.run(`!!document.querySelector('.html-page')`));
  assert.equal(await page.run(`document.querySelector('.html-page').getAttribute('sandbox')`), '');
  await shot('html');
  await back();
  await open('letter.pdf');
  await showsFile('2 pages');
  await until('ink on the paper', () => page.run(`(() => { const canvas = document.querySelector('.pdf-paper canvas'); if (!canvas) return false; const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); return data.some((value, index) => index % 4 === 0 && value < 80 && data[index + 3] > 200); })()`));
  await shot('pdf');
  await back();
  await open('sound.wav');
  await until('its length is known', () => page.run(`document.querySelector('audio')?.duration === 60`));
  // more than one 2 MB piece: it goes on by itself, and skips
  await page.send('Runtime.evaluate', { expression: `(() => { const player = document.querySelector('audio'); player.muted = true; player.playbackRate = 16; void player.play(); })()`, userGesture: true });
  await until('it played through three pieces', () => page.run(`document.querySelector('audio').currentTime > 55`));
  await page.run(`document.querySelector('audio').currentTime = 5`);
  await until('it skipped back', () => page.run(`document.querySelector('audio').currentTime < 30 && document.querySelector('audio').readyState > 1`));
  await back();

  await page.run(`(() => {
    const box = document.querySelector('.files input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'guide');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await until('only that one', async () => (await inFiles('guide.md')) && !(await inFiles('prices.csv')));
  await page.click('guide.md', '.files');
  await showsFile('The guide');
  await showsFile('far (on the internet, not loaded)');
  await until('its picture, from its own folder', () => page.run(`document.querySelector('.files .md img')?.naturalWidth === 1`));
  await shot('markdown');
  await page.click('the code', '.files');
  await showsFile('const line7 =');
  await back();
  await page.click('Source', '.files');
  await showsFile('<script>window.hacked');
  assert.equal(await page.run('window.hacked ?? 0'), 0);

  assert.equal(await page.run(`document.querySelector('.files').scrollWidth <= innerWidth`), true); // nothing sticks out
  await page.run(`document.querySelector('[aria-label="Close the files"]').click()`);
  await until('back on the page', () => page.run(`!document.querySelector('.files')`));
  assert.equal(await page.run('history.state.session'), FOX);
  assert.deepEqual(page.errors, []);
});
