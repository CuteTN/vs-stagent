# Data sources & control points

> **TL;DR** Everything we need is already on disk under `~/.claude`.
> Click-to-exact-tab is **proven**. Live "busy/idle" is free. "Waiting on you" needs hooks.
> Sending a message without switching and renaming tabs need spikes.

Checked on 2026-11-11, Claude Code extension **2.1.322**, Windows 11.
First investigation: 2026-11-10 (v2.1.319), recorded in another project's memory.

⚠️ Almost all of this is **undocumented internals** and can change on any extension update.
Fail soft (show "unknown", never crash). Keep each source behind one small adapter.

## 1. Read sources

| Source | Path | Gives us | Confidence |
|--------|------|----------|-----------|
| Live sessions | `~/.claude/sessions/<pid>.json` | `pid`, `sessionId`, `cwd`, `name` (e.g. `api-b4`), `status` (`idle`/`busy`), `statusUpdatedAt`, `entrypoint` (`claude-vscode`), `version`, `messagingSocketPath` | ✅ seen |
| — ignore | `~/.claude/sessions/<pid>.<hash>.key` | Secret token. **Never read or show.** | — |
| Transcripts | `~/.claude/projects/<cwd-slug>/<sessionId>.jsonl` | Every message + timestamps. Useful line types: `user`, `assistant`, `ai-title`, `last-prompt`; fields `gitBranch`, `entrypoint`, `permissionMode`, token usage | ✅ seen |
| Subagents | `~/.claude/projects/<slug>/<sessionId>/subagents/agent-*.jsonl` + `.meta.json` | Per agent: `description`, `agentType`, `finished`, `spawnDepth`, `toolUseId` → **agent graph** | ✅ seen |
| VSCode windows | `~/.claude/ide/<port>.lock` | One file per VSCode window: `pid`, `workspaceFolders` | ✅ seen |
| Hooks | user-level `~/.claude/settings.json` | Push events: `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `Stop`, `SubagentStart/Stop`, `Notification` (permission prompt / idle). `http` hook type POSTs JSON straight to us. | ✅ verified (S4) |

Notes
- `status` can't tell "finished, waiting for your next prompt" from "stuck on a permission prompt" — both `idle`. Hooks fill the gap.
- Session file also has optional `waitingFor`, `tempo` (`active`/`idle`/`blocked`), `needs`, `detail` — probably for background jobs only → S2.
- Two sessions can share one `cwd`. Key by `sessionId`, never by folder.
- Ended sessions: `<pid>.json` disappears; transcript stays → listed forever (D-24), resumable.
- "All history" = possibly hundreds of transcripts → read only the **tail** of each file and cache by file size/mtime.
- Moma's own runs use `--no-session-persistence`, so they don't pollute the list. Anything with `entrypoint` ≠ `claude-vscode` is filtered out anyway.

## 2. Control points

| Action | How | Status |
|--------|-----|--------|
| Focus window | `code "<cwd>"` — focuses the window that has that folder (or opens one) | ✅ proven |
| Focus exact session tab | then `code --open-url "vscode://anthropic.claude-code/open?session=<sessionId>"` | ✅ proven 2026-11-10 |
| Pre-fill a message | add `&prompt=<urlencoded>` — fills the box, you press Enter | ⚠️ **only when the tab is NOT open**: if the session's tab is already open the extension just reveals it and says "Session is already open. Your prompt was not applied" (`createPanel`, 2.1.322). VS-Stagent therefore copies the text to the clipboard for live sessions (Ctrl+V) and uses `&prompt=` only for ended ones |
| Resume ended session | same URI — resumes in a new tab | ✅ |
| New session with a prompt | `open?prompt=...` without `session` | 🟡 → S3 |
| Send a message **without** switching | Each session listens on a named pipe (`messagingSocketPath`) — how `SendMessage` between local sessions works. Needs a token. | 🔬 → S1 |
| Rename session tab | `claude-vscode.renameSessionTab` exists but takes **no argument**: renames the *active* tab and asks you to type. Options: (a) prefill `/rename 🦊 Fox · api` via `&prompt=`, (b) companion extension runs it + fills the input, (c) send via S1 | 🔬 → S6 |
| Run a headless Claude (Moma) | `claude -p --agent <name> --model <m> --output-format json --no-session-persistence` — all flags exist in 2.1.322 | ✅ flags seen in `--help` |
| Close / stop a session | Killing the pid works but is brutal | ❌ don't |
| Close a session **tab** | Companion extension: reveal tab via URI, then `workbench.action.closeActiveEditor` (or `tabGroups.close`) | ❌ out of scope (D-13) |
| Archive in Claude's own list | Claude **has** an archive: IDs stored as `hiddenSessionIds` in VSCode `globalState` → `%APPDATA%/Code/User/globalStorage/state.vscdb` (SQLite). VSCode caches it in memory → **external writes get lost/overwritten**. No public command for it. | ❌ write · 🔬 read → S10 |
| Claude's auto-archive | Setting `claudeCode.archiveInactiveSessions` = 0/1/2/7/14 days (default 14). Archives sessions that are closed, idle, read. | ✅ seen in package.json |
| Flash taskbar button (silent) | Node runs PowerShell → Win32 `FlashWindowEx` on the browser window whose title starts with `(n) VS-Stagent` | 🔬 → S8 |

### Known trap
The `vscode://` URI goes to the **last focused** window. If `code "<cwd>"` hasn't finished focusing the right window, the URI resumes a **duplicate** session in the wrong one.
→ Focus first, wait until that window is foreground (S5), then send the URI.

