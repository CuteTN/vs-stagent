import { execFile } from 'node:child_process';
import path from 'node:path';

// 📱 📄 What git knows about a session's folder, for the files on the phone (Phase 33d…33f). Only looking: git is told not to
// start any program a project's settings could name (fsmonitor, an own diff tool), and not to lock: Claude may be committing.

const git = (folder: string, args: string[]) =>
  new Promise<string | undefined>((resolve) =>
    execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', '--no-optional-locks', '-C', folder, ...args], { timeout: 5_000, windowsHide: true, maxBuffer: 16_000_000 }, (error, out) => resolve(error ? undefined : out)),
  );

/** new, changed and deleted files that aren't committed, under this folder, as full paths; none when it isn't a git project */
export async function uncommittedIn(folder: string): Promise<{ path: string; isNew: boolean }[]> {
  const [top, status] = await Promise.all([git(folder, ['rev-parse', '--show-toplevel']), git(folder, ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', '.'])]);
  if (!top || !status) return [];
  return status.split('\0').flatMap((line) => (line.length > 3 ? [{ path: path.join(top.trim(), line.slice(3)), isNew: line.startsWith('??') || line.startsWith('A') }] : []));
}

/** every file of the project, without what .gitignore leaves out; undefined = not a git project */
export async function filesIn(folder: string): Promise<string[] | undefined> {
  const out = await git(folder, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--deduplicate']);
  return out?.split('\0').filter(Boolean);
}

/** one file against the last commit, as `git diff` writes it; undefined = there's nothing to compare with */
export const diffWithCommit = (file: string): Promise<string | undefined> => git(path.dirname(file), ['diff', 'HEAD', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--unified=3', '--', path.basename(file)]);
