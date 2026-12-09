// 🚩 Development switches. Flip one, then: page features → `npm run build` (the page is built) · server ones → restart.

export const FEATURES = {
  /** 🐠 the 👀 Meet everyone button above the Pond (one of every creature, rare ones too) */
  meetEveryone: false,
  /**
   * 🧩 a Verify / Unverify button on every quiz. It writes `status` (and, for VS-Stagent questions, the current Guide
   * `guideHash`) straight into web/quizzes/*.ts. Local development only: it edits the source files.
   */
  verifyQuiz: false,
  /**
   * ✨ testing the aura: every Pond creature has aura and a new event starts 5 s after the last one ends (the real Pond: never under a minute).
   * Your saved aura clock is left alone meanwhile; a tour's pond still never glows.
   */
  spamAura: false,
  /**
   * 💟 testing breaks (server: restart): the bank always shows full (⚙ max), so any break up to it can be taken from the
   * [💟] chip. Your real bank and 📊 Stats are left alone: a test break neither spends nor refunds minutes, nor logs.
   */
  freeBreaks: false,
  /**
   * 🪙 testing games (server: restart): coins never run out, and nothing a test game wins is saved: no win, no animal
   * in the Pond, no 🏅 badge (D-1054). The page just says which animal you'd have got.
   */
  freeCoins: false,
  /**
   * 📱 testing the notifier (Phase 29a, server: restart + `npm run build`): what would buzz your phone shows as a
   * notification on this PC instead (the page needs 🔔 Allow alarm). It still only fires while you're away from the PC:
   * no input for 3 min, or the screen locked (Win+L). 🔧 GET /api/notify shows what it thinks.
   */
  notifyTest: false,
  /**
   * ✴️ Claw Dash test mode (D-993): courses may use chunks and joints nobody has proven yet, the least-proven first;
   * your clean passes are written to web/games/claw-proofs.json, a panel under the game shows the coverage, and
   * Numpad 0 reports a problem (D-999). Off = a real course, joined only where you have proven it.
   */
  clawTest: false,
};
