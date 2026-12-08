# 🧩 Quizzes + facts (Phase 16) — built 2026-11-21

> **TL;DR** Small multiple-choice quizzes (the "fact" = the explanation you read after answering, D-363) for fun and learning: in 🧘 breaks, from a 💭 thinking animal in the 🐠 Pond,
> and on a quiz bank page behind the 📖 Guide. Pre-written, kept in git, no AI at run time. Your answer is never saved,
> scored or rewarded. No secrets. Decided: D-319…D-325, D-337, D-363…D-371, D-446…D-449, D-464, D-483, D-554.

## Where quizzes show (D-320)

| Place | How |
|---|---|
| 🧘 **Break** | inside the opened 💟 ticket, one at a time + [Next ▸] (D-366, D-373) |
| 🐠 **Pond** | one animal at a time gets a 💭 thinking bubble, the first 10–30 s after you open the Pond tab, then every ~2–3 min, ~40 s; click it → the quiz popup. A small switch on the Pond tab turns bubbles off (D-367, D-449). Clicking a thinking animal opens the quiz instead of scaring the pond 🟡 |
| 📖 **Guide → 🧩 Quiz bank** | a button opens a new page (own URL, e.g. `/quizzes`): every question, paginated; filters: topic tags · ✅ verified only · text search (matches tags too) (D-446); click one → the same popup |

## The popup (D-321)

```
┌ 🧩 ──────────────────────────────────────────────┐
│ 🧠 adhd · ⏱ focus                                 │
│ Why do far-away deadlines feel like "not now"?    │
│                                                   │
│  ( ) You don't care about them                    │
│  (•) Time blindness: the future feels unreal      │  ← you pick
│  ( ) Deadlines are too long                       │
│                                                   │
│ ✅ Right! Many ADHD brains sort time into "now"   │
│ and "not now". That's why Moma shows a start-by.  │
│                                                   │
│ [👽 Learn more with Lazer]          [Next ▸] [✕]  │
└───────────────────────────────────────────────────┘
```

- A short question, multiple choice, **exactly one right answer**.
- After you pick: ✅ right / ❌ wrong (the right one is shown) + a short explanation.
- **About VS-Stagent** → a button to that 📖 Guide section (deep link, e.g. `/guide/steer`).
- **Anything else** → **👽 Learn more with Lazer**: the Lazer tab opens with **only the question** in the box, never the answer (D-371).
- **Never saved, scored or rewarded** (D-323). Answers shuffle every time 🟡.

## The bank (D-322)

- Pre-written questions in files **committed to git**. No AI prompt at run time; the bank grows slowly by hand (AI may draft, a human checks).
- Each question has **several topic tags**, drawn with the 🏷️ tag chip look, but they are **not** the app's 🏷️ tags / 🕶️ lenses: their own list, defined in the quiz files.
- **`status`: `unverified` → `verified` by a human; a VS-Stagent question whose 📖 Guide section changed is `stale` (D-448).** The build check **lists the stale questions and fails**; you flip `status` yourself. The build never rewrites the files (D-554). Breaks + the Pond show verified ones only; the bank page shows all, unverified ones marked `⚠️ not verified yet` (D-369).
- **Launch** (D-464): Phase 16 ships with whatever you've verified, even one; I remind you to verify at least one first. None verified → 🧩 + 💭 stay hidden.
- **Stale check** (D-483): each VS-Stagent question stores a short hash of its 📖 Guide section; the build compares it and fails on a mismatch, listing the questions (D-554).

Shape: `.ts` files exporting an array (D-370):

```ts
{
  id: 'adhd-time-001',
  q: 'Why do far-away deadlines feel like "not now"?',
  choices: ['You don\'t care about them', 'Time blindness: the future feels unreal', 'Deadlines are too long'],
  answer: 1,                       // index of the one right choice
  explain: 'Many ADHD brains sort time into "now" and "not now". That\'s why Moma shows a start-by.',
  tags: ['adhd', 'focus'],
  guide: undefined,                // a Guide section id, only for VS-Stagent questions
  guideHash: undefined,            // e.g. 'a1b2c3d4': short hash of that Guide section, for the stale check (D-483)
  source: 'https://…',             // shown as 📚 source (D-370)
  status: 'unverified',           // 'unverified' | 'verified' | 'stale' (D-448)
}
```

