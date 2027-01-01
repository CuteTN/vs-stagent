# 🩹 Lessons

One line each: what to check so it doesn't happen again.

- **A hook that looks like the user may be Claude itself.** `UserPromptSubmit` also fires when a background job or agent ends (its text starts with `<task-notification>`). Check who wrote it before you clear or count anything (D-1191).
- **A test of a bug fix must fail on the old code.** Run it there once: the first test of the false "done" passed on the broken code too (D-1182).
- **Silence isn't "nothing happened".** Anything slower than 2 s shows that it's running, where the user looks; a live line needs a watchdog (D-1106, D-1192).
- **A button says what happens ("Send at 7:41pm"), never "Set"**, and no other big button that does something else stays next to a half-made choice (D-1193).
- **A test that keeps failing "for another reason" may be measuring a real slowness.** The session test failed because `tasklist` took 40 s, and that held up every refresh of the app too (D-1198).
- **Before restarting the real VS-Stagent, look for open question and permission cards:** with the older hook (before D-1201) a restart takes them off the phone for good, only the PC can answer them then. Say so in the question that asks for the restart (D-1199).
- **Check a live view against a real, long turn, not only against records we wrote ourselves:** our test wrote every message the way we expected, so the notes Claude Code keeps in another shape went missing unseen (D-1200).
