---
name: redox-{{NAME}}
description: {{DESCRIPTION}}
disable-model-invocation: true
allowed-tools: Bash(node "{{REDOX}}/stagent.mjs" which:*), Bash(node "{{REDOX}}/stagent.mjs" redox:*)
---
<!-- Written by VS-Stagent on every Write from 🪬 Retrox: edits here don't last. The rest of this folder is Retrox's. -->

# ♾️ Redox profile: {{NAME}}

{{LINE}}

Folder: `{{DIR}}`. Usually loaded through the ♾️ `redox` router skill (`{{REDOX}}`).

1. Loaded by hand (`/redox-{{NAME}}`, not through the router)? Run `node "{{REDOX}}/stagent.mjs" redox use {{NAME}}` once from the session's working folder: it counts the use and prints which task this is + its notes file.
2. Read `README.md` in this folder (when it applies + the flow chart), then the files it points to. Never read `checks.md`: it's Retrox's test of this profile.
3. Fit the chart to this task and give the user its link (`redox chart {{NAME}}`, as the router's SKILL.md steps 3–4 say: it prints a run id and the plan), then ask: go, adjust, or skip. On go, run `node "{{REDOX}}/stagent.mjs" redox go {{NAME}} --run <id>` once, then run it exactly as the router's SKILL.md step 5 says: only the plan's own-agent steps become agents, report every step (`redox step`), stop at `you` / `wait` steps and at a 🌀 loop limit, and `redox end` it.
4. Never edit this folder. What changed while running goes into `{{REDOX}}/notes-<task-id>--{{NAME}}.md` (the name `redox use` printed), first line: `profile: {{NAME}}`. Never delete a note.
