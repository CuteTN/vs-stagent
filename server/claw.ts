// ✴️ Claw Dash proofs (D-984, D-992, D-999): which chunks your play tests have cleared, and what you reported. No joints:
// strict entry and exit rules make any chunk safe after any other (D-1022).
// A data file of its own in the repo (web/games/claw-proofs.json), holding only that, so it ships with the code.
// Writing is test mode only (shared/features.ts → clawTest); reading is always allowed: a real course needs it.
import fs from 'node:fs';
import path from 'node:path';
import { FEATURES } from '../shared/features.ts';
import { REPO_DIR } from './paths.ts';

const FILE = path.join(REPO_DIR, 'web', 'games', 'claw-proofs.json');
type Proofs = { chunks: Record<string, number>; reported: Record<string, string> };

export function readProofs(): Proofs {
  try {
    const p = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return { chunks: p.chunks ?? {}, reported: p.reported ?? {} };
  } catch {
    return { chunks: {}, reported: {} };
  }
}

// keys sorted so a new proof is a one-line diff, not a reshuffled file
const sorted = (o: Record<string, unknown>) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
const write = (p: Proofs) => fs.writeFileSync(FILE, JSON.stringify({ chunks: sorted(p.chunks), reported: sorted(p.reported) }, null, 2) + '\n');
const ID = /^[a-z0-9-]{1,40}$/;

/** clean passes from one game: each chunk id once per call, counted up */
export function addProofs(body: { chunks?: unknown }): { ok: boolean; error?: string } {
  if (!FEATURES.clawTest) return { ok: false, error: 'clawTest is off (shared/features.ts)' };
  const p = readProofs();
  const list = (v: unknown, re: RegExp) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && re.test(x)))].slice(0, 200) : []);
  for (const id of list(body.chunks, ID)) p.chunks[id] = (p.chunks[id] ?? 0) + 1;
  write(p);
  return { ok: true };
}

/** Numpad 0 in test mode (D-999): the chunk you're in, with your note; courses skip it until fixed */
export function reportProblem(body: { chunk?: unknown; note?: unknown }): { ok: boolean; error?: string } {
  if (!FEATURES.clawTest) return { ok: false, error: 'clawTest is off (shared/features.ts)' };
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
  const p = readProofs();
  if (typeof body.chunk === 'string' && ID.test(body.chunk)) p.reported[`chunk:${body.chunk}`] = note || '(no note)';
  write(p);
  return { ok: true };
}
