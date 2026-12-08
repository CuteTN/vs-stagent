import { useEffect, useRef, useState, type ReactNode } from 'react';
import { clearPhrase, DANGER_KINDS, DANGER_LABEL, PHRASE_HOOKS, PHRASE_RESET, phraseOk, type DangerKind } from '../shared/danger.ts';
import { DEFAULT_SETTINGS, MOMA_DEFAULTS, SECTION_KEYS, type Settings } from '../shared/settings.ts';
import type { Snapshot } from '../shared/types.ts';
import { confirmThen, outlineDark, post } from './bits.tsx';
import { ExportButton } from './Export.tsx';
import { exportPondFile, resetAuraClock } from './Pond.tsx';
import { emit } from './events.ts';

// 🧨 Danger zone (Phase 21, D-660…D-680) + the small ⟲ on each ⚙ section (D-662, D-679).

const toast = (detail: unknown) => window.dispatchEvent(new CustomEvent('stagent:toast', { detail }));
const undoToast = (text: string, before: unknown, onSettings: (s: Settings) => void) =>
  toast({
    text,
    kind: 'ok',
    undo: () => post('/api/danger/restore', { before }).then((r) => r.settings && onSettings(r.settings)),
  });

/** ⟲ on a section's heading: the usual yes/no, no typing (D-679); disabled while the section already is the default */
export function SectionReset({ id, label, s, snap, onSettings }: { id: string; label: string; s: Settings; snap: Snapshot; onSettings: (s: Settings) => void }) {
  const keys = SECTION_KEYS[id] ?? [];
  const m = snap.moma;
  const atDefault =
    keys.every((k) => JSON.stringify(s[k]) === JSON.stringify(DEFAULT_SETTINGS[k])) &&
    (id !== 'moma' || (m.auto === MOMA_DEFAULTS.auto && m.budgetUsd === MOMA_DEFAULTS.dailyBudgetUsd && !m.muted?.length));
  const reset = async () => {
    const r = await post('/api/danger/reset', { section: id });
    if (!r.ok) return toast(r.error ?? 'Could not reset.');
    onSettings(r.settings);
    undoToast(`⟲ ${label}: back to its defaults.`, r.before, onSettings);
  };
  return (
    <button className="btn sec-reset" disabled={atDefault} title={atDefault ? 'Already the defaults' : `Reset default: only ${label}`} onClick={() => confirmThen(`Put ${label} back to its defaults?`, reset)}>
      ⟲
    </button>
  );
}

/** The Danger zone's popup: lists what goes, and its button stays off until you TYPE the phrase. No pasting (D-665). */
function TypedConfirm({ title, phrase, children, onYes, onClose }: { title: string; phrase: string; children: ReactNode; onYes: () => Promise<string | undefined>; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => emit({ type: 'danger:confirm-shown' }), []);
  const ok = phraseOk(typed, phrase);
  const yes = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const err = await onYes();
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };
  const block = (e: { preventDefault: () => void }) => e.preventDefault();
  // paste (keys or right-click menu), drop and autofill each arrive as one native beforeinput. React's onBeforeInput is a
  // polyfill that never sees them (tested), so the listener goes on the element itself: only typed keys fill this box.
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = box.current;
    const guard = (e: InputEvent) => /^insertFrom|^insertReplacementText$/.test(e.inputType) && e.preventDefault();
    el?.addEventListener('beforeinput', guard);
    return () => el?.removeEventListener('beforeinput', guard);
  }, []);
  return (
    <div className="confirm-wrap" onClick={() => !busy && onClose()}>
      <div className="confirm-box danger-box" role="alertdialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <b>{title}</b>
        {children}
        <label className="danger-type">
          <span>
            Type <b className="danger-phrase">{phrase}</b> to confirm. Pasting doesn't work here.
          </span>
          <input
            autoFocus
            value={typed}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => (setTyped(e.target.value), setError(undefined))}
            onPaste={block}
            onDrop={block}
            ref={box}
            onKeyDown={(e) => {
              e.stopPropagation(); // the page's own hotkeys stay out of this box
              if (e.key === 'Enter') void yes();
              if (e.key === 'Escape' && !busy) onClose();
            }}
          />
        </label>
        {error && <div className="danger-error">{error}</div>}
        <div className="confirm-buttons">
          <button className="btn danger-btn" disabled={!ok || busy} onClick={yes}>
            {busy ? `${phrase}…` : phrase}
          </button>
          <button className="btn" disabled={busy} onClick={onClose}>
            Cancel <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

/** browser-only bits that belong to a kind; all 12 = everything but the theme (it is a setting, D-664) */
function forgetInBrowser(kinds: DangerKind[], all: boolean): void {
  if (all || kinds.includes('wins')) resetAuraClock();
  if (all) {
    for (const k of Object.keys(localStorage)) if (k !== 'stagent:theme' && /^(vs-)?stagent/.test(k)) localStorage.removeItem(k);
    return;
  }
  const keys: Partial<Record<DangerKind, string[]>> = { lazer: ['vs-stagent.lazer.draft'], retrox: ['vs-stagent.retrox.draft'] };
  for (const k of kinds) for (const key of keys[k] ?? []) localStorage.removeItem(key);
}

type Popup = 'reset' | 'clear' | 'hooks' | null;

