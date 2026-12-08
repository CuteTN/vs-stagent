// 🧩 Quiz bank shape (wiki/quizzes.md, D-322, D-370). Plain data, committed to git, no AI at run time.

/** The quiz topics: their own list, drawn like 🏷️ tag chips but never the app's tags or 🕶️ lenses (D-322). */
export const TOPICS = {
  stagent: '🛸 VS-Stagent',
  adhd: '🧠 ADHD',
  tasks: '📋 tasks + risk',
  body: '💪 physical health',
  mind: '🧘 mental health',
  sleep: '😴 sleep',
  focus: '⏱ time + focus',
  ai: '🤖 working with AI',
  animals: '🐿️ animals',
} as const;
export type Topic = keyof typeof TOPICS;

export interface Quiz {
  id: string;
  q: string;
  choices: string[];
  /** index of the one right choice; the popup shuffles them */
  answer: number;
  /** the "fact" you read after answering (D-363) */
  explain: string;
  tags: Topic[];
  /** a 📖 Guide section id, only for VS-Stagent questions → a button to it instead of 👽 Learn more */
  guide?: string;
  /** short hash of that Guide section when the question was checked (D-483); the build check compares it */
  guideHash?: string;
  /** 📚 where the fact comes from */
  source?: string;
  /** breaks + the Pond show 'verified' only; you flip it by hand after checking (D-448) */
  status: 'unverified' | 'verified' | 'stale';
  /** 🚩 the developer's note from verifying (dev-only box on the card): what's off, how to improve it. For the next AI
   *  session to read and act on; never shown to players. Written by server/quizDev.ts right after `status`. */
  verifierComment?: string;
}

/** FNV-1a over the section's title + text: 8 hex chars, enough to notice an edit */
export function guideHash(s: { title: string; body: string[] }): string {
  let h = 0x811c9dc5;
  for (const ch of `${s.title}\n${s.body.join('\n')}`) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
