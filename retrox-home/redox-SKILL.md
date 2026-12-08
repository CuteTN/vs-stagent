---
name: redox
description: The user's own tuned workflows, learned from retros of their finished tasks (🪬 Retrox in VS-Stagent), one profile per kind of task. Use at the start of any task that may look like one they did before (a UI update, a data fix, a ticket of a known kind), and whenever they ask "how do I usually do X" or "run my flow for X". Suggests the right profile, loads it on approval, runs its flow.
allowed-tools: Bash(node "{{DIR}}/stagent.mjs" which:*), Bash(node "{{DIR}}/stagent.mjs" redox:*)
---
<!-- Written by VS-Stagent on every Write from 🪬 Retrox: edits here don't last. Everything else in this folder is VS-Stagent's too, except the notes. -->

# ♾️ Redox

Redox is the user, as a machine: how they really do their kinds of tasks, tuned in retros with 🪬 Retrox.
This skill is only the **router**. Each kind of task is a **profile**: its own skill folder next to this one, `redox-<name>/`, hidden from your skill list. Load **one** profile, never all of them: that keeps the session's context clean.
Folder: `{{DIR}}`

## 1. Which task is this?
Run `node "{{DIR}}/stagent.mjs" which` from the session's working folder. It names the VS-Stagent task (or the session) and its notes file. It says ASK THE USER (several live sessions there, none, or VS-Stagent isn't running) → ask which task this is; no answer → go on without an id.

## 2. Suggest a profile
- With an id: `node "{{DIR}}/stagent.mjs" redox suggest <id>`. It ranks every profile by how close the task's tags are to the tags of the items in it.
- No id, no tags, or VS-Stagent isn't running: read `{{DIR}}/index.md` (one line per profile) and judge from the task yourself.

Show the user the **top 3** with their scores (or your best guesses, marked as guesses) and one line each, then ask which one: they may pick any other profile, or **none** (carry on normally). Never load one without their pick. No profiles yet → say so in one line and carry on normally.

## 3. Load it and run it
1. Run `node "{{DIR}}/stagent.mjs" redox use <name>` from the session's working folder (once per load: it counts the use and prints which task this is + its notes file). VS-Stagent not running → carry on without it.
2. Read `../redox-<name>/SKILL.md` (next to this folder), then its `README.md` (when it applies + the flow chart) and the files it points to. Never read `checks.md`: it's Retrox's test of the profile.
3. Fit the profile's chart to **this** task: the same ```flow syntax as its README (keep the step ids of steps you keep; new steps get new ids, unique in the chart), steps added, changed or left out for what this task needs. Turn it into a link VS-Stagent draws (it marks what you changed):
   ```
   node "{{DIR}}/stagent.mjs" redox chart <name> <<'FLOW'
   (the whole chart, without the ``` fence)
   FLOW
   ```
   It says what's wrong if the chart doesn't parse: fix it and run it again. VS-Stagent not running → show the chart as text.
   It prints a **run id** (`Run 20261202-101500-ab`), the link, and the plan: the main chat's model, which steps run as their own agent (with their model + effort), which the main chat does itself, and the 🌀 loop limits. **Follow that plan as printed**; it already applies the rules below.
4. Tell the user in 2–3 lines why this flow fits, give them the link, and ask: go, adjust, or skip. Adjusted → `redox chart <name> --run <id>` with the new chart (same run, same link).
   - The plan names a main chat model and this session runs another one → **ask once** whether to switch (`/model`) before go. Never force it; their answer stands.
   - The plan says ⚠️ FABLE → say so plainly before go.
   - The plan says ⛽ → offer the cheaper models it lists, for this run only.
5. On go: `node "{{DIR}}/stagent.mjs" redox go <name> --run <id>` once, then run the flow inside this session:
   - **Who does a step:** only the steps the plan lists as own agents become agents (the Agent tool, with the step's model and effort when it has them). Everything else the main chat does itself: no agent for a step that needs neither a fresh start nor another model nor running side by side. Never run an agent on Fable.
   - **Side by side (`parallel:`):** the branch marked `main` stays in this chat; start the other branches as agents first, then do the main branch yourself, then **wait for every agent** before the next step.
   - **A `check` or 🌟 `fresh` step:** its agent gets only what the step needs (for a check: the output it checks), never this chat's context.
   - **Report each step** as you enter it: `redox step <id> <step>`. A new step closes the one before, so one flow shows one step at a time.
   - **Side by side:** report the **first** branch's first step plain (it closes the step before the `parallel:`), every other branch's first step with `--also`, and every later step until the join with `--also` too (without it, it would close the agents' steps that are still running). An agent's branch: when the agent comes back, mark each of its steps done (`redox step <id> <step> done`).
   - **Needs the user:** stopping at a `you` or `wait` (🚧) step, or anything else that needs them: `redox step <id> <step> needs-you`, then ask. A step finished with nothing after it (the last one): `redox step <id> <step> done`.
   - **🌀 Loops:** count the rounds. The plan says for each loop what happens at its limit:
     - 🔴 **asks**: `redox step <id> <the loop's first step> needs-you` and ask the user: carry on (they may raise the limit for this run), change something, or stop.
     - 🟢 **moves on**: leave the loop as if its question were answered yes, tell the user in one line ("🌀 <loop>: limit reached, moved on"), and carry on with the next step.
     - The user may switch any loop between 🟢 and 🔴 for this run: do as they say.
   - **The end:** `redox end <id>` (or `redox end <id> stopped <why>` when the user stops it). Its short summary goes into the task's history.
   - Use a step's `prompt "…"` as the prompt.
6. Small changes the user asks for → do them for this run.

## Never edit the profiles
Only Retrox edits them. What changed while running a flow (a step that didn't fit, a better prompt, a new trap) goes into **one notes file per task and profile in this router's folder**, appended with the date: `{{DIR}}/notes-<task-id>--<profile>.md` (`redox use` prints the exact name; a session with no task uses its session id). First line: `profile: <name>`. Then short lines: what changed and why. Never delete a note: VS-Stagent cleans them up.
