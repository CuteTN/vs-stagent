import { useState } from 'react';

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

/** what you're typing survives the lock closing and a reload, until it's sent */
export function useKept(name: string): [string, (text: string) => void] {
  const key = `typed:${name}`;
  const [text, setText] = useState(() => sessionStorage.getItem(key) ?? '');
  return [
    text,
    (next) => {
      setText(next);
      if (next) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
    },
  ];
}
