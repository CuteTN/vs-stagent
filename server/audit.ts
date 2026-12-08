import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.ts';
import { state } from './state.ts';

// 🕰️ The audit log (D-508, D-553): every meaningful change to a task or session, with its time, for 🪬 Retrox.
// One JSON line per change, a new file per day, never in state.json (it would only grow). Not logged: opening a
// link, moving the link highlight, anything that only looks. A deleted item's lines stay until the cap cuts them.

const DIR = path.join(DATA_DIR, 'audit');
const dayKey = (t: number) => new Date(t).toLocaleDateString('en-CA'); // YYYY-MM-DD, local
const FILE_RE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

export interface AuditLine {
  t: number;
  id: string; // the task / session
  op: string; // 'state' · 'title' · 'notes' · 'checkpoint' · 'due' · 'repeat' · 'priority' · 'tags' · 'link+' · 'link-' · 'step+' · 'step✓' · 'step↩' · 'step-rename' · 'step-move' · 'step-' · 'block' · 'unblock' · 'created' · 'deleted' · 'restored' …
  [k: string]: unknown;
}

export function audit(id: string, op: string, data: Record<string, unknown> = {}): void {
  const t = Date.now();
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.appendFileSync(path.join(DIR, `${dayKey(t)}.jsonl`), JSON.stringify({ t, id, op, ...data }) + '\n');
  } catch (e) {
    console.warn(`[audit] couldn't write: ${(e as Error).message}`); // a lost history line never blocks the change itself
  }
}

/** One item's history, oldest first (🪬 Retrox reads it via `stagent retro item`). */
export function readAudit(id: string): AuditLine[] {
  let files: string[];
  try {
    files = fs.readdirSync(DIR).filter((f) => FILE_RE.test(f)).sort();
  } catch {
    return [];
  }
  const out: AuditLine[] = [];
  for (const f of files)
    for (const line of fs.readFileSync(path.join(DIR, f), 'utf8').split('\n')) {
      if (!line.includes(id)) continue; // cheap skip before parsing
      try {
        const x = JSON.parse(line) as AuditLine;
        if (x.id === id) out.push(x);
      } catch {
        /* a half-written line from a crash: skip it */
      }
    }
  return out;
}

/** 🕰️ the [🕰️ History] list on a card: newest first. A task's own lines plus its sessions', each session's line
 *  marked with its animal (the same merge 🪬 Retrox reads). Capped: the list is for looking, not for archaeology. */
export function itemHistory(id: string, max = 300): (AuditLine & { who?: string })[] {
  const sessions = state.tasks[id] ? Object.entries(state.sessions).filter(([, m]) => m.taskId === id).map(([s]) => s) : [];
  const name = (sid: string) => {
    const a = state.sessionAnimals[sid];
    return a ? `${a.emoji} ${a.name}` : 'a session';
  };
  const out = [...readAudit(id), ...sessions.flatMap((s) => readAudit(s).map((l) => ({ ...l, who: name(s) })))];
  return out.sort((a, b) => b.t - a.t).slice(0, max);
}

/** At startup: day files older than the ⚙ cap (months) go. Whole files only, old ones are never rewritten. */
export function pruneAudit(): void {
  const cut = new Date();
  cut.setMonth(cut.getMonth() - state.settings.auditMonths);
  const oldest = dayKey(cut.getTime());
  try {
    for (const f of fs.readdirSync(DIR)) {
      const m = f.match(FILE_RE);
      if (m && m[1] < oldest) fs.unlinkSync(path.join(DIR, f));
    }
  } catch {
    /* no log yet */
  }
}
