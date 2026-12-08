import type { PageEvent } from '../shared/events.ts';
import { demo } from './demo.ts';

// 📣 A fact only the page sees (a Pond click, a quiz answer…), reported to the server's event bus (D-822). Fire and
// forget: nothing waits for it, and a failure is silent. The tour's demo data never reports anything.

export function emit(e: PageEvent): void {
  if (demo.on) return;
  void fetch('/api/event', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e) }).catch(() => {});
}
