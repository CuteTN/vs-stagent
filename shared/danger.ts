// 🧨 Danger zone (Phase 21, D-660…D-680): what can be cleared, and the typed phrase that unlocks each button.

export const DANGER_KINDS = ['tasks', 'sessions', 'wins', 'stats', 'moma', 'days', 'tags', 'retrox', 'redox', 'lazer', 'logs', 'loose'] as const;
export type DangerKind = (typeof DANGER_KINDS)[number];

/** one line each on the ⚙ list (D-667); `goes` = what the popup lists before you type (D-671) */
export const DANGER_LABEL: Record<DangerKind, { label: string; goes: string }> = {
  tasks: { label: '📝 Tasks', goes: 'every task, its steps, the 🗑 trash and your 📬 brain-dump notes' },
  sessions: { label: '🦊 Session marks', goes: 'animals, tags, archive marks, recaps, drafts and 📍 notes on your Claude sessions. Your Claude chats stay; every session shows up again, unarchived, as on a fresh install (🛸 Moma then recaps the open ones, if she is on)' },
  wins: { label: '🏆 Wins + 🐠 Pond', goes: 'every win, the Pond animals, their aura, the 🗿 keepsakes and the ❤️‍🔥 streak' },
  stats: { label: '📊 Stats + ⏱ time + 👻 ghosts', goes: 'the 📊 Stats history, the time spent per item, and every 👻 ghost' },
  moma: { label: "🛸 Moma's memory", goes: "her scores, what she learned from your picks, steering notes, 🧠 blind spots, her \"Nah\" lists and the 🎃 trick-of-the-week history" },
  days: { label: '⛱️ Days off + 💤 bedtimes + 🎗️ reminders', goes: 'every day off, past bedtimes and your own reminders' },
  tags: { label: '🏷️ Tags + 🕶️ lenses', goes: 'every tag (taken off every item) and every lens' },
  retrox: { label: '🪬 Retrox', goes: 'every retro and his chats' },
  redox: { label: '♾️ Redox', goes: 'every Redox profile, and the redox skill files in your Claude skills folder' },
  lazer: { label: '👽 Lazer', goes: 'his chat, his memory (like [👽 New Lazer]) and your 🪪 About me' },
  logs: { label: '🕰️ Logs', goes: 'the audit log, the hooks log and the crew inputs' },
  loose: { label: '🫧 Loose ends', goes: 'the [Ignore forever] file lists' },
};

export const PHRASE_RESET = 'Reset default';
export const PHRASE_HOOKS = 'Remove hook';
/** D-678: all 12 ticked → "Clear everything", fewer → "Clear selected" */
export const clearPhrase = (kinds: readonly DangerKind[]) => (DANGER_KINDS.every((k) => kinds.includes(k)) ? 'Clear everything' : 'Clear selected');
/** D-680: capitals and extra spaces don't matter */
export const phraseOk = (typed: unknown, phrase: string) => typeof typed === 'string' && typed.trim().replace(/\s+/g, ' ').toLowerCase() === phrase.toLowerCase();
export const cleanKinds = (raw: unknown): DangerKind[] => (Array.isArray(raw) ? DANGER_KINDS.filter((k) => raw.includes(k)) : []);
