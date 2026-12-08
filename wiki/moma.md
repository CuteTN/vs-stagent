# 🛸 Moma — the mothership

> **TL;DR** Moma scores every item **0–100** and estimates **how long** and **how hard** it is, so you never have to guess.
> Her memory is a **time ledger** (how long past items actually took) + from Phase 13 your **🧠 blind-spot list** (D-274, written by 👽 Lazer). You never chat with her.
> 👽 Lazer talks to her for you. She scores, estimates, summarises and drafts. She never acts.

> **Crew:** each scoring run is 4 minds (🔥 Blaze · 🌊 Drift · ☯️ Sage · 🎨 Muse, D-171). Weighted median (an exact middle tie is averaged, D-172), the crew pick (2–2 → Moma rules), spread = confidence. Trust = mirror + counterweight (D-173).

## Moma vs Lazer

| | 🛸 Moma | 👽 Lazer |
|---|---|---|
| You talk to her/him? | ❌ never directly | ✅ the chat tab |
| Remembers | **time spent on past items** (ledger) + 🧠 your blind spots (Phase 13, D-274) | your choices / preferences (its memory) |
| Does | scores 0–100, estimates time + difficulty, recaps sessions, drafts replies, flags "Lazer can do this", **creates 💡 suggestions** | runs your skills/side tasks, manages the list, steers Moma |
| Runs | headless `claude -p`, on changes: the crew on Haiku, Moma herself (debate, recaps, drafts) on Sonnet — both ⚙ settings (D-207) | one persistent session |
| Knows the other? | ✅ knows Lazer's skills → can flag items Lazer could do | ✅ steers Moma via steering notes + `rescore()` |

## Ranking

1. **`needs-you` always on top** (blocks work).
2. **Your priority** — free integer, default 100. Leave it and Moma decides; change it to overrule her (Q-K = a).
3. **Moma score** — integer **0–100**, higher first.
4. **Recency** — your last prompt / last touch.

`working` sessions sit in the RUNNING strip; `ended` / `archived` in their own lists.

### Rule score (Moma offline), same 0–100 scale

| Signal | Score |
|--------|-------|
| session `done` | 70 |
| task due today · overdue | 70 · 80 |
| session `idle` / task `doing` | 50 |
| task `todo`, no due | 30 |
| + touched in last 30 min | +10 |

## The time ledger (Moma's only memory)

**Time spent** on an item = overlap of its **start → end** with your **working hours** (default 08:00–18:00, local time). You can edit it per item.

| | start | end |
|---|---|---|
| 🦊 Claude session | your first prompt | archived (or last activity, if it just ended) |
| 📝 task | first time it becomes `doing` (Start / Jump) | done |

Example: start Mon 16:00, done Tue 10:00 → 2 h + 2 h = **4 h**.

Working hours: **Mon–Fri, 08:00–18:00**, local time (editable in settings).
**After-hours items** (Q-X, default): if an item starts *and* ends outside working hours (an evening experiment), `focusMinAuto` = plain end − start (capped at 4 h), instead of 0. Edit it if it's off.

**Three separate fields per entry** (Q-Q). Moma needs all three to find patterns:

| Field | Auto value | Editable | Tells Moma |
|-------|-----------|----------|------------|
| `start` | session: your first prompt · task: first time it becomes `doing` | ✅ | what time of day / weekday you start things |
| `end` | session: archived · task: done | ✅ | when you finish; how long items stay open |
| `focusMin` | overlap of start→end with working hours | ✅ (the "real" number) | how much actual effort it took |

```json
{ "id": "…", "kind": "task", "title": "Reply to Anna", "folder": null,
  "start": "2026-11-12T09:40", "end": "2026-11-12T09:52",
  "focusMinAuto": 12, "focusMin": 12, "edited": false }
```

