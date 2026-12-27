import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { standInSession } from './claudeStandIn.ts';
import { QUIET_STATE, sleep, TestServer, until } from './helpers.ts';

// ⏰ Messages for later, and ⛽ capped while Claude's own jobs keep ending (D-1186…D-1191). No Claude run.

const FOX = 'aaaaaaaa-0000-4000-8000-000000000001', OWL = 'aaaaaaaa-0000-4000-8000-000000000002';
const HOUR_MS = 3_600_000;
const resetsAt = Math.floor((Date.now() + 2 * HOUR_MS) / 60_000) * 60_000;
const server = new TestServer({ ...QUIET_STATE, usage: { fiveHour: { pct: 60, resetsAt }, week: { pct: 10 }, at: Date.now(), source: 'run' } });
let fox: Awaited<ReturnType<typeof standInSession>>, owl: typeof fox;

/** the session as a look that began after now shows it */
const seen = async (id: string) => {
  const askedAt = Date.now();
  await server.post('/hook', { hook_event_name: 'SessionEnd', session_id: 'someone-else' }); // makes it look again now
  const { sessions } = await until('a fresh look', async () => {
    const snapshot = await server.get('/api/sessions');
    return snapshot.generatedAt > askedAt && snapshot;
  });
  return sessions.find((session: any) => session.id === id);
};
const later = (id: string, body: object) => server.post('/api/schedule', { id, ...body });
const hook = (hook_event_name: string, rest: object = {}, session_id = FOX) => server.post('/hook', { hook_event_name, session_id, ...rest });
const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
const hitLimit = (id = FOX, at = resetsAt) => hook('StopFailure', { error: 'rate_limit', last_assistant_message: `You've hit your 5-hour limit · resets ${clock(at)} (Asia/Ho_Chi_Minh)` }, id);
const jobEnded = () => hook('UserPromptSubmit', { prompt: '<task-notification>\n<task-id>job1</task-id>\n<status>completed</status>\n</task-notification>' });
/** as if time had passed: the server is down while its clock jumps */
async function restartWith(change: (state: any) => void) {
  await until('saved', () => server.readState().scheduled);
  await sleep(1500);
  await server.kill();
  const state = server.readState();
  change(state);
  const fs = await import('node:fs');
  fs.writeFileSync(server.stateFile, JSON.stringify(state));
  await server.start();
}

before(async () => {
  await server.start();
  fox = await standInSession(server, FOX, 'Paint the shed', ['On it']);
  owl = await standInSession(server, OWL, 'Read the book', ['Done'], 'other');
  await until('both show', async () => (await seen(FOX)) && (await seen(OWL)));
});
after(async () => {
  await fox?.close();
  await owl?.close();
  await server.cleanUp();
});

