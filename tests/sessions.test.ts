import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { removeDir, tempDir } from './helpers.ts';

const claudeDir = (process.env.CLAUDE_CONFIG_DIR = tempDir('sessions'));
after(() => removeDir(claudeDir));

// 🦎 Windows gives a dead Claude's pid to another program: its leftover file must not look like a live session
test('a session file whose pid now belongs to another program is not live', { skip: process.platform !== 'win32' }, async () => {
  fs.mkdirSync(path.join(claudeDir, 'sessions'));
  const otherPid = Number(/^"svchost\.exe","(\d+)"/m.exec(execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8' }))![1]);
  for (const pid of [otherPid, process.pid, 999_999])
    fs.writeFileSync(path.join(claudeDir, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: `s-${pid}`, cwd: 'c:\\x', startedAt: 1, entrypoint: 'claude-vscode' }));
  const { readLiveSessions, refreshProcesses } = await import('../server/live.ts');
  await refreshProcesses();
  assert.deepEqual(readLiveSessions(), []);
});
