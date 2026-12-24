import fs from 'node:fs';
import path from 'node:path';
import { secretName } from './fileDoor.ts';
import { filesIn } from './gitFiles.ts';

// 📱 🔎 Find a file by name in a session's folder (Phase 33e). A git project: what git lists, so nothing from .gitignore.
// Any other folder is walked, without the big folders nobody looks in.

const SKIP = new Set(['node_modules', 'bower_components', '.venv', 'venv', '__pycache__', '.next', '.cache', 'dist', 'build', 'out', 'target', 'vendor']);
const MAX_WALKED = 30_000, MAX_MS = 3_000;
const KEEP_MS = 10_000; // you type letter by letter: the same list serves them all
const lists = new Map<string, { at: number; files: Promise<string[]> }>();

async function walk(root: string): Promise<string[]> {
  const found: string[] = [], waiting = [''];
  const until = Date.now() + MAX_MS;
  while (waiting.length && found.length < MAX_WALKED && Date.now() < until) {
    const folder = waiting.shift()!; // the near ones first
    for (const entry of await fs.promises.readdir(path.join(root, folder), { withFileTypes: true }).catch(() => [])) {
      const relative = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory() && !SKIP.has(entry.name.toLowerCase()) && !secretName(entry.name)) waiting.push(relative); // links aren't followed
      else if (entry.isFile()) found.push(relative);
    }
  }
  return found;
}

export function projectFiles(root: string): Promise<string[]> {
  const known = lists.get(root);
  if (known && Date.now() - known.at < KEEP_MS) return known.files;
  const files = filesIn(root).then((listed) => listed ?? walk(root));
  lists.set(root, { at: Date.now(), files });
  return files;
}

/** every word you typed is in the path; a match in the name itself comes first, then the shorter path */
export async function findByName(root: string, typed: string, max: number): Promise<{ files: string[]; more: boolean }> {
  const words = typed.toLowerCase().replaceAll('\\', '/').split(/\s+/).filter(Boolean);
  if (!words.length) return { files: [], more: false };
  const rank = (file: string) => {
    const name = file.slice(file.lastIndexOf('/') + 1);
    return name === words[0] ? 0 : name.startsWith(words[0]) ? 1 : words.every((word) => name.includes(word)) ? 2 : 3;
  };
  const hits = (await projectFiles(root)).filter((file) => words.every((word) => file.toLowerCase().includes(word))).map((file) => ({ file, rank: rank(file.toLowerCase()) }));
  hits.sort((left, right) => left.rank - right.rank || left.file.length - right.file.length || left.file.localeCompare(right.file));
  return { files: hits.slice(0, max).map((hit) => hit.file), more: hits.length > max };
}
