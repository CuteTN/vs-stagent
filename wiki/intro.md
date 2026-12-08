# 👋 The introduction (Phase 8)

> **TL;DR** A 2-minute guided tour over fake demo data, a 📖 guide page for looking things up, a `❔` button
> to replay any of it, and a first-start setup checklist so friends can install it. D-164…D-170.

## Built (2026-11-14)

| Piece | Where |
|-------|-------|
| Demo world + the switch | `web/demo.ts` (`demo.set(true)` during a tour). App swaps snapshot + Lazer in ONE place; `post()` in `web/bits.tsx` blocks every write (except the "I'm here" heartbeat) and toasts "🎭 Demo: nothing changed"; `getJson()` serves the demo pond + stats |
| Tour layer | `web/Tour.tsx` (SVG mask spotlight, follows targets every frame, ← → Enter Esc) + `web/tour-steps.ts` (14 steps) |
| Guide | `web/Guide.tsx` (static sections, "▶ Show me" replays that tour step), opened from ❔ as its own page |
| ❔ menu + setup | `web/Help.tsx`; server `server/setup.ts`: `GET /api/setup`, `POST /api/setup/hooks` (runs install-hooks.mjs), `POST /api/setup/login` (one tiny haiku run; Moma's own successful runs already count), `POST /api/intro/seen` (`state.introAt`) |
| `data-tour` targets | `queue`, `now` (the Now card), `quorum`, `lazer`, `wins`, `bank`, `help`, `settings` (the ⚙ button), `pond` (the Pond tab), `pond-btn` (its header button), `lens` (the 🕶️ chip), `steer` (the 🎯 bar), `energy` (the 🔋 chip), `untangle` (the 🧶 button on the Now card: `ActionButton.tour`), `stats` (the 📊 tab) |
| Friends' defaults | `apps.json` (in your data folder) starts empty (an existing file is never touched) |

The 🔔 alarm, tab title and taskbar flash keep reading your real sessions during the tour.

## Parts

| Part | What it does |
|------|--------------|
| **Tour** | Page dims, a spotlight moves over the real UI, one bubble per step, Next / Back / Skip. 14 steps, ~2½ min (D-167, D-287, D-294) |
| **Demo mode** | Any tour swaps the page to a fixed demo snapshot. Real data hidden, untouched, back when the tour ends (D-166) |
| **📖 Guide page** | Everyone and everything explained, read at your own pace. One section per agent / place (deep links) |
| **`❔` menu** | Header button + key `?`: ▶ Full tour · one line per agent/place · 📖 Open guide (D-168) |
| **Setup checklist** | First start only: ✓ / ✗ per requirement, with fix buttons where possible (D-170) |
| **README** | "Get started in 5 min" for friends |

## Who talks (D-165)
Each step: **narrator** says what it is in plain words, then **the agent itself** adds one line in its own voice.
All lines written in advance (no login, no Claude calls). Max spice for everyone (D-169).

```
🛸 Moma — She scores every session and task 0–100 and picks what you do next.
  🛸 "I rank your chaos so you don't have to. You're welcome, and you're late."
```

## The tour — 14 steps (as built: lines in `web/tour-steps.ts`; 🤖 agents, 🎯🔋 and 🧶 added on your feedback)

| # | Spotlight on | Narrator explains |
|---|--------------|-------------------|
| 1 | The whole Queue | Every Claude session (🐸🦊 animals) and your 📝 tasks in one list, sorted for you |
| 2 | 🕶️ lens chip + the Now card's 🏷️ tags | Tags and lenses filter the list down to what fits right now (D-288) |
| 3 | 🐸 Frog card (needs-you) | A session waiting for your click; one click jumps to the exact VSCode tab |
| 4 | 🛸 score badge | Moma scores 0–100 and estimates time, so you never have to |
| 5 | ⚖️ Quorum | 🔥 Blaze · 🌊 Drift · ☯️ Sage · 🎨 Muse vote and argue; 🎤 you can join the fight |
| 6 | 🤖 🦊 Fox + its agents (Quorum) | Every running session with the agents it started (and theirs), live: lines flow while they work |
| 7 | 🎯 steering bar + 🔋 energy chip | Two dials that nudge how Moma ranks: a note in plain words, and your energy (guessed, or tap it) (D-287) |
| 8 | 📝 Passport task | Tasks with one next step; sessions can belong to a task; 🌱 = new to you; hover ⏰ for time left + start-by |
| 9 | 🧶 Untangle on the Now card + ⚙ | Stuck? Lazer asks small questions, gives one tiny step; your 🧠 blind spots live in ⚙ Settings (D-287) |
| 10 | 👽 Lazer tab | Your one chat session: side questions + manages the list for you |
| 11 | 🏆 strip + 💟 bank | Finish things → wins + break minutes; the 🔔 alarm catches forgotten clicks |
| 12 | 🐠 The whole Pond + its header button | Every win lives in the pond forever (D-226) |
| 13 | 📊 The Stats tab | Best hours, where time goes, wins, task estimates vs reality, breaks, put-offs (D-294) |
| 14 | ⚙ + ❔ (on the Settings page) | ⚙ = your settings (D-210). Replay anything from ❔ (D-226) |

## Demo snapshot (D-166)
One fixed JSON in the page bundle, shaped exactly like the real API data, so the normal views render it with no special cases:
🐸 Frog `needs-you` · 🦊 Fox working with 2 agents · 📝 Passport task with steps + a linked session · a 3-line crew fight ·
2 wins + `💟 15 min` bank · a pond with ~10 creatures.
- Clicks that would change data (archive, jump, done, Take break…) show a "demo" toast and do nothing.
- Moma and the 🔔 alarm keep running on your real data in the background.

## Keeping the feature code clean (D-164)
- Tour = its own layer (`web/Tour.tsx` + `web/tour-steps.ts`). Steps find targets via `data-tour="…"` attributes on existing elements.
- Demo = one switch where the page loads its data (`real | demo`). No `if (demo)` inside feature components; write actions check the switch in one place.
- Guide page = static content, separate file.
- Adding a feature later = add one `data-tour` attribute + one guide section (+ a tour step if it's core).

## Setup checklist (D-170)

| Check | ✓ when | Fix |
|-------|--------|-----|
| Node | server is running (it is, if you see the page) | — |
| Claude extension | `claude.exe` found in the VSCode extensions folder | link to install |
| Hooks | installed in `~/.claude/settings.json` | [Install] runs `scripts/install-hooks.mjs` |
| Moma can log in | a test headless run succeeds | "open Claude in VSCode and log in once" |

The original author's personal defaults (Outlook/Teams in `apps.json`, Jira-key habits) don't ship as defaults; everyone starts with an empty app list.
