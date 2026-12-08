// 👻 Ghosts (Phase 20, D-630…D-633, D-640…D-647). Some days you get haunted by things you never noticed coming, and
// the time is gone without a trace. One click when one shows up, a word on who or what it was, one click when it's gone.
// Header 👻 = start / stop (sunken while haunted) · key I · the card holds the reason box. Both stops save the box.
import { useEffect, useRef, useState } from 'react';
import type { GhostView } from '../shared/types.ts';
import { ago, breakNow, confirmThen, post, showCard } from './bits.tsx';

// what's typed but maybe not saved yet (the box saves after a short pause): the header 👻 sends it when it stops
let typed: string | undefined;

export function toggleGhost(g: GhostView | undefined): void {
  if (g?.active) post('/api/ghost', { op: 'stop', ...(typed !== undefined ? { text: typed } : {}) });
  // 💟 haunted mid-break (D-659): it's work again, so the break ends first, once you say yes. No = nothing happens.
  else if (breakNow.on) confirmThen('👻 A ghost during your break? End the break early and start the ghost.', async () => (await post('/api/coach/end', {}), post('/api/ghost', { op: 'start' }), showCard('ghost')));
  else post('/api/ghost', { op: 'start' }), showCard('ghost');
  typed = undefined;
}

export function GhostButton({ ghost }: { ghost?: GhostView }) {
  useEffect(() => {
    const on = () => toggleGhost(ghost); // key I (App.tsx sends the event)
    window.addEventListener('stagent:ghost', on);
    return () => window.removeEventListener('stagent:ghost', on);
  }, [ghost]);
  const on = !!ghost?.active;
  return (
    <button
      className={`ghost-btn ${on ? 'on' : ''}`}
      data-tour="ghost"
      title={on ? '👻 It’s gone' : '👻 Ghost'} // short on purpose: the how-to lives in the 📖 Guide
      onClick={() => toggleGhost(ghost)}
    >
      <span className="glyph">👻</span>
    </button>
  );
}

const HIDE_KEY = 'stagent.ghostHide';

/** the one special card while haunted (D-643): reason box with your old reasons, 🙈 hide, stop */
export function GhostCard({ ghost, now }: { ghost: GhostView; now: number }) {
  const a = ghost.active!;
  const [text, setText] = useState(a.draft ?? '');
  const [hide, setHide] = useState(() => localStorage.getItem(HIDE_KEY) === '1');
  const [focus, setFocus] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // a new ghost (or Lazer typed a reason) → take the server's draft, unless you're typing
  useEffect(() => {
    if (!focus) setText(a.draft ?? '');
  }, [a.start, a.draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (v: string) => {
    setText(v);
    typed = v;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => post('/api/ghost', { op: 'draft', text: v }), 500);
  };
  const flipHide = () => {
    localStorage.setItem(HIDE_KEY, hide ? '0' : '1');
    setHide(!hide);
  };
  const t = text.trim().toLowerCase();
  const picks = hide ? [] : ghost.reasons.filter((r) => r.toLowerCase() !== t && (!t || r.toLowerCase().includes(t))).slice(0, 6);

  return (
    // the same card as 💧 / 🧘 (D-643: "like the water reminder"), with a reason box in its text column
    <div className="suggestion wellness ghost-card">
      <span className="s-emoji">
        <span className="pale-emoji">👻</span>
      </span>
      <div className="s-text">
        <b>Haunted</b>
        <span className="muted"> · {ago(a.start, now) === 'just now' ? 'just now' : ago(a.start, now)}</span>
        <div className="small muted">Who or what pulled you away? Skip it if you like.</div>
        <input
          className={`ghost-input ${hide ? 'masked' : ''}`}
          value={text}
          maxLength={200}
          placeholder="Anna’s quick question · Slack · the build broke…"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => change(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), toggleGhost(ghost))}
        />
        {picks.length > 0 && (
          <div className="ghost-picks">
            {picks.map((r) => (
              <button key={r} className="ghost-pick" onMouseDown={(e) => e.preventDefault()} onClick={() => change(r)}>
                {r}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="btn" title={hide ? 'Show what you typed' : 'Hide what you typed from the screen (it’s still saved)'} onClick={flipHide}>
        {hide ? '🐵 Show' : '🙈 Hide'}
      </button>
      <button className="btn" title="It’s gone. Your ⏳ task picks up again." onClick={() => toggleGhost(ghost)}>
        <span className="pale-emoji">👻</span> It’s gone
      </button>
    </div>
  );
}
