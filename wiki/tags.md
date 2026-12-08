# 🏷️ Tags + 🕶️ Lenses (Phase 12 + 12b)

> **TL;DR** Tasks and sessions carry tags. A 🕶️ lens is a rule over tags, like `work AND NOT (gym OR personal)`: an item shows when its tags make the rule true (12b).
> Hidden items vanish from the page and the crew's scoring. 👽 Lazer, 🏆 wins, 🐠 Pond and 📊 Stats still see everything.
> Why: night = study, office = work, and nothing personal on screen at the office. Decisions D-234…D-270. **Built 2026-11-16** (12b: rules instead of tag sets, same day).

## Rules

| Rule | |
|---|---|
| Tag | name + colour square 🟪 🟫 🟥 🟦 🟨 🟧 🟩, shown `🟦 study`; same colour allowed twice (D-249) |
| On what | 📝 tasks and 🦊 sessions, any number. Steps follow their task, agents their session (D-253) |
| From the task | a linked session counts its task's tags too, **for the filter only**; shown apart (faded + 📦) (D-236) |
| Lens | name + a **rule** + "new items get …". Built-in 🌐 All = no filter. Made on ⚙, or by 👽 Lazer when you ask (D-241, D-269) |
| Shows if | lens = 🌐 All, or its rule is true for the item's tags (own + task's). Empty rule = true. Untagged items are judged like any other (D-260…D-262; replaces D-235, D-240) |
| One lens | for the whole app, every browser tab; switched by hand only (D-242, D-253) |

Example: task A `🟦 X`, session B `🟩 Y`, B linked to A → B shows `🟩 Y` + faded `🟦 X 📦`, and the rule sees B as {X, Y}: `Y` shows B, `NOT X` hides it, `X AND Y` shows it.

