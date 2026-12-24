import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import qrcode from 'qrcode-generator';
import { post } from './bits.tsx';
import { NavLink } from './NavLink.tsx';
import { go, href } from './router.ts';

// 📱 Devices, on the PC (Phase 29b, wiki/devices.md): the ⚙ 📱 Devices section (Tailscale setup, the QR, your
// devices with [Remove]), the 📱 header button that goes there (D-1071), and the "A new device wants in" popup with
// [Approve] [Deny] (D-1070, D-1083). The phone's own page is web/phone/.

export interface Tailscale {
  installed: boolean;
  running: boolean;
  host?: string;
  serving: boolean;
  error?: string;
  fake?: boolean;
}
export interface DeviceRow {
  id: string;
  name: string;
  addedAt: number;
  lastSeenAt?: number;
  notifications?: boolean; // 🔔 switched on in its app (29c)
  claude?: boolean; // 💬 [May use Claude and see its files] (30b)
  locked?: boolean; // 🔐 its fingerprint lock is set up (30b)
}
export interface Waiting {
  code: string;
  name: string;
  expiresInS: number;
  at: number;
}
interface DevicesApi {
  tailscale: Tailscale;
  devices: DeviceRow[];
  waiting: Waiting | null;
  serveCommand: string;
}

/** the live part (SSE `devices`, forwarded by App as a window event): who's waiting, your devices */
export function useDevicesLive(): { waiting: Waiting | null; devices: DeviceRow[] | null } {
  const [live, setLive] = useState<{ waiting: Waiting | null; devices: DeviceRow[] | null }>({ waiting: null, devices: null });
  useEffect(() => {
    const on = (e: Event) => setLive((e as CustomEvent).detail);
    window.addEventListener('stagent:devices', on);
    return () => window.removeEventListener('stagent:devices', on);
  }, []);
  return live;
}

const ago = (t?: number) => {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** a QR as plain SVG squares: no innerHTML */
function Qr({ text }: { text: string }) {
  const cells = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    const out: [number, number][] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) out.push([c, r]);
    return { n, out };
  }, [text]);
  const m = 2; // quiet zone, in cells
  return (
    <svg className="device-qr" viewBox={`${-m} ${-m} ${cells.n + 2 * m} ${cells.n + 2 * m}`} role="img" aria-label={`QR code for ${text}`}>
      <rect x={-m} y={-m} width={cells.n + 2 * m} height={cells.n + 2 * m} fill="#fff" />
      <path fill="#000" d={cells.out.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')} />
    </svg>
  );
}

type ServeResult = { ok: true } | { ok: false; kind: 'enable'; url: string } | { ok: false; kind: 'admin' | 'other'; said: string };

/** why [Turn on] didn't, in words you can act on */
function ServeProblem({ r, cmd }: { r: ServeResult; cmd: string }) {
  if (r.ok) return null;
  if (r.kind === 'enable')
    return (
      <div className="device-problem">
        <b>Tailscale needs your OK first.</b> HTTPS isn't on for your tailnet yet.{' '}
        <a href={r.url} target="_blank" rel="noreferrer">
          Open Tailscale's page →
        </a>{' '}
        and click <b>Enable</b> there. This step turns ✓ by itself a few seconds later.
      </div>
    );
  if (r.kind === 'admin')
    return (
      <div className="device-problem">
        <b>Windows didn't let VS-Stagent do it.</b> Do it yourself: Start → type <b>cmd</b> → <b>Run as administrator</b>, then type <code>{cmd}</code> and press Enter. This step turns ✓ within half a minute.
        <div className="muted">Tailscale said: “{r.said}”</div>
      </div>
    );
  return (
    <div className="device-problem">
      <b>That didn't work.</b> Tailscale said: “{r.said}”
      <div>
        You can also do it yourself in a terminal: <code>{cmd}</code>
      </div>
    </div>
  );
}

