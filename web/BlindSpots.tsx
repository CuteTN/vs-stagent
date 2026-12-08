import { useEffect, useState } from 'react';
import type { BlindSpot, Snapshot } from '../shared/types.ts';
import { post } from './bits.tsx';

// 🧠 Your blind spots on ⚙ (D-274, D-275): what you want to get better at, and what you tend to avoid.
// 👽 Lazer writes most of it (from 🧶 untangle chats); you can add, edit, delete, and mark 🎓 "nailed it" (a win + an animal).

const PER_PAGE = 10;
const date = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }); // D-203

export function BlindSpotsSettings({ snap }: { snap: Snapshot }) {
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState('');
  const [tidy, setTidy] = useState<{ busy: boolean; note?: string }>({ busy: false });
  const all = snap.blindSpots ?? []; // an older server sends none
  const open = all.filter((b) => !b.improvedAt);
  const done = all.filter((b) => b.improvedAt).sort((a, b) => b.improvedAt! - a.improvedAt!);
  const list = tab === 'open' ? open : done;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  useEffect(() => setPage((p) => Math.min(p, pages - 1)), [pages]);
  const shown = list.slice(page * PER_PAGE, (page + 1) * PER_PAGE);

  async function runTidy() {
    setTidy({ busy: true });
    const r = await post('/api/spots', { op: 'tidy' });
    setTidy({ busy: false, note: r.ok ? (r.message ?? (r.after < r.before ? `🧹 ${r.before} → ${r.after} topics.` : '🧹 Nothing to merge.')) : `Tidy failed: ${r.message ?? 'try again'}` });
  }

  return (
    <div className="spots">
      <div className="seg">
        <button className={`btn ${tab === 'open' ? 'on' : ''}`} onClick={() => (setTab('open'), setPage(0))}>🧠 Still learning ({open.length})</button>
        <button className={`btn ${tab === 'done' ? 'on' : ''}`} onClick={() => (setTab('done'), setPage(0))}>🎓 Nailed it ({done.length})</button>
      </div>

      {tab === 'open' && (
        <input
          className="spot-add"
          placeholder="+ a skill to learn, or something you tend to avoid ⏎"
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && adding.trim() && (post('/api/spots', { op: 'add', text: adding, force: true }), setAdding(''))}
        />
      )}

      {shown.length ? (
        <div className="spot-list">
          {shown.map((b) => (
            <SpotRow key={b.id} b={b} />
          ))}
        </div>
      ) : (
        <p className="muted small">{tab === 'open' ? 'Empty. [🧶 Untangle] something with 👽 Lazer and it fills itself.' : 'Nothing here yet. Click [🎓] on a topic when you feel it is solved.'}</p>
      )}

      {pages > 1 && (
        <div className="spot-pages">
          <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>◀</button>
          <span className="muted small">{page + 1} / {pages}</span>
          <button className="btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>▶</button>
        </div>
      )}

      {tab === 'open' && (
        <div className="settings-row">
          <button className="btn" disabled={tidy.busy || open.length < 2} title="Merges repeats and close lookalikes into one topic each (one Claude run)" onClick={runTidy}>
            {tidy.busy ? '🧹 Tidying…' : '🧹 Tidy'}
          </button>
          {snap.tidyUndo && !tidy.busy && (
            <button className="btn" title="Back to the list from before the last tidy" onClick={() => (post('/api/spots', { op: 'undo' }), setTidy({ busy: false, note: '↩ Back as it was.' }))}>
              ↩ Undo tidy
            </button>
          )}
          {tidy.note && <span className="muted small">{tidy.note}</span>}
        </div>
      )}
    </div>
  );
}

function SpotRow({ b }: { b: BlindSpot }) {
  const [text, setText] = useState<string | null>(null); // null = not editing
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(t);
  }, [sure]);
  const save = () => (text?.trim() && text.trim() !== b.text && post('/api/spots', { op: 'edit', id: b.id, text }), setText(null));
  return (
    <div className="spot-row">
      {text === null ? (
        <span className="spot-text" title="Click to edit" onClick={() => setText(b.text)}>{b.text}</span>
      ) : (
        <input autoFocus className="spot-text" value={text} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => (e.key === 'Enter' ? save() : e.key === 'Escape' && setText(null))} />
      )}
      <span className="muted small spot-meta">
        {b.practised ? `✓ practised ${b.practised}×` : '—'}
        {b.improvedAt ? ` · 🎓 ${date(b.improvedAt)}` : ''}
      </span>
      {b.improvedAt ? (
        <button className="btn" title="Not over it yet: back to [🧠 Still learning]" onClick={() => post('/api/spots', { op: 'unimprove', id: b.id })}>↩</button>
      ) : (
        <button className="btn" title="Nailed it: a 🏆 win + a new animal in the 🐠 Pond. Moma stops using it" onClick={() => post('/api/spots', { op: 'improve', id: b.id })}>🎓</button>
      )}
      <button className="btn danger" title={sure ? 'Click again to delete' : 'Delete'} onClick={() => (sure ? post('/api/spots', { op: 'delete', id: b.id }) : setSure(true))}>
        {sure ? 'Delete?' : '✕'}
      </button>
    </div>
  );
}
