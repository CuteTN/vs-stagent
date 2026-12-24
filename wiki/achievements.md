# 🏅 Achievements (Phase 24) — planning

> **TL;DR** You win badges, nothing else: no perks, no unlocks (D-796). Own page behind a 🏅 header button next to 🐠 Pond (D-797).
> Badges come in families; the family name is the hint; win the first and the higher tiers open up (D-800).
> **The badge list below is agreed (D-822…D-849): 39 families + 35 secrets. Agreed in full; new ones can be added any time (D-852). Nothing gets built until it is agreed (D-804).**

## Rules (decided)

| Rule | |
|---|---|
| Effect | none: a badge is only a badge (D-796) |
| Where | 🏅 page, 🏅 header button next to 🐠 Pond (D-797) |
| Won | one toast + a "new" dot on 🏅 until you open the page (D-798) |
| Not won yet | a family shows only its **name** (the hint), no rule (D-800) |
| Families + tiers | win the first tier → the family opens: every tier and its exact rule shown, e.g. 5 · 10 · 30 · 100 (D-800, D-803) |
| Counting | "on N **different days**", never "in a row"; only the ❤️‍🔥 / 🐉 streak counts days in a row (D-801) |
| Hardest | at most ~3 years of normal use (D-802) |
| 🤫 Joke badges | one-of-a-kind secrets: no family, no tiers; shown by name with a grey ❓ until won, then their emoji + rule (D-869); mild, at most ~1 h past bedtime, never long hours (D-805) |
| Past work | counts: the first run gives every badge your history earned, one toast (D-806) |
| Lost | never, and forever: deleting what earned it (e.g. lenses) never takes a badge back (D-845): survives 🧨 clearing data, goes in the 🐠 Export file (D-806) |
| Code (D-822) | **observer pattern**: business code only emits events on a small event bus; the 🏅 module listens and keeps its own tallies (its own store: 📊 logs only keep 60 days). No business file imports badge code, and a badge bug can never break a win. Events are plain facts (`win`, `ghost:end`, `break:taken`…), never badge names |

## Badge list (draft, to discuss: [open-questions.md](open-questions.md) Q-BU)

Kinds agreed (D-804): 🏆 milestones · ❤️‍🔥 streak · 🧘 self-care · 🧭 using the tools · 🤫 secret funny ones.

**How the tiers were sized.** Your first 16 days: 32 wins on 11 days, about 2 wins a day you work. 3 years (D-802) ≈ 750 work days ≈ 1,500 wins. So the top tier of a "wins" family is ~1,000, and the top tier of an "on N different days" family is ~500 at most.

**Past work (D-806).** "From your past" = what your history can still prove on the first run. Most 📊 logs keep only 60 days, so a ❌ family starts at 0 and counts from the day it's built.

### 🏆 Milestones

| # | Family (name = hint) | Counts | Tiers | From your past |
|---|---|---|---|---|
| 1 | 🏆 **Getting things done** | wins | 1 · 10 · 50 · 100 · 250 · 500 · 1000 | ✅ |
| 2 | 📝 **Task tamer** | 📝 tasks done | 1 · 10 · 50 · 150 · 400 | ✅ |
| 3 | 🐾 **Session wrangler** | session wins | 1 · 10 · 50 · 150 · 400 | ✅ |
| 4 | 🐠 **Full pond** | different animal kinds in your Pond | 5 · 15 · 30 · 50 · 75 · every one | ✅ |
| 5 | 🗿 **Stone collector** | 🗿 keepsakes (one per 10 wins) | 1 · 5 · 10 · 25 · 50 | ✅ |
| 6 | ✨ **Aura farmer** | 🪬 retros written (each gives an ✨ aura) | 1 · 5 · 15 · 40 · 100 | ✅ |
| 7 | 🎓 **Nailed it** | 🧠 topics you nailed | 1 · 3 · 10 · 25 | ✅ |

### ❤️‍🔥 Streak

