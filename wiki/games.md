# 🎮 Games (Phase 26) — planning

> **TL;DR** A finished 📝 task or 🎓 nailed topic no longer brings a random animal: it gives a **🪙 coin**. Spend it on a short game (1–3 min, nothing hard about it) that shows 5 or 6 random animals; you clear your way to **the one you like** and win it. A miss never ends the game, it only shuffles things. Quit mid-game (F5 too) and the coin comes back. Phase 26 brings **8 games** (no cap, D-936; 3 more, D-964).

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
| 🚩 Testing | a features.ts switch: unlimited coins; each game adds its animal as a fake task's win, marked fake, to wipe later (D-942) |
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

[open-questions.md](open-questions.md) None: Phase 26 is fully planned.

## Build parts (D-939)

| Part | What |
|---|---|
| 26a | 🪙 coins, the 🎮 page, 🧱 Brick Breaker, the 🚩 testing switch |
| 26b | 🧠 Memory Pairs, 🌧️ Rain Catcher |
| 26c | 🫧 Bubble Shooter, 🗿 Stone on ice (reworked into 🧊 Ice Slinger, D-955) |