/** the setup steps, always shown with their how-to: ✓ when done (like 🔧 Prerequisites) */
function Setup({ ts, cmd, onTurnOn, busy, result, devices }: { ts: Tailscale; cmd: string; onTurnOn: () => void; busy: boolean; result: ServeResult | null; devices: number }) {
  const admin = (
    <a href="https://login.tailscale.com/admin" target="_blank" rel="noreferrer">
      login.tailscale.com/admin
    </a>
  );
  const steps: { name: string; ok: boolean; done: ReactNode; how: ReactNode; tech?: ReactNode }[] = [
    {
      name: 'Tailscale installed',
      ok: ts.installed,
      done: 'Found on this PC.',
      how: (
        <>
          Install <b>Tailscale</b> (free) on this PC and on your phone, from{' '}
          <a href="https://tailscale.com/download" target="_blank" rel="noreferrer">
            tailscale.com/download
          </a>{' '}
          or the phone's app store, and sign in with the same account on both.
        </>
      ),
    },
    {
      name: 'Signed in',
      ok: ts.running,
      done: 'Connected.',
      how: <>Open Tailscale from the tray and sign in.{ts.error && <span className="muted"> ({ts.error})</span>}</>,
    },
    {
      name: 'A private name',
      ok: !!ts.host,
      done: <code>{ts.host}</code>,
      how: (
        <>
          In the Tailscale admin page ({admin}): <b>Machines</b> → rename this PC to something neutral, like <code>stagent</code>; <b>DNS</b> → pick a random-looking tailnet name, then switch on <b>MagicDNS</b> and <b>HTTPS Certificates</b>. HTTPS certificates are listed in public logs, so the names shouldn't say anything about you.
        </>
      ),
    },
    {
      name: 'Phone access on',
      ok: ts.serving,
      done: 'On.',
      how: (
        <>
          Click <b>Turn on</b>. If Tailscale asks, click <b>Enable</b> on its page.
        </>
      ),
      tech: <>Gives VS-Stagent an https address{ts.host ? <>, <code>https://{ts.host}</code>,</> : ''} that only your own devices can reach (<code>tailscale serve</code>; needs HTTPS Certificates on in the admin page).</>,
    },
    {
      name: 'Your phone',
      ok: devices > 0,
      done: devices === 1 ? '1 phone connected.' : `${devices} phones connected.`,
      how: (
        <>
          Get the <b>Tailscale</b> app on your phone (
          <a href="https://apps.apple.com/app/tailscale/id1470499037" target="_blank" rel="noreferrer">
            App Store
          </a>{' '}
          ·{' '}
          <a href="https://play.google.com/store/apps/details?id=com.tailscale.ipn" target="_blank" rel="noreferrer">
            Google Play
          </a>
          ) and sign in with the same account. Then scan the QR below with the phone's camera (or open the link under it), tap <b>Ask my PC</b>, click <b>Approve</b> here, then tap <b>Turn on notifications</b> in the app.
        </>
      ),
      tech: <>The link only opens on devices signed in to your Tailscale.</>,
    },
  ];
  const next = steps.findIndex((s) => !s.ok); // a step counts only when the ones before it are done
  return (
    <>
      <ul className="setup-list device-setup">
        {steps.map((s, i) => {
          const ok = next === -1 || i < next;
          return (
            <li key={s.name} className={ok ? 'done' : i === next ? 'next' : 'later'}>
              <span className={`setup-mark ${ok ? 'ok' : 'unk'}`}>{ok ? '✓' : i + 1}</span>
              <span className="setup-name">{s.name}</span>
              <span className="small setup-detail">
                {ok && <span className="device-done">{s.done}</span>}
                <span className="device-how">{s.how}</span>
                {s.tech && <span className="device-tech">{s.tech}</span>}
                {i === 3 && i === next && result && <ServeProblem r={result} cmd={cmd} />}
              </span>
              {i === next && i === 3 ? (
                <button className="btn" disabled={busy} onClick={onTurnOn}>
                  {busy ? 'Turning on…' : <><span className="dark-emoji">📱</span> Turn on</>}
                </button>
              ) : (
                <span />
              )}
            </li>
          );
        })}
      </ul>
      {next !== -1 && next < 3 && <p className="muted small">Come back here: this section notices Tailscale within half a minute.</p>}
    </>
  );
}

/** ⚙ → 📱 Devices */
export function DevicesSettings() {
  const [api, setApi] = useState<DevicesApi | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ServeResult | null>(null);
  const live = useDevicesLive();
  const load = (fresh = false) =>
    fetch(`/api/devices${fresh ? '?fresh=1' : ''}`)
      .then((r) => r.json())
      .then(setApi)
      .catch(() => undefined);
  useEffect(() => {
    load(true);
    const h = setInterval(() => load(), 30_000); // Tailscale installed / signed in meanwhile
    return () => clearInterval(h);
  }, []);
  // waiting for your Enable click on Tailscale's page: look every 3 s, so the ✓ comes as soon as it's on
  const waitingEnable = result?.ok === false && result.kind === 'enable' && !api?.tailscale.serving;
  useEffect(() => {
    if (!waitingEnable) return;
    const h = setInterval(() => load(true), 3000);
    return () => clearInterval(h);
  }, [waitingEnable]);
  const devices = live.devices ?? api?.devices ?? [];
  if (!api) return <p className="muted">Looking for Tailscale…</p>;
  const ts = api.tailscale;
  const ready = ts.installed && ts.running && !!ts.host && ts.serving;
  const url = ts.host ? `https://${ts.host}/` : '';
  const turnOn = async () => {
    setBusy(true);
    setResult(null);
    const r: ServeResult = await post('/api/devices/serve', {});
    setBusy(false);
    setResult(r.ok ? null : r);
    load(true);
  };
  return (
    <div className="devices">
      <div className="device-headsup">
        <b>Why connect a phone?</b> So it buzzes when you're away from this PC: a Claude session finished or needs you, a reminder is due, your break is over.
        <span>
          <b>What you need:</b> the free <b>Tailscale</b> app on this PC <i>and</i> on your phone, both signed in with the <b>same account</b> (one email, or the same Google / Microsoft / Apple login). Tailscale is a private network just for your own devices, so your queue never goes on the open internet.
        </span>
        <span>
          <b>Time:</b> about 10 minutes, once.
        </span>
      </div>
      <Setup ts={ts} cmd={api.serveCommand} onTurnOn={turnOn} busy={busy} result={result} devices={devices.length} />
      {ready && (
        <div className="device-connect">
          <Qr text={url} />
          <div>
            <p>
              <b>Connect a phone:</b> scan this with its camera (Tailscale on), or open <code>{url}</code>, then tap <b>Ask my PC</b>. This page asks you to approve it.
            </p>
            <p className="muted small">On iPhone: open it in Safari, Share → Add to Home Screen, then connect from the home-screen app.{ts.fake ? ' 🧪 (test address)' : ''}</p>
          </div>
        </div>
      )}
      <h3>Your devices</h3>
      {devices.length === 0 ? (
        <p className="muted small">None yet.</p>
      ) : (
        <ul className="device-list">
          {devices.map((d) => (
            <li key={d.id}>
              <span className="device-name">📱 {d.name}</span>
              <span className="muted small">
                added {new Date(d.addedAt).toLocaleDateString()} · last seen {ago(d.lastSeenAt)} · {d.notifications ? '🔔 notifications on' : 'notifications off (switch them on in the phone app)'} · {d.locked ? '🔐 lock set up' : 'no lock yet (open the app on the phone to set it up)'}
              </span>
              <label className="device-claude" title="💬 On this phone: read Claude's replies and recaps, answer, talk to 👽 Lazer, and look at the files in your sessions' project folders (never the ones with passwords or keys)">
                <input type="checkbox" checked={!!d.claude} onChange={(e) => post('/api/devices/claude', { id: d.id, on: e.target.checked }).then(() => load())} />
                May use Claude and see its files
              </label>
              {d.locked && (
                <button className="btn" title="The fingerprint doesn't work any more? The phone sets up a new lock the next time its app opens" onClick={() => post('/api/devices/reset-lock', { id: d.id }).then(() => load())}>
                  Reset lock
                </button>
              )}
              <button className="btn" onClick={() => post('/api/devices/remove', { id: d.id }).then(() => load())}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** the 📱 header button (D-1071): a small panel with the QR to scan; "First time?" leads to ⚙ → 📱 Devices */
export function DevicesButton() {
  const [open, setOpen] = useState(false);
  const [api, setApi] = useState<DevicesApi | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    fetch('/api/devices?fresh=1')
      .then((r) => r.json())
      .then(setApi)
      .catch(() => undefined);
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const ts = api?.tailscale;
  const ready = !!ts && ts.installed && ts.running && !!ts.host && ts.serving;
  const url = ts?.host ? `https://${ts.host}/` : '';
  const toSettings = () => (setOpen(false), go('settings', 'devices'));
  const live = useDevicesLive();
  const devices = live.devices ?? api?.devices ?? [];
  const on = devices.filter((d) => d.notifications).length;
  // one line on top: connected or not, and do notifications reach it
  const status = !api ? null : devices.length === 0 ? (
    <span className="device-status">
      <span className="dot" /> No phone connected yet
    </span>
  ) : (
    <span className="device-status ok">
      <span className="dot" /> {devices.length === 1 ? <>Connected: <b>{devices[0].name}</b></> : <>{devices.length} phones connected</>}
      <span className="muted">
        {' · '}
        {devices.length === 1 ? (on ? '🔔 notifications on' : 'notifications off') : `🔔 on for ${on}`}
      </span>
    </span>
  );
  return (
    <span className="bank" ref={box} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}>
      <button className={`pond-chip ${open ? 'on' : ''}`} data-tour="phone" title="📱 Connect your phone" onClick={() => setOpen((o) => !o)}>
        <span className="glyph dark-emoji">📱</span>
      </button>
      <span className={`bank-menu device-pop ${open ? 'open' : ''}`}>
        {status}
        {!api ? (
          <span className="muted">Looking for Tailscale…</span>
        ) : ready ? (
          <>
            <Qr text={url} />
            <span className="small">
              Scan with your phone's camera, then tap <b>Ask my PC</b>.
            </span>
            <NavLink className="small" href={href('settings', 'devices')} onGo={toSettings}>
              First time? Set it up →
            </NavLink>
          </>
        ) : (
          <>
            <span>Phone access isn't set up yet.</span>
            <NavLink className="btn" href={href('settings', 'devices')} onGo={toSettings}>
              Set it up →
            </NavLink>
          </>
        )}
      </span>
    </span>
  );
}

/** "📱 A new device wants in": wherever you are on the PC page. No key answers it: it's a click, on purpose */
export function PairPrompt() {
  const { waiting } = useDevicesLive();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!waiting) return;
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, [waiting]);
  if (!waiting) return null;
  const left = Math.max(0, Math.round((waiting.at + 120_000 - now) / 1000));
  if (!left) return null;
  return (
    <div className="confirm-wrap">
      <div className="confirm-box pair-box" role="alertdialog" aria-label="A new device wants in">
        <b>📱 A new device wants in</b>
        <div className="pair-code">{waiting.code}</div>
        <div>
          <b>{waiting.name}</b>. Approve only if your phone shows the same code and it's you asking.
        </div>
        <div className="muted small">
          Gone in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </div>
        <div className="confirm-buttons">
          <button className="btn" onClick={() => post('/api/devices/approve', {})}>
            ✅ Approve
          </button>
          <button className="btn danger-btn" onClick={() => post('/api/devices/deny', {})}>
            Deny
          </button>
        </div>
      </div>
    </div>
  );
}
