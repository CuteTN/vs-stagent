# Open questions

> New questions only. Answer inline with `=>`. **Bold** = my recommendation only — a skipped question stays open, never auto-answered.
> Answered ones move to [decisions.md](decisions.md) and leave this file.

## 👋 Less silent: don't forget the app exists (2026-12-20)

**Now:** ⚙ Start with Windows (D-1114) starts it hidden: no window, no browser tab, no icon. Nothing on the PC shows it runs, so you can forget it.

| Way | Good | Bad |
|---|---|---|
| A box at sign-in: "Open VS-Stagent?" | can't be missed | in the way while everything else starts; after a week you close it without reading |
| A tray icon (by the clock) | always there, one click opens the page | Windows 11 puts new icons behind the `^`: you drag it out once. A small helper program keeps running (some memory) |
| One Windows notification a day | says something useful ("3 wait for you"), a click opens the page, goes by itself | Do not disturb hides it |
| The page opens by itself at sign-in | simplest, nothing to click | a tab every time, also when you only wanted to watch a film |

My pick: the tray icon (always there) + one notification a day (reaches out to you). No box.

- **Q-MD1** What should remind you? (a) **tray icon + one notification a day** · (b) tray icon only · (c) notification only · (d) the box at sign-in · (e) the page opens by itself
  =>
- **Q-MD2** When does the daily notification come? (a) right at sign-in · (b) **a few minutes after the first sign-in / wake-up of the day, so it isn't lost among the others; a PC that never shuts down gets it too** · (c) at the start of your ⚙ work hours
  =>
- **Q-MD3** On days off and outside your work days? (a) **no notification, the icon stays** · (b) every day the same
  =>
- **Q-MD4** Already opened the page that day? (a) **then no notification: you didn't forget** · (b) it comes anyway
  =>
- **Q-MD5** What does the tray icon do? A click opens the page. Right-click: (a) **Open · Restart · Stop** · (b) also 📝 + task, 👻 ghost, 📬 brain dump · (c) nothing, just the click
  =>
- **Q-MD6** Does the icon show a number? (a) no, always the same 🛸 · (b) **a small dot when something waits for you** · (c) how many wait
  =>
- **Q-MD7** On for whom? (a) **on together with ⚙ Start with Windows, each with its own switch to turn it off** · (b) off until you tick it
  =>
