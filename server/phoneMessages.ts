import { followTranscripts } from './followTranscript.ts';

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
const PEER_INTRO = /^Another Claude session sent a message[^\n]*\n/;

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

const sentIn = followTranscripts<SentMessage[]>(() => [], (messages, line) => {
  take(messages, line);
  if (messages.length > KEEP) messages.shift();
});

/** the last 20, oldest first */
export const sentFromPhone = async (file: string | undefined): Promise<SentMessage[]> => (file ? sentIn(file) : []);
