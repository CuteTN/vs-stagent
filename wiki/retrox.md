# 🪬 Retrox + ♾️ Redox (Phase 18, built) · ✨ Aura animals (Phase 19) — planning

> **TL;DR** 🪬 Retrox is a cold, hyper-focused agent with **one job**: a retro of a task or session that is **already done**, together with you. He studies how you really did it, interviews you in short questions, and draws the ideal flow live on a chart. When you press ✅ Final, he writes what he learned into ♾️ **Redox**, a global Claude skill that your other sessions use the next time a similar task comes up. The reward: ✨ aura animals in the Pond (Phase 19).
> Decided: D-491…D-540, D-553, D-556…D-562. Layout library: @dagrejs/dagre, exact version pinned (D-578). The tab is planned as a placeholder in Phase 15 (key `5`, D-429, D-456).

## 🪬 Who he is

| | |
|---|---|
| Job | **only** a retro of an ALREADY DONE task / session (D-491). He never does tasks and never plans future ones |
| The one question | "If this guy had **only this task**, locked in a prison cell with AI tokens, fully hyperfocused, what would he do?" (D-497) |
| Time | delays don't count; only 🚧 blockers do (D-497) |
| Tone | cold, no emotions, no excuses. He's ADHD too, in hyperfocus mode (D-495, D-496) |
| Off-topic | "Go ask Lazer." · "I feel tired that day" → "I don't do the talkie. Lazer does." + a **[👽 Ask Lazer]** button that moves your message into Lazer's box (D-496, D-513) |
| Questions | short and precise, **up to 5 per message, numbered** (D-495, D-512) |
| Under the hood | like 👽 Lazer: Claude in his own folder `%LOCALAPPDATA%\VS-Stagent\retrox\`, his own persona file, reads with tools (D-505) |
| MCP | **never**, and no switch: Lazer's ⚙ MCP switch doesn't apply to him (D-536) |
| Reads | Claude's chat folder **without asking** (D-535) · ♾️ Redox's files (he's the author), but the `redox` skill is **blocked from running** in his chat (D-534) |
| Model | **you pick**, a ⚙ choice like Lazer's; Opus is only the default (D-507, D-539) |
| Cost | each retro shows its **running cost** (no measuring first); 📊 Stats include what Lazer and Retrox cost (D-540) |
| Our own agents | 👽 Lazer + 🪬 Retrox are on **one ignore-list of our own agents**: VS-Stagent ignores their events, so no recaps, no activity (focus time, energy, wins); their cost still shows in 📊 Stats (D-540) from them (D-556) |

## 🔁 A retro, start to end

1. **Pick the item** (D-492, D-510): the first message is a **searchable dropdown**: done tasks + sessions archived as done (the 🏆 wins) the queue still keeps. It **follows the lens**: an item your lens hides shows as `(Hidden item 🙈)` and can't be picked (D-561). Already retro'd ones are marked ♾️ (not ✅: next to a done task that reads as "done") and can be picked again; Retrox knows and may ask why (D-511). A 🔁 repeating task's done copies are **one row** (🔁 ×N, newest first; ▸ opens the older ones, D-604). A retro started but never written shows ⏳, and its button says **⏳ Continue retro** (D-605). Clicking a row only chooses it; **▶ Start retro** (or Enter, or a double-click) starts it, since a retro costs tokens (D-606). Items whose chats are gone **stay in the dropdown, marked ❗**, with a hover that explains; Retrox then works from the steps + audit log (D-538). Both cases get ❗, each with its own hover (D-562):
   - work chats gone → "The work chats are gone. Retrox works from the steps + audit log."
   - old retro chat gone → "Old Retrox chat is gone, he will have to re-input the context."
2. **He studies it** (D-493, D-509): `stagent retro item <id>` gives him the item, its 🕰️ audit log and its sessions' chat files. He starts from a **trimmed digest** (your messages, Claude's final replies, tool names) and opens the full chat only where he needs to (D-539). Plus the Redox notes for that item (D-520).
3. **He drafts the real flow** (D-494): the steps this kind of task really needs, marking 🤖 steps an agent can do faster · 🔍 steps to cross-check with a context-free agent · 💬 better prompts · 🎬 runs of steps worth building into a workflow.
4. **He interviews you** until every detail is covered (D-495). The chart updates live (D-499).
5. **[✅ Final]** (D-516) → you see the **full text of every change** he'll make in Redox (a diff, D-559) → you click **Write** (D-517). The write is done by **VS-Stagent**, not by him (D-535).

Each retro is **its own chat**, tied to its item (D-506). Past retros are **read back from Retrox's own chat files**, like Lazer's history. When Claude's cleanup removes one (~1 month, fine), Retrox only knows he did that item before and starts from scratch (D-537).

**Page:** chat on the left, live chart on the right; a button makes the chart full width (D-514).

## 🕰️ The audit log (starts in Phase 15, D-508)

Retrox needs "what you did when". Today a step has no "ticked at" time and nothing logs changes, so the log starts early: by Phase 18 there's real history.

| Recorded (with the time) | Not recorded |
|---|---|
| state changes · steps added / ticked / unticked / renamed / removed · 🚧 blockers set / cleared · notes + 📍 notes edited · due · priority · tags · links added / removed | opening a link · moving the `L` highlight · anything that only looks (scrolling, tabs, hovers) |

🟡 Note edits are logged once you stop typing (not per key), as "edited" + the new text.

**Where it's kept** (D-553): in **separate files, a new file each day**, not in `state.json`. Lines older than **3 months** are cut by default; the cap is a ⚙ setting. 🟡 A deleted task's lines stay until the cap cuts them (no rewriting old day files).

## 🗺️ The flow chart (D-498…D-500, D-515)

- Not a list: steps can run **in parallel**, branch on a **condition**, or **loop**.
- **VS-Stagent draws it** with a fixed theme. Retrox only knows the syntax and writes it in his messages; the page draws the latest one live.
- **Colour:** every step an agent can do alone (no human input, no blocker) gets the **same colour**. A cross-review agent is its own step, drawn before the next real step.
- **Layout:** a graph-layout library places the boxes and arrows; we draw them with our own SVG (D-515). Which library: @dagrejs/dagre, exact version pinned (D-578).

Syntax v2 (Python-like blocks, one step per line; D-525):

````
```flow
title "Update a page on my website"

