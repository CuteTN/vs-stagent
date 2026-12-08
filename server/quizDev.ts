// 🧩 Development only (shared/features.ts → verifyQuiz): flip a quiz's status right in its source file under web/quizzes/.
// The bank is plain committed code (no data file), so "verify from the UI" = edit that .ts; the page sees it after a build.
import fs from 'node:fs';
import path from 'node:path';
import { FEATURES } from '../shared/features.ts';
import { GUIDE } from '../web/guide-data.ts';
import { guideHash } from '../web/quizzes/types.ts';
import { REPO_DIR } from './paths.ts';

const DIR = path.join(REPO_DIR, 'web', 'quizzes');

/** a TS single-quoted string literal: one line, so the block search below (next `id: '`) can never hit text inside it */
const literal = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n')}'`;

/** `comment`: the 🚩 verifierComment box. Sent → written right after `status` (empty → the line is removed); undefined → left alone. */
export function setQuizStatus(id: string, status: string, comment?: string): { ok: boolean; error?: string; guideHash?: string } {
  if (!FEATURES.verifyQuiz) return { ok: false, error: 'verifyQuiz is off (shared/features.ts)' };
  if (status !== 'verified' && status !== 'unverified') return { ok: false, error: 'status must be verified or unverified' };
  if (!/^[a-z]+-\d+$/.test(id)) return { ok: false, error: 'bad id' };
  for (const name of fs.readdirSync(DIR)) {
    if (!name.endsWith('.ts') || name === 'types.ts' || name === 'index.ts') continue;
    const file = path.join(DIR, name);
    const src = fs.readFileSync(file, 'utf8');
    const at = src.indexOf(`id: '${id}'`);
    if (at < 0) continue;
    // this question = from its id to the next question's id (fields are written in that order in every file)
    const next = src.indexOf("id: '", at + 5);
    const end = next < 0 ? src.length : next;
    let block = src.slice(at, end);
    if (!/status: '(unverified|verified|stale)'/.test(block)) return { ok: false, error: `no status line for ${id} in ${name}` };
    block = block.replace(/status: '(unverified|verified|stale)'/, `status: '${status}'`);
    // verifying a VS-Stagent question = you checked it against the Guide as it reads now: take its current hash
    const guide = /\bguide: '([^']+)'/.exec(block)?.[1];
    const sec = status === 'verified' && guide ? GUIDE.find((g) => g.id === guide) : undefined;
    const hash = sec ? guideHash(sec) : undefined;
    if (hash) block = block.replace(/guideHash: '[0-9a-f]*'/, `guideHash: '${hash}'`);
    if (comment !== undefined) {
      block = block.replace(/\n[ \t]*verifierComment: '(?:[^'\\\n]|\\.)*',?/, '');
      const text = comment.trim();
      if (text) block = block.replace(/^([ \t]*)(status: '[a-z]+',?)/m, (_, pad, line) => `${pad}${line}\n${pad}verifierComment: ${literal(text)},`);
    }
    fs.writeFileSync(file, src.slice(0, at) + block + src.slice(end));
    return { ok: true, guideHash: hash };
  }
  return { ok: false, error: `no quiz ${id}` };
}
