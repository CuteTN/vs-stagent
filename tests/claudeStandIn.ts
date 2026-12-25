import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { until, type TestServer } from './helpers.ts';

// A pretend Claude Code session: a process called claude.exe (really node) with a session file, a transcript and an
// inbox that writes down what it gets. No Claude run, no cost.

const INBOX = `
const [, pipe, log] = process.argv;
const fs = require('node:fs');
require('node:net').createServer((socket) => {
  let text = '';
  socket.setEncoding('utf8').on('data', (chunk) => (text += chunk)).on('end', () => fs.appendFileSync(log, text)).on('error', () => {});
}).listen(pipe, () => fs.writeFileSync(log, ''));
`;

export async function standInSession(server: TestServer, sessionId: string, title: string, replies: string[], folder = 'project') {
  const exe = path.join(server.dir, 'claude.exe');
  if (!fs.existsSync(exe)) fs.copyFileSync(process.execPath, exe);
  const cwd = path.join(server.dir, folder);
  const log = path.join(server.dir, `${sessionId}.inbox`);
  const token = crypto.randomBytes(16).toString('hex');
  const pipe = `\\\\.\\pipe\\cc-msg-${crypto.randomBytes(16).toString('hex')}`;
  const child = spawn(exe, ['-e', INBOX, pipe, log], { windowsHide: true, stdio: 'ignore' });
  await until('the inbox is open', () => fs.existsSync(log));

  const transcript = path.join(server.claudeDir, 'projects', 'project', `${sessionId}.jsonl`);
  fs.mkdirSync(path.dirname(transcript), { recursive: true });
  const line = (entry: object) => fs.appendFileSync(transcript, `${JSON.stringify({ entrypoint: 'claude-vscode', cwd, timestamp: new Date().toISOString(), ...entry })}\n`);
  line({ type: 'user', origin: { kind: 'human' }, message: { content: 'Please do it' } });
  line({ type: 'ai-title', aiTitle: title });
  replies.forEach((text, i) => line({ type: 'assistant', message: { id: `m${i}`, content: [{ type: 'text', text }] } }));

  const sessions = path.join(server.claudeDir, 'sessions');
  const files = [path.join(sessions, `${child.pid}.json`), path.join(sessions, `${child.pid}.test.key`)];
  fs.writeFileSync(files[1], JSON.stringify({ peerToken: token }));
  const startedAt = Date.now();
  /** what Claude writes about itself: busy, waiting (a dialog is open) or idle */
  const setStatus = (status: string) => fs.writeFileSync(files[0], JSON.stringify({ pid: child.pid, sessionId, cwd, startedAt, entrypoint: 'claude-vscode', status, statusUpdatedAt: Date.now(), messagingSocketPath: pipe }));
  setStatus('idle');
  return {
    cwd,
    transcript,
    /** a line in Claude's own record of the session */
    record: line,
    setStatus,
    /** the messages that came in, checked for the right key */
    inbox: (): string[] => {
      const lines = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
      if (lines.some((l) => l.type === 'auth' && l.token !== token)) throw new Error('wrong inbox key');
      return lines.filter((l) => l.type === 'user').map((l) => l.message.content);
    },
    /** its tab is closed */
    close: async () => {
      for (const file of files) fs.rmSync(file, { force: true });
      if (child.exitCode !== null || child.signalCode) return;
      const gone = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await gone;
    },
  };
}