| # | Family | Counts | Tiers | From your past |
|---|---|---|---|---|
| 8 | ❤️‍🔥 **On fire** | the ❤️‍🔥 / 🐉 streak, days in a row (days off don't break it), the only in-a-row badge (D-801) | 3 · 7 · 14 · 30 · 60 · 100 · 200 | ✅ |
| new | 📅 **Showing up** | days the app was open, no win needed (D-842) | 10 · 50 · 100 · 250 · 500 · 1000 | ❌ |
| 9 | 🗓️ **Victorious days** (D-850) | different days with a win | 5 · 25 · 50 · 100 · 250 · 500 | ✅ |

### 🧘 Self-care

| # | Family | Counts | Tiers | From your past |
|---|---|---|---|---|
| 10 | 💟 **Break taker** | different days with **≥ 10 min** of 💟 break (D-823) | 5 · 25 · 75 · 200 · 400 | 60 days only |
| 11 | 💧 **Hydrated** | different days with 💧 done **≥ 5 times** (D-824) | 5 · 25 · 75 · 200 · 400 | 60 days only |
| 12 | 🧘 **Bendy** | different days with 🧘 done **≥ 2 times** (D-825) | 5 · 25 · 75 · 200 · 400 | 60 days only |
| 13 | 💤 **Lights out** | nights with nothing done after 💤 bedtime | 5 · 25 · 75 · 200 · 400 | ❌ |
| new | 🌙 **Wind down** | days with no work in the hour before 💤 bedtime (D-843) | 5 · 25 · 75 · 200 · 400 | ❌ |
| new | 🎐 **Call it half a day** | times you ⏸️ paused a doing task in a nap’s heads-up time or the first 1/4 of the nap (D-855, D-862) | 1 · 10 · 30 · 100 · 250 · 500 (D-858) | ❌ |
| new | 🌱 **Fresh Revival** | naps you went through: no work in their last 3/4 (D-859, D-860, D-862) | 1 · 10 · 30 · 100 · 250 · 500 (D-864) | ❌ |
| 14 | ⛱️ **Freedom is freedom** (D-840) | ⛱️ days off with no work done | 1 · 5 · 15 · 40 · 100 | ❌ |

### 🧭 Using the tools

| # | Family | Counts | Tiers | From your past |
|---|---|---|---|---|
| 15 | 👻 **Ghostbuster** | different days you caught a 👻 ghost (one is enough, D-827) | 5 · 10 · 30 · 100 | ✅ |
| 16 | 📬 **Brain dumper** | different days you dumped a 📬 note (one is enough, D-828) | 5 · 25 · 75 · 200 | ❌ |
| 17 | 🎃 **Trickster** | 🎃 trick weeks that reached Moma's Monday verdict ([Skip]ped = no verdict, D-841) | 1 · 5 · 15 · 40 | ✅ |
| 18 | 🛸 **Crew listener** | different days you used the crew: a top pick, a steering note, set your energy, or joined any fight (D-829) | 5 · 25 · 75 · 200 | 60 days only |
| 19 | 👽 **Lazer whisperer** | different days with a 👽 Lazer chat, a 📋 template used or a 🪵 work log entry, [Auto log] included (D-830) | 5 · 25 · 75 · 200 | ❌ |
| 20 | 🧩 **Quiz whiz** | 🧩 quizzes answered right + quizzes learned about with 👽 Lazer (D-831) | 10 · 50 · 150 · 400 | ❌ |
| 21 | 📍 **No longer lost** (D-840) | 📍 "where you stopped" notes written | 5 · 25 · 100 · 300 | ❌ |
| 22 | 🫧 **Loose-end tidier** | 🫧 loose-end cards you dealt with | 5 · 25 · 100 · 300 | ❌ |
| 23 | 🧶 **Untangler** | tasks split with 🧶 Untangle | 1 · 10 · 30 · 100 | ❌ |
| 24 | 🥪 **Ate the crust** | 😖 tasks you finished anyway | 1 · 10 · 30 · 100 | ❌ |
| 25 | 💘 **Spiced up** | times 💘 Make it interesting helped you start | 1 · 10 · 30 · 100 | ❌ |
| 26 | 🚧 **Wall breaker** | 🚧 blockers cleared | 5 · 25 · 100 · 300 | ❌ |
| 27 | ♾️ **Creature of habit** | ♾️ Redox profiles used or created + skills built for a workflow (D-832) | 1 · 10 · 50 · 200 | ✅ |
| new | 🏷️ **Label maker** | 📝 / 🐾 items you gave a tag, never days (D-844) | 5 · 25 · 100 · 300 | ✅ |
| new | 🕶️ **Sneaky worker** | lenses that exist at the same time, not [Add lens] clicks (D-845) | 1 · 3 · 5 · 10 | ✅ |
| new | 📅 **Planner** | tasks given a ⏰ due date they didn't have: that puts them on the 📅 Calendar (D-847, D-870) | 5 · 25 · 100 · 300 | ❌ |
| new | 🎗️ **Reminder maker** | your own 🎗️ reminders done (D-847) | 5 · 25 · 100 · 300 | ❌ |
| new | 🕰️ **History class** | cards whose 🕰️ history you opened (D-847) | 5 · 25 · 100 | ❌ |
| new | ⌨️ **Keyboard ninja** | things done with a shortcut key (D-847) | 25 · 100 · 500 · 1000 · 2000 | ❌ |
| new | 📊 **Data analyst** | days you opened 📊 Stats (D-847) | 5 · 25 · 75 · 200 | ❌ |
| new | ⛱️ **Planned rest** | days off set before the day; the late grace mark doesn't count (D-847) | 1 · 5 · 15 · 40 · 100 | ❌ |

Dropped (D-849): 🐢 Honest snoozer · 📖 Bookworm · 💟 break ticket spender.

### 🤫 Secret funny ones (one of a kind, invisible until won, D-805)

| # | Badge | You win it when… |
|---|---|---|
| 28 | 🦉 **Night owl** | a win in the hour after 💤 bedtime (never later: D-805) |
| 29 | 🫥 **Was that a ghost?** | a 👻 ghost that lasted under a minute |
| 30 | 🪦 **Necromancer** | you send a message to a Claude session you already archived (D-878) |
| new | 🦴 **Fossil hunter** (D-879) | you finish a task that waited over 100 days (was 🪦 Necromancer, D-878) |
| 31 | 🙈 **Oops, never mind** | you [Undo] the delete of a 📝 task. Only that [Undo]: a 📬 brain dump note's [Undo], ⟲ resets and other undos don't count (D-877) |
| 32 | 🐟 **Fish whisperer** | you click the same Pond animal 10 times in a minute |
| 33 | 🗿 **Stone skipper** | a thrown 🗿 bounces off the edge of the Pond |
| new | 🔥 **The seabed is lava** (D-846) | 3+ 🗿 stones off the seabed at once for 3+ seconds (D-836) |
| 34 | 🎃 **Picky eater** | you [Skip] 3 tricks in one week |
| 35 | 🤹 **Juggler** | 10 sessions open at once |
| 36 | 🐉 **Mythical species** (D-837) | you see the 🐉 in the Pond (it's still a secret, so is this) |
| 37 | ⛱️ **Ruined Vacation** (D-837) | a win on a ⛱️ day off |
| new | 🌋 **Earthquakes enjoyer** | 5 🗿 earthquakes within 10 min (D-838, same for the rest) |
| new | 🚨 **Emergency** | end a task early with the emergency end |
| new | 🤫 **Who's the boss?** | mute a crew mind |
| new | 👑 **The real dictator** | 3 crew minds muted at once (the most allowed) |
| new | 💸 **I'm broke** | turn off auto Moma while over the soft budget (switch or warning card) |
| new | 💻 **AFK** | Moma turns herself off after 2 h of nothing |
| new | 🤓 **Curious nerd** | filter the quiz bank for not verified / out of date |
| new | ⏳ **Time traveller** | 📅 Calendar a year or more away, past or future |
| new | 🏝️ **Long vacation** | 5 days off in a row, weekends count |
| new | 👚 **Nothing in my closet** (D-872) | try every 🎨 theme |
| new | 🧨 **I'm fearless** | see the 🧨 Danger zone's confirm popup (backing out counts) |
| new | 🔁 **Wait, again please** | finish the full 👋 tour a second time |
| new | 🚀 **I was born ready!** | every 🔧 Prerequisites tick |
| new | 🧱 **Break stacker** | bank breaks up to the bank's max (60 min by default) |
| new | 👋 **Self introduction** | anything in 🪪 About me |
| new | 🧠 **Carl Jung's pride** | an MBTI type (e.g. INTJ) in 🪪 About me |
| new | 😱 **Reckless or Unawareness?** | scare the 🦥 sloth or 🐨 koala 5 times within 1 min |
| new | ⏫ **This must go first** | a priority above everything in the queue |
| new | ⏬ **This must go last** | a priority below everything in the queue |
| new | 🚢 **The Noah's Ark** | 🐠 export the Pond |
| new | 🫠 **Artificially helpless** | hit Claude's 5-hour or weekly limit |
| new | 🌶️ **Spice rack** | try every 🌶️ spice level in Settings (D-848) |
| new | 🛌 **Dreams job** | 2+ nap times in a day, and you go through 2 of them that day: no work in their last 3/4 (D-856, D-859, D-862) |
| new | ⏰ **Bed pusher** | the 💤 bedtime card’s [🔜 15 more min] button 3 times in one night (D-857) |
| new | 🎾 **Wall to Wall** (D-962, renamed D-1063) | win an animal from all 5 spots in 🧱 Brick Breaker |
| new | 🎈 **Pop 'em All** | win an animal from all 5 spots in 🫧 Bubble Shooter |
| new | 💥 **Vicenary Visionary Popper** (D-963) | one 🫧 Bubble Shooter shot gets rid of 20+ bubbles (popped + dropped) |
| new | 🍯 **Sticky Bubble** | the winning pop in 🫧 Bubble Shooter frees 2+ animals |
| new | 🎯 **Unslipped Slinger** | win an animal from all 5 rows in 🧊 Ice Slinger |
| new | 🪃 **No slingback please** | sling a stone backwards in 🧊 Ice Slinger |
| new | ⛈️ **Heavy Rain** | every animal over 40 eggs at the same moment in 🌧️ Rain Catcher |
| new | 🦥 **Lazy Wolf** (D-979) | win an animal in 🐺 Hunting Wolves without your wolf eating a single sheep |
| new | 🍖 **Hungry Hunter** (D-981) | your own wolf catches 5 sheep within 10 s in 🐺 Hunting Wolves |
| new | ✌️ **Two in the Pocket** (renamed D-1063) | pot 2+ balls with one shot in 🎱 Billiard Pool |
| new | 🔒 **Ultimate Lock-cup** | win in exactly 3 rounds of 🥤 Cups Tracker |
| new | 🕵️ **Beverage Inspector** | find every animal at least once in one game of 🥤 Cups Tracker |
| new | 💑 **Pair of Pairs** (renamed D-1063) | the last 4 cards in 🧠 Memory Pairs are 2 animal pairs |
| new | 📐 **Flawless Dash** (D-1032, renamed D-1063) | win an animal in ✴️ Claw Dash without a single crash (test coins don't count) |
| new | 🛗 **Claw Elevator** (D-1032) | win an animal from all 5 floors in ✴️ Claw Dash |
| new | ➖ **Four Paws** (D-1042, renamed D-1063) | line up exactly 4 of an animal in 🐾 Paw Swap |
| new | 🌊 **Five Paws** (D-1042, renamed D-1063) | line up 5 of an animal in 🐾 Paw Swap (only this one, never Four Paws too) |
| new | 💣 **Crossed Paws** (D-1042, renamed D-1063) | make a cross or an L in 🐾 Paw Swap |
| new | 🦑 **Ink Bath** (D-1053) | get inked 5 times in one game of 🐙 Awaken Kraken |
| new | 🕊️ **Kraken Calmer** (D-1053) | win an animal in 🐙 Awaken Kraken without hitting the Kraken once (test coins don't count) |
| new | 🌽 **Path Finder** (D-1150) | family: win 1 / 10 / 30 / 100 animals in 🌽 Corn Maze |
| new | 🗺️ **Mapmaker** (D-1151) | light up every corner of one 🌽 Corn Maze: no dark cell left (test coins count, like Ink Bath) |
