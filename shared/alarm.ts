// 🔔 The forgotten-click alarm's lines (D-158), shared by the PC page's alarm (web/Coach.tsx) and the 📱 notifier
// (server/notifier.ts, D-1082), so both say it the same way.
export const ALARM_LINES = [
  (e: string, n: string, m: number) => `${e} ${n} has waited ${m} min for one click. One. Click.`,
  (e: string, n: string, m: number) => `${e} ${n}: ${m} min on hold. Your call is important to it.`,
  (e: string, n: string, m: number) => `${e} ${n}, ${m} min without you. It started drafting your eulogy.`,
  (e: string, n: string, m: number) => `${e} ${n} has waited ${m} min. Glaciers have shipped faster.`,
];

/** one line per minute, so two alarms a minute apart don't repeat themselves */
export const alarmLine = (emoji: string, name: string, min: number, now = Date.now()) => ALARM_LINES[Math.floor(now / 60_000) % ALARM_LINES.length](emoji, name, min);
