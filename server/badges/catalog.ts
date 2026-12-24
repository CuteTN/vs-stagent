import { ANIMALS } from '../animals.ts';

// 🏅 The badge list (wiki/achievements.md, D-796…D-864). Server-only on purpose: the page gets a family's rule only once
// its first tier is won, and a secret only once it's won (D-800, D-805), so neither can be read from the page's code.

import type { BadgeKind } from '../../shared/badges.ts';

export interface Family {
  id: string;
  kind: BadgeKind;
  emoji: string;
  name: string; // the hint (D-800)
  tiers: number[];
  /** the exact rule for one tier, shown once the family opens */
  rule: (n: number) => string;
  /** a tier's own label when it isn't just the number ("every one") */
  label?: (n: number) => string | undefined;
}

export interface Secret {
  id: string;
  emoji: string;
  name: string;
  rule: string;
}

const days = (what: string) => (n: number) => `${what} on ${n} different day${n === 1 ? '' : 's'}`;
const times = (what: string) => (n: number) => `${what} ${n} time${n === 1 ? '' : 's'}`;
const ALL_KINDS = ANIMALS.length;

export const FAMILIES: Family[] = [
  // 🏆 milestones
  { id: 'wins', kind: 'milestone', emoji: '🏆', name: 'Getting things done', tiers: [1, 10, 50, 100, 250, 500, 1000], rule: (n) => `${n} win${n === 1 ? '' : 's'}` },
  { id: 'tasks', kind: 'milestone', emoji: '📝', name: 'Task tamer', tiers: [1, 10, 50, 150, 400], rule: (n) => `${n} 📝 task${n === 1 ? '' : 's'} done` },
  { id: 'sessions', kind: 'milestone', emoji: '🐾', name: 'Session wrangler', tiers: [1, 10, 50, 150, 400], rule: (n) => `${n} Claude session${n === 1 ? '' : 's'} won` },
  { id: 'kinds', kind: 'milestone', emoji: '🐠', name: 'Full pond', tiers: [5, 15, 30, 50, 75, ALL_KINDS], rule: (n) => (n === ALL_KINDS ? 'every kind of animal in your 🐠 Pond' : `${n} different kinds of animal in your 🐠 Pond`), label: (n) => (n === ALL_KINDS ? 'every one' : undefined) },
  { id: 'keeps', kind: 'milestone', emoji: '🗿', name: 'Stone collector', tiers: [1, 5, 10, 25, 50], rule: (n) => `${n} 🗿 keepsake${n === 1 ? '' : 's'} (one per 10 wins)` },
  { id: 'retros', kind: 'milestone', emoji: '✨', name: 'Aura farmer', tiers: [1, 5, 15, 40, 100], rule: (n) => `${n} 🪬 retro${n === 1 ? '' : 's'} saved with the [♾️ Write] button` },
  { id: 'nailed', kind: 'milestone', emoji: '🎓', name: 'Nailed it', tiers: [1, 3, 10, 25], rule: (n) => `${n} 🧠 topic${n === 1 ? '' : 's'} nailed` },
  // ❤️‍🔥 streak (the only in-a-row one, D-801) + days
  { id: 'streak', kind: 'streak', emoji: '❤️‍🔥', name: 'On fire', tiers: [3, 7, 14, 30, 60, 100, 200], rule: (n) => `a ❤️‍🔥 streak of ${n} days` },
  { id: 'open', kind: 'streak', emoji: '📅', name: 'Showing up', tiers: [10, 50, 100, 250, 500, 1000], rule: days('Open the app') },
  { id: 'windays', kind: 'streak', emoji: '🗓️', name: 'Victorious days', tiers: [5, 25, 50, 100, 250, 500], rule: days('Win something') },
  // 🧘 self-care
  { id: 'breaks', kind: 'care', emoji: '💟', name: 'Break taker', tiers: [5, 25, 75, 200, 400], rule: days('Take at least 10 min of 💟 break') },
  { id: 'water', kind: 'care', emoji: '💧', name: 'Hydrated', tiers: [5, 25, 75, 200, 400], rule: days('Mark 💧 water done 5 times') },
  { id: 'stretch', kind: 'care', emoji: '🧘', name: 'Bendy', tiers: [5, 25, 75, 200, 400], rule: days('Mark a 🧘 stretch done twice') },
  { id: 'lightsout', kind: 'care', emoji: '💤', name: 'Lights out', tiers: [5, 25, 75, 200, 400], rule: (n) => `Do no work after 💤 bedtime on ${n} night${n === 1 ? '' : 's'}` },
  { id: 'winddown', kind: 'care', emoji: '🌙', name: 'Wind down', tiers: [5, 25, 75, 200, 400], rule: days('Do no work in the hour before 💤 bedtime') },
  { id: 'halfday', kind: 'care', emoji: '🎐', name: 'Call it half a day', tiers: [1, 10, 30, 100, 250, 500], rule: times('Pause a task just before or at the start of a 🎐 nap') },
  { id: 'revival', kind: 'care', emoji: '🌱', name: 'Fresh Revival', tiers: [1, 10, 30, 100, 250, 500], rule: (n) => `Go through ${n} 🎐 nap${n === 1 ? '' : 's'} without working` },
  { id: 'freedom', kind: 'care', emoji: '⛱️', name: 'Freedom is freedom', tiers: [1, 5, 15, 40, 100], rule: (n) => `${n} ⛱️ day${n === 1 ? '' : 's'} off with no work done` },
  // 🧭 using the tools
  { id: 'ghosts', kind: 'tools', emoji: '👻', name: 'Ghostbuster', tiers: [5, 10, 30, 100], rule: days('Catch a 👻 ghost') },
  { id: 'dump', kind: 'tools', emoji: '📬', name: 'Brain dumper', tiers: [5, 25, 75, 200], rule: days('Park a 📬 brain dump note') },
  { id: 'tricks', kind: 'tools', emoji: '🎃', name: 'Trickster', tiers: [1, 5, 15, 40], rule: (n) => `Try ${n} 🎃 trick${n === 1 ? '' : 's'} of the week to the end` },
  { id: 'crew', kind: 'tools', emoji: '🛸', name: 'Crew listener', tiers: [5, 25, 75, 200], rule: days('Use the crew (a top pick, a steering note, your energy, or a fight)') },
  { id: 'lazer', kind: 'tools', emoji: '👽', name: 'Lazer whisperer', tiers: [5, 25, 75, 200], rule: days('Work with 👽 Lazer (a chat, a template or a work log)') },
  { id: 'quiz', kind: 'tools', emoji: '🧩', name: 'Quiz whiz', tiers: [10, 50, 150, 400], rule: (n) => `${n} 🧩 quizzes answered right or learned about with 👽 Lazer` },
  { id: 'leftoff', kind: 'tools', emoji: '📍', name: 'No longer lost', tiers: [5, 25, 100, 300], rule: times('Write a 📍 "where you stopped" note') },
  { id: 'loose', kind: 'tools', emoji: '🫧', name: 'Loose-end tidier', tiers: [5, 25, 100, 300], rule: times('Deal with a 🫧 loose-end card') },
  { id: 'untangle', kind: 'tools', emoji: '🧶', name: 'Untangler', tiers: [1, 10, 30, 100], rule: (n) => `${n} task${n === 1 ? '' : 's'} split into steps with 🧶 Untangle` },
  { id: 'crust', kind: 'tools', emoji: '🥪', name: 'Ate the crust', tiers: [1, 10, 30, 100], rule: (n) => `Finish ${n} 😖 ugh task${n === 1 ? '' : 's'} anyway` },
  // one family per game, wins only (D-891), and one for all of them together
  { id: 'progamer', kind: 'games', emoji: '🕹️', name: 'Pro Gamer', tiers: [5, 25, 75, 200, 500], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} from any 🎮 games` },
  { id: 'brick', kind: 'games', emoji: '🧱', name: 'Wall Wrecker', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🧱 Brick Breaker` },
  { id: 'memory', kind: 'games', emoji: '🧠', name: 'Card Sharp', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🧠 Memory Pairs` },
  { id: 'rain', kind: 'games', emoji: '🌧️', name: 'Egg Catcher', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🌧️ Rain Catcher` },
  { id: 'bubble', kind: 'games', emoji: '🫧', name: 'Bubble Popper', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🫧 Bubble Shooter` },
  { id: 'ice', kind: 'games', emoji: '🧊', name: 'Ice Breaker', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🧊 Ice Slinger` },
  { id: 'wolves', kind: 'games', emoji: '🐺', name: 'Pack Leader', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🐺 Hunting Wolves` },
  { id: 'pool', kind: 'games', emoji: '🎱', name: 'Pool Shark', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🎱 Billiard Pool` },
  { id: 'claw', kind: 'games', emoji: '✴️', name: 'Floor Hopper', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in ✴️ Claw Dash` },
  { id: 'cups', kind: 'games', emoji: '🥤', name: 'Eagle Eye', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🥤 Cups Tracker` },
  { id: 'paw', kind: 'games', emoji: '🐾', name: 'Paw Swapper', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🐾 Paw Swap` },
  { id: 'kraken', kind: 'games', emoji: '🐙', name: 'Bubble Rescuer', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🐙 Awaken Kraken` },
  { id: 'maze', kind: 'games', emoji: '🌽', name: 'Path Finder', tiers: [1, 10, 30, 100], rule: (n) => `Win ${n} animal${n === 1 ? '' : 's'} in 🌽 Corn Maze` },
  { id: 'spice', kind: 'tools', emoji: '💘', name: 'Spiced up', tiers: [1, 10, 30, 100], rule: (n) => `Start ${n} task${n === 1 ? '' : 's'} after 💘 Make it interesting` },
  { id: 'walls', kind: 'tools', emoji: '🚧', name: 'Wall breaker', tiers: [5, 25, 100, 300], rule: (n) => `Clear ${n} 🚧 blocker${n === 1 ? '' : 's'}` },
  { id: 'habit', kind: 'tools', emoji: '♾️', name: 'Creature of habit', tiers: [1, 10, 50, 200], rule: (n) => `Use or create ♾️ Redox profiles, or build skills for a workflow, ${n} time${n === 1 ? '' : 's'}` },
  { id: 'labels', kind: 'tools', emoji: '🏷️', name: 'Label maker', tiers: [5, 25, 100, 300], rule: (n) => `Give ${n} item${n === 1 ? '' : 's'} a 🏷️ tag` },
  { id: 'lenses', kind: 'tools', emoji: '🕶️', name: 'Sneaky worker', tiers: [1, 3, 5, 10], rule: (n) => `Have ${n} 🕶️ lens${n === 1 ? '' : 'es'} at the same time` },
  { id: 'planner', kind: 'tools', emoji: '📅', name: 'Planner', tiers: [5, 25, 100, 300], rule: (n) => `Put ${n} item${n === 1 ? '' : 's'} on the 📅 Calendar` },
  { id: 'reminders', kind: 'tools', emoji: '🎗️', name: 'Reminder maker', tiers: [5, 25, 100, 300], rule: times('Mark one of your own 🎗️ reminders done') },
  { id: 'history', kind: 'tools', emoji: '🕰️', name: 'History class', tiers: [5, 25, 100], rule: (n) => `Open the 🕰️ history of ${n} card${n === 1 ? '' : 's'}` },
  { id: 'keys', kind: 'tools', emoji: '⌨️', name: 'Keyboard ninja', tiers: [25, 100, 500, 1000, 2000], rule: times('Do something with a shortcut key') },
  { id: 'statsdays', kind: 'tools', emoji: '📊', name: 'Data analyst', tiers: [5, 25, 75, 200], rule: days('Open 📊 Stats') },
  { id: 'plannedrest', kind: 'tools', emoji: '⛱️', name: 'Planned rest', tiers: [1, 5, 15, 40, 100], rule: (n) => `Set ${n} ⛱️ day${n === 1 ? '' : 's'} off ahead of time` },
];

