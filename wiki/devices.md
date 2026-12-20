# 📱 Devices: your phone gets the news (Phase 29, building: 29a–29d built, you test 29c + 29d on your phone)

> **TL;DR** Scan a QR on the VS-Stagent page with your phone (or type the PC's address); from then on the phone gets a
> notification when the queue needs you. A stranger can't just walk in: a new device waits for your OK on the PC.
> Decided: D-1064…D-1090 ("The plan" below; reviewed 2026-12-09). No open questions. Built in 5 steps (D-1090).

## What we have today (facts, from the code)

| | |
|---|---|
| Where the server listens | `127.0.0.1` only (server/index.ts `server.listen(PORT, '127.0.0.1')`): another device can't reach it at all |
| Who may call it | a Host allowlist (127.0.0.1 / localhost: stops DNS rebinding) and an Origin check on every POST |
| Live updates | the page already gets every change over one SSE stream, `/api/events`, so a phone page could use the same |
| Non-goal so far | vision.md: "single user, single Windows machine, local only" and "no sound". Phase 29 changes the first (still one user, now more than one of your devices) |

## The hard fact: a phone only shows background notifications from an HTTPS web app, or from a real app

| Way | Same wifi | Outside the wifi | Phone screen off / browser closed | What it costs |
|---|---|---|---|---|
| Plain page `http://192.168.x.x` kept open | ✅ | ❌ | ❌ nothing arrives: no secure context, so no service worker, no push; the tab just gets killed in the background | nothing to install |
| **Web Push to VS-Stagent installed as a phone app (PWA)** | ✅ | ✅ with a private network (below) | ✅ | needs **HTTPS** with a certificate the phone trusts. Delivered through Apple's / Google's push servers (needs internet; the content is encrypted end to end, they can't read it). iPhone: iOS 16.4+, and only after "Add to Home Screen" |
| A notification app (e.g. **ntfy**, open source) | ✅ | ✅ | ✅ | install the app; we post a short message to a secret topic. Goes through the ntfy.sh server (iPhone always does, for Apple's push), so we'd send only masked text |
| Our own mobile app | ✅ | ✅ with a relay | ✅ | the most work: iPhone push needs a paid Apple developer account; no gain over a PWA |

### HTTPS and "outside the wifi" in one go: a private network (Tailscale)
- **Tailscale** (free for personal use) puts the PC and the phone on one private network (WireGuard), at home or not.
  Only your own devices are on it; nothing is opened to the internet.
- `tailscale serve` can put VS-Stagent at `https://<pc-name>.<tailnet>.ts.net` with a real certificate, reachable only
  from your devices: HTTPS (so Web Push and an installable app work) and "outside the wifi" both solved.
- What it is: a **service + an app** on each device (Windows, iPhone, Android), not a library we'd add to the code.
  Built on WireGuard (an open-source VPN protocol); you sign in with a Google / Microsoft / GitHub account.
- How it works: Tailscale's server only swaps the devices' keys and addresses. The traffic itself goes straight from
  device to device, encrypted end to end; when a router blocks that, it goes through Tailscale's relays, still
  encrypted (they see who talks to whom and when, never what).
- Stability: mature and widely used. If their server is down, devices already joined keep talking (only joining a new
  one waits). Watch-outs: a device's login expires after 180 days by default (can be switched off per device); the
  phone runs it as a VPN, and a phone has only one VPN on at a time.
- **The notifications themselves don't go through Tailscale**: Web Push goes PC → Apple / Google → phone over the
  plain internet. Tailscale is only needed to open the page (and to subscribe once). Phone's Tailscale off = the
  buzz still comes, only tapping through to the page waits for it.
- Not tied to the company forever: Headscale is an open-source server that does Tailscale's part, if ever needed.
- Without it: HTTPS on the plain wifi means a self-made certificate the phone has to be told to trust (on iPhone:
  install a profile + switch on full trust): doable, fiddly, and still same-wifi only.
- Other ways out (not recommended): a public tunnel (Cloudflare Tunnel, ngrok) puts the page on the internet, so the
  login has to be bullet-proof; a port forward on the router, the same and worse.

### ntfy in one look (Q-CQ1 b)
- What it is: an open-source **notification service + app** (Android, iPhone, web). One public server, ntfy.sh, free
  with rate limits; or run your own (one small program).
- How it works: a **topic** is a channel named by a URL. VS-Stagent sends one HTTP POST to `https://ntfy.sh/<topic>`
  (title, text, emoji tags, a link to open on tap, even buttons that call back a URL); every phone subscribed to that
  topic gets it at once. On our side: a few lines, no keys, no service worker.
- Who can read it: on ntfy.sh, **anyone who knows the topic name** (no login unless you pay for reserved topics). So
  the topic is a long random secret, shown only in the QR. No approve step, and no way to drop one device: only a new
  topic for everyone. Messages sit on ntfy.sh for a while (hours) as plain text: no end-to-end encryption.
- Your own ntfy server instead (could run on the PC): Android talks to it directly, nothing leaves home, but then it
  works on the same wifi only (or over Tailscale). iPhone can't keep a connection in the background, so even then
  ntfy.sh pings the phone through Apple ("something new"), and the phone fetches the text from your server.
- Stability: mature and popular. Android delivers through Google's push or its own always-on connection (a bit more
  battery); iPhone through Apple's push.

## The plan

| | |
|---|---|
| How it reaches the phone | Tailscale (PC + phone, once) + VS-Stagent installed on the phone as a web app, Web Push (D-1064). Same wifi or not |
| Phones | Android straight from Chrome; iPhone after "Add to Home Screen" (iOS 16.4+), the phone page shows how; pair and switch notifications on inside the installed app (D-1065, D-1085) |
| What buzzes | 🦊 a session waits for you (finished / asks a permission) + the 🔔 forgotten-click alarm · 🎗️ your reminders · 💟 a break is over. ⛱️ Days off and 💤 bedtime don't silence it (D-1066); 🤐 shut up is unrelated (it mutes Moma's crew, D-1078). Items your lens hides never buzz (D-1087) |
| Who notices | a notifier on the server compares each snapshot with the last, and keeps the 🔔 alarm's timing (today it lives in the PC page). What it sent is saved, so a restart never resends (D-1082) |
| When | only when you're away: no input for 3 min, or the screen locked; a sleeping PC sends nothing and checks again after waking. Phone use never counts as being at the PC, though it keeps 🛸 Moma going (D-1067, D-1081, D-1089). Seen by one PowerShell helper, every 10 s (D-1084) |
| Going away | a catch-up: whatever started needing you since your last input and wasn't sent; up to 3 one by one, more as one "4 things wait for you" (D-1067, D-1068) |
| While away | each event right away, one notification per item (a repeat replaces it) (D-1068) |
| Back at the PC | nothing more is sent. Clearing is best effort: each push carries what still waits and the phone closes the rest; opening the app clears nothing (D-1105); nothing is pushed just to clear (D-1081) |
| The text | the animal + a kind of wait ("asks a permission"), never the raw prompt; the title only if it isn't hidden (D-1072). Sound: the phone's settings (D-1073) |
| The phone page | what waits for you, the top of the queue, your 💟 bank (a notification opens its item) + ⏸ Pause the doing task · 💟 Start a break · 👁️ Seen a session · 📬 Brain dump · 👻 Catch a ghost; the rest stays on the PC (D-1076). A session's notification has [👁️ Seen] where the phone allows it (Android) (D-1077). If the PC can't be reached: "Reconnecting to your PC…", then "Can't reach your PC: is Tailscale on, on this phone?" (D-1106) |
| Where you connect | ⚙ Settings → 📱 Devices, and a 📱 header button (D-1071) |
| Who gets in | only approved devices (below). Node listens on `127.0.0.1` only; `tailscale serve` brings the phone in (D-1074, D-1079). The phone's door is an allowlist of routes, its own small live stream of what your lens shows (D-1080) |
| Built with | `tailscale serve` (HTTPS + renewals by Tailscale); Web Push on `node:crypto`; a tiny QR package on the page; no 🔧 Prerequisites tick: a phone is optional, its setup lives in ⚙ 📱 Devices (D-1091). Before HTTPS: a neutral PC name + a random-looking tailnet name, the certificate log is public (D-1088). Spike first: `serve` on Windows without admin |

## A new device: pairing + your OK (D-1070, D-1083)
1. ⚙ → 📱 Devices (or the 📱 header button) → **Connect a phone** shows a QR: just the address.
2. The phone opens it (on iPhone: inside the installed app): "Waiting for the PC…" with a short code (e.g. `🦊 47`).
3. The PC shows **📱 A new device wants in · 🦊 47 · <its Tailscale name> · [Approve] [Deny]**. Same code on both = it's you; the code is for your eyes, your click is the lock.
4. One request at a time (a second cancels both), gone after 2 min, rate-limited.
5. Approved: the phone keeps a long random device key in a `Secure; HttpOnly; SameSite=Strict` cookie; the server keeps only its hash. The list shows your devices with **[Remove]**, which also drops its push subscription and cuts its live stream.
6. Typing the address by hand lands on step 2 too. A phone that loses its key while you're away pairs again when you're back at the PC.

## Steps (D-1090)
| Step | What | Tested by |
|---|---|---|
| 29a ✅ built + tested + committed 208e63f (2026-12-09) | the notifier on the server (D-1082) + away detection (D-1084) | PC notifications only: 37 automated checks + a live run; you saw "📱 🦀 Crab finished" arrive while away |
| 29b ✅ built + tested + committed b820a94 (2026-12-10) | HTTPS through `tailscale serve` + the phone's door (D-1080) + pairing / [Remove] (D-1083) | a phone pairs and is removed: you paired a real phone 2026-12-09 |
| 29c ✅ built 2026-12-10, you tested it, committed 2026-12-17 | the phone app (manifest, service worker) + Web Push | Android first, then iPhone: your test below |
| 29d ✅ built 2026-12-10, you tested it, committed 2026-12-17 | the phone page + ⏸ 💟 👁️ 📬 👻 + [👁️ Seen] on the notification | each action from the phone: your test below |
| 29e 🟡 built + auto-tested 2026-12-10 (committed 2026-12-17) | ⛽ Capped + [Auto continue], on the PC and the phone (spec: [limits.md](limits.md)) | a fake limit on a test server (done), then your first real one |
| 29f 🟡 built 2026-12-17 (not committed) | 📖 Guide / 👋 Tour + quizzes, last fixes (no 🔧 Prerequisites tick: a phone is optional, D-1091) | a fresh read of the Guide |

## 29a — built (2026-12-09)
| | |
|---|---|
| `server/idle.ps1` | the one PowerShell helper: every 10 s, ms since your last input + locked or not (it only reads). Dies by itself within 10 s if the server is killed |
| `server/desk.ts` | starts it once, restarts it 30 s after it dies, or 2 s after stopping it for a minute of silence (D-1106); a reading older than 1 min = unknown = never away |
| `server/notifier.ts` | what needs you (the lens view), away / back, the catch-up, the 🔔 alarm timing (⚙ alarmAfterMin / alarmEveryMin), a minute of quiet after the PC wakes, `notify.json` (what was sent; kept 3 days) |
| `shared/alarm.ts` | the alarm's lines, shared with the PC page's own alarm (unchanged) |
| `GET /api/notify` | 🔧 are you away, since when, what's pending, the last 20 sent |
| 🚩 `notifyTest` | shared/features.ts: notes show as notifications on this PC (until the phone exists, 29c) |

**Checked automatically:** 37 checks on a simulated clock (at the PC = nothing · what waited before you left isn't news · after you left = once · a new one while away within 10 s · back = nothing · a wait that comes back is new · alarm after 10 min, again 10 min later, same tag · 4+ → one summary, 3 → one by one · locked = away at once · restart never resends · a sleeping PC: quiet a minute after waking, nothing if you're back · reminders seen at the PC aren't news, due while away are, snoozed and back again; hidden ones masked · breaks: over while away, early = never, a short one over before away is known comes in the catch-up · working / idle / archived / ended never · the raw permission text never goes out). Live: the helper read this PC (idle, locked), a test server on another port with temp data said "away" on `/api/notify`, a 1-min break ended and its note came out on the page's live stream; no helper left running after a hard kill.

**Your test (5 min):** 🚩 `notifyTest: true` → restart the server + `npm run build` → [🔔 Allow alarm] on the page if it's there → take a 1-min 💟 break (or give a Claude session a prompt that runs a minute) → Win+L → back after it's over: Windows' notification list has "📱 💟 Your break is over" (or "📱 🦊 … finished"). `/api/notify` shows what it thought. Then `notifyTest: false` again.

## 29b — built (2026-12-09)
| | |
|---|---|
| `server/tailscale.ts` | asks the Tailscale app (at most every 30 s): installed? running? this PC's `*.ts.net` name? does `tailscale serve` send it to our port? · [📱 Turn on] runs `tailscale serve --bg <port>`; when the tailnet has no HTTPS yet, Tailscale prints a link and waits: the page shows "Tailscale needs your OK first" + the link, the command keeps waiting (10 min) and the step ticks by itself once you click Enable. "No permission" → how to run it in an admin terminal; anything else → Tailscale's own words · a paired phone's name comes from `tailscale whois`. 🔧 `VS_STAGENT_PHONE_HOST` fakes the name for tests |
| `server/phone.ts` | the phone's door: a request whose Host is the `*.ts.net` name only reaches `/` (the phone page), `/assets/…`, `/phone/api/me`, `/phone/api/pair`. Everything else is a 404, paired or not. A POST must come from the phone page itself (Origin) and be JSON |
| `server/devices.ts` | pairing requests (one at a time, 2 min, 6 tries per 10 min), the 🦊 47 code, the key handed out once, only its sha256 in `devices.json`, [Remove] |
| `GET /api/devices` · `POST /api/devices/approve · deny · remove · serve` | the PC page only (its Origin); the live stream sends `devices` when a request comes or goes |
| `web/phone.html` + `web/phone/` | the phone page: [📱 Ask my PC] → the code + a 2:00 countdown → "Connected". On an iPhone: "Add to Home Screen first" |
| `web/Devices.tsx` | ⚙ 📱 Devices: a heads-up on top (why connect a phone · the Tailscale app on the PC and the phone, same account · about 10 min, once), then the 5 setup steps, always shown with their how-to, ✓ when done like 🔧 Prerequisites (installed · signed in · a private name · phone access on · your phone: the Tailscale app + scan the QR), a small technical line under a step where it helps; when all are done, the QR (qrcode-generator, MIT, no dependencies) + the address, your devices with [Remove] · the 📱 header button: a small panel with the QR (or "not set up yet" + [Set it up →]) and "First time? Set it up →" to ⚙ · the PC's "A new device wants in" box ([✅ Approve] [Deny], no shortcut key) |

**Checked automatically:** 31 checks on the pairing logic with a fake clock (the PC never sees the request's id · the key comes once · only its hash on disk · a wrong / short key = nothing · deny · still waiting at 1:59, expired at 2:00 · a second request cancels both · the 7th try in 10 min = 429 · [Remove] · names from the browser, capped · "does serve point at us": port 4777 yes, 47770 / another host / a LAN address no). 35 checks on a test server (port 4793, temp data, a fake `*.ts.net` name): through the phone's name, the PC's page, `/api/sessions`, `/api/events`, `/api/devices` and approve are all 404, even when paired · a POST without the page's Origin = 403, not JSON = 415 · the whole pair → approve on the PC → cookie (`Secure; HttpOnly; SameSite=Strict`, 400 days) → "paired" → [Remove] → "not paired" round · deny · two at once = 409 · an unknown Host is still refused · the PC page works as before.

**Tested by you (2026-12-09):** Tailscale on this PC and the phone, [📱 Turn on], a real phone pairing. Still to note: did [Turn on] need the Enable link or an admin terminal? · A paired phone gets no notification until 29c (Web Push): expected.

## 29c + 29d — built (2026-12-10)
| | |
|---|---|
| `server/webpush.ts` | Web Push on `node:crypto`, no package: the VAPID key pair (made once, `vapid.json`), the signed token (contact: a neutral placeholder), the message encrypted for one phone (RFC 8291). Only the browsers' push services are allowed as endpoints. 🔧 `VS_STAGENT_FAKE_PUSH` points pushes at a stand-in service for tests |
| `server/push.ts` | every note of the notifier → every device with notifications on; a subscription the push service calls gone (404 / 410) is forgotten; one that didn't get out (0 / 429 / 5xx) is tried again 15 s, 1 min, 5 min, 15 min later unless a newer one for that item went out (D-1106) · `GET /api/notify` lists the last 20 pushes, with which try |
| `server/phoneView.ts` | the phone's short view of the lens view: what waits (kind of wait, never Claude's words), 🎗️ reminders, doing now, up next (top 5, the Queue's order), 💟 bank / break, 👻, 📬 count · the 5 actions, each keeps 🛸 Moma going (D-1089) |
| `server/phone.ts` | new doors, paired devices only (else 401): `state`, `events` (live, a `ping` event every 20 s (D-1106); cut on [Remove]), `push` (key · on / off), `push/test` (🩺 a connection test's push, with the id the phone waits for, D-1107), `act` · the app's files: `sw.js`, `manifest.webmanifest`, icons |
| `web/public/sw.js` | the service worker: shows each push (one per item, by tag), closes the ones that no longer wait (`still`), [👁️ Seen] on a session's notification (saved without opening the app; 3 tries over ~15 s, then "Can't reach your PC" (D-1106)), a tap opens the app on that item |
| `web/public/manifest.webmanifest` + icons | installable as "VS-Stagent", standalone, dark. The icon is our own drawing (`web/phone/icon.svg`); `node scripts/icons.mjs` makes the PNGs (and the Windows .ico, from `assets/*.svg`) |
| `web/phone/main.tsx` | 🔔 Notifications card ([Turn on notifications] · on iPhone outside the home-screen app: how to add it first · blocked: where to allow it) then one line "on · 🩺 Test connection · Turn off" (the test is also under the card when notifications are off; 3 rows: phone → PC ms · live updates · a notification timed until it arrives, D-1107) · Waiting for you [👁️ Seen] · Doing now [⏸ Pause] · 💟 Break (5 / 10 / 15 / all, or "I'm back") · 👻 Ghost ("A ghost" / "It's gone" + who or what; mid-break asks first) · 📬 Brain dump · Up next · opening the app leaves your notifications alone (D-1105) · the live line: 50 s without a word = dropped and opened again, a fresh one when you come back to the app; "Reconnecting to your PC…" after 8 s, "Can't reach your PC: is Tailscale on, on this phone?" after 30 s, both with the time of what you see (D-1106) · under "on": tips for Android's battery saver |
| PC side | ⚙ 📱 Devices: each device says 🔔 notifications on / off; step 5 ends with "Turn on notifications in the app" |

**Checked automatically:** RFC 8291's own example encrypts byte for byte · 59 checks on a test server (fake `*.ts.net` name, a stand-in push service on this PC): the app's files and types, the manifest; still 404 for the PC's routes even paired; 401 without a device, 403 without the page's Origin; the view never carries Claude's words; subscribe (strangers' endpoints and bad keys refused) → a test push arrives with the right headers, its VAPID signature verifies, it decrypts to the test note; a 410 forgets the subscription; off; the live stream gets a new view after an action; dump / ghost start + stop / break over the bank / unknown ids and actions; [Remove] cuts the stream and the key · 7 checks notifier → push (two sessions while away = two pushes, "asks a permission" never the raw question, `still` drops what was seen, a removed device gets nothing) · the service worker in a real Edge: pushes show, one per item (an alarm replaces its session's note), `still` closes the rest, [👁️ Seen] only on sessions · screenshot of the phone page.

**Chrome on Android says "possible spam"?** Its on-device check reads notification text like an ad filter (repeated tests are the usual trigger): tap **See notification** → **Always allow**, once; never Unsubscribe. The test note is plain and carries the time, so it reads less like an ad.

**Your test:** restart the server → on the phone, open the app (iPhone: from the home screen) → [🔔 Turn on notifications] → [🩺 Test connection] (all ✓?) → then leave the PC (Win+L) and give a Claude session a prompt that runs a minute: the phone buzzes "🦊 … finished". Try [👁️ Seen] on it (Android) and the 5 actions.
