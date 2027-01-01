import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TalkStep } from '../../server/phoneTalk.ts';
import { chatMd } from '../chatMd.ts';
import { onFileLink } from './files/Files.tsx';
import { useLine } from './line.ts';

// 📱 💬 Claude while it works: each message it writes, as soon as it's there (D-1196)

export type Talk = Omit<TalkStep, 'from'>;

export function useTalk(id: string, on: boolean, onStatus: (status: number) => boolean, onRefused: () => void): { talk: Talk | null; expectWord: () => void } {
  const [talk, setTalk] = useState<Talk | null>(null);
  const expectWord = useLine<TalkStep>({
    url: `/phone/api/talk?id=${encodeURIComponent(id)}`,
    event: 'talk',
    on,
    onStatus,
    onRefused,
    onStep: ({ from, said, ...rest }, first) =>
      setTalk((before) => {
        const changed = new Set(said.map((one) => one.number));
        const kept = first ? [] : (before?.said ?? []).filter((one) => one.number >= from && !changed.has(one.number));
        return { ...rest, said: [...kept, ...said].sort((one, other) => one.number - other.number) };
      }),
  });
  return { talk, expectWord };
}

const NEAR_END_PX = 60;
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function LiveCard({ talk, waits, onFile }: { talk: Talk; waits: boolean; onFile: (name: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef(true); // the newest stays in view, unless you scrolled up to read
  const newest = talk.said.at(-1)?.number;
  useLayoutEffect(() => {
    if (follow.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [newest]);
  const moved = () => {
    const { scrollHeight, clientHeight, scrollTop } = box.current!;
    follow.current = scrollHeight - clientHeight - scrollTop < NEAR_END_PX;
  };
  return (
    <section className="card">
      <h2>💬 Claude, live</h2>
      {talk.said.length > 0 && (
        <div className="live" ref={box} onScroll={moved} tabIndex={0} role="log" aria-label="What Claude says">
          {talk.said.map((one) => (
            <div key={one.number} className={one.ends ? 'live-before' : ''}>
              <div className="muted small">{one.ends ? `${clock(one.at)} · its last answer` : clock(one.at)}</div>
              <div className="md" onClick={onFileLink(onFile)} dangerouslySetInnerHTML={chatMd(one.text)} />
            </div>
          ))}
        </div>
      )}
      <Working since={talk.since} waits={waits} />
    </section>
  );
}

function Working({ since, waits }: { since?: number; waits: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  if (waits) return <p className="small">🔴 It waits for your answer.</p>;
  const seconds = since ? Math.max(0, Math.round((Date.now() - since) / 1000)) : 0;
  return (
    <p className="muted small">
      Claude is working
      <span className="dots" aria-hidden />
      {seconds >= 3 && ` ${seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`}`}
    </p>
  );
}
