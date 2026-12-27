import { when } from './capped.ts';
import type { UsageLimits, UsageWindow } from './types.ts';

// ⛽ Claude's limits in words, for 👽 Lazer's chat and the phone (D-1185)

export const LIMITS: ['fiveHour' | 'week', string][] = [
  ['fiveHour', '5-hour limit'],
  ['week', 'Weekly limit'],
];

/** the bar's colours: blue at 0%, yellow at 70%, red at 100%, in between a mix of the two next to it (D-1194) */
const COLOR_STOPS: [percent: number, color: string][] = [
  [0, '#4da3ff'],
  [70, '#ffd23f'],
  [100, '#ff4d4d'],
];
export function usageColor(percent: number): string {
  const above = COLOR_STOPS.findIndex(([stop]) => percent <= stop);
  if (above < 0) return COLOR_STOPS.at(-1)![1];
  if (above === 0) return COLOR_STOPS[0][1];
  const [[fromPercent, from], [toPercent, to]] = [COLOR_STOPS[above - 1], COLOR_STOPS[above]];
  const share = Math.round(((percent - fromPercent) / (toPercent - fromPercent)) * 100);
  return `color-mix(in oklch, ${to} ${share}%, ${from})`; // oklch: halfway blue and yellow is a clear green, not grey
}

export const resetsText = (window: UsageWindow, now = Date.now()): string => (window.resetsAt && window.resetsAt > now ? `resets ${when(window.resetsAt, now)}` : 'not running now');

export const usageWords = (usage: UsageLimits, now = Date.now()): string => LIMITS.flatMap(([key, name]) => (usage[key] ? [`- ⛽ **${name}:** ${usage[key].pct}% used, ${resetsText(usage[key], now)}`] : [])).join('\n');
