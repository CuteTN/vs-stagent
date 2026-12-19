import fs from 'node:fs';
import path from 'node:path';
import { flowSteps, parseFlow } from '../web/flow.ts';
import { audit } from './audit.ts';
import type { RunLabel } from '../shared/types.ts';
import { DATA_DIR } from './paths.ts';
import { writeFileSafely } from './safeFile.ts';
import { state } from './state.ts';

// ▶️ A run of a ♾️ Redox flow (D-917…D-920): the chart a session fitted for one task, then each step's status while it
// runs. One file per run, so the live chart survives a refresh and a restart. The id comes from the time the chart was
// fitted and stays the same from fitting, through go, to the end and the cleanup. Nothing here touches the profile.

const DIR = path.join(DATA_DIR, 'redox-runs');

export type RunStepState = 'now' | 'needs-you' | 'done';
export interface RunStep { state: RunStepState; since: number; ms: number; rounds: number }
export interface RedoxRun {
  id: string;
  profile: string;
  flow: string; // the fitted chart's ```flow text
  createdAt: number;
  itemId?: string; // the task (or the session, with no task) it runs for
  sessionId?: string; // the Claude session running it: its card shows the run
  status: 'fitted' | 'running' | 'done' | 'stopped';
  startedAt?: number;
  endedAt?: number;
  steps: Record<string, RunStep>;
  why?: string; // stopped: why
  tokens?: number; // 🔢 counted once when it ends (D-923)
}

const runs = new Map<string, RedoxRun>();

// ---- 🔢 tokens per run (D-910 → tokens only, D-923): the session's chat file + its agents', between go and the end.
// Counted like the 🌀 spinning chip: one count per assistant message, cache reads left out (every turn re-reads the
// whole context from cache: they'd swamp the number for little real cost).
let chatFileOf: (sessionId: string) => string | undefined = () => undefined;
/** the store knows where each session's chat file is; this module can't import it (the store imports us) */
export const setChatFileOf = (fn: (sessionId: string) => string | undefined) => void (chatFileOf = fn);

function tokensIn(file: string, from: number, to: number, seen: Set<string>): number {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return 0;
  }
  let n = 0;
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"')) continue; // cheap skip: most lines carry no usage
    try {
      const l = JSON.parse(line);
      const t = Date.parse(l.timestamp);
      const u = l.message?.usage;
      const id = l.message?.id;
      // Claude writes one line per content block, each repeating the same usage: count a message once
      if (l.type !== 'assistant' || !u || !id || seen.has(id) || !(t >= from && t <= to)) continue;
      seen.add(id);
      n += (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    } catch {
      /* a half-written line */
    }
  }
  return n;
}

/** a run's tokens so far: its session's chat + every agent that session started, inside the run's time */
function countTokens(r: RedoxRun): number | undefined {
  const file = r.sessionId ? chatFileOf(r.sessionId) : undefined;
  if (!file || !r.startedAt) return undefined;
  const to = r.endedAt ?? Date.now();
  const seen = new Set<string>();
  let n = tokensIn(file, r.startedAt, to, seen);
  const dir = path.join(file.replace(/\.jsonl$/, ''), 'subagents');
  try {
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.jsonl')) n += tokensIn(path.join(dir, f), r.startedAt, to, seen);
  } catch {
    /* no agents */
  }
  return n;
}

const liveTok = new Map<string, { at: number; n: number }>(); // a running run's count, read at most every 30 s
/** ended runs keep theirs (counted once, at the end); running ones are counted again now and then */
export function runTokens(r: RedoxRun): number | undefined {
  if (r.tokens !== undefined) return r.tokens;
  if (r.status !== 'running') return undefined;
  const c = liveTok.get(r.id);
  if (c && Date.now() - c.at < 30_000) return c.n;
  const n = countTokens(r);
  if (n !== undefined) liveTok.set(r.id, { at: Date.now(), n });
  return n;
}
let loaded = false;
const ID_RE = /^\d{8}-\d{6}-[a-z0-9]{2}$/;
const file = (id: string) => path.join(DIR, `${id}.json`);

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    for (const f of fs.readdirSync(DIR)) {
      if (!f.endsWith('.json')) continue;
      try {
        const r = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) as RedoxRun;
        if (ID_RE.test(r.id)) runs.set(r.id, r);
      } catch {
        /* a half-written file from a crash: skip it */
      }
    }
  } catch {
    /* no runs yet */
  }
}

function save(r: RedoxRun): void {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    writeFileSafely(file(r.id), JSON.stringify(r));
  } catch (e) {
    console.warn(`[redox-runs] couldn't save ${r.id}: ${(e as Error).message}`); // the run still works, in memory
  }
}

/** YYYYMMDD-HHMMSS-xx, local time: you can read when it was fitted; 2 random characters for two in one second */
function newId(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  for (;;) {
    const id = `${stamp}-${Math.random().toString(36).slice(2, 4).padEnd(2, '0')}`;
    if (!runs.has(id)) return id; // two charts in one second: never overwrite a run
  }
}

