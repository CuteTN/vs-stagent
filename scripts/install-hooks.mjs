#!/usr/bin/env node
// Adds VS-Stagent's http hooks to the USER-level Claude Code settings (D-10), so every session reports
// "needs you" / "done" without touching any project. Backs up settings.json first. Safe to re-run.
//
//   node scripts/install-hooks.mjs              install (or update the port)
//   node scripts/install-hooks.mjs --uninstall  remove ours, keep everything else
//
// Hooks answer with {} and time out after 2 s; if VS-Stagent isn't running, sessions carry on normally (S4).
// PermissionRequest waits up to a day: it runs next to Claude's own dialog, so your phone can answer too (Phase 30c).
// Without a phone that may answer, VS-Stagent says {} at once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.PORT ?? 4777);
const FILE = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'settings.json');
// StopFailure: a turn that ended on an API error; `rate_limit` = ⛽ capped by the usage limit (Phase 29e)
const EVENTS = ['Notification', 'Stop', 'StopFailure', 'UserPromptSubmit', 'PostToolUse', 'SessionEnd', 'PermissionRequest'];
const timeoutOf = (event) => (event === 'PermissionRequest' ? 86_400 : 2); // seconds
const uninstall = process.argv.includes('--uninstall');

const isOurs = (h) => h?.type === 'http' && /^http:\/\/127\.0\.0\.1:\d+\/hook$/.test(h.url ?? '');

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
  if (!uninstall) groups.push({ hooks: [{ type: 'http', url: `http://127.0.0.1:${PORT}/hook`, timeout: timeoutOf(event) }] });
  if (groups.length) settings.hooks[event] = groups;
  else delete settings.hooks[event];
}
if (Object.keys(settings.hooks).length === 0) delete settings.hooks;

fs.writeFileSync(FILE, JSON.stringify(settings, null, 2) + '\n');
console.log(`${uninstall ? 'removed' : 'installed'} VS-Stagent hooks (${EVENTS.join(', ')}) in ${FILE}`);
if (!uninstall) console.log('New Claude sessions report to VS-Stagent. Already-open sessions may need a restart to pick it up.');
