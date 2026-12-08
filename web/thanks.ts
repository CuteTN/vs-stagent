// 💬 Animal thank-yous (D-788, D-794): what a Pond animal says when its 💭 bubble turns out not to be a quiz.
// 🛸 Moma writes 3 lines per win when ⚙ Auto Moma was on at the win; everyone else gets 3 from this bank.
// They can't know the item, so none of them names it (the bubble shows the title under the line).
// Tone = nostalgic + funny, dry; NEVER cheesy, never praise ("Still proud of you" is the banned example).

import type { Win } from '../shared/types.ts';

export const GENERIC_THANKS = [
  'I used to be on your list. Now I have legs. Career change of the year.',
  'Remember when you said "five minutes"? It was not five minutes.',
  'I sat on your list for a while. A long while. We don\'t talk about it.',
  'You opened me, closed me, opened me again. Then did it. Classic.',
  'I still think about the tab you kept open for me. And the other thirty.',
  'We had a rough start. Mostly you staring at me. It worked, somehow.',
  'Somewhere there\'s a sticky note about me. It can rest now.',
  'I remember the coffee. Not the work. Just the coffee.',
  'You finished me and forgot me within the hour. Rude. Fair, but rude.',
  'I was "almost done" for a suspicious amount of time.',
  'Good times. You, me, and a browser with forty tabs.',
  'The new tasks still talk about me. I was a legend. A medium legend.',
  'Back then I looked impossible. Turned out I was just annoying.',
  'Nobody thought I\'d get done. Not even me. Especially not me.',
  'I was a Monday problem that became a Thursday win. Character arc.',
  'Remember when you renamed me to make me look smaller? It worked.',
  'I lived in your head rent-free for days. Now I live in a pond. Upgrade.',
  'We never speak of the first attempt.',
  'Fun fact: I was moved to "later" three times. Later came.',
  'You did me at a weird hour. I won\'t say which. I saw things.',
  'I was the thing you did instead of the other thing. Still counts.',
  'I don\'t miss that list. I miss the attention a little.',
  'You said "how hard can it be". Reader, it was medium.',
  'Great teamwork. You did the work, I sat there being a task.',
  'Some wins are huge. I was a sensible size. Very sensible. Sensible shoes.',
  'I retired to the pond. Excellent pension. Lots of fish.',
  'My old notes still say "figure this out". We did. Mostly.',
  'I was a drama in three acts: dread, chaos, done.',
  'Remember when it suddenly worked and nobody knew why? I still don\'t.',
  'Ah, the old days. I was due, and you were "just checking one thing first".',
  'I outlasted two snacks and a sudden urge to tidy the desk.',
  'Every animal here was a to-do once. I was the one with the plot twist.',
  'You looked at me, sighed, and started anyway. That sigh was historic.',
  'I got done on a day you swore you got nothing done. Check the records.',
  'Back when I had a deadline. Now I have a pond. Different stress.',
  'Someone said I\'d take an hour. Lovely optimist. Wrong, but lovely.',
  'Once I was the scariest thing on your list. Look at me now.',
  'I still have my "done" tick. I polish it on Sundays.',
  'You and me against one stubborn afternoon. The afternoon lost.',
  'I remember the exact moment you gave up on doing it perfectly. Best moment.',
  'I was the reason for one very long sigh and one very short victory lap.',
  'They called me "quick". I took the scenic route. You came along.',
] as const;

/** FNV-1a, so a win keeps the same 3 lines every visit */
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

/** The win's 3 lines: Moma's, or 3 fixed ones from the bank (D-794). Old wins and masked ones → the bank. */
export function thanksFor(w: Win): string[] {
  if (w.thanks && w.thanks.length) return w.thanks;
  const n = GENERIC_THANKS.length;
  const h = hash(`${w.id}|${w.at}`);
  const a = h % n, b = (a + 1 + ((h >>> 8) % (n - 1))) % n;
  let c = (a + 1 + ((h >>> 16) % (n - 1))) % n;
  while (c === a || c === b) c = (c + 1) % n;
  return [GENERIC_THANKS[a], GENERIC_THANKS[b], GENERIC_THANKS[c]];
}

/** One line per bubble, picked at random among the win's three (D-794) */
export const thankYou = (w: Win): string => {
  const lines = thanksFor(w);
  return lines[Math.floor(Math.random() * lines.length)];
};