export const SECRETS: Secret[] = [
  { id: 'nightowl', emoji: '🦉', name: 'Night owl', rule: 'A win in the hour after 💤 bedtime' },
  { id: 'blink', emoji: '🫥', name: 'Was that a ghost?', rule: 'A 👻 ghost that lasted under a minute' },
  { id: 'necro', emoji: '🪦', name: 'Necromancer', rule: 'Send a message to a Claude session you archived' },
  { id: 'fossil', emoji: '🦴', name: 'Fossil hunter', rule: 'Finish a task that waited over 100 days' },
  { id: 'oops', emoji: '🙈', name: 'Oops, never mind', rule: '[Undo] a delete' },
  { id: 'fish', emoji: '🐟', name: 'Fish whisperer', rule: 'Click the same Pond animal 10 times in a minute' },
  { id: 'skipper', emoji: '🗿', name: 'Stone skipper', rule: 'A thrown 🗿 bounces off the edge of the Pond' },
  { id: 'lava', emoji: '🔥', name: 'The seabed is lava', rule: 'Keep 3 🗿 stones off the seabed for 3 seconds' },
  { id: 'picky', emoji: '🎃', name: 'Picky eater', rule: '[Skip] 3 tricks in one week' },
  { id: 'juggler', emoji: '🤹', name: 'Juggler', rule: '10 sessions open at once' },
  { id: 'dragon', emoji: '🐉', name: 'Mythical species', rule: 'You saw it in the Pond' },
  { id: 'ruined', emoji: '⛱️', name: 'Ruined Vacation', rule: 'A win on a ⛱️ day off' },
  { id: 'quakes', emoji: '🌋', name: 'Earthquakes enjoyer', rule: '5 🗿 earthquakes within 10 minutes' },
  { id: 'emergency', emoji: '🚨', name: 'Emergency', rule: 'End a 💟 break early with the emergency button' },
  { id: 'boss', emoji: '🤫', name: "Who's the boss?", rule: 'Mute a crew mind' },
  { id: 'dictator', emoji: '👑', name: 'The real dictator', rule: '3 crew minds muted at once' },
  { id: 'broke', emoji: '💸', name: "I'm broke", rule: 'Switch off Auto Moma while over the soft budget' },
  { id: 'afk', emoji: '💻', name: 'AFK', rule: 'Moma switched herself off after 2 h of nothing' },
  { id: 'nerd', emoji: '🤓', name: 'Curious nerd', rule: 'Filter the quiz bank for questions not verified or out of date' },
  { id: 'timetravel', emoji: '⏳', name: 'Time traveller', rule: 'Look a year or more away on the 📅 Calendar' },
  { id: 'vacation', emoji: '🏝️', name: 'Long vacation', rule: '5 days off in a row (weekends count)' },
  { id: 'clothes', emoji: '👚', name: 'Nothing in my closet', rule: 'Try every 🎨 theme' },
  { id: 'fearless', emoji: '🧨', name: "I'm fearless", rule: "Open a 🧨 Danger zone confirm popup" },
  { id: 'again', emoji: '🔁', name: 'Wait, again please', rule: 'Finish the full 👋 tour a second time' },
  { id: 'ready', emoji: '🚀', name: 'I was born ready!', rule: 'Every 🔧 Prerequisites tick' },
  { id: 'stacker', emoji: '🧱', name: 'Break stacker', rule: 'Fill the 💟 break bank to its max' },
  { id: 'intro', emoji: '👋', name: 'Self introduction', rule: 'Write something in 🪪 About me' },
  // 🎮 the games' bonus ones (test coins never count)
  { id: 'topspin', emoji: '🎾', name: 'Wall to Wall', rule: 'Win an animal from all 5 spots in 🧱 Brick Breaker' },
  { id: 'popall', emoji: '🎈', name: "Pop 'em All", rule: 'Win an animal from all 5 spots in 🫧 Bubble Shooter' },
  { id: 'bigpop', emoji: '💥', name: 'Vicenary Visionary Popper', rule: 'Get rid of 20 or more bubbles with one shot in 🫧 Bubble Shooter (popped or dropped)' },
  { id: 'sticky', emoji: '🍯', name: 'Sticky Bubble', rule: 'End a 🫧 Bubble Shooter game with one pop that frees 2 or more animals' },
  { id: 'unslipped', emoji: '🎯', name: 'Unslipped Slinger', rule: 'Win an animal from all 5 rows in 🧊 Ice Slinger' },
  { id: 'slingback', emoji: '🪃', name: 'No slingback please', rule: 'Sling a stone backwards in 🧊 Ice Slinger' },
  { id: 'heavyrain', emoji: '⛈️', name: 'Heavy Rain', rule: 'Every animal over 40 eggs at the same time in 🌧️ Rain Catcher' },
  { id: 'lazywolf', emoji: '🦥', name: 'Lazy Wolf', rule: 'Win an animal in 🐺 Hunting Wolves without your wolf eating a single sheep' },
  { id: 'hungry', emoji: '🍖', name: 'Hungry Hunter', rule: 'Catch 5 sheep within 10 seconds with your own wolf in 🐺 Hunting Wolves' },
  { id: 'doubledip', emoji: '✌️', name: 'Two in the Pocket', rule: 'Pot 2 or more balls with a single shot in 🎱 Billiard Pool' },
  { id: 'lockcup', emoji: '🔒', name: 'Ultimate Lock-cup', rule: 'Win an animal in 🥤 Cups Tracker in exactly 3 rounds' },
  { id: 'inspector', emoji: '🕵️', name: 'Beverage Inspector', rule: 'Find every animal at least once in a single game of 🥤 Cups Tracker' },
  { id: 'oneshot', emoji: '📐', name: 'Flawless Dash', rule: 'Win an animal in ✴️ Claw Dash without a single crash' },
  { id: 'elevator', emoji: '🛗', name: 'Claw Elevator', rule: 'Win an animal from all 5 floors in ✴️ Claw Dash' },
  { id: 'couple', emoji: '💑', name: 'Pair of Pairs', rule: 'Keep 2 animal pairs until the end of 🧠 Memory Pairs (the last 4 cards)' },
  { id: 'linecut', emoji: '➖', name: 'Four Paws', rule: 'Line up exactly 4 of an animal in 🐾 Paw Swap' },
  { id: 'wipeout', emoji: '🌊', name: 'Five Paws', rule: 'Line up 5 of an animal in 🐾 Paw Swap' },
  { id: 'kaboom', emoji: '💣', name: 'Crossed Paws', rule: 'Make a cross or an L in 🐾 Paw Swap' },
  { id: 'inkbath', emoji: '🦑', name: 'Ink Bath', rule: 'Get inked 5 times in one game of 🐙 Awaken Kraken' },
  { id: 'calmer', emoji: '🕊️', name: 'Kraken Calmer', rule: 'Win an animal in 🐙 Awaken Kraken without hitting the Kraken once' },
  { id: 'mapped', emoji: '🗺️', name: 'Mapmaker', rule: 'Light up every corner of one 🌽 Corn Maze' },
  { id: 'jung', emoji: '🧠', name: "Carl Jung's pride", rule: 'An MBTI type in 🪪 About me' },
  { id: 'reckless', emoji: '😱', name: 'Reckless or Unawareness?', rule: 'Scare the 🦥 sloth or 🐨 koala 5 times within a minute' },
  { id: 'first', emoji: '⏫', name: 'This must go first', rule: 'A priority above everything in the queue' },
  { id: 'last', emoji: '⏬', name: 'This must go last', rule: 'A priority below everything in the queue' },
  { id: 'ark', emoji: '🚢', name: "The Noah's Ark", rule: 'Export your 🐠 Pond' },
  { id: 'helpless', emoji: '🫠', name: 'Artificially helpless', rule: "Hit Claude's 5-hour or weekly limit" },
  { id: 'spicerack', emoji: '🌶️', name: 'Spice rack', rule: 'Try every 🌶️ spice level' },
  { id: 'dreams', emoji: '🛌', name: 'Dreams job', rule: 'Go through 2 🎐 naps in one day' },
  { id: 'bedpusher', emoji: '⏰', name: 'Bed pusher', rule: '[🔜 15 more min] 3 times in one night' },
];

export const familyById = new Map(FAMILIES.map((f) => [f.id, f]));
export const secretById = new Map(SECRETS.map((s) => [s.id, s]));
