// 🏅 What the page gets about badges (D-796…D-806). The list itself lives on the server (server/badges/catalog.ts):
// a family's rules arrive only once its first tier is won, a secret only once it's won.

export type BadgeKind = 'milestone' | 'streak' | 'care' | 'tools' | 'games';

export interface BadgeTierView {
  n: number;
  label: string; // "5", "every one"
  rule: string; // the exact rule for this tier
  at?: number; // won then
}

export interface BadgeFamilyView {
  id: string;
  kind: BadgeKind;
  emoji: string;
  name: string; // the hint
  open: boolean; // its first tier is won → tiers + rules + progress shown (D-800)
  count?: number; // progress, only when open
  tiers?: BadgeTierView[];
}

/** a secret: found → its emoji, rule and date; not yet → only its name (D-869) */
export interface BadgeSecretView {
  id: string;
  name: string;
  emoji?: string;
  rule?: string;
  at?: number;
}

/** one badge won, for the toast + the "latest" row */
export interface BadgeWon {
  key: string;
  emoji: string;
  name: string;
  label?: string; // the tier ("50") for a family badge
  at: number;
  past?: boolean; // given on the first run, from your history (D-806)
}

export interface BadgesView {
  families: BadgeFamilyView[];
  secrets: BadgeSecretView[];
  won: number; // badges won in total (every tier counts)
  newSince: number; // badges won after you last opened the 🏅 page → the "new" dot (D-798)
  latest: BadgeWon[]; // newest first
  past: number; // how many the first run gave from your history (D-806): one toast for all of them
  seenAt: number; // you last opened the 🏅 page: badges won after it glow there
}