export const getRun = (id: string): RedoxRun | undefined => (load(), runs.get(id));

/** `redox chart`: a new fitted run, or (with an id) the same run's chart, adjusted before go */
export function fitRun(profile: string, flow: string, who: { itemId?: string; sessionId?: string }, id?: string): RedoxRun | { error: string } {
  load();
  if (id) {
    const r = runs.get(id);
    if (!r) return { error: `No run ${id}: run redox chart without --run for a new one.` };
    if (r.profile !== profile) return { error: `Run ${id} is for ${r.profile}, not ${profile}.` };
    if (r.status !== 'fitted') return { error: `Run ${id} has started: its chart can't change now. Small changes: just do them; say so in its notes file.` };
    r.flow = flow;
    save(r);
    return r;
  }
  const t = Date.now();
  const r: RedoxRun = { id: newId(t), profile, flow, createdAt: t, ...who, status: 'fitted', steps: {} };
  runs.set(r.id, r);
  save(r);
  return r;
}

/** `who` = the session found in the CLI's folder now: fills a run that had none when it was fitted (two sessions in one
 *  folder then, or none yet), so its card label and the ended-session sweep still find it */
const adopt = (r: RedoxRun, who?: { itemId?: string; sessionId?: string }) => {
  if (!r.sessionId && who?.sessionId) Object.assign(r, { sessionId: who.sessionId, itemId: r.itemId ?? who.itemId });
};

export function goRun(id: string, who?: { itemId?: string; sessionId?: string }): RedoxRun | { error: string } {
  const r = getRun(id);
  if (!r) return { error: `No run ${id}.` };
  adopt(r, who);
  if (r.status === 'fitted') Object.assign(r, { status: 'running', startedAt: Date.now() });
  else if (r.status !== 'running') return { error: `Run ${id} is over (${r.status}). Fit a new chart for a new run.` };
  save(r);
  return r;
}

const close = (s: RunStep, now: number) => {
  if (s.state !== 'done') (s.ms += now - s.since), (s.state = 'done'), (s.since = now);
};

/** `redox step`: a step starts (now), needs the user, or is done. `also` = it runs side by side with the ones going on;
 *  otherwise a new "now" closes the steps that were going on (one flow, one step at a time). Back into a done step = the
 *  next round of its loop. */
export function stepRun(id: string, ref: string, to: RunStepState, also = false, who?: { itemId?: string; sessionId?: string }): RedoxRun | { error: string } {
  const r = getRun(id);
  if (!r) return { error: `No run ${id}.` };
  if (r.status === 'done' || r.status === 'stopped') return { error: `Run ${id} is over (${r.status}).` };
  adopt(r, who);
  let refs: string[];
  try {
    refs = flowSteps(parseFlow(r.flow)).map((n) => n.ref!);
  } catch {
    refs = [];
  }
  if (!refs.includes(ref)) return { error: `No step "${ref}" in run ${id}'s chart. Its steps: ${refs.join(', ')}.` };
  const now = Date.now();
  if (r.status === 'fitted') Object.assign(r, { status: 'running', startedAt: now }); // a step before go: it has started
  if (to === 'now' && !also) for (const [k, s] of Object.entries(r.steps)) if (k !== ref && s.state !== 'done') close(s, now);
  const s = r.steps[ref];
  if (!s) r.steps[ref] = { state: to, since: now, ms: 0, rounds: 1 };
  else if (to === 'done') close(s, now);
  else {
    // 🌀 back into it = the loop's next round; a needs-you on a done step (the loop's limit) is not another round
    if (s.state === 'done' && to === 'now') s.rounds++;
    else if (s.state !== 'done') s.ms += now - s.since;
    Object.assign(s, { state: to, since: now });
  }
  save(r);
  return r;
}

/** `redox end`: the run is over. Its short summary goes into the item's 🕰️ History, never the whole run (D-904) */
export function endRun(id: string, how: 'done' | 'stopped', why?: string): RedoxRun | { error: string } {
  const r = getRun(id);
  if (!r) return { error: `No run ${id}.` };
  if (r.status === 'done' || r.status === 'stopped') return r;
  const now = Date.now();
  const stoppedAt = Object.entries(r.steps).find(([, s]) => s.state !== 'done')?.[0];
  for (const s of Object.values(r.steps)) close(s, now);
  Object.assign(r, { status: how, endedAt: now, ...(why ? { why: why.slice(0, 300) } : {}) });
  const tok = countTokens(r);
  if (tok !== undefined) r.tokens = tok;
  liveTok.delete(r.id);
  save(r);
  if (r.itemId) {
    let total = 0;
    try {
      total = flowSteps(parseFlow(r.flow)).length;
    } catch {
      /* counted as 0 */
    }
    const min = Math.round((now - (r.startedAt ?? r.createdAt)) / 60_000);
    audit(r.itemId, 'redox-run', { profile: r.profile, run: r.id, status: how, steps: `${Object.keys(r.steps).length}/${total}`, min, ...(how === 'stopped' && stoppedAt ? { at: stoppedAt } : {}), ...(r.why ? { why: r.why } : {}), ...(r.tokens !== undefined ? { tokens: r.tokens } : {}) });
  }
  return r;
}

