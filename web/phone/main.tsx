import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './phone.css';
import { CAP_WORD, capLine, resetWords } from '../../shared/capped.ts';
import type { CappedView } from '../../shared/types.ts';

// 📱 What your phone opens: https://<pc>.<tailnet>.ts.net (Phase 29b…29d, wiki/devices.md): pairing (D-1070, D-1083),
// notifications (29c: a service worker + Web Push), then your queue and 5 actions (29d, D-1076). Talks only to
// /phone/api/* (the phone's own door, D-1080): it can't reach anything else on the PC.

type Me = { paired: false } | { paired: true; name: string };
type Step = { kind: 'idle' } | { kind: 'asking' } | { kind: 'waiting'; id: string; code: string; until: number } | { kind: 'done'; name: string } | { kind: 'error'; message: string };

const isIos = /iPhone|iPad/.test(navigator.userAgent);
const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const POLL_MS = 2000, TTL_MS = 2 * 60_000;

async function api<T>(path: string, post = false): Promise<{ status: number; body: T }> {
  const r = await fetch(path, { method: post ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: post ? { 'content-type': 'application/json' } : {}, body: post ? '{}' : undefined });
  return { status: r.status, body: await r.json().catch(() => ({}) as T) };
}

const STATUS_TEXT: Record<string, string> = {
  denied: 'Your PC said no. If that was you by mistake, ask again.',
  expired: 'Nobody answered on the PC in 2 minutes. Ask again when you’re at it.',
  cancelled: 'Another device asked at the same time, so both were stopped. Ask again.',
  unknown: 'That request is gone (the PC restarted?). Ask again.',
};

function Pair({ onPaired }: { onPaired: (name: string) => void }) {
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [now, setNow] = useState(Date.now());
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);

  const ask = async () => {
    setStep({ kind: 'asking' });
    try {
      const r = await api<{ id?: string; code?: string; error?: string }>('/phone/api/pair', true);
      if (r.status !== 200 || !r.body.id) return setStep({ kind: 'error', message: r.body.error ?? 'The PC didn’t answer. Is VS-Stagent running?' });
      const id = r.body.id;
      setStep({ kind: 'waiting', id, code: r.body.code!, until: Date.now() + TTL_MS });
      clearInterval(timer.current);
      timer.current = window.setInterval(async () => {
        setNow(Date.now());
        const s = await api<{ status: string; name?: string }>(`/phone/api/pair?id=${encodeURIComponent(id)}`).catch(() => undefined);
        if (!s || s.body.status === 'waiting') return;
        clearInterval(timer.current);
        if (s.body.status === 'approved') return setStep({ kind: 'done', name: s.body.name ?? 'this phone' }), onPaired(s.body.name ?? 'this phone');
        setStep({ kind: 'error', message: STATUS_TEXT[s.body.status] ?? STATUS_TEXT.unknown });
      }, POLL_MS);
    } catch {
      setStep({ kind: 'error', message: 'Can’t reach your PC. Is Tailscale on, here and on the PC?' });
    }
  };

  if (step.kind === 'waiting') {
    const left = Math.max(0, Math.round((step.until - now) / 1000));
    return (
      <section className="card center">
        <p className="muted">Your PC is asking you now. Press <b>Approve</b> there if it shows the same code:</p>
        <div className="code">{step.code}</div>
        <p className="muted small">
          Waiting… {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </p>
      </section>
    );
  }
  return (
    <section className="card">
      <h2>Connect this phone</h2>
      <p>Your PC decides: nothing is shared until you press <b>Approve</b> on it.</p>
      {isIos && !installed && (
        <p className="hint">
          📲 On iPhone, first tap <b>Share → Add to Home Screen</b>, open VS-Stagent from there, and connect inside it: iPhone keeps the app’s sign-in apart from Safari’s, and notifications only work there.
        </p>
      )}
      {step.kind === 'error' && <p className="error">{step.message}</p>}
      <button className="big" disabled={step.kind === 'asking'} onClick={ask}>
        {step.kind === 'asking' ? 'Asking…' : '📱 Ask my PC'}
      </button>
    </section>
  );
}

