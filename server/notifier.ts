import fs from 'node:fs';
import path from 'node:path';
import type { Snapshot } from '../shared/types.ts';
import { alarmLine } from '../shared/alarm.ts';
import { capLine, resetWords } from '../shared/capped.ts';
import { live } from '../shared/settings.ts';
import { DATA_DIR } from './paths.ts';
import { writeFileSafely } from './safeFile.ts';
import { state } from './state.ts';
import { on } from './events.ts';
import { deskReading, onDesk, startDesk, type DeskReading } from './desk.ts';

// 📱 The notifier (Phase 29a, wiki/devices.md, D-1066…D-1068, D-1081, D-1082, D-1086, D-1087)
// Works out, on the server, what deserves a buzz on your phone, and when:
// - what: 🦊 a session waits for you (finished / asks a permission / asks you something) + the 🔔 forgotten-click alarm
//   while it keeps waiting · 🎗️ a reminder coming due · 💟 a break that's over (not ended early) (D-1066)
// - only while you're away from the PC: no input for 3 min, or the screen locked (D-1067, D-1081). Going away sends a
//   catch-up of what started since your last input and still needs you; up to 3 one by one, more as one summary
//   (D-1068). While away, each new one goes at once. One notification per item: `tag` makes a repeat replace it
// - it reads the lens view (what the page shows): a session your lens hides never buzzes (D-1087); a hidden
//   reminder still does, without its text, like its card (D-551)
// - it names the kind of wait, never Claude's raw question (D-1086)
// What it has sent is saved (notify.json), so a restart never sends it again. Where a note goes (the phone, 29c; the
// PC page while testing, 🚩 notifyTest) is up to whoever listens with onNote().

export type NoteKind = 'wait' | 'alarm' | 'reminder' | 'break' | 'summary' | 'capped';
export interface Note {
  key: string; // one event; never sent twice
  tag: string; // one item; a newer note for it replaces the older one on the phone
  kind: NoteKind;
  at: number; // when it started needing you
  title: string;
  body: string;
  item?: string; // the session / task to open
  still?: string[]; // the tags still waiting, so the phone can close the rest (D-1081)
  cont?: 'auto' | 'now'; // ⛽ the notification's button: [▶ Auto cont] / [▶ Continue] (Android, D-1102)
}

export const AWAY_MS = 3 * 60_000; // away from the PC (D-1067): not 🛸 Moma's 30 min, not the 10-min "active" check
const WAKE_QUIET_MS = 60_000; // just woke up: look again before sending old news (D-1081)
const SUMMARY_OVER = 3; // a catch-up of more than this comes as one note (D-1068)
const KEEP_MS = 3 * 86_400_000;
const FILE = path.join(DATA_DIR, 'notify.json');

interface Saved {
  sent: Record<string, number>; // key → when sent
  seen: Record<string, number>; // a reminder's key → when we first saw its card (its "since")
  lastAlarmAt?: number;
}

let db: Saved = load();
let away: { since: number; leftAt: number } | undefined; // since = when we noticed, leftAt = your last input
let catchUp = false;
let lastStep = 0;
let quietUntil = 0;
let lastSnap: Snapshot | undefined;
let breaks: { at: number; min: number }[] = []; // 💟 over and not seen yet (no input since), not sent yet
let dirty = false;
const recent: (Note & { sentAt: number })[] = []; // for 🔧 GET /api/notify
const listeners: ((n: Note) => void)[] = [];

function load(): Saved {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return { sent: d.sent ?? {}, seen: d.seen ?? {}, lastAlarmAt: d.lastAlarmAt };
  } catch {
    return { sent: {}, seen: {} };
  }
}

function save(now: number): void {
  for (const m of [db.sent, db.seen]) for (const k of Object.keys(m)) if (now - m[k] > KEEP_MS) delete m[k];
  try {
    writeFileSafely(FILE, JSON.stringify(db));
  } catch (e) {
    console.error('📱 notify.json not saved:', e);
  }
}

export function onNote(fn: (n: Note) => void): void {
  listeners.push(fn);
}

/** 🦊 what kind of wait, never Claude's own words (D-1086) */
function waitKind(state: string, needsYou: string | undefined): string {
  if (state === 'done') return 'finished';
  return /permission(?!.*AskUserQuestion)/i.test(needsYou ?? '') ? 'asks a permission' : 'asks you something';
}