Topics (D-322, D-364): 🛸 VS-Stagent itself · 🧠 ADHD · 📋 tasks + risk management · 💪 physical health · 🧘 mental health · 😴 sleep · ⏱ time + focus · 🤖 working with AI / Claude Code · 🐿️ animals (added 2026-11-21: the real animals behind the 🐠 Pond, never its secrets).

**Writing the choices** (2026-11-21): the right answer must not give itself away.
- All choices about the same length and shape; the right one is never clearly the longest or the only careful-sounding one (the build check warns 📏 when it is).
- Wrong choices are real mix-ups people make, not jokes ("Never use AI again" is out). The punchline goes in `explain`.
- No explanation after a colon inside the right choice only; put the why in `explain`.
- Mix where the right one sits (`answer` 0, 1, 2); the popup shuffles anyway, but the file reads better.

🚪 **Later, not planned** (D-365): importable topic packs (e.g. per job or major). Topics stay plain data so a pack can drop in.

## Off-limits (D-324, D-337)

- **Secrets**: quizzes never reveal one: the 🐉 streak dragon, the heavy-day 🐳, what a ✨ aura does (a question may say a retro earns one, D-607), and more secrets to come. 🟡 A check that runs with the build fails if a question mentions a secret word.
- **Hotkeys**: never a quiz topic (D-337).

## Defaults 🟡 (D-325)

Answers shuffled · Lazer's box is prefilled, never sent (like 🧶 Untangle) · plain question, the explanation may have one punchline (voice rules) · health questions = general knowledge, never advice · start with ~50 questions, all `status: 'unverified'`, I draft them, ~6 per topic (D-447) · no AI call, ever.

## Built (2026-11-21)

| Piece | Where |
|---|---|
| Bank | `web/quizzes/*.ts` (one file per topic, `index.ts` lists them; `types.ts` = shape, topics, `guideHash()`). 145 drafted (49 first, +32 on 2026-11-21 incl. 🐿️ animals, +31 🛸 VS-Stagent on 2026-11-22: every Guide card but ⌨️ Keyboard, +33 Pond animals incl. 🐋 the same day, +24 on 2026-11-25: 8 each for 🧘 mental health, 💪 physical health, 😴 sleep, the least covered, +13 🧠 ADHD the same day); you verify them on the page |
| Build check | `scripts/check-quizzes.ts`, run by npm `prebuild`: broken questions, secrets, hotkeys, stale Guide hashes → fails. `npx tsx scripts/check-quizzes.ts --hashes` prints every Guide section's hash |
| Guide text | moved to `web/guide-data.ts` (plain data) so the check can read it without React |
| Popup + bank page | `web/Quiz.tsx`: `QuizCard`, `QuizPopup` (opened by `openQuiz()`), `QuizBankPage` at `/quizzes` (button on the 🧩 Quizzes card in the Guide, after 🐠 The Pond) |
| 💟 ticket + 👿 Queue | `web/Coach.tsx`: `BreakTicket` (float stack), `BreakQueue`; `breakNow` + `afterBreak()` in `web/bits.tsx` guard Jump and non-web task links |
| 💭 Pond | `web/Pond.tsx`: one thinker at a time (not the 🐉), its own switch on the Pond tab (localStorage) |

To verify a question: read it, check its 📚 source, set `status: 'verified'`. One is enough for 🧩 and 💭 to appear.

🚩 Or from the page: with `verifyQuiz` on in `shared/features.ts`, every quiz card has ✔ Verify / ↩ Unverify. `POST /api/dev/quiz` (`server/quizDev.ts`) rewrites that question's `status` in its web/quizzes/*.ts file (verifying a VS-Stagent one also takes the Guide section's current `guideHash`); the open page updates at once, a build picks the file up. Refused while the flag is off. Until that build, the page keeps what you flipped in this browser (localStorage `stagent:quiz-verify`), so a reload still shows it.

🚩 **`verifierComment`**: a box above ✔ Verify on every card (same flag). Its text is written into the question as `verifierComment` (right after `status`; empty box → removed) **only when you Verify / Unverify**: already verified → Unverify, then Verify again. Never shown to players. **Next session working on the bank: read every `verifierComment` (the build check lists them) and improve those questions:** the project skill `/improve-quiz` (`.claude/skills/improve-quiz/SKILL.md`) does exactly that.

The other flag: `meetEveryone` (the 👀 Meet everyone button on the Pond).
