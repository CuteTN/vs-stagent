# 🎮 Games (Phase 26) — planning

> **TL;DR** A finished 📝 task or 🎓 nailed topic no longer brings a random animal: it gives a **🪙 coin**. Spend it on a short game (1–3 min, nothing hard about it) that shows 5 or 6 random animals; you clear your way to **the one you like** and win it. A miss never ends the game, it only shuffles things. Quit mid-game (F5 too) and the coin comes back. Phase 26 brought **8 games** (no cap, D-936; 3 more, D-964), Phase 27 ✴️ Claw Dash, Phase 28 🐾 Paw Swap + 🐙 Awaken Kraken, Phase 32 🌽 Corn Maze: **12 games**.

## Decided

| Rule | |
|---|---|
| Reward | a finished 📝 task or 🎓 nailed topic gives a 🪙 coin instead of a random animal; a 🐾 session still brings its own (D-873, D-880) |
| Name | 🪙 **Coin**; the button is **🎮 Game** (D-889) |
| Old wins | tasks finished before Phase 26 keep their animals, no coins (D-890) |
| Piling up | coins wait for you, no limit, never expire (D-887) |
| Where | a page of its own; a [🎮 Game] button next to the 💟 break button, shown only while you have a coin (D-884) |
| When | any time, work hours too, no 💟 minutes used (D-885) |
| The format | every game shows 5 or 6 random, normal animals (repeats allowed); you win exactly 1 and steer toward the one you like (D-874, D-881) |
| No difficulty | nothing hard, nobody loses; playing well only decides **which** of the shown animals you get, never a rarer one (D-874, D-881, D-928) |
| Length | 1–3 minutes ideally, always under 5: longer = distraction (D-882) |
| Leaving | quit mid-game → coin refunded; F5 = quit; nothing of a game in progress is stored (D-883) |
| Choice | you choose which game; no cap on how many (D-875, D-936); the first card, 🎲 Random Game, picks one for you (D-1033) |
| Pond | games reuse nothing from the 🐠 Pond (no code, physics or pieces); ideas are fine (D-888) |
| Badges | one 🏅 family per game, counting its wins, plus 🕹️ Pro Gamer for all games together; specials and secrets from each game's mechanics (D-876, D-891, D-1031) |
| Coins belong to items | a coin belongs to the task / 🎓 topic that earned it: the animal won becomes that item's animal; retro'd before the coin was spent → it arrives with its ✨ aura (D-940, D-941) · a game spends the oldest coin; the 🎮 page says when the next game's animal comes with an aura, never what it does (D-943, D-944) |
| 🚩 Testing | a features.ts switch: unlimited coins; a test game saves nothing at all (no win, no animal, no badge), the page just says which animal you'd have got (D-1054, replaces D-942) |
| Order | the 🎲 Random Game card first, then the games; the hard ones have their own section under them, 🔥 **Challenger's Zone** (D-1149, replaces D-1055). ✴️ Claw Dash is alone there for now; mark a game `hard: true` in `web/Game.tsx` to put it there |
| 💟 Breaks | the break reward per win is halved (D-886) |
| Ending | a game ends only when you reach a prize animal; that one is yours (D-926) |
| Misses | no losing, no dying on purpose: a miss shakes things up at random, so your pick gets harder to reach (D-927) |
| Aiming | you can plan for a specific animal; luck only after a miss (D-928) |
| Intro | a game's card says one hook line, never the rules; the rules go in the 📖 Guide (D-949) |
| Effort | the prizes sit behind something you clear first: a minute or two, never one move (D-929) |

### The test every game must pass

1. What do you clear before you can reach a prize? (D-929)
2. What does a miss shuffle? (D-927)
3. How do you aim for the animal you want? (D-928)

Example (yours): 🧱 **Brick Breaker**. 5 prize animals above rows of bricks; you move a paddle to bounce a ball. Clear: the bricks. Miss (the ball falls off): it comes back in a random direction. Aim: break a way through under the animal you want; the first animal the ball hits is yours.

## The games (D-930…D-937; no cap on how many, D-936)

