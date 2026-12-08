// 🌀 Spinning session (Phase 20, D-628, D-639): visual only. No alarm, never moves the card, never on a card's first row.
import type { Spinning } from '../shared/types.ts';
import { ago } from './bits.tsx';

/** tokens, not dollars: the transcript only has token counts, and model prices change */
export const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export function SpinChip({ s, now }: { s: Spinning; now: number }) {
  return (
    <span className="spin-chip" title={`Looks like Claude is going in circles: ${s.why}. Worth a look.`}>
      🌀 spinning {ago(s.since, now)} · {tok(s.tokens)} tokens
    </span>
  );
}
