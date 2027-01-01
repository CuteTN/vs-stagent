import { useEffect, useRef, useState } from 'react';
import { chatMd } from '../chatMd.ts';
import { onFileLink } from './files/Files.tsx';
import { api, post, useKept, useMessageId } from './api.ts';
import { NotAllowed } from './NotAllowed.tsx';
import { LiveCard, useTalk } from './LiveCard.tsx';
import { SentCard, type Sent } from './SentCard.tsx';
import { PcQuestionCard, PermissionCard, QuestionCard, type Ask } from './AskCard.tsx';
import { LaterCard, SendLater } from './LaterCard.tsx';
import type { AskQuestion, ScheduledView } from '../../shared/types.ts';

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
  onPc?: AskQuestion[];
  sent?: { last: Sent; earlier: number };
  scheduled: ScheduledView[];
  resetAt?: number;
  oldHooks: boolean;
}

interface Props {
  id: string;
  row?: SessionRow; // gone from the list when its tab closes
  changed: unknown; // a new view came in: look again
  waits: boolean;
  up: boolean; // the line to the PC is up
  say: (text: string, bad?: boolean) => void;
  onBack: () => void;
  onSeen: () => void;
  onFile: (name: string) => void; // a file name in Claude's words
  onFiles: (which: 'changed' | 'folder') => void;
  onStatus: (status: number) => boolean; // locked / not paired any more: true = handled
}

export function SessionPage({ id, row, changed, waits, up, say, onBack, onSeen, onFile, onFiles, onStatus }: Props) {
  const [detail, setDetail] = useState<Detail | 'not-allowed' | 'gone' | null>(null);
  const [reply, setReply] = useState<string | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [text, setText] = useKept(`answer:${id}`);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false); // ⏰ a time for it
  const message = useMessageId(`answer:${id}`);
  const [again, setAgain] = useState(0); // look again: you changed something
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
  }, [id, changed, again]);

  // what Claude says while it works, and how far your messages got, live
  const readable = !!detail && typeof detail === 'object' && !detail.closed;
  const { talk, expectWord } = useTalk(id, up && readable, onStatus, () => setDetail('not-allowed'));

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
    try {
      const r = await post<{ ok?: boolean; message?: string; kept?: boolean }>('/phone/api/answer', { id, text, messageId: message.of(text) });
      if (onStatus(r.status)) return;
      if (r.body.ok || r.body.kept) (setText(''), message.done(), setAgain((count) => count + 1), r.body.ok && expectWord());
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

  const later = { id, say, onStatus, onDone: () => setAgain((count) => count + 1) };
  const head = lastRow.current;
  const sent = (readable && talk?.sent) || (detail && typeof detail === 'object' ? detail.sent : undefined);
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
        <NotAllowed what="💬 Read and answer" />
      ) : (
        <>
          {detail.asks.map((ask) =>
            ask.questions ? <QuestionCard key={ask.id} questions={ask.questions} who="Claude" route="/phone/api/permit" target={{ id }} ask={ask} say={say} onStatus={onStatus} /> : <PermissionCard key={ask.id} who="Claude" route="/phone/api/permit" target={{ id }} ask={ask} say={say} onStatus={onStatus} />,
          )}
          {detail.onPc && <PcQuestionCard questions={detail.onPc} />}
          {readable && talk?.live ? (
            <LiveCard talk={talk} waits={detail.waits} onFile={onFile} />
          ) : (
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
                <div className="md" onClick={onFileLink(onFile)} dangerouslySetInnerHTML={chatMd(reply)} />
              ) : (
                <p className="muted">Nothing from Claude yet.</p>
              ))}
          </section>
          )}

          <section className="card">
            <h2>📄 Files</h2>
            <div className="chips">
              <button className="pill" onClick={() => onFiles('changed')}>
                🟩 Changed files
              </button>
              <button className="pill" onClick={() => onFiles('folder')}>
                📂 Browse
              </button>
            </div>
          </section>

          {sent && <SentCard id={id} last={sent.last} earlier={sent.earlier} closed={detail.closed} say={say} onStatus={onStatus} />}
          {detail.scheduled.length > 0 && <LaterCard messages={detail.scheduled} {...later} />}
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
            <p className="muted small">
              Claude sees this as a message from VS-Stagent. {detail.oldHooks ? 'For a commit or a delete it may still wait for your OK on the PC.' : 'Before a commit or a delete it may want your OK first: the question comes up as a card on this page.'}
            </p>
            <textarea className="field" rows={4} aria-label="Your answer" placeholder="Write to Claude" value={text} maxLength={20_000} onChange={(e) => setText(e.target.value)} />
            {(!picking || detail.closed) && (
            <button className="big send" disabled={busy || !text.trim()} onClick={send}>
              {busy ? 'Sending…' : detail.closed ? '💬 Keep it on the PC' : '📨 Send'}
            </button>
            )}
            {!detail.closed && <SendLater text={text} resetAt={detail.resetAt} messageId={() => message.of(text)} {...later} open={picking} setOpen={setPicking} onSet={() => (setText(''), message.done())} />}
          </section>
        </>
      )}
    </>
  );
}
