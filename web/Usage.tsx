// ⛽ Claude's plan limits (Phase 20, D-635, D-648…D-650): footer line + "turn Moma off?" notice. No header chip:
// the header is full (D-650). As fresh as the last Claude run of ours, or your last click on it (D-1185): the line says how old.
import type { Settings } from '../shared/settings.ts';
import type { UsageLimits, UsageWindow } from '../shared/types.ts';
import { useState } from 'react';
import { ago, hhmm, post } from './bits.tsx';

const STALE_MS = 30 * 60_000; // D-649: dimmed after 30 min with no fresh run

const resetText = (w: UsageWindow | undefined, now: number): string => {
  if (!w?.resetsAt) return '';
  const d = new Date(w.resetsAt);
  // within a day → the time; later → the weekday too (the weekly window resets days away)
  return w.resetsAt - now < 20 * 3_600_000 ? hhmm(w.resetsAt) : `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${hhmm(w.resetsAt)}`;
};

export function usageOver(u: UsageLimits | undefined, s: Settings): { which: string; pct: number; resets: string } | undefined {
  if (!u) return undefined;
  const now = Date.now();
  if (u.fiveHour && u.fiveHour.pct >= s.limitWarn5h) return { which: '5-hour', pct: u.fiveHour.pct, resets: resetText(u.fiveHour, now) };
  if (u.week && u.week.pct >= s.limitWarnWeek) return { which: 'weekly', pct: u.week.pct, resets: resetText(u.week, now) };
  return undefined;
}

const tip = (u: UsageLimits, now: number) =>
  [
    u.fiveHour && `5-hour limit: ${u.fiveHour.pct}% used${u.fiveHour.resetsAt ? `, resets ${resetText(u.fiveHour, now)}` : ''}`,
    u.week && `Weekly limit: ${u.week.pct}% used${u.week.resetsAt ? `, resets ${resetText(u.week, now)}` : ''}`,
    `Measured ${ago(u.at, now) === 'just now' ? 'just now' : `${ago(u.at, now)} ago`}${u.source === 'cache' ? ' (Claude’s own saved copy)' : u.source === 'asked' ? '' : ', on the last Claude run'}. Click to ask Claude for the newest numbers: it costs no tokens.`,
  ]
    .filter(Boolean)
    .join('\n');

/** footer: both windows + the age; dim once old, red at the ⚙ warning line (the job the header chip had, D-650) */
export function UsageLine({ usage, settings, now }: { usage?: UsageLimits; settings: Settings; now: number }) {
  const [asking, setAsking] = useState(false);
  if (!usage) return null;
  const check = () => (setAsking(true), void post('/api/usage/check', {}).catch(() => undefined).finally(() => setAsking(false)));
  const part = (label: string, w?: UsageWindow) => w && `${label} ${w.pct}%${w.resetsAt ? ` (resets ${resetText(w, now)})` : ''}`;
  const stale = now - usage.at > STALE_MS;
  const hot = !!usageOver(usage, settings);
  return (
    <button className={`usage-line ${stale ? 'stale' : ''} ${hot ? 'hot' : ''}`} title={tip(usage, now)} disabled={asking} onClick={check}>
      ⛽ {[part('5-hour', usage.fiveHour), part('weekly', usage.week)].filter(Boolean).join(' · ')} · {asking ? 'asking Claude…' : ago(usage.at, now) === 'just now' ? 'just now' : `${ago(usage.at, now)} ago`}
    </button>
  );
}
