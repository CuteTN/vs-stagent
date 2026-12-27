import { useState } from 'react';
import { when } from '../../shared/capped.ts';
import type { ScheduledView } from '../../shared/types.ts';
import { post } from './api.ts';

// 📱 ⏰ Messages for later (D-1186…D-1190): what waits for its time, and picking that time

const ROUTE = '/phone/api/schedule';
type Say = (text: string, bad?: boolean) => void;
interface Shared {
  id: string;
  say: Say;
  onStatus: (status: number) => boolean;
  onDone: () => void; // look again
}

async function ask({ say, onStatus, onDone }: Shared, body: object): Promise<boolean> {
  try {
    const r = await post(ROUTE, body);
    if (onStatus(r.status)) return false;
    say(r.body.message ?? 'That didn’t work.', !r.body.ok);
    onDone();
    return !!r.body.ok;
  } catch {
    say('Can’t reach your PC. Nothing changed.', true);
    return false;
  }
}

export function LaterCard({ messages, ...shared }: Shared & { messages: ScheduledView[] }) {
  const [busy, setBusy] = useState(false);
  const act = async (op: string, messageId: string) => {
    setBusy(true);
    await ask(shared, { id: shared.id, op, messageId });
    setBusy(false);
  };
  return (
    <section className="card">
      <h2>⏰ Goes in later</h2>
      {messages.map((message) => (
        <div key={message.id} className="sent">
          <p className="sent-text short">{message.text}</p>
          {message.missed ? (
            <p className="small cap-text">Not sent at {when(message.at)}: {message.missed === 'tab-closed' ? 'its tab was closed on the PC.' : message.missed}</p>
          ) : (
            <div className="muted small">
              {when(message.at)}
              {message.atReset && ', after the limit resets'}
            </div>
          )}
          <div className="chips">
            <button className="pill" disabled={busy} onClick={() => act('now', message.id)}>
              📨 Send now
            </button>
            <button className="pill" disabled={busy} onClick={() => act('cancel', message.id)}>
              ✕ Cancel
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

const pad = (part: number) => String(part).padStart(2, '0');
const forInput = (at: number) => {
  const day = new Date(at);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${pad(day.getHours())}:${pad(day.getMinutes())}`;
};
const HOUR_MS = 3_600_000;

/** under your answer: [⏰ Send later] opens the two ways to say when. [📨 Send] is gone meanwhile: it looked like the OK for the time (D-1193) */
export function SendLater({ text, resetAt, messageId, onSet, open, setOpen, ...shared }: Shared & { text: string; resetAt?: number; messageId: () => string; onSet: () => void; open: boolean; setOpen: (open: boolean) => void }) {
  const [time, setTime] = useState(() => forInput(Date.now() + HOUR_MS));
  const [busy, setBusy] = useState(false);
  const add = async (at: number | 'reset') => {
    setBusy(true);
    if (await ask(shared, { id: shared.id, op: 'add', text, at, messageId: messageId() })) (setOpen(false), onSet());
    setBusy(false);
  };
  const picked = new Date(time).getTime();
  return (
    <>
      <button className="pill later-open" aria-expanded={open} disabled={!open && !text.trim()} onClick={() => (setTime(forInput(Date.now() + HOUR_MS)), setOpen(!open))}>
        {open ? '← Back to sending now' : '⏰ Send later'}
      </button>
      {open && (
        <div className="later">
          <button className="pill" disabled={busy || !text.trim()} onClick={() => add('reset')}>
            ⛽ When the limit resets{resetAt ? ` (${when(resetAt)})` : ''}
          </button>
          <input className="field" type="datetime-local" aria-label="Date and time" value={time} onChange={(e) => setTime(e.target.value)} />
          <button className="pill" disabled={busy || !text.trim() || !(picked > Date.now())} onClick={() => add(picked)}>
            {picked > Date.now() ? `⏰ Send at ${when(picked)}` : 'That time is over'}
          </button>
          <p className="muted small">Your PC sends it, no tokens needed until then. Keep the PC awake and the session’s tab open.</p>
        </div>
      )}
    </>
  );
}
