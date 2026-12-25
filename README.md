# VS-Stagent 🛸

One localhost page for every Claude Code session in every VSCode window — and later your tasks, 🛸 Moma and 👽 Lazer.
Design and decisions: [wiki/](wiki/README.md).

## Get started in 5 min

1. **You need:** Windows, VSCode with the **Claude Code** extension (logged in), **Node.js 20.19+** and **Git for Windows**.
2. Double-click **`start-vs-stagent.cmd`** in this folder (or run `./start-vs-stagent.sh` in Git Bash). It installs, builds and opens http://127.0.0.1:4777.
3. The page opens with a **setup check**. Anything red has a fix button (e.g. **Install** for the hooks).
4. Take the **2-minute tour**. It runs on made-up demo data, so nothing of yours is touched.
5. Open a **new** Claude session in VSCode and send it a prompt. It shows up as an animal. Done.

Lost? Press **?** (or the ❔ button) for the tour, the guide, or the setup check again.

## Run

**More detail → [INSTALL.md](INSTALL.md)** (prerequisites, hooks, troubleshooting).

```bash
./start-vs-stagent.sh             # install once, build, (re)start on http://127.0.0.1:4777, open the browser
./start-vs-stagent.sh --no-open   # same, no new browser tab
./start-vs-stagent.sh --background  # runs on its own: close the terminal, it keeps going, and starts again after a crash (log: server.log in your data folder)
node scripts/install-hooks.mjs    # once: "needs you" / "done" from every session
./stop-vs-stagent.sh              # stop the server (Claude sessions keep running)
```

No terminal? Double-click **`start-vs-stagent.cmd`** / **`stop-vs-stagent.cmd`**: they run the same two scripts through Git for Windows. `start-vs-stagent.cmd` starts it in the background: its window closes by itself and VS-Stagent keeps running. **`start-vs-stagent-no-open.cmd`** = the same without a new browser tab (a restart while the page is open). After the first start, the folder also has **`VS-Stagent.exe`** (built on your PC, with the 🦊 icon): double-click it like an app. It opens the page, and starts VS-Stagent first if it isn't running. Pin it to the taskbar or Start (right-click → Pin).

To have it start by itself when you sign in to Windows: ⚙ Settings → 🖥️ Start with Windows. It then shows an icon next to the clock (click = open, right-click = restart or stop) and says hello once a day.

Your Queue inside VS Code: ⚙ Settings → 🧩 VS Code → Install. It puts your sessions in VS Code's side bar and can open the page as a tab there.

Tests: `npm run build`, then `npm test` (its own folders and ports: never your data).

Dev (hot-reload UI): run `npm run server` and `npm run dev:web` → http://127.0.0.1:4778

## Layout

| Path | What |
|------|------|
| `server/` | tiny Node server: reads `~/.claude` (read-only), SSE, jump |
| `server/focus-and-open.ps1` | focus the VSCode window, confirm it's in front, open the exact session tab |
| `web/` | React page |
| `vscode-extension/` | the Queue in VS Code's side bar (optional): `server/vscodeWindows.ts` is its side of the server |
| `web/phone/` | the phone app (optional): `server/phone.ts` is its only way in |
| `shared/types.ts` | types used by both |
| `%LOCALAPPDATA%\VS-Stagent\` | Your data: queue, tasks, wins, settings, logs, 👽 Lazer's folder (outside the app folder, D-198) |

## License

Copyright (C) 2026 CuteTN. [GNU AGPL v3.0](LICENSE) only.

You may use, change and share it, commercially too. If you give a version of it to others, or let them use your changed version over a network, you must offer them its full source code under this same license. This is a summary; the [LICENSE](LICENSE) file is what counts.
