import type http from 'node:http';
import type { SessionView, Snapshot } from '../shared/types.ts';
import { followPhoneChat, type Said, type SentMessage } from './phoneMessages.ts';

// 📱 💬 A session's page, live (D-1195, D-1196): what Claude says while it works, each message as soon as it's written, and
// how far your own messages got. No tools, no commands: only its words. Read from the transcript, which Claude writes message
// by message (never word by word), so nothing runs and nothing costs.

export interface TalkStep {
  from: number; // forget what has a smaller number
  said: Said[]; // new or changed
  live: boolean; // Claude is in the middle of a turn
  since?: number; // since when
  sent?: { last: SentMessage; earlier: number };
}

const LOOK_MS = 700;
const MAX_SHOWN = 30;

interface Reader {
  id: string;
  sent: Map<number, string>;
  header: string;
}
const readers = new Map<http.ServerResponse, Reader>();
let timer: NodeJS.Timeout | undefined;

/** this turn's messages; on top the answer before it, so you know what it goes on from */
function thisTurn(said: Said[]): Said[] {
  const answer = said.map((one) => !!one.ends).lastIndexOf(true);
  return said.slice(Math.max(0, answer, said.length - MAX_SHOWN));
}

/** in the middle of a turn? Not when it only waits for a background job, or when the limit holds it back */
const isLive = (session: SessionView, said: Said[]): boolean => !session.capped && (session.state === 'working' || (session.state === 'needs-you' && !!said.length && !said.at(-1)!.ends));

async function step(res: http.ServerResponse, reader: Reader, session: SessionView | undefined, file: string | undefined): Promise<void> {
  const { said, messages } = await followPhoneChat(file);
  const shown = thisTurn(said);
  const live = !!session && isLive(session, said);
  const header = JSON.stringify({
    from: shown[0]?.number ?? 0,
    live,
    ...(live && session?.stateSince ? { since: session.stateSince } : {}),
    ...(messages.length ? { sent: { last: messages.at(-1)!, earlier: messages.length - 1 } } : {}),
  });
  const fresh = shown.filter((one) => reader.sent.get(one.number) !== JSON.stringify(one));
  if (res.writableEnded || (!fresh.length && header === reader.header)) return;
  reader.header = header;
  reader.sent = new Map(shown.map((one) => [one.number, JSON.stringify(one)]));
  res.write(`event: talk\ndata: {"said":${JSON.stringify(fresh)},${header.slice(1)}\n\n`);
}

/** this phone has the session's page open */
export function readTalk(res: http.ServerResponse, id: string, snap: () => Snapshot, fileOf: (id: string) => string | undefined): void {
  const look = (to: http.ServerResponse, reader: Reader) => step(to, reader, snap().sessions.find((s) => s.id === reader.id && !s.archived), fileOf(reader.id)).catch(() => undefined);
  const reader: Reader = { id, sent: new Map(), header: '' };
  readers.set(res, reader);
  res.on('close', () => {
    readers.delete(res);
    if (!readers.size) (clearInterval(timer), (timer = undefined));
  });
  void look(res, reader);
  timer ??= setInterval(() => readers.forEach((one, to) => void look(to, one)), LOOK_MS);
}
