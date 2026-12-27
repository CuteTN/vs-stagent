import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// A pretend 👽 Lazer: a small claude.exe that hands its line to a node script speaking Claude Code's stream-json.
// No Claude run, no cost. One word in your message picks what he does: "permit", "huge", "choose", "slow", "wait".

const LAZER = `
const [, , log] = process.argv;
const fs = require('node:fs');
const say = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
const reply = (text) => (say({ type: 'assistant', message: { content: [{ type: 'text', text }] } }), say({ type: 'result' }));
const delta = (text) => say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
const askTool = (tool_name, input) => say({ type: 'control_request', request_id: 'ask-' + ++asked, request: { subtype: 'can_use_tool', tool_name, input, permission_suggestions: [{ type: 'addRules' }] } });
let asked = 0;
require('node:readline').createInterface({ input: process.stdin }).on('line', async (line) => {
  fs.appendFileSync(log, line + '\\n');
  const message = JSON.parse(line);
  if (message.type === 'control_response') return reply('Got: ' + JSON.stringify(message.response.response));
  if (message.type === 'control_request' && message.request.subtype === 'get_usage') return say({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { rate_limits: { five_hour: { utilization: 53, resets_at: new Date(Date.now() + 2 * 3600000).toISOString() }, seven_day: { utilization: 91.4, resets_at: new Date(Date.now() + 3 * 86400000).toISOString() } } } } });
  if (message.type === 'control_request') return say({ type: 'result' });
  const text = message.message.content[0].text.split('\\n\\n(VS-Stagent')[0];
  if (text.startsWith('permit')) return askTool('Bash', { command: 'node stagent.mjs jump fox\\n&& ' + 'a'.repeat(500) + ' last', description: 'Jump to it' });
  if (text.startsWith('huge')) return askTool('Write', { file_path: 'a.ts', content: 'x'.repeat(200000) });
  if (text.startsWith('choose')) return askTool('AskUserQuestion', { questions: [{ question: 'Which planet?', options: [{ label: 'Mars', description: 'Red and close' }, { label: 'Venus' }] }] });
  if (text.startsWith('wait')) return delta('Thinking about it');
  if (text.startsWith('slow')) {
    for (let i = 1; i <= 20; i++) (delta('word' + i + ' '), await new Promise((resolve) => setTimeout(resolve, 100)));
    return reply('All **20** words.');
  }
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tool-' + Date.now(), name: 'Bash', input: { command: 'node stagent.mjs queue' } }] } });
  reply('You said: **' + text + '**');
});
`;

/** what a test server needs to have him: `env`, and what he was told */
export function standInLazer(dir: string) {
  const exe = path.join(dir, 'lazer-stand-in.exe'), script = path.join(dir, 'lazer.cjs'), log = path.join(dir, 'lazer.log');
  fs.writeFileSync(script, LAZER);
  const source = `
using System.Diagnostics;
static class StandIn {
  static int Main() {
    var start = new ProcessStartInfo(${JSON.stringify(process.execPath)}, ${JSON.stringify(`"${script}" "${log}"`)});
    start.UseShellExecute = false;
    using (var node = Process.Start(start)) { node.WaitForExit(); return node.ExitCode; }
  }
}`;
  const sourceFile = path.join(dir, 'lazer.cs');
  fs.writeFileSync(sourceFile, source);
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -TypeDefinition (Get-Content -Raw '${sourceFile}') -OutputAssembly '${exe}' -OutputType ConsoleApplication`], { windowsHide: true });
  const heard = (): any[] => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
  return {
    exe,
    /** your messages, with the line VS-Stagent adds */
    messages: (): string[] => heard().filter((m) => m.type === 'user').map((m) => m.message.content[0].text),
    /** what came back for his cards */
    decisions: (): any[] => heard().filter((m) => m.type === 'control_response').map((m) => m.response.response),
  };
}
