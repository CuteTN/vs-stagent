import { useEffect, useState } from 'react';
import type { Changes } from '../../../server/phoneFiles.ts';
import { api } from '../api.ts';
import type { FileProps } from './CodeView.tsx';
import { fileUrl, whenOf } from './where.ts';

// 🟩🟥 What changed in this file (Phase 33f, D-1156): since the last commit, or Claude's own edits in this session

export function DiffView({ root, path, onStatus }: FileProps) {
  const [changes, setChanges] = useState<Changes | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    void api<Changes & { message?: string }>(fileUrl('diff', root, path))
      .then(({ status, body }) => current && !onStatus(status) && (body.ok ? setChanges(body) : setProblem(body.message ?? 'That didn’t work.')))
      .catch(() => current && setProblem('Can’t reach your PC (Tailscale off?)'));
    return () => void (current = false);
  }, [root, path]);
  if (problem) return <p className="muted">{problem}</p>;
  if (!changes) return <p className="muted">Loading…</p>;
  if (!changes.edits.length) return <p className="muted">No changes here since the last commit, and none by Claude in this session.</p>;
  const lines = changes.edits.flatMap((edit) => edit.hunks.flatMap((hunk) => hunk.lines));
  const count = (sign: string) => lines.filter((line) => line.startsWith(sign)).length;
  return (
    <>
      <p className="muted small">
        {changes.since === 'commit' ? 'Since the last commit' : 'Claude’s edits in this session, the newest first'} · <span className="added">+{count('+')}</span> <span className="removed">−{count('-')}</span>
      </p>
      {changes.edits.map((edit, index) => (
        <section key={index}>
          {changes.since === 'session' && <h3 className="muted small">{whenOf(edit.at)}</h3>}
          {edit.hunks.map((hunk, place) => (
            <Hunk key={place} {...hunk} />
          ))}
        </section>
      ))}
    </>
  );
}

function Hunk({ oldStart, newStart, lines }: Changes['edits'][number]['hunks'][number]) {
  let before = oldStart, after = newStart;
  return (
    <div className="diff">
      {lines.map((line, index) => {
        const sign = line[0];
        const number = sign === '-' ? before : after;
        if (sign !== '+') before++;
        if (sign !== '-') after++;
        return (
          <div key={index} className={`diff-line ${sign === '+' ? 'in' : sign === '-' ? 'out' : ''}`}>
            <span className="line-number">{number}</span>
            <span className="sign">{sign === '-' ? '−' : sign}</span>
            <code>{line.slice(1) || ' '}</code>
          </div>
        );
      })}
    </div>
  );
}
