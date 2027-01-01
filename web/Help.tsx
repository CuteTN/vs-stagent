import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GUIDE } from './Guide.tsx';
import { post } from './bits.tsx';
import { NavLink } from './NavLink.tsx';
import { href } from './router.ts';
import { emit } from './events.ts';

// ❔ menu (D-168) + the first-start setup checklist (D-170).

export function HelpMenu({ open, setOpen, onTour, onGuide, onSetup }: { open: boolean; setOpen: (v: boolean) => void; onTour: () => void; onGuide: (id?: string) => void; onSetup: () => void }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open, setOpen]);
  const pick = (f: () => void) => () => (setOpen(false), f());
  return (
    <span className="help" ref={box}>
      <button className={`help-btn ${open ? 'on' : ''}`} data-tour="help" title="Help: tour, guide, prerequisites (hotkey ?)" onClick={() => setOpen(!open)}>
        <span className="glyph">❔</span>
      </button>
      {open && (
        <div className="help-menu" role="menu">
          <button className="help-item main" onClick={pick(onTour)}>
            ▶ <b>Full tour</b> <span className="muted">· 2 min, on demo data</span>
          </button>
          <div className="help-sep" />
          {GUIDE.map((g) => (
            <NavLink key={g.id} className="help-item" href={href('guide', g.id)} onGo={pick(() => onGuide(g.id))}>
              {g.emoji} <b>{g.title}</b> <span className="muted">· {g.tag}</span>
            </NavLink>
          ))}
          <div className="help-sep" />
          <NavLink className="help-item" href={href('guide')} onGo={pick(() => onGuide())}>
            📖 <b>Open the guide</b>
          </NavLink>
          <button className="help-item" onClick={pick(onSetup)}>
            🔧 <b>Check prerequisites</b>
          </button>
        </div>
      )}
    </span>
  );
}

interface SetupView {
  firstRun: boolean;
  node: string;
  claude: boolean;
  hooks: boolean;
  hooksMissing?: string[]; // installed, but an older set (⛽ StopFailure came in Phase 29e, 📱 PermissionRequest in 30c)
  login: 'ok' | 'fail' | 'unknown';
  loginError?: string;
}

let allGreenSent = false; // 📣 once per page load

export function useSetup(): [SetupView | null, (s: SetupView) => void] {
  const [s, setS] = useState<SetupView | null>(null);
  useEffect(() => {
    fetch('/api/setup')
      .then((r) => r.json())
      .then(setS)
      .catch(() => {});
  }, []);
  return [s, setS];
}

/** ✓ / ✗ per requirement. First start: "Take the tour" / "Skip". From ❔: just Close. */
export function SetupCard({ setup, setSetup, first, onTour, onClose }: { setup: SetupView; setSetup: (s: SetupView) => void; first: boolean; onTour: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const install = async () => {
    setBusy('hooks');
    const r = await post('/api/setup/hooks', {});
    setBusy('');
    if (r.setup) setSetup(r.setup);
    setNote(r.ok ? 'Hooks installed. Open a NEW Claude session in VSCode and send it a prompt; the header shows [🔌 live].' : `Could not install: ${r.output ?? 'unknown error'}`);
  };
  const test = async () => {
    setBusy('login');
    const r = await post('/api/setup/login', {});
    setBusy('');
    if (r.node) setSetup(r);
  };
  const old = !!setup.hooksMissing?.length;
  const rows: { ok: boolean | null; name: string; detail: string; fix?: ReactNode }[] = [
    { ok: true, name: 'Node', detail: `${setup.node}, the server is running` },
    {
      ok: setup.claude,
      name: 'Claude Code extension',
      detail: setup.claude ? 'found in VSCode' : 'not found in your VSCode extensions folder',
      fix: !setup.claude && (
        <a className="btn small" href="vscode:extension/anthropic.claude-code">
          Install it
        </a>
      ),
    },
    {
      ok: setup.hooks && !old,
      name: 'Hooks',
      detail: !setup.hooks
        ? 'not installed yet, so [🔴 Needs you] can’t show'
        : old
          ? `installed, but an older set: [Update] adds ${[setup.hooksMissing!.includes('StopFailure') && '⛽ Capped (a session the usage limit stopped)', setup.hooksMissing!.includes('PermissionRequest') && '📱 Allow / Deny from your phone', setup.hooksMissing!.includes('cards that survive a restart') && '📱 questions that stay on your phone when VS-Stagent restarts'].filter(Boolean).join(' and ') || 'what’s missing'}. Then restart your open sessions`
          : 'installed, sessions can say [🔴 Needs you] and ⛽ Capped',
      fix: (!setup.hooks || old) && (
        <button className="btn small" disabled={busy === 'hooks'} onClick={install}>
          {busy === 'hooks' ? (old ? 'Updating…' : 'Installing…') : old ? 'Update' : 'Install'}
        </button>
      ),
    },
    {
      ok: setup.login === 'unknown' ? null : setup.login === 'ok',
      name: 'Moma can log in',
      detail: setup.login === 'ok' ? 'a Claude run works with your login' : setup.login === 'fail' ? `open Claude in VSCode and log in once (${setup.loginError ?? 'run failed'})` : 'not tested yet',
      fix: setup.login !== 'ok' && (
        <button className="btn small" disabled={busy === 'login'} onClick={test}>
          {busy === 'login' ? 'Testing… (up to a minute)' : 'Test'}
        </button>
      ),
    },
  ];
  const allGreen = rows.every((r) => r.ok === true);
  useEffect(() => void (allGreen && !allGreenSent && ((allGreenSent = true), emit({ type: 'prereq:all' }))), [allGreen]);
  return (
    <div className="setup-wrap">
      <div className="setup-card" role="dialog" aria-label="Setup">
        <h2>{first ? '👋 Welcome to VS-Stagent' : '🔧 Prerequisites'}</h2>
        {first && <p className="muted">One page for every Claude session in every VSCode window, with a crew that sorts what you do next. First, a quick check:</p>}
        <ul className="setup-list">
          {rows.map((r) => (
            <li key={r.name}>
              <span className={`setup-mark ${r.ok === null ? 'unk' : r.ok ? 'ok' : 'no'}`}>{r.ok === null ? '?' : r.ok ? '✓' : '✗'}</span>
              <span className="setup-name">{r.name}</span>
              <span className="muted small setup-detail">{r.detail}</span>
              {r.fix}
            </li>
          ))}
        </ul>
        {note && <p className="small">{note}</p>}
        <div className="setup-btns">
          {first ? (
            <>
              <button className="link" onClick={onClose}>
                Skip, I’ll explore
              </button>
              <button className="btn primary" onClick={onTour}>
                ▶ Take the 2-min tour
              </button>
            </>
          ) : (
            <button className="btn" onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