// ---- 29c: notifications ---------------------------------------------------------------------------------------------
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const swReady = canPush ? navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready) : Promise.resolve(undefined);

async function post<T = { ok?: boolean; message?: string; error?: string }>(path: string, body: unknown): Promise<{ status: number; body: T }> {
  const r = await fetch(path, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({}) as T) };
}

type NotifyState = 'checking' | 'unsupported' | 'install-first' | 'blocked' | 'off' | 'on' | 'busy';

function Notify({ say, link }: { say: (m: string, bad?: boolean) => void; link: Link }) {
  const [st, setSt] = useState<NotifyState>('checking');
  const look = async () => {
    if (isIos && !installed) return setSt('install-first');
    if (!canPush) return setSt('unsupported');
    if (Notification.permission === 'denied') return setSt('blocked');
    const reg = await swReady;
    const sub = await reg?.pushManager.getSubscription();
    const srv = await api<{ on: boolean; endpoint?: string }>('/phone/api/push');
    if (sub && srv.body.endpoint !== sub.endpoint && Notification.permission === 'granted') {
      await post('/phone/api/push', { sub: sub.toJSON() }); // the PC forgot it (or another phone had it): tell it again
      return setSt('on');
    }
    setSt(sub && srv.body.on ? 'on' : 'off');
  };
  useEffect(() => void look().catch(() => setSt('off')), []);

  const turnOn = async () => {
    setSt('busy');
    try {
      if ((await Notification.requestPermission()) !== 'granted') return setSt(Notification.permission === 'denied' ? 'blocked' : 'off');
      const reg = (await swReady)!;
      const { body } = await api<{ key: string }>('/phone/api/push');
      const old = await reg.pushManager.getSubscription();
      const sub = old ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: body.key }));
      const r = await post('/phone/api/push', { sub: sub.toJSON() });
      if (r.status !== 200) throw new Error(r.body.error ?? 'The PC said no.');
      setSt('on');
      say('🔔 Notifications are on. Try “Test connection”.');
    } catch (e) {
      setSt('off');
      say(`Couldn’t switch them on: ${(e as Error).message}`, true);
    }
  };
  const turnOff = async () => {
    setSt('busy');
    const reg = await swReady;
    await (await reg?.pushManager.getSubscription())?.unsubscribe().catch(() => undefined);
    await post('/phone/api/push', { off: true }).catch(() => undefined);
    setSt('off');
  };
  const conn = useConnTest(st === 'on', link);

  if (st === 'on')
    return (
      <div className="notify-on small">
        🔔 Notifications are on: they come when you’re away from the PC.{' '}
        <button className="link" disabled={conn.running} onClick={conn.run}>
          {conn.running ? 'Testing…' : '🩺 Test connection'}
        </button>{' '}
        ·{' '}
        <button className="link" onClick={turnOff}>
          Turn off
        </button>
        <ConnRows rows={conn.rows} />
        {!isIos && (
          // Android's battery saver is what makes notifications late and Tailscale fall asleep (D-1106)
          <details className="tips">
            <summary>Late, or “Can’t reach your PC” often?</summary>
            <ul>
              <li>
                <b>Settings → Apps → Chrome → Battery → Unrestricted</b> (notifications come on time).
              </li>
              <li>
                <b>The same for Tailscale</b>, and in Tailscale’s VPN settings switch on <b>Always-on VPN</b> (the app can reach your PC).
              </li>
              <li>Samsung: also take both out of <b>Battery → Background usage limits → Sleeping / Deep sleeping apps</b>.</li>
            </ul>
          </details>
        )}
      </div>
    );
  return (
    <section className="card">
      <h2>🔔 Notifications</h2>
      {st === 'install-first' && (
        <p className="hint">
          📲 On iPhone, notifications only work in the installed app: tap <b>Share → Add to Home Screen</b>, open VS-Stagent from there, and switch them on inside it.
        </p>
      )}
      {st === 'unsupported' && <p className="muted">This browser can’t get notifications. On Android, open this page in Chrome.</p>}
      {st === 'blocked' && <p className="muted">Notifications are blocked for this app: allow them in the phone’s settings (Apps → VS-Stagent / your browser → Notifications), then come back.</p>}
      {(st === 'off' || st === 'busy' || st === 'checking') && (
        <>
          <p>Get a buzz when a session waits for you, a reminder is due or a break is over, while you’re away from the PC.</p>
          <button className="big" disabled={st !== 'off'} onClick={turnOn}>
            {st === 'busy' ? 'Switching on…' : st === 'checking' ? 'Checking…' : '🔔 Turn on notifications'}
          </button>
        </>
      )}
      <p className="small muted conn-line">
        <button className="link" disabled={conn.running} onClick={conn.run}>
          {conn.running ? 'Testing…' : '🩺 Test connection'}
        </button>
      </p>
      <ConnRows rows={conn.rows} />
    </section>
  );
}

