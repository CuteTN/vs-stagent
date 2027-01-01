import { useEffect, useRef, useState } from 'react';
import { post, useKept, useMessageId } from '../api.ts';

// 📱 💬 The message box under every file page (D-1197): the same words as in the box you came from, so you can look and write
// at once. What you typed there is here, and the other way round, until it's sent.

interface Props {
  askIn: string; // a session, or 'lazer'
  who: string;
  nameOfFile?: () => Promise<string>; // for [+ 📄]; none on a list
  say: (text: string, bad?: boolean) => void;
  onStatus: (status: number) => boolean;
}

export const draftOf = (askIn: string) => (askIn === 'lazer' ? 'lazer' : `answer:${askIn}`);

const LETTERS_PER_LINE = 28, MAX_ROWS = 6;

export function Composer({ askIn, who, nameOfFile, say, onStatus }: Props) {
  const [text, setText] = useKept(draftOf(askIn));
  const message = useMessageId(draftOf(askIn));
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const isLazer = askIn === 'lazer';

  // it grows with your words: what floats above it, and the page's end, move up with it
  useEffect(() => {
    const page = document.documentElement; // the toast needs it too
    const sizes = new ResizeObserver(() => page.style.setProperty('--composer', `${box.current?.offsetHeight ?? 0}px`));
    sizes.observe(box.current!);
    return () => sizes.disconnect();
  }, []);

  const send = async () => {
    setBusy(true);
    try {
      const r = await post<{ ok?: boolean; message?: string; kept?: boolean }>(isLazer ? '/phone/api/lazer/send' : '/phone/api/answer', { ...(isLazer ? {} : { id: askIn }), text, messageId: message.of(text) });
      if (onStatus(r.status)) return;
      if (r.body.ok || r.body.kept) (setText(''), message.done());
      say(r.body.message ?? (r.body.ok ? `📨 Sent to ${who}.` : 'That didn’t work.'), !r.body.ok);
    } catch {
      say('Can’t reach your PC. Your words are still here.', true);
    } finally {
      setBusy(false);
    }
  };
  const addName = async () => {
    const name = await nameOfFile!();
    setText(`${text.trimEnd()}${text.trim() ? ' ' : ''}${name} `);
    box.current?.querySelector('textarea')?.focus();
  };
  const rows = Math.min(MAX_ROWS, text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / LETTERS_PER_LINE)), 0));
  return (
    <div className="file-composer" ref={box}>
      {nameOfFile && (
        <button className="pill" aria-label="Add this file’s name to your message" disabled={busy} onClick={addName}>
          + 📄
        </button>
      )}
      <textarea className="field" rows={rows} aria-label={`Message to ${who}`} placeholder={`Write to ${who}`} value={text} maxLength={20_000} onChange={(e) => setText(e.target.value)} />
      <button className="pill yes" disabled={busy || !text.trim()} onClick={send}>
        {busy ? '…' : 'Send'}
      </button>
    </div>
  );
}
