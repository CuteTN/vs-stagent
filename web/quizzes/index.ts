// 🧩 the whole bank (wiki/quizzes.md). Add a topic file → list it here; scripts/check-quizzes.ts checks them all on build.
import { ADHD } from './adhd.ts';
import { AI } from './ai.ts';
import { ANIMALS } from './animals.ts';
import { BODY } from './body.ts';
import { FOCUS } from './focus.ts';
import { MIND } from './mind.ts';
import { SLEEP } from './sleep.ts';
import { STAGENT } from './stagent.ts';
import { TASKS } from './tasks.ts';
import type { Quiz } from './types.ts';
import { FEATURES } from '../../shared/features.ts';

export { TOPICS, type Quiz, type Topic } from './types.ts';

export const QUIZZES: Quiz[] = [...STAGENT, ...ADHD, ...TASKS, ...BODY, ...MIND, ...SLEEP, ...FOCUS, ...AI, ...ANIMALS];
// 🚩 dev (shared/features.ts → verifyQuiz): what you verified from the page since the last build, kept in this browser so
// the page shows it right away (🚩 verifierComment too). Each entry also keeps what the file said when you clicked (`from`):
// once the built file says anything else (your change built, or the file edited since, e.g. a comment acted on), it's dropped.
const KEY = 'stagent:quiz-verify';
type Saved = { status: Quiz['status']; verifierComment?: string };
type Override = Saved & { guideHash?: string; from?: Saved };
const same = (a: Saved, b: Saved) => a.status === b.status && (a.verifierComment ?? '') === (b.verifierComment ?? '');
const overrides = (): Record<string, Override> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
};
// the files as built, before any override touches them
const BUILT = new Map(QUIZZES.map((q): [string, Saved] => [q.id, { status: q.status, verifierComment: q.verifierComment }]));
export function rememberStatus(q: Quiz): void {
  if (typeof localStorage === 'undefined') return;
  const all = overrides();
  all[q.id] = { status: q.status, guideHash: q.guideHash, verifierComment: q.verifierComment, from: all[q.id]?.from ?? BUILT.get(q.id) };
  localStorage.setItem(KEY, JSON.stringify(all));
}
if (FEATURES.verifyQuiz && typeof localStorage !== 'undefined') {
  const all = overrides();
  for (const [id, o] of Object.entries(all)) {
    const q = QUIZZES.find((x) => x.id === id);
    if (!q || same(q, o) || (o.from && !same(q, o.from))) delete all[id];
    else (q.status = o.status), o.guideHash && (q.guideHash = o.guideHash), (q.verifierComment = o.verifierComment || undefined);
  }
  localStorage.setItem(KEY, JSON.stringify(all));
}

/** breaks + the 💭 Pond use these only (D-369); none → 🧩 and 💭 stay hidden (D-464) */
export const VERIFIED = QUIZZES.filter((q) => q.status === 'verified');
