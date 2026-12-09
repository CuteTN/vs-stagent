# Vision

> **TL;DR** VS-Stagent is your ADHD-friendly command centre: every Claude session **and** every personal task
> in one scored queue, a chat (👽 Lazer) that runs side prompts and manages the list, and one click to jump into work.

## The problem

- Many VSCode windows × many Claude sessions × many agents, plus life tasks in your head.
- Things finish or get stuck while you look elsewhere. Coming back costs a "where was I?" reload.
- Fixed systems (Pomodoro, rigid to-do apps) don't stick.
- **👻 Ghosts.** Some days you get haunted by things you never noticed: a ping, a "quick" question, a rabbit hole.
  The time is gone and you can't say where it went. You can't fix what you can't see, so VS-Stagent catches the
  ghosts: one click when one shows up, a word on who or what it was, and later a picture of what haunts your days,
  so you can fix it in real life (D-647).

## Goals

1. **One queue** — Claude sessions 🦊 + personal tasks 📝, each with a 🛸 Moma score 0–100 and an estimate (you never estimate).
2. **Jump in one click** — exact VSCode window + tab, or the task.
3. **Recaps** — "since you last looked" per session; left-off notes per task.
4. **👽 Lazer** — one chat session with your skills/agents; talks to Moma to re-arrange your day.
5. **Flow, not force** — earned breaks after a task, visual signals (+ one alarm for forgotten clicks), a voice that isn't boring.
6. **Get better over time** — Moma learns your real time spent (ledger) → better estimates ([coach.md](coach.md)).

## Non-goals

- Not for other people. Single user, one Windows PC; since Phase 29 your own phone too, over your private Tailscale network, never the open internet (D-1064).
- Claude sessions: VSCode extension only.
- Not a replacement for the VSCode chat UI.
- Not therapy or treatment. A system + a friendly mirror.
- No sound, no forced timers, no punishment mechanics.

## Design rules

| Rule | Meaning |
|------|---------|
| **Generic core** | Core knows sessions, tasks, scores. Nothing about Jira or any project's habits. Extras = plugins. |
| **One thing at a time** | One highlighted NOW item. |
| **Pull, not push** | Loud only when something waits on you. |
| **Short text** | 1-line summaries; details behind a click. |
| **You decide** | Moma scores and drafts; Lazer asks before acting on sessions; nothing sends by itself. |
| **Funny, not mean** | Info first, punchline second. Roast tasks, never punish: nothing dies or breaks. |
| **Local only** | `127.0.0.1` (your phone reaches it only through your own Tailscale, D-1064, D-1079); data in `%LOCALAPPDATA%\VS-Stagent\` (never the app folder); only Claude itself sees transcript text. |
| **Thin** | Node + React, JSON files, one `start-vs-stagent.sh`. |