## 3. Spikes (Phase 0, ~30 min each)

| ID | Question | Unblocks | Result |
|----|----------|----------|--------|
| S1 | Can a local process (or Moma) send a message into a VSCode session via the peer pipe / `SendMessage`? Does it show as a normal turn? | Send without switching | ⏳ needs you watching |
| S2 | Do VSCode sessions write `waitingFor` / `tempo:"blocked"` on a permission prompt? | Maybe hooks not needed for state | 🟡 partial: 3 idle sessions have none of these fields. Needs a real permission prompt open to finish. Not blocking — hooks cover it. |
| S3 | `open?prompt=...` without session → new session? Which window? | "New session" button | ⏳ needs you watching |
| S4 | `http` hooks work and fail fast/silent when VS-Stagent is down? | Hook intake | ✅ **works** (2026-11-11) — see below |
| S5 | Reliable "wait until window X is foreground" on Windows | Safe jump | ✅ works: poll foreground window title for the folder name (`server/focus-and-open.ps1`), confirmed by you 2026-11-12 |
| S6 | Best way to rename a session tab to "🦊 Fox · api" (see table) | Matching tab names | ⏳ Phase 4 |
| S7 | Headless Moma run: `claude -p --agent`, speed, cost | Moma + recaps | ✅ **works** (2026-11-11) — see below |
| S8 | Can we flash the browser's taskbar button silently via `FlashWindowEx`, found by window title? | Silent "needs you" signal | ⏳ needs you watching |
| S9 | ~~Close a session tab from outside~~ | — | ❌ dropped (D-13) |
| S10 | Can we **read** `hiddenSessionIds` from `state.vscdb` safely (read-only)? | Show Claude-archived sessions as archived | ✅ works (2026-11-12): `sql.js` (WASM) loads a read-only copy, key `Anthropic.claude-code` → `hiddenSessionIds` (25 found, 41 ms). Re-read ≤ every 30 s. `server/vscodeArchive.ts` |

### S4 result — http hooks ✅
- Hook entry: `{ "type": "http", "url": "http://127.0.0.1:<port>/hook", "timeout": 2 }` → Claude POSTs JSON.
- Payload has `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `permission_mode`, plus:
  - `UserPromptSubmit` → `prompt` (= "your last prompt", ranking recency D-34)
  - `Stop` → **`last_assistant_message`** (= ready-made recap input, no transcript parsing), `background_tasks`
  - `SessionEnd` → `reason`
- VS-Stagent down → session runs normally, no slowdown, only a stderr line `hook ... failed: ECONNREFUSED`. (Check whether VSCode shows that line in the chat UI — if annoying, fall back to a silent command hook.)
- `SessionStart` didn't fire in `-p` mode; not needed (session file covers it).

### S7 result — headless Moma ✅
- `claude.exe -p --agents '<json>' --agent stagent-moma --model haiku --output-format json --no-session-persistence < snapshot`
- 4.6 s wall time, ~$0.0005, returned clean JSON with the right order (needs-you → done → working).
- `--agents` inline JSON works → a global agent file is **optional** (still nice so you can open/edit it).
- No transcript or session file left behind.
- ⚠️ `claude` is **not on PATH**. Only the extension's bundled binary exists: `~/.vscode/extensions/anthropic.claude-code-<newest>-win32-x64/resources/native-binary/claude.exe`. VS-Stagent must find the newest folder on start (or you install the CLI).

### S16 result — ⛽ usage limits are readable ✅ (2026-11-23, claude.exe 2.1.330, D-634)

**Best source: `rate_limit_event` in `--output-format stream-json`.** Every headless run prints one, live, from the API's own headers:

```json
{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","rateLimitType":"five_hour","resetsAt":1795426800,
 "unifiedWindows":{"five_hour":{"utilization":0.15,"resetsAt":1795426800,"status":"allowed"},
                   "seven_day":{"utilization":0.44,"resetsAt":1795849200,"status":"allowed"}},
 "overageStatus":"rejected","isUsingOverage":false}}
```

| Source | Live? | Notes |
|---|---|---|
| **`rate_limit_event` (stream-json)** | ✅ every run | `utilization` 0–1, `resetsAt` epoch **seconds**, both windows. 👽 Lazer + 🪬 Retrox already run stream-json and just ignore it today; 🛸 Moma runs `--output-format json` (no event) → switch her to stream-json, or read only Lazer / Retrox |
| `~/.claude.json` → `cachedUsageUtilization` | ❌ stale | `five_hour` / `seven_day` `utilization` (0–100) + `resets_at`. Written only when Claude fetches usage, throttled: was 24 h old and said 19% weekly while the live value was 44%. Undocumented. Fallback at most, with its `fetchedAtMs` shown |
| Status line JSON (`rate_limits.five_hour.used_percentage`) | ✅ | Documented, but only for a terminal `statusLine` command; VS-Stagent never touches the user's settings for that (D-38) |
| Session transcripts (`projects/*.jsonl`) | — | No usage data |

Traps: only for Claude.ai plans (API-key / Bedrock / Vertex users have no windows → hide ⛽); `utilization` is a fraction in the event but a percent in the cache; the number is only as fresh as the last run (show its age; no run just to refresh it, that costs usage).

### Archive (decided — D-13, D-38)
Archive = a VS-Stagent flag with a reason. The VSCode tab and Claude's own archive list are **not touched**.
We never write Claude's or VSCode's files and don't change Claude's settings.