you read "Read the ticket + screenshots"
parallel:
    agent find "Find the page's component + its tests"
    wait qa "QA environment is free"
check sure "Context-free agent: right component?"
workflow "🎬 Change + look":
    loop until "Looks right?":
        agent edit "Make the change"   prompt "Change only that component; keep the theme tokens"
        you look "Open it in the browser"
if "Visual change?":
    call screenshots
elif "Text only?":
    agent spell "Spell-check the new text"
else:
    agent test "Run the unit tests"
switch "Where does it ship?":
    case "Website":
        agent deploy "Deploy the website"
    case "App":
        you store "Submit to the store"
    default:
        wait boss "Boss says where"
if "The ticket was wrong?":
    jump read

def screenshots:
    agent shot "Before / after screenshots"
    check diff "Context-free agent: compare them"
```
````

| Piece | Meaning | Drawn as |
|---|---|---|
| `you` | a step that needs you | plain step |
| `agent` | an agent does it alone | **agent colour** |
| `check` | a context-free agent cross-checks the step before | agent colour + 🔍 |
| `wait` | a 🚧 blocker | 🚧 colour |
| `prompt "…"` | a better prompt for that step | 💬 on the step, full text on hover |
| `model haiku` · `sonnet` · `opus` + `effort low` … `max` | 🔰 an agent / check step's model + effort; never Fable on a step (Phase 25, D-892, D-908, D-912) | a [🔰 Sonnet · high] label |
| `fresh` | 🌟 the step's agent starts with no context (Phase 25, D-914) | a [🌟 fresh] label |
| `model opus effort high` at the top | 🔰 the main chat's model; Fable only here (Phase 25, D-907, D-912) | the profile's [🔰] label (strongest model) |
| (worked out, not written) | 🤖 own agent = check, fresh, side branch, or another model than the main chat's (Phase 25, D-895, D-922) | an [own agent] label |
| `if` / `elif` / `else` | a condition | diamond, labelled arrows |
| `switch "…":` + `case "…":` / `default:` | one question, more than 2 ways (D-525) | diamond, one labelled arrow per case |
| `loop until "…":` | repeat the block until it's true | a back arrow |
| `loop until "…" max 3 go:` / `… ask:` | 🌀 at most 3 rounds; 5 without `max`, `max none` = no limit; at the limit `go` 🟢 moves on by itself, `ask` 🔴 (or neither) stops for you (Phase 25, D-906, D-916, D-925) | "no · 🌀🟢 3" / "no · 🌀🔴 3" on the back arrow, with a tooltip |
| `parallel:` | each line (or `branch:` block) runs side by side; the next step waits for all | fork + join |
| `branch main:` (or `main` on a one-step branch) | that branch stays in the main chat; the others run as agents; the main chat waits for all (Phase 25, D-895…D-897) | a [main chat] label on its steps |
| `workflow "…":` | a run of steps worth a 🎬 workflow | a box around them |
| `def name:` + `call name` | a reusable subflow; `call` comes **back** after it | a ⤵ box, click to open |
| `jump id` | go to a step and carry on from there (doesn't come back); last resort | a dashed arrow |

🟡 A syntax error → the last good chart stays, with a small ⚠️.

## ♾️ Redox (D-501…D-504, D-518…D-520)

| | |
|---|---|
| What | a **Claude skill** named `redox`: Retrox's documentation (D-502) |
| What goes in | **anything Retrox finds useful**: Redox is you, as a machine; that's why Retrox exists (D-560) |
| Where | **global from the start**: `~/.claude/skills/redox/`. No local copy, no per-repo branches; its content never goes into this repo (D-518) |
| Shape | a **tree-structured index**, never one big file. Retrox invents the branches from the patterns in your tasks (D-502) |
| Who uses it | **any other prompt**, never Retrox (D-503) |
| What it does | spots a task like one already retro'd, suggests the tuned workflow, and can **run it** once you approve, or with small changes (D-503) |
| Which task | Redox asks VS-Stagent with a `stagent` command: "which task is the session in this folder on?" Several live sessions in that folder, or no answer → it asks you. Try it and see (D-557) |
| Changes on the way | Redox never edits its tree: it writes `notes-<task-id>.md` (D-519). 🟡 A session with no parent task uses its session id |
| Who tidies | only Retrox, and only when things are settled. A retro reads **only the notes of the item being retro'd** (D-504, D-520) |

Example tree (Retrox picks the names himself):

```
~/.claude/skills/redox/
  SKILL.md                 ← VS-Stagent's: how to use Redox, `which`, notes (rewritten on every Write, D-584)
  stagent.mjs              ← VS-Stagent's: `which` = "which task is the session in this folder on?" (D-557)
  index.md                 ← Retrox's root index: kinds of task → where to look
  ui-update/
    README.md              ← when this applies + the flow chart
    my-website.md          ← where the code is, how to run + test it
  data-fix/
    README.md
  notes-t-8f3a.md          ← what Redox changed while running a flow on that task
