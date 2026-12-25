# 🧩 VS Code extension (Phase 34, D-1173…D-1181)

> A small remote control inside every VS Code window. The server stays its own program (D-14); without the extension everything works as before.
> Built 2026-12-25. Tested with the real server in pretend windows, then tried by the user in the real VS Code: works (34a).

## What you see

- A fox icon in VS Code's side bar opens the **Queue**: the same sessions in the same order as the page, in two lists, Waiting and Running. No 📝 tasks. Click one = go there, also in another window.
- A search box on top; ended sessions show up only when you type.
- A globe icon above the list opens the page as a normal tab in VS Code's built-in browser. Already open? You go back to it as you left it.
- Nothing in the bottom bar.
- VS-Stagent is off: it says so, with a button that starts it (once it has seen VS-Stagent run). It comes back by itself.

## How a switch goes

```
pick a session ─▶ server: which window has its folder?
   ├─ this window          ─▶ the window opens the tab
   ├─ another window       ─▶ this one brings it to the front ─▶ that one opens the tab
   └─ none, or no answer   ─▶ the way without the extension (server/jump.ts)
```

A jump on the page goes the same way when a VS Code window is in front, so when the page is open inside VS Code. With a message to fill in, or from your normal browser: the old way.

## Where things are

| File | Job |
|---|---|
| `vscode-extension/extension.ts` | the VS Code side: this window's folders, the commands, the side bar |
| `vscode-extension/link.ts` | the line to the server: one open stream per window, comes back by itself |
| `vscode-extension/queue.ts` + `queue.css` | the list, in VS Code's own colours |
| `server/vscodeWindows.ts` | which windows are open, the list they get, the switch |
| `server/extensionInstall.ts` | ⚙ install / update / remove, with VS Code's own command line |
| `shared/queueOrder.ts` | the Queue's order, for the page and the side bar |
| `scripts/build-extension.ts` | packs `dist/vs-stagent.vsix`, part of `npm run build` |

Changed the extension? Raise `version` in `vscode-extension/package.json`, or ⚙ won't offer the update.

## Facts it leans on (Claude Code 2.1.358, VS Code Insiders 1.152, read in their code)

| Need | How | If it's gone |
|---|---|---|
| Open a session's tab | `claude-vscode.editor.open` with the session id. Shows the tab if it's already open | the link (D-08) |
| Bring a window to the front | `vscode.openFolder` with its folder or workspace file: VS Code goes to the window that has it | the link (D-08) |
| The page as a tab | `workbench.action.browser.open`, with `reuseUrlFilter` to find an open one | your normal browser |

## Safety

- The extension's door (`/api/vscode/…`) refuses web pages: a browser always says who it is (`Origin`, `Sec-Fetch-Site`).
- It reads the list and asks for a jump. It never answers Claude and never sends anything.

## Try it (34a)

1. Click a session of the same window: its tab shows, and no second copy.
2. Click a session of another window: that window comes to the front, on the right tab.
3. Click the globe icon: the page opens as a tab. Click it again later: the same tab.
4. In that tab: keys, sound, pasting a picture to 👽 Lazer.
