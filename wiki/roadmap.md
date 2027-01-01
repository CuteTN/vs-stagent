# Roadmap

> **TL;DR** 0 spikes → 1 see + jump → 2 waiting-on-you + archive → 3 Moma scores + recaps + ⚖️ Quorum
> → 4 📝 tasks → 5 👽 Lazer → 6 📦 tasks wrap sessions → 7 coach (breaks, wins, Pond) → 8 👋 intro → 9 control extras
> → 10 📦 ready to share (⚙ settings, your data out of the app folder, works on other machines) → 11 🎨 themes + 🔗 URLs → 12 🏷️ tags + 🕶️ lenses (+ 12b 🧮 lens rules)
> → 13 🧶 stuck + 📚 learning (⏳ time left, 🧠 blind spots, 🐠 random animals) → 15 ⛱️ days off + 🤐 shut up + 💤 bedtime + 📍 checkpoint notes + 🎗️ custom reminders → 16 🧩 quizzes + facts + 🧘 free-roaming breaks → 17 🐾 the Pond refresh → 18 🪬 Retrox + ♾️ Redox → 19 ✨ Aura animals → 20 🫧 loose ends + 👻 ghosts + ⛽ usage → 21 🧨 Danger zone → 22 Retrox / Redox polish + 🪵 Lazer logs work → 23 📬 brain dump + 🕯️ day bar → 24 🏅 achievements → 25 🪬 models per step + ▶️ live chart → 26 🎮 games → 27 ✴️ Claw Dash → 28 🐾 Paw Swap + 🐙 Awaken Kraken → 29 📱 notifications on your phone.

