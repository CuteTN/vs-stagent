import { useEffect, useState } from 'react';

// 📱 The phone app's line to the PC's phone door (server/phone.ts): /phone/api/* only

export type LockState = 'setup' | 'locked' | 'open';
export type Me = { paired: false } | { paired: true; name: string; lock: LockState };

export async function api<T>(path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  return { status: r.status, body: await r.json().catch(() => ({}) as T) };
}
export const post = <T = { ok?: boolean; message?: string; error?: string }>(path: string, body: unknown) => api<T>(path, body);

const messageIds = new Map<string, { text: string; id: string }>();
/** a number per message: the same words sent again after a lost answer carry the same one, so they arrive once. `name` = the
 *  box's, as in useKept: two boxes can show the same words */
export function useMessageId(name: string) {
  return {
    of: (text: string) => {
      if (messageIds.get(name)?.text !== text) messageIds.set(name, { text, id: Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('') });
      return messageIds.get(name)!.id;
    },
    done: () => void messageIds.delete(name),
  };
}

const KEPT = 'kept-text';
/** add words to a box you're typing in, from another page */
export function addToKept(name: string, words: string): void {
  const key = `typed:${name}`;
  const before = (sessionStorage.getItem(key) ?? '').trimEnd();
  sessionStorage.setItem(key, `${before}${before ? '\n' : ''}${words} `);
  window.dispatchEvent(new CustomEvent(KEPT, { detail: key }));
}

/** what you're typing survives the lock closing and a reload, until it's sent */
export function useKept(name: string): [string, (text: string) => void] {
  const key = `typed:${name}`;
  const [text, setText] = useState(() => sessionStorage.getItem(key) ?? '');
  useEffect(() => {
    const added = (e: Event) => (e as CustomEvent).detail === key && setText(sessionStorage.getItem(key) ?? '');
    window.addEventListener(KEPT, added);
    return () => window.removeEventListener(KEPT, added);
  }, [key]);
  return [
    text,
    (next) => {
      setText(next);
      if (next) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
      window.dispatchEvent(new CustomEvent(KEPT, { detail: key })); // the same box on the page underneath
    },
  ];
}
