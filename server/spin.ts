// 🌀 Spinning session (Phase 20, D-628, D-629, D-639): Claude going in circles while you think it's working.
// A plain rule over the transcript tail, no AI. Visual only: never an alarm, never moves the card.
import type { Spinning } from '../shared/types.ts';
import type { SpinTrace } from './transcripts.ts';

const REPEAT_WINDOW = 10 * 60_000; // the same failure 3× within 10 min
const REPEATS = 3;
const NO_FILE = 15 * 60_000; // or: still burning tokens, no file changed for 15 min

/** `after` = your last prompt: failures before it are old news, you already answered them */
export function spinningOf(trace: SpinTrace | undefined, working: boolean, after: number, now = Date.now()): Spinning | undefined {
  if (!trace || !working) return undefined;
  const tokensSince = (t: number) => trace.tokens.reduce((n, x) => (x.at >= t ? n + x.tok : n), 0);

  // (a) the same failing call, or the same error from different calls
  const recent = trace.fails.filter((f) => f.at > after && f.at >= now - REPEAT_WINDOW);
  for (const key of ['call', 'err'] as const) {
    const groups = new Map<string, number[]>();
    for (const f of recent) if (f[key] && f[key] !== '?') groups.set(f[key], [...(groups.get(f[key]) ?? []), f.at]);
    for (const ats of groups.values()) {
      if (ats.length < REPEATS) continue;
      const since = ats[0];
      return { since, tokens: tokensSince(since), why: key === 'call' ? `the same tool call failed ${ats.length}×` : `the same error ${ats.length}×` };
    }
  }

  // (b) still going, nothing written: 15 min since the last file change (or your prompt, if later)
  const since = Math.max(trace.fileAt ?? 0, after);
  if (since && now - since >= NO_FILE) {
    const tokens = tokensSince(since);
    // "climbing": Claude kept replying in the last few minutes, not just one long tool call
    if (tokens > 0 && trace.tokens.some((x) => x.at >= now - 5 * 60_000)) return { since, tokens, why: 'no file changed' };
  }
  return undefined;
}