## Phase 0 — spikes
- [x] S4 http hooks ✅, S7 headless Moma ✅ (2026-11-11)
- [ ] S1, S3, S5, S8 — touch live VSCode windows (blocked by auto mode; you run them or we test while building Jump)
- [ ] S2 finish with a real permission prompt
- [x] S11–S14 Lazer spikes ([lazer.md](lazer.md#spikes)) — S11 ❌ (no SDK), S12–S14 ✅ (2026-11-13)
- [ ] S6 (Phase 9), S10 parked, S9 dropped

## Phase 1 — see everything, jump anywhere (MVP)
- [x] Repo skeleton: React + Vite, tiny Node server, `start-vs-stagent.sh`, nav `Queue | 👽 Lazer` (2026-11-12)
- [x] Watch `sessions/`, `ide/`, transcript tails; list live + ended sessions
- [x] Card: animal + colour, folder, title, state, time in state, last prompt
- [x] **Jump** = focus window → wait → exact tab — confirmed working by you (2026-11-12)
- [x] Neumorphism theme, keyboard nav, search

## Phase 2 — tell me when I'm needed
- [x] Install script: `scripts/install-hooks.mjs` (backup, idempotent, `--uninstall`) — **you run it once**
- [x] States `needs-you` / `done` / seen; `lastUserAt`, `lastLookedAt` (done also works without hooks: busy → idle)
- [x] Rule scores 0–100 + ranking (needs-you → your priority → score → recency); NOW + Up next; calm NOW (D-83)
- [x] Silent signals: tab title count, favicon dot, card glow · taskbar flash built, untested (S8)
- [x] Archive with reason; auto-unarchive; resume ended; Prefill (prefill into an existing tab untested)
- [x] Shared-git-repo warning

## Phase 3 — Moma
- [x] Moma 0–100 scores + estimate + difficulty, 3 minds in parallel (weighted median, 2-of-3 pick), badge + crew votes on hover (2026-11-12)
- [x] Time ledger (start · end · focusMin), Mon–Fri 08–18 + after-hours rule, edit UI (sessions; tasks come in Phase 4)
- [ ] 💡 Suggestions → **moved to Phase 4** (they create tasks / hand off to Lazer)
- [x] Steering notes (add/remove, "until 15:00" expiry)
- [x] Per-session recap + draft message (Prefill uses the draft)
- [x] Agent graph → **⚖️ Quorum tab** (was "🤖 Graph", renamed by you): Moma + 3 minds + sessions → agents → agents, flowing edges (hand-rolled, no React Flow)
- [x] Run counter + cost + next wake + crew trust in footer; auto on/off switch; budget nudge; self-pause on limits
- [x] Round 2 = 🗯 the crew debate (D-114): attitude, vote changes, Moma rules

## Phase 4 — 📝 tasks ([tasks.md](tasks.md))
- [x] Quick-add (`T`, "… by 15:00" = due), task card (same look as sessions), editor panel (2026-11-12)
- [x] One level of subtasks ("steps"): card shows only the next one; every open task appears in the ⚖️ Quorum (D-134; was: only tasks with steps)
- [x] Fields (due, notes); Moma estimates; left-off note on switch; jump targets + your app list (`.data/apps.json`) — S15: you test Outlook / mailto
- [x] Tasks scored by Moma in the same queue; 💧/🧘 reminders (plain timers, only while active)
- [x] 💡 Moma's one suggestion per run (gap / rhythm), [+ Add task] [Nah]; Lazer hand-off flagged for Phase 5
- [x] Nice-to-haves (D-124): natural dates in quick-add (+ live preview), 🔁 recurring tasks, 🐢 drag patterns

## Phase 5 — 👽 Lazer ([lazer.md](lazer.md))
- [x] Host the extension's `claude.exe` directly (stream-json, no SDK); `~/vs-stagent/lazer/` + persona `CLAUDE.md` (2026-11-13)
- [x] Full-page chat: streaming, folded tool calls, permission cards, interrupt (Esc), model/mode
- [x] Single session; 💬 New Chat, 👽 New Lazer (Recycle Bin)
- [x] Hands = `stagent` skill + `stagent.mjs` CLI: queue/item/search, steer + say (rescore), tasks add/edit/step, drafts, lazer-done — run freely; jump/resume/priority/archive/task done ask (Allow card)
- [x] `/skills`, `@item` context (`@fox`, `@passport` → attached block)
- [x] `stagent search` (find "the one where I…"), `stagent resume`
- [x] 👽 Done by Lazer → you review (✓ Got it / ↩ Not yet); "👽 Do it with Lazer" on Moma's suggestions and lazer-kind task targets

## Phase 6 — 📦 tasks wrap sessions ([tasks.md](tasks.md#-tasks-wrap-sessions-phase-6)) — D-135…D-144
- [x] Session field **Task** (one task per session; set / change / clear it on the session — never from the task)
- [x] Task shows its sessions (view + jump only), across workspaces
- [x] Sessions inherit the task's deadline (not its priority); urgency = slack (D-143) → Moma + crew score them with it
- [x] ⚖️ Quorum hierarchy: Moma › crew › tasks › sessions › agents (a session without a task sits at task level)
- [x] Queue: tasks and sessions stay equal items; rows show the link
- [x] Lazer: `stagent session task <session> <task | none>`
- [x] Linked session prompted → task ⏳ doing by itself (D-138) · "+ time in N sessions" (D-139) · 🔗 link suggestions on a shared Jira key or the crew's guess (D-142)

## Phase 7 — coach ([coach.md](coach.md)) — only the ideas you pick
- [x] 🏆 Wins strip, 💟 stacking break tickets, 🧘 break overlay + "while you were away", 🔔 browser alarm (2026-11-14) ([spec](coach.md#phase-7-build-spec--wins--tickets--alarm-d-151d-158), D-151…D-158)
- [x] ~~Voice + spice setting~~ → no setting, max spice always + new crew personas (D-146, D-147)
- [x] 🐠 The Pond: living creatures from your wins + export/import (2026-11-14; 500 creatures = steady 30 fps, ~3% main thread) ([spec](coach.md#-the-pond--build-spec-d-159d-163), D-159…D-163)
- [x] 🎨 **Muse**, 4th crew mind: interest · novelty · challenge (D-171, D-172) + crew trust = mirror + counterweight (D-173) (2026-11-14)
- [x] 🔋 Energy matching (guess + header tap, all four minds nudge) + 📊 Stats tab (best hours · where time goes · wins + 🐉 streak · estimate check · crew per week · breaks · drag; 1 week / 4 weeks / 2 months) (2026-11-14, D-178…D-184)

## Phase 8 — 👋 the introduction ([intro.md](intro.md)) — D-164…D-170, decided, built 2026-11-14 (D-185 moved it before control extras)
- [x] Demo mode (fixed snapshot, real data hidden + untouched) + tour layer (`data-tour` targets, ~8 steps, narrator + agent lines) (2026-11-14)
- [x] 📖 Guide page (one section per agent / place) + `❔` menu (key `?`) (2026-11-14)
- [x] First-start setup checklist + README "Get started in 5 min" (2026-11-14)

## Phase 9 — control extras — built 2026-11-14
- [x] 🦊 Face on tab: a button on the session card puts the animal in front of the VSCode tab name (D-187, 2026-11-14)
- [x] 📨 Send without switching: "📨 Send" on session cards, straight into the session's inbox (D-188, D-189, 2026-11-14)

## Phase 10 — 📦 ready to share (D-197…D-205) — built 2026-11-15
Other people can install it. The only assumptions: Node, Git for Windows, VSCode + the Claude Code extension, hooks from our installer, Claude logged in.
- [x] ⚙ **Settings page** (button next to ❔, opens like 📖 Guide): MCP in Lazer · 🌶 spice · work days + hours (D-197)
- [x] 📁 Your data in `%LOCALAPPDATA%\VS-Stagent\` (+ Lazer's folder); an existing `.data/` and `~/vs-stagent/lazer` move there once (D-198)
- [x] 🔎 `claude.exe` found in more places (VSCode Insiders, `VSCODE_EXTENSIONS`, `claude` on PATH, `VS_STAGENT_CLAUDE_EXE`); Moma uses your user settings for login, hooks off (D-200)
- [x] 🌶 Spice 1–3 setting; prompts describe the setting, not the person (D-201)
- [x] 🕗 Work days (checkboxes) + start/end hour everywhere Mon–Fri 08–18 was fixed (D-202)
- [x] 📅 Dates stay day/month, 24 h; with a year always `dd/MM/yyyy` (D-203)
- [x] 👽 Lazer's persona + skill rewritten from the app on every start (D-204)
- [x] 📖 Wiki scrubbed of work-specific details, ships with the app (D-205)
- [x] ⚙ More settings: 🔔 alarm · 💧 🧘 reminders (defaults now 💧 30 / 🧘 60 min, D-225) · 💟 breaks · 🐢 put-off days · 🌗 pond sun times + ↺ Default (D-206, D-211)
- [x] 🛸 Crew model (Haiku) vs Moma model (Sonnet) + measured 💲 price per round (D-207, D-208)
- [x] 📖 Guide: 🎯 steering explained + where your data lives · 👋 tour shows ⚙ (D-209, D-210)

## Phase 11 — 🎨 themes + 🔗 URLs (D-214…D-222) — built 2026-11-15
Expect breaking changes: every colour becomes a theme token, and every place moves to its own URL. Decided: D-214…D-222.
- [x] 🎨 Colour tokens: the ~130 fixed colours in `styles.css` (+ the ones in code: crew, charts, session tints) become per-theme variables
- [x] 🎨 Themes: 🌑 Dark · ☀️ Light · 🖥 System · 🌸 Pastel pink · 🌌 Dark blue; chosen on ⚙, painted from the first frame
- [x] 🎨 Readable everywhere: text contrast, session colours, 📊 charts, the neumorphic shadows per theme
- [x] 🔗 Router: every tab + Guide + Settings has a path; Back / Forward work; refresh keeps you where you were
- [x] 🔗 Deep links: a selected item, a Guide section, a Settings section
- [x] 🔗 Everything that switches tabs today (keys 1–4, tour, alarm click, Quorum double-click, "Do it with Lazer"…) goes through the router

## Phase 12 — 🏷️ tags + 🕶️ lenses (D-234…D-259, spec: [tags.md](tags.md)) — built 2026-11-16
Separate times and places: night = study, office = work, and nothing personal on screen at the office.
- [x] Data: `state.tags`, `state.lenses`, `state.lens`; `tags` on tasks, sessions, wins; a 🔁 repeat copy keeps them
- [x] One filter point: `lensView()` between `getSnapshot()` and the page (SSE) + Moma; Lazer's API keeps the full snapshot and marks hidden items
- [x] 🛸 Moma: hidden items never in `items` / `running`, kept in `history` / `rhythms` / wins; lens switch → one run if auto is on
- [x] 🏷️ Tag editor (one component): pick or create (name + square); used on the card, in the task editor, on ⚙
- [x] 🏷️ Luggage tags row above the action buttons; from the task = faded + 📦
- [x] ⚙ "🕶️ Lenses" section (`/settings/lenses`): lenses (name, tags, new items get) + tags (rename, recolour, delete everywhere)
- [x] 🕶️ Header chip `🕶️ Office ▾` next to 🔋, key `F`; menu = 🌐 All · lenses · + New lens → ⚙
- [x] Quick-add `#tag` (+ live preview; a new tag = least-used square); no `#tag` → the lens's "new items get"; 💡 Add too
- [x] 👽 `stagent tag <item> +x -y [--square 🟩]` (Undo), `stagent lens <name | all>`, `queue` / `item` / `search` show hidden items with their lens; `@` menu follows the lens
- [x] 👋 Guide section + tour step + tagged demo items; ⌨️ `F` in the keys list
- [x] Nice to have: "Hidden item" instead of the name in the wins strip, Pond hover, Stats

### Phase 12b — 🧮 lens = a boolean expression (D-260…D-270) — built 2026-11-16
A lens becomes `work AND NOT (gym OR personal)`: AND, OR, NOT, brackets. Replaces the ALL rule (D-235).
- [x] shared/tags.ts: parser (NOT > AND > OR, brackets, `&` `|` `!`, any case) + evaluator; empty = true; errors with a position. Stored with tag **ids** (a rename never breaks a lens), shown with names
- [x] `untagged` system tag (D-262): true when an item has no tags (a session: none of its own, none from its task); ⬜ on dark themes, ⬛ on light; reserved names `and` `or` `not` `untagged`
- [x] Lens = name + expression + "new items get"; `lensView()` / `isHidden()` use the evaluator; the old tag-set lenses are dropped once, the lens on → 🌐 All (D-265)
- [x] ⚙ expression box (D-263): tag suggestions as you type, tags in colour, mistake underlined + what's wrong, live "shows 7 of 23 items now"
- [x] ⚙ "new items get": any tags + a warning if a new task would be hidden (D-264); ⏬ and ? help reworded for expressions
- [x] 🕶️ + on a tag row → `gym OR untagged` (D-266)
- [x] Quick-add pill, header menu, Lazer's `tags` / `item` / `queue`: show and explain the expression (D-268)
- [x] 👽 Lazer changes a lens's expression or makes a new lens (no Allow click, reply shows the old expression; delete stays on ⚙, D-269)
- [x] Guide, tour line, demo lenses, wiki/tags.md rewritten for expressions

## Phase 13 — 🧶 stuck + 📚 learning (D-271…D-286, spec: [coach.md](coach.md#-stuck-and-learning-phase-13)) — built 2026-11-16
Being stuck or unsure is why work gets abandoned.
- [x] ⏳ Deadline chip tooltip: time left + 🛸 Moma's start-by (D-271)
- [x] ☑️ "New to me" checkbox (you only) → Moma's estimate gets a learning buffer, shown apart (D-272, D-285)
- [x] 🧶 "Untangle with Lazer" button on every card + Moma's 💡 on a 🐢 task → Lazer tab, `Untangle this @item` prefilled; persona + skill teach Lazer to ask small questions and guide (D-273, D-284)
- [x] 🧠 Blind-spot list = Moma's second memory; `stagent spot…` for Lazer (lookalikes → merge), no Allow click; the crew reads it every run (D-274, D-282, D-283)
- [x] ⚙ list: 🧠 Still learning · 🎓 Nailed it, 10 per page, edit, 🧹 Tidy + one ↩ Undo (D-275)
- [x] 📚 Learning task 💡 (max 1/day, 🔋 medium+, never while something needs you), on/off on ⚙, `✓ practised N×` (D-276)
- [x] 🎓 = 🏆 win + random animal (D-277) · task win = random animal, saved with the win, no specials (D-278)
- [x] 🦆 duck family removed (D-279) · no size from focus time, only the 🐉 grows (D-286)
- [x] 👋 Guide section + tour line + demo data

## Phase 15 — ⛱️ days off + 🤐 shut up + 💤 bedtime + 📍 checkpoint notes + 🎗️ custom reminders (D-296…D-314, D-347…D-355, D-378…D-445, D-454…D-459, D-463, D-465…D-474, D-476…D-482, D-485, D-487…D-489, D-541…D-547, D-550…D-553, D-555, D-563, D-564, D-566) — built 2026-11-20
Specs: ⛱️ 💤 🎗️ [coach.md](coach.md) · 🤐 🛸 [moma.md](moma.md) · 📍 🚧 🔗 [tasks.md](tasks.md) · 📅 🪬 🧱 ⌨️ [ui.md](ui.md) · 👽 commands [lazer.md](lazer.md).

**⛱️ Days off** ([coach.md](coach.md), section ⛱️ Days off)
- [x] Data: days off (full days, today or later + yesterday as grace, no limit)
- [x] 📅 New Calendar tab: register / remove days off there or via 👽 Lazer; 1 day of grace for yesterday: keeps the streak, the 🐉 comes back if it flew off (D-389, D-390, D-477); old days off stay if you change your work days (D-478)
- [x] 🐉 Streak: a day off counts neither way · the Pond's 🐉 streak and 📊 Stats read the days off; days off go into 🐠 Export / Import (D-550)
- [x] 🛸 Slack + start-by skip days off; the crew sees the next 2 weeks
- [x] Due dates + 🔁 repeats ignore days off, ⚠️ on dues that land on one; a floating `⛱️ Day off` chip with a 📅 button (D-391…D-394)
- [x] 📊 ⛱️ marks on every day chart + a 🌙 bedtime card (D-395, D-409) · 👋 Guide + tour line + demo data

**🤐 Shut up** ([moma.md](moma.md#-shut-up-phase-15-d-301d-304--planned))
- [x] Muted minds: no call, no vote, no pick; median / majority over talking minds only (D-301, D-304)
- [x] Can't mute all 4: the last talking mind's 🤐 is greyed out, Lazer refuses too (D-489) · 1 mind left → a one-line rant + ruling (D-399)
- [x] Mid-fight cut (D-398) · the others may roast it once (D-402)
- [x] ⚙ section + ⚖️ Quorum toggle, until unmuted (D-397) · 🎤 `@` autocomplete: the 4 minds, not Moma (D-473); muted ones show 🤐 and can't be picked; typed anyway → the message still goes + one roast line (D-401, D-432, D-458)
- [x] ⚖️ Who you followed: unchanged by mutes (D-403) · 👽 Lazer mutes when asked (D-404) · 👋 Guide + tour line

**💤 Bedtime** ([coach.md](coach.md#-bedtime-reminder-phase-15-d-307d-309--planned))
- [x] ⚙ Reminders: 💤 On / Off · bedtime (22:00) · ☑️ Let running Claude work finish first
- [x] Timer: at bedtime, or once nothing is working, at most 1 h late (D-406)
- [x] A card only, [💤 Going] [🔜 15 more min], 🔜 with the animal-face outline (D-405, D-407, D-482) · one bedtime for 💤 and 🌙 (D-408) · 👋 Guide line

**📍 Checkpoint note** ([tasks.md](tasks.md), section 📍 Checkpoint note)
- [x] Rename "📍 Where did you stop?" → 📍 Checkpoint note; same field, old notes kept (D-426)
- [x] Always visible + editable in place, a few lines, up to 500 chars (D-410, D-412, D-468) · 📝 steps editable in place + collapsible, removed from the editor; collapsed = `2/5 · next: …` + ▸ (D-411, D-425, D-433)
- [x] Switching away: a hint card on top of the Queue [Already noted] [Take me there] [Nah] (D-414, D-434) · sessions get their own note (D-413) · the crew reads it (D-435) · 👽 Lazer writes it · 👋 Guide line

**🎗️ Custom reminders** ([coach.md](coach.md), section 🎗️ Custom reminders)
- [x] Data: text, time, On / Off, Every day / Just once, the ☑️ Claude-work box unticked (D-416) · 🏷️ tags, follows the lens (D-469); one your lens hides still fires, shown as `Hidden reminder 🎗️🙈` (D-551)
- [x] ⚙ Reminders list, separate from 💤 (D-415) · "Just once" turns itself off (D-417) · missed = shown same day (D-418)
- [x] 👽 Lazer: `stagent remind …` add / list / edit / rm, no Allow click + Undo (D-419) · 👋 Guide line

**🛸 Crew + Lazer fixes (Phase 15, first)** — D-347…D-355, D-385…D-388, D-420…D-422, D-435…D-441, D-463, D-465…D-468, D-471, D-476, D-541…D-546, D-553, D-563, D-566
- [x] 👽 Lazer sets "ask Lazer to do it" links (persona + skill + `task opens`, D-347)
- [x] 🔗 Several links per task as chips; `L` cycles, `Enter` opens, highlight saved; the ↗ Open button goes (D-348, D-420, D-436)
- [x] 🛸 Session done-ness: on-topic question = waits on you; unrelated offer = `🏝️ nothing for you`, decided in Moma's recap (D-349, D-441, D-471)
- [x] 🛸 Moma recaps a session whenever a new message arrives (no fight); a fight needs current recaps, then runs any number of times; send `doneness` + `needsFromYou`; notes + 📍 notes up to 500 chars, sent in full, + links (D-435, D-440, D-467, D-468)
- [x] 🚧 Blocker = a step with a 🚧 switch: time, date, task / session, manual; blocks only when it is the next undone step; blocked tasks sit in a 🚧 group at the bottom; quick-add `after …`, Lazer adds / clears (D-385…D-388, D-421, D-422, D-438, D-439)
- [x] 🚧 A session finishes = archived as done, or Moma's recap says `done`; closing VSCode doesn't count (D-542)
- [x] 🚧 Time blockers are always date + time, moved with the due on 🔁 copies · a doing task that gets blocked pauses itself · linked sessions still scored · a deleted blocking task clears the blocker · `after 21:00` = the next 21:00 (D-463, D-465, D-466, D-476, D-485)
- [x] 🛑🚧 Loops refused, not warned: adding a blocker checks every step, done or undone; a loop → `🛑🚧 This makes a loop: A → B → C → A`, not added (D-544)
- [x] 🚧 A 🔁 task can't be a blocker; a task that blocks something can't be made repeating; VS-Stagent says why (D-541) · blocking task archived (not done) → the blocker turns manual, with the daily nudge + a line saying what happened (D-543)
- [x] 🛸 The crew still estimates blocked tasks (out of the ranking); a blocker clearing starts a run at once (D-545)
- [x] 🛸 Strict: never fight on stale data. Moma auto off → no fights (back on → recaps first, the crew waits) · a failed recap → the crew waits · nothing new → already current (D-546) · `N` while auto is off: Moma first makes the missing recaps, then the crew runs (D-563)
- [x] 🌰 "Request recap" button whenever a session's recap isn't current (none yet, or new messages since; D-569): Moma recaps it now, even while auto is off; that's how a session 🚧 blocker clears while she's off (D-566).
- [x] 🛸 Log the last 20 crew / Moma inputs (D-351)
- [x] 🕰️ Audit log per task: only meaningful changes, with times; opening a link / the `L` highlight not recorded; feeds 🪬 Retrox later (D-508) · kept in separate files, a new one each day (not `state.json`); cut after 3 months by default, the cap is a ⚙ setting (D-553)
- [x] 💰 Before building the crew changes: measure one real run, show the price (D-487) · the `L` highlight never starts a run, note / step edits do (D-488)
- [x] 💰 Make D-488 real: today the "task changed" check in `server/moma.ts` (`onSnapshot`) only looks at state, priority, due, ticked steps and 🌱 new to me, so note / 📍 note / step-title / 🚧 edits don't rescore; add them (not the `L` highlight)
- [x] 📝 Notes keep their line breaks: today `clean()` in `server/tasks.ts` turns all whitespace into one space, so multi-line 📍 notes would flatten (D-412)

**📅 Calendar + tabs (Phase 15)** — D-427…D-431, D-456, D-457, D-469, D-470, D-474, D-564
- [x] 📅 Calendar tab, 3rd: a month grid with icon previews per day; days off · deadlines · 🚧 time blockers · 🏆 wins per day (hover = the animals' icons, face icons once Phase 17 lands) (D-427, D-457)
- [x] Tabs: Queue · Quorum · Calendar · Lazer · 🪬 Retrox (placeholder `coming soon`, Phase 18, D-456) · Stats; keys 1–6, no letters (D-443)
- [x] 🧱 Floating stack bottom-right, built now as its own piece: ⛱️ chip · toasts; the 💟 ticket joins in Phase 16 (D-431, D-474)
- [x] 📅 The Calendar follows the 🕶️ lens (D-469)
- [x] Cards (💧 💤 🎗️ 📍 🚧 🤹🏻‍♂️) stay on the Queue; on other tabs the Queue tab shows a count, coloured by the most important card (D-470) · tag each card care (💤 💧 🧘 🎗️) or work (🚧 📍 🤹🏻‍♂️), so the Phase 16 👿 page can show care cards only (D-564)

**🌙 ⏰ 🤹🏻‍♂️ (Phase 15, from the ADHD list)** — D-378, D-380, D-381, D-454, D-455, D-459, D-552
- [x] 🌙 past-bedtime line, with that night's bedtime (D-479) · ⏰ overtime nudge on the NOW card at 1.5× the estimate, min +15 min (D-459, D-480) · 🤹🏻‍♂️ more than N open sessions (⚙, default 5; open = a running process, not archived, D-552): a Queue card, once a day at most (D-481)

**🛸 Quorum graph (Phase 15)** — D-423, D-424, D-442
- [x] A task's steps stack vertically under it (the sideways wheel idea is cancelled)

- [x] 🗃️ Data migration: `Task.target` (one) → a list of links + a saved highlight (touches `validTarget`, `taskApi.open`, `stagent task opens`, `spawnNext`) · `leftOff` cap 300 → 500 chars (D-468), renamed 📍 checkpoint note (old notes kept; old notes over 500 stay as they are, no migration, D-547) · steps gain 🚧 blocker fields (kind, date + time, task / session ref) and `spawnNext` must copy them · a 📍 note on sessions · new state: ⛱️ days off, 🎗️ custom reminders, 🤐 crew mutes, the last-20 crew inputs log (D-351) · a 🕰️ audit log per task, in its own daily files, not `state.json` (D-508, D-553) · 🐠 Export / Import carries ⛱️ days off (D-550) · the 💤 bedtime saved per night, so the 🌙 line + Stats card use that night's (D-479, D-409) · `Recap.doneness` gains `nothing-for-you` (D-471) · `state.trash[].task.target` migrates too, else Undo brings a task back with the old one-link shape · Undo of a deleted blocking task restores the 🚧 blockers it cleared (D-476; today `restoreTasks` only re-links sessions)

**🧹 Small fixes** (D-315…D-318, D-330…D-336, D-358…D-362, D-443…D-445, D-555; not Phase 15 core, can ship any time)
- [x] ❓ Done, Archive and Delete ask "Are you sure?" first (tasks and sessions): Yes = `Shift+Y`, No = `N` or `Esc`; while it's open, `N` means No, not "talk to the crew" (D-555)
- [x] 👽 Lazer page: sent date + time on top of each of your bubbles (D-490)
- [x] 📊 Stats in foldable sections (open / closed remembered): 🕒 Time · 🏆 Wins · 🪞 Mirror (D-570) · 💰 Bills · 🧘 Care; ⏰ Best hours → 🕒; Lazer's + Retrox's bills join 💰 Bills when they exist (D-567, D-568)
- [x] 💲 Moma's soft budget on ⚙, default $0.50, 0 = never nudge (D-315, D-316)
- [x] 👋 Tour "🛸 The score": highlight score (= her priority) + estimate + your priority box (D-317)
- [x] 🙈 `(Hidden item 🙈)`, dimmed + italic, everywhere (D-318; the 🎓 mask too, D-358)
- [x] ⌨️ Keys (as in [ui.md](ui.md) Key fixes): Alt+A / Alt+S / Alt+D · Alt+Del / Alt+X delete · T New task · P Priority · E Edit · R Reply · L cycles the task's links, Enter opens · F Lens · tabs 1–6 + Alt+1–6, no tab letters · key help = only the keys that work now, grouped like the page · J/K ↑↓ cycle (D-330…D-336, D-359, D-360, D-436, D-443…D-445)

## Phase 16 — 🧩 quizzes + facts + 🧘 free-roaming breaks (D-319…D-329, D-337, D-363…D-374, D-446…D-451, D-464, D-475, D-483, D-554, D-564, spec: [quizzes.md](quizzes.md), [coach.md](coach.md)) — built 2026-11-21
- [x] Bank: `.ts` question files in git (D-370), 8 topics (D-364), `status` unverified / verified / stale (D-448, D-369), 📚 sources (D-370), ~50 to start, I draft (D-447) · ships once you verify at least one (I remind you); none verified → 🧩 + 💭 hidden (D-464) · stale check = a short hash of the Guide section (D-483); the build lists stale questions and fails, you flip `status` yourself, the build never rewrites the files (D-554)
- [x] 🧩 Popup: question · choices · ✅/❌ + explanation · 📖 Guide link or 👽 Learn more with Lazer (only the question, D-371)
- [x] 🧘 Break: quizzes in the 💟 ticket, one at a time + Next (D-366, D-373)
- [x] 🐠 Pond: 💭 thinking animal 10–30 s after opening the tab, then every ~2–3 min → click → quiz; a small toggle on the 🐠 Pond tab turns it off, on by default (D-367, D-449)
- [x] 📖 Guide → 🧩 Quiz bank page: paginated + filters (topic tags · ✅ verified only · text search that matches tags too, D-368, D-446), own URL
- [x] "Fact" = the explanation (D-363) · 🤫 secret-word check · 👋 Guide section + tour line
- [x] 🧘 Free-roaming break: no full-screen lock (starts on the 🐠 Pond, D-372) · 💟 floating ticket (joins the 🧱 floating stack, D-373, D-474) · 👿 Queue tab + blank page + random line + 🚑 Emergency! End break early! · a Jump asks "end the break?" first, so does a task link that opens VSCode / an app; the 📅 Calendar is allowed (D-374, D-475)
- [x] 👿 During a break the 👿 page shows the care cards 💤 💧 🧘 🎗️; work cards (🚧 nudge, 📍 hint, 🤹🏻‍♂️) wait until the break ends (D-564)
- [x] 🧘 A break moves you to the Pond at once, a Lazer draft is kept (D-451) · when it ends you stay where you are, the ticket fades into a "back to work" toast (D-450)
- [x] 🗃️ Data migration: none for your data; new quiz bank files (`.ts`, in git)
- [x] 🛸 Lone mind: Moma's ruling may nudge its score ±15 with one line why (D-576)
- [x] 💤 The night ends at the first activity after 3+ quiet hours, or 06:00, whichever first (D-577)

## Phase 17 — 🐾 the Pond refresh (D-338…D-346, D-375…D-377, D-452, D-453, D-460…D-462, D-572, D-574, D-575, D-486, D-548, D-549, D-565, spec: [animals.md](animals.md)) — built 2026-11-21 (some new behaviours simplified, see animals.md)
- [x] Face icon + pond icon per animal (shared list for server + Pond); the app shows the face, the Pond the pond icon; face-half pond code dropped
- [x] 🐾 Refactor: each session saves its animal + colour separately, picked independently; nothing assumes equal counts or list order; a one-time migration keeps old names (D-461, D-462): every session in Claude's chats (live or not) gets its animal + colour saved as it shows today (D-548) · the animal never repeats among live sessions (D-486) · a new session's colour = random among the colours no live session uses, repeats only past 12 (D-549) · old face-icon wins drawn with the pond icon
- [x] 🎨 Tasks get card colours too, like sessions: random among the colours no open task uses, tinting the card, changeable (D-565) · 🟡 phase guessed
- [x] 14 new animals in the Pond + the session animals, 🪼 joins the sessions: 97 animals in all, creepy-crawlies gone (D-452), all in one go (D-453)
- [x] 🪸 coral (sizes, sway, 🐠 hide) · 🦨 skunk spray (D-375) · small insects 20% bigger (D-460) · the rest as in animals.md (D-377)
- [x] 🐠 Pond grows sideways: min width 1000 px for ~100 animals, +500 px per 50 more, wider screens scale as today; off-view creatures (+ a margin) don't move except the 🐉; deep end + far meadow removed; everyone random, roaming the whole width, opens at the left (D-574); bank + water stretch, more pads, a 🌳 every ~2000 px, sky stays put (D-575); 👀 Meet everyone follows (D-572; 🟡 phase guessed)
- [x] Render check on Windows 11 · ui.md animal table updated · 👋 Guide Pond section
- [x] 🗃️ Data migration: session animals: one flat number → the animal + its colour saved separately, for every session in Claude's chats, live or not (D-461, D-548) · a 🪸 coral size field on wins · old face-icon wins drawn with the pond icon · 🐠 Pond Export / Import carries the new fields · a colour field on tasks (D-565)

## Phase 18 — 🪬 Retrox + ♾️ Redox (D-491…D-520, D-525, D-578, D-534…D-540, D-556, D-557, D-559…D-562, spec: [retrox.md](retrox.md)) — ✅ built 2026-11-22 (D-581…D-586)
- [x] 🪬 Retrox tab (replaces the placeholder): chat left, live chart right, full-width button (D-514); each retro its own chat (D-506), past ones read back from Retrox's own chat files; once Claude's cleanup removes one, he only knows he did that item before and starts from scratch (D-537)
- [x] 🪬 Start = a searchable dropdown of done tasks + sessions archived as done; retro'd ones marked ♾️ (D-603), can go again (D-492, D-510, D-511) · a 🔁 series = one row (D-604) · follows the lens: hidden items show as `(Hidden item 🙈)`, can't be picked (D-561) · items whose chats are gone stay, marked ❗ with a hover that explains; Retrox works from the steps + audit log (D-538) · two ❗ cases, each its own hover: work chats gone / old Retrox chat gone (D-562)
- [x] 🪬 Retrox agent like Lazer: own folder + persona; never MCP, no switch (D-536); you pick the model on ⚙, Opus only the default (D-507, D-539); one job; cold; up to 5 numbered questions; "Go ask Lazer" + [👽 Ask Lazer] (D-491, D-495…D-497, D-505, D-512, D-513)
- [x] 🪬 Reads Claude's chat folder without asking (D-535) · may read Redox's files, but the `redox` skill is blocked from running in his chat (D-534)
- [x] 👽 🪬 One ignore-list of our own agents (Lazer + Retrox): VS-Stagent ignores their events, so no recaps, no activity (focus time, energy, wins); their cost still shows in 📊 Stats (D-540) from them (D-556)
- [x] 📥 `stagent retro item <id>`: the item, its 🕰️ audit log, its sessions' chat files (D-493, D-509) · he starts from a trimmed digest (your messages, Claude's final replies, tool names) and opens the full chat only where needed (D-539)
- [x] 💰 Each retro shows its running cost (no measuring first) · 📊 Stats include what 👽 Lazer and 🪬 Retrox cost (D-540)
- [x] 🗺️ Flow chart drawn live from Retrox's syntax v2 + `switch` (D-525), with @dagrejs/dagre (exact version pinned, D-578) + our SVG; agent steps one colour, 🔍 cross-checks their own step (D-498…D-500, D-515)
- [x] ♾️ [✅ Final] → you see the full text of every change (a diff, D-559) → you click Write; VS-Stagent does the write, not Retrox (D-516, D-517, D-535)
- [x] ♾️ Redox skill, global `~/.claude/skills/redox/`, tree index; used by other prompts, runs a flow on approval; writes `notes-<task-id>.md`, never edits the tree; a retro reads only its item's notes (D-501…D-504, D-518…D-520) · anything Retrox finds useful may go in: Redox is you, as a machine (D-560)
- [x] ♾️ Redox asks VS-Stagent which task it's helping with: a `stagent` command "which task is the session in this folder on?"; several live sessions there or no answer → it asks you; try it and see (D-557)
- [x] 🗃️ Data: a "retro'd" mark on items (past retros + their charts come from Retrox's own chat files, D-537); needs the Phase 15 audit log (D-508)
- [x] Built with: 👽 Lazer's cost fixed (Claude's cost is a running total per process, D-581) · Retrox read-only, no Allow cards (D-582) · his persona goes in as an appended system prompt (D-583) · ♾️ `SKILL.md` is VS-Stagent's, Retrox's root index is `index.md` (D-584) · ✅ = retro'd once you click Write (D-585) · a URL opens only a retro that already has a chat (D-586)

## Phase 18b — ♾️ Redox profiles (spec: [retrox.md](retrox.md) "♾️ Redox profiles", D-587…D-599) — ✅ built 2026-11-22 (D-600…D-602)
- [x] ♾️ Redox = a **router** skill; each kind of task = its **own profile skill** `redox-<name>/`, so a session loads only the one it needs
- [x] 🪬 At ✅ Final, Retrox says which profile the item goes into (an existing one or a new one); you can pick another or rename the new one (D-587, D-598) · one retro → one profile (D-588) · rename + merge through Retrox (D-599)
- [x] 🗃️ VS-Stagent remembers each profile's items + their tags; `stagent redox suggest` ranks profiles by tag similarity
- [x] ♾️ The router shows the top 3 with scores, you pick (or any other, or none), it loads that profile (D-590, D-591) · profiles hidden from Claude's skill list (D-589) · notes stay in the router's folder (D-593) · shared facts copied per profile (D-592)
- [x] ♾️ Profiles list on the Retrox tab's start page, delete there (D-594)
- [x] 🪬 Retrox starts with the suggested profile for the item being retro'd and reads only that one

## Phase 19 — ✨ Aura animals (D-521…D-533, D-558, spec: [retrox.md](retrox.md)) — ✅ built 2026-11-22 (D-608…D-611)
- [x] ✨ Creatures of retro'd items (and of sessions whose parent task was retro'd) get aura (D-521)
- [x] ✨ Event: one aura animal glows 20 s (D-612); animals within ~400 px circle it, one random direction for all; other habitats turn on the spot, then stand still; looks normal otherwise, hover `✨ aura` (D-522, D-527…D-530)
- [x] ✨ One at a time, every ~15 min, −5 s per aura animal, min 1 min; timed like the 🐉 fire (Pond time only, ⅔–1⅓ of the average, any aura animal, wherever it is; off-view = the event happens unseen; fire first) (D-523, D-531…D-533, D-573) · the only retro reward (D-526)
- [x] ✨ One aura clock outside the Pond's drawing, saved: resizes, wins, tab switches and reloads don't restart it (D-558)
- [x] 🗃️ Data: an aura mark on Pond creatures (or worked out from retro'd items); 🐠 Export / Import carries it · the saved aura clock (D-558)
- [x] 👋 **After the aura is built** (your note, 2026-11-22): a tour step **🪬 Retrox + its reward**, right after 👽 Lazer. 🟡 The tour runs on demo data, so it gets a **demo retro**: a finished demo task, a short frozen chat (his cold lines, 2–3 numbered questions), a drawn chart, a ♾️ on a retro'd demo item. No real Retrox run, no tokens. The reward: **only that a retro earns the item's animals an aura**, nothing about what an aura does (D-607)
- [x] 🧩 **After the aura is built**: 🛸 VS-Stagent quizzes on Retrox + Redox (🟡 ~8: his one job, choose then ▶ Start, ⏳ / ♾️ / ❗ in the list, what the chart's shapes mean, ✅ Final → diff → Write, profiles + the `/redox` router, 🔁 series rows, what a retro costs), each tied to the Guide's Retrox section; may say a retro earns an aura, never what it does: the glow, the circling, the timing (D-607); 🟡 the build's secret-word check learns those words
- [x] Built with: the aura mark stamped on the win at Write + worked out from retro'd items, carried by 🐠 Export / Import (D-608) · who joins how: habitats, the slow ones, sleepers, fliers (D-609) · the tour shows its own retro and its pond never glows (D-610) · the quiz check bans the words for what an aura does (D-611)

## Phase 20 — 🫧 loose ends · 🌀 spinning · 👻 ghosts · ⛽ usage limits · 🩺 export (D-620…D-649) — ✅ built 2026-11-23 (branch phase-20)
> Nothing hardwired to one machine or one person's tools: ticket / email / calendar checks = your own Claude skill, run by 👽 Lazer (D-620).

**🫧 Loose ends** (the last 10% after "done")
- [x] Check once, when a task is ✓ done or a session is archived (D-622): git (uncommitted, unpushed) + the task's undone 📝 steps (D-623)
- [x] Repos: a session = its workspace + other repos it changed, from file paths in its transcript's tool calls, no AI (misses after a compact are fine; fallback: its own repo only); a task = the same for each of its sessions + its 💻 VSCode links (D-627)
- [x] Queue cards like 💧 🧘, shown once right after the check: one per dirty repo ([Take me there] opens that repo's VSCode workspace · [Ignore Once] · [Ignore Forever]) + one for undone steps ([Take me there] selects the task, never marks anything done) (D-625…D-627)
- [x] Ignore Forever per file (one or a few picked on the card), saved in the data folder, never `.gitignore`; the tooltip says so (D-624, D-646) · nice to have: a UI to un-ignore

**🌀 Spinning session**
- [x] Rule, no AI: the same error / failing tool call 3× in 10 min, or cost climbing with no file changed for 15 min (D-639)
- [x] `🌀 spinning 12 min · 1.2M tokens` chip (tokens, not $: transcripts only hold token counts) on the 2nd line of the card / Running chip + glow, never on the card's first row; no alarm, no move (D-628) · the crew gets `spinning: 12 min` (D-629)

**👻 Ghosts** (interrupts: a marker, no task, no win; one at a time; mainly a stat, D-630, D-631, D-640)
- [x] Header 👻 between 🐠 Pond and the 💟 ticket (check a small screen), key `I`, 👽 Lazer starts / ends one with no Allow click (D-632, D-640)
- [x] Pressing it: 👻 turns sunken + one special reminder card: reason box (old reasons suggested, skippable = "unknown"), a hide-the-reason button, a stop button. Stop from the card or the sunken 👻; both save the box (D-642, D-643)
- [x] A ⏳ doing task pauses, resumes after (D-641)
- [x] 📊 Stats → 🕒 Time: ghosts per day (count + minutes), top reasons (D-644) · 🛸 Moma adds the average ghost minutes per work day (last 2 weeks) to the start-by buffer (D-645)
- [x] Tell the ghost story (D-647, [coach.md](coach.md) 👻 Ghosts): a 📖 Guide section, the 👋 tour line for 👻, and 🧩 quizzes on why it exists

**⛽ Usage limits**
- [x] Spike first: does Claude Code write its usage-limit state anywhere readable? (D-634) → **✅ yes**, S16 (2026-11-23): `rate_limit_event` in every stream-json run, both windows live ([data-sources.md](data-sources.md), S16, D-648)
- [x] 🟡 Read it from every stream-json run (👽 Lazer, 🪬 Retrox, and 🛸 Moma switched from `json` to `stream-json`); `~/.claude.json`'s cache only as a fallback; hidden for API-key users; never a run just to refresh (D-648) · the chip shows its age (`⛽ 44% · 2 h ago`), dimmed after 30 min (D-649)
- [x] If yes: ~~header chip~~ (removed, the header is full: D-650), both limits (5-hour + weekly) in the footer, red near the limit, the crew avoids heavy items near the limit, a warning offering to turn 🛸 Moma off at 90% (5-hour) / 95% (weekly), both ⚙ under 🛸 Moma + her crew (D-635)

**🩺 Doctor / coach export**
- [x] A button on 📊 Stats → one HTML file, never uploaded: patterns only (🕒 best hours, 🪞 Mirror, 🐢 put-offs, breaks, bedtimes), no task titles; pick a range, last 4 weeks by default (D-383, D-636…D-638) · also 👻 ghost totals per day, never their reasons (they name people)


## Phase 21 — 🧨 Danger zone: clear data · ⟲ reset default · 🔌 remove hooks (D-660…D-680) — ✅ built 2026-11-24 (D-681…D-685), not committed
- [x] 🧨 A Danger zone section at the bottom of ⚙ Settings (D-660); every button there asks with a typed phrase, no paste, capitals + extra spaces ignored (D-665, D-680)
- [x] ⟲ A small ⟲ on each ⚙ section (usual yes/no popup, no typing, D-679) + [⟲ Reset default] in the Danger zone: every setting + the 🎨 theme, never tags / lenses; both get an [↩ Undo] toast 8 s (D-661…D-665)
- [x] 🧨 Clear phrase = "Clear selected", or "Clear everything" when all 12 kinds are ticked (D-678)
- [x] 🧨 Clear data: 12 kinds with checkboxes + one button; the popup lists what goes; files to the Recycle Bin; runs stopped first (D-666, D-667, D-670, D-671, D-674). Claude's own chats are never touched (D-38)
- [x] 🧨 Cleared = looks exactly like a fresh install of that part: sessions all come back unarchived; all 12 → the 👋 intro opens (D-668, D-673)
- [x] 🧨 Save-first buttons in the popup: 🐠 Export (wins ticked), 🩺 work-pattern report (stats ticked) (D-669)
- [x] ♾️ Clearing Redox also moves `~/.claude/skills/redox*` to the Recycle Bin (D-672)
- [x] 🔌 [🔌 Remove hooks], phrase "Remove hook"; the ❔ setup checklist reinstalls them (D-675)
- [x] 👽 Lazer can't do any of this (D-676) · 📖 a short Guide section, no tour step, no quizzes (D-677)
- [x] Built with: only the ⚙ page can call it, by its browser headers (D-681) · one Recycle Bin trip per clear (D-682) · the whole state.json copy goes to the bin when all 12 go (D-683) · what each kind keeps (D-684) · review fixes (D-685)

## Phase 22 — 🪬 Retrox + ♾️ Redox polish · 🪵 Lazer logs work · 📋 Lazer templates (D-686…D-737, D-743…D-764) — planned, split in four (D-760); no open questions

A context-free review (2026-11-27) found holes; its fixes are D-743…D-760. Plans adapt as each part is built.

### 22a — 📝 notes · 🧪 checks · 🔢 use counts (spec: [retrox.md](retrox.md) "Phase 22") — built 2026-11-27, not committed; you test it on real data
- [x] 📝 Redox notes = **pending** at Redox level; no nagging; Retrox fine without them (D-686) · cleaned up after a ⚙ setting, 3 months by default (D-687) · `📝 N pending notes` chip + a mark in the picker (D-717) · Retrox reads his item's notes + a list of the others: item + profile + first change line (D-718, D-750)
- [x] 📝 Only the code deletes notes, never Retrox: reader refuses `--- delete: notes-…`, writer stops, persona stops, all in one step (D-719, D-758) · on Write, only the item's notes for the profile being written go (D-749)
- [x] 🔢 Real uses per profile, loaded and go counted apart (D-688), via one combined pre-allowed `stagent` command per load; "go" best effort (D-757) · `used 4× · last 2 days ago` on the profile's row (D-689)
- [x] 🧪 Profile checks in `checks.md`, written by Retrox at ✅ Final (D-690) · a fresh agent answers from the documents' text only: no tools, no user settings, never sees `checks.md` (D-691, D-746) · Retrox labels in a fixed format; a change re-runs them, at most 3 rounds (D-747) · ❌ blocks Write, no override (D-692, D-748) · no checks yet → written from the old document first (D-694)
- [x] 🔀 Fingerprint the profile's files when a retro opens; changed at Write → ⚠️ + [Merge latest] (D-693, D-756)
- [x] 🔎 `retro item` exact id only (D-696) · no forced digest squeeze (D-695)
- [x] Built with: notes are now one file per item + profile, `notes-<id>--<profile>.md`, so a Write can delete exactly one profile's notes (older `notes-<id>.md` still read, profile from their first line) · `stagent redox use <profile>` (on load: counts + says which task + its notes file) and `redox go <profile>`, pre-allowed by the router's and each profile's `allowed-tools` · the router + profile front pages are rewritten on every server start too, so the new instructions land without a Write · the checker = 🛸 Moma's headless runner (no tools, hooks off; your user settings still load, for your login) · new ⚙ section 🪬 Retrox + ♾️ Redox: checker model + notes months · while the checks run, your messages to Retrox wait
- [x] Code review fixes (an independent agent, 2026-11-27): a checker run cut off by a restart no longer locks the retro (it turns into "press ✅ Final again") · ✅ Final after a failed or capped run re-runs the checks even on the same answer · labels are read from any later reply too, in looser formats (`- 1 ✅`, `**3** ❌:`, `4: ✅`, no fence) · the round counter lives on each retro, and checks only start from a ✅ Final (never from a block in ordinary chat) · a profile file may be called `notes-…` · a rename / merge also clears the item's notes under the old name · an older note holding several profiles' runs isn't deleted by one Write · shutdown saves at once (a work-log count isn't lost) · a refused message to Lazer doesn't switch "Working on"
- [ ] 🧪 To check on real data: a ✅ Final → checks run → Retrox labels → Write; a ❌ keeps Write off; `/redox` in a work session runs `redox use` without a permission prompt; 📖 Guide + quizzes not updated yet

### 22b — 📖 profile page · 🗺️ chart link — built 2026-11-27, not committed; you test it on real data
- [x] 📖 View a profile: its own page + link, README + chart (D-697)
- [x] 🗺️ Redox's adapted chart → `stagent flow-link` → a VS-Stagent chart page from the link's `#` part (D-698), showing what changed vs the profile's chart (D-699); nothing saved back (D-751)
- [x] ♾️ A `♾️ <profile>` chip on a task's card when a profile matches strongly; click = copy a starting prompt (D-733)
- [x] Built with: the page is `/redox/<profile>` (no tab of its own; the profile's name in the ♾️ list on the 🪬 Retrox tab links to it) · the command is `stagent redox chart <profile>` with the chart on stdin (a heredoc), or `redox go <profile> --chart -` to count the go too; the server checks the chart parses before it hands out the link, so Claude fixes a broken one at once · the link = `http://127.0.0.1:<port>/redox/<profile>#flow=<deflated, base64url>` · changes are found by step id: 🆕 new (green outline), ✏️ changed (dashed), ➖ left out (a line under the chart) · the router + profile pages tell Claude to keep step ids of kept steps · 🟡 "strong" for the card chip = a tag match of 0.5 or more, on open tasks only · the chip copies `/redox Use the "<profile>" profile for VS-Stagent task <id> "<title>".`
- [ ] 🧪 To check on real data: a heredoc `redox chart …` runs without a permission prompt (the `allowed-tools` prefix rule); the link opens and draws; the chip shows on a well-tagged task; 📖 Guide + quizzes not updated yet
- [x] Tested here without your data: the chart link round-trips (deflate → base64url → the browser's inflate), the change marks come out right (changed / new / left out), a broken chart is refused with its line, and every server module loads on empty folders (no import-order crash)

### 22c — 🪵 Lazer logs work · 📋 templates (spec: [lazer.md](lazer.md) "🪵 Log work + 📋 templates") — built 2026-11-27, not committed; you test it with 22d
- [x] 🪵 "Working on" box at the top of Lazer's chat: you pick, Lazer switches it on a new item mention; the item for reminders + auto log (D-752); empties only on 💬 New Chat (D-763)
- [x] 🪵 Log work when asked, into `@item` or the best fit (D-701) · a reminder in his reply for the "Working on" item (D-722) · [Auto log] checkbox, ticked by default, top of the chat + ⚙, `🪵 logged into …` (D-723, D-725…D-729), at most once per message of yours (D-753)
- [x] 🪵 Into the audit log, one 👽 line per entry, up to ~2,000 characters (D-702, D-755) · time + original request + brief summary incl. fixes and misunderstandings (D-703) · asks where it starts when unclear (D-704) · Undo only for a few seconds, before the line is written (D-754) · shown in a new 🪵 section of the item's expanded card (D-764) · best fit: picks only a clear winner, else top 3 (D-706), from open tasks + live sessions + done not retro'd (D-707) · one item per log (D-708) · no Allow click (D-709) · not activity (D-710) · `retro item` shows it by time, 👽; Retrox ignores off-topic lines or asks (D-711, D-752)
- [x] 📋 Templates: 📋 button by the box, explanation under each name, adds to the box, a search box (D-712, D-759) · built-in + yours + Lazer saves one on request (D-713) · `[blanks]`, Tab to the next (D-714) · built-ins: 🪵 Log work · ➕ Add a task · 🔍 Find the session · ✂️ Split into steps · 🎗️ Remind me · 🧶 Untangle · ⛱️ Day off (D-715)
- [x] 📖 A Guide line + a 🧩 quiz (D-716): two new 📖 Guide sections, 🪵 Lazer's work log + 📋 templates, and ♾️ Redox: checks, notes, profiles (new sections, so no older quiz went stale) · 3 new quizzes (stagent-071…073), **unverified**: verify them
- [x] Built with: Lazer hears `(VS-Stagent: working on … · 🪵 auto log ON/OFF)` at the end of each of your messages (never in your bubble or the chat read back) · the last `@item` you name sets "Working on"; Lazer can set it with `stagent working` · `stagent log <ref> --request "…" "<summary>" [--auto]`, `pool`, `templates`, `template add / rm`, all without an Allow click · the server refuses an auto log that isn't into "Working on", is a 2nd one for the same message, or comes while [Auto log] is unticked · Undo = 10 s, then it's written; a log still waiting when the server stops is written, not lost · each card's 🪵 button (with a count) opens its log · ⚙ gets a 👽 Lazer section · 🧨 clearing logs clears the counts too; clearing Lazer empties "Working on", keeps your templates
- [x] Tested here without your data (temp folders, a made-up queue): @mention sets "Working on", auto log refused twice per message / into another item / when unticked, Undo = never written, a written log lands in the audit log + its count, New Chat empties "Working on", own templates add + delete (15 of 15)
- [ ] 🧪 To check on real data: the [🪵 Working on] menu + [Auto log] at the top of Lazer's chat; Lazer actually logs once per message (persona); the 🪵 button on a card; 📋 pick → first blank selected → Tab

### 22d — 🧰 skills, built by 👽 Lazer — built 2026-11-27, not committed; you test it with 22c
- [x] 🧰 Retrox suggests combining unblocked, related steps into a Claude skill, new or one of yours (D-730, D-744) · you say yes → [👽 Build with Lazer] puts his prompt in Lazer's box; Retrox stays read-only and checks later whether it exists (D-743) · in `~/.claude/skills/<name>/`, never `redox…`, the profile points to it (D-735, D-744) · Retrox never runs it (D-736) · only the pointer goes through ✅ Final (D-737) · a shared library with checks of its own: Retrox writes them into Lazer's prompt, they run at ✅ Final of any profile using the skill (D-745, D-762) · no extra safety step, you check what Lazer wrote (D-761)
- [x] Built with: Retrox ends his message with a ```skill block (`name:`, `new: yes|no`, `---`, the whole prompt for Lazer, incl. "save checks.md next to it"); the page turns it into a 🧰 card with the [👽 Build with Lazer] button (a `redox…` name gets a warning instead) · Retrox now reads your whole skills folder (read-only tools, nothing runs), to see whether the skill exists yet · at ✅ Final, every `/skill` a profile mentions that has a `checks.md` brings its checks along, answered from the skill's own files, shown as `[/name] …`
- [x] 🧰 After testing (2026-11-28): Retrox refused to write the skill prompt on a real retro, even with his new persona loaded (his earlier "no"s in that chat won) → **[👽 Make it a skill] button on each 🧰 frame of his chart**: VS-Stagent writes Lazer's prompt itself from the frame's steps, kinds, 💬 prompts and the item, incl. "save checks.md"; Retrox knows the button and points to it; his ```skill block stays for updates / extra context (D-766) · his "Go ask Lazer" no longer fires on skill questions · 📖 Guide's Redox section says so
- [x] 🗑️ A [✕] button (delete) on an open retro, between the model menu and [🔙] (back to the list): confirm popup, the chat goes to the Recycle Bin; written before → keeps its ♾️ mark + profile (shows ❗ chat gone); never written → gone as if never started (D-767)
- [ ] 🧪 To check on real data: [👽 Make it a skill] on a 🧰 frame → Lazer's box → Lazer builds it → back in the retro he sees it exists · [🗑️ Delete] on a retro

### 22e — 🕰️ History on every card (D-769) — built 2026-11-28, not committed
- [x] A [🕰️ History] button on every task and session card (next to [🪵 Lazer’s work log]; on the big card and in a row’s opened panel): opens the item’s audit log, newest first, in plain words (“☑️ Step ticked: …”, “📅 Due …”, “🚧 … now waits until …”); a task’s list includes its sessions’ lines, each marked with the session’s animal · fetched only when opened, at most 300 lines, scrolls inside · an unknown kind of change still shows, raw · `/api/audit` now returns that merged list (Retrox keeps reading the log his own way)
- [ ] 🧪 To check on real data: open History on a task with steps + a linked session, and on a session

## Phase 23 — 📬 brain dump · 🕯️ day bar · 🥪 sandwich · 🎃 trick of the week · 💘 make it interesting · 🗿 keepsakes · 💬 thank-yous (D-770…D-795) — ✅ built + committed 2026-11-29 (with follow-ups D-817…D-821)
- [x] 📬 **Brain dump** (D-770, D-781, D-782): header button like 👻 → a card with a text area in the 📋 Queue where the 👻 card shows · notes kept as written, read back later · [→ task] per note · [👽 Sort]: Lazer proposes task / 🎗️ reminder / bin per note, you tick
- [x] 🕯️ **Day bar** (D-772, D-783, D-784): thin bar on the header's bottom edge, last bedtime → next bedtime, a "now" mark + marks for work start / end, 🎗️ reminders, ⏰ dues, ⏳ start-by, 🚧 date-time blockers, 💤 bedtime; hover = what + when
- [x] 🥪 **Sandwich** (D-774, D-785): 😖 ugh + 😍 like taps on any item (only you set them) · Moma puts an ugh item between two liked ones (😍 first, else 🎨 Muse's interest guess) · Muse may roast it
- [x] 🎃 **Trick of the week** (D-776, D-786, D-790): Moma picks one known ADHD trick from your 📊 numbers, a 🎃 chip for the week, [Skip] · week's end: helped / no change vs the week before, keep or drop · never the same trick within 8 weeks
- [x] 💘 **Make it interesting** (D-777, D-810): a button on an item, 👽 Lazer reframes it once (story · challenge · why it matters to you); no timers, no scores. A cheap try · uses 🪪 About me
- [x] 🪪 **About me** (D-807…D-815): one optional box on ⚙, max ~3,000 chars · read by 💘, 👽 Lazer (every chat) and 🛸 the crew · Lazer edits it with no Allow click, reply shows the change + [Undo] · 🔮 "Get to know me" template · 🛡️ read as data in a marked block + Lazer writes only what you told him + ⚠️ tripwire on instruction-looking text (D-816)
- [x] 🗿 **Keepsakes** (D-787, D-791…D-793): a new 🗿 every 10 wins · drag it anywhere, land or underwater, it stays · idle sway, turns smoothly to face the cursor · animals visit it now and then (realistic, like the rest of the Pond) · goes in 🐠 Export / Import
- [x] 💬 **Thank-yous** (D-788, D-794, D-795): Pond 💭 bubble = quiz or thank-you, 50 / 50 · Moma writes 3 lines per win when Auto Moma is on, else 3 from a generic bank · nostalgic + funny, never cheesy · same Pond switch as quiz bubbles
- [ ] 🧪 To check on real data: 📬 add + [👽 Sort] + apply · 🪪 save + a Lazer edit + ⚠️ tripwire · 💘 on a card · 🕯️ hover marks ✅ tested · 😖 / 😍 on items + the queue order · 🎃 the fold above the Queue: open / fold + [Skip] · 🗿 drag on land + underwater ✅ tested · 💬 a thank-you bubble
- [x] 🎐 **Nap time** (D-853): header sash + nap card with [⏸️] + the nap list in 🕗 Work days + hours · 📖 Guide section + 1 quiz · tested on a copy of real data (sash, card, pause, add / remove, ✕)

## Phase 24 — 🏅 achievements (D-796…D-870, spec: [achievements.md](achievements.md)) — built 2026-11-30, committed in 1a9aca3 (initial commit, 2026-12-08)
- [x] Badges you win, nothing else: no perks, no unlocks, no effect on anything (D-796)
- [x] 🏅 page + header button next to 🐠 Pond · toast + "new" dot (D-797, D-798)
- [x] Families: name = hint, tiers open after the first win, "different days" counts, ≤ ~3 years, 🤫 one-off secret joke badges (D-800…D-803, D-805)
- [x] Past work counts; badges never lost, in 🐠 Export (D-806)
- [x] 🐠 "new" dot on the Pond button when a creature / 🗿 arrived since your last visit (D-799)
- [x] ⛔ Badge list agreed in [achievements.md](achievements.md) first (D-804; agreed 2026-11-30: D-822…D-852)
- [x] 📣 Event bus + 🏅 module plugged in only in server/index.ts (D-822, D-865) · 🎐 naps judged + 📊 [🎐 Nap time] card (D-859, D-863) · 📖 Guide section · built 2026-11-30
- [ ] 🧪 To check on real data: the first-run toast, a few real badges, the 🐠 dot, the 📊 nap card after a real nap

## Phase 25 — 🪬 Retrox: 🔰 models per step · 🤖 fewer agents · ▶️ live chart · 🌀 loop limit (D-892…D-922) — built 2026-12-02, committed in 1a9aca3 (initial commit, 2026-12-08); you test it on real data
- [x] 🔰 Each 🤖 agent / 🔍 check step gets a model (Haiku · Sonnet · Opus, latest) + an effort level, picked by Retrox from his model guide, changed by asking him; shown on the step box (D-892…D-894, D-905, D-908) · the profile also names its main chat's model: Redox asks once if the session runs another (D-907)
- [x] 🤖 A step starts its own agent only when side by side or fresh; one side-by-side branch that needs the context stays in the main chat, marked by Retrox; the main chat waits at the join bar (D-895…D-898) · a step on another model than the main chat's always runs as its own agent on that model (D-922) · router rule changes at once, profiles catch up at their next retro (D-899)
- [x] ▶️ Sessions report each step (`stagent redox step`); a live chart per run with the Queue's status words incl. "Needs you" and step times; runs listed on the profile page; a "♾️ step 3/8" label on the session card in the Queue and the Quorum; a short run summary goes into 🕰️ History (D-900…D-904) · chart links: stored runs with a short id, pending Q-CD10
- [x] 🌀 Every loop has a limit (default 5), shown on the chart, set in Retrox and adaptable by the running session for that run; at the limit the run stops with "Needs you" (D-906, D-915, D-916)
- [x] 🌀 Each loop says what happens at its limit: 🟢 `go` moves on by itself, 🔴 `ask` (the default) stops for you; Retrox decides per loop, you change it in Retrox or for one run (D-925)
- [x] 🔰 Fable: main chat only, on request; agents blocked; a warning every time it runs · a profile's strongest model shows on its page and in the profiles list (D-912) · one label "🔰 Sonnet · high" (D-913) · 🌟 "fresh" label, in the legend (D-914)
- [x] ▶️ Chart links = stored runs, `/redox/<profile>/run/<id>`, id from the time the chart was fitted, the same id until cleanup; kept for the 🕰️ Audit months; old in-link charts still open, marked in the code as a zombie feature (D-917…D-920)
- [x] ♾️ Profile list: the use count + strongest model as labels with Retrox's blue-ish left border (D-921)
- [x] Nice to have, built: cheaper models suggested when ⛽ weekly usage is at or past your weekly warning line in ⚙ Settings, for that run only (D-909)
- [x] Cost per run in **tokens** (D-923 replaces the $ of D-910): on the run page, the runs list, the History line, and "≈ N tokens a run" on the profile
- [x] Built with: `web/flow.ts` reads the new options (`model` / `effort` / `fresh` / `main` / `max`, `model …` at the top) and works out each step's own-agent flag, so the chart, the page and the session agree · `server/redoxRuns.ts` stores runs in `redox-runs/<id>.json` in your data folder, id = `YYYYMMDD-HHMMSS-xx` · `stagent redox chart <profile> [--run <id>]` prints the run id, the link and the plan (main chat model, own agents with model + effort, loop limits, Fable / ⛽ notes) · `redox go <profile> --run <id>` · `redox step <run> <step> [now|done|needs-you] [--also]` (a new "now" closes the step before unless `--also`; back into a done step = the next 🌀 round) · `redox end <run> [done|stopped] [why]` · a run whose Claude session ended is stopped by itself · Retrox gets `model-guide.md` copied next to his persona on every start
- [ ] 🧪 To check on real data: a retro → Retrox's chart shows 🔰 labels, a main branch, 🌀 on loops · ✅ Final → Write → the profile list shows the use + 🔰 labels · a real session runs the profile: link → go → the chart goes live, the card shows "♾️ step n/m" in the Queue and the Quorum → end → a line in the task's 🕰️ History · a step on another model than the session's runs as its own agent, plain steps don't

## Phase 26 — 🎮 games (D-873…D-876, D-880…D-891, D-926…D-954, spec: [games.md](games.md)) — built 2026-12-03…04, committed d7a4ef9 (2026-12-04)
### 26a — 🪙 coins + the 🎮 page + 🧱 Brick Breaker (built)
- [x] A finished 📝 task or 🎓 nailed topic gives a 🪙 coin instead of a random animal (the win is logged with `coin: true`, no animal yet); old wins unchanged (D-873, D-880, D-889, D-890)
- [x] 🪙 coins pile up, no limit (D-887); the win toast says "🪙 +1 coin", the 📅 Calendar shows 🪙 for a win still waiting for its animal
- [x] [🎮 Game] button next to the 💟 button, only with a coin → the 🎮 page, `/game` (D-884); play any time (D-885)
- [x] The server rolls 5 normal animals per game and keeps the game in memory only: quit / leave / F5 = nothing spent (D-881, D-883); only the page may start or claim a game (👽 Lazer can't)
- [x] A game spends the oldest coin, and only when you reach an animal; that animal becomes the item's (D-940, D-943); a retro'd item's ✨ aura comes along by itself, and the 🎮 page says so first (D-941, D-944); 🪬 Retrox's "earns an aura" note names "the animal its coin wins"
- [x] 🧱 Brick Breaker: 5 animals, 6 rows of bricks (the top 2 take 2 hits and show a crack), paddle by mouse or ← →, a dropped ball comes back a random way, the first animal touched is yours (D-930, D-945)
- [x] 🏅 a 🎮 Games section on the badges page, 🧱 Brick Breaker family 1 / 10 / 30 / 100 wins; a coin's animal counts for "kinds" like any other (D-891, D-946)
- [x] 💟 the break reward halved: default 1 min per 10, and your saved ratio doubled once on the first start (D-886, D-947)
- [x] 🚩 `freeCoins` in shared/features.ts: unlimited coins, wins logged as "🚩 Test coin" with `fake: true`, no badges (D-942, D-948) · since Phase 28: nothing saved at all (D-1054)
- [x] 📖 Guide: new 🎮 Games section; Pond, coach and blind-spot lines + the tour say "coin" now; 3 + 1 quizzes changed → unverified (stagent-003, 007, 034, 041)
- [ ] 🧪 To check on real data: finish a task → 🪙 toast + [🎮 Game] button → play → the animal in the Pond with the task's name · ⚙ break ratio shows 10 (was 5) · a retro'd task's coin → the ✨ line on the 🎮 page
### 26b — 🧠 Memory Pairs + 🌧️ Rain Catcher (built)
- [x] 🧠 last pair left wins; a wrong pair swaps 2 face-down cards (D-931, D-950)
- [x] 🌧️ eggs of 6 animals, a basket, the first to 50 caught (D-937, D-951)
- [x] 🐺 **Hunting Wolves** (D-965…D-968, D-973, D-974, D-976, D-977): you + a bot wolf hunt 15 sheep (5 animals × 3), a loose flock in a fenced paddock; the last sheep left is yours; only the bot slows after a meal
- [x] 🎱 **Billiard Pool** (D-969, D-970): 10 balls (5 × 2), wider pockets, a full aim guide; the last ball potted is yours; a potted white comes back at random
- [x] 🥤 **Cups Tracker** (renamed, D-980) (D-971, D-975, D-976, D-978): 6 cups, 9 kinds of shuffle moves + a shaking decoy cup, 20+ moves a round and faster each round; the first animal found 3 times is yours
- [x] 🎮 a score row under 🐺 🎱 🥤 (D-972) · 🎮 a tour step + proofread Guide (2026-12-04) · 🤫 🦥 Lazy Wolf (D-979) + 🍖 ✌️ 🔒 🕵️ (D-981) secrets
- [x] 🏅 a win-count family each (D-891, D-954; 🐺 🎱 🥤 too, D-964)
### 26c — 🫧 Bubble Shooter + 🗿 Stone on ice (built)
- [x] 🫧 misses stick, no new rows, below the line drops away (D-932, D-935, D-952)
- [x] ~~🗿 seen from above; stone 2 cracks, 🐬 bumps a random block from below for 1, 10 breaks it (draft), nothing refreezes; breaks at 18 for now (D-933, D-938, D-953)~~ reworked:
- [x] 🧊 **Ice Slinger** (D-955…D-957): a slingshot shoots stones in a real arc up to an icy mountain; 5 rows of 3 blocks, the animal at the back of each; 3 / 4 hits, farther away, set into a cliff (D-958); no 🐬; physics in web/games/sling.ts (no drawing, so a test can fly stones through it)
- [x] 🎯 aim lines show only the first stretch near the launcher: 🧊 dots, 🫧 a short line (D-956)
- [x] 🧱 wall to wall, no side lanes (D-959) · 🌧️ 🪨 rocks: −2 for the leader, −3 at random (D-960) · names in Title Case (D-961) · 🤫 13 game secrets (D-962, D-963, D-979, D-981)
- [x] 🏅 a win-count family each (D-891, D-954)
- [x] Each game in its own file (web/games/*.tsx), shared bits in web/games/kit.ts; the 🎮 page lists all 8 (D-964); 📖 Guide has each game's rules
- [ ] 🧪 To check by playing: each game's length (1–3 min) and feel; 🌧️ how often the 🪨 rocks fall; 🫧 the row count, and whether the short aim line is enough
- Every game passes the test: something to clear first, a miss only shuffles (no game over), you can aim for the animal you want (D-926…D-929); nothing reused from the 🐠 Pond (D-888)

## Phase 27 — ✴️ Claw Dash, the one hard game (D-982…D-1029, spec: [games.md](games.md)) — built 2026-12-05, rebuilt friendly 2026-12-06 (100 bot-proven chunks incl. mid-air orb chains, black orbs, green / blue orbs, upside-down platforms and spread-out blue / green / mixed chains, buffer clicks, 5 ways up, chunk themes, a checkpoint every 10%), committed in 1a9aca3 (initial commit, 2026-12-08); you play-test it

- [x] An auto-running cube on 5 stacked floors (one per animal), starting on the middle one; leave a floor's top / bottom edge and you're on the next (D-988, D-996)
- [x] Orbs (yellow, pink, red, black, blue, green), pads (yellow, pink, red, blue), gravity portals (yellow, blue, green); no slopes (D-988)
- [x] Tap = jump, hold = jump on every landing; one speed; ~90 s to the halls; safe halls lock your floor (D-986, D-987, D-989)
- [x] A crash: back 20% of the course, same floor; no time limit, quit any time (D-985, D-997)
- [x] One floor in view, smooth slide between floors, a side column of the 5 floors + animals, a colour theme per floor (D-990)
- [x] Progress bar + % at the top, halls' line marked (D-998)
- [x] Up to 50 hand-made chunks; a new course each game from proven joints only (D-984, D-994, D-995)
- [x] 🧪 Test mode switch: unproven chunks / joints, least-proven first; your clean passes go to a repo data file of their own; a coverage panel under the game with the chunk ids (D-992, D-993)
- [x] 🧪 Test mode: Numpad 0 = report a problem: pause, type a note; the chunk + the joint before it are marked reported and skipped until fixed (D-999, D-1000)
- [x] 26 chunks to start (17 with a way up); a solver of mine checked each can be stayed on and dropped from, and the way up works where there is one (not a proof: only your clean passes count)
- [ ] 🧪 You: play in test mode (clawTest in features.ts) until enough joints are proven; Numpad 0 for anything wrong

## Phase 28 — 🐾 Paw Swap + 🐙 Awaken Kraken (D-1035…D-1055, spec: [games.md](games.md) "Phase 28") — built + committed b73c04c (2026-12-09)
- [x] 🐾 Paw Swap (D-1036…D-1043) · page card + 🏅 family + 🤫 3 secrets + 📖 Guide rules
- [x] 🐙 Awaken Kraken (D-1045…D-1053) · page card + 🏅 family + 🤫 2 secrets + 📖 Guide rules
- [x] ✴️ Claw Dash stays last in the list (D-1055) · 🚩 test coins save nothing (D-1054) · tour line + 2 quizzes (stagent-094, 095, **unverified**: verify them)
- [x] Tested here without your data: a bot played each game 3 times in headless Edge to a win (Paw ~1–2 min of random swaps, Kraken ~35–45 s of random shots), each win reported once, no errors; all 4 in-game secret events fire; screenshots checked (board, falling tiles, ink ring, dark score row)
- [ ] 🧪 To check by playing: Paw Swap's length with real aiming (30 tiles), the Kraken's drift and spin speed, how big the ink ring feels
- 🐍 Garden Snake dropped (D-1044)

## Phase 29 — 📱 devices: notifications on your phone (D-1064…D-1090, spec: [devices.md](devices.md)) — ✅ built + committed (29f: 558deb9)
- Your phone, through Tailscale (home wifi or not), gets a notification when something needs you and you're away from the PC; a small phone page with 5 actions
- A new device always needs your OK on the PC · built in 5 steps, each tested before the next (D-1090)
- [x] **29a** the notifier + away check (D-1082, D-1084): one PowerShell helper reads idle / locked every 10 s; away = 3 min idle or locked; a catch-up of what happened since you left; 🔔 alarm timing from ⚙ · 37 automated checks + a live run; you saw "📱 🦀 Crab finished" on this PC (🚩 notifyTest, now off) · committed 208e63f (2026-12-09)
- [x] **29b** the phone's door + pairing (D-1080, D-1083): `tailscale serve` gives an https address only your devices reach; through it only the phone page + pairing answer, everything else is a 404 · ⚙ 📱 Devices: a heads-up, 5 setup steps ticked like 🔧 Prerequisites, the QR, your devices with [Remove] · 📱 header button = a QR panel · the PC's [✅ Approve] [Deny] box · 66 automated checks · **you paired a real phone on 2026-12-09** · committed b820a94 (2026-12-10)
- [x] **29c** the phone app + Web Push (built 2026-12-10, committed 2026-12-17): installable (manifest, our own 🛸 icon), a service worker that shows each push, one per item, and closes what no longer waits; Web Push on `node:crypto` (no package; RFC 8291's example matches byte for byte); [Send a test] on the phone (now 🩺 Test connection, D-1107) · until you switch notifications on in the phone app, nothing buzzes
  - No tab needs to stay open. Android: the browser can be closed; iPhone: only the home-screen app gets notifications (Safari → Share → Add to Home Screen), not a Safari tab · a one-time "Allow notifications" tap
- [x] **29d** the phone page (built 2026-12-10, committed 2026-12-17): Waiting for you [👁️ Seen] · Doing now [⏸ Pause] · 💟 Break · 👻 Ghost · 📬 Brain dump · Up next (top 5); [👁️ Seen] on a session's notification (Android); live while open; phone actions keep Moma going (D-1089) · 66 automated checks + the service worker in a real Edge
- [x] 📱 Phone page: a **Sessions** section, every open session + its state (D-1104, 2026-12-10, committed 2026-12-17)
- [x] 📱 The phone never loses the PC quietly (D-1106, 2026-12-10, committed 2026-12-17): a ping-checked live line that reopens itself, a calmer warning that says how old the view is, notification buttons that retry, pushes that retry, the away check restarted when it hangs, battery tips for Android · 🧪 checked: the line, a frozen line, a PC that is down, the retries
- [x] 🩺 [Send a test] → [🩺 Test connection]: phone → PC · live updates · PC → phone, each ✓ / ✗ with what to check (D-1107, 2026-12-11, committed 2026-12-17) · 🧪 checked in Edge: all good, a push that's late, the PC down
- [x] **29e** ⛽ Capped (built 2026-12-10, committed 2026-12-17): a session stopped by the usage limit says **⛽ Capped · resets 3:45pm**; **[▶ Auto continue]** types `continue` ~1 min after the reset unless it went on by itself (Claude's own goes first), again if capped again, up to 3 in a row; past the reset **[▶ Continue]**; tab closed → 💬 Prefill; one phone notification with **[▶ Auto cont]** + a ⛽ section on the phone page · new StopFailure hook: **[Update]** in ❔ 🔧 Prerequisites · 80 automated checks · spec [limits.md](limits.md), D-1092…D-1103
  - [ ] 🧪 You: [Update] the hooks, restart your Claude sessions, and tell me what happens at your next real limit
- [x] **29f** 📖 Guide / 👋 Tour + quizzes (built 2026-12-17, committed 558deb9): Guide sections ⛽ Capped sessions + 📱 Your phone, a 📱 Tour step (19 now), 7 quizzes (stagent-096…102, unverified) (D-1109) · fixes: the Guide and stagent-042 said the 🔔 alarm makes a sound (it is a silent notification) · INSTALL lists 6 hooks · the 🔔 Allow alarm button drops its text when the header is narrow · no 🔧 Prerequisites tick: a phone is optional (D-1091) · 🧪 checked in Edge: all 21 [▶ Show me] buttons open the right step
  - [ ] 🧪 You: verify the 19 unverified quizzes (stagent-014, 016, 023, 029, 037, 042, 057, 060, 072, 073, 094…102; most were only reworded when the Guide was proofread, 2026-12-17)
- [x] 🧪 You, on your phone (2026-12-17: "test ngon rồi"): [🔔 Turn on notifications] → [🩺 Test connection] → Win+L while a session runs → the buzz · [👁️ Seen] from the notification · the 5 actions (devices.md "Your test") · and: did [📱 Turn on] work by itself on this PC, or need the Enable link / an admin terminal?

## 💬 Lazer + Retrox chats (D-1111, 2026-12-18) — ✅ built + committed (ef17532)
- [x] 🔗 A local file a chat names opens in VSCode at its line (a folder in Explorer); web links in a new tab
- [x] 📎 Attach pictures + files: the [📎] button, Ctrl+V a screenshot, drop on the box; they show under your message, also after a restart
- [x] ❓ A multiple-choice question gets a card with buttons ([✏️ Other], [Skip]), not Allow / Deny; Retrox can ask them too
- [x] 🧪 Checked on a test server with real Lazer + Retrox (Haiku) in headless Edge: a pasted picture was seen ("red"), every card answered by a click reached them, two questions in one card worked, history after a restart keeps the files; link parsing checked with paths that don't exist (nothing opened)
- [ ] 🧪 You: click a file link in Lazer's chat (it opens VSCode), attach a real file

## 🩹 Sturdier (D-1112…D-1116, 2026-12-19) — ✅ built + committed (6b1e2af)
- [x] 💾 `state.json` can't be half-written any more; hourly copies, and it goes back to one by itself
- [x] 🩹 The server starts again after a crash; stop / restart saves first and never kills a stranger's pid
- [x] 🖥️ ⚙ Start with Windows (off until you tick it); its exact command was run by hand on a test port
- [x] 🧪 `npm test`
- [ ] 🧪 You: tick ⚙ → 🖥️ Start with Windows, sign out and in: does the page open, with no window flashing up?

## Phase 30 — 📱 the phone app does more (D-1118…D-1139, spec: [phone.md](phone.md)) — 30a + 30b built 2026-12-20 + committed (fadab04) · 30c built 2026-12-20 + committed (3130f14) · 30d built 2026-12-20, 30e 2026-12-21, committed
- [x] Spike: Allow / Deny + choice questions from outside, through the `PermissionRequest` hook (2026-12-20, 5 of 5)
- [x] 30a 3 tabs (Queue · Misc, Lazer's comes with 30d) + tasks: add, start, pause, done + Undo, tick a step; tests in `tests/phone.test.ts`. Adding a task tried on the phone ✅
- [x] 30b the fingerprint on opening the app, the per-phone switch, a session's page (recap / reply), answering; 🩺 Test connection on top of Misc. Tried on the phone: first setup, an answer into a real session, the 15 min ✅
- [x] 30c Allow / Deny + choice questions (hook `PermissionRequest`). Tried with the real VSCode: Deny, Allow and a choice question work, the dialog closes by itself ✅. Not tried yet: answering on the PC first
- [x] 30d 👽 Lazer, with his whole chat history, his Allow and question cards, ⏹, 🪵 undo. Tested with a stand-in Lazer, not yet with the real one
- [ ] 🧪 You: restart VS-Stagent, then talk to the real Lazer from the phone
- [x] 30e 📖 Guide: new part 📲 The phone app, 📱 Your phone is now only about the buzz and connecting; 4 new quizzes (unverified), one line in the tour; proofread 2026-12-21 (2 rounds)
- [ ] 🧪 You: read 📲 The phone app in the Guide, verify its 4 quizzes

## Phase 31 — 👋 less silent: don't forget the app exists (D-1140…D-1145, spec: [ui.md](ui.md#-less-silent-the-icon-and-the-hello-phase-31-d-1140d-1145--as-built)) — built 2026-12-21
- [x] Spike: a tray icon + a clickable notification from PowerShell, no new package: about 66 MB, goes when the server stops or crashes
- [x] 31a the icon next to the clock: click, right-click menu, dot
- [x] 31b the daily hello
- [x] 31c ⚙ switches, tests (`tests/tray.test.ts`), 📖 Guide + 2 quizzes (unverified)
- [ ] 🧪 You: tick ⚙ → 🖥️ Start with Windows, drag the icon out of the ^, sign out and in: icon there, one hello, a click opens the page

## Phase 32 — 🌽 Corn Maze + 🔥 Challenger's Zone (D-1148…D-1150, spec: [games.md](games.md) "Phase 32") — built 2026-12-22
- [x] 🌽 the game, its card, 🏅 Path Finder, 📖 Guide rules, 1 quiz (unverified), `tests/maze.test.ts`
- [x] 🔥 Challenger's Zone with ✴️ Claw Dash
- [x] A bot played it to a win in a headless Edge (clicks, then keys): the coin went, the right animal arrived
- [ ] 🧪 You: play it: too long, too short, too dark?

## Phase 33 — 📱 the phone app, round 2: see files + be trusted — built 2026-12-25 (D-1152…D-1172)
- [x] 33a 🤝 checked with a real Claude: a yes on its question card counts as yours ([phone.md](phone.md#being-trusted-33a-33b))
- [x] 33b 🤝 the line in your phone messages that sends Claude to its question card. Tried from the real phone, 2026-12-25: the card came, the tap counted
- [x] 33c 📄 the door for files on the server: only the sessions' project folders + 👽 Lazer's, secrets shut, links that lead out of the folder refused, the switch's new words ([phone.md](phone.md#the-door-for-files-33c))
- [x] 💬 see what you sent from the phone, and whether Claude read it (D-1165…D-1168). Your test: send one while Claude is working, watch ⏳ turn into ✓
- [x] 33d 📄 the viewer: code, markdown, images · tap a file name in a reply, changed files
- [x] 33e 📄 video, music, PDF (sent piece by piece) · CSV as a table, HTML with its scripts off · folders + find by name
- [x] 33f 📄 the diff, asking about lines · 📖 Guide (its own part, 📄 Files on the phone) + 3 quizzes (110–112, unverified)
- [ ] 🧪 You: on the real phone, open a file from a reply, zoom a picture, play a video, ask about a line

## Phase 34 — 🧩 a VS Code extension: switch sessions without the page (D-1173…D-1181, spec: [vscode-extension.md](vscode-extension.md)) — built 2026-12-25, tried by the user in the real VS Code ✅
- [x] 34a 🔬 the unsure parts in a real VS Code: tried by the user 2026-12-25, works ✅
- [x] 34b the extension + the Queue in the side bar, in one window and across windows
- [x] 34c the page as a tab inside VS Code · the page's own jump goes through the extension
- [x] 34d ⚙ → 🧩 VS Code: install, update, remove · `tests/vscode.test.ts` (pretend windows) · 📖 Guide part + 2 quizzes (113, 114, unverified)
- [x] 🧪 You: restart VS-Stagent, ⚙ → 🧩 VS Code → Install, then the four checks in [vscode-extension.md](vscode-extension.md#try-it-34a)

## Phase 35 — ⏰ messages for later, ⛽ capped fixed, usage on the phone (D-1185…D-1192, spec: [limits.md](limits.md#messages-for-later-phase-35)) — built 2026-12-27
- [x] ⏰ [Send later] on the PC and the phone, at the reset or any time (`server/scheduled.ts`, `tests/scheduled.test.ts`)
- [x] ⛽ capped stays when a background job or agent ends before the reset
- [x] ⛽ the limits in the phone's Misc tab, fresh on a tap; the same by a click on the PC's footer
- [x] 👽 Lazer on the phone: you see that he heard you
- [x] 📖 Guide part "Messages for later" + 2 quizzes (115, 116) and a new 066 (all unverified)
- [ ] 🧪 You: at your next real limit, does ⛽ stay on the card, and does a message for the reset go in by itself?

## Phase 36 — 📱 the phone follows Claude live (D-1195…D-1201, spec: [phone.md](phone.md#live-phase-36)) — built 2027-01-01
- [x] "✅ Claude handled it" on what you sent
- [x] 💬 Claude's messages live while it works (`server/phoneTalk.ts`)
- [x] 📄 a message box under every file page, with your draft
- [x] 🩹 Claude's short notes between two steps show live too (D-1200)
- [x] ❓ open questions stay on the phone over a restart (`scripts/ask-phone.mjs`, D-1201)
- [ ] 🧪 You: [Update] in ❔ 🔧 Prerequisites, reopen your sessions
- [ ] 🧪 You: send a longer job from the sofa and watch it; then write about a file without leaving it
