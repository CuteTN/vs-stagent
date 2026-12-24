import { useEffect, useState, type ReactNode } from 'react';
import type { ChangedList, FolderList, FoundList } from '../../../server/phoneFiles.ts';
import { api } from '../api.ts';
import { fileUrl, folderOf, iconOf, nameOf, sizeOf, whenOf, type Place } from './where.ts';

// 📂 A folder, a search by name, and what changed (Phase 33d, 33e)

interface Props {
  place: Place;
  go: (place: Place) => void;
  onStatus: (status: number) => boolean;
}

/** an answer from the PC; the old one stays on the screen until the new one is there */
function useAnswer<Answer>(url: string | undefined, onStatus: Props['onStatus']): { answer?: Answer; problem?: string } {
  const [state, setState] = useState<{ answer?: Answer; problem?: string }>({});
  useEffect(() => {
    if (!url) return setState({});
    let current = true;
    void api<{ ok?: boolean; message?: string }>(url)
      .then(({ status, body }) => current && !onStatus(status) && setState(body.ok ? { answer: body as Answer } : { problem: body.message ?? 'That didn’t work.' }))
      .catch(() => current && setState({ problem: 'Can’t reach your PC (Tailscale off?)' }));
    return () => void (current = false);
  }, [url]);
  return state;
}

const SHUT = { secret: 'may hold passwords or keys: stays on the PC', outside: 'leads out of the project: stays on the PC' };

function Row({ icon, name, below, shut, onOpen }: { icon: string; name: string; below?: ReactNode; shut?: keyof typeof SHUT; onOpen?: () => void }) {
  const inside = (
    <>
      <span className="clip">
        {shut ? '🔒' : icon} {name}
      </span>
      {(shut || below) && <span className="muted small clip">{shut ? SHUT[shut] : below}</span>}
    </>
  );
  return <li>{shut || !onOpen ? <div className="row-main muted">{inside}</div> : <button className="row-main row-open" onClick={onOpen}>{inside}</button>}</li>;
}

export function FolderPage({ place, go, onStatus }: Props) {
  const [typed, setTyped] = useState(place.find ?? '');
  const [asked, setAsked] = useState(place.find ?? '');
  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const folder = useAnswer<FolderList>(fileUrl('list', place.root, place.path), onStatus);
  const found = useAnswer<FoundList>(asked ? fileUrl('find', place.root, asked) : undefined, onStatus);
  const open = (path: string, isFolder = false) => go({ view: isFolder ? 'folder' : 'file', root: place.root, askIn: place.askIn, path });
  const { answer, problem } = asked ? found : folder;
  return (
    <>
      <input className="field" type="search" aria-label="Find a file by name" placeholder="🔎 Find a file in the whole project" value={typed} onChange={(e) => setTyped(e.target.value)} />
      {problem ? (
        <p className="muted">{problem}</p>
      ) : !answer ? (
        <p className="muted">Loading…</p>
      ) : (
        <ul className="rows">
          {'entries' in answer
            ? answer.entries.map((entry) => {
                const path = answer.folder ? `${answer.folder}/${entry.name}` : entry.name;
                return <Row key={entry.name} icon={entry.folder ? '📁' : iconOf(entry.name)} name={entry.name} shut={entry.shut} below={!entry.folder && entry.size !== undefined && `${sizeOf(entry.size)} · ${whenOf(entry.changedAt!)}`} onOpen={() => open(path, entry.folder)} />;
              })
            : answer.files.map((file) => <Row key={file.path} icon={iconOf(file.path)} name={nameOf(file.path)} below={folderOf(file.path)} shut={file.shut} onOpen={() => open(file.path)} />)}
        </ul>
      )}
      {answer && !('entries' in answer ? answer.entries : answer.files).length && <p className="muted">{asked ? 'No file with that name.' : 'This folder is empty.'}</p>}
      {answer?.more && <p className="muted small">{asked ? 'Only the first 100. Type a bit more to narrow it down.' : 'Only the first 1,000. Find the others by name.'}</p>}
    </>
  );
}

export function ChangedPage({ place, go, onStatus }: Props) {
  const { answer, problem } = useAnswer<ChangedList>(fileUrl('changed', place.root, ''), onStatus);
  if (problem) return <p className="muted">{problem}</p>;
  if (!answer) return <p className="muted">Loading…</p>;
  if (!answer.files.length) return <p className="muted">Nothing changed: Claude edited no file here in this session, and everything is committed.</p>;
  return (
    <ul className="rows">
      {answer.files.map((file) => (
        <Row
          key={file.path}
          icon={file.deleted ? '🗑️' : iconOf(file.path)}
          name={nameOf(file.path)}
          shut={file.shut}
          below={[folderOf(file.path), file.deleted ? 'deleted' : file.at && whenOf(file.at), file.uncommitted && 'not committed yet'].filter(Boolean).join(' · ')}
          onOpen={file.deleted ? undefined : () => go({ view: 'file', root: place.root, askIn: place.askIn, path: file.path, changes: true })}
        />
      ))}
    </ul>
  );
}
