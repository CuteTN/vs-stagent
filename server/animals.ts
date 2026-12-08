import type { Animal } from '../shared/types.ts';

// 🐾 Phase 17 (wiki/animals.md, D-338…D-346, D-452, D-461, D-462): every animal is a session animal AND a Pond creature.
// A session saves its own animal + colour (state.sessionAnimals), picked independently: no slots, no list order to keep.

/** 12 colours far apart on a dark background: colour keeps live sessions apart at a glance, the animal names them */
export const COLORS = ['#FF8A3D', '#4FD36B', '#4CC3FF', '#FFD23F', '#A57BFF', '#FF4F5E', '#C98F55', '#21D0B2', '#E4E7EE', '#FF78C4', '#4D74FF', '#B8E04A'];

/** face = the app (Queue, Quorum, tab face) · pond = the Pond's whole-body icon, when it has one (D-341) */
export interface Species {
  emoji: string;
  pond: string;
  name: string;
}
const A = (emoji: string, name: string, pond = emoji): Species => ({ emoji, pond, name });

// 97 animals: creepy-crawlies gone (D-452); 🐉 is the secret streak dragon, never in this list
export const ANIMALS: Species[] = [
  A('🐵', 'Monkey', '🐒'), A('🦍', 'Gorilla'), A('🦧', 'Orangutan'), A('🐶', 'Dog', '🐕'), A('🐩', 'Poodle'), A('🐺', 'Wolf'),
  A('🦊', 'Fox'), A('🦝', 'Raccoon'), A('🐱', 'Cat', '🐈'), A('🦁', 'Lion'), A('🐯', 'Tiger', '🐅'), A('🐆', 'Leopard'),
  A('🐴', 'Horse', '🐎'), A('🫎', 'Moose'), A('🦄', 'Unicorn'), A('🦓', 'Zebra'), A('🦌', 'Deer'), A('🦬', 'Bison'),
  A('🐮', 'Cow', '🐄'), A('🐂', 'Ox'), A('🐃', 'Water buffalo'), A('🐷', 'Pig', '🐖'), A('🐗', 'Boar'), A('🐏', 'Ram'),
  A('🐑', 'Sheep'), A('🐐', 'Goat'), A('🐪', 'Camel'), A('🐫', 'Bactrian camel'), A('🦙', 'Llama'), A('🦒', 'Giraffe'),
  A('🐘', 'Elephant'), A('🦣', 'Mammoth'), A('🦏', 'Rhino'), A('🦛', 'Hippo'), A('🐭', 'Mouse', '🐁'), A('🐀', 'Rat'),
  A('🐹', 'Hamster'), A('🐰', 'Bunny', '🐇'), A('🐿️', 'Chipmunk'), A('🦫', 'Beaver'), A('🦔', 'Hedgehog'), A('🦇', 'Bat'),
  A('🐻', 'Bear'), A('🐻‍❄️', 'Polar'), A('🐨', 'Koala'), A('🐼', 'Panda'), A('🦥', 'Sloth'), A('🦦', 'Otter'),
  A('🦨', 'Skunk'), A('🦘', 'Kangaroo'), A('🦡', 'Badger'), A('🦃', 'Turkey'), A('🐔', 'Chicken'), A('🐓', 'Rooster'),
  A('🐥', 'Chick', '🐤'), A('🐦', 'Bird'), A('🐧', 'Penguin'), A('🕊️', 'Dove'), A('🦅', 'Eagle'), A('🦆', 'Duck'),
  A('🦢', 'Swan'), A('🦉', 'Owl'), A('🦤', 'Dodo'), A('🦩', 'Flamingo'), A('🦚', 'Peacock'), A('🦜', 'Parrot'),
  A('🪿', 'Goose'), A('🐸', 'Frog'), A('🐊', 'Croc'), A('🐢', 'Turtle'), A('🦎', 'Lizard'), A('🐍', 'Snake'),
  A('🦕', 'Dino'), A('🦖', 'T-Rex'), A('🐋', 'Whale'), A('🐬', 'Dolphin'), A('🫍', 'Orca'), A('🦭', 'Seal'),
  A('🐟', 'Fish'), A('🐠', 'Guppy'), A('🐡', 'Blowfish'), A('🦈', 'Shark'), A('🐙', 'Octopus'), A('🪸', 'Coral'),
  A('🪼', 'Jellyfish'), A('🦀', 'Crab'), A('🦞', 'Lobster'), A('🦐', 'Shrimp'), A('🦑', 'Squid'), A('🐌', 'Snail'),
  A('🦋', 'Butterfly'), A('🐛', 'Caterpillar'), A('🐜', 'Ant'), A('🐝', 'Bee'), A('🪲', 'Beetle'), A('🐞', 'Ladybug'),
  A('🦗', 'Cricket'),
];

/** a face icon → its Pond icon (old wins saved the face: 🐷 🐮 🐥…, D-342) */
const FACE_TO_POND = new Map(ANIMALS.filter((a) => a.pond !== a.emoji).map((a) => [a.emoji, a.pond]));
export const pondIcon = (emoji: string) => FACE_TO_POND.get(emoji) ?? emoji;

const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

/**
 * A new live session: an animal no live session has (while there are enough, D-486) and, separately, a colour no live
 * session uses, at random; colours repeat only past 12 live sessions (D-549).
 */
