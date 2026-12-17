import type { CappedView, Snapshot } from '../shared/types.ts';
import { cappedAct } from './capped.ts';
import { live } from '../shared/settings.ts';
import { lazerQueue } from './lazerApi.ts';
import { meta, saveState } from './state.ts';
import { taskAction } from './tasks.ts';
import { endBreak, takeBreak } from './coach.ts';
import { dumpAdd } from './brainDump.ts';
import { ghostStart, ghostStop } from './ghosts.ts';
import { pageSeen } from './moma.ts';

// 📱 The phone page's data + its 5 actions (Phase 29d, D-1075…D-1077, D-1089). It reads the lens view (what the PC
// page shows: D-1087), and keeps it short: what waits for you, the top of the queue, your 💟 bank, and what the
// actions need. The rest stays on the PC. Never Claude's raw question (D-1086): a kind of wait instead.

const waitWhat = (state: string, needsYou?: string) => (state === 'done' ? 'finished' : /permission/i.test(needsYou ?? '') ? 'asks a permission' : 'asks you something');

/** 📱 each live session's state, in the PC card's words (never Claude's own text, D-1086). Order: what wants you first */
const STATES: Record<string, { icon: string; word: string; rank: number }> = {
  'needs-you': { icon: '🔴', word: 'Needs you', rank: 0 },
  capped: { icon: '⛽', word: 'Capped', rank: 1 },
  done: { icon: '🟢', word: 'Done', rank: 2 },
  working: { icon: '🔵', word: 'Working', rank: 3 },
  background: { icon: '⏳', word: 'Background job', rank: 4 },
  idle: { icon: '⚪', word: 'Idle', rank: 5 },
};

export interface PhoneView {
  waiting: { id: string; emoji: string; name: string; what: string; title: string; since: number }[];
  reminders: { id: string; title: string }[];
  capped: { id: string; emoji: string; name: string; title: string; c: CappedView }[]; // ⛽ stopped by the usage limit (Phase 29e)
  sessions: { id: string; emoji: string; name: string; title: string; icon: string; word: string; since?: number }[]; // 📱 every live session + its state
  next: { id: string; kind: 'session' | 'task'; label: string; state: string; due?: string }[];
  doing: { id: string; title: string }[];
  bank: number; // 💟 minutes you can take now
  brk: { until: number; min: number } | null;
  ghost: { start: number } | null;
  dump: number; // 📬 notes waiting to be sorted
  at: number;
}

export function phoneView(snap: Snapshot): PhoneView {
  const waiting = snap.sessions
    .filter((s) => !s.archived && !s.capped && s.stateSince && (s.state === 'needs-you' || s.state === 'done'))
    .sort((a, b) => a.stateSince! - b.stateSince!)
    .map((s) => ({ id: s.id, emoji: s.animal.emoji, name: s.animal.name, what: waitWhat(s.state, s.needsYou), title: s.title ?? s.folder, since: s.stateSince! }));
  const capped = snap.sessions
    .filter((s) => !s.archived && s.capped)
    .sort((a, b) => a.capped!.at - b.capped!.at)
    .map((s) => ({ id: s.id, emoji: s.animal.emoji, name: s.animal.name, title: s.title ?? s.folder, c: s.capped! }));
  const sessions = snap.sessions
    .filter((s) => !s.archived && s.state !== 'ended')
    .map((s) => ({ s, st: STATES[s.capped ? 'capped' : s.state] ?? STATES.idle }))
    .sort((a, b) => a.st.rank - b.st.rank || (b.s.stateSince ?? 0) - (a.s.stateSince ?? 0))
    .map(({ s, st }) => ({ id: s.id, emoji: s.animal.emoji, name: s.animal.name, title: s.title ?? s.folder, icon: st.icon, word: st.word, ...(s.stateSince ? { since: s.stateSince } : {}) }));
  const waitIds = new Set([...waiting, ...capped].map((w) => w.id));
  const next = lazerQueue(snap)
    .items.filter((i) => !waitIds.has(i.id))
    .slice(0, 5)
    .map((i) => ({ id: i.id, kind: i.kind, label: i.label, state: i.state, ...(i.due ? { due: i.due } : {}) }));
  const c = snap.coach;
  return {
    waiting,
    reminders: snap.suggestions.filter((x) => x.nudge === 'reminder').map((x) => ({ id: x.id, title: x.title })),
    capped,
    sessions,
    next,
    doing: snap.tasks.filter((t) => t.state === 'doing' && !t.archived).map((t) => ({ id: t.id, title: t.title })),
    bank: Math.min(c.bank, live.bankMax),
    brk: c.brk ? { until: c.brk.until, min: c.brk.min } : null,
    ghost: snap.ghost?.active ? { start: snap.ghost.active.start } : null,
    dump: snap.brainDump?.length ?? 0,
    at: snap.generatedAt,
  };
}

