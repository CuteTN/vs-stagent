#!/usr/bin/env node
// Adds VS-Stagent's http hooks to the USER-level Claude Code settings (D-10), so every session reports
// "needs you" / "done" without touching any project. Backs up settings.json first. Safe to re-run.
//
//   node scripts/install-hooks.mjs              install (or update the port)
//   node scripts/install-hooks.mjs --uninstall  remove ours, keep everything else
//
// Hooks answer with {} and time out after 2 s; if VS-Stagent isn't running, sessions carry on normally (S4).
// PermissionRequest waits up to a day: it runs next to Claude's own dialog, so your phone can answer too (Phase 30c).
// It's a small program, scripts/ask-phone.mjs, so the question survives a restart of VS-Stagent (D-1201).
// Without a phone that may answer, VS-Stagent says {} at once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT ?? 4777);
const FILE = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'settings.json');
// StopFailure: a turn that ended on an API error; `rate_limit` = ⛽ capped by the usage limit (Phase 29e)
const EVENTS = ['Notification', 'Stop', 'StopFailure', 'UserPromptSubmit', 'PostToolUse', 'SessionEnd', 'PermissionRequest'];
const DAY_S = 86_400;
const quoted = (file) => `"${file.replaceAll('\\', '/')}"`; // Claude runs it in Git Bash; this node, because VSCode may not have one on its PATH
const ASK_PHONE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ask-phone.mjs');
const hookFor = (event) =>
  event === 'PermissionRequest'
    ? { type: 'command', command: `${quoted(process.execPath)} ${quoted(ASK_PHONE)} ${PORT}`, timeout: DAY_S }
    : { type: 'http', url: `http://127.0.0.1:${PORT}/hook`, timeout: 2 };
const uninstall = process.argv.includes('--uninstall');

const isOurs = (h) => (h?.type === 'http' && /^http:\/\/127\.0\.0\.1:\d+\/hook$/.test(h.url ?? '')) || (h?.type === 'command' && /\/ask-phone\.mjs" \d+$/.test(h.command ?? ''));

const settings = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
if (fs.existsSync(FILE)) {
  const backup = `${FILE}.vs-stagent-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(FILE, backup);
  console.log(`backup  → ${backup}`);
}

settings.hooks ??= {};
for (const event of EVENTS) {
  // drop our previous entries, keep everyone else's (e.g. hooks you added yourself)
  const groups = (settings.hooks[event] ?? [])
    .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !isOurs(h)) }))
    .filter((g) => g.hooks.length > 0);
  if (!uninstall) groups.push({ hooks: [hookFor(event)] });
  if (groups.length) settings.hooks[event] = groups;
  else delete settings.hooks[event];
}
if (Object.keys(settings.hooks).length === 0) delete settings.hooks;

fs.writeFileSync(FILE, JSON.stringify(settings, null, 2) + '\n');
console.log(`${uninstall ? 'removed' : 'installed'} VS-Stagent hooks (${EVENTS.join(', ')}) in ${FILE}`);
if (!uninstall) console.log('New Claude sessions report to VS-Stagent. Already-open sessions may need a restart to pick it up.');
