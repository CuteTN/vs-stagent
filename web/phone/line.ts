import { useEffect, useRef, useState } from 'react';
import { api } from './api.ts';

// 📱 A live line to the PC (👽 Lazer's chat, a session's page). It can die without a word, like the main one (D-1106): the PC
// pings every 20 s, so silence = open a new one. And what you send shows up at once; if it doesn't, the line is dead (D-1192).

const DEAD_MS = 50_000, STALE_MS = 25_000, ECHO_MS = 4_000, RETRY_MS = 3_000;
/** may this phone use Claude? (an EventSource doesn't say why it was refused) */
export const ALLOWED_ROUTE = '/phone/api/lazer/allowed';

interface Line<Step> {
  url: string;
  event: string;
  on: boolean;
  onStep: (step: Step, first: boolean) => void; // first = this line starts with everything again
  onStatus: (status: number) => boolean;
  onRefused: () => void;
}

/** returns "I just sent something": nothing new within 4 s = a new line */
export function useLine<Step>({ url, event, on, ...given }: Line<Step>): () => void {
  const calls = useRef(given);
  calls.current = given;
  const [attempt, setAttempt] = useState(0);
  const lastWord = useRef(Date.now()); // from the PC, a ping too
  const lastStep = useRef(0);
  const echo = useRef<number | undefined>(undefined);
  const reopen = () => setAttempt((n) => n + 1);
  useEffect(() => {
    if (!on) return;
    const source = new EventSource(url);
    let first = true;
    let retry: number | undefined;
    lastWord.current = Date.now();
    source.addEventListener('ping', () => void (lastWord.current = Date.now()));
    const watch = window.setInterval(() => Date.now() - lastWord.current > DEAD_MS && reopen(), 5_000);
    const back = () => document.visibilityState === 'visible' && Date.now() - lastWord.current > STALE_MS && reopen();
    document.addEventListener('visibilitychange', back);
    source.addEventListener(event, (e) => {
      lastWord.current = lastStep.current = Date.now();
      calls.current.onStep(JSON.parse((e as MessageEvent).data) as Step, first);
      first = false;
    });
    source.onerror = () => {
      first = true;
      // refused, locked, or just a blink?
      void api<{ allowed?: boolean }>(ALLOWED_ROUTE).then(
        (r) => !calls.current.onStatus(r.status) && r.status === 403 && (source.close(), calls.current.onRefused()),
        () => undefined,
      );
      // given up by the browser while the main line is fine: open it again ourselves
      clearTimeout(retry);
      if (source.readyState === EventSource.CLOSED) retry = window.setTimeout(reopen, RETRY_MS);
    };
    return () => (clearTimeout(retry), clearInterval(watch), document.removeEventListener('visibilitychange', back), source.close());
  }, [url, event, on, attempt]);
  useEffect(() => () => clearTimeout(echo.current), []);
  return () => {
    const asked = Date.now();
    clearTimeout(echo.current);
    echo.current = window.setTimeout(() => lastStep.current < asked && reopen(), ECHO_MS);
  };
}
