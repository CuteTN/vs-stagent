# 📱 The phone app does more (Phase 30, planned 2026-12-20)

> **TL;DR** From the phone you can read where a session stands and answer it, manage tasks, press Allow / Deny, chat with 👽 Lazer, and look at the project's files (Phase 33).
> Three tabs: **Queue · Lazer · Misc**. Opening the app needs your fingerprint / face; anything that talks to Claude also needs a switch on the PC.
> Decided: D-1118…D-1139, Phase 33: D-1152…D-1172, nothing open. 30a…30e are built; 30d is not tried with the real Lazer yet.
> How the phone connects, pairs and buzzes: [devices.md](devices.md) (Phase 29, unchanged).

## What it does

| Part | How it works |
|---|---|
| 📋 **Queue tab** | today's "Waiting for you", ⛽ Capped, Doing now, Up next, Sessions; tap a row → its own page. Tasks live here too |
| 🦊 **A session's page** | 🌰 Moma's recap when it's up to date (its "needs from you" on top); else Claude's short line. A tap opens the full last reply. No current recap → [🌰 Request recap] (works while Moma is off, D-566) |
| 💬 **Answering** | one text box. Goes in through the session's own inbox, like 📨 on the PC (D-188). Tab closed → it says so and keeps your words as the 💬 draft on the PC card |
| 📝 **Tasks** | add (with the same "fri 9am" dates and `#tags`), start, pause, done, tick a step. ✅ done has an [Undo] |
| 🔐 **Allow / Deny** | the tool, what it's for, and the **whole** command / file change; [Allow] asks once more, [Deny] doesn't. Never "always allow". The PC's own dialog stays open: whoever answers first wins |
| ❓ **Claude's choice questions** | the same way in: the options as buttons, + your own words |
| 👽 **Lazer tab** | his one chat with its whole history, as on the PC, also while a lens is on (D-1131); text in and out, his Allow and question cards. He brings nothing up by himself there; name an item, also a hidden one, and he works on it |
| ⏰ **Send later** | under your answer: when the limit resets, or a date and time. What waits shows as its own card with [📨 Send now] and [✕ Cancel] ([limits.md](limits.md#messages-for-later-phase-35)) |
| 🧰 **Misc tab** | ⛽ how much of Claude's limits is used (D-1185) · 💟 break · 👻 ghost · 📬 brain dump · 🔔 notifications + 🩺 test |

## Who may do it

| Lock | What it stops |
|---|---|
| An approved phone (D-1070) | strangers |
| ⚙ 📱 Devices: **[May use Claude and see its files]** per phone (was [May read and answer Claude] until 33c, D-1155), **off** at first; the phone shows how to turn it on | an old tablet you once paired |
| **Fingerprint / face** (or the phone's PIN) when the app opens, again after 15 min without use (D-1132) | someone holding your unlocked phone |

- The fingerprint check is a passkey (WebAuthn): the phone signs a one-time number, the PC checks it. Your fingerprint never leaves the phone. Set up once per phone, the first time the app opens after the update.
- The **server** holds the lock and the 15 minutes, not the page: while locked it sends no titles, tasks or replies and takes no actions.
- One lock for the whole app, reading included. The buttons on a notification ([Seen], [Auto cont]) keep working without it (D-1133).
- Lost the fingerprint setup → [Reset lock] on the PC in ⚙ 📱 Devices. A phone without any screen lock can't open the app until it has one.
- Restarting VS-Stagent locks every phone. What you were typing is still there after unlocking.
- Code: [phoneLock.ts](../server/phoneLock.ts) (the check), [phoneSession.ts](../server/phoneSession.ts) (read, recap, answer), [Lock.tsx](../web/phone/Lock.tsx), [SessionPage.tsx](../web/phone/SessionPage.tsx).
- Claude reads your answer as a message from another session, not as you typing (seen 2026-12-20). "Go on" works; for a commit or a delete it wants your OK first. Since 33b it asks for that with a card on the phone, see [Being trusted](#being-trusted-33a-33b).
- One message goes in once, also when the phone has to send it again: each carries its own number.
- Notifications still never carry Claude's words (D-1086).

## Spike: Allow / Deny from outside (2026-12-20) ✅
Claude Code's `PermissionRequest` hook runs **next to** the host's dialog (VSCode's extension is such a host), the first answer wins. Tried with a real Claude (Haiku) and a stand-in host:

| Case | Result |
|---|---|
| the hook says allow after 4 s, the dialog untouched | ran; the dialog was told "cancelled" |
| the dialog answers while the hook still waits | ran at once |
| the hook says deny, with a reason | not run, Claude reads the reason |
| the hook has no opinion (`{}`) | the dialog decides as always |
| a multiple-choice question | answered through `updatedInput.answers` |

- **Seen in the real VSCode (2026-12-20):** the dialog closes by itself when the phone answers.
- **Trap:** when the PC answers first, our waiting request is *not* closed. So the phone's card goes when that tool ran, or when Claude's own session file stops saying `waiting` (it does while a dialog is open; second spike, 2026-12-20). A late tap says "already answered".
- The hook waits 10 min by default; ours waits up to a day, because you can be away for hours. A space now and then keeps the line alive (JSON may start with spaces). Tried with a real Claude: allowed after 6 min 40 s, the command ran. Hours are not tried. VS-Stagent off or no phone may answer → an empty answer at once, nothing changes for Claude.
- Letters that don't show, or that turn text around, are shown by their number (`⟦U+202E⟧`): they could hide what a command does. Over 100,000 characters → [Deny] only.
- Code: [permits.ts](../server/permits.ts), [AskCard.tsx](../web/phone/AskCard.tsx).
- Needs the new hook: ❔ 🔧 Prerequisites → [Update], then restart open sessions.
- **A question survives a restart (D-1201):** the hook is a small program, [ask-phone.mjs](../scripts/ask-phone.mjs), one per open question. It asks VS-Stagent and waits; the line breaks → it asks again every second, with the time it first asked, for 10 min. Answered on the PC meanwhile → the session's file says so and the card doesn't come back. Claude was killed → let go 30 s later. Tried with a real Claude (Haiku, 2.1.358, 2027-01-01): a permission and a choice question, VS-Stagent gone for 2–4 s, both answered afterwards. With the older http hook the card is lost, and only readable (D-1199).

## Being trusted (33a, 33b)
**The rule of Claude Code:** a message from the inbox is never your OK. We leave that rule alone. Your message carries one more line: typed on the phone, no permission by itself, and *if you need the user's OK, ask with a question card*. The card goes through Claude's own dialog (30c), so your tap there is a real answer from you.

Tried with a real Claude (Opus 5.6, extension 2.1.358) in a throwaway repo, 2026-12-24. It had been told "don't commit yet, I want to look first":

| From the phone | Without the line | With the line |
|---|---|---|
| "looks good, commit it" (default and auto mode) | refused both times, waited for you at the PC | a card both times, then it committed |
| "ok ngon, commit đi" | not tried | a card in Vietnamese, then it committed |
| "delete notes.md" | not tried | a card, then it deleted |
| "add a third line", "what does git diff show?" | not tried | did it at once, no card |

- The part about the card is left out when the card can't reach the phone (hook missing or old): it would be a false promise.
- One run each, and Claude decides by itself when to ask: it can still turn out differently.
- 📨 on the PC doesn't carry the line: you're there, and VSCode is one click away.
- Code: `phoneNote` in [phoneMessages.ts](../server/phoneMessages.ts).

## What you sent (D-1165…D-1168)
On the session's page, above the answer box: your last message from the phone, its time, and **⏳ waiting in line** → **✓ Claude read it**. A tap shows up to 20.
- Nothing is stored: Claude's transcript has each message twice, when it gets in line and when Claude reads it (as a new turn, or in the middle of its work). The line at the end of ours tells which ones came from the phone; it isn't shown.
- Messages sent before 33b don't have that line, so they don't show.
- Only what was added to the transcript since the last look is read (the first look: its last 32 MB). While one waits in line, the page looks again every 5 seconds.
- Code: [phoneMessages.ts](../server/phoneMessages.ts), [SentCard.tsx](../web/phone/SentCard.tsx).

## The door for files (33c)
Every file the phone sees goes through one check, `locate` in [fileDoor.ts](../server/fileDoor.ts).

| Rule | How |
|---|---|
| only the project folders of the sessions in your list, and 👽 Lazer's (D-1153) | the phone names a session, never a folder; archived or gone → nothing |
| a session open in your whole user folder or a whole drive shows no files (D-1162) | that isn't a project any more |
| no way out | `..`, full paths, device names, hidden streams (`a.ts::$DATA`) are refused; links are followed first, then checked: one that leads out of the folder stays shut |
| secrets: the name, never the content (D-1154, D-1163) | by name (`.env`, `*.key`, `credentials.json`, `.git`, `.ssh` …, their backups too), checked on the real file, so a short name (`ENV~1`) or a link doesn't help; a private key inside any text file shuts it as well |
| VS-Stagent's own data and Claude's logins | shut, wherever the session runs |
| piece by piece (D-1158) | 500 lines, 2 MB of a video at a time, images whole up to 40 MB, text files up to 10 MB; always `no-store` |
| a picture can't act as the app | an SVG or PDF opened by itself runs no script |

- Can't be caught: a password inside a file with an innocent name (`config.ts`). You'd see it on your own locked phone.
- Can go wrong the other way: `passwords.md` with only notes in it stays shut.
- Reading files counts as using the app, so a long video doesn't lock it.
- Code: [phoneFiles.ts](../server/phoneFiles.ts), tests: [fileDoor.test.ts](../tests/fileDoor.test.ts).

## Looking at files (33d…33f)
Three ways in, all on a session's page: **[🟩 Changed files]**, **[📂 Browse]** (with 🔎 by name), and a tap on a **file name in Claude's reply** (`a.ts#L42-L51` opens at those lines). On 👽 Lazer's tab: names in his words, and [📂 His files]. The files open over the page; the phone's Back button goes back through them.

| Kind | How it shows |
|---|---|
| code, any text | colours, line numbers, 500 lines at a time as you scroll; wrap or long lines |
| markdown | as a page, [Source] beside it; links and pictures count from the file's own folder; pictures on the internet aren't loaded |
| CSV / TSV | a table; finds out by itself if it's `,` `;` tab or `|` |
| HTML | a page, scripts off, nothing from the internet, shut in a frame that can't reach the app |
| pictures | two fingers or a double tap to zoom |
| video, music | the phone's own player, skipping works; tried with a real 1.1 GB, 49 min video in Edge |
| PDF | page by page, only the pages near the screen are kept; tried with a real 40-page Chinese one |
| 🟩 Changes | against the last commit; when all is committed: Claude's edits in this session, the newest first |

- **Changed files** = what Claude wrote with its file tools (from the transcript) + everything git says isn't committed. Changes Claude made with a command and then committed don't show: neither of the two knows them as this session's.
- **💬 Ask about it**: tap a line number, a second one for more lines → `src/a.ts:12-20` lands in the message box at the bottom (D-1197).
- A full path may be in another session's project: 👽 Lazer names files of any of them. The PC finds which one; only sessions in your list count.
- Can't be shown: Word, Excel, Jupyter (D-1156), videos the phone's browser can't play (some `.mkv`, `.mov`).
- New packages: highlight.js (colours), pdfjs-dist (PDF). Both load only when you open such a file.
- Code: [web/phone/files/](../web/phone/files/), [phoneFiles.ts](../server/phoneFiles.ts), [changedFiles.ts](../server/changedFiles.ts), [findFiles.ts](../server/findFiles.ts), [gitFiles.ts](../server/gitFiles.ts).

## Live (Phase 36)
- `GET /phone/api/talk?id=` (`server/phoneTalk.ts`): a live line while a session's page is open. Every 0.7 s it reads what's new in the transcript and sends only the messages that are new. Claude's short notes between two steps count too: Claude Code often keeps them as `thinking` with words in it (real thinking is there, but empty; D-1200). An agent's words and all tools stay out. It closes with the lock, the switch or [Remove], like 👽 Lazer's.
- A turn is over when Claude's text has `stop_reason: end_turn` (or its Stop hook ran): your read messages become "handled" (D-1195). The limit or an error has another reason, so they don't.
- The live card shows only in the middle of a turn: not while the session only waits for a background job, nor while ⛽ capped.
- `web/phone/line.ts`: one watched line for both this and Lazer's chat (silent or no echo → a new one, D-1192).
- `web/phone/files/Composer.tsx`: the box under the file pages. One draft per chat, in every box that shows it (`useKept`), and one message number, so a retry from the other box doesn't send twice.

## 👽 Lazer on the phone (30d)
- The same chat as on the PC: a message from either side shows on both. Needs the lock open **and** [May use Claude and see its files] (D-1137).
- He writes word by word, so the phone gets only the messages that changed, about 3 times a second, and only while his tab is open. The switch off, the lock or [Remove] closes that line at once.
- Messages from the phone carry `📱 from their phone` in the line he gets anyway ("working on …"): short answers, and he brings up nothing by himself (D-1138). It never shows in your bubble.
- His cards work like a session's: the whole command, [Allow] asks once more, never "always allow". ⏹ Stop, and [Undo] of a 🪵 log.
- While he works, the chat ends with "👽 Lazer is thinking… 12 s". His connection is watched: silent for 50 s, or your words not in the chat after 4 s → a new one (D-1192). `/usage` is answered by VS-Stagent, not by him: Claude needs over a minute for it.
- Only on the PC: attachments, the list after `@`, templates, model / mode, new chat (D-1139).
- Code: [phoneLazer.ts](../server/phoneLazer.ts), [LazerPage.tsx](../web/phone/LazerPage.tsx); his rule is in [lazer-home/CLAUDE.md](../lazer-home/CLAUDE.md).

## Steps

| Step | What | Your test |
|---|---|---|
| 30a ✅ built | 3 tabs + tasks | add, start, finish a task from the sofa |
| 30b ✅ built | the fingerprint on opening, the switch, a session's page, answering | open the app, answer a finished session; wait 15 min, it asks again |
| 30c ✅ built | Allow / Deny + choice questions | allow one real command while VSCode shows its dialog |
| 30d ✅ built | 👽 Lazer | ask him something; name a hidden item |
| 30e ✅ built | 📖 Guide (its own part, 📲 The phone app), 4 quizzes, one line in the tour | read it |

Each step gets its tests in `npm test` (fake phone, stand-in session inbox, a software passkey) and is yours to try before the next one starts.

## Not in Phase 30
- Starting a new Claude session, or reopening a closed tab: easy to lose one you can't see (Q-MB1, Q-MB6).
- The whole conversation, quick-reply buttons, Claude's words in a notification (Q-MB3…Q-MB5).
- 🪬 Retrox, ⚙ Settings, 🧨 Danger zone, attachments.