// 🩺 [Test connection] (D-1107): the three ways your PC and this phone talk, one row each
//   📶 this phone → your PC (Tailscale): how long a question takes
//   🔄 live updates: is the page's live line up
//   🔔 your PC → this phone (Google's push, no Tailscale): a test notification, timed until it really arrives here
type ConnRow = { k: 'reach' | 'live' | 'push'; icon: '…' | '✓' | '✗' | '–'; text: string };
const ARRIVE_MS = 20_000, LATE_MS = 120_000;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function useConnTest(pushOn: boolean, link: Link): { run: () => void; running: boolean; rows: ConnRow[] } {
  const [rows, setRows] = useState<ConnRow[]>([]);
  const [running, setRunning] = useState(false);
  const linkRef = useRef(link);
  linkRef.current = link;
  const runNo = useRef(0);

  const run = async () => {
    const me_ = ++runNo.current; // a late answer from an older test never writes over this one
    const set = (r: ConnRow) => me_ === runNo.current && setRows((rs) => rs.map((x) => (x.k === r.k ? r : x)));
    setRunning(true);
    setRows([
      { k: 'reach', icon: '…', text: '📶 This phone → your PC' },
      { k: 'live', icon: '…', text: '🔄 Live updates' },
      { k: 'push', icon: '…', text: '🔔 Your PC → this phone' },
    ]);
    try {
      // 1. a question over Tailscale
      const t0 = performance.now();
      const me = await fetch('/phone/api/me', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => undefined);
      if (!me || !me.ok) {
        set({ k: 'reach', icon: '✗', text: '📶 This phone → your PC: no answer. Is Tailscale on, on this phone? Is VS-Stagent running on the PC?' });
        set({ k: 'live', icon: '–', text: '🔄 Live updates: need the PC first' });
        set({ k: 'push', icon: '–', text: '🔔 Your PC → this phone: needs the PC first (it’s the PC that sends)' });
        return;
      }
      set({ k: 'reach', icon: '✓', text: `📶 This phone → your PC: ${Math.round(performance.now() - t0)} ms` });

      // 2. the live line (useLive): wait a moment for it if it's just reconnecting
      for (let i = 0; i < 10 && linkRef.current.down !== null; i++) await new Promise((r) => setTimeout(r, 500));
      const l = linkRef.current;
      set(
        l.down === null
          ? { k: 'live', icon: '✓', text: '🔄 Live updates: on' }
          : { k: 'live', icon: '✗', text: `🔄 Live updates: reconnecting${l.lastAt ? ` (what you see is from ${hhmm(l.lastAt)})` : ''}` },
      );

      // 3. a real notification, timed until the service worker here says it arrived
      if (!pushOn) return set({ k: 'push', icon: '–', text: '🔔 Your PC → this phone: notifications are off on this phone' });
      const id = Math.random().toString(36).slice(2, 12);
      const t1 = performance.now();
      let arrived = 0;
      const got = new Promise<void>((done) => {
        const onMsg = (e: MessageEvent) => {
          if (e.data?.type !== 'test-arrived' || e.data.id !== id) return;
          arrived = performance.now() - t1;
          navigator.serviceWorker?.removeEventListener('message', onMsg);
          done();
        };
        navigator.serviceWorker?.addEventListener('message', onMsg);
        setTimeout(() => navigator.serviceWorker?.removeEventListener('message', onMsg), LATE_MS);
      });
      const r = await post('/phone/api/push/test', { test: id }).catch(() => undefined);
      if (r?.status !== 200)
        return set({
          k: 'push',
          icon: '✗',
          text: `🔔 Your PC → this phone: ${!r ? 'no answer from your PC' : r.status === 502 ? `Google didn’t take it (${r.body.error ?? 'no reason given'})` : `your PC said no (${r.body.error ?? `HTTP ${r.status}`})`}`,
        });
      set({ k: 'push', icon: '…', text: '🔔 Your PC → this phone: Google took it, waiting for it here…' });
      await Promise.race([got, new Promise((r) => setTimeout(r, ARRIVE_MS))]);
      if (arrived) return set({ k: 'push', icon: '✓', text: `🔔 Your PC → this phone: arrived in ${secs(arrived)}` });
      set({ k: 'push', icon: '✗', text: `🔔 Your PC → this phone: Google took it, but it hasn’t come in ${ARRIVE_MS / 1000} s. Android’s battery saver? (see the tips)` });
      // a late one still counts, and says how late
      void got.then(() => set({ k: 'push', icon: '✗', text: `🔔 Your PC → this phone: came, but late (${secs(arrived)}). Android’s battery saver? (see the tips)` }));
    } finally {
      setRunning(false);
    }
  };
  return { run: () => void run(), running, rows };
}

