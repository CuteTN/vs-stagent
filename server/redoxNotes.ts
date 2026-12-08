import fs from 'node:fs';
import path from 'node:path';
import type { RedoxNote } from '../shared/types.ts';
import { REDOX_DIR } from './paths.ts';
import { state } from './state.ts';

// 📝 ♾️ Redox's pending notes (D-686): what a flow run changed, a cache that helps 🪬 Retrox, never required by him.
// They live at Redox level (the router's folder, D-593), one file per item AND profile: `notes-<id>--<profile>.md`, so
// a Write can delete only the notes of the profile it folds in (D-749). Older notes were `notes-<id>.md` with the
// profile on their first line: still read. Only this code deletes notes, never Retrox (D-719).

const NOTE_RE = /^notes-(.+?)(?:--([a-z0-9]+(?:-[a-z0-9]+)*))?\.md$/i;
export const isNoteFile = (f: string) => NOTE_RE.test(f);
export const noteFile = (id: string, profile: string) => `notes-${id}--${profile}.md`;

/** the first line that says what changed: not the profile line, a heading, or a bare date (D-750) */
function firstChange(text: string): string | undefined {
  for (const raw of text.split('\n')) {
    const l = raw.trim().replace(/^[-*]\s+/, '');
    if (!l || /^profile:/i.test(l) || /^#/.test(l) || /^\d{4}-\d{2}-\d{2}[\d\s:T.-]*:?$/.test(l)) continue;
    return l.length > 140 ? `${l.slice(0, 139)}…` : l;
  }
  return undefined;
}

export function listNotes(titleOf: (id: string) => string | undefined = () => undefined): (RedoxNote & { path: string; text: string })[] {
  let files: string[] = [];
  try {
    files = fs.readdirSync(REDOX_DIR);
  } catch {
    return []; // no Redox yet
  }
  return files.flatMap((file) => {
    const m = file.match(NOTE_RE);
    if (!m) return [];
    const full = path.join(REDOX_DIR, file);
    try {
      const text = fs.readFileSync(full, 'utf8');
      const profile = m[2]?.toLowerCase() ?? text.match(/^\s*profile:\s*(?:redox-)?([a-z0-9-]+)/im)?.[1]?.toLowerCase();
      return [{ file, path: full, text, id: m[1], title: titleOf(m[1]), profile, first: firstChange(text), at: fs.statSync(full).mtimeMs }];
    } catch {
      return [];
    }
  });
}

/** On Write: the item's notes for the profile it was written into are folded in now; its notes for other profiles stay (D-749) */
export function deleteNotesOf(id: string, profile: string): number {
  let n = 0;
  for (const x of listNotes()) {
    if (x.id !== id || x.profile !== profile) continue;
    // an older one-file-per-item note may hold runs of SEVERAL profiles: it stays until they're all retro'd, or it's old
    if (!x.file.includes('--') && (x.text.match(/^\s*profile:/gim)?.length ?? 0) > 1) continue;
    fs.rmSync(x.path, { force: true });
    n++;
  }
  return n;
}

/** At start + every few hours: notes nobody folded in go after the ⚙ cap (D-687), without merging */
export function pruneNotes(): void {
  const cut = new Date();
  cut.setMonth(cut.getMonth() - state.settings.redoxNotesMonths);
  for (const x of listNotes()) if (x.at < cut.getTime()) fs.rmSync(x.path, { force: true });
}
