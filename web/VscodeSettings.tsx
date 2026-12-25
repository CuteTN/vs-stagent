import { useEffect, useState } from 'react';
import type { ExtensionView } from '../shared/vscode.ts';
import { post } from './bits.tsx';

// 🧩 ⚙ → VS Code (Phase 34): the Queue in VS Code's side bar.

export function VscodeSettings() {
  const [view, setView] = useState<(ExtensionView & { error?: string }) | null>(null);
  const [busy, setBusy] = useState<string>();
  useEffect(() => {
    fetch('/api/extension')
      .then((r) => r.json())
      .then(setView)
      .catch(() => {});
  }, []);
  const set = async (edition: string, on: boolean) => {
    setBusy(edition);
    const next = await post('/api/extension', { edition, on });
    setBusy(undefined);
    if (next.editions) setView(next);
  };
  return (
    <>
      <p className="muted small">Puts your Queue in VS Code’s side bar: click a session to go to it, also in another window, without this page in between. A button above the list opens this page as a tab in VS Code.</p>
      {view?.editions.map(({ edition, name, installed }) => (
        <div key={edition} className="settings-row">
          <span>{name}</span>
          {installed !== view.version && (
            <button className="btn" disabled={!!busy} onClick={() => set(edition, true)}>
              {busy === edition ? 'Working…' : installed ? 'Update' : 'Install'}
            </button>
          )}
          {installed && (
            <button className="btn" disabled={!!busy} onClick={() => set(edition, false)}>
              Remove
            </button>
          )}
          {installed && <span className="muted small">{installed === view.version ? '✓ Installed' : 'A newer one is ready'}</span>}
        </div>
      ))}
      {view && !view.editions.length && <p className="muted small">No VS Code found on this PC.</p>}
      {view?.editions.some((e) => e.installed) && <p className="muted small">Look for the fox in VS Code’s side bar. Not there, or still the old one? Press Ctrl+Shift+P in VS Code and run “Developer: Reload Window”.</p>}
      {view?.error && <p className="warn-text small">{view.error}</p>}
    </>
  );
}
