import { useEffect, useState } from 'react';
import { api } from './api.ts';

// 📱 💬 What you sent this session from the phone (D-1165…D-1168): the last one, and up to 19 before it on a tap

export interface Sent {
  text: string;
  at: number;
  read: boolean;
  handled: boolean;
}

const when = (at: number) => {
  const time = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return new Date(at).toDateString() === new Date().toDateString() ? time : `${new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
};
const LONG = 160;

function Message({ sent, closed }: { sent: Sent; closed: boolean }) {
  const [whole, setWhole] = useState(false);
  const long = sent.text.length > LONG || sent.text.split('\n').length > 3;
  return (
    <div className="sent">
      <p className={long && !whole ? 'sent-text short' : 'sent-text'}>{sent.text}</p>
      <div className="muted small">
        {when(sent.at)} · {sent.handled ? '✅ Claude handled it' : sent.read ? '✓ Claude read it' : closed ? '✕ Not read: the tab was closed' : '⏳ Waiting in line'}
        {long && (
          <button className="link" aria-expanded={whole} onClick={() => setWhole(!whole)}>
            {whole ? 'Show less' : 'Show all'}
          </button>
        )}
      </div>
    </div>
  );
}

export function SentCard({ id, last, earlier, closed, say, onStatus }: { id: string; last: Sent; earlier: number; closed: boolean; say: (text: string, bad?: boolean) => void; onStatus: (status: number) => boolean }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<Sent[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let current = true;
    void api<{ sent?: Sent[] }>(`/phone/api/sent?id=${encodeURIComponent(id)}`)
      .then((r) => current && !onStatus(r.status) && setAll(r.body.sent ?? []))
      .catch(() => current && say('Can’t reach your PC (Tailscale off?)', true));
    return () => void (current = false);
  }, [open, id, last.at, last.read, last.handled]);
  return (
    <section className="card">
      <h2>📨 You sent</h2>
      {(open && all?.length ? all : [last]).map((sent, index) => (
        <Message key={`${sent.at} ${index}`} sent={sent} closed={closed} />
      ))}
      {earlier > 0 && (
        <button className="pill" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Only the last one' : `Earlier ones (${earlier})`}
        </button>
      )}
    </section>
  );
}
