import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Named } from '../../../server/phoneFiles.ts';
import { addToKept, api } from '../api.ts';
import { Composer, draftOf } from './Composer.tsx';
import { CodeView } from './CodeView.tsx';
import { DiffView } from './DiffView.tsx';
import { ChangedPage, FolderPage } from './Lists.tsx';
import { ImageView, PdfView, PlayerView } from './MediaViews.tsx';
import { HtmlView, MarkdownView, TableView } from './PageViews.tsx';
import { fileUrl, folderOf, kindOf, nameOf, type Place } from './where.ts';

// 📱 📄 The files of a session's project, over the page you came from (Phase 33d…33f, D-1152…D-1158). Only looking.

interface Props {
  place: Place;
  who: string; // who gets what you write here
  go: (place: Place) => void;
  back: () => void;
  close: () => void;
  say: (text: string, bad?: boolean) => void;
  onStatus: (status: number) => boolean;
}

/** a file name you tapped: the PC says which file that is */
export async function openNamed(name: string, from: { root: string; askIn: string }, { go, say, onStatus }: Pick<Props, 'go' | 'say' | 'onStatus'>): Promise<void> {
  try {
    const { status, body } = await api<Named & { why?: string; message?: string }>(fileUrl('named', from.root, name));
    if (onStatus(status)) return;
    if (body.ok) return go({ view: body.folder ? 'folder' : 'file', root: body.root, askIn: from.askIn, path: body.path, line: body.line, lastLine: body.lastLine });
    if (body.why === 'many') return go({ view: 'folder', ...from, path: '', find: name.replace(/(#L|:)\d.*$/, '') });
    say(body.message ?? 'That didn’t work.', true);
  } catch {
    say('Can’t reach your PC (Tailscale off?)', true);
  }
}

/** a click inside Claude's words: a file name opens the file */
export const onFileLink = (open: (name: string) => void) => (e: React.MouseEvent) => {
  const link = (e.target as Element).closest('a[data-local]');
  if (link) (e.preventDefault(), open(link.getAttribute('data-local')!));
};

export function Files(props: Props) {
  const { place, who, back, close, say, onStatus } = props;
  useEffect(() => {
    document.body.classList.add('files-open'); // the page underneath stays where it was
    return () => document.body.classList.remove('files-open');
  }, []);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const title = place.view === 'changed' ? 'Changed files' : place.path ? nameOf(place.path) : 'Files';
  return (
    <div ref={box} className="files" role="dialog" aria-label={title} tabIndex={-1}>
      <header className="files-head">
        <button className="pill" aria-label="Back" onClick={back}>
          ←
        </button>
        <div className="row-main">
          <b className="clip">{title}</b>
          {place.path && <span className="muted small clip">{folderOf(place.path) || 'the project’s own folder'}</span>}
        </div>
        <button className="pill" aria-label="Close the files" onClick={close}>
          ✕
        </button>
      </header>
      <Safe key={`${place.view} ${place.root} ${place.path}`}>
        {place.view === 'folder' ? <FolderPage {...props} /> : place.view === 'changed' ? <ChangedPage {...props} /> : <FilePage {...props} />}
      </Safe>
      <Composer key={place.askIn} askIn={place.askIn} who={who} nameOfFile={place.view === 'file' ? () => nameForChat(place) : undefined} say={say} onStatus={onStatus} />
    </div>
  );
}

/** the file's name as the one you write to knows it: 👽 Lazer, or another session, needs the project too */
async function nameForChat({ root, path, askIn }: Place): Promise<string> {
  if (askIn === root) return path;
  const { body } = await api<{ project?: string }>(fileUrl('text', root, path)).catch(() => ({ body: {} as { project?: string } }));
  return body.project ? `${body.project}/${path}` : path;
}

const PAGES = { markdown: '📖 Page', table: '📊 Table', html: '🌐 Page', image: '🖼️ Picture' } as const;
type Tab = 'page' | 'source' | 'changes';

function FilePage({ place, go, say, onStatus }: Props) {
  const { root, path, askIn } = place;
  const kind = kindOf(path);
  const isText = !['image', 'video', 'audio', 'pdf'].includes(kind) || /\.svg$/i.test(path);
  const page = kind in PAGES ? PAGES[kind as keyof typeof PAGES] : undefined;
  // a link to a line means the source, also in a markdown file
  const [tab, setTab] = useState<Tab>(place.changes && isText ? 'changes' : page && !place.line ? 'page' : 'source');
  const file = { root, path, say, onStatus };
  const ask = async (first: number, last: number) => {
    addToKept(draftOf(askIn), `${await nameForChat(place)}:${first === last ? first : `${first}-${last}`}`);
    document.querySelector<HTMLTextAreaElement>('.file-composer textarea')?.focus(); // the box is right below
  };
  if (!isText) return kind === 'image' ? <ImageView {...file} /> : kind === 'pdf' ? <PdfView {...file} /> : <PlayerView {...file} kind={kind} />;
  const tabs: [Tab, string][] = [...(page ? [['page', page] as [Tab, string]] : []), ['source', page ? '📄 Source' : '📄 File'], ['changes', '🟩 Changes']];
  return (
    <>
      <div className="chips file-tabs">
        {tabs.map(([id, word]) => (
          <button key={id} className={`pill ${tab === id ? 'on' : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {word}
          </button>
        ))}
      </div>
      {tab === 'changes' ? (
        <DiffView {...file} />
      ) : tab === 'source' ? (
        <CodeView {...file} line={place.line} lastLine={place.lastLine} onAsk={(first, last) => void ask(first, last)} />
      ) : kind === 'markdown' ? (
        <MarkdownView {...file} onLink={(name) => void openNamed(name, { root, askIn }, { go, say, onStatus })} />
      ) : kind === 'table' ? (
        <TableView {...file} />
      ) : kind === 'html' ? (
        <HtmlView {...file} />
      ) : (
        <ImageView {...file} />
      )}
    </>
  );
}

/** one odd file must not take the whole app down */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  render = () => (this.state.broken ? <p className="muted">Something went wrong showing this. Try it on the PC.</p> : this.props.children);
}