function ConnRows({ rows }: { rows: ConnRow[] }) {
  if (!rows.length) return null;
  const done = rows.every((r) => r.icon !== '…');
  const allOk = done && rows.every((r) => r.icon === '✓');
  return (
    <ul className="conn">
      {rows.map((r) => (
        <li key={r.k} className={r.icon === '✗' ? 'bad' : r.icon === '✓' ? 'good' : ''}>
          <span className="conn-icon">{r.icon}</span> {r.text}
        </li>
      ))}
      {allOk && <li className="all">All good: your PC can reach you while you’re away.</li>}
    </ul>
  );
}

// ---- 29d: your queue + the 5 actions -------------------------------------------------------------------------------
interface View {
  waiting: { id: string; emoji: string; name: string; what: string; title: string; since: number }[];
  reminders: { id: string; title: string }[];
  capped?: { id: string; emoji: string; name: string; title: string; c: CappedView }[]; // ⛽ Phase 29e
  sessions?: { id: string; emoji: string; name: string; title: string; icon: string; word: string; since?: number }[]; // every live session + its state
  next: { id: string; kind: 'session' | 'task'; label: string; state: string; due?: string }[];
  doing: { id: string; title: string }[];
  bank: number;
  brk: { until: number; min: number } | null;
  ghost: { start: number } | null;
  dump: number;
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const mins = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

// The live line to the PC (D-1106). The PC says something at least every 20 s (a ping), so silence = a dead line, even
// one the phone never reported (Wi-Fi ↔ mobile data, Tailscale asleep): past DEAD_MS it's dropped and opened again.
// Coming back to the app opens a fresh line at once instead of waiting for the old one to notice. The warning waits
// GRACE_MS: a quick reconnect isn't news; a real one says since when your view is old.
const DEAD_MS = 50_000, FRESH_MS = 25_000, GRACE_MS = 8_000, RETRY_MS = 10_000;
type Link = { down: number | null; lastAt: number };

function useLive(onGone: () => void): { view: View | null; link: Link } {
  const [view, setView] = useState<View | null>(null);
  const [link, setLink] = useState<Link>({ down: null, lastAt: 0 });
  useEffect(() => {
    let es: EventSource | undefined;
    let lastAt = Date.now(), openedAt = 0, down: number | null = null;
    const show = () => setLink({ down, lastAt });
    const alive = () => {
      lastAt = Date.now();
      if (down !== null) (down = null), show();
    };
    const lost = () => {
      if (down === null) (down = Date.now()), show();
    };
    const open = () => {
      es?.close();
      openedAt = Date.now();
      es = new EventSource('/phone/api/events');
      es.addEventListener('view', (e) => (setView(JSON.parse((e as MessageEvent).data)), alive()));
      es.addEventListener('ping', alive);
      es.onerror = () => {
        lost();
        // removed on the PC? then this phone isn't paired any more
        api<Me>('/phone/api/me')
          .then((r) => !r.body.paired && (es?.close(), onGone()))
          .catch(() => undefined);
      };
    };
    open();
    const check = () => {
      const now = Date.now();
      if (now - lastAt > DEAD_MS) lost();
      const dead = now - lastAt > DEAD_MS || es?.readyState === EventSource.CLOSED;
      if (dead && now - openedAt > RETRY_MS) open();
    };
    const tick = window.setInterval(check, 5000);
    // phones pause a page in the background: when it's in front again (or the network is back), a fresh line at once
    // (notifications stay: opening the app never clears them, D-1105)
    const back = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastAt < FRESH_MS) return;
      lost();
      open();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    window.addEventListener('pageshow', back);
    return () => {
      es?.close();
      clearInterval(tick);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
      window.removeEventListener('pageshow', back);
    };
  }, []);
  return { view, link };
}

