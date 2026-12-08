# 📝 Tasks — not only Claude sessions

> **TL;DR** Small personal tasks (send an email, check mail, drink water, stretch, take a break)
> live in the same queue as Claude sessions, scored by 🛸 Moma. Icon 📝 for all. One level of subtasks.
> A task can have a **jump target** — clicking it opens Outlook, a URL, a file… or hands it to 👽 Lazer.

## Item kinds

| | 🦊 Claude session | 📝 Task |
|---|---|---|
| Icon | animal + colour | **📝** for all · card colour: today one neutral colour; Phase 17: a colour per task like sessions, random among the colours no open task uses, tinting the card, changeable (D-565) |
| Created by | appears when you open a session in VSCode | you (`T` quick-add) or Lazer |
| Children | subagents (shown in ⚖️ Quorum) | subtasks — one level (also in ⚖️ Quorum) |
| States | needs-you · done · working · idle · ended · archived | todo · doing · done · archived (built) · 👽 Lazer working · 👽 done by Lazer (review) come with Phase 5 — see [lazer.md](lazer.md#-done-by-lazer--you-close-it-not-lazer) |
| Jump | VSCode window + tab | its **jump target** (below), else the detail view |
| Moma score / estimate / difficulty | ✅ | ✅ |
| Your priority | ✅ | ✅ |
| Linked to sessions? | — | a session can belong to one task (Phase 6, below, D-135) · Phase 15: a 🚧 step can wait on another task or a session (D-385) |

## Fields

| Field | Who fills it | Note |
|-------|--------------|------|
| title | you / Lazer | |
| notes | you / Lazer | markdown. Phase 15: up to 500 chars (D-468); older notes over 500 stay as they are, no migration (D-547) |
| subtasks | you / Lazer | one level; Lazer can split a task into tiny steps; the card shows only the **next** one |
| jump target | you / Lazer | see below |
| due | you / Lazer | optional. Quick-add understands `by 15:00`, `tomorrow 9am`, `tonight`, `fri`, `mon 14:30`, `in 2h`, `20/11` (d/m); a live preview shows inside the box (D-124) |
| repeat 🔁 | you / Lazer | `every day`, `weekdays`, `weekly`, `every fri 16:00`, `every 2 days`, `monthly` (quick-add) or the editor picker. Done → the next copy appears with its next due, steps reset (D-124) |
| estimate · difficulty | **🛸 Moma** | you never have to estimate. Editable if she's way off |
| time spent | auto (ledger) | **only the "doing" stretches** count — paused time doesn't (D-123). Shown on done tasks as `⏱ 09:40 → 10:05 · 25 min (auto) ✎`; click to fix — see [moma.md](moma.md#the-time-ledger-momas-only-memory) |
| tags 🏷️ | you / Lazer / the lens | `#study` in quick-add, 🏷️ on the card, the editor, or the lens's "new items get"; decide which 🕶️ lens shows it — [tags.md](tags.md) |
| left-off note → 📍 checkpoint note (Phase 15, planned) | you (+ 👽 Lazer in Phase 15, D-311) | today: one line, asked when you switch away from a `doing` task (skippable). Phase 15: a few lines, up to 500 chars (D-412, D-468), always visible + editable in place (D-410; below, 📍 Checkpoint note) |
| new to me 🌱 | **only you** | ☑️ in the editor: Moma adds learning time to her estimate (`~2 h +1 h 🌱`) and to the start-by — [coach.md](coach.md#-stuck-and-learning-phase-13) |
| learning topic 📚 | Moma's 💡 | a 📚 learning task remembers its 🧠 topic; done → `✓ practised N×` |

Hover the ⏰ chip: time left + 🛸 Moma's start-by (due − her estimate − learning time, in your work hours; D-271).

## Jump targets (Q-M)

> Phase 15: one target becomes **several links**, chips on the card; the ↗ Open button goes; `L` cycles, `Enter` opens (D-348, D-420, D-436). See [🔗 Several links](#-several-links-phase-15-d-347-d-348-d-420-d-436--planned).

| Kind | Example | Opens |
|------|---------|-------|
| 🌐 URL | `https://example.com/...` | browser |
| ✉️ mailto | `mailto:anna@…?subject=Passport` | new email in your default mail app (Outlook) |
| 🧩 app | `Outlook · Inbox` | an entry from **your app list** (below) |
| 📂 file / folder | `C:\Users\you\Documents\passport.pdf` | default app / Explorer |
| 💻 VSCode folder | `d:\code\my-app` | `code <folder>` |
| 👽 Lazer | `/inbox-summary` | switches to the Lazer tab and runs that prompt |

**Who sets it:** you (field in the task detail), or Lazer when it creates/edits the task ("send email to Anna" → mailto; "check emails" → `👽 /inbox-summary` or `Outlook · Inbox`). Moma doesn't. She only flags `👽 Lazer can do this`.

**Safety:** no free shell commands as targets. Apps come from **your app list** in settings, e.g.

```json
{ "apps": {
  "Outlook":         { "exe": "outlook.exe" },
  "Outlook · Inbox": { "exe": "outlook.exe", "args": ["/select", "outlook:Inbox"] },
  "Teams":           { "uri": "msteams:" }
} }
```

Lazer can *pick* from the list but can't add to it. That matters because Lazer edits tasks without asking.
→ Spike **S15**: which of these actually launch on this machine (classic Outlook `/select`, `mailto:` default handler, Teams URI).

## 🐢 Drag

A todo task sitting 3+ days gets a `🐢 6 d` chip. Moma sees `openDays` for open tasks and `spanH` vs `focusMin` for finished ones (stayed open 72 h for 20 min of work = that kind gets put off) and may push a tiny first step (D-124).

## Wellness tasks

Things like 💧 drink water, 🧘 stretch, ☕ break are tasks too. **Recurring** (Q-S = yes): two starters, 💧 every ~30 min and 🧘 after ~1 h (both ⚙ settings, D-206, D-225) of focus, whenever you're active (any time of day). They show as 💡 cards above Up next when due (plain timers, no LLM — D-108); Moma may also slot them into gaps in her ranking. They pair with break tickets. Easy to turn off.

Moma can also suggest other small items on her own (your rhythms, gap fillers, Lazer hand-offs). See [moma.md → Suggestions](moma.md#-suggestions--things-moma-creates-on-her-own).

## Subtasks reuse the agent tree (⚖️ Quorum)

Same React Flow component as agents. Parent = task, children = subtasks, badges ⬜ todo · ⏳ doing · ✅ done.
Card shows a mini row `✅✅⬜ 3 subtasks` + the next step's title.

## 📦 Tasks wrap sessions (Phase 6)

> **TL;DR** A session can belong to ONE task. The task gives it a deadline and groups sessions from any workspace.
> You set it on the **session**; the task only *shows* its sessions. Decided: D-135…D-144.

**Why:** sessions have no due date, so a task due next week outranked 🐸 Frog, which was mid-work for a task due sooner.
Wrapping Frog in its task gives it that task's deadline.

| Rule (decided, D-135) | |
|---|---|
| Link lives on the session | new session field **Task**. Set / change / clear it on the session (or via Lazer) — never edited from the task side |
| One task per session | moving a session = change its Task field to the new task (the old link is gone) |
| Task → its sessions | the task card lists them (animal + folder + state): **view + jump only** |
| Deadline | a linked session uses its task's due for scoring (Moma, crew, queue sort) |
| Queue | tasks and sessions stay **equal** items (both can show up) |
| ⚖️ Quorum | the only place with the hierarchy: **Moma › crew › tasks › sessions › agents**. A session with no task sits at task level |
| Lazer | can set / change / clear a session's task |

Storage: `SessionMeta.taskId` in `state.json` (the task's session list is derived, never stored).

## 📍 Checkpoint note (Phase 15, D-310…D-311, D-410…D-414, D-426) — planned

> **TL;DR** The left-off note grows up: always on the task, editable in place any time (no need to pause).
> Just a note: your progress so far. What a task waits on is a 🚧 Blocker step now (D-385), not this note.

| | Today | Phase 15 |
|---|---|---|
| Name | 📍 Where did you stop? | 📍 **Checkpoint note** (D-426) |
| When can I write it | only when you switch away (pause) | **any time**, doing or not, in place on the card (D-310, D-410) |
| Shown | `📍 left off: …` after you answered | always; empty → `📍 + checkpoint` |
| Size | one line, 300 chars | up to 500 chars, the box says longer notes cost more per run (D-468); older notes over 500 stay as they are, no migration (D-547); the box grows; the card shows 2 lines + ▸ more (D-412) |
| Switching away | asks you (skippable) | never asks; a hint [Already noted] [Take me there] [Nah] (D-414) |
| Sessions | — | their own 📍 note (D-413) |
| Who reads it | 🛸 the crew, search | same + 👽 Lazer can write it, with Undo (D-311) |

```
📝 Renew passport                          ⏳ doing · ~15 min   🛸 64
📍 Form printed + photo done, page 2 next.   ✎
```

**📝 Steps on the card too** (D-411, D-425): edited in place on the card, collapsible like the crew fight, and **gone from the editor**: once they're on the card, the editor doesn't need them. Collapsed: `2/5 · next: Write the draft` + ▸; click opens the list (D-433).

## 🚧 Blockers (steps) (Phase 15, D-352…D-354, D-385…D-388, D-421, D-422, D-438, D-439, D-463, D-465, D-466, D-476, D-541…D-545, D-566) — planned

> **TL;DR** A 🚧 Blocker is a step with a 🚧 switch: a strict "must wait for". The task is blocked only while its **next undone step** is a 🚧, so you can work up to it.

| | |
|---|---|
| Kinds (D-385, D-463) | 📅 date + time (never time-only) · 📝 task / 🦊 session finishing · ✋ manual ("Anna replies", "boss arrives") |
| Clears | time / task / session: ticks itself · manual: you tick it like any step; several clear in order (D-385) |
| "A session finishes" | **archived as done**, or 🛸 Moma's recap says `done`. Closing VSCode doesn't count (D-542) |
| Moma's auto off | no automatic recaps, so a session blocker can't see `done`. A session with no recap yet has a **request recap** button: Moma recaps it now, even while auto is off, and the blocker can clear (D-566; [moma.md](moma.md), Per-session recap) |
| Blocked task | leaves NOW + the top of the queue, sits in a **🚧 Blocked** group at the bottom: not greyed, not folded; the crew doesn't rank it (D-421) but still estimates it (D-545) |
| Blocker clears | the crew starts a run at once (D-545) |
| ⏳ Doing, then blocked | pauses itself (time stops counting); its start-by is never earlier than the blocker (D-465) |
| Linked sessions | still scored like any session (D-466) |
| Blocking task deleted | the blocker clears; Undo brings it back (D-476) |
| Blocking task archived (not done) | the blocker turns into a ✋ manual one, with the daily nudge, and says what happened: "Collect data was archived without being done. Tick this when you're no longer waiting on it." (D-543) |
| Repeating tasks | a 🔁 task **can't be a blocker**, and a task that blocks something **can't be made repeating** until that blocker is resolved. VS-Stagent says why when it refuses (D-541) |
| Loops (any size) | **refused, not warned**: adding a blocker checks every step, done or undone; if it closes a loop → `🛑🚧 This makes a loop: A → B → C → A` and it isn't added. You manage such dependencies by hand (D-544) |
| Card chip | `🚧 after 21:00` (D-354) |
| Toast | only when a task / session blocker clears and it was the last 🚧 (no 🚧 step left at all, D-476): `🔓 … is ready`; time + manual ones clear quietly (D-422) |
| Manual nudge | a soft nudge until you tick it; after "Not yet" it asks again every ⚙ 🚧 Blocker check hours, 6 by default (D-438, D-614) |
| Quick-add | `after 21:00` · `after Fri 9:00` · `after @task` · `after "boss arrives"` → a 🚧 step at the top (D-439); `after 21:00` with no date = the next 21:00 from now (D-485) |
| 👽 Lazer | can add / clear them (D-439) |
| 🔁 Repeats | the copy (a new task, D-388) gets its 🚧 steps back, dates moved by the same days as the due: +1 day for a daily task (D-387, D-463). Other tasks can't wait on a 🔁 task (D-541) |
| Only step = 🚧 | no special case, shows like any task with steps (D-386) |
| Not | a session's `waitingFor` (the other direction) · the 📍 checkpoint note (free text) (D-353, D-426) |

The crew sees it through the steps line: `next: 🚧 Anna replies` (D-385). "Waiting on someone" = a manual 🚧, not a new task state (D-379).

## 🔗 Several links (Phase 15, D-347, D-348, D-420, D-436) — planned

> **TL;DR** A task can have several open links, shown as chips on the card. `L` moves the highlight, `Enter` opens it. The ↗ Open button goes.

| | |
|---|---|
| Links | any kind from [Jump targets](#jump-targets-q-m), several per task (D-348) |
| On the card | chips; the highlighted one is **saved on the task**, still there after a restart (D-436) |
| Keys | `L` cycles the highlight · `Enter` opens it · `E` = the editor, always (D-436, D-444) |
| ↗ Open | gone (D-420) |
| 👽 Lazer | knows every link kind, including "👽 ask Lazer to do it" with a prompt (D-347) |
| 🛸 The crew | gets the link kinds + the 👽 prompt (D-440) |

## Storage
Everything lives in `state.json` in your data folder (`%LOCALAPPDATA%\VS-Stagent\`, D-198): `tasks`, `ledger`, `trash` (last 30 deleted, for Undo), `wellness`. Your app list: `apps.json` next to it. Phase 15: the 🕰️ audit log goes in its own daily files instead (D-553, below).

## 🕰️ Audit log (Phase 15, D-508) — planned

Every meaningful change to a task is logged with its time (state, steps, 🚧 blockers, notes, due, priority, tags, links added / removed). Opening a link or moving the `L` highlight is not. Kept in separate files, a new one each day (not `state.json`), cut after 3 months by default, a ⚙ setting (D-553). It feeds 🪬 Retrox in Phase 18: details in [retrox.md](retrox.md), section 🕰️ The audit log.
