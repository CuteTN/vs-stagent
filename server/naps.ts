import { NAP_WRAP_UP } from '../shared/settings.ts';
import { emit } from './events.ts';
import { saveState, state } from './state.ts';
import { logNap } from './stats.ts';

// 🎐 "Going through" a nap (D-859, D-862): no work in its last 3/4. The first quarter is for wrapping up. Checked once a
// minute: a task in ⏳ doing, or a prompt / task action logged in 📊, inside the watched part = work. When the nap ends
// it's logged for 📊 Stats (D-863) and reported on the 📣 bus. A nap the app wasn't running for is never judged.

const dayKey = (t: number) => new Date(t).toLocaleDateString('en-CA');
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();

export function checkNaps(now = Date.now()): void {
  const day = dayKey(now);
  if (state.napWatch?.day !== day) state.napWatch = { day, worked: {}, done: [] };
  const w = state.napWatch;
  const doing = Object.values(state.tasks).some((t) => t.state === 'doing');
  let dirty = false;
  for (const n of state.settings.naps) {
    const from = at(day, n.from), to = at(day, n.to), key = `${n.from}-${n.to}`;
    if (!(to > from) || w.done.includes(key)) continue;
    const watchFrom = from + (to - from) * NAP_WRAP_UP;
    if (now < watchFrom) continue;
    if (!(key in w.worked) && now >= to) ((w.done = [...w.done, key]), (dirty = true)); // ended before the app saw it: never judged
    if (w.done.includes(key)) continue;
    if (!(key in w.worked)) ((w.worked[key] = false), (dirty = true)); // the app saw this nap's watched part start
    const acted = state.stats?.act.some((x) => x.kind !== 'jump' && x.t >= watchFrom && x.t < Math.min(now, to));
    if (!w.worked[key] && ((doing && now < to) || acted)) ((w.worked[key] = true), (dirty = true));
    if (now >= to) {
      w.done.push(key);
      const through = !w.worked[key];
      logNap(day, n.from, n.to, through);
      emit({ type: 'nap:end', day, from: n.from, to: n.to, through });
      dirty = true;
    }
  }
  if (dirty) saveState();
}
