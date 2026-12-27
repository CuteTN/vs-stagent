import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LazerItem } from '../../shared/types.ts';
import type { PhoneLazerItem, PhoneLazerStep } from '../../server/phoneLazer.ts';
import { chatMd } from '../chatMd.ts';
import { onFileLink } from './files/Files.tsx';
import { api, post, useKept, useMessageId } from './api.ts';
import { PermissionCard, QuestionCard } from './AskCard.tsx';
import { NotAllowed } from './NotAllowed.tsx';

// 📱 👽 Lazer's tab (Phase 30d, D-1128, D-1131): his one chat with its whole history, the same as on the PC. He gets your
// words, you get his, plus his Allow and question cards. Nothing is suggested here: name an item and he works on it.

type Chat = Pick<PhoneLazerStep, 'status' | 'error' | 'workingOn' | 'logs'> & { items: PhoneLazerItem[] };
const ROUTE = '/phone/api/lazer';
const NEAR_END_PX = 120, RETRY_MS = 3000;
// his line can die without a word, like the main one (D-1106): the PC pings every 20 s, so silence = open a new one.
// And what you send shows up in the chat at once; if it doesn't, the line is dead now (D-1192)
const DEAD_MS = 50_000, STALE_MS = 25_000, ECHO_MS = 4_000;

interface Props {
  up: boolean; // the line to the PC is up: a fresh one after a break opens his again too
  refresh: unknown; // something changed on the PC: if he wasn't allowed here, look again
  say: (text: string, bad?: boolean) => void;
  onStatus: (status: number) => boolean;
  onFile: (name: string) => void; // a file name in his words
  onFiles: () => void; // his own folder
}

function useLazerChat(up: boolean, refresh: unknown, onStatus: Props['onStatus']): { chat: Chat | null; allowed: boolean; expectWord: () => void } {
  const [chat, setChat] = useState<Chat | null>(null);
  const [allowed, setAllowed] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const lastWord = useRef(Date.now()); // from the PC, a ping too
  const lastStep = useRef(0); // something new in the chat
  const echo = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!up || !allowed) return;
    const source = new EventSource(`${ROUTE}/events`);
    let fresh = true;
    let retry: number | undefined;
    lastWord.current = Date.now();
    const reopen = () => setAttempt((n) => n + 1);
    source.addEventListener('ping', () => void (lastWord.current = Date.now()));
    const watch = window.setInterval(() => Date.now() - lastWord.current > DEAD_MS && reopen(), 5_000);
    const back = () => document.visibilityState === 'visible' && Date.now() - lastWord.current > STALE_MS && reopen();
    document.addEventListener('visibilitychange', back);
    source.addEventListener('lazer', (e) => {
      const { drop, from, items, ...rest } = JSON.parse((e as MessageEvent).data) as PhoneLazerStep;
      lastWord.current = lastStep.current = Date.now();
      const first = fresh;
      fresh = false;
      setChat((before) => ({ ...rest, items: [...(first ? [] : (before?.items ?? []).slice(drop, drop + from)), ...items] }));
    });
    source.onerror = () => {
      fresh = true; // the next line starts with the whole chat
      // refused, locked, or just a blink? (an EventSource doesn't say which)
      void api<{ allowed?: boolean }>(`${ROUTE}/allowed`).then(
        (r) => !onStatus(r.status) && r.status === 403 && (source.close(), setAllowed(false)),
        () => undefined,
      );
      // given up by the browser while the main line is fine: open it again ourselves
      clearTimeout(retry);
      if (source.readyState === EventSource.CLOSED) retry = window.setTimeout(reopen, RETRY_MS);
    };
    return () => (clearTimeout(retry), clearInterval(watch), document.removeEventListener('visibilitychange', back), source.close());
  }, [up, allowed, attempt]);
  useEffect(() => {
    if (allowed) return;
    void api(`${ROUTE}/allowed`).then((r) => !onStatus(r.status) && r.status === 200 && setAllowed(true), () => undefined);
  }, [refresh]);
  useEffect(() => () => clearTimeout(echo.current), []);
  const expectWord = () => {
    const asked = Date.now();
    clearTimeout(echo.current);
    echo.current = window.setTimeout(() => lastStep.current < asked && setAttempt((n) => n + 1), ECHO_MS);
  };
  return { chat, allowed, expectWord };
}

