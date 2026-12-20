# UI

> **TL;DR** Browser tab with two full-page tabs: **Queue** and **👽 Lazer**. Dark neumorphism. Queue: one big **NOW**
> card, **Up next**, the rest folded. Sessions = emoji animals; tasks = 📝. Every card shows 🛸 Moma's 0–100 score + estimate.

## Queue view (main view)

```
┌ VS-Stagent ──── [ Queue ]  [ 👽 Lazer ● ] ──────────── 🏆 3 wins today ┐
│ 🎯 Backend work before 15:00 ✕  🎯 Groceries tonight ✕    [+ note]      │
├──────────────────────────────────────────────────────────────────────────┤
│  NOW                                                                     │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ 🦊 Fox · api                   🟢 DONE · 4 min   🛸 88  [ 100 ]  │   │
│  │ Since you looked:                                                 │   │
│  │  • fixed null check in PaymentService                             │   │
│  │  • 3 tests added, all pass                                        │   │
│  │  • wants you to review the diff                                   │   │
│  │ 💟 finish → 10 min break                                          │   │
│  │ [⏎ Jump] [💬 Prefill] [📦 Archive ▾] [🤖 2 agents]                 │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│  UP NEXT                                                                 │
│   🐸 Frog · web-app        🔴 NEEDS YOU "allow npm test?" 🛸 95 [ 100 ] │
│   📝 Reply to Anna         ⬜ todo · ~5 min ✉️               🛸 72 [ 100 ] │
│   📝 Renew passport        ✅⬜ next: print form  ~15 min  🛸 41 [ 100 ] │
│  RUNNING  🐧 Penguin 🔍💻✅ · 🐝 Bee ✏️  ⚠️ Penguin + Bee share a git repo   │
│                                                                          │
│  ▸ 4 quiet   ▸ 37 ended   ▸ 12 archived        [+ task  T]               │
└──────────────────────────────────────────────────────────────────────────┘
```

- **🛸 88** = Moma's score (0–100), hover → her reason (with a punchline). Grey **⚙ 50** = rule score (Moma offline). `~5 min` = her estimate. ✉️ = task has a jump target.
- **🎯 steering notes** — from Lazer or typed here; ✕ removes.
- **🏆 wins** + **💟 break ticket** — from [coach.md](coach.md), only if you pick them.

- **Archive ▾** asks for a reason: `done` · `abandoned` · `superseded` · `parked` · free text. Reason shows in the archived list. Only hides it in VS-Stagent — the VSCode tab stays as it is (D-13).
- **💬 Prefill** uses Moma's **draft** if there is one (D-41): the draft lands in that session's input box, you edit/press Enter.
- **Ended list** shows all history, searchable (`/`), with resume.
- **Priority** `[ 100 ]`: click (or `E`) and type any integer. Default 100, higher = earlier, negative allowed. `+`/`−` nudge by 10.

## ⚖️ Quorum tab (agents, steps, Moma's crew)

- Opens from the `🤖 N agents` chip (side panel).
- 🗯 **Fights play once** (D-223): first look = line by line; after that (even if you left halfway) = just the result. ▶ replay plays it again. 🎤 into a new fight → board clears to your bubble + 💭 crew thinking; into the current one → 💭 "waiting for my turn" until your line comes up.
- Double click a 📝 task or one of its steps → the Queue, with that task selected (a folded list it sits in opens; the search clears). Double click a session = Jump.
- Nodes = main session + subagents (+ their subagents). Edges = "spawned".
- Node colour = **parent session's colour**, lighter shade per depth. No own animals (Q-E).
- **Emoji activity badge** per agent = what it's doing *right now*, from its last tool call:

  | Badge | Meaning | From |
  |-------|---------|------|
  | 🔍 | reading / searching | `Read`, `Grep`, `Glob` |
  | ✏️ | editing files | `Edit`, `Write` |
  | 💻 | running commands | `Bash`, `PowerShell` |
  | 🌐 | on the web | `WebFetch`, `WebSearch` |
  | 🧬 | spawning agents | `Agent` |
  | 💭 | thinking / writing answer | no tool in last message |
  | ✅ / ❌ | finished / failed | `.meta.json` `finished` |

- Next to the badge: short `description` (e.g. "Live test inbox-summary"). Colour doesn't matter here, the badge does.
- The same badges show as a mini row on the card (`🔍💻✅ 3 agents`) so you get the idea without opening the Quorum tab.
- Updates live (watch `subagents/`; polling fallback every 3 s).

## URLs (D-219…D-222)