| Game | Clear | A miss | Aim · prize |
|---|---|---|---|
| 🧱 Brick Breaker | bricks, with a paddle and a ball | the ball comes back in a random direction | break through under yours; the first animal hit is yours |
| 🧠 Memory Pairs | every pair, 2 cards at a time | a wrong pair swaps 2 face-down cards | keep your pair for last: the **last** animal pair left is yours |
| 🫧 Bubble Shooter | coloured bubbles, 3 of a colour pop | the bubble just sticks; anything stuck below the limit line drops away, breaking nothing; no new rows ever (D-935) | cut loose the bubble your animal sits in |
| 🌧️ Rain Catcher | 50 eggs of one animal: eggs of the 6 animals fall, you catch them with a rack | an egg you miss is just gone | catch your animal's eggs, dodge the others; the first to 50 caught is yours (D-937) |
| 🧊 Ice Slinger (was 🗿 Stone on ice, D-955) | side view: a slingshot at the bottom left, an icy mountain on the right with 5 rows of 3 ice blocks high on its face; a hard hit cracks a block, front blocks break at 3, the animal's at 4; farther away, set into a cliff (D-958) | the stone lands somewhere else; nothing freezes again | the animal sits at the back of its row: break through that row. The aim dots show only the first moment of flight (D-956) |
| 🐺 Hunting Wolves (D-965…D-968) | sheep: you steer a wolf (mouse or keys), a bot wolf hunts too; 15 sheep, 3 per animal, a loose flock in a fenced paddock | — (the bot picks among the 3 closest sheep at random) | keep your animal's sheep away from both wolves: the **last** sheep left is yours |
| 🎱 Billiard Pool (D-969, D-970) | 10 balls, 2 per animal, pockets ~1.4× wide; you break | a potted white ball comes back at a random free spot | pot the others first: the **last** ball potted is yours; the guide shows the first ball hit and where it heads |
| 🥤 Cups Tracker (D-971, D-980, D-1005) | rounds of shown → hidden → shuffled (10 kinds of move, faster each round; turns travel round a circle) → pick a cup | a wrong cup scores whoever is under it | follow your animal's cup: the first animal found **3 times** is yours |

A score row under 🐺 🎱 🥤: animals left (greyed at 0), or 3 dots per animal for 🥤 (D-972).

**✴️ Claw Dash (built, D-982…D-1029):** the one hard game. An auto-running cube on 5 stacked floors, one per animal; you change floor by leaving its top or bottom edge (jumps, pads, orbs, gravity portals). After ~90 s each floor runs into a safe hall with its animal, and your floor locks. A checkpoint ◆ every 10% of the way (no 20% rule); a crash puts you back on the last one you passed; Backspace drops it. A new course each game, after a short empty run-in. Any chunk can follow any other: strict entry and exit rules, checked once per chunk by `npm run check:claw` (no pair checks, D-1022). 100 chunks, each an early section plus a late one or one of 5 ways up, each with its own look; 10 of them are mid-air orb chains (jump → orb → orb), 2 with a black orb up high that slams you under a wall; 20 bring green and blue orbs and upside-down play (jump onto hanging platforms and steps on the ceiling, then flip back by portal or orb); 20 more are spread-out blue / green chains and mixed colours (3 blue orbs in a row, yellow → green → blue, pink → green, red → blue, ways up with a mid-air flip). An orb takes a buffer click (click early and keep holding: it fires at the touch) and never needs a late click; two clicks take effect at least 1/4 s apart; a portal never drops you straight onto a spike; every click has ≥ 5 frames of room under a sloppy bot (D-1001, D-1010…D-1013, D-1019…D-1029).

Dropped: 🎣 Fishing, 🐟 Reef maze, 🔍 Spot the newcomer (D-934).

## Open

[open-questions.md](open-questions.md) None: Phase 26 and Phase 28 (🐾 Paw Swap, 🐙 Awaken Kraken) are fully planned.

## Phase 28 — 2 more games (D-1035, D-1044)

### 🐾 Paw Swap — built (D-1035…D-1043) · `web/games/Paw.tsx`

An 8 × 8 board of tiles, only the 5 prize animals (D-1037). Swap 2 neighbouring tiles to line up 3 or more of one animal: they pop, the tiles above fall, new ones drop in from the top.

