import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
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
const FILE_ROUTES = ['list', 'text', 'media'].map((what) => `/phone/api/files/${what}?root=${FOX}&path=notes.md`);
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
async function openGateway(): Promise<number> {
  gateway = https.createServer({ pfx: throwawayCertificate(), passphrase: 'test' }, (req, res) => {
    const onward = http.request({ host: '127.0.0.1', port: server.port, path: req.url, method: req.method, headers: req.headers }, (answer) => (res.writeHead(answer.statusCode!, answer.headers), answer.pipe(res)));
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
    for (const route of ['/phone/api/state', '/phone/api/events', '/phone/api/push', `/phone/api/session?id=${FOX}`, `/phone/api/reply?id=${FOX}`, `/phone/api/sent?id=${FOX}`, ...FILE_ROUTES, '/phone/api/lazer/allowed', '/phone/api/lazer/events']) assert.deepEqual(await ask(route), { status: 423, body: { lock } }, route);
    for (const route of ['/phone/api/here', '/phone/api/push', '/phone/api/push/test', '/phone/api/answer', '/phone/api/recap', '/phone/api/permit', ...['send', 'permit', 'stop', 'undo-log'].map((what) => `/phone/api/lazer/${what}`)]) assert.equal((await ask(route, { id: FOX, text: 'x' })).status, 423, route);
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
  for (const route of [`/phone/api/session?id=${FOX}`, `/phone/api/reply?id=${FOX}`, `/phone/api/sent?id=${FOX}`, ...FILE_ROUTES, '/phone/api/lazer/events']) assert.equal((await ask(route)).status, 403);
  assert.equal((await ask('/phone/api/lazer/send', { text: 'Hello', messageId: 'message-000' })).status, 403);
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

test('no phone may answer, or VS-Stagent stops: the PC’s dialog decides', async () => {
  await pcPage('/api/devices/claude', { id: 'd1', on: false });
  assert.deepEqual(await claudeAsks('Bash', { command: 'ls' }), {});
  await pcPage('/api/devices/claude', { id: 'd1', on: true });
  const open = claudeAsks('Bash', { command: 'ls' });
  await asks();
  await server.post('/api/quit');
  assert.deepEqual(await open, {});
  await until('it stopped', () => server.child!.exitCode !== null);
  fox.setStatus('idle');
  await server.start();
  await openLock();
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

test('the app: finger, tabs, a task, answer a session, reset the lock', { skip: skipPages }, async () => {
  const shot = async (name: string) => process.env.SHOTS && (await page.screenshot(path.join(process.env.SHOTS, `phone-${name}.png`)));
  const type = (selector: string, text: string) =>
    page.run(`(() => {
      const box = document.querySelector(${JSON.stringify(selector)});
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, ${JSON.stringify(text)});
      box.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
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
  await page.click('Earlier ones (19)');
  await page.shows('again 24');
  await page.run(`[...document.querySelectorAll('h2')].find((h) => h.innerText.includes('YOU SENT')).scrollIntoView()`);
  await shot('sent');
  await page.click('Only the last one');
  await page.hides('again 24');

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
  const choice = claudeAsks('AskUserQuestion', { questions: [{ question: 'Which colour?', options: [{ label: 'Blue', description: 'Calm, like the rest of the page' }, { label: 'Red', description: 'Louder' }] }] });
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
