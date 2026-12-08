---
name: proofread-guide
description: Proofread VS-Stagent's 📖 Guide and 👋 Tour as a brand-new user would, check every claim against the real code, and check the 🧩 VS-Stagent quizzes still match both - then fix the wording, re-read with fresh eyes until clear, and report. Use when the user types /proofread-guide, or asks to "proofread / review / sanity-check the guide or the tour", "is the guide still right", "do the quizzes still match the guide".
---

# 📖 Proofread the Guide + Tour

Three things to get right, in this order: **a newcomer understands it**, **it's true** (the code does what the text says),
**the quizzes agree** with both.

The texts:

| What | File | Reading order |
|---|---|---|
| Guide page | `web/Guide.tsx` | intro line → `PHILOSOPHY` → `WHO` (Who's who) → the `GUIDE` sections → Prerequisites / Author |
| Guide sections | `web/guide-data.ts` | `GUIDE` in file order; `**x**` = bold; `step:` = the tour step its ▶ Show me replays |
| Tour | `web/tour-steps.ts` | `TOUR` in order: `say` (narrator), then `who` (shown with its name, `web/Tour.tsx` `NAME`) speaks `line` |
| Quizzes | `web/quizzes/stagent.ts` | questions with `guide:` point at a Guide section; `guideHash` = that section's text when last checked |

## Rules the text must keep

- **Secrets stay secret** (wiki/quizzes.md → Off-limits): never the 🐉 dragon or what it comes for, the 🐳 heavy day,
  what an ✨ aura does (only that a retro earns one, D-607), what the 🥚 hint leads to. A plain "streak" is fine.
- No internal ids (D-123, Q-AB4…) and no design notes in UI text. No hotkeys as quiz topics.
- The audience has ADHD: one or two ideas per tour bubble, short paragraphs, every name explained before it's used.
- Voice lines stay in character (`server/moma.ts` personas); the narrator `say` stays plain.
- **Nothing tied to an organisation** (D-1034): this is a personal, general-purpose project. No employer, client,
  team or colleague names, no real ticket keys or work repos, no internal hosts / URLs / paths, no "work rule" or
  "org policy" reasons. Examples use made-up names (Anna, "passport"); well-known products (Outlook, Jira, Slack)
  only as generic examples. This covers the **whole repo**, not just the Guide (step 2b).

### Writing for ADHD readers (the user's rules, 2026-11-23)

- **Point first.** Every section and every tour bubble opens with what the feature IS FOR, in plain words a reader
  gets in two seconds ("👻 Ghosts capture interruptions."). Then the mindset / why, then how. A catchy line ("Some days
  you get haunted") is welcome, but only AFTER the plain point, never instead of it.
- **Catchy-but-empty is a bug.** A sentence the reader must finish the paragraph to decode (metaphor, mood, a
  riddle) without a plain statement before it = flag it, even if it's on-theme and well written.
- **No unrelated references.** Never explain a feature by pointing at another one the reader may never have turned on
  or seen ("a card like the 💧 water reminder"). Say what it is directly. Cross-links only when the other feature is
  truly needed to use this one.
- **Guide ≠ spec.** Sort every detail by: what the user MUST care about (to use it) → what they SHOULD care about (to
  use it well) → what they MAY care about (nice to know). Write them in that order; cut what's none of those. Visual
  behaviour they'll simply see (a button sinks, a chip glows, an animation, exact colours) is spec, not guide: drop it.
- **No screenshots, so name the thing.** Every exact UI word in the Guide, the Tour, tooltips and quizzes goes in
  square brackets: buttons, labels, tabs, menu items, setting names. Keys: "hotkey I". Plain concepts (a ghost, a
  task, a win) take no brackets.
- **Bracket + kind, every time** (the user's rule, 2026-11-25). Right after the closing bracket comes the kind of
  thing it is, **every time it appears**, not only the first time: "the [🤐] icon", "the [🌱 New to me] button",
  "the [🚧 Blocked] section", "the [Running] list", "the [Quorum] tab". A Settings place: "the [🛸 Moma + her crew] section
  in ⚙ Settings" (the ⚙ button has no word on it), never "[⚙ → 🛸 Moma + her crew]". Where it lives may follow the kind ("the [👻]
  button in the header"). **An emoji that names something on screen counts too** (user, 2026-11-25): "a 🫧 card" →
  "a [🫧] card", "a 📍 card" → "a [📍] card". Sweep for an emoji followed by a kind word without brackets.
- **Kind words a newcomer knows.** Use: button, icon, tab, section, list, box (for typing), switch, checkbox, menu,
  card, popup, page, label, link, bubble, row. Never: chip, toggle, badge, pill, modal, dropdown, tooltip, combobox,
  widget, element, ticket, strip, bar. Pick what it looks like to the user, not what the code calls it (a clickable chip = a button, a
  small coloured tag = a label).

### Checklist for each section / bubble

| Question | Bad → good |
|---|---|
| Does the first sentence say what it's for? | "Some days you get haunted…" → "👻 Ghosts capture interruptions. Some days you get haunted…" |
| Is anything explained by an unrelated feature? | "a card like the 💧 water reminder" → "a card under [Now]" |
| Is it a spec detail the user just sees? | "The button sinks" → (cut) |
| Is every UI word bracketed + followed by its kind, every time? | "🙈 Hide keeps what you typed off the screen" → "the [🙈 Hide] button hides what you typed"; "click [🤐] again" → "click the [🤐] icon again" |
| Is the kind word plain? | "the [🌱 New to me] chip" → "the [🌱 New to me] button" |

## 1. Fresh reads (in parallel, background)

Spawn **two general-purpose agents in one message**, read-only. Each brief must say:
- They are a brand-new user who has never seen the app or its code; read **only** their file(s), **in order**, and
  never open other source files to "figure it out".
- Flag: names / emoji labels used before they're explained, jargon, ambiguous or too-dense lines, UI they can't
  picture, contradictions, order that hurts. Don't flag style; if a part reads clearly, say nothing.
- Also flag, for an ADHD reader (paste the "Writing for ADHD readers" rules above into the brief):
  - a section / bubble whose first sentence doesn't say plainly what the feature is for;
  - catchy-but-empty lines: a metaphor or mood you must read on to decode;
  - explanations that lean on an unrelated feature;
  - spec details a user would just see (sinks, glows, animations, colours);
  - an exact UI word (button, label, tab, setting) not in [square brackets];
  - a bracketed word NOT directly followed by its kind (button / icon / tab / section / list / box…), any time
    it appears, not only the first;
  - a technical kind word (chip, toggle, badge, pill, modal, dropdown, tooltip, widget…) → suggest the plain one.
- Don't flag the deliberate mysteries: the 🥚 hint and the unexplained aura.
- Report: a table in reading order (section/step · short quote · what confuses · concrete rewording) + a 3-line summary;
  "mostly clear" is a fine answer: don't invent issues.
- End with one line: **"Another review after the fixes? yes / no"**: yes if anything you flagged would change the text
  enough to need fresh eyes.

Agent A = the Guide (Guide.tsx + guide-data.ts). Agent B = the Tour (tour-steps.ts, targets only to picture the spotlight).

## 2. Check it's true (you, while they read)

Go through the Guide and Tour claim by claim and confirm each one in the code. The usual suspects:

| Claim | Where to check |
|---|---|
| keys (Alt+D, 1–6 tab order, R, Alt+S…) | `web/App.tsx` key handler (`ORDER`, `altKey` branch), footer `k(...)` list |
| score, spread, weights, "follow" | `server/moma.ts` (`weightedMedian`, `voteWeight`, `userChose`), `web/bits.tsx` score badge |
| blockers, nudges, refusals | `server/tasks.ts` (`blockerNudge`, `blockerRefusal`, `sweepBlockers`) |
| breaks, focus minutes, bank, overtime | `server/coach.ts`, `web/Tasks.tsx` (overtime) |
| settings names, ranges, defaults, where they live | `shared/settings.ts`, `web/Settings.tsx` (`SETTINGS_SECTIONS`) |
| UI labels ("Start by", "📝 + task", button names) | grep the label in `web/*.tsx`: the Guide uses the UI's own words, in [brackets] |
| day off, Retrox, Redox, Pond | `server/daysoff.ts`, `server/retrox.ts`, `web/Retrox.tsx`, `web/pondSim.ts` |

Also check the decisions agree: `wiki/decisions.md` (later D- wins). A claim the code contradicts is a bug in the
text (or in the code): note which.

## 2b. Nothing tied to an organisation (you, whole repo)

Grep every tracked and new file (`git ls-files -co --exclude-standard`, skip `package-lock.json`) for traces of a
workplace: company / client / team names, ticket-key-looking ids that aren't made-up examples, internal hostnames and
URLs, work paths (`D:\project`…), personal names or emails, and wording like "org rule", "company policy", "my
team", "at work we…". Read each hit in context; a generic product example is fine. Reword or remove the rest (code
comments, wiki and decisions included), then list them in the report.

## 3. Quizzes still match

```bash
npx tsx scripts/check-quizzes.ts            # stale guideHash list + the 🚩 count
npx tsx scripts/check-quizzes.ts --hashes   # each Guide section's current hash
```

For **every** question with `guide:` (stale or not), print `q` + the right choice and check:
- the right answer is still true in the code **and** said (or clearly implied) by its Guide section;
- no wrong choice has become true; the `explain` still holds (wording, labels, icons, numbers);
- the bracket rule holds in `q`, every choice and `explain`: each [UI word] is followed by its plain kind word
  ("the [🤐] icon"). Check every quiz file, not only `stagent.ts` (others can mention the app too);
- `guide:` points at the section that now holds the fact (sections get split or renamed).

Fix the question when it no longer matches: change it → `status: 'unverified'` (never set `'verified'` yourself), keep
`id` first and `verifierComment` right after `status` (`server/quizDev.ts` relies on that shape). A question only
stale because its section's wording moved, still true → just move its `guideHash` to the current one.

## 4. Fix, then read again

1. Verify each agent finding against the code before acting on it; drop ones that are wrong or a secret.
2. Edit the text. Splitting / reordering:
   - Tour order changes → renumber every `step:` in `guide-data.ts` (they are indexes).
   - A new Guide section → move the quizzes whose fact now lives there (`guide:`).
3. Run `npx tsx scripts/check-quizzes.ts && npx tsc -p . --noEmit && npm run build`. All three must pass.
4. **Read again with new agents** (fresh eyes, never the ones that saw the old text), same briefs, but only for the
   side(s) whose last reader answered **"Another review after the fixes? yes"**. A "no" side is done. At most 5
   rounds per side; then list what's left.

## 5. Report

Short, tables first:
- Tour: step · snag · fix. Guide: section · snag · fix.
- Truth: claims the code contradicted and which side you fixed (text or code: code changes need the user's go).
- Organisation scrub: what you found and how you reworded it (or "clean").
- Quizzes: changed (→ unverified), re-pointed, hashes moved.
- The checks you ran and whether they passed; nothing committed unless asked; remind them to refresh the page.
