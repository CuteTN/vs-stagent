import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { removeDir, tempDir, until } from './helpers.ts';

const claudeDir = (process.env.CLAUDE_CONFIG_DIR = tempDir('sessions'));
after(() => removeDir(claudeDir));

// 🦎 Windows gives a dead Claude's pid to another program: its leftover file must not look like a live session
test('a session file whose pid now belongs to another program is not live', { skip: process.platform !== 'win32' }, async () => {
  fs.mkdirSync(path.join(claudeDir, 'sessions'));
  const otherPid = Number(/^"svchost\.exe","(\d+)"/m.exec(execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8' }))![1]);
  for (const pid of [otherPid, process.pid, 999_999])
    fs.writeFileSync(path.join(claudeDir, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: `s-${pid}`, cwd: 'c:\\x', startedAt: 1, entrypoint: 'claude-vscode' }));
  const { readLiveSessions, refreshProcesses } = await import('../server/live.ts');
  // tasklist can be very slow: nobody waits more than 5 s for it, and the answer is right once it's there
  const from = Date.now();
  await refreshProcesses();
  assert.ok(Date.now() - from < 7_000);
  await until('the other programs are known', () => !readLiveSessions().length, 90_000);
  const again = Date.now();
  await refreshProcesses();
  assert.ok(Date.now() - again < 200);
});
