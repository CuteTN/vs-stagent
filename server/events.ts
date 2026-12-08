import type { AppEvent } from '../shared/events.ts';

// 📣 The in-process event bus (D-822): business code calls `emit(fact)` and moves on. Listeners run later (a microtask),
// each in its own try/catch, so a listener's bug or slowness can never break or delay what emitted it (a win stays a win).

type Listener = (e: AppEvent) => void;
const listeners: Listener[] = [];

export function on(fn: Listener): void {
  listeners.push(fn);
}

export function emit(e: AppEvent): void {
  if (!listeners.length) return;
  queueMicrotask(() => {
    for (const fn of listeners) {
      try {
        fn(e);
      } catch (err) {
        console.error(`📣 a listener failed on "${e.type}":`, err);
      }
    }
  });
}
