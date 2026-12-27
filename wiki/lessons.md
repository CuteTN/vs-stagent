# 🩹 Lessons

One line each: what to check so it doesn't happen again.

- **A hook that looks like the user may be Claude itself.** `UserPromptSubmit` also fires when a background job or agent ends (its text starts with `<task-notification>`). Check who wrote it before you clear or count anything (D-1191).
- **A test of a bug fix must fail on the old code.** Run it there once: the first test of the false "done" passed on the broken code too (D-1182).
- **Silence isn't "nothing happened".** Anything slower than 2 s shows that it's running, where the user looks; a live line needs a watchdog (D-1106, D-1192).
- **A button says what happens ("Send at 7:41pm"), never "Set"**, and no other big button that does something else stays next to a half-made choice (D-1193).