const reminderKey = (cardId: string) => {
  const r = state.reminders.find((x) => `remind|${x.id}` === cardId);
  return `rem|${cardId.slice(7)}|${Math.max(r?.lastFired ?? 0, r?.snoozeUntil ?? 0)}`; // snoozed and back = a new one
};

/** a reminder's card counts from when it first showed, at the PC or not: one you saw there isn't news when you leave */
function observe(snap: Snapshot, now: number): void {
  for (const c of snap.suggestions) if (c.nudge === 'reminder' && !db.seen[reminderKey(c.id)]) (db.seen[reminderKey(c.id)] = now), (dirty = true);
}

/** everything that needs you right now, as notes (not filtered by "sent" or "away" yet) */
export function pendingNotes(snap: Snapshot, now = Date.now()): Note[] {
  const out: Note[] = [];
  for (const s of snap.sessions) {
    if (s.archived) continue;
    for (const m of s.scheduled ?? []) {
      // ⏰ your message for later couldn't go in (D-1190)
      if (m.missed) out.push({ key: `late|${m.id}|${m.missedAt}`, tag: `late|${m.id}`, kind: 'summary', at: m.missedAt ?? now, title: `⏰ Not sent to ${s.animal.emoji} ${s.animal.name}`, body: `${m.missed === 'tab-closed' ? 'Its tab is closed on the PC' : m.missed}. · ${s.title ?? s.folder}`, item: s.id });
    }
    const c = s.capped;
    if (c?.missed === 'tab-closed') {
      // ⛽ Auto continue couldn't go in: its tab is closed (D-1100). Only the PC can reopen it
      out.push({ key: `capmiss|${s.id}|${c.missedAt}`, tag: s.id, kind: 'capped', at: c.missedAt ?? now, title: `⛽ ${s.animal.emoji} ${s.animal.name} couldn’t continue`, body: `Its tab is closed. On the PC: 💬 Prefill. · ${s.title ?? s.folder}`, item: s.id });
      continue;
    }
    if (c && s.state !== 'idle' && s.state !== 'ended') {
      // ⛽ capped: one note when you're away, no 🔔 alarm (D-1092), with its one button (D-1102)
      const b = capLine(c, now).button;
      out.push({
        key: `cap|${s.id}|${c.at}`,
        tag: s.id,
        kind: 'capped',
        at: c.at,
        title: `⛽ ${s.animal.emoji} ${s.animal.name} capped · ${resetWords(c, now)}`,
        body: `${c.auto ? 'Auto continue is on. ' : ''}${s.title ?? s.folder}`,
        item: s.id,
        ...(b === 'auto' || b === 'now' ? { cont: b } : {}),
      });
      continue;
    }
    if (!s.stateSince || (s.state !== 'needs-you' && s.state !== 'done')) continue;
    out.push({
      key: `wait|${s.id}|${s.stateSince}`,
      tag: s.id,
      kind: 'wait',
      at: s.stateSince,
      title: `${s.animal.emoji} ${s.animal.name} ${waitKind(s.state, s.needsYou)}`,
      body: s.title ?? s.folder,
      item: s.id,
    });
  }
  for (const c of snap.suggestions) {
    if (c.nudge !== 'reminder') continue;
    const key = reminderKey(c.id);
    out.push({ key, tag: c.id, kind: 'reminder', at: db.seen[key] ?? now, title: `🎗️ ${c.title}`, body: c.why });
  }
  for (const b of breaks) out.push({ key: `break|${b.at}`, tag: 'break', kind: 'break', at: b.at, title: '💟 Your break is over', body: `${b.min} min well spent. Back to it when you're ready.` });
  return out;
}

/** 🔔 the forgotten-click alarm (D-158), now kept here too: the oldest session that asks for you longer than ⚙
 *  alarmAfterMin, at most once per ⚙ alarmEveryMin overall. It replaces that session's own note (same tag). */
function alarmNote(snap: Snapshot, now: number): Note | undefined {
  if (db.lastAlarmAt && now - db.lastAlarmAt < live.alarmEveryMin * 60_000) return undefined;
  const w = snap.sessions
    .filter((s) => s.state === 'needs-you' && !s.archived && s.stateSince && now - s.stateSince > live.alarmAfterMin * 60_000)
    .sort((a, b) => a.stateSince! - b.stateSince!)[0];
  if (!w) return undefined;
  const min = Math.round((now - w.stateSince!) / 60_000);
  return { key: `alarm|${w.id}|${now}`, tag: w.id, kind: 'alarm', at: now, title: alarmLine(w.animal.emoji, w.animal.name, min, now), body: w.title ?? w.folder, item: w.id };
}

