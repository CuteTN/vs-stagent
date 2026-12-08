// 📬 Brain dump (D-770, D-781, D-782): a random thought mid-work goes here, kept exactly as you typed it, and you read
// the pile back later. Looks like 👻: a header button opens a card in the Queue, where the 👻 card shows.
// [→ task] per note · [👽 Sort] = Lazer proposes task / 🎗️ reminder / bin per note, and you tick what to apply.
import { useEffect, useRef, useState } from 'react';
import type { DumpNote, DumpProposal } from '../shared/types.ts';
import { ago, lazerPrefill, post, showCard } from './bits.tsx';

const OPEN_KEY = 'stagent.dumpOpen';
let open = localStorage.getItem(OPEN_KEY) === '1'; // the header button and the card are far apart in the tree
const subs = new Set<(o: boolean) => void>();
let focusNext = false; // opened by the button / key B → the cursor goes into the box

function setOpen(o: boolean): void {
  open = o;
  focusNext = o;
  localStorage.setItem(OPEN_KEY, o ? '1' : '0');
  subs.forEach((f) => f(o));
  if (o) showCard('dump');
}
function useOpen(): boolean {
  const [o, setO] = useState(open);
  useEffect(() => {
    subs.add(setO);
    return () => void subs.delete(setO);
  }, []);
  return o;
}

/** the card is on screen: opened by you, or Lazer left proposals that wait for your tick */
export function useDumpShown(notes: DumpNote[] | undefined): boolean {
  return useOpen() || !!notes?.some((n) => n.proposal);
}

export function BrainDumpButton() {
  const o = useOpen();
  useEffect(() => {
    const on = () => setOpen(!open); // key B (App.tsx sends the event)
    window.addEventListener('stagent:dump', on);
    return () => window.removeEventListener('stagent:dump', on);
  }, []);
  return (
    <button className={`ghost-btn dump-btn ${o ? 'on' : ''}`} data-tour="dump" title={o ? '📬 Close the brain dump' : '📬 Brain dump'} onClick={() => setOpen(!o)}>
      <span className="glyph">📬</span>
    </button>
  );
}

const propText = (p: DumpProposal) =>
  p.kind === 'bin' ? '🗑️ Bin it' : p.kind === 'task' ? `📝 Task: ${p.text ?? 'as written'}` : `🎗️ Reminder ${p.time}${p.once ? ' (once)' : ' (every day)'}: ${p.text ?? 'as written'}`;

export function BrainDumpCard({ notes, now, toast }: { notes: DumpNote[]; now: number; toast: (text: string, kind?: 'ok' | 'warn', undo?: () => void) => void }) {
  const [text, setText] = useState('');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focusNext) (box.current?.focus(), (focusNext = false));
  });
  const proposed = notes.filter((n) => n.proposal);
  const tick = (id: string) => setTicked((s) => (s.has(id) ? (s.delete(id), new Set(s)) : new Set(s).add(id)));

  const add = async () => {
    if (!text.trim()) return;
    const r = await post('/api/dump', { op: 'add', text });
    if (r.ok) setText('');
  };
  const toTask = async (n: DumpNote) => {
    const r = await post('/api/dump', { op: 'task', id: n.id });
    toast(r.ok ? '📝 Added as a task' : (r.error ?? 'Couldn’t make a task of it'), r.ok ? 'ok' : 'warn');
  };
  const bin = async (n: DumpNote) => {
    const r = await post('/api/dump', { op: 'remove', id: n.id });
    if (r.ok) toast('📬 Note binned', 'ok', () => post('/api/dump', { op: 'restore', note: r.note }));
  };
  const apply = async () => {
    const ids = proposed.filter((n) => ticked.has(n.id)).map((n) => n.id);
    const r = await post('/api/dump', { op: 'apply', ids });
    setTicked(new Set());
    toast(r.errors?.length ? `Done ${r.done}. Not done: ${r.errors.join(' · ')}` : `📬 Done: ${r.done}`, r.errors?.length ? 'warn' : 'ok');
  };

  return (
    // the same card as 👻 (D-782: "like the position of the ghost box"), with a text area in its text column
    <div className="suggestion wellness ghost-card dump-card">
      <span className="s-emoji">📬</span>
      <div className="s-text">
        <b>Brain dump</b>
        <span className="muted"> · {notes.length ? `${notes.length} note${notes.length > 1 ? 's' : ''}` : 'empty'}</span>
        <div className="small muted">Get it out of your head. Read it back later.</div>
        <textarea
          ref={box}
          className="ghost-input dump-input"
          rows={2}
          value={text}
          maxLength={2000}
          placeholder="Buy cat food · that regex idea · ask Anna about the deploy…   (Enter = save · Shift+Enter = new line)"
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), add());
            if (e.key === 'Escape') (e.preventDefault(), e.currentTarget.blur());
          }}
        />
        {notes.length > 0 && (
          <ul className="dump-notes neu-scroll thin">
            {notes.map((n) => (
              <li key={n.id} className="dump-note">
                {n.proposal && (
                  <label className="dump-prop check-row" title={n.proposal.why ?? '👽 Lazer’s suggestion. Tick it, then [Apply ticked].'}>
                    <input type="checkbox" checked={ticked.has(n.id)} onChange={() => tick(n.id)} />
                    <span>👽 {propText(n.proposal)}</span>
                    {n.proposal.why && <span className="muted small"> · {n.proposal.why}</span>}
                    <button className="btn mini" title="Drop Lazer’s suggestion, keep the note" onClick={(e) => (e.preventDefault(), post('/api/dump', { op: 'unpropose', id: n.id }))}>
                      ✕
                    </button>
                  </label>
                )}
                <div className="dump-row">
                  <span className="dump-text">{n.text}</span>
                  <span className="muted small dump-at">{ago(n.at, now)}</span>
                  <button className="btn mini" title="Make this note a task (the first line is its title; date words like “fri 15:00” work)" onClick={() => toTask(n)}>
                    📝
                  </button>
                  <button className="btn mini danger" title="Delete this note" onClick={() => bin(n)}>
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {proposed.length > 0 && (
          <div className="dump-apply">
            <button className="btn" disabled={!proposed.some((n) => ticked.has(n.id))} onClick={apply}>
              ✓ Apply ticked
            </button>
            <button className="btn mini" onClick={() => setTicked(ticked.size === proposed.length ? new Set() : new Set(proposed.map((n) => n.id)))}>
              {ticked.size === proposed.length ? 'Untick all' : 'Tick all'}
            </button>
          </div>
        )}
      </div>
      <button className="btn" disabled={!notes.length} title="👽 Lazer suggests a task, a 🎗️ reminder or the bin for each note. You tick what to apply here." onClick={() => lazerPrefill('Sort my 📬 brain dump ')}>
        👽 Sort
      </button>
      <button className="btn" title="Close (your notes stay)" onClick={() => setOpen(false)}>
        ✕
      </button>
    </div>
  );
}