export type PhoneAct = { ok: true; message?: string } | { ok: false; message: string };

/**
 * One tap on the phone. `snap` = the lens view: only what you can see there can be touched.
 * Every action keeps 🛸 Moma going (D-1089), but never counts as being at the PC (D-1081: the desk helper decides that).
 */
export function phoneAct(snap: Snapshot, body: Record<string, unknown>): PhoneAct {
  const id = String(body.id ?? '');
  const text = typeof body.text === 'string' ? body.text : undefined;
  pageSeen();
  switch (body.action) {
    case 'seen': {
      // 👁️ the card is read: "finished" / "needs you" stops nagging (the same as [Seen] on the PC)
      if (!snap.sessions.some((s) => s.id === id)) return { ok: false, message: 'That session isn’t there any more.' };
      meta(id).lastLookedAt = Date.now();
      saveState();
      return { ok: true };
    }
    case 'cont':
    case 'cont-cancel': {
      // ⛽ [▶ Auto cont] / [▶ Continue] / [✕], the same as on the PC card (D-1102)
      if (!snap.sessions.some((s) => s.id === id && s.capped)) return { ok: false, message: 'That session isn’t capped any more.' };
      const r = cappedAct(id, body.action === 'cont' ? 'auto' : 'cancel');
      return r.ok ? { ok: true, message: `⛽ ${r.message}` } : { ok: false, message: r.message };
    }
    case 'pause': {
      // ⏸ the task you're doing
      const t = snap.tasks.find((x) => x.id === id && x.state === 'doing');
      if (!t) return { ok: false, message: 'That task isn’t running.' };
      return taskAction(id, 'pause') ? { ok: true, message: `⏸ Paused: ${t.title}` } : { ok: false, message: 'It didn’t pause.' };
    }
    case 'break': {
      // 💟 from your bank, like the ticket on the PC
      const min = Math.floor(Number(body.min));
      if (snap.coach.brk) return { ok: false, message: 'A break is already running.' };
      if (!(min >= 1 && min <= snap.coach.bank)) return { ok: false, message: `You have ${snap.coach.bank} min in your bank.` };
      return takeBreak(min) ? { ok: true, message: `💟 ${min} min break. Enjoy it.` } : { ok: false, message: 'The break didn’t start.' };
    }
    case 'end-break':
      return endBreak() ? { ok: true, message: 'Break ended. Unused minutes went back to your bank.' } : { ok: false, message: 'No break is running.' };
    case 'dump': {
      // 📬 a thought out of your head, sorted later on the PC
      const n = dumpAdd(text);
      return typeof n === 'string' ? { ok: false, message: n } : { ok: true, message: '📬 In your brain dump.' };
    }
    case 'ghost-start': {
      // 👻 something pulled you away. Mid-break = work again: the phone asked first, the break ends (D-659)
      if (snap.coach.brk) endBreak();
      return ghostStart(text) ? { ok: true, message: '👻 Ghost started. Tap “It’s gone” when it is.' } : { ok: false, message: 'A ghost is already here.' };
    }
    case 'ghost-stop': {
      const r = ghostStop(text);
      return r ? { ok: true, message: `👻 Caught: ${r.min} min${r.reason ? `, ${r.reason}` : ''}.` } : { ok: false, message: 'No ghost right now.' };
    }
    default:
      return { ok: false, message: 'Unknown action.' };
  }
}
