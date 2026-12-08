// 🫧 Loose ends (Phase 20, D-621…D-627, D-646): Queue cards right after something is done.
// A dirty repo: Take me there (its VSCode workspace) · Ignore Once · Ignore Forever (picked files).
// Undone steps: only Take me there. It never ticks them for you: it annoys you on purpose (D-626).
import { useEffect, useState } from 'react';
import type { LooseCard } from '../shared/types.ts';
import { getJson, post } from './bits.tsx';

const FOREVER_TIP = 'Ignored in VS-Stagent only: your repo and its .gitignore are untouched. Handy for local dev configs that are always dirty.';

const repoName = (r: string) => r.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? r;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** the same card as 💧 / 🧘 (D-625), in the same list below Now: emoji · text · buttons */
export function LooseCards({ cards, onShow, toast }: { cards: LooseCard[]; onShow: (id: string, title: string) => void; toast: (t: string, k?: 'ok' | 'warn' | 'err') => void }) {
  return <>{cards.map((c) => (c.kind === 'steps' ? <StepsCard key={c.id} c={c} onShow={onShow} /> : <RepoCard key={c.id} c={c} toast={toast} />))}</>;
}

function StepsCard({ c, onShow }: { c: LooseCard; onShow: (id: string, title: string) => void }) {
  const steps = c.steps ?? [];
  return (
    <div className="suggestion wellness">
      <span className="s-emoji">🫧</span>
      <div className="s-text">
        <b>{c.itemTitle}</b> is done, but {plural(steps.length, 'step')} {steps.length === 1 ? "isn't" : "aren't"}
        <div className="small muted">
          {steps.slice(0, 6).map((s) => `⬜ ${s}`).join(' · ')}
          {steps.length > 6 && ` · …and ${steps.length - 6} more`}
        </div>
      </div>
      <button className="btn" title="Show the task. Tick them, delete them, or reopen it." onClick={() => onShow(c.itemId, c.itemTitle)}>
        Take me there
      </button>
    </div>
  );
}

function RepoCard({ c, toast }: { c: LooseCard; toast: (t: string, k?: 'ok' | 'warn' | 'err') => void }) {
  const files = c.files ?? [];
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(files));
  const flip = (f: string) => setPicked((s) => (s.has(f) ? (s.delete(f), new Set(s)) : new Set(s.add(f))));
  const what = [files.length ? `${plural(files.length, 'file')} not committed` : '', c.unpushed ? `${plural(c.unpushed, 'commit')} not pushed` : ''].filter(Boolean).join(' · ');
  return (
    <div className="suggestion wellness">
      <span className="s-emoji">🫧</span>
      <div className="s-text">
        <b>📁 {repoName(c.repo ?? '')}</b> · {what}
        <div className="small muted">
          after {c.emoji} {c.itemTitle}
        </div>
        {files.length > 0 && !picking && (
          // one file per line: a " · " run of long names was a wall to read
          <div className="small muted mono loose-list">
            {files.slice(0, 4).map((f) => (
              <div key={f}>{f}</div>
            ))}
            {files.length > 4 && <div>…and {files.length - 4} more</div>}
          </div>
        )}
        {picking && (
          <div className="loose-pick">
            <div className="muted small">Ignore these forever (in VS-Stagent only):</div>
            {files.map((f) => (
              <label key={f} className="loose-file mono">
                <input type="checkbox" checked={picked.has(f)} onChange={() => flip(f)} /> {f}
              </label>
            ))}
          </div>
        )}
      </div>
      <div className="loose-btns">
        <button className="btn" title="Open this repo in VSCode" onClick={() => post('/api/loose', { op: 'open', id: c.id }).then((r) => !r.ok && toast(r.message ?? 'Could not open it', 'warn'))}>
          Take me there
        </button>
        <button className="btn" title="Hide this card. Next time something here is done, it checks again." onClick={() => post('/api/loose', { op: 'once', id: c.id })}>
          Ignore once
        </button>
        {files.length > 0 &&
          (picking ? (
            <>
              <button className="btn primary" title={FOREVER_TIP} disabled={!picked.size} onClick={() => post('/api/loose', { op: 'forever', id: c.id, files: [...picked] }).then(() => setPicking(false))}>
                Ignore {plural(picked.size, 'file')} forever
              </button>
              <button className="btn" onClick={() => setPicking(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button className="btn" title={FOREVER_TIP} onClick={() => (setPicked(new Set(files)), setPicking(true))}>
              Ignore forever…
            </button>
          ))}
      </div>
    </div>
  );
}

/** ⚙ the files you ignored forever, per repo, each with ✕ = watch it again (nice to have, D-624) */
export function LooseIgnored() {
  const [list, setList] = useState<{ repo: string; files: string[] }[] | undefined>();
  useEffect(() => {
    getJson('/api/loose/ignored').then((r) => setList(r?.ignored ?? []));
  }, []);
  if (!list) return <div className="muted small">…</div>;
  if (!list.length) return <div className="muted small">Nothing ignored.</div>;
  return (
    <div className="loose-ignored">
      {list.map((r) => (
        <div key={r.repo}>
          <div className="small">📁 {repoName(r.repo)}</div>
          {r.files.map((f) => (
            <div key={f} className="loose-ig-row mono small">
              {f}
              <button className="btn small" title="Watch this file again" onClick={() => post('/api/loose', { op: 'unignore', repo: r.repo, file: f }).then((x) => x.ignored && setList(x.ignored))}>
                ✕
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