export function DangerZone({ onSettings }: { onSettings: (s: Settings) => void }) {
  const [kinds, setKinds] = useState<DangerKind[]>([]);
  const [popup, setPopup] = useState<Popup>(null);
  const [hooks, setHooks] = useState<boolean>();
  useEffect(() => {
    fetch('/api/setup').then((r) => r.json()).then((s) => setHooks(!!s.hooks)).catch(() => {});
  }, []);
  const tick = (k: DangerKind, on: boolean) => setKinds((old) => (on ? DANGER_KINDS.filter((x) => x === k || old.includes(x)) : old.filter((x) => x !== k)));
  const phrase = clearPhrase(kinds);

  const resetAll = async () => {
    const r = await post('/api/danger/reset', { phrase: PHRASE_RESET });
    if (!r.ok) return r.error ?? 'Could not reset.';
    onSettings(r.settings);
    undoToast('⟲ Every setting is back to its default.', r.before, onSettings);
  };
  const clear = async () => {
    const r = await post('/api/danger/clear', { kinds, phrase });
    if (!r.ok) return r.message ?? r.error ?? 'Could not clear.';
    forgetInBrowser(kinds, !!r.everything);
    if (r.everything) return void (location.href = '/'); // a fresh install: the 👋 intro opens (D-673)
    toast({ text: `🧨 Cleared: ${kinds.map((k) => DANGER_LABEL[k].label).join(' · ')}. ${r.message ?? "It's in the Recycle Bin."}`, kind: r.message ? 'warn' : 'ok' });
    setKinds([]);
  };
  const removeHooks = async () => {
    const r = await post('/api/danger/hooks', { phrase: PHRASE_HOOKS });
    if (!r.ok) return r.error ?? r.output ?? 'Could not remove the hooks.';
    setHooks(!!r.setup?.hooks);
    toast({ text: '🔌 Hooks removed. [Install] in the ❔ setup checklist puts them back.', kind: 'ok' });
  };

  return (
    <>
      <p className="muted small">Each button here asks you to type its name first. Pasting doesn't work.</p>
      <div className="settings-row">
        <button className="btn danger-btn" onClick={() => setPopup('reset')}>
          ⟲ {PHRASE_RESET}
        </button>
        <span className="muted small">Every setting back to its default, 🎨 theme included. Your 🏷️ tags and 🕶️ lenses stay. To reset one section only, use the ⟲ on its heading.</span>
      </div>

      <div className="settings-group">
        <p className="muted small">
          Clear data: tick what should go. It goes to the Windows Recycle Bin, and that part looks like a fresh install afterwards. Your Claude chats are never touched.
        </p>
        <div className="danger-kinds">
          {DANGER_KINDS.map((k) => (
            <label key={k} className="check-row" title={`Clears ${DANGER_LABEL[k].goes}`}>
              <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => tick(k, e.target.checked)} />
              <span>{outlineDark(DANGER_LABEL[k].label)}</span>
            </label>
          ))}
        </div>
        <div className="settings-row">
          <button className="btn danger-btn" disabled={!kinds.length} onClick={() => setPopup('clear')}>
            🧨 {phrase}
          </button>
          <span className="muted small">{kinds.length ? `${kinds.length} of ${DANGER_KINDS.length} ticked` : 'Nothing ticked yet'}</span>
        </div>
      </div>

      <div className="settings-group settings-row">
        <button className="btn danger-btn" disabled={hooks === false} onClick={() => setPopup('hooks')}>
          <span className="dark-emoji">🔌</span> Remove hooks
        </button>
        <span className="muted small">
          {hooks === false
            ? 'No hooks installed. [Install] in the ❔ setup checklist adds them.'
            : "Takes VS-Stagent's hooks out of Claude's settings: sessions stop telling it when they need you. [Install] in the ❔ setup checklist puts them back."}
        </span>
      </div>

      {popup === 'reset' && (
        <TypedConfirm title="⟲ Reset every setting?" phrase={PHRASE_RESET} onYes={resetAll} onClose={() => setPopup(null)}>
          <div>Every ⚙ setting goes back to its default, 🎨 theme and 🛸 Moma's switches included. Your 🏷️ tags, 🕶️ lenses and data stay. [Undo] shows for 8 seconds.</div>
        </TypedConfirm>
      )}
      {popup === 'clear' && (
        <TypedConfirm title={`🧨 ${phrase}?`} phrase={phrase} onYes={clear} onClose={() => setPopup(null)}>
          <ul className="danger-list">
            {kinds.map((k) => (
              <li key={k}>
                <b>{outlineDark(DANGER_LABEL[k].label)}</b>: {DANGER_LABEL[k].goes}
              </li>
            ))}
          </ul>
          <div className="muted small">
            Anything running stops first. It all goes to the Windows Recycle Bin: no Undo here.
            {kinds.length === DANGER_KINDS.length && ' Then the page starts like a fresh install.'}
          </div>
          {(kinds.includes('wins') || kinds.includes('stats')) && (
            <div className="danger-save">
              <span className="small">Save first?</span>
              {kinds.includes('wins') && (
                <button className="btn" onClick={() => void exportPondFile().then((n) => n !== undefined && toast({ text: `🐠 Saved ${n} creature${n === 1 ? '' : 's'}.`, kind: 'ok' }))}>
                  🐠 Export
                </button>
              )}
              {kinds.includes('stats') && <ExportButton />}
            </div>
          )}
        </TypedConfirm>
      )}
      {popup === 'hooks' && (
        <TypedConfirm title="🔌 Remove the hooks?" phrase={PHRASE_HOOKS} onYes={removeHooks} onClose={() => setPopup(null)}>
          <div>VS-Stagent's hooks come out of Claude's settings (backed up first); anything else there stays. Sessions stop reporting "needs you" and "done" until you [Install] them again.</div>
        </TypedConfirm>
      )}
    </>
  );
}