## 🧮 Rules (12b, D-260…D-263, D-267)
| | |
|---|---|
| Words | a tag name (= "has this tag"), `untagged` (= no tags at all), `AND` `OR` `NOT`, `( )`. Any case. `&` `\|` `!` (and `&&` `\|\|`) work too and are shown back as words |
| Order | NOT first, then AND, then OR: `work OR study AND NOT gym` = `work OR (study AND (NOT gym))` |
| Empty | always true = shows everything |
| ⬜ `untagged` | a system tag: not in the tag list, can't go on an item; a session with no own tags but a tagged task is **not** untagged. Square ⬜ on dark themes, ⬛ on light (D-262) |
| Reserved | no tag may be called `and`, `or`, `not`, `untagged`; no lens may be called `all` / `none` (that's 🌐 All) |
| Stored | as a tree with tag **ids** (shared/tags.ts `Expr`), so renaming a tag never breaks a rule. A deleted tag stays in the rule as `⚠️deleted` (false for every item); the ⚙ box asks you to take it out |
| Old lenses | the tag-set lenses from before 12b were dropped once at start; the lens that was on went back to 🌐 All (D-265) |

Code: `parseExpr` / `printExpr` / `matches` / `wantedTags` in shared/tags.ts (one parser for the server, the page and the ⚙ box).

## What a hidden item does (D-239, D-252)
- Gone: Queue (all lists), `/` search, ⚖️ Quorum, a task's session list, Lazer's `@` menu (D-254); a link to it opens nothing.
- Quiet: no tab-title count, favicon dot, taskbar flash, 🔔 alarm, even when it needs you.
- Not scored: never in the crew's `items` / `running`, no recap, no fight, no 💡 / 🔗 about it; its changes don't wake Moma.
- Still remembered: ledger time; the crew's `history`, `rhythms`, wins keep it with its title (D-245).
- Switching lens → one crew run, only if 🛸 auto is on (D-252). Note: items *leaving* don't trigger a run today (D-119), so the switch triggers it explicitly.

## Who sees everything
| | |
|---|---|
| 👽 Lazer | `queue`, `item`, `search` include hidden items, with why: `HIDDEN … 🕶️ Night = work AND NOT gym, and it has #gym` (D-244, D-268) |
| 🏆 🐠 📊 | wins strip, Pond, Stats count and draw everything; a hidden item's name shows as "Hidden item" (D-246; a win remembers the tags it had, so it stays masked after the item is gone). 🐠 Export keeps the real names (D-259) |
| 🎯 steering notes | ignore the lens (D-247) |

## Getting tags on (D-243, D-255)
- Card / task editor: the **tag picker** (`TagPicker` in web/Tags.tsx, one component, also used on ⚙ for "new items get"): pick a tag, or type a new name → click a square (Enter = the least-used one, ringed).
- A session that is working right now is only a chip in the Running strip (no card): tag it once it stops, or ask 👽 Lazer.
- Quick-add: `#study` in the title (like `by 15:00`). `#` + a letter only, so "issue #123" stays text. A pill under the box shows what it will get (`🏷️ 🟪 study · 🟥 gym (new)`) and warns in yellow if the lens on now would hide it.
- No `#tag` in a new task or 💡 Add → the lens's "new items get …". Any tags; ⚙ warns when a new task with them wouldn't match the rule (D-264, replaces D-258). The quick-add pill warns too.
- 👽 Lazer: `stagent tag <item> +study -work` (`=a,b` sets exactly, `none` clears, `--square 🟩` for a new tag), no Allow click. Undo = the reply prints the old tags and the exact command that puts them back. A new tag gets the square Lazer finds fitting (D-256). `stagent tags` lists tags + lenses with their rules; `stagent lens <name | all>` switches (D-257); `stagent lens set <name> "<rule>" [--new a,b]` makes a lens or changes its rule, no Allow click, the reply shows the old rule + the undo command; deleting stays on ⚙ (D-269).
- New tag via quick-add → the least-used square (D-256).
- Not: folder rules, crew suggestions.

## Look (D-248, D-250)
- **Luggage tags** (pointed end + hole), tinted with the tag's square. Own = solid, from the task = faded + 📦.
- One row **at the bottom of the card, above the action buttons**: NOW card always, other rows when opened. Never inline in the title row.
- Header (right, next to 🔋): `🕶️ Office ▾`. Key `F` opens it. Menu: 🌐 All, your lenses (each with its rule), "+ New lens" → `/settings/lenses`.
- ⚙ 🕶️ Lenses + tags: each lens field on its own line with a **?** (longer help on hover). **The rule box** (`ExprBox`): the input's text is see-through over a painted copy (tags in their colour, AND/OR/NOT in accent, a wavy line under a mistake); suggests tags + `untagged` as you type (Tab / Enter), no red while you're still typing a name that has a match; live line "shows 7 of 23 open items now" (counted on the server, hidden items included, `op: preview`) or what's wrong; saves on Enter / leaving the box, Esc puts the saved rule back. **⏬** copies the tags the rule asks for (not the NOT ones) into "New items get"; a warning shows when a new task there would be hidden. The tag list is one grid (chip · name · colour · 🕶️ + · 🗑). **🕶️ +** makes a lens with the tag's name and the rule `gym OR untagged` ("New items get" left empty, D-266); greyed when a lens with that name exists. Tag names: max 30 characters (`TAG_MAX`).

## Data (as built)
```ts
state.tags:   Record<id, { name: string; square: '🟪'|'🟫'|'🟥'|'🟦'|'🟨'|'🟧'|'🟩' }>
state.lenses: Record<id, { name: string; expr: Expr | null; newItemsGet: string[] }>   // Expr = a tree with tag ids (12b)
state.lens?:  string                      // active lens id; none = 🌐 All
Task.tags?: string[] · SessionMeta.tags?: string[]
Win.tags?:  string[]                      // the item's tags when it was won → "Hidden item" even after the item is gone
```
**One filter point** (server/lens.ts): the server builds the full snapshot (`getSnapshot`) as before; `lensView()` drops hidden sessions + tasks (+ 🔗 ideas about them, masks win names) before it goes to the page (SSE, `/api/sessions`) and to the crew (`initMoma` `snapshot`). Moma's `history` uses the full one (`full`). Lazer's API, `/api/stats` and `/api/pond` read the full one and mask names. The 🔔 alarm, tab title and taskbar flash are page-side → follow the lens for free. A lens switch sets `lensPending` in moma.ts → the next snapshot starts one run in 3 s (auto on only).

API: `POST /api/tags` (`create` · `edit` · `delete` · `set` ids on an item · `change` names: add / remove / set, for Lazer) · `POST /api/lens` (`switch` by id or name · `save` {id?, name?, expr text?, newItemsGet?} · `preview` {expr} → shown / total or the error · `set` by name, for Lazer · `delete`) · `GET /api/lazer/tags`. Page: web/Tags.tsx (`TagChip`, `TagRow`, `TagPicker`, `SquarePicker`, `LensChip`, `LensSettings`), shared/tags.ts (the ALL rule, `#tag` parsing, least-used square).
