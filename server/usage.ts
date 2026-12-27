// ⛽ Claude's plan limits (Phase 20, D-634, D-635, D-648, D-649).
// Spike S16: every stream-json run prints a `rate_limit_event` with both windows, live from the API's headers.
// We never start a run just to refresh it (that would spend the very limit we're watching).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UsageLimits, UsageWindow } from '../shared/types.ts';
import { emit } from './events.ts';
import { saveState, state } from './state.ts';

let onChange: () => void = () => {};
export const onUsageChange = (fn: () => void) => (onChange = fn);

/** `resetsAt` comes in epoch SECONDS in the event (S16) */
const win = (w: any, scale: number): UsageWindow | undefined =>
  w && typeof w.utilization === 'number'
    ? { pct: Math.round(w.utilization * scale), ...(typeof w.resetsAt === 'number' ? { resetsAt: w.resetsAt * 1000 } : {}) }
    : undefined;

/** a window past its reset is really 0 %, whatever it last said */
const pctNow = (w: UsageWindow | undefined, now: number) => (!w || (w.resetsAt && w.resetsAt <= now) ? 0 : w.pct);

/** ⛽ reports a window only when it crosses 100 %, not on every read that still says so */
function noteLimits(before: UsageLimits | undefined, after: UsageLimits): void {
  const now = Date.now();
  if (pctNow(before?.fiveHour, now) < 100 && pctNow(after.fiveHour, now) >= 100) emit({ type: 'usage:limit-hit', which: '5-hour' });
  if (pctNow(before?.week, now) < 100 && pctNow(after.week, now) >= 100) emit({ type: 'usage:limit-hit', which: 'weekly' });
}

/** Feed every stream-json line here; only `rate_limit_event` matters. Returns true when it was one. */
export function noteStreamLine(m: any): boolean {
  if (m?.type !== 'rate_limit_event') return false;
  const w = m.rate_limit_info?.unifiedWindows;
  if (!w) return true; // API-key / 3rd-party logins: no plan windows → ⛽ stays hidden
  // utilization is a 0–1 fraction here, but 0–100 in Claude's own cache: one trap, two scales
  const fiveHour = win(w.five_hour, 100);
  const week = win(w.seven_day, 100);
  if (!fiveHour && !week) return true;
  const before = state.usage;
  state.usage = { ...(fiveHour && { fiveHour }), ...(week && { week }), at: Date.now(), source: 'run' };
  noteLimits(before, state.usage);
  saveState();
  onChange();
  return true;
}

/** the shape in Claude's cache and in its `get_usage` answer: 0–100, the reset as a date */
const fromPercent = (w: any): UsageWindow | undefined => {
  if (!w || typeof w.utilization !== 'number') return undefined;
  const t = w.resets_at ? Date.parse(w.resets_at) : NaN;
  return { pct: Math.round(w.utilization), ...(Number.isFinite(t) ? { resetsAt: t } : {}) };
};

/** the answer to checkUsage() (D-1185); false = this login has no plan limits */
export function noteUsageAnswer(limits: any): boolean {
  const fiveHour = fromPercent(limits?.five_hour);
  const week = fromPercent(limits?.seven_day);
  if (!fiveHour && !week) return false;
  const before = state.usage;
  state.usage = { ...(fiveHour && { fiveHour }), ...(week && { week }), at: Date.now(), source: 'asked' };
  noteLimits(before, state.usage);
  saveState();
  onChange();
  return true;
}

/** Claude's own cache (`cachedUsageUtilization`): undocumented and often a day old (S16), so only a fallback. */
let cacheReadAt = 0;
function fromClaudeCache(): UsageLimits | undefined {
  if (Date.now() - cacheReadAt < 5 * 60_000) return undefined;
  cacheReadAt = Date.now();
  const file = process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, '.claude.json') : path.join(os.homedir(), '.claude.json');
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8')).cachedUsageUtilization;
    const u = c?.utilization;
    if (!u || typeof c.fetchedAtMs !== 'number') return undefined;
    const fiveHour = fromPercent(u.five_hour);
    const week = fromPercent(u.seven_day);
    return fiveHour || week ? { ...(fiveHour && { fiveHour }), ...(week && { week }), at: c.fetchedAtMs, source: 'cache' } : undefined;
  } catch {
    return undefined;
  }
}

/** What the snapshot shows: the newest of ours and Claude's cache. A window past its reset reads 0% (it really is). */
export function usageView(now = Date.now()): UsageLimits | undefined {
  const cache = fromClaudeCache();
  if (cache && (!state.usage || cache.at > state.usage.at)) (noteLimits(state.usage, cache), (state.usage = cache));
  const u = state.usage;
  if (!u) return undefined;
  const fresh = (w?: UsageWindow) => (w && w.resetsAt && w.resetsAt <= now ? { pct: 0 } : w);
  return { ...u, fiveHour: fresh(u.fiveHour), week: fresh(u.week) };
}