/** the warning, only once a reconnect takes longer than a blink; it says how old what you see is */
function LinkNote({ link }: { link: Link }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (link.down === null) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [link.down]);
  if (link.down === null || now - link.down < GRACE_MS) return null;
  const old = link.lastAt ? ` What you see is from ${hhmm(link.lastAt)}.` : '';
  if (now - link.down < 30_000) return <p className="offline soft">Reconnecting to your PC…{old}</p>;
  return (
    <p className="offline">
      Can’t reach your PC: is Tailscale on, on this phone? Trying again…{old}
      <br />
      <span className="small">Notifications don’t use this line: they come through Google, so they still arrive.</span>
    </p>
  );
}

function Home({ name, onGone }: { name: string; onGone: () => void }) {
  const { view, link } = useLive(onGone);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [focus, setFocus] = useState<string | null>(new URLSearchParams(location.search).get('item'));
  const [dump, setDump] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const say = (text: string, bad = false) => {
    setToast({ text, bad });
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  };
  useEffect(() => {
    // a tap on a notification while the app is open: the service worker says which item
    const onMsg = (e: MessageEvent) => e.data?.type === 'open' && setFocus(e.data.item ?? null);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => {
    if (focus && view) document.getElementById(`item-${focus}`)?.scrollIntoView({ block: 'center' });
  }, [focus, !!view]);

  const act = async (body: Record<string, unknown>, then?: () => void) => {
    setBusy(true);
    try {
      const r = await post('/phone/api/act', body);
      if (r.status === 401) return onGone();
      if (r.body.ok) (then?.(), r.body.message && say(r.body.message));
      else say(r.body.message ?? 'That didn’t work.', true);
    } catch {
      say('Can’t reach your PC (Tailscale off?)', true);
    } finally {
      setBusy(false);
    }
  };

  const v = view;
  const chips = v ? [...new Set([5, 10, 15, v.bank])].filter((m) => m >= 1 && m <= v.bank).sort((a, b) => a - b) : [];
  return (
    <>
      <LinkNote link={link} />
      <Notify say={say} link={link} />
      {!v ? (
        <p className="muted">Loading your queue…</p>
      ) : (
        <>
          <section className="card">
            <h2>Waiting for you</h2>
            {v.waiting.length === 0 && v.reminders.length === 0 && <p className="muted">Nothing waits for you. 🎉</p>}
            <ul className="rows">
              {v.waiting.map((w) => (
                <li key={w.id} id={`item-${w.id}`} className={focus === w.id ? 'focus' : ''}>
                  <div className="row-main">
                    <b>
                      {w.emoji} {w.name}
                    </b>{' '}
                    {w.what} <span className="muted">· {mins(w.since)}</span>
                    <div className="muted small clip">{w.title}</div>
                  </div>
                  <button className="pill" disabled={busy} onClick={() => act({ action: 'seen', id: w.id })}>
                    👁️ Seen
                  </button>
                </li>
              ))}
              {v.reminders.map((r) => (
                <li key={r.id} id={`item-${r.id}`} className={focus === r.id ? 'focus' : ''}>
                  <div className="row-main">🎗️ {r.title}</div>
                </li>
              ))}
            </ul>
          </section>

          {!!v.capped?.length && (
            // ⛽ stopped by the usage limit: one button each; ▶ only on buttons, never on the status line (D-1102)
            <section className="card">
              <h2>{CAP_WORD}</h2>
              <ul className="rows">
                {v.capped.map((x) => {
                  const { text, button } = capLine(x.c);
                  return (
                    <li key={x.id} id={`item-${x.id}`} className={focus === x.id ? 'focus' : ''}>
                      <div className="row-main">
                        <b>
                          {x.emoji} {x.name}
                        </b>{' '}
                        <span className="muted">· {resetWords(x.c)}</span>
                        <div className="muted small clip">{x.title}</div>
                        {text && <div className="small cap-text">{text}</div>}
                      </div>
                      {(button === 'auto' || button === 'now') && (
                        <button className="pill" disabled={busy} onClick={() => act({ action: 'cont', id: x.id })}>
                          {button === 'now' ? (
                            '▶ Continue'
                          ) : (
                            <>
                              <span className="wide">▶ Auto continue</span>
                              <span className="narrow">▶ Auto cont</span>
                            </>
                          )}
                        </button>
                      )}
                      {button === 'cancel' && (
                        <button className="pill" disabled={busy} aria-label="Cancel Auto continue" onClick={() => act({ action: 'cont-cancel', id: x.id })}>
                          ✕
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {!!v.sessions?.length && (
            // 📱 every open session and what it's doing, in the PC card's words
            <section className="card">
              <h2>Sessions</h2>
              <ul className="rows">
                {v.sessions.map((x) => (
                  <li key={x.id} className={focus === x.id ? 'focus' : ''}>
                    <div className="row-main">
                      <b>
                        {x.emoji} {x.name}
                      </b>
                      <div className="muted small clip">{x.title}</div>
                    </div>
                    <span className="state-chip">
                      {x.icon} {x.word}
                      {x.since ? <span className="muted"> · {mins(x.since)}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {v.doing.length > 0 && (
            <section className="card">
              <h2>Doing now</h2>
              <ul className="rows">
                {v.doing.map((t) => (
                  <li key={t.id} id={`item-${t.id}`} className={focus === t.id ? 'focus' : ''}>
                    <div className="row-main clip">📝 {t.title}</div>
                    <button className="pill" disabled={busy} onClick={() => act({ action: 'pause', id: t.id })}>
                      ⏸ Pause
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h2>💟 Break</h2>
            {v.brk ? (
              <>
                <p>
                  On a {v.brk.min}-min break until <b>{hhmm(v.brk.until)}</b>.
                </p>
                <button className="pill" disabled={busy} onClick={() => act({ action: 'end-break' })}>
                  I’m back
                </button>
              </>
            ) : v.bank > 0 ? (
              <>
                <p>
                  <b>{v.bank} min</b> in your bank. Take:
                </p>
                <div className="chips">
                  {chips.map((m) => (
                    <button key={m} className="pill" disabled={busy} onClick={() => act({ action: 'break', min: m })}>
                      {m === v.bank && m > 15 ? `All ${m} min` : `${m} min`}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="muted">Your bank is empty: finish something to earn break minutes.</p>
            )}
          </section>

          <section className="card">
            <h2>👻 Ghost</h2>
            {v.ghost ? (
              <>
                <p>
                  Haunted since <b>{hhmm(v.ghost.start)}</b> ({mins(v.ghost.start)}).
                </p>
                <input className="field" placeholder="Who or what was it? (optional)" value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} />
                <button className="pill" disabled={busy} onClick={() => act({ action: 'ghost-stop', ...(why.trim() ? { text: why } : {}) }, () => setWhy(''))}>
                  👻 It’s gone
                </button>
              </>
            ) : (
              <>
                <p className="muted small">Something pulled you away without warning? Start one; the time it takes gets counted.</p>
                <button className="pill" disabled={busy} onClick={() => (!v.brk || confirm('A ghost during your break? The break ends first.')) && act({ action: 'ghost-start' })}>
                  👻 A ghost
                </button>
              </>
            )}
          </section>

          <section className="card">
            <h2>📬 Brain dump</h2>
            <textarea className="field" rows={3} placeholder="Out of your head, sorted later on the PC" value={dump} maxLength={2000} onChange={(e) => setDump(e.target.value)} />
            <div className="chips">
              <button className="pill" disabled={busy || !dump.trim()} onClick={() => act({ action: 'dump', text: dump }, () => setDump(''))}>
                📬 Dump it
              </button>
              {v.dump > 0 && <span className="muted small">{v.dump} waiting to be sorted</span>}
            </div>
          </section>

          {v.next.length > 0 && (
            <section className="card">
              <h2>Up next</h2>
              <ul className="rows">
                {v.next.map((i) => (
                  <li key={i.id} id={`item-${i.id}`} className={focus === i.id ? 'focus' : ''}>
                    <div className="row-main clip">
                      {i.label}
                      {i.due && <span className="muted small"> · due {i.due}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="foot">
            This phone is <b>{name}</b> on your PC’s ⚙ 📱 Devices list. Everything else stays on the PC.
          </p>
        </>
      )}
      {toast && <div className={`toast ${toast.bad ? 'bad' : ''}`}>{toast.text}</div>}
    </>
  );
}

// 📲 Android / desktop Chrome: when the page can be installed, Chrome hands us its install prompt; we keep it for our own
// button (Chrome's own bar stays hidden for months once dismissed). iPhone has no such prompt: Share → Add to Home Screen
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installPrompt: InstallPrompt | undefined;
const installListeners = new Set<() => void>();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  installListeners.forEach((fn) => fn());
});
window.addEventListener('appinstalled', () => ((installPrompt = undefined), installListeners.forEach((fn) => fn())));

function InstallButton() {
  const [, redraw] = useState(0);
  useEffect(() => {
    const fn = () => redraw((n) => n + 1);
    installListeners.add(fn);
    return () => void installListeners.delete(fn);
  }, []);
  if (!installPrompt || installed) return null;
  const go = async () => {
    const p = installPrompt!;
    await p.prompt();
    await p.userChoice.catch(() => undefined);
    installPrompt = undefined;
    redraw((n) => n + 1);
  };
  return (
    <button className="big install" onClick={go}>
      📲 Install the app
    </button>
  );
}

function PhoneApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<Me>('/phone/api/me')
      .then((r) => setMe(r.body))
      .catch(() => setErr('Can’t reach your PC. Is Tailscale on, here and on the PC?'));
  }, []);
  return (
    <main>
      <h1>
        <span className="logo">🛸</span> VS-Stagent
      </h1>
      <InstallButton />
      {err && <p className="error">{err}</p>}
      {!me && !err && <p className="muted">Looking for your PC…</p>}
      {me && !me.paired && <Pair onPaired={(name) => setMe({ paired: true, name })} />}
      {me?.paired && <Home name={me.name} onGone={() => setMe({ paired: false })} />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneApp />
  </StrictMode>,
);