- Stored in `state.json` (your data folder) → `ledger`. Shown on finished items as `⏱ 9:40 → 9:52 · 12 min ✎` (sessions and tasks). Tasks count only their "doing" stretches (D-123).
- Auto values are crude on purpose. No reliable way to detect real focus, so your manual edit is the truth.
- The crew gets the **10 most recently finished** entries: sessions only from folders in today's queue, tasks from anywhere. Plain code picks them, no AI. The crew itself spots which ones look like the item it's scoring. See [what each run sees](#what-each-run-sees).

### What each run sees
Every run starts from zero. VS-Stagent sends this in each time:

| Run | Model (⚙) | Gets |
|-----|-----------|------|
| 🔥🌊☯️🎨 **the crew** (4 minds, same input) | Haiku | `items` to score (title, state, notes, steps, due, parent task, last prompt, recap…) · `running` sessions · `history` = 10 last finished items (title, focus min, how long open) · `rhythms` = tasks started in the last 2 weeks + weekday/time · 🎯 steering notes · 🔋 energy · 🏆 today's wins · suggestions you said Nah to · Lazer's skills · what you just 🎤 said |
| 🛸 **Moma's fight** | Sonnet | only the 1–3 items in the fight + the 4 votes and reasons · what you 🎤 said · which mind you follow most |
| 🛸 **recap** of one session | Sonnet | that session's last reply + transcript since you last looked |

So the crew holds the memory; Moma only rules on the fight in front of her. 🏷️ Hidden items (D-245): kept in `history`, `rhythms`, wins; never in `items` or `running`.

### Patterns Moma can build from the 3 fields
- **Estimates:** median `focusMin` of similar items.
- **Drag ratio:** `(end − start)` vs `focusMin` → "this kind of task stays open 3 days for 20 min of work" → good candidate for a tiny-step split or a Lazer hand-off. **Built (D-124):** `spanH` in history + `openDays` on open tasks are fed to the crew.
- **Rhythms:** what you usually start at a given time/weekday (e.g. email around 10:00 on weekdays) → suggestions below.
- **Best hours:** when focus-heavy items usually end → feeds energy matching later.

## What Moma outputs per item

```json
{ "id": "…", "score": 0-100, "estimateMin": 25, "difficulty": 1-5,
  "why": "short, can be funny", "lazerCanDo": false }
```

| Field | Shown as | Used for |
|-------|----------|---------|
| `score` | `🛸 87` badge, hover = `why` | ranking |
| `estimateMin` | `~25 min` | break ticket size, gap filling. **You never have to estimate** (coach: "estimating stresses me") |
| `difficulty` | `●●●○○` | hard-task sandwich, energy matching |
| `lazerCanDo` | `👽 Lazer can do this` button | one click → Lazer runs it (e.g. "check emails" → `/inbox-summary`) |

## 💡 Suggestions — things Moma creates on her own

Moma can add **suggested items** herself. They look different from real items, so nothing sneaks into your list:

```
 💡 👽 Run /inbox-summary       you usually check mail ~10:00   ~3 min   [Do it with Lazer] [Add] [Nah]
 💡 💧 Drink water               90 min since the last one                [Done] [Later]
```

| Source | Example |
|--------|---------|
| **Your rhythms** (ledger) | "you usually do X around now" → `💡 👽 /inbox-summary` |
| **Gap filling** | all Claude sessions `working`, nothing needs you → a 2–5 min task, preferably one **Lazer can do** |
| **Wellness** (recurring) | 💧 water every ~30 min, 🧘 stretch after ~1 h of focus (⚙, D-206, D-225), whenever you're active (any time of day). Counted from when you sat down: first activity today, a 30-min gap, or a 💟 break; a restart doesn't reset it (D-224). Starters, easy to turn off |
| **Hand-offs** | a task with a big drag ratio + `lazerCanDo` → "let Lazer take this one?" |

Rules:
- At most **1 suggestion** shown in Up next at a time (+ wellness when due). No suggestion spam.
- **Do it with Lazer** (Phase 5) → Lazer tab opens and runs it. Today: **Add** + **Nah** (+ a "👽 Lazer could do this" hint). **Add** → becomes a real 📝 task. **Nah** → gone; Moma sees it in the next snapshot and backs off from that one.
- Suggestions expire on their own (default 30 min).
- Still within D-40: a suggestion is a proposal card. Moma never runs anything or adds real tasks.

## When she runs

Two different jobs, two kinds of trigger:

| Job | Trigger | Per run |
|-----|---------|---------|
| **Recap** one session | that session's `Stop` or `Notification` hook | 1 mind (it's a summary, not a decision) |
| **Scoring** (scores, estimates, suggestions) | see below | 4 minds |

