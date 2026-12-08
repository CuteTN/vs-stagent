import { execFile } from 'node:child_process';

// cwd -> git top-level (worktrees have their own top-level, so they never "share a repo").
const cache = new Map<string, string | null>();
const inFlight = new Set<string>();

/** Cached result, or undefined while the lookup runs (caller rebuilds later). */
export function repoRoot(cwd: string, onResolved: () => void): string | null | undefined {
  if (cache.has(cwd)) return cache.get(cwd);
  if (!inFlight.has(cwd)) {
    inFlight.add(cwd);
    execFile('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { timeout: 5000, windowsHide: true }, (err, out) => {
      cache.set(cwd, err ? null : out.trim().toLowerCase());
      inFlight.delete(cwd);
      onResolved();
    });
  }
  return undefined;
}
