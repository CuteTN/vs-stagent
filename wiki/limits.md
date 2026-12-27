# ⛽ Capped: a session stopped by the usage limit + Auto continue (Phase 29e, built 2026-12-10, committed 2026-12-17)

> **TL;DR** When Claude hits your 5-hour or weekly limit mid-task, the session stops. Its card now says **⛽ Capped · resets 3:45pm**
> (D-1099) with one button: **[▶ Auto continue]** (phone, narrow: **[▶ Auto cont]**) types `continue` into it ~1 min after the reset,
> unless it already went on by itself; past the reset it reads **[▶ Continue]** and goes now. Scheduled, it says a plain "Continue at 3:46pm" [✕]: no ▶ on text, only on buttons (D-1102). Away from the PC, one phone
> notification with the same button (D-1092). Decided: D-1092…D-1103. Built and auto-tested; your real limit is the last test (D-1098).

## What we know (checked 2026-12-10)
| | |
|---|---|
| **Claude Code's own auto-continue** | Setting `autoContinueAtUsageLimit` (user settings, **on by default**, v2.1.234+; `/config` → "Continue automatically at usage limit"). It only covers **interactive CLI sessions** with a claude.ai subscription. It stops after **3 continues in a row**, never starts for a reset **more than 24 h away** (a weekly limit usually is), and after a **sleep of more than 30 min** it only says "Your usage limit has reset" and waits for Enter. The desktop app has its own checkbox. The **VS Code extension isn't mentioned** in the docs: unknown whether it does it (your extension is 2.1.340) |
| **No outside door into it** | It can't be asked from outside: it's per session and decides by itself. So our button can't "use the native one"; it can only see whether it fired (Notification hook types `quota_auto_resume_fired` / `_stale` / `_disabled`) and stay out of its way |
| **Seeing the stop: `StopFailure` hook** | Fires when a turn ends on an API error; matcher `rate_limit`. Gives `error`, sometimes `error_details` ("429 Too Many Requests") and `last_assistant_message` ("API Error: Rate limit reached"). **No reset time**, may fire more than once (subagents). We don't listen to it yet (we install Notification, Stop, UserPromptSubmit, PostToolUse, SessionEnd) |
| **The reset time** | ⛽ already knows it: `state.usage.fiveHour.resetsAt` / `week.resetsAt` (from the `rate_limit_event`, or Claude's own cache) and emits `usage:limit-hit`. The screen says "You've hit your session limit · resets 3:45pm" / "…weekly limit · resets Mon 12:00am"; what the transcript holds at that moment is **not seen yet** (no example on this PC) |
| **Sending "continue"** | `send.ts` writes to the session's inbox pipe: works **only while its process runs** (VS Code tab open). Otherwise only 💬 Prefill |
| **Why not "interrupted"** | Pressing Esc already writes "[Request interrupted by user]": the word would mean two things |
| **Claude's own schedulers** | `/loop` / in-session cron need the session to have tokens; cloud scheduled tasks can't reach a session on this PC. Neither helps here |

## The plan (as asked, before building)
1. **See it.** Install a `StopFailure` hook (matcher `rate_limit`) next to ours; when it fires, the session gets the new state + which limit + the reset time from ⛽. A transcript check is the fallback (once we've seen a real one). A new prompt, or the session working again, clears it.
2. **Show it.** Queue card: "⛽ Out of fuel · resets 3:45pm" + **[▶ Auto continue]**; past the reset it reads **[▶ Continue]** and sends right away. A scheduled one shows "▶ at 3:46pm · [✕]".
3. **Continue it.** VS-Stagent's own timer (saved in `state.json`, survives a restart) sends the text through the inbox ~1 min after the reset; **it skips if the session already moved by itself** (Claude's own auto-continue fired, or you typed). Tab closed → the button says so and offers 💬 Prefill.
4. **Phone.** A notification "⛽ 🦊 Fox ran out of fuel · resets 3:45pm" with [▶ Auto cont] (Android; iPhone opens the page), and a ⛽ row on the phone page with the same button.
5. **Test.** A fake limit on a test server (no real limit needed): hook in, state, timer, skip-if-moved, restart, phone action. Then your real one, whenever it happens.

## Not in 29e
- Waking a sleeping PC for the reset (Windows wake timers): no.
- Starting a closed session again in the background (`claude --resume` off-screen): no, it would fight the VS Code tab.

## Built (2026-12-10)
| | |
|---|---|
| `server/capped.ts` | reads the stop (StopFailure `rate_limit`), finds the reset time (Claude's words in the hook / the transcript's last 64 KB → ⛽'s full window → a guess from the 5-hour window, shown as `~resets` → unknown: tries every hour), the timer (saved in `state.json`, at most a minute between looks, so a PC that slept catches up), skip-if-moved, 3 in a row |
| `shared/capped.ts` | the words the card, the phone and the notification share: `resets 3:45pm` / `Mon 12:00am`, the one button |
| `server/hooks.ts` | StopFailure in; Claude's own `quota_auto_resume_fired` = it moved, ours steps aside; a prompt of yours ends Auto continue, ours (≤ 2 min after sending) keeps it; a normal Stop ends it. The raw StopFailure goes to `hooks.log` (error, details, last message) so your first real one can be checked |
| hooks install | `scripts/install-hooks.mjs` adds **StopFailure**. An older set shows **🔌 update hooks** in the footer and ✗ + **[Update]** in ❔ 🔧 Prerequisites |
| PC card | the badge `⛽ Capped · resets 11:45pm` (amber, soft like 🟢 Done) + one line: [▶ Auto continue] · "Continue at 11:46pm" [✕] · [▶ Continue] · "Its tab is closed…" [💬 Prefill] (reopens it with `continue` typed in) · `auto 1/3` |
| phone | a ⛽ Capped section under Waiting for you (not in Waiting / Up next); `cont` / `cont-cancel` actions; the notification has [▶ Auto cont] / [▶ Continue] (Android), "couldn’t continue: its tab is closed" has none (only the PC can reopen it) |
| `POST /api/capped` | `{id, op: 'auto' \| 'cancel'}` (the PC page only) |

**Checked automatically:** 80 checks (the reset words: `3:45pm`, `3pm`, a past time → tomorrow, `Mon 12:00am`, `Dec 12, 3pm (zone)`, `Jan 2` → next year, `15:30`; ⛽'s windows and the guess; a server_error isn't capped; a second StopFailure is the same stop; the Stop of that turn keeps it; scheduled at reset + 1 min, nothing before, `continue` after; our prompt keeps it on, capped again → again by itself, stops after 3; your own prompt / a normal Stop end it; Claude's own fired → ours steps aside; busy before our timer → nothing sent; past the reset → now; tab closed → Prefill + a phone note; a reset missed while off → sent late on start; saved in state.json; install adds StopFailure and keeps your own hooks) · a test server with temp data: the card, the phone page at 360 and 340 px ([▶ Auto cont]), the service worker's buttons in a real Edge · the 29a–29d tests again: all pass (one old check still expected the first test-push title).

**Your test:** restart the server → ❔ → 🔧 Prerequisites → **[Update]** on Hooks → restart your Claude sessions (an open one keeps its old hooks). Then, whenever a real limit hits: does the card say ⛽ Capped with the right reset time? Press [▶ Auto continue] (or let Claude's own go first) and tell me what happened. `hooks.log` in the data folder has the raw event.

## What real limits showed (2026-12-27: 14 of them, `hooks.log` + transcripts)
- **Why ⛽ got lost:** when a background job or agent ends, Claude starts a turn by itself. The hook says `UserPromptSubmit`, its text starts with `<task-notification>`. We took it for your prompt and dropped the label. The limit then holds that turn back with no hook at all, so it never came back. Fixed: D-1191.
- **Claude's own auto-continue didn't move any session in VS Code:** each one stayed still until the user came back. The one that did go on had set its own timer while it still had tokens.
- VS Code was closed ~23 and ~37 min after two of the limits: a closed tab can't receive anything.

## Messages for later (Phase 35)
Is there something built in that sends a message later without tokens? Not that we found, 2026-12-27: no command or setting of the extension does it. `autoContinueAtUsageLimit` can't carry your words, `/loop` and `/schedule` need tokens to set up. So VS-Stagent does it (D-1186…D-1190).

| | |
|---|---|
| `server/scheduled.ts` | the list (in `state.json`, so a restart keeps it), a look every 5 s, sending through the inbox. A time missed while the PC slept is caught up |
| When | reset + 1 min, or your time. The limit still on then → after its reset. Stopped within 2 min → once more after the next one, 3 tries |
| What Claude sees | your words + a line in brackets: typed ahead of time by the user, gives no permission by itself. From the phone: the phone's line ([phone.md](phone.md#being-trusted-33a-33b)) |
| `POST /api/schedule` · `/phone/api/schedule` | `{id, op: 'add', text, at: time \| 'reset'}` · `{id, op: 'now' \| 'cancel', messageId}`. The phone needs its Claude switch and sends its own `messageId`, so a tap sent twice schedules once |
| `server/usageCheck.ts` | `get_usage` over stream-json with `skip_behaviors`: ~2 s. Without it, or with `/usage`, Claude reads every chat on the PC first: 80–95 s here |

Limits of it: the PC must be awake, VS-Stagent on and the session's tab open. Opening a closed tab by itself through the 🧩 extension is possible, not built.
