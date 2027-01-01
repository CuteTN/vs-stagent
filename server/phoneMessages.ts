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
  handled: boolean; // … and the turn it was read in is over: Claude answered (D-1195)
}

/** one of Claude's own messages, without its tools */
export interface Said {
  number: number; // counts up
  text: string;
  at: number;
  ends?: boolean; // the last one of its turn: the answer
}
interface PhoneChat {
  messages: SentMessage[];
  said: Said[];
  question?: { id: string; input: unknown }; // ❓ asked with a card, no answer yet (D-1199)
}

const KEEP = 20, KEEP_SAID = 60;
const MAX_SAID = 20_000; // characters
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
    if (text !== undefined) messages.push({ text, at, read: false, handled: false });
    return;
  }
  // read: as a new turn, or slipped in while Claude was working
  const content = entry.type === 'user' && entry.origin?.kind === 'peer' ? entry.message?.content : entry.type === 'attachment' && entry.attachment?.type === 'queued_command' ? entry.attachment.prompt : undefined;
  const text = wordsOf(content);
  if (text === undefined) return;
  const waiting = messages.find((message) => !message.read && message.text === text);
  if (waiting) waiting.read = true;
  else messages.push({ text, at, read: true, handled: false });
}

/** ❓ the question card that's open on the PC: from Claude asking until its answer is written down */
function followQuestion(chat: PhoneChat, line: string): void {
  if (chat.question && line.includes(`"tool_use_id":"${chat.question.id}"`)) chat.question = undefined;
  if (!line.includes('"name":"AskUserQuestion"') || !line.includes('"type":"assistant"')) return;
  try {
    const entry = JSON.parse(line);
    const asked = !entry.isSidechain && entry.message?.content?.find?.((part: any) => part?.type === 'tool_use' && part.name === 'AskUserQuestion');
    if (asked) chat.question = { id: String(asked.id), input: asked.input };
  } catch {
    /* half a line */
  }
}

/** Claude's words in one part of a message. Its short notes between two steps are often kept as `thinking` with words in it;
 *  its real thinking is there too, but empty (D-1200) */
const wordsIn = (part: any): string => (part?.type === 'text' ? part.text : part?.type === 'thinking' ? part.thinking : undefined) ?? '';

/** Claude's words, and the end of a turn. A turn that an error, the limit or Esc cut short has no end: nothing was handled */
function listen(chat: PhoneChat, line: string): void {
  const speaks = line.includes('"type":"assistant"') && (line.includes('"type":"text"') || (line.includes('"type":"thinking"') && !line.includes('"thinking":""')));
  if (!speaks && !line.includes('"stop_hook_summary"')) return;
  let entry: any;
  try {
    entry = JSON.parse(line);
  } catch {
    return;
  }
  if (entry.isSidechain) return; // an agent's words, not Claude's to you
  let over = entry.type === 'system' && entry.subtype === 'stop_hook_summary';
  if (entry.type === 'assistant' && Array.isArray(entry.message?.content)) {
    const text = entry.message.content.map(wordsIn).filter(Boolean).join('\n\n').trim();
    if (!text || text === 'No response requested.') return;
    chat.said.push({ number: (chat.said.at(-1)?.number ?? 0) + 1, text: text.slice(0, MAX_SAID), at: Date.parse(entry.timestamp) || Date.now() });
    if (chat.said.length > KEEP_SAID) chat.said.shift();
    over = entry.message.stop_reason === 'end_turn' && entry.message.content.some((part: any) => part?.type === 'text'); // after a note, the answer still comes
  }
  if (!over) return;
  if (chat.said.length) chat.said.at(-1)!.ends = true;
  for (const message of chat.messages) if (message.read) message.handled = true;
}

const chatIn = followTranscripts<PhoneChat>(() => ({ messages: [], said: [] }), (chat, line) => {
  take(chat.messages, line);
  if (chat.messages.length > KEEP) chat.messages.shift();
  listen(chat, line);
  followQuestion(chat, line);
});

export const followPhoneChat = async (file: string | undefined): Promise<PhoneChat> => (file ? chatIn(file) : { messages: [], said: [] });

/** the last 20, oldest first */
export const sentFromPhone = async (file: string | undefined): Promise<SentMessage[]> => (await followPhoneChat(file)).messages;