export function LazerPage({ up, refresh, say, onStatus, onFile, onFiles }: Props) {
  const { chat, allowed, expectWord } = useLazerChat(up, refresh, onStatus);
  const [text, setText] = useKept('lazer');
  const [busy, setBusy] = useState(false);
  const message = useMessageId();
  const follow = useRef(true); // new messages scroll into view, unless you scrolled up to read

  useEffect(() => {
    const moved = () => void (follow.current = document.documentElement.scrollHeight - window.innerHeight - window.scrollY < NEAR_END_PX);
    window.addEventListener('scroll', moved, { passive: true });
    return () => window.removeEventListener('scroll', moved);
  }, []);
  useLayoutEffect(() => {
    if (follow.current) window.scrollTo(0, document.documentElement.scrollHeight);
  }, [chat]);

  // the chat itself shows what worked: only a problem needs a word
  const sayProblem: Props['say'] = (text, bad) => bad && say(text, bad);

  if (!allowed) return <NotAllowed what="👽 Talk to Lazer" />;
  if (!chat) return <p className="muted">Loading the chat…</p>;

  const call = async (what: string, body: object, then?: () => void) => {
    setBusy(true);
    try {
      const r = await post(`${ROUTE}/${what}`, body);
      if (onStatus(r.status)) return;
      if (r.body.ok) then?.();
      else say(r.body.message ?? 'That didn’t work.', true);
    } catch {
      say('Can’t reach your PC. Your words are still here.', true);
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    follow.current = true;
    expectWord();
    void call('send', { text, messageId: message.of(text) }, () => (setText(''), message.done()));
  };

  return (
    <div className="lazer">
      <div className="session-head">
        <b>👽 Lazer</b>
        <button className="link lazer-files" onClick={onFiles}>
          📂 His files
        </button>
        <span className="state-chip">{chat.status === 'thinking' ? '💭 Thinking' : chat.status === 'waiting' ? '🔴 Needs you' : 'Ready'}</span>
      </div>
      {chat.workingOn && <p className="muted small clip">🪵 Working on {chat.workingOn}</p>}
      <div className="chat">
        {chat.items.length === 0 && <p className="muted">The same chat as on your PC. Ask him something, or name a task or session.</p>}
        {keyed(chat.items).map(([key, item]) => (
          <Line key={key} item={item} say={sayProblem} onStatus={onStatus} onFile={onFile} />
        ))}
        {chat.status === 'thinking' && <Thinking writing={chat.items.at(-1)?.kind === 'assistant'} />}
        {chat.error && <p className="error">{chat.error}</p>}
        {chat.logs.map((log) => (
          <p key={log.lid} className="muted small">
            🪵 Logged into {log.title}{' '}
            <button className="link" disabled={busy} onClick={() => call('undo-log', { lid: log.lid })}>
              Undo
            </button>
          </p>
        ))}
      </div>
      <div className="composer">
        <textarea
          className="field"
          rows={2}
          aria-label="Message to Lazer"
          placeholder={chat.status === 'waiting' ? 'Answer the card above first' : 'Talk to Lazer'}
          value={text}
          maxLength={20_000}
          onChange={(e) => setText(e.target.value)}
        />
        {chat.status === 'thinking' ? (
          <button className="pill" disabled={busy} onClick={() => call('stop', {})}>
            ⏹ Stop
          </button>
        ) : (
          <button className="pill yes" disabled={busy || chat.status === 'waiting' || !text.trim()} onClick={send}>
            Send
          </button>
        )}
      </div>
    </div>
  );
}

/** he got it and is on it: at the end of the chat, where you look. The clock says it isn't stuck (a first answer can take 10 s) */
function Thinking({ writing }: { writing: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.round((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="muted small thinking" role="status">
      👽 Lazer is {writing ? 'writing' : 'thinking'}
      <span className="dots" aria-hidden />
      {seconds >= 3 && ` ${seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`}`}
    </p>
  );
}

/** a name that stays when the oldest messages leave at the top: a half-filled card keeps what you picked */
function keyed(items: PhoneLazerItem[]): [string, PhoneLazerItem][] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const name = 'requestId' in item ? item.requestId : 'id' in item ? item.id : `${item.kind}-${item.at}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return [count ? `${name}-${count}` : name, item];
  });
}

const when = (at: number) => new Date(at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** only the messages that changed are drawn again: he writes word by word */
const Line = memo(
  function Line({ item, say, onStatus, onFile }: { item: PhoneLazerItem } & Pick<Props, 'say' | 'onStatus' | 'onFile'>) {
    switch (item.kind) {
      case 'user':
        return (
          <div className="bubble you">
            <div className="muted small">{when(item.at)}</div>
            {item.text}
            {item.files?.map((file) => (
              <div key={file} className="muted small">
                📎 {file.replace(/^uploads\/\d{8}-\d{6}-(?:\d+-)?/, '')}
              </div>
            ))}
          </div>
        );
      case 'assistant':
        return <div className="bubble md" onClick={onFileLink(onFile)} dangerouslySetInnerHTML={chatMd(item.text)} />;
      case 'tool':
        return <ToolLine item={item} />;
      case 'note':
        return <p className="muted small center">{item.text}</p>;
      case 'permission':
        if (item.outcome)
          return (
            <p className="muted small">
              🔐 {item.tool}: {item.input} <b>{item.outcome === 'allowed' ? 'allowed' : item.outcome === 'denied' ? 'denied' : 'gone'}</b>
            </p>
          );
        return <PermissionCard who="Lazer" route={`${ROUTE}/permit`} target={{}} ask={{ id: item.requestId, tool: item.tool, folder: '', fields: item.fields ?? [], tooLong: item.tooLong ?? !item.fields }} say={say} onStatus={onStatus} />;
      case 'question':
        if (item.outcome)
          return (
            <p className="muted small">
              {item.questions.map((q) => (
                <span key={q.question} className="block">
                  ❓ {q.question} <b>{item.answers?.[q.question] ?? (item.outcome === 'gone' ? 'gone' : 'skipped')}</b>
                </span>
              ))}
            </p>
          );
        return <QuestionCard who="Lazer" route={`${ROUTE}/permit`} target={{}} ask={{ id: item.requestId, tool: '', folder: '', fields: [] }} questions={item.questions} say={say} onStatus={onStatus} />;
    }
  },
  (before, after) => before.item === after.item,
);

/** what he did, on one line; a tap shows what came out */
function ToolLine({ item }: { item: Extract<LazerItem, { kind: 'tool' }> }) {
  const line = (
    <>
      {item.ok === undefined ? '⏳' : item.ok ? '✓' : '✗'} <b>{item.name}</b> {item.input}
    </>
  );
  if (!item.output) return <div className="muted small clip">{line}</div>;
  return (
    <details className="tool">
      <summary className="small">
        <span className="clip">{line}</span>
      </summary>
      <pre>{item.output}</pre>
    </details>
  );
}