Every place has a path: `/queue` `/quorum` `/lazer` `/stats` `/pond` `/settings` `/guide` (`/` → `/queue`). The selected item rides along (`/queue/fox-3f2a`, `/queue/renew-passport-9c1d`: words for you, the id's last 4 characters for the app), so do sections (`/guide/steer`, `/settings/theme`), the search (`?q=`) and the Stats range (`?days=`). **A refresh puts you back where you were**; open lists and the scroll position are remembered by the browser. Tab switches go into history (Back works); selection moves only replace the URL. Code: `web/router.ts`.

## Themes (D-214…D-218)

🌑 Dark (below, the original) · ☀️ Light · 🖥 System (follows Windows, live) · 🌸 Pastel pink (light) · 🌌 Dark blue — picked on ⚙ with live preview cards, saved like every setting, painted from the first frame. Colours are tokens (`--ok`, `--warn`, `--err`, `--accent`, `--info`, `--task`, `--on-color` + strong / soft shades) set per theme in `styles.css`; light themes get deeper shades so text stays readable. Animals keep their 12 colours; on light themes each animal gets an outline around its own shape. The 🐠 Pond keeps its own colours.

## Theme — dark neumorphism (🌑 Dark)

| Token | Value (draft) |
|-------|---------------|
| background = surface | `#3A3F4B` (brighter, 2026-11-12) |
| raised | `9px 9px 20px #1F2229, -7px -7px 18px #4D5362` (deeper shadow) |
| pressed | `inset 5px 5px 12px #1F2229, inset -4px -4px 10px #4D5362` |
| text / muted | `#F7F8FB` / `#CDD2DD` · base font 17 px |
| radius | 18–24 px |

Readability rules: text + badges full contrast (WCAG AA); only the NOW card "rises"; state = colour **+ icon + word**.

## Animals & colours (emoji for now — D-19)

**97 animals, 12 colours, picked separately** (Phase 17, D-461, D-462). The full list with face + pond icons is in [animals.md](animals.md); source of truth `server/animals.ts`.

- Each session saves its own animal + colour (`state.sessionAnimals`), stable for its life. A new live session gets an animal no live session has (D-486) and, separately, a random colour no live session uses; colours repeat only past 12 live sessions (D-549). A clash with an old saved animal changes the newer one's animal, not its colour.
- Old sessions kept exactly what they showed before Phase 17 (D-548): the old 84-animal list (12 colours × 7 rounds, incl. 🐖 Hog and 🐄 Heifer) lives on only as `LEGACY` in `server/animals.ts`, for that one-time save.
- Colours: orange `#FF8A3D` · green `#4FD36B` · sky blue `#4CC3FF` · yellow `#FFD23F` · violet `#A57BFF` · red `#FF4F5E` · amber-brown `#C98F55` · teal `#21D0B2` · silver-white `#E4E7EE` · pink `#FF78C4` · royal blue `#4D74FF` · lime `#B8E04A`. 📝 Tasks use the same 12 (D-565).

- Colour shows as the card's left glow + emoji halo.
- 📝 Tasks (Phase 17, D-565, 🟡 phase guessed): tasks get card colours too, like sessions: random among the colours no open task uses, tinting the card; you can change it. Today every task card is one neutral colour.
- Since all history is listed, ended sessions **reuse** pairs; only *live* sessions must be distinct.
- Hex values: check distance (ΔE) + colour-blind safety before final.

## Keys

| Key | Action |
|-----|--------|
| `1` `2` `3` `4` | Queue · Quorum · Lazer · Stats (the 🐠 Pond has no key). `Alt`+`1`…`4` work even while typing, e.g. in 👽 Lazer's box (D-213) |
| `J` / `K` | down / up |
| `Enter` | jump (window + tab) |
| `P` | prefill message |
| `A` | archive (asks reason) / unarchive |
| `E` | edit priority (type a number) |
| `+` / `−` | priority ±10 |
| `Q` (or `G`) | ⚖️ Quorum tab |
| `N` | Moma: re-score now |
| `T` | quick-add task |
| `L` | switch to 👽 Lazer tab (and back) |
| `/` | search (incl. ended) |
| `F` | 🕶️ lens menu (↑↓ Enter, Esc) — [tags.md](tags.md) |

### ⌨️ Key fixes (D-330…D-336) — planned
Decided: D-330…D-336, D-359…D-362, D-436, D-443…D-445, D-555 (D-359's `M` and D-361's tab letters are replaced).

| Today | Planned |
|---|---|
| `A` archive · `S` seen · `D` done | **`Alt+A` · `Alt+S` · `Alt+D`**: no accidental triggers; the plain letters do nothing (D-330) |
| `T` task | `T` **New task** (D-331) |
| one fixed key line in the footer | **only the keys that work right now**: this tab + the selected item (D-332) |
| `J`/`K` `↑`/`↓` stop at the ends | **cycle**: past the last → the first, and back (D-333) |
| `P` Message | **`R` Reply**, button 💬 Reply (D-334, D-445) |
| `E` Priority | **`P` Priority** (D-359) · **`E` Edit** (D-444) |
| `Del` / `X` delete | **`Alt+Del` / `Alt+X`** (D-360) |
| Done / Archive / Delete happen at once | **ask "Are you sure?" first** (tasks and sessions). **Yes = `Shift+Y`, No = `N` or `Esc`.** While the popup is open, `N` means No, not "talk to the crew" (D-555) |
| `Q` / `G` Quorum · `L` Lazer | **no letters for tabs**: number + Alt+number only, tabs 1–6 (D-443, D-428) |
| ↗ Open | **`L` cycles the task's links, `Enter` opens the highlighted one** (D-436); `Enter` on a task with no link and `E` on a session do nothing (D-472) |
| `F` 🕶️ lens | `F` Lens (D-334) |
| messy order | grouped like the page (D-335) |

Draft footer, grouped (🟡 order, D-336):

```
Queue · 🦊 session selected
1–6 or Alt+1–6 · / Search · F Lens · T New task · N Talk to the crew │ J/K ↑↓ Move │ Enter Jump · R Reply · Alt+S Seen · P Priority · +/− ±10

Queue · 📝 task selected
1–6 or Alt+1–6 Tabs · / Search · F Lens · T New task · N Talk to the crew │ J/K ↑↓ Move │ Enter Open link · L Next link · E Edit · Space Start/Pause · Alt+D Done · Alt+A Archive · P Priority · +/− ±10 · Alt+Del Delete

👽 Lazer
1–6 or Alt+1–6 Tabs · Esc Stop · / Skills · @ Items
```

🟡 Defaults (D-336): a key that isn't shown doesn't fire either (`J` on 📊 Stats does nothing) · card button hints show the new keys (`✓ Done Alt+D`) · 📖 Guide ⌨️ section + this table regrouped the same way · build check: `Alt+D` is Edge's "go to the address bar"; if the page can't catch it, tell you and pick another key.

**Header** (D-212): left = the workflow tabs 📋 Queue · ⚖️ Quorum · 👽 Lazer · 📊 Stats (keys 1–4). Right = 🕶️ lens (D-250) · 🔋 energy · 🐠 Pond (out of the workflow on purpose: one wrong click shouldn't pull you into the fish) · 💟 bank · 🛸 Moma switch · ⚙ · ❔. **Footer**: Moma's line + 🔌 hook status + live/ended count + keys. 💧🧘 on/off lives only on the ⚙ page.

⚙ next to ❔ opens **Settings** as its own page (like 📖 Guide): 🌶 spice · 🕗 work days + hours · 🔌 MCP in Lazer (D-197).

## 🖥 Tab order (Phase 15, D-428) — planned

> **TL;DR** 6 workflow tabs, keys `1`–`6` + `Alt+1`–`6`, no letter keys (D-443).

| Key | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Tab | 📋 Queue | ⚖️ Quorum | 📅 Calendar | 👽 Lazer | 🪬 Retrox | 📊 Stats |
| Today | 1 | 2 | — | 3 | — | 4 |

Lazer moves 3 → 4, Stats 4 → 6: key help, 📖 Guide and the tour follow. The 🐠 Pond stays on the right, no key.

## 📅 Calendar tab (Phase 15, D-389, D-427, D-428, D-457) — planned

> **TL;DR** A month grid, today marked. Each day shows tiny icon previews; click a day → its list below. Days off and deadlines live here, not in ⚙.

| | |
|---|---|
| Shows | ⛱️ days off · ⏰ deadlines · 🚧 time / date blockers · 🏆 wins per day, today included (D-427) |
| A day's cell | icons only, no text (D-457) |
| Hover 🏆 | just the icons of the animals won that day (face icons once Phase 17 lands), no task names (D-427) |
| Click a day | its list below the grid (D-457) |
| 🕶️ Lens | the Calendar follows it, hidden items get the `(Hidden item 🙈)` look (D-469) |
| ⛱️ Days off | add / remove here (or via 👽 Lazer), rules in [coach.md](coach.md) (D-389, D-390) |

```
📅 November 2026                       ◀ ▶
 Mo   Tu   We   Th   Fr   Sa   Su
 16   17   18  [19]  20   21   22
 🏆   ⏰   🏆   🚧    ⛱️
```

## 🪬 Retrox tab (Phase 18) — built

> **TL;DR** Key `5`. Chat left, live chart right, `⇥ Full width` folds the chat away (D-514). No retro open → a searchable list of finished items, and on the right the ♾️ Redox profiles (D-594). After ✅ Final the right side shows the profile (rename a new one, or pick another) and every change as a diff. Full spec: [retrox.md](retrox.md).

It takes the whole page width, like the Quorum and the Pond (the chat and the chart need the room).

## 🧱 Floating stack (Phase 15, D-431) — planned

> **TL;DR** Everything that floats sits bottom-right, stacked: nothing covers anything else.

| What | When | Click |
|---|---|---|
| ⛱️ `Day off` chip | on a day off (D-394) | nothing; its 📅 button opens the Calendar |
| 💟 `Break · 7:42` ticket | during a break, Phase 16 (D-373) | time left · 🧩 a quiz · 🚑 End break early |
| toasts | as today | as today |

Built in Phase 15 as its own piece; the 💟 ticket joins in Phase 16 (D-474). **Cards are not here** (💧 💤 🎗️ 📍 🚧 🤹🏻‍♂️): they stay on the Queue; on other tabs the Queue tab shows a count of new cards, coloured by the most important one (D-470). During a break (Phase 16) the Queue is the 👿 page: it shows only the **care cards** 💤 💧 🧘 🎗️; the **work cards** 🚧 nudge, 📍 hint, 🤹🏻‍♂️ wait until the break ends (D-564).

## 🕯️ Day bar (Phase 23, D-772, D-783, D-784) — as built

> **TL;DR** A 3 px candle along the header's bottom edge, last bedtime → next bedtime. Warm = what's left of the day, dim = burnt, a small flame = now. Visual only.

- Span: the same night rule as 💤 (D-577): at 01:30 the bar still ends at last night's bedtime (flame at the end, red = past bedtime). Uses the bedtime set that night (D-479).
- Marks (thin ticks): 🕗 work start + 🕕 work end (work days that aren't ⛱️ days off) · 🎗️ reminders (on, or fired today) · ⏰ dues · ⏳ start-by · 🚧 date-time blocker steps · 💤 bedtime (if on). Hidden by the 🕶️ lens → "(Hidden item 🙈)", like the Calendar.
- Hover a mark = what + when (`⏰ Passport is due · 16:30 (in 2 h 10 min)`); marks under 10 min apart share one tick, every line in its tooltip. Hover the flame = time left until bedtime.
- Built server-side into the snapshot (`server/daybar.ts` → `dayBar`), drawn by `web/DayBar.tsx`; absolute, so the header's height and 📐 fit steps never change.

The 🎃 trick of the week is a fold at the top of the 📋 Queue (above Now), folded until you open it, remembered per browser (D-821; it was a chip in the 🧱 floating stack). Spec: [moma.md](moma.md#-trick-of-the-week-phase-23-d-776-d-786-d-790--as-built).

## Signals — visual only, no sound (Q9)

When something becomes `needs-you` or `done`:

| Where | What |
|-------|------|
| Browser tab | Title `(2) VS-Stagent` + the 🦊 favicon (D-1146) gets a coloured dot (red = needs you, green = done) |
| Taskbar | Browser button **flashes** (Win32 `FlashWindowEx`, silent) until you switch to it — S8 |
| Page | New NOW card slides in with a slow glow pulse (3×, then still) in the session's colour |

No sound. No popups — **one exception**: the forgotten-click alarm (`needs-you` > 10 min while VS-Stagent isn't active → silent Windows notification, repeat after 10 min; both ⚙, D-67, D-225). A second one since Phase 31: the silent hello, once a day at sign-in (D-1141).

## 👋 Less silent: the icon and the hello (Phase 31, D-1140…D-1145) — as built

Both only while ⚙ Start with Windows is on, each with its own checkbox under it.

| Part | What | File |
|---|---|---|
| Icon next to the clock | click = open the page · right-click = Open VS-Stagent, Restart, Stop · red dot = something waits for you, the number in the hover text (same number as on the browser tab, so the 🕶️ lens counts) | `server/tray.ps1` |
| Hello | one silent Windows notification at the first sign-in of the day: how many wait, how many tasks are due today, what's next. Click = open the page | `server/toast.ps1` |
| Deciding when | `trayStep`, `sayHello`, `pageOpened` | `server/tray.ts` |

- The icon is its own small PowerShell process (about 66 MB, almost no CPU). It goes by itself when the server stops or crashes: the server starts it through `cmd.exe`, because Windows kills what a killed server started, and a killed icon stays next to the clock as a dead picture.
- Restart runs `start-vs-stagent.cmd --no-open`, hidden. It is not a sign-in, so no hello.
- Tests use stand-ins (`VS_STAGENT_TRAY`, `VS_STAGENT_TOAST`): nothing shows on your screen.
