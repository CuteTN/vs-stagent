# Open questions

> New questions only. Answer inline with `=>`. **Bold** = my recommendation only — a skipped question stays open, never auto-answered.
> Answered ones move to [decisions.md](decisions.md) and leave this file.

## 📱 Phase 30: the phone app does more (2026-12-19)

**Today** the phone can: mark a session 👁️ seen, ⛽ continue a capped one, ⏸ pause a task, take / end a 💟 break, 📬 brain dump, 👻 ghost.
It never shows Claude's words and never reaches 👽 Lazer (D-1080, D-1086). Anything that answers Claude changes that, so the safety questions come first.

**What I know from the code**
- 📨 Sending text into a session already works on the PC (D-188), but only while its VSCode tab is open. The phone can use the same way.
- A permission prompt (Allow / Deny) in VSCode can't be answered that way. Claude Code's hooks might allow it: needs a spike first.
- Claude's last reply is already on the PC card (short) and kept up to ~4,000 characters.

### What it should do
- **Q-MB1** Which of these, and in what order? (a) read Claude's last reply + answer it · (b) Allow / Deny a permission · (c) tasks: add, start, done, tick a step · (d) chat with 👽 Lazer · (e) start a new Claude session · (f) something else. **a → c → b → d; not e: a session you can't see in VSCode is easy to lose.**
  =>
- **Q-MB2** When do you reach for the phone most? (a) away from home · (b) on the sofa, PC in the next room · (c) in bed / on a break. It decides what comes first on the screen. **No recommendation, only you know.**
  =>

### Reading + answering Claude
- **Q-MB3** How much of Claude's reply? (a) the short line from the card · (b) **the short line, a tap opens the full last reply** · (c) the whole conversation.
  =>
- **Q-MB4** May its words also be in the notification itself? It shows on your lock screen. (a) **no, only inside the app (as today)** · (b) yes, the short line.
  =>
- **Q-MB5** How do you answer? (a) a text box · (b) **a text box + quick buttons ("yes, go on", "continue", "stop and explain")**, which you can edit in ⚙ · (c) only quick buttons. (The phone keyboard's microphone works in any text box.)
  =>
- **Q-MB6** The session's VSCode tab is closed, so it can't receive. (a) **say so, and keep your text as its 💬 draft for when you're back** · (b) reopen it on the PC while you're away.
  =>

### Allow / Deny
- **Q-MB7** If the spike works, what may the phone allow? (a) everything · (b) **everything, but it shows the full command first and needs a second tap** · (c) only reading and editing files, commands stay on the PC · (d) only Deny.
  =>

### Safety
- **Q-MB8** Today an approved phone stays approved. Once it can talk to Claude, whoever holds your unlocked phone can have Claude run things on your PC. (a) **ask for fingerprint / face before the first answer, again after 15 min without use** · (b) every time · (c) the phone's own lock is enough.
  =>
- **Q-MB9** A switch per phone in ⚙ 📱 Devices, "May answer Claude"? (a) **yes, off until you turn it on** · (b) no, every approved phone may.
  =>

### 👽 Lazer, if you picked him
- **Q-MB10** He sees items your 🕶️ lens hides; the phone never does. (a) **his chat opens on the phone only while the lens is 🌐 All** · (b) always · (c) no Lazer on the phone.
  =>

### The screen
- **Q-MB11** One long page today. With more to do: (a) keep one page · (b) **3 tabs at the bottom: Now · Sessions · Tasks (+ Lazer later)**.
  =>
