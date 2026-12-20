import { useEffect, useState } from 'react';
import type { Settings } from '../shared/settings.ts';
import type { HealthView } from '../shared/types.ts';
import { post } from './bits.tsx';

// 🖥️ VS-Stagent itself: start with Windows (D-1114), and a notice after a crash or a broken data file (D-1112, D-1113).

const when = (at: number) => new Date(at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function HealthNotice({ health }: { health: HealthView }) {
  const { recovered, crashed } = health;
  return (
    <div className="notice">
      <span className="notice-icon">🩹</span>
      <div>
        {recovered && (
          <div>
            <b>{recovered.brokenFile ? 'Your data file was damaged' : 'Your data file was missing'}</b>
            {recovered.backupAt ? `, so VS-Stagent went back to its copy from ${when(recovered.backupAt)}. Anything you changed after that is gone.` : ', and there was no copy to go back to. VS-Stagent started empty.'}
            {recovered.brokenFile && (
              <div className="small">
                The damaged file is kept: <code>{recovered.brokenFile}</code>
              </div>
            )}
          </div>
        )}
        {crashed && (
          <div>
            <b>VS-Stagent crashed and started itself again</b>
            {` (${when(crashed.at)}${crashed.times > 1 ? `, ${crashed.times} times in a row` : ''}).`}
            <div className="small">
              What went wrong is in <code>{crashed.log}</code>
            </div>
          </div>
        )}
      </div>
      <button className="btn" onClick={() => post('/api/health/seen', {})}>
        Got it
      </button>
    </div>
  );
}

interface StartupView {
  on: boolean;
  elsewhere?: string;
  backups: { count: number; newestAt?: number };
  error?: string;
}

export function StartupSettings({ s, save }: { s: Settings; save: (change: Partial<Settings>) => void }) {
  const [view, setView] = useState<StartupView | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/startup')
      .then((r) => r.json())
      .then(setView)
      .catch(() => {});
  }, []);
  const set = async (on: boolean) => {
    setBusy(true);
    const next = await post('/api/startup', { on });
    setBusy(false);
    if (next.backups) setView(next);
  };
  return (
    <>
      <label className="settings-row check-row">
        <input type="checkbox" checked={!!view?.on} disabled={!view || busy} onChange={(e) => set(e.target.checked)} />
        <span>Start VS-Stagent when I sign in to Windows</span>
      </label>
      {/* 👋 so you don't forget it's there (D-1140) */}
      <label className="settings-row check-row">
        <input type="checkbox" checked={s.trayIcon} disabled={!view?.on} onChange={(e) => save({ trayIcon: e.target.checked })} />
        <span>Show an icon next to the clock</span>
      </label>
      <label className="settings-row check-row">
        <input type="checkbox" checked={s.helloNote} disabled={!view?.on} onChange={(e) => save({ helloNote: e.target.checked })} />
        <span>Say hello once a day, when I sign in</span>
      </label>
      <p className="muted small">
        {view?.on
          ? 'Click the icon to open this page; a red dot on it means something waits for you. Can’t see it? Click the ^ next to the clock and drag it out, once. The hello is one silent Windows notification; none if you opened this page earlier that day.'
          : 'The icon and the hello work only while VS-Stagent starts with Windows.'}
      </p>
      <p className="muted small">
        It starts hidden, without opening a browser tab. Your phone only gets notifications while VS-Stagent runs, so turn this on if you use one.
      </p>
      {view?.elsewhere && (
        <p className="warn-text small">
          Right now Windows starts another copy: <code>{view.elsewhere}</code>. Tick the box to start this one instead.
        </p>
      )}
      {view?.error && <p className="warn-text small">{view.error}</p>}
      {view && (
        <p className="muted small">
          💾 {view.backups.newestAt ? `Your data was last copied ${when(view.backups.newestAt)} (${view.backups.count} kept, on this PC only).` : 'No copy of your data yet: the first one is made with the next change.'}
        </p>
      )}
    </>
  );
}
