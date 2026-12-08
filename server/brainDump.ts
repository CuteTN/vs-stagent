// 📬 Brain dump (D-770, D-781, D-782): random notes caught mid-work, kept exactly as typed, read back later.
// [→ task] turns one into a task. [👽 Sort] hands the pile to 👽 Lazer: he only PROPOSES task / 🎗️ reminder / bin per
// note (`stagent dump propose`); nothing happens until you tick it and click Apply ("you tick", D-781).
import { randomUUID } from 'node:crypto';
import { cleanHhmm } from '../shared/settings.ts';
import type { DumpNote, DumpProposal } from '../shared/types.ts';
import { addReminder } from './reminders.ts';
import { saveState, state } from './state.ts';
import { createTask, lastRefusal, updateTask } from './tasks.ts';
import { emit } from './events.ts';

const MAX_NOTE = 2_000;
const MAX_NOTES = 300;

const notes = () => (state.brainDump ??= []);
/** as typed: line breaks stay, only the ends are trimmed */
const asTyped = (v: unknown) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, MAX_NOTE) : '');
const find = (id: string) => notes().find((n) => n.id === id || (id.length >= 4 && n.id.startsWith(id)));

export const dumpView = (): DumpNote[] => notes();

export function dumpAdd(text: unknown): DumpNote | string {
  const t = asTyped(text);
  if (!t) return 'an empty note';
  const n: DumpNote = { id: `b-${randomUUID().slice(0, 6)}`, text: t, at: Date.now() };
  notes().unshift(n);
  state.brainDump = notes().slice(0, MAX_NOTES);
  saveState();
  emit({ type: 'dump:add', at: n.at });
  return n;
}

export function dumpEdit(id: string, text: unknown): boolean {
  const n = find(id);
  const t = asTyped(text);
  if (!n || !t) return false;
  n.text = t;
  delete n.proposal; // Lazer sorted the old words
  saveState();
  return true;
}

export function dumpRemove(id: string): DumpNote | undefined {
  const n = find(id);
  if (!n) return undefined;
  state.brainDump = notes().filter((x) => x !== n);
  saveState();
  return n;
}

/** [→ task]: the first line is the title (date words work, like quick-add), the rest goes to its notes */
export function dumpToTask(id: string, title?: string): { ok: boolean; message?: string; taskId?: string } {
  const n = find(id);
  if (!n) return { ok: false, message: 'no such note' };
  const [first, ...more] = n.text.split('\n');
  const t = createTask(title?.trim() || first);
  if (!t) return { ok: false, message: lastRefusal() ?? 'couldn’t make a task of that' };
  const rest = (title?.trim() ? n.text : more.join('\n')).trim();
  if (rest) updateTask(t.id, { notes: rest });
  dumpRemove(n.id);
  return { ok: true, taskId: t.id };
}

/** 👽 `stagent dump propose`: a suggestion only */
export function dumpPropose(id: string, p: any): { ok: boolean; message?: string } {
  const n = find(id);
  if (!n) return { ok: false, message: `no note "${id}": run \`dump\` for the ids` };
  const kind = p?.kind;
  if (kind !== 'task' && kind !== 'remind' && kind !== 'bin') return { ok: false, message: 'kind: task, remind or bin' };
  const text = typeof p.text === 'string' ? p.text.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  const why = typeof p.why === 'string' ? p.why.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
  const prop: DumpProposal = { kind, ...(text ? { text } : {}), ...(why ? { why } : {}) };
  if (kind === 'remind') {
    const time = cleanHhmm(p.time);
    if (!time) return { ok: false, message: 'a reminder needs a time, HH:MM (24 h)' };
    Object.assign(prop, { time, once: p.once === true });
  }
  n.proposal = prop;
  saveState();
  return { ok: true };
}

export function dumpUnpropose(id: string): boolean {
  const n = find(id);
  if (!n?.proposal) return false;
  delete n.proposal;
  saveState();
  return true;
}

/** the ticked proposals: task → a task, remind → a 🎗️ reminder, bin → gone. Each done note leaves the pile. */
export function dumpApply(ids: string[]): { ok: boolean; done: number; errors: string[] } {
  const errors: string[] = [];
  let done = 0;
  for (const id of ids) {
    const n = find(id);
    const p = n?.proposal;
    if (!n || !p) continue;
    if (p.kind === 'bin') dumpRemove(n.id);
    else if (p.kind === 'task') {
      const r = dumpToTask(n.id, p.text);
      if (!r.ok) {
        errors.push(`${p.text ?? n.text.slice(0, 40)}: ${r.message}`);
        continue;
      }
    } else {
      const r = addReminder({ text: p.text || n.text.split('\n')[0], time: p.time, once: p.once === true });
      if (typeof r === 'string') {
        errors.push(`${p.text ?? n.text.slice(0, 40)}: ${r}`);
        continue;
      }
      dumpRemove(n.id);
    }
    done++;
  }
  return { ok: !errors.length, done, errors };
}
