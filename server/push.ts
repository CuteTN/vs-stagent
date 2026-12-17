import { onNote, type Note } from './notifier.ts';
import { pushDevices, setPush } from './devices.ts';
import { sendPush, type PushResult } from './webpush.ts';

// 📱 🔔 Notes → your phones (Phase 29c, D-1064, D-1068, D-1077, D-1081). Each note the notifier sends goes to every
// device that switched notifications on. What the phone gets (the service worker shows it, web/public/sw.js):
//   title · body · tag (one notification per item: a newer one replaces it) · kind · item (what to open)
//   still: the tags that still wait, so the phone closes the rest (best effort, D-1081)
// A subscription the push service calls gone (404 / 410) is forgotten: that phone switches notifications on again.

export interface PushPayload {
  title: string;
  body: string;
  tag: string;
  kind: Note['kind'] | 'test';
  item?: string;
  still?: string[];
  cont?: 'auto' | 'now'; // ⛽ the notification's button (D-1102)
  test?: string; // 🩺 a connection test's id: the phone says when it arrived (D-1107)
  at: number;
}

const last: { at: number; device: string; ok: boolean; status: number; try: number; error?: string }[] = []; // 🔧 for GET /api/notify

// a push that didn't get out (the PC's internet blinked, the push service was busy) is tried again, so a note is never
// lost quietly: 15 s, 1 min, 5 min, 15 min later, unless a newer note for the same item went out meanwhile (D-1106)
export const RETRY_S = [15, 60, 300, 900];
const retryable = (r: PushResult) => !r.ok && !r.gone && (r.status === 0 || r.status === 429 || r.status >= 500);
const newest = new Map<string, number>(); // device|tag → the newest push's number
let seq = 0;

type PushDevice = ReturnType<typeof pushDevices>[number];

async function deliver(d: PushDevice, p: PushPayload, n: number, tries = 0): Promise<void> {
  const r = await sendPush(d.push, p, { topic: p.tag, urgency: 'high', ttlS: p.kind === 'break' ? 3600 : 86_400 });
  note(d.id, d.name, r, tries);
  if (!retryable(r) || tries >= RETRY_S.length) return;
  setTimeout(() => {
    if (newest.get(`${d.id}|${p.tag}`) !== n) return; // a newer one for this item says more
    const now = pushDevices().find((x) => x.id === d.id);
    if (now?.push.endpoint === d.push.endpoint) void deliver(now, p, n, tries + 1);
  }, RETRY_S[tries] * 1000).unref();
}

async function toAll(p: PushPayload): Promise<void> {
  await Promise.all(
    pushDevices().map((d) => {
      const n = ++seq;
      newest.set(`${d.id}|${p.tag}`, n);
      return deliver(d, p, n);
    }),
  );
}

function note(id: string, name: string, r: PushResult, tries = 0): void {
  last.unshift({ at: Date.now(), device: name, ok: r.ok, status: r.status, try: tries + 1, ...(r.error ? { error: r.error } : {}) });
  last.length = Math.min(last.length, 20);
  if (r.gone) setPush(id, undefined);
  if (!r.ok) console.error(`📱 push to ${name} failed: ${r.status} ${r.error ?? ''}`);
}

const payloadOf = (n: Note): PushPayload => ({
  title: n.title.slice(0, 120),
  body: n.body.slice(0, 300),
  tag: n.tag.slice(0, 80),
  kind: n.kind,
  ...(n.item ? { item: n.item } : {}),
  ...(n.still ? { still: n.still.slice(0, 50).map((t) => t.slice(0, 80)) } : {}),
  ...(n.cont ? { cont: n.cont } : {}),
  at: n.at,
});

export function initPush(): void {
  onNote((n) => void toAll(payloadOf(n)));
}

// plain and specific on purpose: Chrome on Android hides notifications that read like ads ("possible spam")
const hhmm = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** [🩺 Test connection] on the phone (D-1107): one push to just that device, right now (at the PC or not). `test` comes
 *  back with it, so the phone's service worker can tell the page "this one arrived" */
export async function testPush(deviceId: string, test?: string): Promise<PushResult> {
  const d = pushDevices().find((x) => x.id === deviceId);
  if (!d) return { ok: false, status: 0, gone: false, error: 'Notifications are off on this device.' };
  const r = await sendPush(d.push, { title: `Connection test · ${hhmm()}`, body: `Your PC reached ${d.name}. Real ones come when a session waits for you while you’re away.`, tag: 'test', kind: 'test', at: Date.now(), ...(test ? { test } : {}) } satisfies PushPayload, { topic: 'test' });
  note(d.id, d.name, r);
  return r;
}

/** 🔧 the last pushes and how they went */
export const pushLog = () => last;