export function pickAnimal(live: Animal[]): Animal {
  const names = new Set(live.map((a) => a.name));
  const colours = new Set(live.map((a) => a.color));
  const freeA = ANIMALS.filter((a) => !names.has(a.name));
  const freeC = COLORS.filter((c) => !colours.has(c));
  const a = pick(freeA.length ? freeA : ANIMALS);
  return { emoji: a.emoji, name: a.name, color: pick(freeC.length ? freeC : COLORS) };
}

/** A clash with another live session's animal: only the animal changes, the session keeps its colour */
export function repickAnimal(mine: Animal, live: Animal[]): Animal {
  const names = new Set(live.map((a) => a.name));
  const free = ANIMALS.filter((a) => !names.has(a.name));
  const a = pick(free.length ? free : ANIMALS);
  return { emoji: a.emoji, name: a.name, color: mine.color };
}

// ---- the old list (before Phase 17): only to save every old session's animal exactly as it showed (D-548) ----------
// 12 colours × 7 rounds, one flat index per session: index i → colour i % 12, animal ⌊i / 12⌋. Never edit.
const LEGACY_PALETTE: [string, [string, string][]][] = [
  ['#FF8A3D', [['🦊', 'Fox'], ['🐯', 'Tiger'], ['🦧', 'Orangutan'], ['🦐', 'Shrimp'], ['🐱', 'Cat'], ['🦌', 'Deer'], ['🦘', 'Kangaroo']]],
  ['#4FD36B', [['🐸', 'Frog'], ['🦎', 'Lizard'], ['🐊', 'Croc'], ['🦖', 'T-Rex'], ['🦆', 'Duck'], ['🪲', 'Beetle'], ['🪿', 'Goose']]],
  ['#4CC3FF', [['🐧', 'Penguin'], ['🐬', 'Dolphin'], ['🦭', 'Seal'], ['🐟', 'Fish'], ['🐦', 'Bird'], ['🐠', 'Guppy'], ['🫍', 'Orca']]],
  ['#FFD23F', [['🐝', 'Bee'], ['🐥', 'Chick'], ['🦁', 'Lion'], ['🦒', 'Giraffe'], ['🐶', 'Dog'], ['🐪', 'Camel'], ['🐂', 'Ox']]],
  ['#A57BFF', [['🐙', 'Octopus'], ['🦄', 'Unicorn'], ['🦇', 'Bat'], ['🦉', 'Owl'], ['🐺', 'Wolf'], ['🦝', 'Raccoon'], ['🦍', 'Gorilla']]],
  ['#FF4F5E', [['🐞', 'Ladybug'], ['🦞', 'Lobster'], ['🦀', 'Crab'], ['🐓', 'Rooster'], ['🐴', 'Horse'], ['🦃', 'Turkey'], ['🦅', 'Eagle']]],
  ['#C98F55', [['🦦', 'Otter'], ['🐻', 'Bear'], ['🦔', 'Hedgehog'], ['🦥', 'Sloth'], ['🐵', 'Monkey'], ['🐿️', 'Chipmunk'], ['🫎', 'Moose']]],
  ['#21D0B2', [['🐢', 'Turtle'], ['🦕', 'Dino'], ['🐍', 'Snake'], ['🦜', 'Parrot'], ['🐘', 'Elephant'], ['🦛', 'Hippo'], ['🦏', 'Rhino']]],
  ['#E4E7EE', [['🐼', 'Panda'], ['🐨', 'Koala'], ['🐰', 'Bunny'], ['🐑', 'Sheep'], ['🐮', 'Cow'], ['🐭', 'Mouse'], ['🐻‍❄️', 'Polar']]],
  ['#FF78C4', [['🦩', 'Flamingo'], ['🐷', 'Pig'], ['🦑', 'Squid'], ['🐹', 'Hamster'], ['🐩', 'Poodle'], ['🦙', 'Llama'], ['🐖', 'Hog']]],
  ['#4D74FF', [['🐋', 'Whale'], ['🦈', 'Shark'], ['🦋', 'Butterfly'], ['🐡', 'Blowfish'], ['🦓', 'Zebra'], ['🐐', 'Goat'], ['🐄', 'Heifer']]],
  ['#B8E04A', [['🐛', 'Caterpillar'], ['🦗', 'Cricket'], ['🦫', 'Beaver'], ['🦚', 'Peacock'], ['🐌', 'Snail'], ['🐔', 'Chicken'], ['🐗', 'Boar']]],
];
export const LEGACY: Animal[] = [0, 1, 2, 3, 4, 5, 6].flatMap((round) => LEGACY_PALETTE.map(([color, as]) => ({ emoji: as[round][0], name: as[round][1], color })));

/** An old session that never had a saved index showed this one (the first 72 only) */
export function legacyHash(id: string): Animal {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return LEGACY[h % 72];
}

/** every face a tab title may start with, old ones too (an older face gets swapped, not doubled) */
export const ALL_FACES = [...new Set([...ANIMALS.map((a) => a.emoji), ...LEGACY.map((a) => a.emoji)])];

/** 🎨 a colour none of `used` has, at random; all 12 taken → any (sessions D-549, tasks D-565) */
export const freeColor = (used: (string | undefined)[]): string => {
  const free = COLORS.filter((c) => !used.includes(c));
  return pick(free.length ? free : COLORS);
};
