# Installing VS-Stagent

> **TL;DR** — double-click **`start-vs-stagent.cmd`** (step 1), or in Git Bash, inside this folder:
> ```bash
> ./start-vs-stagent.sh               # 1. install + build + run + open http://127.0.0.1:4777
> node scripts/install-hooks.mjs      # 2. once: lets sessions report "needs you" / "done"
> ```
> 3. Open a **new** Claude session in VSCode and send it a prompt → header shows **🔌 live**. Done.

## Before you start

| Need | Check | Note |
|------|-------|------|
| Windows 10/11 | — | Jump uses PowerShell + Win32 to find the VSCode window |
| VSCode **or VSCode Insiders** (or both) + **Claude Code extension**, logged in | Claude tab opens | No Claude CLI needed. Each session is jumped to in the edition it runs in |
| The installed edition's CLI | `code --version` / `code-insiders --version` | The installer puts it in its default folder, where VS-Stagent finds it even off PATH. Custom install folder: VSCode → Command Palette → *Shell Command: Install 'code' command in PATH* |
| **Node.js 20.19+** (or 22.12+) | `node -v` | |
| **Git for Windows** (Git Bash) | `git --version` | runs `start-vs-stagent.sh` (`start-vs-stagent.cmd` uses it too); also powers the "shares git repo" warning |

## 1. Run it

```bash
cd <the folder you cloned it to>
./start-vs-stagent.sh
```

- First run installs packages (~10 s), then builds the page and opens your browser at **http://127.0.0.1:4777**.
- Or just **double-click `start-vs-stagent.cmd`**: it builds, then starts the server **in the background** (hidden). Its window closes by itself; VS-Stagent keeps running. The server's output goes to `server.log` in `%LOCALAPPDATA%\VS-Stagent`. **`stop-vs-stagent.cmd`** stops it. **`start-vs-stagent-no-open.cmd`** = the same start, no new browser tab (handy for a restart while the page is open).
- From Git Bash, `./start-vs-stagent.sh` keeps the server in that terminal (`Ctrl+C` or closing it stops it); add `--background` for the double-click behaviour. **`./stop-vs-stagent.sh`** / **`stop-vs-stagent.cmd`** stop either.
- **Re-running `./start-vs-stagent.sh` (or `start-vs-stagent.cmd`) = restart.** It stops the old VS-Stagent server first. Do this after every update.
- 🦊 **From then on, use `VS-Stagent.exe`.** The first start builds it in this folder, with the fox icon (the C# compiler that comes with Windows does it in a second: nothing to install). Double-click it like an app: it opens the page, and starts VS-Stagent first if it isn't running. Right-click it → **Pin to taskbar** or **Pin to Start**. No `.exe` after the first start? Its line in the start output says why; `start-vs-stagent.cmd` still works as always.

## 2. Install the hooks (once)

```bash
node scripts/install-hooks.mjs
```

Adds 6 small `http` hooks (`Notification`, `Stop`, `StopFailure`, `UserPromptSubmit`, `PostToolUse`, `SessionEnd`), and one (`PermissionRequest`) that lets your phone answer Claude's questions, to your **user-level** `~/.claude/settings.json`, so every Claude session reports to VS-Stagent. No project gets touched.

- Makes a backup first: `settings.json.vs-stagent-backup-<time>`.
- Keeps your other hooks (the ones you added yourself). Safe to run again.
- If VS-Stagent isn't running, sessions carry on normally; a hook just fails quietly after ≤ 2 s.

## 3. Check it works

| Where | You should see |
|-------|----------------|
| Header | **🔌 live** (green) after a session opened *after* step 2 gets a prompt. **🔌 hooks waiting** (yellow) until then |
| Queue | your sessions as animals, 🟢 **Done** when Claude finishes |
| Permission prompt in VSCode | that session jumps to **Now** as 🔴 **Needs you**, tab title shows `(1) VS-Stagent` |
| `⏎ Jump` | the right VSCode window comes forward, on the exact session tab |

## Other port

Both must use the same port:
```bash
PORT=4800 node scripts/install-hooks.mjs
PORT=4800 ./start-vs-stagent.sh
```

## Update

```bash
git pull
./start-vs-stagent.sh
```

## Uninstall

First untick ⚙ Settings → 🖥️ Start with Windows, if you had it on, and click Remove in ⚙ Settings → 🧩 VS Code, if you installed the extension.

```bash
node scripts/install-hooks.mjs --uninstall   # removes only VS-Stagent's hooks (backup made first)
```
Stop the server (`./stop-vs-stagent.sh`), delete the folder. Your data (priorities, tasks, wins, settings, 👽 Lazer's folder) lives in `%LOCALAPPDATA%\VS-Stagent\`. Delete that too if you want a clean slate.

One registry key may stay behind, harmless: the name and icon of the daily hello. To remove it: `reg delete "HKCU\Software\Classes\AppUserModelId\VS-Stagent" /f` (Command Prompt or PowerShell).

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| **🔌 hooks waiting** forever | Sessions read hooks when they **start**. Open a new Claude session, or reload the VSCode window (*Developer: Reload Window*). Events are logged to `hooks.log` in `%LOCALAPPDATA%\VS-Stagent\`. |
| **🔌 hooks off** although installed | Hooks were installed for another config folder or port. Re-run step 2 with the same `PORT` as the server. |
| Hooks installed, nothing arrives | An **old server** may still be running (old code drops events). Re-run `./start-vs-stagent.sh`, which stops it. |
| `Port 4777 is busy` | Re-run `./start-vs-stagent.sh`. If something else owns the port, use another port (above). |
| Jump says *couldn't confirm the window* | It looks for the folder name in the VSCode title bar. A custom `window.title` setting breaks that. Click **Open anyway**, or restore the default title. |
| Session archived in VSCode still shows | Claude's archive list is read every ~30 s. Unarchive it **in VSCode**; VS-Stagent never writes that list. |
| 🩹 *crashed and started itself again* | What went wrong is in `server.log` (the run before: `server.log.1`) in `%LOCALAPPDATA%\VS-Stagent\`. |
| 🩹 *Your data file was damaged* | It went back to the newest copy in `backups\` by itself; the damaged file is kept next to it as `state-broken-<time>.json`. |
| Page doesn't update | Refresh. Check the server terminal for errors. |

## What it touches

| Reads | Writes |
|-------|--------|
| `~/.claude/sessions`, `~/.claude/projects` (transcripts), `~/.claude/ide` | `%LOCALAPPDATA%\VS-Stagent\` (your queue, tasks, wins, settings, logs; never the app folder) |
| VSCode's `state.vscdb` (Claude's archive list; **read-only** copy in memory) | `~/.claude/settings.json`, only when **you** run the hook installer |
| | `VS-Stagent.exe` in the app folder: built from `launcher/VS-Stagent.cs` by the C# compiler that comes with Windows, at the first start |
| | One value in your own Windows startup list (registry, `HKCU\…\Run`), only while ⚙ → 🖥️ Start with Windows is ticked |
| | The VS-Stagent extension in VS Code, only when **you** click Install in ⚙ → 🧩 VS Code |
| | The app's name + icon for its daily hello notification (registry, `HKCU\Software\Classes\AppUserModelId\VS-Stagent`) |
| | `%LOCALAPPDATA%\VS-Stagent\lazer\` (👽 Lazer's folder) + its chats in `~/.claude/projects/` |
| | A session's transcript gets one name line, only when **you** press 🦊 Face on tab |
| | 💬 New Chat / 👽 New Lazer move Lazer's old files to the Recycle Bin |

The server listens on `127.0.0.1` only, so nothing outside your machine can reach it.
