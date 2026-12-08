---
name: improve-quiz
description: Act on the developer's 🚩 verifierComment notes in the VS-Stagent quiz bank (web/quizzes/*.ts) - find every commented question, improve it as the note asks, keep it valid, then clear the note. Use when the user types /improve-quiz, or asks to "check / go through / act on the verifier comments", "fix the commented quizzes", "what did I flag in the quizzes".
---

# 🚩 Quiz verifier comments

The developer verifies quizzes from the page (the `verifyQuiz` flag in `shared/features.ts`) and leaves a
`verifierComment` on a question when something is off. This skill works through those notes.

## 1. Find them

```bash
npx tsx scripts/check-quizzes.ts        # last line: "🚩 N with a verifierComment to act on: <ids>"
```

Or search for `verifierComment:` in `web/quizzes/*.ts`.

Also sweep the whole bank for the **UI words** rule below (search `\[` in `web/quizzes/*.ts`): every question that
breaks it is treated like a commented one (fix it → `unverified`). No comments and no rule breaks? Say so and stop.

## 2. Read the rules first

`wiki/quizzes.md`, sections: the shape, topics, **Off-limits** (no secrets, no hotkeys), **Defaults** (plain question,
one punchline at most, health = general knowledge, never advice), and **Writing the choices** (same length, plausible wrong
answers, the right one never clearly the longest). Every change must still follow them.

**UI words** (the user's rule, 2026-11-25), same as the 📖 Guide (`.claude/skills/proofread-guide/SKILL.md` →
"Writing for ADHD readers"): every exact word from the app's screen goes in [square brackets] **and is followed by
its kind, every time**: "the [🤐] icon", "the [🌱 New to me] button", "the [🚧 Blocked] section", "the [Quorum] tab".
A Settings place: "the [🛸 Moma + her crew] section in ⚙ Settings". Kind words a newcomer knows: button, icon,
tab, section, list, box, switch, checkbox, menu, card, popup, page, label, link, bubble, row; never chip, toggle, badge,
pill, modal, dropdown, tooltip, widget, ticket, strip, bar. This applies to `q`, every choice and `explain`. Mind the 📏 length check:
adding kind words to one choice only can make it the giveaway. **An emoji that names something on screen counts
too**: "a 🫧 card" → "a [🫧] card" (the user caught this, 2026-11-25), so also sweep for an emoji followed by a kind
word without brackets, not only for `[`. Never write "circles" (the secret check bans "circl"): say "loop".

## 3. Each commented question

1. Read the question, its choices, `answer`, `explain`, `source`, and the comment.
2. Do what the comment asks. Typical asks: reword, a wrong / too-easy / ambiguous choice, a better fact, a better
   source, a wrong tag, drop the question.
   - Change the choices → check `answer` still points at the right one (it's an index).
   - A VS-Stagent question (`guide:` set): check it against that section in `web/guide-data.ts`. If you changed the
     question, set `guideHash` to `npx tsx scripts/check-quizzes.ts --hashes` for that section.
   - Facts: check the `source` really says it. Unsure → don't guess, see step 4.
   - Dropping a question: delete the whole object. Never reuse its id.
3. **Status**: you changed what the question says → `status: 'unverified'` (the developer re-verifies on the page).
   You never set `'verified'` yourself.
4. **The comment**: acted on → delete the `verifierComment` line. Can't act on it (needs the developer's call, unclear,
   or you disagree) → keep it, and add one question per topic to `wiki/open-questions.md` (the developer answers there
   with `=>`).

Keep the file shape the page's tool relies on (`server/quizDev.ts`): `id` is the first field of each question, and
`verifierComment` stays one single-quoted line right after `status`.

## 4. Check + report

```bash
npx tsx scripts/check-quizzes.ts && npx tsc -p . --noEmit
```

Both must pass. Then report a short table: id · what the comment asked (or "UI words rule") · what you changed ·
new status · comment cleared or kept (and why). Remind the developer to `npm run build` so the page picks it up. Don't commit unless asked.