test('⏰ a message goes in at its time, once, with a line that says you wrote it', async () => {
  const at = Date.now() + 2_500;
  assert.ok((await later(FOX, { op: 'add', text: 'Go on with the roof', at })).ok);
  assert.equal((await seen(FOX)).scheduled[0].text, 'Go on with the roof');
  assert.equal(fox.inbox().length, 0);
  await until('it arrives', () => fox.inbox().length);
  assert.ok(Date.now() >= at);
  assert.match(fox.inbox()[0], /^Go on with the roof\n\n\(⏰ The user typed this in VS-Stagent ahead of time/);
  await until('gone from the list', async () => !(await seen(FOX)).scheduled);
  await sleep(6_000);
  assert.equal(fox.inbox().length, 1);
});

test('⏰ nonsense is refused; cancel and send now', async () => {
  for (const body of [{ text: '  ', at: 'reset' }, { text: 'x', at: Date.now() - 1000 }, { text: 'x', at: 'soon' }, { text: 'x', at: Date.now() + 99 * 24 * HOUR_MS }]) assert.equal((await later(FOX, { op: 'add', ...body })).ok, false, JSON.stringify(body));
  await later(FOX, { op: 'add', text: 'Never mind', at: Date.now() + HOUR_MS });
  await later(FOX, { op: 'add', text: 'Right now', at: Date.now() + 2 * HOUR_MS });
  const [first, second] = (await seen(FOX)).scheduled;
  assert.ok((await later(FOX, { op: 'cancel', messageId: first.id })).ok);
  assert.equal((await later(FOX, { op: 'cancel', messageId: first.id })).ok, false);
  assert.equal((await later(OWL, { op: 'now', messageId: second.id })).ok, false); // another session's
  assert.ok((await later(FOX, { op: 'now', messageId: second.id })).ok);
  await until('it arrives', () => fox.inbox().at(-1)!.startsWith('Right now'));
  assert.equal((await seen(FOX)).scheduled, undefined);
});

test('⛽ capped stays capped while its own jobs end; real work ends it', async () => {
  await hitLimit();
  assert.equal((await seen(FOX)).capped.resetsAt, resetsAt);
  await sleep(2_500);
  await jobEnded();
  assert.ok((await seen(FOX)).capped);
  fox.setStatus('busy'); // the turn that the limit holds back
  assert.ok((await seen(FOX)).capped);
  fox.setStatus('idle');
  await hook('UserPromptSubmit', { prompt: 'go on' }); // you try too early
  assert.ok((await seen(FOX)).capped);
  // a job that still runs doesn't hide it either
  fox.record({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] }, toolUseResult: { backgroundTaskId: 'job2' } });
  await until('it waits on a job', async () => (await seen(FOX)).state === 'background');
  assert.ok((await seen(FOX)).capped);
  await sleep(3_000);
  await hook('PostToolUse', { tool_name: 'Bash' }); // you got more usage: it works again
  assert.equal((await seen(FOX)).capped, undefined);
});

test('⏰ at the reset: also after a restart; it replaces Auto continue', async () => {
  await hitLimit(OWL);
  assert.ok((await server.post('/api/capped', { id: OWL, op: 'auto' })).ok);
  const answer = await later(OWL, { op: 'add', text: 'Next chapter', at: 'reset' });
  assert.match(answer.message, /when the limit resets/);
  const [message] = (await seen(OWL)).scheduled;
  assert.equal(message.at, resetsAt + 60_000);
  assert.ok(message.atReset);
  const before = owl.inbox().length;
  await restartWith((state) => {
    // 3 hours later: the reset passed while the PC was off
    const past = Date.now() - 5 * 60_000;
    state.usage.fiveHour.resetsAt = past;
    state.scheduled.find((message: any) => message.sessionId === OWL).at = past + 60_000;
    Object.assign(state.sessions[OWL].capped, { at: past - HOUR_MS, resetsAt: past, auto: past + 60_000 });
  });
  await until('it arrives', () => owl.inbox().length > before);
  await sleep(6_000);
  assert.deepEqual(owl.inbox().slice(before).map((text) => text.split('\n')[0]), ['Next chapter']); // no `continue` next to it
});

test('⏰ the limit stops it at once: once more after the next reset', async () => {
  const next = Math.floor((Date.now() + 5 * HOUR_MS) / 60_000) * 60_000;
  await hitLimit(OWL, next);
  const [again] = (await seen(OWL)).scheduled;
  assert.equal(again.text, 'Next chapter');
  assert.equal(again.at, next + 60_000);
  assert.ok((await later(OWL, { op: 'cancel', messageId: again.id })).ok);
});

test('⏰ a time before the reset waits for the reset', async () => {
  await later(OWL, { op: 'add', text: 'Too early', at: Date.now() + 1_000 });
  await until('moved', async () => (await seen(OWL)).scheduled[0].atReset);
  assert.ok(!owl.inbox().some((text) => text.startsWith('Too early')));
  await later(OWL, { op: 'cancel', messageId: (await seen(OWL)).scheduled[0].id });
});

test('⏰ its tab is closed: it stays, and says so', async () => {
  await later(FOX, { op: 'add', text: 'Anyone there?', at: Date.now() + 6_000 });
  await fox.close();
  const missed = await until('missed', async () => (await seen(FOX))?.scheduled?.[0].missed, 25_000);
  assert.equal(missed, 'tab-closed');
  const [message] = (await seen(FOX)).scheduled;
  assert.match((await later(FOX, { op: 'now', messageId: message.id })).message, /tab is closed/);
  assert.equal((await later(FOX, { op: 'add', text: 'x', at: Date.now() + HOUR_MS })).ok, false);
});
