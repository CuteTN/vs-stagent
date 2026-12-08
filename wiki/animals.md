# 🐿️ Animals (Phase 17 — the Pond refresh) — built 2026-11-21

> **TL;DR** Every animal below becomes a 🐠 Pond reward **and** a session animal (D-338): 97 animals, 14 of them new (creepy-crawlies removed, D-452).
> Each animal has a **face icon** (Queue, Quorum, Stats) and a **pond icon** (the Pond only); one icon if there's only one (D-341).
> New: 🪸 coral (D-339), 🦨 skunk (D-340), and 12 more (🆕 below), plus 🪼 (already in the Pond) joins the sessions. Skipped: 🐈‍⬛ 🐦‍⬛ 🐦‍🔥 🐽 🐚 🦠 (D-345, D-346); creepy-crawlies 🪳 🦟 🪰 🪱 🕷️ 🦂 gone (D-452). Decided: D-338…D-346, D-375…D-377, D-452, D-453 (all in one go), D-460, D-461, D-462, D-486, D-548, D-549, D-565. This page is where animal behaviour is written down from now on.

## Face icon + pond icon (D-341, D-342)

| Animal | Face (the app) | Pond |
|---|---|---|
| Monkey · Dog · Cat · Tiger · Horse | 🐵 🐶 🐱 🐯 🐴 | 🐒 🐕 🐈 🐅 🐎 |
| Cow · Pig · Mouse · Bunny · Chick 🟡 | 🐮 🐷 🐭 🐰 🐥 | 🐄 🐖 🐁 🐇 🐤 |
| everyone else | same icon | same icon |

- **The Pond only draws the pond icon.** Today the Pond has code for both halves of 🐷/🐖, 🐮/🐄, 🐥/🐤: the face half goes. Old wins with a face icon show their pond icon.
- **Storage refactor** (D-461, D-462): each session saves its animal and its colour separately, picked independently (a purple 🐒 today, a green 🐒 tomorrow). Nothing assumes equal counts or list order, so there are no "slots" any more. A one-time migration at the Phase 17 update saves the animal + colour of **every session in Claude's chats (live or not)** exactly as it shows today, so old names stay (D-548). Replaces the Hog / Heifer slot fix (D-343). The animal never repeats among live sessions (while there are enough, D-486). A new session's colour = **random among the colours no live session uses**; colours repeat only past 12 live sessions (D-549).
- 🎨 **Tasks get card colours too** (D-565, 🟡 phase guessed: built with this refactor): like sessions, a new task's colour = random among the colours no open task uses; it tints the card; you can change it. Tasks stay 📝, no animal.
- 🦊 Face on the VSCode tab = the face icon. Pond hover = the pond icon.

## New mechanics

| | |
|---|---|
| 🪸 **Coral** (D-339) | lives on the floor; **its own natural size, rolled once** and saved with the win (not focus time, so D-286 still holds); sways with the current; 🐠 tropical fish hide behind it; other sea creatures keep a distance |
| 🐜 **Small insects** (D-460) | 🐜 🐛 🐝 🐞 🦋 🦗 draw 20% bigger than today; everyone else keeps their size |
| 🦨 **Skunk** (D-340) | threatened → a warning first (faces it, stamps its front feet), then turns its back, tail up, and sprays a fine jet at the threat; the predator **stops at once** and backs off; a faint haze is left that the others avoid until it fades. A hunter or your click near it (D-375) |

## Every animal

Behaviour of the ones already in the Pond is taken from the code (web/pondSim.ts); 🆕 lines are new, accepted as proposed (D-377). Hunters **always miss** (nobody gets eaten). 🐉 stays the secret streak dragon: documented at the end, never a reward roll.