| | |
|---|---|
| Clear | pop tiles; every popped tile counts for its animal |
| Miss | a swap that lines up nothing just swaps back, nothing else moves (D-1039: an exception to D-927) |
| Aim | pop your animal's tiles, leave the others: the **first animal to 30 popped tiles** is yours (D-1038) |
| Chains | lines made by falling tiles pop too and count (D-1040) |
| Specials (D-1041) | at once, when made: **4 in a line** → that whole row / column clears · **5 in a line** → every tile of that animal clears · **cross or L** → 💣 the 3 × 3 square around its corner clears. Each cleared tile counts for its own animal |
| Which special | one per group, the biggest wins: 5-line, then 💣, then 4-line (🟡 D-1043) |
| No move left | the board reshuffles by itself; not a miss, nothing counts (🟡 D-1043) |
| Controls | click a tile then a neighbour, or drag one onto a neighbour (🟡 D-1043) |
| Score row | a bar per animal, `18 / 30` |
| 🤫 Secrets (D-1042) | ➖ Four Paws (make a 4-line) · 🌊 Five Paws (a 5-line) · 💣 Crossed Paws (a cross / L); a 5-line earns only Five Paws (names: D-1063) |

### 🐙 Awaken Kraken — built (D-1045…D-1053, buffed D-1056…D-1062) · `web/games/Kraken.tsx`

A Kraken rises in the sea, 5 bubbles circling it, one animal in each. You're not here to fight it: you're here to save them.

| | |
|---|---|
| You | ⛵ a little boat on the surface at the bottom, left / right only, shooting straight up. One shot per click or Space, as fast as you like, no reload (D-1056); move with the mouse or ← → / A D. No power-ups (D-1051) |
| Clear | burst a bubble: **30 shots** on it (D-1045, D-1060) |
| Aim | the **first bubble to burst** frees its animal, and it's yours. A shot on any bubble counts, so a stray one helps the wrong animal (D-1045) |
| Nothing hit | the shot flies off; nothing happens (D-1046) |
| Miss = hitting the Kraken (its body or a 🦑 tentacle) | the bubbles trade places round the circle, each keeping its animal and hits (D-1047), and the Kraken spits a **ring of ink** over all of them that moves with it (D-1045) |
| The ink | **10 hits** anywhere on it clear the whole ring (D-1062, was 5); the game never pauses (D-1048). A shot on the ink over a bubble counts for that bubble too, whichever it is. Hitting the Kraken while it's up does nothing at all (D-1049). The score row goes dark until it's cleared (D-1052) |
| 🦑 Tentacles | 2 of them come out through the gaps between the bubbles, sway, hold, pull back in and come out somewhere else; hitting one is hitting the Kraken (D-1057) |
| Moves | the bubbles circle at ≈ 1 rad/s and now and then turn the other way, easing through the turn, never a snap (D-1058); the Kraken drifts in straight lines in any direction within its area (D-1050) |
| Moods | random spells of slower or faster, eased from one to the next; a hit makes it 💢 grumpy (faster) for a few seconds, then it calms down. Never one-way harder (D-1061) |
| The Kraken | never attacks; the ink is its only answer (D-1051). The ink looks real: soft puffs that billow, swirl into strands and thin away, plus a short jet that shoves the Kraken back (D-1059) |
| Score row | the 5 animals with a meter each, `14 / 30` |
| 🤫 Secrets (D-1053) | 🦑 Ink Bath (inked 5 times in one game) · 🕊️ Kraken Calmer (win without hitting the Kraken once) |
Dropped: 🐍 Garden Snake (D-1044).

## Phase 32 — 🌽 Corn Maze — built (D-1148, D-1150) · `web/games/Maze.tsx`, `web/games/maze-grid.ts`

A dark corn field, you in the middle, 5 ways out with an animal outside each. The one you step out to is yours.

| | |
|---|---|
| Clear | find the way: 25 × 17 cells, a new maze each game, 80–140 cells from the middle to an exit (the best of up to 150 tries, so now and then a bit outside that) |
| Aim | all 5 animals show from the start; pick a side |
| Dark | your lantern lights open paths up to 3 cells away, never through the corn. What you saw stays drawn, darker; dots mark where you walked |
| Miss | a dead end: you walk back, nothing gets shuffled (like D-1039). About 1 in 8 dead ends has a second way out |
| An exit by accident? | no: an exit is one step outside the field, never on the way to anything; a click walks you out only when you click the animal itself |
| Controls | ↑ ↓ ← → / WASD (hold; hold two and you take the corner by itself), or click / drag over paths you've seen |
| 🏅 | family 🌽 Path Finder; 🤫 secret 🗺️ Mapmaker: no dark cell left (D-1151) |
| Length | an explorer bot walks about 35 s (10% under 20 s, 10% over 80 s) without a moment's thought: about a minute for you. `npx tsx scripts/check-maze.ts` measures it again |