function send(n: Note, now: number): void {
  db.sent[n.key] = now;
  recent.unshift({ ...n, sentAt: now });
  recent.length = Math.min(recent.length, 20);
  for (const fn of listeners) {
    try {
      fn(n);
    } catch (e) {
      console.error('📱 a note listener failed:', e);
    }
  }
}

/**
 * One look: called after every rebuild (at least every 10 s) and on every away-check reading. `d` = the latest desk
 * reading (undefined = unknown → never away).
 */
export function notifyStep(snap: Snapshot | undefined = lastSnap, now = Date.now(), d: DeskReading | undefined = deskReading(now)): Note[] {
  if (snap) lastSnap = snap;
  if (lastStep && now - lastStep > 2 * 60_000) quietUntil = now + WAKE_QUIET_MS; // the clock jumped: the PC slept
  lastStep = now;
  if (lastSnap) observe(lastSnap, now);
  const isAway = !!d && now >= quietUntil && (d.locked || d.idleMs >= AWAY_MS);
  if (!isAway) {
    away = undefined; // back (or unknown): nothing more is sent, old news stays old
    if (d) breaks = breaks.filter((b) => b.at >= now - d.idleMs - 1000); // a break over before your last input: you saw it
    if (dirty) (dirty = false), save(now);
    return [];
  }
  if (!away) (away = { since: now, leftAt: now - (d?.idleMs ?? 0) }), (catchUp = true);
  if (!lastSnap) return [];
  const all = pendingNotes(lastSnap, now);
  const still = all.map((n) => n.tag);
  const fresh = all.filter((n) => !db.sent[n.key] && n.at >= away!.leftAt - 1000);
  const alarm = alarmNote(lastSnap, now);
  if (alarm) {
    db.lastAlarmAt = now;
    const i = fresh.findIndex((n) => n.tag === alarm.tag);
    if (i >= 0) fresh.splice(i, 1, alarm); // the alarm says more than "it waits"; its plain note counts as sent too
    else fresh.push(alarm);
    for (const n of all) if (n.tag === alarm.tag) db.sent[n.key] ??= now;
  }
  const out: Note[] = [];
  if (catchUp && fresh.length > SUMMARY_OVER) {
    const sum: Note = { key: `summary|${now}`, tag: 'summary', kind: 'summary', at: now, title: `${fresh.length} things wait for you`, body: fresh.map((n) => n.title).join(' · '), still };
    for (const n of fresh) db.sent[n.key] = now;
    send(sum, now);
    out.push(sum);
  } else
    for (const n of fresh) {
      const m = { ...n, still };
      send(m, now);
      out.push(m);
    }
  catchUp = false;
  if (breaks.length) breaks = breaks.filter((b) => !db.sent[`break|${b.at}`]);
  if (out.length || alarm || dirty) (dirty = false), save(now);
  return out;
}

/** 🔧 for GET /api/notify: what the notifier thinks right now */
export function notifierView(now = Date.now()) {
  const d = deskReading(now);
  return {
    desk: d ? { idleS: Math.round(d.idleMs / 1000), locked: d.locked, ageS: Math.round((now - d.at) / 1000) } : null,
    away: away ? { sinceS: Math.round((now - away.since) / 1000), leftS: Math.round((now - away.leftAt) / 1000) } : null,
    awayAfterS: AWAY_MS / 1000,
    pending: lastSnap ? pendingNotes(lastSnap, now).map((n) => ({ title: n.title, sent: !!db.sent[n.key] })) : [],
    recent: recent.map(({ title, body, kind, sentAt }) => ({ title, body, kind, agoS: Math.round((now - sentAt) / 1000) })),
  };
}

/** for tests: forget the in-memory state (not the file) */
export function resetNotifier(): void {
  db = load();
  away = undefined;
  catchUp = false;
  lastStep = 0;
  quietUntil = 0;
  lastSnap = undefined;
  breaks = [];
  dirty = false;
  recent.length = 0;
}

/** 💟 a break ended: over on its own = news; ended early (🚑) = you were there */
export function breakOver(at: number, min: number, early: boolean, now = Date.now(), d: DeskReading | undefined = deskReading(now)): Note[] {
  if (early) return (breaks = []), [];
  breaks.push({ at, min });
  return notifyStep(undefined, now, d);
}

export function initNotifier(): void {
  on((e) => e.type === 'break:end' && breakOver(e.at, e.min, e.early));
  onDesk(() => notifyStep());
  startDesk();
}