/** The runs a session is on right now (newest first): its card shows the first (D-903) */
export function runsOf(sessionId: string): RedoxRun[] {
  load();
  return [...runs.values()].filter((r) => r.sessionId === sessionId && r.status === 'running').sort((a, b) => b.createdAt - a.createdAt);
}

/** A profile's runs, newest first: the ones going on, then the latest few that ended (the page lists them, D-902) */
export function runsOfProfile(profile: string, ended = 5): RedoxRun[] {
  load();
  const all = [...runs.values()].filter((r) => r.profile === profile).sort((a, b) => b.createdAt - a.createdAt);
  // never-started charts ("skip", or a re-fit without --run) pile up: only the newest few show; the rest wait for the prune
  return [...all.filter((r) => r.status === 'running'), ...all.filter((r) => r.status === 'fitted').slice(0, 3), ...all.filter((r) => r.status === 'done' || r.status === 'stopped').slice(0, ended)];
}

/** 🔢 a profile's tokens per finished run (D-923): the average over its runs that ran to the end */
export function profileTokens(profile: string): { avg: number; runs: number } | undefined {
  load();
  const done = [...runs.values()].filter((r) => r.profile === profile && r.status === 'done' && r.tokens !== undefined);
  return done.length ? { avg: Math.round(done.reduce((s, r) => s + r.tokens!, 0) / done.length), runs: done.length } : undefined;
}

/** ▶️ the label on a session's card (D-903): the step going on now (or the last one reached), as "step 3/8" */
export function runLabel(sessionId: string): RunLabel | undefined {
  const r = runsOf(sessionId)[0];
  if (!r) return undefined;
  let steps: { ref: string; label: string }[] = [];
  try {
    steps = flowSteps(parseFlow(r.flow)).map((n) => ({ ref: n.ref!, label: n.label }));
  } catch {
    /* no steps to count */
  }
  // needs you > working > done, then the newest: closing a step and starting the next share one timestamp, so the
  // state must decide first or the card shows the step just finished
  const rank = { 'needs-you': 0, now: 1, done: 2 } as const;
  const live = Object.entries(r.steps).sort(([, a], [, b]) => rank[a.state] - rank[b.state] || b.since - a.since)[0];
  const i = live ? steps.findIndex((s) => s.ref === live[0]) : -1;
  return { id: r.id, profile: r.profile, at: i + 1, total: steps.length, step: live?.[0], label: steps[i]?.label, state: live?.[1].state };
}

const GRACE = 2 * 60_000; // one rebuild with a half-written live file must never stop a run for good
const QUIET = 12 * 3600_000; // a run with no session to watch and no step for this long: nobody is running it
const goneSince = new Map<string, number>(); // run id → when its session first looked gone

/** A run whose session is gone never gets its `redox end`: stop it, so no card or page shows it running forever.
 *  Gone for 2 min, not one look; a run with no known session stops after 12 h without a step. */
export function sweepRuns(isLive: (sessionId: string) => boolean): void {
  load();
  const now = Date.now();
  for (const r of runs.values()) {
    if (r.status !== 'running') continue;
    if (!r.sessionId) {
      const last = Math.max(r.startedAt ?? r.createdAt, ...Object.values(r.steps).map((s) => s.since));
      if (now - last > QUIET) endRun(r.id, 'stopped', 'no step reported for 12 h');
      continue;
    }
    if (isLive(r.sessionId)) {
      goneSince.delete(r.id);
      continue;
    }
    const since = goneSince.get(r.id) ?? (goneSince.set(r.id, now), now);
    if (now - since > GRACE) (goneSince.delete(r.id), endRun(r.id, 'stopped', 'the Claude session ended'));
  }
}

/** 🧨 Danger zone: the runs folder is gone; forget them in memory too, or the next save writes them back */
export function clearRuns(): void {
  runs.clear();
  goneSince.clear();
}

/** a profile renamed or merged by Retrox: its runs follow, so their links and `--run` keep working */
export function renameRuns(from: string, to: string): void {
  load();
  for (const r of runs.values()) if (r.profile === from) (r.profile = to), save(r);
}

/** At startup + every 6 h: runs older than the 🕰️ Audit cap go (D-918); their summary stays in History */
export function pruneRuns(): void {
  load();
  const cut = new Date();
  cut.setMonth(cut.getMonth() - state.settings.auditMonths);
  for (const r of [...runs.values()])
    if ((r.endedAt ?? r.createdAt) < cut.getTime() && r.status !== 'running') {
      runs.delete(r.id);
      try {
        fs.unlinkSync(file(r.id));
      } catch {
        /* already gone */
      }
    }
}
