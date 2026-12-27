import { useEffect, useState } from 'react';
import { LIMITS, resetsText, usageColor } from '../../shared/usage.ts';
import type { UsageLimits } from '../../shared/types.ts';
import { post } from './api.ts';

// 📱 ⛽ How much of Claude's limits is used (D-1185): opening this tab asks for fresh numbers, which costs no tokens

const OLD_MS = 2 * 60_000;

export function UsageCard({ usage, say, onStatus }: { usage?: UsageLimits; say: (text: string, bad?: boolean) => void; onStatus: (status: number) => boolean }) {
  const [asking, setAsking] = useState(false);
  const check = async (byHand: boolean) => {
    setAsking(true);
    try {
      const r = await post('/phone/api/usage', {});
      if (!onStatus(r.status) && !r.body.ok && byHand) say(r.body.message ?? 'That didn’t work.', true);
    } catch {
      if (byHand) say('Can’t reach your PC (Tailscale off?)', true);
    } finally {
      setAsking(false);
    }
  };
  useEffect(() => {
    if (!usage || Date.now() - usage.at > OLD_MS) void check(false);
  }, []);
  const minutes = usage ? Math.floor((Date.now() - usage.at) / 60_000) : 0;
  return (
    <section className="card">
      <h2>⛽ Claude’s limits</h2>
      {!usage && <p className="muted">{asking ? 'Asking Claude…' : 'No numbers yet.'}</p>}
      {usage &&
        LIMITS.map(([key, name]) => {
          const limit = usage[key];
          return (
            limit && (
              <div key={key} className="limit">
                <div className="limit-line">
                  <span>
                    {name} <b>{limit.pct}%</b>
                  </span>
                  <span className="muted small">{resetsText(limit)}</span>
                </div>
                <div className="limit-bar" role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={limit.pct}>
                  <span style={{ width: `${Math.min(100, limit.pct)}%`, background: usageColor(limit.pct) }} />
                </div>
              </div>
            )
          );
        })}
      <div className="chips">
        <button className="pill" disabled={asking} onClick={() => check(true)}>
          {asking ? 'Asking Claude…' : '↻ Check now'}
        </button>
        {usage && !asking && <span className="muted small">{minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`}</span>}
      </div>
    </section>
  );
}
