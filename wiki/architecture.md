# Architecture

> **TL;DR** React page + one tiny local Node process. The Node part only does what a browser
> is not allowed to do: read `~/.claude`, run `code`/`claude`, receive hook events.
> Moma is not a service — it's a `claude -p` run with a global agent.

## "Do we really need a backend?" — yes, but a tiny one

A web page in a browser is sandboxed. It **cannot**:

| Need | Browser alone? |
|------|----------------|
| Read `~/.claude/...` files live, without you picking a folder each time | ❌ (File System Access API needs a manual pick + re-permission, no file watching) |
| Run `code "<cwd>"` to focus a window | ❌ |
| Run `claude -p` for Moma / recaps | ❌ |
| Receive hook events from Claude sessions | ❌ (needs something listening on a port) |
| Open `vscode://...` links | ✅ (but can't focus the right window first → duplicate-session trap) |

So: one Node process, ~a few hundred lines, no framework, no DB. It serves the React build, a few JSON
endpoints, an SSE stream, and a hook endpoint. `start-vs-stagent.sh` starts it. That's the whole "backend".

## Picture

```
 VSCode windows (N)                        VS-Stagent (one Node process, 127.0.0.1:4777)
 ┌──────────────────────┐                  ┌──────────────────────────────────────────┐
 │ Claude session A ────┼── hooks ────────►│ /hook        ─┐                          │
 │ Claude session B     │                  │ watchers     ─┼─► session store ──SSE──► │──► React page
 │   └ subagents        │                  │ (~/.claude)   │   + <data>/state.json    │◄── clicks
 └──────────────────────┘                  │               │                          │
          ▲  `code <cwd>` + vscode:// URI  │ actions ◄─────┘                          │
          └────────────────────────────────│ moma:   spawns `claude -p --agent …` ────┼──► stateless
                                           └──────────────────────────────────────────┘   Claude run
```

## Parts

| Part | Job |
|------|-----|
| **Adapters** | `sessionsDir`, `transcripts` (tail only), `subagents`, `ideLocks`, `hooks`. Raw files/events → normal events. One format change = one adapter to fix. |
| **Session store** | One `Session` object per `sessionId`, in memory. Rebuilt from disk on start. |
| **`state.json`** in your data folder (`%LOCALAPPDATA%\VS-Stagent\`, D-198) | Only data *we* own (+ ⚙ settings): animal, priority, archive + reason, last-looked time, cached recaps. Never copies transcripts. Git-ignored. |
| **Actions** | `jump`, `prefill`, `resume`, `archive`, `setPriority`, later `send`, `rename`, `new`. |
| **Timers** | ⛽ Auto continue (`server/capped.ts`) and ⏰ messages for later (`server/scheduled.ts`): our own clock, saved in `state.json`, sending through the session's inbox. No Claude run. |
| **Moma runner** | Builds a JSON snapshot, runs `claude -p`, parses JSON back. See [moma.md](moma.md). |
| **React page** | 📋 Queue · ⚖️ Quorum (Moma, her crew, sessions → agents, tasks → steps) · 👽 Lazer. Live via SSE. Keyboard first. |
| **Global assets** | `~/.claude/agents/stagent-moma.md` (+ recap agent) and the hook entries in `~/.claude/settings.json`. Source lives in this repo; an install script copies them (with a backup of settings.json). |
| **Companion VSCode extension (Phase 4)** | Tiny extension in every window. Connects to VS-Stagent over localhost. Does what only code *inside* VSCode can: rename a session tab ("🦊 Fox · api"). Optional — everything else works without it. **Built differently in Phase 34**: the Queue in the side bar, see [vscode-extension.md](vscode-extension.md). |
| **Plugins (optional, later)** | Project-specific enrichers. Off by default. |

## Session model (draft)

```ts
Session {
  id; pid?; cwd; windowPid?           // windowPid from ide/*.lock
  name; title?                        // Claude's name, ai-title
  animal; color                       // stable, from state.json
  state; stateSince                   // see table
  lastUserAt                          // your last prompt → "recency" for ranking
  lastLookedAt?                       // last jump/prompt → base for "since you last looked"
  recap?                              // per-card recap (Moma)
  agents: AgentNode[]                 // graph: id, parentId, type, description, finished
  priority: number                    // free integer, default 100, higher = earlier, can be negative
  archived?: { at; reason }
  repoRoot?; isWorktree?; gitBranch?  // for the shared-repo warning
}
```

| State | From | Loud? |
|-------|------|-------|
| 🔴 `needs-you` | `Notification` hook (permission / question) | **yes** |
| 🟢 `done` | `Stop` hook / busy→idle, not seen since | soft badge |
| ⛽ capped | `StopFailure` hook with `rate_limit`: a flag on the session (shows as **⛽ Capped · resets …** instead of 🟢 Done) until it moves again (Phase 29e, [limits.md](limits.md)) | soft badge; one phone note when away |
| 🔵 `working` | status `busy` | quiet |
| ⏳ `background` | status `idle`, but a background job or agent Claude started has no "finished" notification yet, or it just ended and Claude is waking up (D-150, D-1182…D-1184) | quiet |
| ⚪ `idle` | idle, already seen | quiet |
| ⚫ `ended` | pid gone, transcript remains | in "ended" list |
| 📦 `archived` | you archived it (with reason) | hidden; auto-unarchive if it becomes active again |

## Stack

| Layer | Pick |
|-------|------|
| UI | **React + Vite**, TypeScript, plain CSS for neumorphism |
| ⚖️ Quorum tab | hand-rolled: positioned cards + one SVG layer (no React Flow, D-99) |
| Server | Node 22 built-ins (`http`, `fs.watch`/chokidar, `child_process`). No framework unless it hurts. |
| Live updates | SSE |
| Storage | `%LOCALAPPDATA%\VS-Stagent\state.json` (sessions meta, Moma, tasks, ledger, trash, wellness, ⚙ settings) + `apps.json` (your app list) — never inside the app folder (D-198). Written whole or not at all, with copies in `backups\` (D-1112, `server/safeFile.ts`) |
| LLM | `claude` CLI — your normal Claude Code login, no API key |
| Start | `./start-vs-stagent.sh` (build if needed, run, open browser); `start-vs-stagent.cmd` / `stop-vs-stagent.cmd` = double-click wrappers that find Git for Windows' bash and run the `.sh` (D-230); the `.cmd` starts with `--background`: server in its own hidden window (PowerShell `Start-Process`), output → `server.log` in the data folder (D-231). In the background `scripts/keep-running.mjs` starts the server again after a crash (D-1113); `scripts/stop-server.mjs` stops it; `VS-Stagent.exe` (`launcher/VS-Stagent.cs`, built by the start script with Windows' own `csc.exe`, not in git) opens the page or starts it (D-1147); ⚙ → 🖥️ starts it at login (D-1114), with an icon next to the clock and a daily hello (D-1140…D-1145) |
| Tests | `npm test` (Node's own test runner): the real server, the keeper and the built page in a hidden Edge, all on throwaway folders + ports (D-1116) |

## Not chosen

- **No backend at all** — impossible (table above).
- **VSCode extension as the hub** — must live outside any single window.
- **SQLite** — overkill for one user; JSON file is enough.
- **Electron / PWA** — you chose a plain browser tab (D-17).
- **Parsing transcripts for state** — slow and fragile; session file + hooks for state, transcripts only for text.
