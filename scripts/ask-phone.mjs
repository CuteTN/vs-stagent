// 📱 Claude Code runs this next to its own dialog (the `PermissionRequest` hook), and it waits for your answer on the phone.
// It asks VS-Stagent and stays. VS-Stagent restarts or crashes → it asks again, so the card comes back on the phone (D-1201).
// It decides nothing: no answer = `{}` = the dialog on the PC decides.
//   node ask-phone.mjs <port>     Claude's question comes in as JSON
import http from 'node:http';

const port = Number(process.argv[2]) || 4777;
const LOOK_AGAIN_MS = 1000;
const GIVE_UP_MS = Number(process.env.VS_STAGENT_GIVE_UP_MS) || 10 * 60_000; // VS-Stagent is off, not restarting
const askedAt = Date.now();

const read = async (stream) => {
  const parts = [];
  for await (const part of stream) parts.push(part);
  return Buffer.concat(parts);
};
const question = await read(process.stdin);

/** VS-Stagent's whole answer; fails when it isn't there, or stops in the middle */
const ask = (onHeld) =>
  new Promise((resolve, reject) => {
    const headers = { 'content-type': 'application/json', 'content-length': question.length, 'x-vs-stagent-asked-at': String(askedAt) };
    const req = http.request({ host: '127.0.0.1', port, path: '/hook', method: 'POST', headers, agent: false }, (res) => {
      onHeld();
      read(res).then((answer) => resolve(JSON.stringify(JSON.parse(answer.toString('utf8'))))).catch(reject);
    });
    req.on('error', reject).end(question);
  });

let answer = '{}';
for (let lostAt = Date.now(); Date.now() - lostAt < GIVE_UP_MS; ) {
  let held = false;
  try {
    answer = await ask(() => (held = true));
    break;
  } catch {
    if (held) lostAt = Date.now();
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
}
process.stdout.write(answer);
