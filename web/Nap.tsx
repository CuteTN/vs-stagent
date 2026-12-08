import type { Nap } from '../shared/settings.ts';
import type { TaskView } from '../shared/types.ts';
import { dur, post } from './bits.tsx';

// 🎐 Nap time (D-853): official breaks in the day, like lunch. A 🎐 sash on the header while one runs, and a card in the
// floating stack from the heads-up time until the nap ends. The card can't be closed, like the ⛱️ / 💟 ones: it's there
// to nag you off the app while the time is yours (user, 2026-11-30). It never starts a 💟 break or pauses anything by
// itself; the card's ⏸️ button is the one thing that does, and only when you click it.

const at = (now: number, hhmm: string) => {
  const d = new Date(now);
  d.setHours(+hhmm.slice(0, 2), +hhmm.slice(3), 0, 0);
  return d.getTime();
};

/** the nap running right now, if any */
export const napNow = (naps: Nap[] | undefined, now: number) => naps?.find((n) => at(now, n.from) <= now && now < at(now, n.to));

/** a nap that's running, else the next one starting within `warnMin` minutes */
const napShown = (naps: Nap[] | undefined, now: number, warnMin: number) =>
  napNow(naps, now) ?? naps?.find((n) => now < at(now, n.from) && at(now, n.from) - now <= warnMin * 60_000);

const mins = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

export function NapCard({ naps, warnMin, now, tasks }: { naps?: Nap[]; warnMin: number; now: number; tasks: TaskView[] }) {
  const n = napShown(naps, now, warnMin);
  if (!n) return null;
  const on = now >= at(now, n.from);
  const doing = tasks.find((t) => t.state === 'doing');
  return (
    <div className="toast nap-card">
      <span>
        🎐 <b>Nap time</b> {on ? `until ${n.to} · ${dur(mins(at(now, n.to) - now))} left` : `at ${n.from} · in ${dur(mins(at(now, n.from) - now))}`}
      </span>
      {doing && (
        <button className="btn" title={`Pause "${doing.title}" now`} onClick={() => void post('/api/task/action', { id: doing.id, action: 'pause' })}>
          ⏸️
        </button>
      )}
    </div>
  );
}