**Scoring triggers:**

| Trigger | Examples |
|---------|----------|
| **Something arrived or changed in the queue** — debounced 30 s, max 1 automatic run per 5 min (D-119, D-120). Items *leaving* (a session starts working, a task done) don't count | session state change (needs-you, done, started, ended), task created / edited / started / done, `👽 Done by Lazer`, steering note added/removed, ledger edit, archive, your priority change |
| **A wake-up Moma scheduled herself** (below) | "10:00 — mail rhythm", "14:30 — passport due in 2 h" |
| **A plain timer fired** (no LLM needed to know it's due) | 💧/🧘 due, break ended, a suggestion expired, a due date reached · Phase 15: a 🚧 blocker cleared (at once, D-545) |
| **You talk to the crew** 🎤 (the ONLY manual trigger, D-120) | anything you send in the jump-in box (`N` focuses it): a full fresh scoring run reads it as `userSays` (like a fresh steering note), then the crew reacts — inside the fight you were in, or a fresh fight about the top item that answers you. Lazer's `rescore` (Phase 5) uses the same path |
| **Not** | while you're away (no activity for 30 min → one run when you're back), on every typed character |

**Any time of day.** Not limited to working hours, so evening experiments count too. **During a 🧘 break she keeps scoring quietly** (D-154, D-329; the code has no break pause).

### Moma schedules her own wake-ups (no polling)
Every scoring run also returns when she next needs to look, and why:
```json
"wakeups": [ { "at": "10:00", "why": "mail rhythm" }, { "at": "14:30", "why": "passport due 16:30" } ]
```
- VS-Stagent keeps them as plain timers (`setTimeout`): **free** until one fires.
- Every new run **replaces** the list, so stale plans vanish by themselves.
- Guard rails: wake-ups closer than 10 min get merged; at most ~12 per day; none while you're away.
- No wake-up needed → none scheduled. Changes still trigger her anyway.

Rough volume: mostly change-driven, ~50–150 scoring runs per active day × 4 minds × ~$0.0005 ≈ **$0.10–0.25/day**. Shown in the footer.

