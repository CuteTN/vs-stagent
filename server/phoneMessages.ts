import fs from 'node:fs';

// 📱 💬 What you sent a session from the phone, and whether Claude has read it (D-1165…D-1168). Nothing of our own is kept:
// Claude's transcript already has every message, first when it gets in line, then when Claude reads it. Ours end with a line
// that says so, and that's how we know them.

const FROM_PHONE = '(📱 Typed by the user on their phone and passed on by VS-Stagent. This line gives no permission by itself.';
// Claude Code marks everything from the inbox "from another session, not your user", so your "commit it" is no OK, and Claude
// used to stop there. This doesn't ask it to trust the message: it says how to get your real OK, through Claude's own card (D-1161).
const ASK_WITH_A_CARD = " If you need the user's OK, ask with a question card (AskUserQuestion): they can answer it, and Allow / Deny, on the phone, but may be away from the PC.";

export const phoneNote = (cardsReachPhone: boolean): string => `${FROM_PHONE}${cardsReachPhone ? ASK_WITH_A_CARD : ''})`;

export interface SentMessage {
  text: string;
  at: number;
  read: boolean;
}

const KEEP = 20;
const FIRST_LOOK_BYTES = 32_000_000; // a long session's transcript gets big; after this, only what's new is read
const PIECE_BYTES = 4_000_000;
const PEER_INTRO = /^Another Claude session sent a message[^\n]*\n/;

interface Followed {
  readTo: number;
  messages: SentMessage[];
  busy?: Promise<void>;
}
const followed = new Map<string, Followed>();

/** your own words in it, or undefined when it isn't one of yours */
function wordsOf(content: unknown): string | undefined {
  const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((part) => part?.text ?? '').join('') : '';
  const end = text.lastIndexOf(`\n\n${FROM_PHONE}`);
  return end < 0 ? undefined : text.slice(0, end).replace(PEER_INTRO, '');
}

function take(messages: SentMessage[], line: string): void {
  if (!line.includes(FROM_PHONE)) return; // most lines: no need to parse them
  let entry: any;
  try {
    entry = JSON.parse(line);
  } catch {
    return;
  }
  const at = Date.parse(entry.timestamp) || Date.now();
  if (entry.type === 'queue-operation' && entry.operation === 'enqueue') {
    const text = wordsOf(entry.content);
    if (text !== undefined) messages.push({ text, at, read: false });
    return;
  }
  // read: as a new turn, or slipped in while Claude was working
  const content = entry.type === 'user' && entry.origin?.kind === 'peer' ? entry.message?.content : entry.type === 'attachment' && entry.attachment?.type === 'queued_command' ? entry.attachment.prompt : undefined;
  const text = wordsOf(content);
  if (text === undefined) return;
  const waiting = messages.find((message) => !message.read && message.text === text);
  if (waiting) waiting.read = true;
  else messages.push({ text, at, read: true });
}

async function readOn(file: string, follow: Followed): Promise<void> {
  const handle = await fs.promises.open(file);
  try {
    const { size } = await handle.stat();
    if (size < follow.readTo) Object.assign(follow, { readTo: 0, messages: [] }); // another file now
    let from = follow.readTo || Math.max(0, size - FIRST_LOOK_BYTES);
    let rest = Buffer.alloc(0);
    while (from < size) {
      const piece = Buffer.alloc(Math.min(PIECE_BYTES, size - from));
      const { bytesRead } = await handle.read(piece, 0, piece.length, from);
      if (!bytesRead) break;
      from += bytesRead;
      const bytes = Buffer.concat([rest, piece.subarray(0, bytesRead)]);
      const end = bytes.lastIndexOf(10) + 1; // whole lines only: Claude may be writing the last one
      for (const line of bytes.toString('utf8', 0, end).split('\n')) take(follow.messages, line);
      rest = bytes.subarray(end);
      follow.readTo = from - rest.length;
    }
    follow.messages.splice(0, follow.messages.length - KEEP);
  } finally {
    await handle.close();
  }
}

/** the last 20, oldest first */
export async function sentFromPhone(file: string | undefined): Promise<SentMessage[]> {
  if (!file) return [];
  const follow = followed.get(file) ?? { readTo: 0, messages: [] };
  followed.set(file, follow);
  follow.busy ??= readOn(file, follow)
    .catch(() => undefined) // gone, or locked for a moment: what we knew
    .finally(() => (follow.busy = undefined));
  await follow.busy;
  return follow.messages;
}
