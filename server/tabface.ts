import fs from 'node:fs';
import path from 'node:path';
import type { SessionView } from '../shared/types.ts';
import { ALL_FACES } from './animals.ts';
import { PROJECTS_DIR } from './paths.ts';
import { cleanPrompt } from './transcripts.ts';

// 🦊 Face on tab (D-187): the ONE place VS-Stagent writes into Claude's files, and only when you press the button.
// It appends the exact line VSCode's own "Rename session tab" appends: {"type":"custom-title",…}.
// The name VSCode shows is kept; only the animal goes in front. An open tab picks it up when it's reopened.

const FACES = [...ALL_FACES.map((e) => e + ' '), '🐳 ']; // old faces too (🐖 Hog…); 🐳 = the whale's old face (now 🐋)

export function addTabFace(s: SessionView, file: string | undefined, vscodeName: string | undefined): { ok: boolean; message: string; name?: string } {
  if (!file) return { ok: false, message: "Can't find this session's transcript." };
  const real = path.resolve(file);
  if (!real.startsWith(path.resolve(PROJECTS_DIR) + path.sep) || path.basename(real) !== `${s.id}.jsonl`) return { ok: false, message: 'Refusing: unexpected transcript path.' };
  // no title yet → your last prompt, cleaned (it used to carry VSCode's <ide_opened_file> block into the tab name)
  let name = cleanPrompt(vscodeName || s.lastPrompt || '').replace(/\s+/g, ' ').trim() || s.folder;
  if (name.startsWith(s.animal.emoji + ' ')) return { ok: true, message: 'Already has its face.', name };
  const old = FACES.find((f) => name.startsWith(f)); // an older face (animal changed) → swap it
  if (old) name = name.slice(old.length);
  if (name.length > 80) name = name.slice(0, 79) + '…';
  const customTitle = `${s.animal.emoji} ${name}`;
  try {
    // VSCode writes the same thing while the session runs, so appending one whole line is safe
    fs.appendFileSync(real, JSON.stringify({ type: 'custom-title', sessionId: s.id, customTitle }) + '\n');
  } catch (e) {
    return { ok: false, message: `Couldn't write: ${(e as Error).message}` };
  }
  return { ok: true, message: `${s.animal.emoji} Added: "${customTitle}". An open tab shows it after you reopen it (or reload the VSCode window).`, name: customTitle };
}