### Memory model (to be clear)
Moma has **no session**. Every run starts with a completely fresh context (`--no-session-persistence`). What carries over is **data VS-Stagent records**, passed into the snapshot:
- the **time ledger** (start · end · focusMin)
- **patterns** built from it (estimates, drag, rhythms, best hours)
- the **crew weights** (3 numbers, Q-V)
- the active **wake-ups** and steering notes
- Phase 13: the **🧠 blind-spot list** (🧠 Still learning only; the crew reads it every run, D-282) for the learning buffer and 📚 suggestions ([coach.md](coach.md#-stuck-and-learning-phase-13))

She reads them, decides, and forgets.

### Calm queue (anti-jitter)
Constant reshuffling is its own distraction. So:
- The **NOW** item only changes if the new top beats it by **≥ 10 points**, or something becomes `needs-you`.
- Up next re-sorts with a soft animation, never while your mouse is over it.

### Command
- `claude.exe -p --agents <inline> --agent stagent-moma --model haiku --output-format json --no-session-persistence`
- Input snapshot: open items (kind, title, state, time in state, priority, recency, recap/notes, due, subtasks), similar ledger entries, steering notes, current time + working hours, break status, Lazer's skill list.
- Scoring hints: unblock others first · momentum (recent first, less brain-reload) · steering notes · due dates · interest / challenge / novelty / urgency · quick wins while Claude is busy · small wellness tasks (water, stretch) in natural gaps.

## 🛸 The crew: four minds, one decision

Moma makes many decisions and can be wrong. So every scoring run is **4 minds in parallel** (🎨 Muse joined in Phase 7): same snapshot, different lens. Then they settle it.

| Mind | Lens | Pushes for | Attitude (D-113) |
|------|------|-----------|------------------|
| 🔥 **Blaze**: urgency | blockers, waiting-on-you, due dates, how long things have been stuck | "unblock it now" | hothead with a stopwatch, CAPS when things wait; thinks Drift is lazy, Sage a slow-motion fortune cookie |
| 🌊 **Drift**: flow | momentum, recency (less brain-reload), your focus level, fewer switches, easy wins in gaps | "stay in the groove" | chill surfer genius, "why paddle out of a perfect wave, bro"; thinks Blaze needs decaf |
| ☯️ **Sage**: value | steering notes, impact, things you keep pushing back, Lazer hand-offs | "do what matters" | smug zen elder, condescending koans; thinks Blaze is a fire alarm with feelings |

They roast each other, the tasks and the situation, **never you**.

**How they settle it:**

| Output | Rule |
|--------|------|
| `score` | **median** of the 3 (one wild mind can't drag it) |
| `estimateMin`, `difficulty` | median |
| NOW pick, `lazerCanDo`, 💡 suggestions | **majority**: 2 of 3 must agree |
| **spread** (max − min score) | becomes **confidence** |

**Round 2: 🗯 the debate (D-114, replaces the old "negotiate only if > 30 apart"):**
- After the votes are saved (scores show at once), **one extra Haiku call** writes the argument for up to **3 items**: the top one + any with spread ≥ 20.
- 3–5 lines per item, in character. A mind **may change its vote** mid-argument (`→ 60`) → weighted median, spread and reason are recomputed.
- **🛸 Moma has the last word**: a one-line ruling, may roast whoever lost.
- Shown: in the score tooltip, on the Now card (`🗯 The crew argued about this`, grows open), and inside the ⚖️ Quorum tab as speech bubbles (+ the "fighting about … · ▶ replay · 🎤 jump in" bar). Each fight plays line by line once; later visits show the result (D-223).
- Cost: +1 call per scoring run (≈ $0.002). Real run: scoring + debate ≈ 28 s, $0.009 in total.

> 🔥 FIFTY MINUTES! ANNA'S CONTRACT IS SCREAMING FOR A REPLY, MOVE!
> 🌊 Yeah bro, ride this one first. Contract waves don't wait for anybody's nap.
> ☯️ The contract was ripe before you began to fret. Answer it, and let the clock rest.
> 🛸 Contract first, obviously. Everyone else can wait until Anna's inbox stops judging us.

**What you see:**
- `🛸 74` normal · `🛸 74 ±28` minds disagree.
- Hover shows all three votes:
  `🔥 92 "Frog's blocked 14 min" · 🌊 70 "you're mid-flow on Fox" · ☯️ 60 "meh"`
- Contested items get a tiny ⚖ icon. Nice for curiosity, ignorable otherwise.

**Cost / speed:** the 3 runs are parallel → same ~5 s wall time, 3× cost (~$0.0015 per run). Round 2 only for contested NOW changes.

**Learning which mind to trust (Q-V = yes):** VS-Stagent logs what you actually did next vs each mind's top pick → the more accurate minds get a bit more weight (weighted median). Stored as 3 numbers, shown on hover (`🔥 1.2 · 🌊 1.0 · ☯️ 0.8`). Weights drift slowly and stay between 0.5 and 1.5, so no mind gets silenced.

## 🤐 Shut up (Phase 15, D-301…D-304) — planned

> **TL;DR** Mute any crew mind until you unmute it, as long as one still talks (D-489). A muted mind gets **no prompt at all**: no vote, no pick, no line.
> ⚖️ Who you followed + trust count as usual: a muted mind just has nothing to follow (D-403). Works mid-fight. On ⚙ and the ⚖️ Quorum.

| | Talking | 🤐 Muted |
|---|---|---|
| Scoring run | gets the snapshot, votes | not called (saves its cost) |
| Score / estimate / pick | in the weighted median | left out; majority = more than half of the talking minds |
| Fights | argues; may roast the muted one, max one line per fight (D-402) | not in it; 1 mind left → a one-line solo rant + Moma's ruling (D-399) |
| ⚖️ Who you followed + trust | counted | counted as usual: it just has nothing to follow, no mark, no fair-share change (D-403) |
| 🎤 `@blaze …` | answers | shows 🤐 in the `@` list, can't be picked; typed anyway → your message still goes, the talking minds answer + one roast line ("Are you talking to a tree?") (D-432, D-458) |

- **How long**: until you unmute; 🤐 stays visible on the Quorum (D-397).
- **Mid-fight** (D-302): the fight is already written (one call), the page just plays it. Lines already played stay, the rest vanish, a stage line `🤐 Blaze has been told to shut up`, the score recomputes; Moma's ruling stays as written (D-398).
- **Not all 4**: at least one mind always talks; the last talking mind's 🤐 is greyed out (the tooltip says why), 👽 Lazer refuses too (D-489, replaces D-396). 🛸 Moma herself can't be muted (D-304).
- 👽 **Lazer** mutes / unmutes when you ask, no Allow click (D-404).
- Mute = no new run. Unmute = a change (one run). Muted while its call is running → answer thrown away.

## 🛸 Crew input fixes (Phase 15, first) — planned

> **TL;DR** The crew ranked badly because it saw too little: stale recaps, cut notes, no link kinds. Fix what it gets, judge "does this session still need you?" right, and keep the last 20 inputs so a bad ranking can be checked.

| Fix | |
|---|---|
| Does a session still need you? (D-349) | a question about what you asked counts ("want me to commit this?", "found a small issue, fix it?") |
| Unrelated offer (D-441) | "want me to send it to Trump?" = **nothing for you**: ranks like idle, the card says `🏝️ nothing for you`; Moma's recap decides, on each new message (D-471) |
| Old recap marked (D-580) | a new message after the recap → kept faded under ⚠️ Out of date + 🌰 Recap now; an old 🏝️ doesn't count |
| Recap on each message (D-435, D-467) | the crew knows everything about tasks + sessions (📍 notes too), except a session's chat: for that it reads Moma's recap only. Moma recaps a session by herself whenever a new message arrives (no fight). A fight needs every recap current, then runs any number of times with no new recap until a new message comes. Today: recaps on Stop / needs-you, back-filled for the top 6 only, often after the run; no recap → the last 220 chars of Claude's reply; `doneness` + `needsFromYou` never sent. All three get fixed |
| Never on stale data (D-546) | a **strict rule**: the crew never fights on stale data. Moma's auto switch off → no recaps, so **no fights**; when she's back on she recaps first and the crew waits · a recap fails → the crew waits · a session with nothing new → its recap is already current, nothing to wait for. `N` (talk to the crew) while auto is off: Moma **first makes the missing recaps, then the crew runs**; you asked, so nothing is stale (D-563) |
| 🌰 Request recap (D-566) | a session with **no recap yet** gets a **request recap** button: Moma recaps it now, even while auto is off (see below) |
| 🚧 Blocked tasks (D-545) | the crew still **estimates** them (they stay out of the ranking, D-421); a blocker clearing **starts a run at once**, skipping the 5-min limit on automatic runs |
| More context (D-440, D-468) | notes + 📍 notes up to 500 chars, sent in full (the box says longer notes cost more per run) + the link kinds + the 👽 prompt. Your priority stays out on purpose |
| Input log (D-351) | the last 20 runs' input (crew + Moma) kept in the data folder. Today nothing is kept |

## ⏰ 🤹🏻‍♂️ 🌙 Small nudges (Phase 15, D-454, D-552) — planned

- ⏰ **Overtime**: quiet, visual only, on the NOW card (`2h over · 19:40`), at 1.5× **Moma's estimate**, at least +15 min (D-480); no nudge just for being past your work hours (D-378, D-459).
- 🤹🏻‍♂️ **Too much open**: more open sessions than a number on ⚙ (default 5); "open" = a running process, not archived (D-552) → a one-line Queue card where 💧 / 🧘 show, at most once a day (D-380, D-455, D-481).
- 🌙 **Past bedtime**: a quiet "past bedtime" line, 💟 tickets unchanged; uses the bedtime that was set that night (D-381, D-408, D-479).

## Per-session recap (today: on Stop / needs-you; Phase 15: on each new message, D-467)

Input: `last_assistant_message` (S4) + transcript since `lastLookedAt` + agents. Output:
```json
{ "recap": ["max 3 short lines"], "needsFromYou": "string | null",
  "doneness": "done | in-progress | stuck | nothing-for-you (Phase 15, D-471)", "draft": "suggested next message | null" }
```
`draft` → 💬 Prefill → you press Enter (D-41).

- 🌰 **Request recap** (Phase 15, D-566): a session whose recap isn't current (**none yet, or new messages since**, for any reason: auto off, a delay, a failure; D-569) shows a **request recap** button. Click → Moma recaps it now, **even while her auto switch is off**. That's also how a session 🚧 blocker can clear while she's off ([tasks.md](tasks.md), 🚧 Blockers).
- 👽 🪬 **Our own agents are never recapped**: Lazer + Retrox are on one ignore-list; VS-Stagent ignores their events (no recaps, no activity (focus time, energy, wins); their cost still shows in 📊 Stats (D-540)) (D-556).

## Steering notes

Short text + optional expiry (`🎯 Backend work before 15:00`). Made by Lazer or typed by you. Shown at the top of the Queue, ✕ to delete. Passed into every run.

## Voice

Moma's `why` lines follow the voice rules in [coach.md](coach.md#voice): useful info first, then the punchline.
`🛸 92 — Frog's been waiting 14 min for one click. One. Click.`

## Guard rails

Never approves, sends, archives or edits anything (D-40). Footer: today's runs + rough cost.

## 🥪 Sandwich (Phase 23, D-774, D-785) — as built

| | |
|---|---|
| Taps | [😖 Ugh] + [😍 Like] among a card's buttons (task or session, open only); tap the lit one again to clear. Only you set them (`feel` on the task / session meta; tasks log it in 🕰️ History). Set → a quiet `😖 ugh` / `😍 like` chip on the card's chip row, never on the first row |
| Placement | plain code after the ranking (`shared/sandwich.ts`, called in `App.tsx`): each ugh item goes right after the liked item just above it, else the first one below its own place, and the next liked item is pulled up behind it → `😍 · 😖 · 😍`. The ugh item only ever moves **down**; a liked item only moves up to close the sandwich; each liked item is bread once; 🔴 needs-you items never move and are never bread. No liked item below it → it stays put |
| "Liked" | 😍 taps first; where none is left, 🎨 Muse's vote ≥ 70 (her interest guess). Muse muted → only 😍 |
| Calm queue | the 10-point NOW rule still holds, except when NOW is the ugh item the sandwich just moved down (holding it would undo your tap) |
| Crew | each item carries `feel`; the prompt says: score an ugh item on its merits (the app sandwiches it), Muse may roast it. A tap counts as a change (one run, if auto is on) |

## 🎃 Trick of the week (Phase 23, D-776, D-786, D-790) — as built

- **List**: 14 known tricks in `shared/tricks.ts` (done list, eat the frog, timebox, one thing at a time, two-minute rule, work in public, tiny first step, breaks on a clock, shutdown ritual, body double, visible timer, phone in another room, reward after, tomorrow's first task), each with a one-line how and ONE 📊 number it is judged by.
- **Pick** (`server/trick.ts`, no AI call, works with ⚙ Auto Moma off): the last 7 days' numbers (wins, switches a day, 👻 minutes a work day, hours before a task gets started, break minutes taken vs earned, late nights) → the loudest one's first trick not used **or skipped** in the last 8 weeks. Nothing loud → list order. Every trick used → no chip that week.
- **Week** = Monday 00:00 → Monday 00:00. When it turns: the trick's number for its week vs the week before → `helped` (≥ 10 % better) or `no change` (worse counts as no change). The 🎃 fold then shows the verdict + both numbers with [Keep] / [Drop]; no new pick until you answer. [Keep] = the same trick this week (your choice, so the 8-week rule doesn't apply); [Drop] = a fresh pick.
- **Chip**: in the 🧱 floating stack (bottom right), `🎃 Eat the frog [Skip]`; hover grows its how line open, the tooltip says which number it came from. [Skip] = Moma picks another one now.
- **Crew** reads `trick` (name + how) every run. Saved in `state.json` → `trick` (cleared with 🛸 Moma's memory).
