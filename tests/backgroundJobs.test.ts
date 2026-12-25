import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { standInSession } from './claudeStandIn.ts';
import { sleep, TestServer, until } from './helpers.ts';

// ⏳ A session that waits on its own background job isn't done, whatever you say to it meanwhile (D-150, D-1182…D-1184).

const FOX = 'aaaaaaaa-0000-4000-8000-000000000001';
const server = new TestServer();
let fox: Awaited<ReturnType<typeof standInSession>>;

/** a hook from some other session makes the server look again now, not at its next 10 s look */
async function foxNow() {
  await server.post('/hook', { hook_event_name: 'SessionEnd', session_id: 'someone-else' });
  await sleep(150);
  return (await server.get('/api/sessions')).sessions.find((session: any) => session.id === FOX);
}
const foxIs = (state: string) => until(`the session is ${state}`, async () => (await foxNow())?.state === state);
/** nothing else shows, not even for a moment */
async function foxStays(state: string, forMs = 1500) {
  for (const end = Date.now() + forMs; Date.now() < end; ) assert.equal((await foxNow()).state, state);
}

/** one turn: you say something, Claude works (`during`), answers and stops */
async function turn(during: () => void = () => {}) {
  await server.post('/hook', { hook_event_name: 'UserPromptSubmit', session_id: FOX, prompt: 'hello' });
  fox.record({ type: 'user', origin: { kind: 'human' }, message: { content: 'hello' } });
  fox.setStatus('busy');
  await foxIs('working');
  during();
  fox.record({ type: 'assistant', message: { content: [{ type: 'text', text: 'Here you go' }], stop_reason: 'end_turn' } });
  fox.setStatus('idle');
  await server.post('/hook', { hook_event_name: 'Stop', session_id: FOX, last_assistant_message: 'Here you go' });
}
const toolResult = (toolUseResult: object) => fox.record({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] }, toolUseResult });
const notice = (ids: string[], status?: string) =>
  fox.record({ type: 'queue-operation', operation: 'enqueue', content: `<task-notification>\n${ids.map((id) => `<task-id>${id}</task-id>`).join('\n')}\n${status ? `<status>${status}</status>\n` : ''}<summary>news</summary>\n</task-notification>` });

before(async () => {
  await server.start();
  fox = await standInSession(server, FOX, 'Run the tests', ['On it']);
});
after(async () => {
  await fox?.close();
  await server.cleanUp();
});

test('you say something while a job runs: after the answer it still waits on the job', async () => {
  await turn(() => {
    toolResult({ stdout: '', backgroundTaskId: 'job1' });
    toolResult({ stdout: 'a long log '.repeat(150_000) }); // 1.6 MB: the job's start is far from the end of the file now
  });
  await foxIs('background');
  await turn(); // a short one: your new message is the newest thing in the file
  await foxStays('background');
});

test('news from a job that goes on is not its end', async () => {
  notice(['job1']);
  await foxStays('background');
});

test('the job ends: no "done" before Claude woke up on it, "done" after its answer', async () => {
  notice(['job1'], 'completed');
  await foxStays('background');
  await turn();
  await foxIs('done');
});

test('agents count too, also one that got a new message; one notice can end several', async () => {
  await turn(() => {
    toolResult({ isAsync: true, status: 'async_launched', agentId: 'agent1' });
    toolResult({ success: true, resumedAgentId: 'agent2' });
  });
  await foxIs('background');
  assert.equal((await foxNow()).bgJobs, 2);
  notice(['agent1', 'agent2'], 'stopped');
  await foxIs('done'); // Claude never woke up: a few seconds later it's yours again
});

test('a job Claude stopped itself is over at once', async () => {
  await turn(() => {
    toolResult({ stdout: '', backgroundTaskId: 'job2' });
    toolResult({ message: 'stopped', task_id: 'job2', task_type: 'local_bash' });
  });
  await foxIs('done');
});