| Face | Pond | Name | Session colour | Lives | Behaviour |
|---|---|---|---|---|---|
| 🐵 | 🐒 | Monkey | brown · 🔁 face + pond | tree | climbs and hangs in the tree |
| 🦍 | 🦍 | Gorilla | violet | meadow | walks the bank, rests, looks around; keeps with its troop |
| 🦧 | 🦧 | Orangutan | orange | tree | climbs and hangs in the tree |
| 🐶 | 🐕 | Dog | yellow · 🔁 face + pond | meadow | trots; sits by your resting pointer; hunts poultry (always misses) |
| 🐩 | 🐩 | Poodle | pink | meadow | trots; sits by your resting pointer; hunts poultry (always misses) |
| 🐺 | 🐺 | Wolf | violet | meadow | walks the bank, rests, looks around; keeps with its pack; hunts sheep, grazer (always misses) |
| 🦊 | 🦊 | Fox | orange | meadow | walks the bank, rests, looks around; hunts poultry, rabbit, mouse (always misses) |
| 🦝 | 🦝 | Raccoon | violet | meadow | walks the bank, rests, looks around; hunts frog, fish (always misses) |
| 🐱 | 🐈 | Cat | orange · 🔁 face + pond | meadow | stalks, pounces, naps; hunts mouse, smallbird (always misses) |
| 🦁 | 🦁 | Lion | yellow | meadow | walks the bank, rests, looks around; keeps with its pride; hunts grazer (always misses) |
| 🐯 | 🐅 | Tiger | orange · 🔁 face + pond | meadow | walks the bank, rests, looks around; hunts grazer (always misses) |
| 🐆 | 🐆 | Leopard | 🆕 | meadow + tree | stalks grazers, naps on a branch |
| 🐴 | 🐎 | Horse | red · 🔁 face + pond | meadow | grazes (head dip), wanders; keeps with its horse |
| 🫎 | 🫎 | Moose | brown | meadow | grazes (head dip), wanders |
| 🦄 | 🦄 | Unicorn | violet | meadow | grazes (head dip), wanders |
| 🦓 | 🦓 | Zebra | royal blue | meadow | grazes (head dip), wanders; keeps with its zebra |
| 🦌 | 🦌 | Deer | orange | meadow | grazes (head dip), wanders; keeps with its deer |
| 🦬 | 🦬 | Bison | 🆕 | meadow | herd grazer, heavy; rolls in the dust |
| 🐮 | 🐄 | Cow | silver · 🔁 face + pond | meadow | grazes (head dip), wanders; keeps with its herd |
| 🐂 | 🐂 | Ox | yellow | meadow | grazes (head dip), wanders; keeps with the cow herd |
| 🐃 | 🐃 | Water buffalo | 🆕 | meadow + shallows | grazes; wallows in the shallows up to its nose |
| 🐷 | 🐖 | Pig | pink · 🔁 face + pond | meadow | walks the bank, rests, looks around |
| 🐗 | 🐗 | Boar | lime | meadow | grazes (head dip), wanders; roots around (the graze head-dip) |
| 🐏 | 🐏 | Ram | 🆕 | meadow | like 🐐; two rams sometimes butt heads (bonk, both walk off) |
| 🐑 | 🐑 | Sheep | silver | meadow | grazes (head dip), wanders; keeps with its sheep |
| 🐐 | 🐐 | Goat | royal blue | meadow | grazes, jumps up on things; keeps with its goat |
| 🐪 | 🐪 | Camel | yellow | meadow | grazes (head dip), wanders |
| 🐫 | 🐫 | Bactrian camel | 🆕 | meadow | slow and steady, kneels to rest |
| 🦙 | 🦙 | Llama | pink | meadow | grazes (head dip), wanders; keeps with its llama |
| 🦒 | 🦒 | Giraffe | yellow | meadow | grazes (head dip), wanders; keeps with its giraffe |
| 🐘 | 🐘 | Elephant | teal | meadow | big slow steps; keeps with its elephant |
| 🦣 | 🦣 | Mammoth | 🆕 | meadow | heavy; walks with the 🐘 herd |
| 🦏 | 🦏 | Rhino | teal | meadow | grazes (head dip), wanders |
| 🦛 | 🦛 | Hippo | teal | water | wallows, only eyes and nose out |
| 🐭 | 🐁 | Mouse | silver · 🔁 face + pond | meadow | dashes, freezes, dashes |
| 🐀 | 🐀 | Rat | 🆕 | meadow | scurries along the bank, busier at night |
| 🐹 | 🐹 | Hamster | pink | meadow | dashes, freezes, dashes |
| 🐰 | 🐇 | Bunny | silver · 🔁 face + pond | meadow | hops |
| 🐿️ | 🐿️ | Chipmunk | brown | meadow | dashes, freezes, dashes |
| 🦫 | 🦫 | Beaver | lime | bank + water | rests on the bank, slips in, swims, climbs back out |
| 🦔 | 🦔 | Hedgehog | brown | meadow | trundles, curls up when scared |
| 🦇 | 🦇 | Bat | violet | sky | roosts by day, flutters at night; hunts bug (always misses) |
| 🐻 | 🐻 | Bear | brown | meadow | walks the bank, rests, looks around; hunts fish (always misses) |
| 🐻‍❄️ | 🐻‍❄️ | Polar | silver | meadow | walks the bank, rests, looks around; hunts fish, seal (always misses); fishes from the shore |
| 🐨 | 🐨 | Koala | silver | tree | dozes in the tree |
| 🐼 | 🐼 | Panda | silver | meadow | sits and munches |
| 🦥 | 🦥 | Sloth | brown | tree | hangs, barely moves |
| 🦦 | 🦦 | Otter | brown | water + bank | swims, floats, hunts; hunts crab, fish (always misses) |
| 🦨 | 🦨 | Skunk | 🆕 | meadow | threatened → stamps at it, turns, tail up, sprays a fine jet: the predator stops at once and backs off; others avoid the haze until it fades; sprays at a hunter or your click near it (D-340, D-375) |
| 🦘 | 🦘 | Kangaroo | orange | meadow | hops; keeps with its mob |
| 🦡 | 🦡 | Badger | 🆕 | meadow | digs in, vanishes, pops up somewhere else; night |
| 🦃 | 🦃 | Turkey | red | meadow | pecks the ground; keeps with its poultry |
| 🐔 | 🐔 | Chicken | lime | meadow | pecks the ground; keeps with its poultry |
| 🐓 | 🐓 | Rooster | red | meadow | pecks the ground; keeps with its poultry |
| 🐥 | 🐤 | Chick | yellow · 🔁 face + pond | meadow | pecks the ground; keeps with the poultry |
| 🐦 | 🐦 | Bird | sky blue | sky + tree | flies, perches; hunts bug (always misses) |
| 🐧 | 🐧 | Penguin | sky blue | bank + water | waddles, dives, swims lying down; keeps with its penguin; hunts fish (always misses) |
| 🕊️ | 🕊️ | Dove | 🆕 | sky + tree | flies in pairs, perches in the tree |
| 🦅 | 🦅 | Eagle | red | sky + tree | flies, perches; hunts fish, rabbit, mouse (always misses); soars, dives at fish near the surface |
| 🦆 | 🦆 | Duck | green | surface | floats, dabbles head-down |
| 🦢 | 🦢 | Swan | 🆕 | surface | glides, slower and grander than ducks; wings up + hiss at anyone too close |
| 🦉 | 🦉 | Owl | violet | sky + tree | roosts by day, flies at night; hunts mouse (always misses) |
| 🦤 | 🦤 | Dodo | 🆕 | meadow | flightless; waddles, flaps uselessly, sometimes trips |
| 🦩 | 🦩 | Flamingo | pink | shallows | stands in the shallows, wades slowly; keeps with its flamingo |
| 🦚 | 🦚 | Peacock | lime | meadow | struts, fans its tail |
| 🦜 | 🦜 | Parrot | teal | sky + tree | flies, perches; keeps with its parrot |
| 🪿 | 🪿 | Goose | green | surface | floats, dabbles head-down; keeps with its geese |
| 🐸 | 🐸 | Frog | green | lily pads | sits on pads, hops, night owl |
| 🐊 | 🐊 | Croc | green | water | lurks at the surface, sudden lunges; hunts fish, duck (always misses) |
| 🐢 | 🐢 | Turtle | teal | water | paddles, comes up for air |
| 🦎 | 🦎 | Lizard | green | meadow | dashes, freezes, dashes |
| 🐍 | 🐍 | Snake | teal | meadow | slithers; hunts mouse, frog (always misses) |
| 🦕 | 🦕 | Dino | teal | meadow | big slow steps |
| 🦖 | 🦖 | T-Rex | green | meadow | big slow steps; hunts grazer (always misses) |
| 🐋 | 🐋 | Whale | royal blue | water | huge and slow, comes up to spout |
| 🐬 | 🐬 | Dolphin | sky blue | water | fast, leaps out of the water; keeps with its pod; hunts fish (always misses) |
| 🫍 | 🫍 | Orca | sky blue | water | fast, leaps out of the water; keeps with its orca; hunts fish, seal (always misses) |
| 🦭 | 🦭 | Seal | sky blue | bank + water | rests on the bank, slips in, swims, climbs back out; hunts fish (always misses) |
| 🐟 | 🐟 | Fish | sky blue | water | swims, turns, darts off when scared; keeps with its fish |
| 🐠 | 🐠 | Guppy | sky blue | water | swims, turns, darts off when scared; keeps with its reef |
| 🐡 | 🐡 | Blowfish | royal blue | water | slow; puffs up when scared |
| 🦈 | 🦈 | Shark | royal blue | water | cruises, bursts at prey; hunts fish, seal (always misses) |
| 🐙 | 🐙 | Octopus | violet | water | jets along, puffs ink when scared; hunts crab (always misses) |
| 🪸 | 🪸 | Coral | 🆕 | water floor | its own natural size (rolled once), sways with the current; 🐠 hide behind it, other sea creatures keep a distance (D-339) |
| 🪼 | 🪼 | Jellyfish | 🆕 (pond already) | water | drifts, the bell pulses, glows at night |
| 🦀 | 🦀 | Crab | red | water floor | walks sideways |
| 🦞 | 🦞 | Lobster | red | water floor | crawls; tail-flick backwards when scared |
| 🦐 | 🦐 | Shrimp | orange | water floor | picks at the bottom, flicks backwards |
| 🦑 | 🦑 | Squid | pink | water | jets along, puffs ink when scared; keeps with its squid |
| 🐌 | 🐌 | Snail | lime | water floor | very, very slow |
| 🦋 | 🦋 | Butterfly | royal blue | sky | flutters, rests on the grass |
| 🐛 | 🐛 | Caterpillar | lime | meadow | inches along |
| 🐜 | 🐜 | Ant | 🆕 | meadow | tiny; marches in a line with its colony |
| 🐝 | 🐝 | Bee | yellow | sky | buzzes in a swarm; keeps with its bee |
| 🪲 | 🪲 | Beetle | green | meadow | trundles in the grass, short flights |
| 🐞 | 🐞 | Ladybug | red | meadow | trundles in the grass, short flights |
| 🦗 | 🦗 | Cricket | lime | meadow | hops, chirps at night |

