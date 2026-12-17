import type { CappedView } from './types.ts';

// ⛽ Capped: the words the PC card, the phone page and the notification share (Phase 29e, D-1099, D-1102)

export const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();

/** "3:45pm" today, "Mon 12:00am" within the week, "Dec 20 3:00pm" further (D-1097) */
export function when(t: number, now = Date.now()): string {
  const d = new Date(t);
  if (d.toDateString() === new Date(now).toDateString()) return clock(t);
  if (t - now < 6 * 86_400_000) return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${clock(t)}`;
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${clock(t)}`;
}

/** "resets 3:45pm" · "reset at 3:45pm" (past) · "~resets 3:45pm" (a guess) · "reset time unknown" */
export function resetWords(c: Pick<CappedView, 'resetsAt' | 'guessed'>, now = Date.now()): string {
  if (!c.resetsAt) return 'reset time unknown';
  return c.resetsAt <= now ? `reset at ${when(c.resetsAt, now)}` : `${c.guessed ? '~' : ''}resets ${when(c.resetsAt, now)}`;
}

/**
 * What the ⛽ line says and which one button it offers (D-1102: ▶ on the buttons, never on the status text):
 * - 'auto'    [▶ Auto continue] (narrow: [▶ Auto cont]): continue at the reset
 * - 'now'     [▶ Continue]: the reset is past, it goes in right away
 * - 'cancel'  "Continue at 3:46pm" (plain text, so it doesn't look like a button) + [✕]
 * - 'prefill' its tab is closed: 💬 Prefill reopens it with `continue` typed in (D-1100)
 * - none      "Continuing…": it went in, waiting for the session to move
 */
export function capLine(c: CappedView, now = Date.now()): { text: string; button?: 'auto' | 'now' | 'cancel' | 'prefill' } {
  if (c.sentAt) return { text: 'Continuing…' };
  if (c.missed === 'tab-closed') return { text: 'Its tab is closed: it can’t continue by itself', button: 'prefill' };
  if (c.auto) return c.auto <= now ? { text: 'Continuing…' } : { text: `Continue at ${when(c.auto, now)}`, button: 'cancel' };
  const missed = c.missed ? `Couldn’t continue: ${c.missed}` : '';
  if (c.resetsAt && c.resetsAt <= now) return { text: missed || 'The limit has reset', button: 'now' };
  return { text: missed || (c.resetsAt ? '' : 'Reset time unknown: it tries again every hour'), button: 'auto' };
}

export const CAP_WORD = '⛽ Capped'; // D-1099