```

🟡 Running a flow = inside the session you're in: Redox shows the chart, you say go (or adjust it), it runs the agent steps as subagents and stops at your steps and 🚧 blockers.

## ♾️ Redox profiles (Phase 18b) — built 2026-11-22

> **TL;DR** One Redox gets noisy: a UI fix and a data fix share nothing. So ♾️ Redox becomes a **router**, and each kind of task gets its **own profile, a Claude skill of its own**. A session loads the router (small) and then **one** profile. Like 🏷 tags + 🕶️ lenses in spirit (sort the work), but its **own system**: profiles don't use tags or lens rules. Tags only help **suggest** a profile. Decided: D-587…D-599. Built **before Phase 18 is committed**, before the first real Write (D-596).

| | |
|---|---|
| Router | `~/.claude/skills/redox/`: `SKILL.md` (VS-Stagent's), `stagent.mjs`, `index.md` = the list of profiles (name + one line on when it applies), **written by VS-Stagent** from its own list, so a rename / merge / delete never leaves it stale (D-600). No flows in it. `stagent redox suggest <id>` = the ranking |
| Profile | `~/.claude/skills/redox-<name>/`: a skill of its own; the `redox-` prefix sorts them together and can't clash with your other skills (D-597). `SKILL.md` = frontmatter VS-Stagent writes from the name + one line Retrox gives, then "read `README.md`"; Retrox's tree below it (`README.md` = when it applies + the chart, more files as needed) |
| Seen by Claude? | **only through the router** (D-589): `disable-model-invocation: true`, so a profile's description isn't in every session; you reach profiles with `/redox` (🟡 check the frontmatter flag on the real CLI during build) |
| Who makes profiles | **Retrox proposes one at ✅ Final**: an existing profile or a new one (name + one line). Before Write you can **pick another existing profile** or **rename the new one** (D-587, D-598) |
| Items per profile | **one retro → one profile** (D-588) |
| Membership | kept by VS-Stagent (`state.redox.profiles`): each item retro'd into a profile + **its tags when you clicked Write** (a later tag change or a deleted item doesn't move it) |
| Suggest | `stagent redox suggest [task]`: compares the task's tags with each profile's items' tags (🟡 cosine on tag counts, tags in every profile count less; tune during build). **Always the top 3 with scores; you pick one, "none", or any other profile** (D-590, D-591) |
| No tags / app not running | the router falls back to `index.md`: Claude matches the task against each profile's one line (D-590) |
| Notes | `notes-<task-id>.md` in the **router's folder**, so Retrox always finds them whichever profile ran (D-593); each note names the profile it ran |
| Shared facts | **copied into each profile**: every profile stands alone; Retrox updates the copy in the profile he's writing (D-592) |
| Retrox | `retro item` also prints the suggested profile; he reads `index.md` + that profile, and may open another if it fits better (D-595) |
| In the app | a **♾️ Profiles list** on the Retrox tab's start page: name, one line, its items; delete a profile there (confirm popup). **Rename + merge go through Retrox** in a retro, shown in the diff like any change (D-594, D-599) |

```
~/.claude/skills/
  redox/                     ← the router (always the same small skill)
    SKILL.md                 ← VS-Stagent's: which task? → suggest → you confirm → load that profile
    stagent.mjs              ← `which`, `suggest`
    index.md                 ← VS-Stagent's: one line per profile (D-600)
    notes-t-8f3a.md          ← what Redox changed while running a profile's flow on that task (D-593)
  redox-ui-update/
    SKILL.md                 ← frontmatter (VS-Stagent's) + "read README.md"
    README.md                ← when it applies + the flow chart
    my-website.md
  redox-data-fix/
    SKILL.md
    README.md
```

A session goes: Redox wakes up → `stagent which` → `stagent redox suggest t-8f3a` → "**ui-update** (0.82)? or data-fix (0.31)" → you confirm → it loads `redox-ui-update` → shows the chart → you say go.

**Picking the profile at ✅ Final** (D-598): above the diff, `♾️ Profile: [ui-update ▾]` with Retrox's pick first.
- **Rename a new profile**: edit the name; only the folder name changes, no new turn.
- **Pick another existing profile**: Retrox's files were written for his pick, so VS-Stagent sends him `✅ Final → <profile>` and he answers again for that profile (one more turn, its cost shows as usual). The diff then shows that profile's changes.

**Rename + merge** (D-599): Retrox does them in his ✅ Final answer, with two more lines in the ````redox block: `--- rename: <old> -> <new>` and `--- merge: <from> -> <into>` (he writes the merged files into `<into>`; VS-Stagent moves the items and deletes `<from>`). You see them in the diff before Write. No separate page.

**Built with** (D-600…D-602): VS-Stagent writes `index.md` · a `rename` / `merge` line always ends in the block's own profile (his files are relative to it) · `--- delete: notes-<id>.md` = a note in the router's folder · the hidden-profile flag tested on the real CLI. Code: `server/retrox.ts` (Redox part), `retrox-home/redox-SKILL.md` (router), `retrox-home/redox-profile-SKILL.md` (a profile's front page).

Changes to Phase 18: D-502 (one tree) → one tree **per profile**; D-584's `index.md` becomes the profile list; D-519's notes move to the router's folder. D-518 (global only), D-519 (notes, never edit the tree) and D-560 (anything useful goes in) stay.

## 🎬 Phase 22 — planned in four parts, 22a–22d (D-686…D-700, D-717…D-737, D-743…D-764)

> **TL;DR** Retrox only writes down a flow that is already clean. Phase 22 makes what he writes safer and easier to see: 🧪 checks before Write, 🔢 use counts, 📖 a page per profile, and a 🗺️ link that shows Redox's chart for the task at hand.

| | |
|---|---|
| 📝 Pending notes | Redox's notes are a **changes cache** at Redox level (the router's folder), marked pending. No nagging to fold them in; Retrox must do fine without them. Cleaned up without merging after a ⚙ setting, 3 months by default (D-686, D-687). Shown as one `📝 N pending notes` chip on the ♾️ Profiles list + a mark on each item in the picker that has one (D-717). Retrox reads the item's own notes in full + a short list of the others (item + profile + first change line), opening one only if it helps (D-718, D-750). **Retrox never deletes a note**: only the code does. On Write it deletes the item's notes for the profile being written; the rest go by age. The block reader refuses a delete line, and his persona stops asking him to delete (D-719, D-749, D-758) |
| 🔢 Uses | each profile counts **loaded** and **go** apart, whether you or the router loaded it; its front page reports the use with **one combined, pre-allowed** `stagent` command per load; "go" is best effort. Shown on the profile's row: `used 4× · last 2 days ago` (D-688, D-689, D-757) |
| 🧪 Checks | the profile's `checks.md`: questions + expected answers, written by Retrox at ✅ Final. A fresh agent (⚙ model, Haiku by default) gets only the new documents' text + the questions: no tools, no user settings, never `checks.md` itself. Retrox labels ✅ same · ✏️ changed on purpose (why) · ❌ broken, in a fixed format the page reads; if he changes anything, the checks run again, at most 3 rounds. **❌ blocks Write**, no override. A profile with no checks gets them from its old document first (D-690…D-692, D-694, D-746…D-748) |
| 🔀 Merge latest | VS-Stagent fingerprints the profile's files when the retro opens; changed by Write time → ⚠️ banner + [Merge latest]: he re-reads, answers again, the checks run again (D-693, D-756) |
| 📖 View a profile | its own page + link: README + the chart drawn from its flow block (D-697) |
| 🗺️ Chart link | a loaded profile suggests a chart fitted to the task at hand; `stagent flow-link` packs it into the part of a link after `#` (never reaches the server); the page draws it + what changed vs the profile's chart (D-698, D-699). Nothing is saved back to a note (D-751) |
| Small | `retro item` takes an exact id only (D-696) · no forced squeeze of the digest (D-695) · 👽 Lazer's 🪵 work logs show up in the audit log (D-711, [lazer.md](lazer.md)) |
| ♻️ Reuse | Retrox may suggest combining steps that nothing blocks and that belong together into a **Claude skill**, new or one of yours (never named `redox…`); you say yes → [👽 Build with Lazer] puts his ready prompt in Lazer's box, and **Retrox stays read-only**; later in the chat he checks whether it exists and adjusts his chart. Skills go in `~/.claude/skills/<name>/`, are shared across profiles with checks of their own, and only the profile's pointer goes through ✅ Final (D-730, D-735…D-737, D-743…D-745). A skill's checks: Retrox writes them into Lazer's prompt, Lazer saves them in the skill's folder, they run at ✅ Final of any profile using it (D-762). No extra safety step: you check what Lazer wrote, as with any skill (D-761) · a better prompt is just advice, no template button (D-759) · a `♾️ <profile>` chip on a matching task's card (D-733) · facts stay copied per profile (D-732) |
| ❌ Not doing | series retros, time gaps, tool-failure counts, an overall digest limit, chart change highlights, a "not retro'd yet" filter, chart history, real vs ideal (D-700) |

## 🔧 How it's built (Phase 18, D-581…D-586)

| Piece | Where | Note |
|---|---|---|
| The chat | `server/retrox.ts` | the extension's `claude.exe` over stream-json, like 👽 Lazer; one chat per retro, only the one on screen runs |
| What he may do | same | `--tools Read Grep Glob Bash`, Bash only for `stagent retro`, `--add-dir` Claude's chat folder + Redox, `--setting-sources project,local` (no user skills), `--strict-mcp-config`. No Allow cards: Claude refuses the rest (D-582) |
| Persona | `retrox-home/persona.md` | appended to the system prompt on every start / resume (D-583) |
| `stagent retro item <id>` | `scripts/stagent.mjs` → `/api/retrox/item` | item + audit log + per chat: path + digest (your messages, tools, Claude's last words before your next one; 40k chars max) + this item's notes |
| The list | `/api/retrox/picks` | done tasks, session wins, sessions archived as done; lens-masked; ♾️ / ❗ flags |
| Chart | `web/flow.ts` (parse + dagre) · `web/Flow.tsx` (draw) | the newest ```flow block that parses; a broken one keeps the last good one + ⚠️ |
| ✅ Final → Write | `/api/retrox/changes`, `/api/retrox/write` | he answers with one ````redox block (full text per file, `--- file:` / `--- delete:`); the page shows the diff; Write checks the answer didn't change since you looked, writes `.md` files inside Redox only |
| Cost | `state.retrox.retros[id].cost` + 📊 Bills | per retro on the tab; per day in Stats with 👽 Lazer's (D-540, D-581) |
| Chats | `~/.claude/projects/<Retrox's folder>/` | read back like Lazer's; gone (Claude's cleanup) → a new chat that only knows "you did this before" (D-537) |

## ✨ Aura animals (Phase 19, D-521…D-523, D-526…D-533, D-558) — built 2026-11-22 (D-608…D-611)

> **TL;DR** The reward for a retro. Creatures of retro'd items get ✨ aura; now and then one glows and the animals around it circle it.

| | |
|---|---|
| Who gets aura | the Pond creatures of a retro'd task / session, and of sessions whose parent task was retro'd (D-521) |
| The event | an aura animal glows for **20 s** (D-612; was 5 s); nearby animals circle round it (walk or swim), all the same way, picked at random each event (D-529); animals from another habitat circle and stand still (D-522) |
| How often | **one at a time**, one every ~15 min (randomized); each aura animal takes 5 s off the wait, **never below 1 min** (D-523) |
| Nearby | within ~400 px, like the 🐉 fire (D-527) |
| Direction | **one for everyone**, random each event: Retrox's ultimate flow (D-529) |
| Other habitats | turn round in a small circle on the spot, then stand still (D-528) |
| Between events | they look normal, glow only during one; the hover says `✨ aura` (D-530) |
| vs 🐉 fire | the fire wins: a due aura waits until the run is over (D-531) |
| Timing | like the 🐉 fire: a countdown that runs only while the Pond is on screen; the next one a random time in ⅔–1⅓ of the average (15 min → 10–20 min); when due, **any** aura animal glows, wherever it is; out of the moving window the event still happens (and the timer restarts) but nobody moves, the circling only shows if you're scrolled there; only the 🐉 fire makes it wait (D-531…D-533, D-573) |
| The clock | **one aura clock, outside the Pond's drawing, saved**: resizes, wins, tab switches and reloads don't restart it (D-558) |
| Reward | the aura is the only reward for a retro (D-526) |

**How it's built** (D-608…D-611):

| | |
|---|---|
| The toast | after Write: which animals earn the aura, or that its animal couldn't be found (D-613) |
| The mark | `Win.aura`: stamped into the wins log when you click Write (so it outlives the item and the retro chat), and worked out on the fly from retro'd items for older wins; 🐠 Export / Import carry it (D-608) |
| The clock | `auraClock` in `web/pondSim.ts`, saved in the browser by `web/Pond.tsx` every few seconds and on leaving the page |
| Who joins | everything within ~400 px that's awake and can move: same place = circle it (the meadow, the far meadow, the air, the surface, each water layer, the floor); another place = a small turn on the spot, then still (in the air: a loop, then fly on). 🐌 🦥 🐛 are too slow and 🪼 can't steer: they turn to look. Each notices after its own 0.15–1.1 s, circles until 2–5 s after the light fades, then goes back to its own life (D-609) |
| How they move | no pulls: each gets a point a little ahead on its own ring as its target and goes with its own gait and speed; while circling, herds and schools don't pull and nobody hunts |
| The tour | its own demo retro, list and profile; the tour's pond never glows and your clock is parked meanwhile (D-610) |
| Quizzes | may say a retro earns an aura; the build check fails on the words for what one does (D-611) |