## 🐉 The secret (documented here, never in the app)

Not a reward roll and not a session animal. Never named in the app, the Guide, the tour or a 🧩 quiz (D-227, D-324).

| Face | Pond | Name | Session colour | Lives | Behaviour |
|---|---|---|---|---|---|
| 🐉 | 🐉 | Streak dragon | — | sky | **at most one.** Hatches at 5 working days in a row with a win; grows with every streak day after (×0.62 → ×1.45, full size in about a month and a half); 1–2 quiet working days are forgiven, the 3rd ends the streak and it flies off (D-177). Heavy flight: long sweeping passes, slow speed and height changes, wing beats while climbing or turning and glides the rest, the body bobs with each beat; turns toward you (edge-on) before the edge, never flips. Now and then a low swoop over the meadow. **Breathes fire** every 25–50 s (first one soon after you open the Pond): a breath in, smoke at the nostrils, then a slow sweeping blast over the middle of the meadow. Everything within reach runs and stops a safe distance away to look back, except 🐨 🦥 (can't be bothered) and 🪼 (no brain) |

## Built (2026-11-21)

| Piece | Where |
|---|---|
| The list (97, face + pond icon), colours, picking | `server/animals.ts` (`ANIMALS`, `COLORS`, `pickAnimal`, `repickAnimal`, `pondIcon`, `freeColor`); the old 84 as `LEGACY` for the one-time save |
| Saved per session | `state.sessionAnimals` (animal + colour as-is). `load()` turns the old flat indices into it; a session not seen since gets its old hashed animal saved the first time the store meets it |
| 🎨 Task colours | `Task.color`: new tasks pick a free one, open tasks got one at the update, repeats keep theirs; the task editor's Colour row |
| Pond | `web/pondSim.ts`: species keyed by pond icon; `buildWorld` = one wide pond (`pondWidth`), a 🌳 every ~2000 px, small bugs ×1.2; `quirks` (the per-animal extras below, everyone keeping out of the 🦨 haze, swimmers going round a 🪸), 🪸 sways in place; lily pads (`Pad`, `stepPads`, `drawPads`). `web/Pond.tsx`: sideways scroll, the sky drawn in screen px, faces → pond icons, 🪸 size in `Win.grow` |

**Also built** (same day; `quirks` in `web/pondSim.ts`; a realism pass after a first look):

| Animal | What it does |
|---|---|
| 🐆 | walks to the nearest free branch, **climbs the trunk** (in pulls, nose up), walks out along the branch and naps there; comes down head first. A fright up a tree: it stays put (🐒 too: they climb the same way and back down) |
| 🐃 | walks to a spot on the bank clear of lily pads, **wades in slowly** till only its back and head are out, and out again just as slowly |
| 🐏 | now and then by day two rams fight, never in step: size each other up, turn and walk apart, turn back, **rear up**, charge (whoever's ready first goes first), a crack and some dust; recoil, a daze, a head shake; sometimes the **horns lock and they shove**; 1–3 rounds, or one has had enough and walks off; then grazing as if nothing happened |
| 🦢 | **busks** (wings up, puffed) then lunges with a hiss at whatever comes too close, at the resting pointer, or at a click (it doesn't run); not more than every 15–30 s |
| 🦤 | sometimes trips flat on its face (rarely when walking, more often when running away) |
| 🐠 | now and then **swims over to a 🪸** like any other destination, hangs about it in and out of the branches (drawn behind it, peeking out), and leaves; scared, it darts into the nearest coral on its side of the danger, and hunters give up on a hidden one. 🪸 made bigger to fit them; everyone else swims round corals |
| 🦨 | the warning (faces it, stamps), then its back to it, tail up, a fine yellowish **jet aimed at the face** (droplets that arc down), leaving a faint haze that drifts off on the breeze |
| 🦡 | digs into a hole (dirt flying out behind it; out of sight below the ground line) and comes up out of another hole of its sett 90–240 px away |
| 🦬 | a **dust bath**: down, over onto its back, a wriggle, up and a shake, in its own dust |
| 🐫 | **kneels** to rest the way camels do (front first, the nose dips; up again back legs first), legs folded out of sight; sleeps kneeling |
| 🐜 | ants walk in **single file**: the first picks the way (stop-go, mostly onward), the others walk exactly its trail a step behind |
| 🪷 | lily pads in **clumps of 1–4**, odd sizes, open water between; each rides the swell, drifts a little about its stem (stems drawn down to the bottom), its notch slowly turning; **dips and bobs back** when a 🐸 lands or kicks off; a few have a flower that **closes at night**. The surface line rides the same swell, and everything afloat bobs on it |

Also fixed while looking: 🐸 only leaps to a pad it can reach (else it plops in), swims up under a pad before hopping on, and sits where it landed (shuffling in from the edge); nothing snaps into place any more when it comes out of the water or takes off from it (🦦 🫍 ducks, ladybugs). The Pond tooltip shows the session's face, not the pond icon.

## 🗿 Keepsakes + 💬 thank-yous: as built (Phase 23, 2026-11-29; D-787, D-788, D-791…D-795)

| | |
|---|---|
| 🗿 **How many** | one per 10 wins, every win ever counted (`floor(wins / 10)`); the 👀 preview shows one |
| 🗿 **Where** | a new one stands at its own spot in the first 1000 px (where the Pond opens; mostly the meadow, now and then underwater). **Drag it** anywhere on the meadow or in the water (down to the sand) and it stays: saved server-side in `state.coach.keeps` (index = keepsake number), sent with `/api/pond`, in the 🐠 Export file (`keeps`) and merged back by Import (only into keepsakes you never moved here). A 🧨 wins clear takes them too |
| 🗿 **Spot format** | `{ x, med, f }`: `x` = world px from the left end (the Pond only grows to the right, so your spot never shifts), clamped to the width; `f` = 0…1 down the meadow or the water, because their heights follow the window |
| 🗿 **Alive** | a slow breath (squash + stretch about its base) and a sway, more sway underwater; it **turns toward the cursor** through edge-on, slower than an animal (a heavy head), never a flip; dangles a little while you carry it; a shadow on land; drawn in the same depth order as the animals |
| 🗿 **Visits** | on each animal's own decision clock: meadow walkers sometimes (6 % of decisions) pick a 🗿 within ~650 px, walk over at their normal pace, stop beside it on the side they came from, face it and give it a slow sniff for 4–13 s; free swimmers (7 %, home water) swim over and do a slow loop round it (each its own radius and direction) for a while. At most 3 visitors per 🗿. Pick one up and each visitor wanders off after its own short delay (never towed along) |
| 💬 **Bubble** | the 💭 thinker is now a 🧩 quiz or a 💬 thank-you, 50 / 50, decided on click; with no verified quiz it is always a thank-you, so the 💭 switch on the Pond tab now always shows (it turns both off). The line shows above the animal, follows it, fades after ~12 s or a click; under it: the animal · the win's title · its date |
| 💬 **Lines** | ⚙ Auto Moma on at the win → `Win.thanksDue`; her next scoring run gets `thanksFor` (max 6, last 3 days) and each mind may answer `thanks` (3 lines per win, the approved tone); the first good set is saved as `Win.thanks`. A failed run, junk, or no answer → the win stops waiting and uses the generic bank. Auto Moma off, old wins, or a win masked by a 🕶️ lens / 🙈 → 3 lines from the 42-line bank in `web/thanks.ts`, fixed per win; one of the 3 at random per bubble |
