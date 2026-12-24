import { useEffect, useState } from 'react';

// 📱 📄 Which file, folder or list is open over the page (Phase 33d…33f). Each one is a step in the browser's history, so the
// phone's Back button goes back through them, then to the chat you came from.

export interface Place {
  view: 'file' | 'folder' | 'changed';
  root: string; // a session's id, or 'lazer': the PC knows its folder
  path: string;
  askIn: string; // the chat you came from: "ask about these lines" lands in its box
  line?: number;
  lastLine?: number;
  find?: string; // a folder page that starts with a search
  changes?: boolean; // a file that opens on its red and green
}

export function useFilePlace(): { place: Place | null; go: (place: Place) => void; back: () => void; close: () => void; forget: () => void } {
  const [place, setPlace] = useState<Place | null>(() => history.state?.place ?? null);
  useEffect(() => {
    const moved = () => setPlace(history.state?.place ?? null);
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, []);
  return {
    place,
    go: (next) => {
      history.pushState({ ...history.state, place: next, depth: (history.state?.depth ?? 0) + 1 }, '');
      setPlace(next);
    },
    back: () => history.back(),
    close: () => history.go(-(history.state?.depth ?? 1)), // straight to the chat
    forget: () => setPlace(null), // the history moved on by itself
  };
}

export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

export type Kind = 'markdown' | 'table' | 'html' | 'image' | 'video' | 'audio' | 'pdf' | 'code';
const KINDS: [Kind, RegExp][] = [
  ['markdown', /\.(md|markdown|mdx)$/i],
  ['table', /\.(csv|tsv)$/i],
  ['html', /\.html?$/i],
  ['image', /\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i],
  ['video', /\.(mp4|m4v|mov|webm|ogv|mkv)$/i],
  ['audio', /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i],
  ['pdf', /\.pdf$/i],
];
export const kindOf = (path: string): Kind => KINDS.find(([, ending]) => ending.test(path))?.[0] ?? 'code';
const ICON: Record<Kind, string> = { markdown: '📝', table: '📊', html: '🌐', image: '🖼️', video: '🎬', audio: '🎵', pdf: '📕', code: '📄' };
export const iconOf = (path: string) => ICON[kindOf(path)];

export const fileUrl = (what: string, root: string, path: string, more = '') => `/phone/api/files/${what}?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}${more}`;
export const sizeOf = (bytes: number) => (bytes < 1_000 ? `${bytes} B` : bytes < 1_000_000 ? `${Math.round(bytes / 1_000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);
export const whenOf = (at: number) => {
  const date = new Date(at), today = date.toDateString() === new Date().toDateString();
  return today ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString([], { day: 'numeric', month: 'short' });
};
