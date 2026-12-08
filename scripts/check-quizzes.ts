// 🧩 runs before every build (npm "prebuild"): fails on a broken question, a secret, a hotkey, or a VS-Stagent
// question whose 📖 Guide section changed since it was checked (D-483, D-554). It never rewrites the files: you flip
// `status` / update `guideHash` yourself. `--hashes` prints every Guide section's current hash.
import { GUIDE } from '../web/guide-data.ts';
import { QUIZZES, TOPICS } from '../web/quizzes/index.ts';
import { guideHash } from '../web/quizzes/types.ts';

const hashes = new Map(GUIDE.map((s) => [s.id, guideHash(s)]));
if (process.argv.includes('--hashes')) {
  for (const [id, h] of hashes) console.log(`${id.padEnd(10)} ${h}`);
  process.exit(0);
}

// never in a question: the secrets (D-324) and hotkeys (D-337). ✨ aura: a question may say a retro earns one, never
// what an aura does (D-607), so the words for it are secret too
const SECRETS = /🐉|dragon|🐳|glow|circl/i;
const HOTKEYS = /\b(?:alt|ctrl|shift|cmd)\s*\+|\bhotkey|\bshortcut key/i;

const errors: string[] = [];
const stale: string[] = [];
const ids = new Set<string>();
for (const q of QUIZZES) {
  const at = (msg: string) => errors.push(`${q.id}: ${msg}`);
  if (ids.has(q.id)) at('duplicate id');
  ids.add(q.id);
  if (q.choices.length < 2) at('needs at least 2 choices');
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) at('answer is not one of the choices');
  if (new Set(q.choices).size !== q.choices.length) at('two choices are the same');
  if (!q.q.trim() || !q.explain.trim()) at('empty question or explanation');
  if (!q.tags.length || q.tags.some((t) => !(t in TOPICS))) at(`tags must be from: ${Object.keys(TOPICS).join(', ')}`);
  const text = [q.q, ...q.choices, q.explain].join('\n');
  if (SECRETS.test(text)) at('mentions a secret');
  if (HOTKEYS.test(text)) at('hotkeys are never a quiz topic');
  if (q.guide) {
    const now = hashes.get(q.guide);
    if (!now) at(`no Guide section "${q.guide}"`);
    else if (q.status !== 'stale' && q.guideHash !== now) stale.push(`${q.id} (guide "${q.guide}": ${q.guideHash || 'no hash'} → now ${now})`);
  }
}

if (stale.length)
  errors.push(
    `📖 Guide changed under these questions. Re-read each one: still right → set guideHash to the new value; not → status: 'stale' (or fix it):\n  ${stale.join('\n  ')}`,
  );
if (errors.length) {
  console.error(`🧩 quiz check failed:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
// 📏 a right answer that's clearly the longest gives itself away (a warning, never a failure; verified ones are left alone)
const giveaway = QUIZZES.filter((q) => {
  if (q.status === 'verified') return false;
  const right = q.choices[q.answer]?.length ?? 0;
  const other = Math.max(...q.choices.filter((_, i) => i !== q.answer).map((c) => c.length));
  return right > other * 1.3 && right - other > 8;
});
if (giveaway.length) console.log(`📏 right answer much longer than the others: ${giveaway.map((q) => q.id).join(', ')}`);
const verified = QUIZZES.filter((q) => q.status === 'verified').length;
// 🚩 the developer's notes from verifying: a nudge for whoever (or whichever AI) works on the bank next
const notes = QUIZZES.filter((q) => q.verifierComment);
if (notes.length) console.log(`🚩 ${notes.length} with a verifierComment to act on: ${notes.map((q) => q.id).join(', ')}`);
console.log(`🧩 ${QUIZZES.length} quizzes OK, ${verified} verified${verified ? '' : ' (none yet: 🧩 and 💭 stay hidden until you verify one)'}`);
