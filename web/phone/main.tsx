import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './phone.css';

// 📱 What your phone opens: https://<pc>.<tailnet>.ts.net (Phase 29b, wiki/devices.md). For now: pairing (D-1070,
// D-1083). Notifications come in 29c, the queue and the 5 actions in 29d. Talks only to /phone/api/* (the phone's own
// door, D-1080): it can't reach anything else on the PC.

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
      {err && <p className="error">{err}</p>}
      {!me && !err && <p className="muted">Looking for your PC…</p>}
      {me && !me.paired && <Pair onPaired={(name) => setMe({ paired: true, name })} />}
      {me?.paired && (
        <section className="card center">
          <div className="big-emoji">✅</div>
          <h2>Connected</h2>
          <p>
            This phone is <b>{me.name}</b> on your PC’s ⚙ 📱 Devices list. You can remove it there any time.
          </p>
          <p className="muted small">Notifications and your queue come next.</p>
        </section>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneApp />
  </StrictMode>,
);
