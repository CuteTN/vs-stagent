# Coach — ADHD support features

> **TL;DR** Not a therapist, not a cure. These are well-known ADHD coaching tricks, built into the app
> (no chatty coach: Lazer isn't one). Picked: tiny next steps, Moma estimates for you, transition help,
> forgotten-click alarm, today's wins, earned breaks, a voice with punchlines. Rejected: estimate game,
> body doubling, rituals. **Phase 7 is fully decided → [build spec](#phase-7-build-spec--wins--tickets--alarm-d-151d-158).**

⚠️ An app can't cure ADHD. Long-term help = self-knowledge + good systems (+ for many people: medication,
CBT for adult ADHD, an ADHD coach). VS-Stagent is the system, plus a mirror that's fun to look at.

## Picked ✅ (2026-11-12)

| Feature | What it does | Your words |
|---------|--------------|-----------|
| **Externalise everything** | The whole app: queue, recaps, left-off notes | core |
| **Tiny next step** | Lazer splits tasks into subtasks; card shows only the next one | "core, that's why subtasks exist" |
| **Interest-based scoring** | Moma uses Interest · Challenge · Novelty · Urgency when scoring. Interest · Novelty · Challenge = 🎨 Muse, the 4th mind (D-171); urgency = 🔥 Blaze | yes for Moma, not for Lazer |
| **Moma estimates for you** | Estimates + difficulty from your time ledger. You never estimate. Live "on this for 23 min" on the NOW card | "estimating stresses me, it's what stops me starting" |
| **Transition help** | Left-off note when you switch away from a task; recap when you come back (sessions already have it) | "I beg for it" |
| **Forgotten-click alarm** | If something is `needs-you` for **> 10 min** (⚙) and VS-Stagent isn't the active tab → a silent **browser notification** (D-158). Repeats after 10 min at the earliest (⚙ "Repeat after"). **The only notification in the app.** | "sometimes the bottleneck is one click, but I forgot it" |
| **Today's wins** | Strip at the top: what you finished today (sessions + tasks), with time spent | "let's have it" |
| **Earned breaks** | Break tickets, below | your idea |
| **Voice** | Punchlines and sarcasm, below | "I'm just easily bored" |

## Rejected ❌

| Feature | Why |
|---------|-----|
| Estimate game | "No man I'm scared" → Moma estimates instead |
| Body doubling / check-ins | Lazer doesn't do that |
| Launch & shutdown rituals | The flow carries over; tomorrow continues today |
| Lazer as a coach / weekly check-in with Lazer | Lazer = side prompts + list manager only (🧶 Untangle, D-273, is one stuck item at a time, only when you click it) |
| 🍽 Food / meal reminder (D-280) | "I don't need food reminder" |
| Anti-boredom extras for the app itself (D-281) | The 🐠 Pond already keeps you coming back |

## Maybe later 🤔

| Feature | Note |
|---------|------|
| **Energy matching** | ✅ built (D-179…D-181): guessed from the signals below + a 🔋 header tap that lasts until your next break |
| **Rewards: the Pond 🐠** | ✅ Decided (D-159…D-163) → [spec](#-the-pond--build-spec-d-159d-163) |
| **Stats page** | ✅ built (D-182…D-184): `📊 Stats` tab, everything from Q-E6 + 💧 🧘 done per day (D-228) + 🛸 Moma's bill per day (D-229), 1 week default, logs kept 60 days. Phase 18: also what 👽 Lazer and 🪬 Retrox cost (D-540). Planned: foldable sections, open / closed remembered: 🕒 Time (🕒 best hours, where time goes, drag) · 🏆 Wins · 🪞 Mirror (🎯 task estimates vs reality, D-819; who you followed; D-570) · 💰 Bills (Moma, Lazer, Retrox) · 🧘 Care (breaks, water & stretch) (D-567, D-568) |
| **Theme of the day, "just 5 minutes" button, parking lot, hard-task sandwich, animal dance** | Small novelty ideas |

### How energy could be measured (no questionnaire)
Moma could infer a **focus level** from things VS-Stagent already sees:
- **time of day vs your ledger** (when you usually finish things)
- **how long since your last break** and how long you've worked today
- **switching rate**: jumping between items every 2 min = scattered
- **reply speed** to `needs-you`

Plus an optional one-tap override in the header (🔋 / 🔋🔋 / 🔋🔋🔋). Low focus → Moma favours easy, short items. High → the hard one.

## Phase 7 build spec — 🏆 wins · 💟 tickets · 🔔 alarm (D-151…D-158)

Not fixed Pomodoro. Closer to **Flowtime**: work until a natural stop, then a break sized to the work.

### 🏆 Wins (D-151, D-152)
- **Win** = task ✓ done today, or a session archived in VSCode today (counts as done; the toast has [Not done]). Sessions are only archived in VSCode (D-175). Nothing else (open-session focus time doesn't count).
- Thin strip at the top of the Queue: `🏆 3 wins · 2h 10m — 📝 Passport 25m · 🐸 Frog 1h 05m · …` + one Moma line.
- Time per win: task = its own doing time (D-123), session = its ledger `focusMin`.
- Moma's line comes from her **next scoring run** (one extra output field when wins changed; no extra call). Until then: no line.
- Hidden at 0 wins; resets at midnight; undoing a win (task reopened, session unarchived) the same day removes it.
- Keep a dated wins log in your data folder (feeds the stats page later).

### 💟 Tickets (D-153, D-156, D-157)
- **Work meter**: your focus minutes (ledger, overlaps counted once) since your last ticket **or** break. Counted like the ledger: working hours, and work entirely after hours / on a weekend = its real time (D-88), so evenings earn tickets too.
- NOW card shows it live: `💟 finish → 8 min break` (= meter ÷ 5, max 20).
- **Any win** → the meter becomes a ticket, added to one **bank** (max 60 min), meter resets. Toast: `💟 +8 min · 35 min banked · [Take it] [Later]`.
- **Below 5 min (< 25 min of work) → no ticket**; the minutes stay on the meter for the next win. (Stops an archive spree of 10 old sessions printing 50 min of break.)
- Bank chip in the header: `💟 35 min`. Take → 5 · 10 · 20 · all. Bank empties at midnight.
- Never forced, never nagged.

### 🧘 During a break (D-154)
- Page dims to one calm timer + "End break early". Unused minutes go back to the bank.
- Moma keeps scoring quietly. **The 🔔 alarm still fires** for needs-you.
- After: **"while you were away"** card: what finished, what needs you.
- Break state lives on the server (your data folder), so every open tab agrees.
- Claude-busy gaps: nothing new (D-155); Moma's 💡 already covers them.

#### 🧘 Phase 16: a free-roaming break (D-326…D-329) — planned
No more full-screen pond lock: wander anywhere (👽 Lazer, ⚖️ Quorum, 🐠 Pond, 📊 Stats, 📖 Guide, ⚙). Decided: D-326…D-329, D-372…D-374, D-450, D-451, D-564.

| | |
|---|---|
| 🐠 Start | the break moves you to the 🐠 Pond tab at once; leave whenever you like. That Pond is clickable like the normal one, no quiz bubbles (D-372, D-451). A half-typed 👽 Lazer message is kept (D-451) |
| 💟 Floating ticket | bottom-right in the 🧱 floating stack, `💟 Break · 7:42`; click → time left, 🧩 a quiz, 🚑 End break early (D-373, D-431) |
| ⏎ Jump | works, but asks "🚑 end the break?" first (D-374); so does a task link that opens VSCode or an app (D-475) |
| 📅 Calendar | allowed during a break (D-475) |
| ⏹ The end | you stay where you are; the ticket fades into a short "back to work" toast (D-450) |
| 👿 The Queue tab | the **only scary place**: during a break its icon 📋 → 👿. Opening it = a blank page (no queue; only the care cards below), one fun line (random each visit) + **🚑 Emergency! End break early!** |
| 👿 Cards on it | the **care cards** still show there: 💤 bedtime, 💧 water, 🧘 stretch, 🎗️ reminders. **Work cards** (🚧 nudge, 📍 hint, 🤹🏻‍♂️ too much open) wait until the break ends (D-564) |
| 🚑 | = today's "End break early": unused minutes back to the bank 🟡 |
| Unchanged 🟡 | Moma scores quietly · 🔔 alarm still fires · "while you were away" card after · key `1` lands on 👿 too |

```
                      👿

      Go away. You earned this break. Now spend it.

          [ 🚑 Emergency! End break early! ]

      💡 💧 Drink water   [Done] [Later]   ← care cards only
```

Lines (fixed list ~15, voice rules, no AI call 🟡):
- `The queue is napping. Do not wake the queue.`
- `Nothing to see here. Especially not 14 tasks.`
- `This tab bites during breaks. The 🐠 Pond only has fish.`
- `The backlog can wait. It's the one thing it's good at.`

### 🔔 Forgotten-click alarm (D-158)
- Page-side `Notification` API, `silent: true`. Fires when a session has been `needs-you` > 5 min **and** the page isn't focused (`document.hasFocus()` false). Max once per 15 min across all sessions.
- Text names the item + what it waits for (voice rules apply): `🐸 Frog has waited 7 min for one click.`
- Click → focus the page + select that session.
- Permission: a one-time `🔔 Allow alarm` button in the header (browsers need a click to ask); hidden once granted.
- Only works while the page is open in some tab.

## 🐠 The Pond — build spec (D-159…D-163)

Your finished work, alive. Built after the Phase 7 core (it needs the wins log).

- **Fill:** every 🏆 win adds one creature, forever (D-160). Session win = its own animal; task win and 🎓 = **1 random animal**, rolled once and saved with the win, never a special (🐉, visitors); old task fish stay fish (D-277, D-278). Every creature at its natural size; only the 🐉 grows (D-286). Hover: what it was, date, time spent.
- **Habitat:** water (fish, 🐸 on lily pads, 🦆), bank (🦊 and other land animals), sky optional. Each animal moves its own way (D-163): swim, hop, walk, rest.
- **Crowded:** today older creatures move to the deep end (scroll down). Phase 17: the Pond grows **sideways** instead: min width 1000 px for ~100 animals, +500 px per 50 more; creatures outside the view + a margin don't move (the 🐉 always does); no deep end, no far meadow (D-572). Everyone placed at random each visit / resize and free to roam the whole width; it opens at the left end (D-574). Bank + water stretch, more lily pads, one more 🌳 every ~2000 px; mountains + sun / moon stay put while scrolling (D-575).
- **Rare unlocks** (D-161): streak → THE streak 🐉 (D-177: max one, hatches at 5 working days, grows, flies off after 3 quiet working days; was a 🌳). ~~A 🦆 family~~ removed: it crowds the pond (D-279). Never a penalty.
- **Where** (D-162): behind the 💟 break timer + its own `🐠 Pond` tab. Phase 16: no more break timer screen, a break opens the 🐠 Pond tab instead (D-326, D-372).
- **Speed** (D-163): one `<canvas>`, one animation loop, sprites drawn once, only the visible part animates, max 30 fps, stops when the tab is hidden. Test with 500 fake creatures before shipping.
- **Backup** (D-159): `🐠 Export` / `Import` of the wins log as one JSON file you put anywhere (never OneDrive). Import merges, no duplicates. Phase 15: ⛱️ days off go in the same file (D-550). Nothing else is exported; `state.json` has its own local copies against damage (D-1112).
- No Claude calls.
- **Built** (web/Pond.tsx): habitat per emoji (swim · crawl the bottom · 🐸 hop pads · 🦆 float · walk the bank · fly); newest 60 at home, then deep bands of 60. A heavy day (6+ wins or 4 h+) = no new creature, every 🐋 shows as 🐳 that day (D-191); ~~🦆 + ducklings = 4–5 wins~~ (removed, D-279), 🐉 = the streak dragon (one at most, see D-177). Speed test: `?pond-demo=500`.
- **Sky** (web/pondSky.ts, D-186): the sky keeps your real clock. ☀️ crosses 6:00 → 18:30 (fixed, no location), warm glow at sunrise / sunset; at night ✨ stars, the 🌙 in its real phase, the meadow goes dim, fireflies come out at dusk. ⛰ Mountains on the horizon (a far snowy range + near hills), lit by the same sky; the sun and moon set behind them. The wheel never moves the page while over the pond, and with no deep end yet there's nothing to scroll. Hover ☀️ / 🌙 = the time (+ time to the pond's sunset, or the phase). Preview any hour: click the 🕓 clock above the pond (keeps running from the time you set; ↺ Now = real time, D-193).
- **Day rhythm + livelier bodies** (web/pondSim.ts, D-187): at night the day animals settle and sleep (little z's), ducks tuck in, birds and butterflies go to the tree or the grass, the water slows down, 🪼 glows; 🦊 🦝 🐺 🦔 🐱 🐭 🐹 🐸 🦗 stay up, 🦉 🦇 roost by day and fly at night; 🐨 🦥 doze at any hour. Soft shadows under land animals (hops read as jumps). Side-on animals swing round instead of flipping. Rest the pointer in the water: fish, dolphins, turtles drift over and circle it; on the meadow 🐶 trots over and sits (a click still scares everyone). Fast swimmers leave a few bubbles. Fixed: left-facing grazers / peckers / dabbling ducks tipped their heads up instead of down.
- **Visitors** (D-192): 🛸 Moma with 👽 Lazer riding on top drop by every ~5 min (random) for ~40–80 s, flickering in and out. Nothing earns them. Click them and they leave.

## 🧶 Stuck and learning (Phase 13)

> **TL;DR** Feeling stuck or unsure is the #1 reason you abandon work. So: tick ☑️ "new to me" and Moma plans learning time;
> click 🧶 Untangle and Lazer asks small questions until you're moving; what it learns goes to Moma's 🧠 blind-spot list;
> 📚 learning tasks slowly shrink that list; 🎓 "nailed it" = a win. D-271…D-286. **Built 2026-11-16.**

| Piece | What it does |
|---|---|
| ⏳ **Deadline tooltip** (D-271) | Hover the deadline chip: `⏳ Time left` / `1d 4h`, blank line, `🛸 Moma suggestion` / `Start by Tue 14:00 (3h work + 1h learning)` |
| ☑️ **New to me** (D-272) | Checkbox on an item, ticked only by you. Moma adds a learning buffer, shown apart in the estimate |
| 🧶 **Untangle with Lazer** (D-273) | Opens 👽 Lazer with `Untangle this @item` prefilled. Lazer reads the item, its work and sessions, asks small questions to find why you're stuck, then guides you |
| 🧠 **Blind-spot list** (D-274) | Moma's second memory (the first is the ledger): knowledge / skills to improve, what you tend to avoid. Lazer writes it and merges repeats on every add; ⚙ 🧹 Tidy = a full pass, one ↩ Undo |
| ⚙ **The list on Settings** (D-275) | Two tabs `🧠 Still learning` · `🎓 Nailed it`, 10 per page, you can edit everything. 🎓 moves a topic over (Moma stops using it), ↩ moves it back |
| 📚 **Learning tasks** (D-276) | Moma's 💡, like 💧 🧘, low priority: topics only from 🧠 Still learning, max 1 a day, only at 🔋 medium / high, never while something needs you. On/off on ⚙. Done → `✓ practised 3×` on the topic |
| 🎓 **Nailed it** (D-277) | A 🏆 win + 1 random animal in the 🐠 Pond |
| 🙈 **Hide the list** (D-291) | ⚙ 🐵 Shown / 🙈 Hidden: the list disappears (data kept), Lazer + the crew use it silently, no 📚 ideas, 🎓 wins say "Something you nailed" |
| 🧶 **Moma offers Untangle** (D-284) | A 💡 `🧶 Stuck on "…"?` [🧶 Untangle] [Nah] on the oldest 🐢 put-off task, once per task |

### As built
| Piece | Where |
|---|---|
| Data | `Task.learning` · `Task.learnTopic` (a 📚 task's topic) · `SessionMeta.learning` · `MomaScore.learnMin` · `TaskView.startBy` (+ on a session's `task` link) · `state.blindSpots` / `blindUndo` / `learnSuggestion` / `learnOffered` / `untangleNah` · `Win.kind 'learn'` + `Win.creature` · setting `learning` |
| ⏳ Start-by | `latestStart(due, estimate + learnMin + buffer)` in server/ledger.ts: walks back through your ⚙ work hours. Buffer = max(1 work day, 50% of the effort), due today → 50% (`startByOf` in server/tasks.ts, D-295). Tooltip text: `dueTip()` in web/bits.tsx (task ⏰ chip + a session's task line) |
| ☑️ New to me | task editor checkbox · 🌱 button on session cards (`/api/session/learning`) · a `🌱 new` chip · estimate shows `~2 h +1 h 🌱`. The crew gets `newToMe: true` and returns `learnMin` (median). Unticked → the old learnMin is dropped at once |
| 🧶 Untangle | 🧶 on every task + live session card; `untangleWith()` puts `Untangle this @ref` in the Lazer box (not sent) and switches tab. Lazer's persona (lazer-home/CLAUDE.md) has the untangle recipe: read first, one small question at a time, one tiny first step, then write the 🧠 list |
| 🧠 List | server/blindspots.ts · `/api/spots` (add · edit · merge · delete · improve · unimprove · tidy · undo) · `stagent spots` / `spot add` (a lookalike is NOT added: it prints the lookalikes so Lazer merges) / `spot edit` / `spot merge` / `spot rm`, no Allow click · ⚙ web/BlindSpots.tsx. 🧹 Tidy = one headless run on Moma's model (no chat); any later change drops the ↩ Undo |
| 📚 Learning | the crew gets `blindSpots` every run and `learningIdea: true` only when the gates pass (⚙ on · not offered today · 🔋 ≥ ok · nothing needs you); 🎨 Muse's idea first. + Add task → priority 50 + `learnTopic`; done → `practised++` |
| 🐠 Pond | `recordWin` rolls `creature` from the session animal list (no 🐉, no visitors) for task + 🎓 wins; web/Pond.tsx uses it, old task wins keep their fish. 🦆 family + focus-time sizing gone (web/pondSim.ts) |

```
🧠 Still learning (12)     🎓 Nailed it (4)
───────────────────────────────────────────────
Regex lookbehinds            ✓ practised 3×   [🎓]
Docker networking            ✓ practised 1×   [🎓]
Asking for help early        —                [🎓]
                                     ◀ 1/2 ▶
```

## ⛱️ Days off (Phase 15, D-296…D-300, D-550) — planned

> **TL;DR** You're not a machine. Register a full day off on the 📅 Calendar tab or via 👽 Lazer, today or later, plus 1 day of grace for yesterday; no limit, honesty only.
> It never breaks the 🐉 streak, 🛸 Moma plans around it, 📊 Stats show it. On the day: one floating `⛱️ Day off` chip, nothing else changes.

| Rule | |
|---|---|
| Size | a **full day**, never half (D-296) |
| Where | the 📅 **Calendar** tab (not ⚙), or 👽 Lazer: `stagent off fri`, no Allow click (D-389) |
| When | add or remove **today or later**; **1 day of grace**: add or remove *yesterday* too, and adding it keeps the streak: if the 🐉 flew off because of that day, it comes back (D-390, D-477) |
| How many | no limit, no counter, no guilt |
| Work days change | old days off stay and keep counting (D-478) |
| 🐉 Streak | a day off counts neither way, like a weekend (D-297); the Pond's 🐉 streak reads the days off too (D-550) |
| 🏆 A win that day | counts as usual (🏆, creature, 💟); the 🐉 streak doesn't move (D-391) |
| 🛸 Moma | days off aren't work time: slack + start-by walk past them, the start-by moves earlier (D-298) |
| ⏰ Dues | a due on a day off stays; ⚠️ on the ⏰ chip + a note when you register it ("2 items due that day") (D-392) · typed dates and 🔁 repeats ignore days off (D-393) |
| On the day | a floating `⛱️ Day off` chip, bottom-right in the 🧱 floating stack; clicking it does nothing, its 📅 button opens the Calendar. No 👿 Queue. **Nothing else changes** (D-394, D-430, D-431) |
| 📊 Stats | a ⛱️ mark on that day in every day-based chart + `⛱️ 3 days off` for the range (D-395, D-550) |
| 🐠 Export / Import | days off go into the backup file too (D-550) |
| Defaults 🟡 (D-300) | ranges in one go · only ⚙ work days · work done that day = weekend rules (ledger, 💟) · the crew sees the next 2 weeks · nobody roasts a day off |

Example: due Mon 18:00, ~1 day of work + 1 day buffer, Fri = ⛱️ off →
start-by moves from **Fri** 08:00 to **Thu** 08:00.

## 💤 Bedtime reminder (Phase 15, D-307…D-309) — planned

> **TL;DR** A reminder like 💧 🧘 📚, with its own On / Off and a bedtime (default 22:00).
> One checkbox decides: remind at bedtime sharp, or wait until your Claude work stops (at most 1 h). A card only, never a notification.

```
💧 🧘 📚 💤 Reminders
  💤 Bedtime          [On] [Off]      22:00
     ☑️ Let running Claude work finish first
        Ticked: after 22:00, the reminder waits until no session or agent is working.
        Unticked: it shows at 22:00 sharp.
```

| | |
|---|---|
| When | ☑️ ticked: bedtime passed **and** nothing working → shows right away; work never stops → shows anyway **1 h after bedtime** (D-406) · ☐ unticked: at bedtime sharp |
| "Working" 🟡 | any Claude session or its agents busy, 👽 Lazer thinking too; 🛸 Moma's background runs don't count |
| Days 🟡 | every day, ⛱️ days off and weekends too |
| Looks like | **a card only**: no browser notification, nothing that interrupts (D-405) |
| Snooze | `[💤 Going] [🔜 15 more min]` (🔜 with the animal-face outline), as often as you like (D-407, D-482) |
| 🌙 | one bedtime for this card and the 🌙 past-bedtime line (D-408) · 📊 a 🌙 bedtime card in Stats (D-409) |
| Text 🟡 | a short line from a fixed list, no AI call: `💤 22:00. The bugs will still be there tomorrow. So will you, if you sleep.` |

## 🎗️ Custom reminders (Phase 15, D-312…D-314, D-551) — planned

> **TL;DR** Your own reminders, as simple as 💤: text + time + On / Off + Every day / Just once. No custom days (just skip it).
> 👽 Lazer can add, list, edit and delete them. Not tasks: no score, no win. Separate from 💤 bedtime (D-415).

```
💧 🧘 📚 💤 Reminders
  💤 Bedtime                 [On] [Off]   22:00   ☑️ Let running Claude work finish first
  🎗️ Stand-up notes          [On] [Off]   09:25   (Every day | Just once)   ✕
  🎗️ Call the bank           [On] [Off]   15:00   (Every day | Just once)   ✕
  + New reminder
```

| | |
|---|---|
| Fields | text · time · On / Off · Every day / Just once · ☑️ "Let running Claude work finish first", **unticked** by default (D-416) · 🏷️ tags, so it follows the 🕶️ lens like a task (D-469) |
| Hidden by your lens | **still fires**, shown as `Hidden reminder 🎗️🙈` (D-551) |
| Not a task 🟡 | not in the queue, no 🛸 score, no 🏆 win, no ledger |
| Looks + snooze | same as 💤: a card on the Queue only, `[🔜 15 more min]` as often as you like (D-405, D-407, D-470, D-482) |
| Just once | turns itself Off after it fires, stays in the list (D-417) |
| Missed | shown when you're back, **same day only**: `🎗️ 15:00 · missed` (D-418) |
| 👽 Lazer | "remind me at 15:00 to call the bank" → `stagent remind add …` · `reminders` · `remind edit` · `remind rm`: **no Allow click**, the reply says what changed + Undo (D-419) |

## 👻 Ghosts (Phase 20, D-630…D-633, D-640…D-645, D-647) — planned

> **TL;DR** Sometimes you get haunted: something you didn't notice pulls you away, and dead time slips by without a trace.
> 👻 catches these ghosts. Press it when one shows up, say who or what it was (or don't), press it again when it's gone.
> Not a task, not a win, not a punishment: a mirror, so you can see what haunts your days and fix it in real life.

**Why it exists (the story, D-647):** an ADHD day doesn't only lose time to hard tasks. It loses time to ghosts:
a ping, a "quick" question, a rabbit hole, a noise. Nobody notices them coming, and afterwards nobody remembers
how the hour went. A ghost you can name is a ghost you can deal with: move a desk, mute a channel, say no to a meeting.
This story belongs in the 📖 Guide, the 👋 tour line for 👻, and its quizzes, not just the spec.

| | |
|---|---|
| Start | header 👻 (between 🐠 Pond and 💟), key `I`, or 👽 Lazer with no Allow click (D-632, D-640) |
| While haunted | 👻 sinks + one special card (like 💧 🧘): reason box with your old reasons as suggestions, a hide-the-reason button (hidden on screen, still saved), a stop button (D-643) |
| Stop | the card's button or the sunken 👻; both save the box. Skipped reason = "unknown" (D-642, D-643) |
| A ⏳ doing task | pauses, resumes after (D-641) |
| One at a time | a marker, no stack, no task, no win (D-630, D-631) |
| 📊 Stats | 🕒 Time: ghosts per day (count + minutes), top reasons (D-644) |
| 🛸 Moma | adds your average ghost minutes per work day (last 2 weeks) to the start-by buffer (D-645) |
| Voice 🟡 | roast the ghost, never you |

## 📬 Brain dump · 💘 Make it interesting (Phase 23, D-770, D-777, D-781, D-782, D-810)

### As built
| Piece | Where |
|---|---|
| Data | `state.brainDump`: `DumpNote { id, text, at, proposal? }` newest first, ≤300 notes, ≤2,000 chars each, kept as typed (line breaks stay). `DumpProposal { kind: task \| remind \| bin, text?, time?, once?, why? }`. Snapshot `brainDump`. 🧨 kind 📝 Tasks clears it |
| Server | server/brainDump.ts · `GET /api/dump` · `POST /api/dump` ops add · edit · remove · restore (🗑 Undo) · task · propose · unpropose · apply |
| 📬 header button | web/BrainDump.tsx `BrainDumpButton`, right after 👻, same `.ghost-btn` look, sunk while open · key **B** (like I for 👻; listed in the key hint line). Open/closed lives in localStorage |
| 📬 card | `BrainDumpCard` in the Queue's card list right after the 👻 card, the 👻 card's look: a text area (Enter = save, Shift+Enter = new line), the notes (newest first, scrolls past 320 px), per note **[📝]** (first line = title, date words work like quick-add; the rest → the task's notes; the note leaves the pile) and a red [✕] (toast with Undo). The card also shows by itself while Lazer's proposals wait for a tick |
| [👽 Sort] | prefills `Sort my 📬 brain dump` in Lazer's box (not sent, like 🧶). Lazer runs `stagent dump`, then `dump propose <id> task "<title>" \| remind "<text>" HH:MM [--once] \| bin [--why …]` per note. Each proposal shows above its note with a checkbox + ✕ (drop it); **[✓ Apply ticked]** makes the tasks / 🎗️ reminders / bins; a failed one stays and the toast says why. Lazer never applies anything |
| 💘 | a `💘 Make it interesting` button next to 🧶 on task + live session cards; `interestingWith()` (web/bits.tsx) prefills `Make this interesting @ref` (not sent). Recipe in lazer-home/CLAUDE.md: read the item, 🪪 About me, `spots`, `wins` (new read-only command: recent wins), then ONE reframe (mini story · challenge · why it matters to you), 3 lines max; no timers, scores or follow-up |

## Voice

You like dark humour and rap battles, you're not easily offended, and you're easily bored. Lame office jokes won't do.

**Rules for Moma's `why`, Lazer's replies, and UI text:**
1. **Info first, punchline second.** The joke never hides what you need to know.
2. One line. A joke that needs explaining gets cut.
3. Sarcasm, roasts, dark humour allowed. Roast the **situation and the tasks**. The backlog is fair game.
4. Fresh lines. No repeats in the same day. Lame jokes count as bugs.
5. **Spice level: a ⚙ setting** 🌶 friendly · 🌶🌶 spicy · 🌶🌶🌶 no mercy (D-201; new installs 3, D-225). Prompts describe the level, never what the user likes.
6. **The crew has their own agendas** (D-147): 🔥 Blaze = drill sergeant / sports commentator with a bomb timer · 🌊 Drift = cocky speedrunner (routes, splits, context switch = loading screen) · ☯️ Sage = debt collector with receipts (pushed-back tasks = loans with interest). Nobody plays peacekeeper; "chill bro", "meditate", "calm down" and friends are banned.

7. **Professional jokes** (D-148): setup (a real fact from the item) + punchline that twists it, surprise on the last words. Specific beats generic. Wordplay ~1 line in 4, never forced. Rule of three, callbacks, deadpan toppers. A plain insult or shouting isn't a joke.

Form examples (the prompts say never reuse them):
- `Frog has waited 14 minutes for one click. Bomb squads cut wires faster.`
- `Passport renewal, open 23 days. Even the photo has aged.`
- `This merge conflict has commitment issues.`

Older examples (🌶🌶):
- `🛸 92 — Frog's been waiting 14 min for one click. One. Click.`
- `💟 Finish this and you get 10 min of guilt-free staring at a wall.`
- `🏆 3 wins today. Peak productivity, or a cry for help? Both.`
- `📝 Renew passport — 🛸 12. It's been "this week" for three weeks. Moma has seen things.`
- `👽 Archived. It had a good life. Mostly waiting for you, but still.`
