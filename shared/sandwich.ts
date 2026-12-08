// 🥪 The sandwich (D-774, D-785): an item you tapped 😖 "ugh" sits between two items you like, so the dread comes with
// something good on each side. Plain code after the ranking, no AI call: the same queue always gives the same order.

export type Feel = 'ugh' | 'like';

/** 🎨 with no 😍 to use, an item Muse scores this high counts as one you'd like (her vote = interest · novelty · challenge) */
export const MUSE_LIKES = 70;

/**
 * Puts each ugh item right after the liked item just above it, else the first one below its own place, and pulls the next liked item up to
 * sit right after it: [… 😍, 😖, 😍 …]. The ugh item only ever moves DOWN (a tap never promotes the thing you dread),
 * and a liked item only moves up to close the sandwich. 😍 taps are bread first; 🎨 Muse's guess only fills in where no
 * 😍 is left (D-785). Each liked item is bread once. `fixed` items (waiting on you) never move and are never bread.
 * Returns the new order and the ugh items that moved (the calm queue lets a moved NOW go, D-83).
 */
export function sandwich<T extends { id: string }>(
  list: T[],
  feel: (x: T) => Feel | undefined,
  museScore: (x: T) => number | undefined,
  fixed: (x: T) => boolean = () => false,
): { list: T[]; moved: Set<string> } {
  const out = [...list];
  const used = new Set<string>();
  const moved = new Set<string>();
  const tapped = (x: T) => !fixed(x) && !used.has(x.id) && feel(x) === 'like';
  const museLikes = (x: T) => !fixed(x) && !used.has(x.id) && !feel(x) && (museScore(x) ?? 0) >= MUSE_LIKES;
  /** the first bread at or after `from`: a 😍 if any is left, else Muse's pick */
  const bread = (from: number) => {
    const i = out.findIndex((x, j) => j >= from && tapped(x));
    return i >= 0 ? i : out.findIndex((x, j) => j >= from && museLikes(x));
  };
  for (const u of list.filter((x) => feel(x) === 'ugh' && !fixed(x))) {
    const at = out.indexOf(u);
    out.splice(at, 1);
    // the item right above is already a slice → it stays put and only the second slice is pulled up
    const above = at > 0 && (tapped(out[at - 1]) || (museLikes(out[at - 1]) && !out.some((x, j) => j >= at && tapped(x))));
    const a = above ? at - 1 : bread(at);
    if (a < 0) {
      out.splice(at, 0, u); // nothing liked below it: it stays where the ranking put it
      continue;
    }
    used.add(out[a].id);
    out.splice(a + 1, 0, u);
    if (a + 1 !== at) moved.add(u.id);
    const b = bread(a + 2);
    if (b >= 0) {
      used.add(out[b].id);
      out.splice(a + 2, 0, ...out.splice(b, 1));
    }
  }
  return { list: out, moved };
}
