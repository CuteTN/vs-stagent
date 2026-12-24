import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { SESSIONS_DIR } from './paths.ts';

// 📨 Send without switching (D-188, D-189): drop your text into a running session's own inbox — the route claude.exe
// documents for injecting messages (one auth line, then one user line). No Lazer, no AI turn.
// The session's key file (~/.claude/sessions/<pid>.<hash>.key) is read ONLY here, only when you press Send,
// and the token never leaves this process. The VSCode chat shows the text as a message from another session.

const PIPE = /^\\\\\.\\pipe\\(?:LOCAL\\)?cc-msg-[0-9a-f]{32}$/i;
const TOKEN = /^[0-9a-f]{32}$/;

interface Inbox {
  pipe: string;
  token: string;
}

function inboxOf(sessionId: string): Inbox | { error: string; closed?: boolean } {
  let names: string[];
  try {
    names = fs.readdirSync(SESSIONS_DIR);
  } catch {
    return { error: "Can't read Claude's live-session folder." };
  }
  for (const n of names.filter((x) => /^\d+\.json$/.test(x))) {
    let rec: { pid?: number; sessionId?: string; messagingSocketPath?: string };
    try {
      rec = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, n), 'utf8'));
    } catch {
      continue;
    }
    if (rec.sessionId !== sessionId) continue;
    if (!rec.messagingSocketPath || !PIPE.test(rec.messagingSocketPath)) return { error: "This session has no inbox (older Claude, or messaging is off for it)." };
    const keys = names.filter((x) => x.startsWith(`${rec.pid}.`) && x.endsWith('.key'));
    if (keys.length !== 1) return { error: "Can't find this session's inbox key." };
    try {
      const token = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, keys[0]), 'utf8')).peerToken;
      if (typeof token !== 'string' || !TOKEN.test(token)) return { error: "This session's inbox key looks different than expected." };
      return { pipe: rec.messagingSocketPath, token };
    } catch {
      return { error: "Can't read this session's inbox key." };
    }
  }
  return { error: "That session isn't running right now. Use 💬 Prefill: it reopens the session with your text.", closed: true };
}

/** `note`: a line of ours after your words; it doesn't count for the length limit */
export function sendToSession(sessionId: string, text: string, note = ''): Promise<{ ok: boolean; message: string; closed?: boolean }> {
  const body = text.trim();
  if (!body) return Promise.resolve({ ok: false, message: 'Nothing to send.' });
  if (body.length > 20_000) return Promise.resolve({ ok: false, message: 'Too long (max 20,000 characters).' });
  const inbox = inboxOf(sessionId);
  if ('error' in inbox) return Promise.resolve({ ok: false, message: inbox.error, closed: inbox.closed });
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean, message: string) => (done ? undefined : ((done = true), resolve({ ok, message })));
    const c = net.connect(inbox.pipe, () => {
      const lines = [{ type: 'auth', token: inbox.token }, { type: 'user', message: { role: 'user', content: note ? `${body}\n\n${note}` : body }, from_name: 'VS-Stagent' }];
      c.end(lines.map((l) => JSON.stringify(l)).join('\n') + '\n', () => finish(true, 'sent'));
    });
    c.setTimeout(5_000, () => (c.destroy(), finish(false, "The session didn't answer in time.")));
    c.on('error', (e) => finish(false, `Couldn't reach the session: ${e.message}`));
  });
}
