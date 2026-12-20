import { useEffect, useRef, useState } from 'react';
import { chatMd } from '../chatMd.ts';
import { api, post, useKept } from './api.ts';
import { PermissionCard, QuestionCard, type Ask } from './AskCard.tsx';

// 📱 💬 One session (Phase 30b, D-1120…D-1123): 🌰 the recap, Claude's whole last reply on a tap, and your answer

export interface SessionRow {
  id: string;
  emoji: string;
  name: string;
  title: string;
  icon: string;
  word: string;
}
interface Detail {
  recap?: { lines: string[]; needsFromYou?: string };
  short?: string;
  canRecap: boolean;
  recapping: boolean;
  recapFailed: boolean;
  draft?: string;
  closed: boolean;
  busy: boolean;
  waits: boolean;
  asks: Ask[];
  oldHooks: boolean;
}

interface Props {
  id: string;
  row?: SessionRow; // gone from the list when its tab closes
  changed: unknown; // a new view came in: look again
  waits: boolean;
  say: (text: string, bad?: boolean) => void;
  onBack: () => void;
  onSeen: () => void;
  onStatus: (status: number) => boolean; // locked / not paired any more: true = handled
}

const newMessageId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export function SessionPage({ id, row, changed, waits, say, onBack, onSeen, onStatus }: Props) {
  const [detail, setDetail] = useState<Detail | 'not-allowed' | 'gone' | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [text, setText] = useKept(`answer:${id}`);
  const [busy, setBusy] = useState(false);
  const message = useRef<{ text: string; id: string }>(undefined);
  const lastRow = useRef(row);
  if (row) lastRow.current = row;

  useEffect(() => {
    let current = true;
    void api<Detail>(`/phone/api/session?id=${encodeURIComponent(id)}`)
      .then((r) => {
        if (!current || onStatus(r.status)) return;
        setDetail(r.status === 200 ? r.body : r.status === 403 ? 'not-allowed' : 'gone');
      })
      .catch(() => undefined); // the line's own warning says it
    return () => void (current = false);
  }, [id, changed]);

  // open: read it, and again when Claude says something new
  const state = row?.word;
  useEffect(() => {
    if (!replyOpen) return;
    let current = true;
    void api<{ reply?: string }>(`/phone/api/reply?id=${encodeURIComponent(id)}`)
      .then((r) => current && !onStatus(r.status) && setReply(r.body.reply ?? ''))
      .catch(() => current && say('Can’t reach your PC (Tailscale off?)', true));
    return () => void (current = false);
  }, [replyOpen, id, state]);

  const send = async () => {
    setBusy(true);
    // the same words sent again after a lost answer carry the same number: Claude gets them once
    if (message.current?.text !== text) message.current = { text, id: newMessageId() };
    try {
      const r = await post<{ ok?: boolean; message?: string; kept?: boolean }>('/phone/api/answer', { id, text, messageId: message.current.id });
      if (onStatus(r.status)) return;
      if (r.body.ok || r.body.kept) (setText(''), (message.current = undefined));
      say(r.body.message ?? 'That didn’t work.', !r.body.ok);
    } catch {
      say('Can’t reach your PC. Your words are still here.', true);
    } finally {
      setBusy(false);
    }
  };
  const askRecap = async () => {
    const r = await post('/phone/api/recap', { id }).catch(() => undefined);
    if (!r) return say('Can’t reach your PC (Tailscale off?)', true);
    if (!onStatus(r.status) && !r.body.ok) say(r.body.message ?? 'That didn’t work.', true);
  };

  const head = lastRow.current;
  return (
    <>
      <button className="link back" onClick={onBack}>
        ← Queue
      </button>
      <section className="card">
        <div className="session-head">
          <b>{head ? `${head.emoji} ${head.name}` : 'Session'}</b>
          {row && (
            <span className="state-chip">
              {row.icon} {row.word}
            </span>
          )}
        </div>
        {head && <div className="muted small">{head.title}</div>}
        {waits && (
          <div className="chips">
            <button className="pill" onClick={onSeen}>
              👁️ Seen
            </button>
          </div>
        )}
      </section>

      {detail === null ? (
        <p className="muted">Loading…</p>
      ) : detail === 'gone' ? (
        <p className="muted">That session isn’t there any more.</p>
      ) : detail === 'not-allowed' ? (
        <section className="card">
          <h2>💬 Read and answer</h2>
          <p>
            Your PC doesn’t let this phone do that yet. On the PC: <b>⚙ → 📱 Devices</b>, then tick <b>May read and answer Claude</b> next to this phone.
          </p>
          <p className="muted small">This page notices it by itself.</p>
        </section>
      ) : (
        <>
          {detail.asks.map((ask) =>
            ask.questions ? <QuestionCard key={ask.id} questions={ask.questions} sessionId={id} ask={ask} say={say} onStatus={onStatus} /> : <PermissionCard key={ask.id} sessionId={id} ask={ask} say={say} onStatus={onStatus} />,
          )}
          <section className="card">
            <h2>{detail.recap ? '🌰 Recap' : 'Claude’s last words'}</h2>
            {detail.recap ? (
              <>
                {detail.recap.needsFromYou && (
                  <p className="needs">
                    <b>Needs from you:</b> {detail.recap.needsFromYou}
                  </p>
                )}
                <ul className="recap">
                  {detail.recap.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            ) : (
              !replyOpen && <p className={detail.short ? '' : 'muted'}>{detail.short ?? 'Nothing here yet. The full reply may have more.'}</p>
            )}
            {detail.recapFailed && <p className="muted small">Moma couldn’t write a recap. Try again?</p>}
            <div className="chips">
              <button className="pill" aria-expanded={replyOpen} onClick={() => setReplyOpen(!replyOpen)}>
                {replyOpen ? 'Hide the full reply' : '📄 Full reply'}
              </button>
              {detail.recapping ? (
                <span className="muted small">🌰 Moma is writing a recap…</span>
              ) : (
                detail.canRecap && (
                  <button className="pill" onClick={askRecap}>
                    🌰 Request recap
                  </button>
                )
              )}
            </div>
            {replyOpen &&
              (reply === null ? (
                <p className="muted">Loading…</p>
              ) : reply ? (
                <div className="md" onClick={(e) => (e.target as Element).closest('a[data-local]') && e.preventDefault()} dangerouslySetInnerHTML={chatMd(reply)} />
              ) : (
                <p className="muted">Nothing from Claude yet.</p>
              ))}
          </section>

          <section className="card">
            <h2>💬 Your answer</h2>
            {detail.closed ? (
              <p className="hint">Its tab is closed on the PC, so Claude can’t get this now. Your words are kept there, in its 💬 box.</p>
            ) : detail.asks.length ? (
              <p className="muted small">Claude reads this after you answer the card above.</p>
            ) : detail.waits ? (
              <p className="hint">
                Claude has a question or a permission open on the PC. It reads your message only after that one is answered there.
                {detail.oldHooks && ' To answer those from here: on the PC, ❔ → 🔧 Prerequisites → Update, then restart your open sessions.'}
              </p>
            ) : (
              detail.busy && <p className="muted small">Claude is still working. It reads your message as soon as it can.</p>
            )}
            {detail.draft && (
              <p className="muted small">
                In its 💬 box on the PC: “{detail.draft}”{' '}
                {!text && (
                  <button className="link" onClick={() => setText(detail.draft!)}>
                    Use it
                  </button>
                )}
              </p>
            )}
            <p className="muted small">Claude sees this as a message from VS-Stagent. For a commit or a delete it may still wait for your OK on the PC.</p>
            <textarea className="field" rows={4} aria-label="Your answer" placeholder="Write to Claude" value={text} maxLength={20_000} onChange={(e) => setText(e.target.value)} />
            <button className="big send" disabled={busy || !text.trim()} onClick={send}>
              {busy ? 'Sending…' : detail.closed ? '💬 Keep it on the PC' : '📨 Send'}
            </button>
          </section>
        </>
      )}
    </>
  );
}
