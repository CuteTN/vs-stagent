import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TextPart } from '../../../server/phoneFiles.ts';
import { api } from '../api.ts';
import { colour } from './highlight.ts';
import { fileUrl, nameOf } from './where.ts';

// 📄 A text file, 500 lines at a time: the next ones come when you get near them. Tap a line number, then another one, to
// pick lines and ask Claude about them (D-1156).

export interface FileProps {
  root: string;
  path: string;
  say: (text: string, bad?: boolean) => void;
  onStatus: (status: number) => boolean;
}
type Loaded = { first: number; lines: string[]; cut: Set<number>; total: number; version: string };
const CONTEXT = 30; // lines above the one a link names
const STEP = 500;

const read = (root: string, path: string, from: number) => api<TextPart & { message?: string }>(fileUrl('text', root, path, `&from=${from}`));

/** the whole text of a file you see as a page: markdown, a table, HTML */
export function useWholeText({ root, path, onStatus }: FileProps, maxLines = 5_000): { text?: string; problem?: string; shortened: boolean } {
  const [state, setState] = useState<{ text?: string; problem?: string; shortened: boolean }>({ shortened: false });
  useEffect(() => {
    let current = true;
    void (async () => {
      const lines: string[] = [];
      for (let from = 1, total = 1; from <= total && lines.length < maxLines; from += STEP) {
        const { status, body } = await read(root, path, from);
        if (!current || onStatus(status)) return;
        if (!body.ok) return setState({ problem: body.message ?? 'That didn’t work.', shortened: false });
        lines.push(...body.lines);
        total = body.total;
        if (total > maxLines && from + STEP > maxLines) return setState({ text: lines.join('\n'), shortened: true });
      }
      if (current) setState({ text: lines.join('\n'), shortened: false });
    })().catch(() => current && setState({ problem: 'Can’t reach your PC (Tailscale off?)', shortened: false }));
    return () => void (current = false);
  }, [root, path]);
  return state;
}

export function CodeView({ root, path, say, onStatus, line, lastLine, onAsk }: FileProps & { line?: number; lastLine?: number; onAsk: (first: number, last: number) => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [html, setHtml] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const [picked, setPicked] = useState<{ first: number; last: number } | null>(line ? { first: line, last: Math.max(line, lastLine ?? line) } : null);
  const [wrap, setWrap] = useState(() => localStorage.getItem('files:wrap') !== 'off');
  const busy = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const heightBefore = useRef<number>(undefined); // lines came in above: what you read stays where it is
  const shown = useRef(false);

  const load = async (from: number, how: 'start' | 'after' | 'before') => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { status, body } = await read(root, path, from);
      if (onStatus(status)) return;
      if (!body.ok) return setProblem(body.message ?? 'That didn’t work.');
      if (loaded && how !== 'start' && body.version !== loaded.version) {
        busy.current = false;
        say('The file changed on the PC. Here’s the new one.');
        return void (await load(loaded.first, 'start'));
      }
      const cut = new Set(body.cut);
      if (how === 'start' || !loaded) setLoaded({ first: body.from, lines: body.lines, cut, total: body.total, version: body.version });
      else if (how === 'after') setLoaded({ ...loaded, lines: [...loaded.lines, ...body.lines], cut: new Set([...loaded.cut, ...cut]) });
      else {
        heightBefore.current = box.current?.scrollHeight;
        setLoaded({ ...loaded, first: body.from, lines: [...body.lines.slice(0, loaded.first - body.from), ...loaded.lines], cut: new Set([...loaded.cut, ...cut]) });
      }
    } catch {
      say('Can’t reach your PC (Tailscale off?)', true);
    } finally {
      busy.current = false;
    }
  };
  useEffect(() => void load(Math.max(1, (line ?? 1) - CONTEXT), 'start'), [root, path]);

  useEffect(() => {
    if (!loaded) return;
    let current = true;
    void colour(loaded.lines, nameOf(path)).then((coloured) => current && setHtml(coloured));
    return () => void (current = false);
  }, [loaded]);

  const last = loaded ? loaded.first + loaded.lines.length - 1 : 0;
  const more = !!loaded && last < loaded.total;
  useEffect(() => {
    if (!more || !end.current) return;
    const near = new IntersectionObserver(([entry]) => entry.isIntersecting && void load(last + 1, 'after'), { root: end.current.closest('.files'), rootMargin: '1200px' });
    near.observe(end.current);
    return () => near.disconnect();
  }, [more, last, loaded]);

  // a link to a line: that one in the middle of the screen, once
  useLayoutEffect(() => {
    if (heightBefore.current !== undefined && box.current) {
      const scroller = box.current.closest('.files');
      scroller?.scrollBy({ top: box.current.scrollHeight - heightBefore.current, behavior: 'instant' });
      heightBefore.current = undefined;
    }
    if (shown.current || !loaded) return;
    shown.current = true;
    if (line) box.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: 'center' });
  }, [loaded]);

  if (problem) return <p className="muted">{problem}</p>;
  if (!loaded) return <p className="muted">Loading…</p>;
  if (loaded.total === 1 && !loaded.lines[0]) return <p className="muted">This file is empty.</p>;

  const pick = (number: number) => {
    if (!picked || picked.first !== picked.last) return setPicked({ first: number, last: number });
    if (picked.first === number) return setPicked(null);
    setPicked({ first: Math.min(picked.first, number), last: Math.max(picked.last, number) });
  };
  const isPicked = (number: number) => !!picked && number >= picked.first && number <= picked.last;
  // colours come a moment later, for the lines that were there: the new ones show plain until then
  const coloured = html.length === loaded.lines.length ? html : null;
  return (
    <>
      <div className="chips file-tools">
        <button className="pill" aria-pressed={wrap} onClick={() => (localStorage.setItem('files:wrap', wrap ? 'off' : 'on'), setWrap(!wrap))}>
          {wrap ? '↔ Long lines' : '↩ Wrap lines'}
        </button>
        <span className="muted small">{picked ? 'Tap another number for more lines' : 'Tap a line number to ask about it'}</span>
      </div>
      {loaded.first > 1 && (
        <button className="pill" onClick={() => load(Math.max(1, loaded.first - STEP), 'before')}>
          ↑ Earlier lines
        </button>
      )}
      <div ref={box} className={`code-lines ${wrap ? 'wrap' : ''}`}>
        {loaded.lines.map((text, index) => {
          const number = loaded.first + index;
          return (
            <div key={number} data-line={number} className={isPicked(number) ? 'code-line picked' : 'code-line'}>
              <button className="line-number" aria-label={`Line ${number}`} aria-pressed={isPicked(number)} onClick={() => pick(number)}>
                {number}
              </button>
              {coloured ? <code dangerouslySetInnerHTML={{ __html: coloured[index] || ' ' }} /> : <code>{text || ' '}</code>}
              {loaded.cut.has(number) && <span className="muted small"> … too long, cut here</span>}
            </div>
          );
        })}
      </div>
      <div ref={end} className="muted small center">
        {more ? 'Loading more…' : `${loaded.total.toLocaleString()} line${loaded.total === 1 ? '' : 's'}`}
      </div>
      {picked && (
        <div className="picked-bar">
          <span>{picked.first === picked.last ? `Line ${picked.first}` : `Lines ${picked.first}–${picked.last}`}</span>
          <button className="pill" onClick={() => setPicked(null)}>
            ✕ Clear
          </button>
          <button className="pill yes" onClick={() => (onAsk(picked.first, picked.last), setPicked(null))}>
            💬 Ask about it
          </button>
        </div>
      )}
    </>
  );
}
