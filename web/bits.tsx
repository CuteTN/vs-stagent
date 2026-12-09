import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { demo, demoPondWins, demoStats, DEMO_BLOCKED, demoRedoxProfiles, demoRetroPicks } from './demo.ts';
import { emit } from './events.ts';
import { ARCHIVE_REASONS, MINDS, SPEAKER_EMOJI, type DebateLine, type MindName, type MomaScore, type MomaStatus, type RunLabel, type WorkLogEntry } from '../shared/types.ts';
import { NavLink } from './NavLink.tsx';

/**
 * One tooltip for the whole page, ALWAYS above the hovered element (saved UI preference:
 * the cursor covers anything below). Native `title` tooltips can't be positioned, so this
 * takes over every `title` on hover (moves it to data-tip) — no changes needed where titles are set.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<{ text: string; r: DOMRect } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);

  // Place it once its size is known: above if it fits; else BESIDE (left, or right past the cursor) — never below.
  useLayoutEffect(() => {
    const el = box.current;
    if (!tip || !el) return;
    const { r } = tip;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const M = 8;
    let x: number;
    let y: number;
    if (r.top - h - 10 >= M) {
      x = Math.min(Math.max(r.left + r.width / 2 - w / 2, M), window.innerWidth - w - M);
      y = r.top - h - 10;
    } else {
      y = Math.min(Math.max(r.top + r.height / 2 - h / 2, M), window.innerHeight - h - M);
      x = r.left - w - 12 >= M ? r.left - w - 12 : Math.min(r.right + 28, window.innerWidth - w - M); // right: clear the cursor
    }
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.visibility = 'visible';
  }, [tip]);
  useEffect(() => {
    let current: HTMLElement | null = null;
    const hide = () => {
      window.clearTimeout(timer.current);
      current = null;
      setTip(null);
    };
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement)?.closest<HTMLElement>('[title], [data-tip]');
      if (!el || el === current) return;
      if (el.title) {
        el.dataset.tip = el.title; // swallow the native tooltip (it would show under the cursor)
        el.removeAttribute('title');
      }
      const text = el.dataset.tip;
      if (!text) return;
      hide();
      current = el;
      timer.current = window.setTimeout(() => setTip({ text, r: el.getBoundingClientRect() }), 350);
    };
    const out = (e: MouseEvent) => {
      if (current && !current.contains(e.relatedTarget as Node)) hide();
    };
    document.addEventListener('mouseover', over);
    document.addEventListener('mouseout', out);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('mouseover', over);
      document.removeEventListener('mouseout', out);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);
  return tip ? (
    <div ref={box} className="tip-layer" style={{ visibility: 'hidden' }}>
      {tip.text}
    </div>
  ) : null;
}

// Small pieces shared by session cards, task cards and the Quorum tab.

export function ago(ms: number | undefined, now: number): string {
  if (!ms) return '';
  const m = Math.floor((now - ms) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

export const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Re-render every 30 s (relative times like "in 4 min"). */
export function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** "next run 14:32 · in 4 min (something changed)" — when Moma will look again on her own. short = for the 🛸 node. */
export function nextRunText(m: MomaStatus, now: number, short = false): string {
  if (m.state === 'running') return short ? '⏰ now' : 'thinking now…';
  if (!m.auto) return short ? '⏰ when you 🎤' : m.pausedReason ? 'paused — only runs when you 🎤' : 'off — only runs when you 🎤';
  // the crew never fights on an old recap: it waits for hers first
  if (m.waitingRecaps) return short ? '⏰ after the recaps' : `next run: after ${m.waitingRecaps} recap${m.waitingRecaps > 1 ? 's' : ''}`;
  if (!m.nextRunAt) return short ? '⏰ on the next change' : 'next run: when something changes';
  const min = Math.round((m.nextRunAt - now) / 60_000);
  const rel = min < 1 ? 'any moment' : min < 60 ? `in ${min} min` : `in ${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
  if (short) return `⏰ ${hhmm(m.nextRunAt)} · ${rel}`;
  return `next run ${hhmm(m.nextRunAt)} · ${rel}${m.nextRunWhy ? ` (${m.nextRunWhy})` : ''}`;
}
export const dur = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim());
/** "3h", "1h 30m", "45 min" — the deadline tooltip's effort */
const durShort = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`);
/** "1d 4h", "3h 20m", "12 min" */
function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d}d${h ? ` ${h}h` : ''}` : h ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`;
}
/** "45 min", "13 hours", "3 days" — how far a moment is from now, in words */
function fromNow(ms: number): string {
  const m = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h > 1 ? 's' : ''}`;
  const d = Math.round(h / 24);
  return `${d} days`;
}
const dayTime = (ms: number, now: number) => {
  const d = new Date(ms);
  const day = d.toDateString() === new Date(now).toDateString() ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} ${hhmm(ms)}`;
};

/**
 * ⏳ The deadline chip's tooltip (D-271): time left, then Moma's start-by with her effort split.
 * ⏳ Time left / 1d 4h / (blank) / 🛸 Moma suggestion / Start by Tue 14:00 (3h work + 1h learning)
 */
export function dueTip(due: number, now: number, m?: { startBy?: number; startBuffer?: { min: number; day: boolean; ghostMin?: number }; workMin?: number; learnMin?: number }): string {
  const left = due - now;
  const lines = ['⏳ Time left', left >= 0 ? span(left) : `Overdue by ${span(-left)}`];
  if (m?.startBy && left > 0) {
    // "Start by Fri 17 Nov 17:00 (13 hours from now, 30 min work + 1h learning)"
    const g = m.startBuffer?.ghostMin ?? 0; // 👻 shown apart (D-645)
    const buf = m.startBuffer ? ` + ${m.startBuffer.day ? '1 day' : durShort(m.startBuffer.min - g)} buffer${g ? ` + ${durShort(g)} 👻 ghosts` : ''}` : ''; // D-295
    const effort = m.workMin ? `, ${durShort(m.workMin)} work${m.learnMin ? ` + ${durShort(m.learnMin)} learning` : ''}${buf}` : '';
    const when = m.startBy - now;
    lines.push('', '🛸 Moma suggestion', when > 0 ? `Start by ${dayTime(m.startBy, now)} (${fromNow(when)} from now${effort})` : `Start now 🔥 her start-by was ${dayTime(m.startBy, now)} (${fromNow(when)} ago${effort})`);
  }
  return lines.join('\n');
}

/** 🧶 Opens 👽 Lazer with "Untangle this @ref" typed in, not sent: you press Enter (D-273). */
export function untangleWith(ref: string): void {
  lazerPrefill(`Untangle this @${ref} `);
}

/** 💘 Opens 👽 Lazer with "Make this interesting @ref" typed in, not sent, like 🧶 (D-777); his persona has the recipe */
export function interestingWith(ref: string): void {
  lazerPrefill(`Make this interesting @${ref} `);
}

/** Opens 👽 Lazer with `text` in the box, never sent (🧶 Untangle, 🧩 Learn more with Lazer D-371) */
export function lazerPrefill(text: string): void {
  if (demo.on) return void window.dispatchEvent(new CustomEvent('stagent:toast', { detail: DEMO_BLOCKED }));
  localStorage.setItem('vs-stagent.lazer.draft', text); // the Lazer tab picks it up when it opens…
  window.dispatchEvent(new CustomEvent('stagent:lazer-prefill', { detail: text })); // …or right away if it's already there
  window.dispatchEvent(new Event('stagent:lazer'));
}

export async function post(path: string, body: unknown): Promise<any> {
  // 🎭 demo mode (D-166): no click reaches the server. '/api/here' only says you're looking (keeps Moma awake on your real data).
  if (demo.on && path !== '/api/here') {
    if ((navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive) window.dispatchEvent(new CustomEvent('stagent:toast', { detail: DEMO_BLOCKED }));
    return { ok: false, demo: true, status: 'error', message: DEMO_BLOCKED };
  }
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return res.json().catch(() => ({}));
}

/** GET + JSON. In demo mode the pond and the stats come from the demo world instead. */
export async function getJson(path: string): Promise<any> {
  if (demo.on && path.startsWith('/api/pond')) return { wins: demoPondWins() };
  if (demo.on && path.startsWith('/api/stats')) return demoStats(Number(new URL(path, location.href).searchParams.get('days')) || 7);
  // 🪬 the tour's Retrox: its own list + profiles; no real titles, no real skill names on a shared screen
  if (demo.on && path.startsWith('/api/retrox/picks')) return { picks: demoRetroPicks() };
  if (demo.on && path.startsWith('/api/redox/profiles')) return { profiles: demoRedoxProfiles() };
  if (demo.on && path.startsWith('/api/retrox/changes')) return { none: true };
  if (demo.on && /^\/api\/(retrox|lazer)\/skills/.test(path)) return [];
  return fetch(path).then((r) => r.json());
}

/** Which inline editor is open, on which item (sessions and tasks share this). */
export type Editing = { id: string; kind: 'prefill' | 'archive' | 'priority' | 'ledger' | 'task' | 'link' | 'tags' } | null; // link = 📦 pick a session's task · tags = 🏷️ its tag picker

/** Anything Moma can score: a session or a task. */
export interface Scored {
  moma?: MomaScore;
  score: number;
}

/** 🛸 87 ±28 — hover shows the three votes (above the badge). Grey ⚙ = rule score (Moma has nothing fresh). */
export function ScoreBadge({ s }: { s: Scored }) {
  const m = s.moma;
  if (!m)
    return (
      <span className="score" title="Rule score (0–100) — Moma hasn't scored this state yet">
        ⚙ {s.score}
      </span>
    );
  return (
    <span className={`score moma ${m.spread > 30 ? 'contested' : ''}`} tabIndex={0}>
      🛸 {m.score}
      {m.spread >= 20 && <span className="spread">±{m.spread}</span>}
      <span className="votes" role="tooltip">
        <span className="why">{m.why}</span>
        {m.votes.map((v) => (
          <span key={v.mind} className="vote">
            <b>
              {MINDS[v.mind].emoji} {v.score}
            </b>{' '}
            {v.why}
          </span>
        ))}
        {!!m.momaNudge && (
          <span className="vote">
            <b>
              🛸 {m.momaNudge > 0 ? '+' : '−'}
              {Math.abs(m.momaNudge)}
            </b>{' '}
            Moma nudged the lone vote: her ruling says why
          </span>
        )}
        {m.spread > 30 && <span className="muted small">⚖ the crew disagrees — median wins</span>}
        {m.debate && <span className="muted small">🗯 the crew argued about this — the fight is on the card</span>}
      </span>
    </span>
  );
}

/** 🗯 the crew's argument, chat-style. A changed vote shows as "→ 60". 🛸 Moma has the last word. */
export function DebateLines({ lines }: { lines: DebateLine[] }) {
  return (
    <div className="debate">
      {lines.map((l, i) => (
        <div key={i} className={`dline ${l.who}`}>
          <span className="who">{SPEAKER_EMOJI(l.who)}</span>
          <span className="say">
            {l.to && <span className="reply-to">↩ {SPEAKER_EMOJI(l.to)} </span>}
            {l.say}
            {l.score !== undefined && <b className="flip"> → {l.score}</b>}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * 🎤 talk to the crew — THE way to trigger Moma by hand (D-120): "hey I wanna do X, what do you guys think?".
 * A full fresh scoring run reads it, then the crew reacts (inside the fight `id`, or a fresh one). @blaze etc. aims it.
 */
export function JumpIn({ id, inputId, muted = [], onSend, onSent, onFail }: { id?: string; inputId?: string; muted?: string[]; onSend?: (text: string) => void; onSent?: (fight?: string) => void; onFail?: () => void }) {
  const [text, setText] = useState('');
  // 🎤 @ autocomplete (D-401, D-432): the 4 minds, not Moma (D-473); a muted one shows 🤐 and can't be picked
  const at = text.match(/(^|s)@(w*)$/);
  const names = at ? (Object.keys(MINDS) as MindName[]).filter((m) => m.startsWith(at[2].toLowerCase())) : [];
  const complete = (m: string) => setText(text.slice(0, text.length - at![2].length - 1) + `@${m} `);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  async function send() {
    if (!text.trim() || busy) return;
    onSend?.(text);
    setBusy(true);
    setNote('');
    const t = text;
    setText('');
    const r = await post('/api/moma/say', { id, text: t });
    setBusy(false);
    if (r.ok) onSent?.(r.fight);
    if (!r.ok) {
      onFail?.();
      setText(t); // keep what you wrote
      setNote(r.message ?? 'The crew didn\'t hear you. Try again?');
    }
  }
  return (
    <span className="jump-in-wrap" onClick={(e) => e.stopPropagation()}>
      <input
        id={inputId}
        className="jump-in"
        placeholder={busy ? '🗯 the crew is thinking it over… (~30 s)' : '🎤 tell the crew… "I wanna do X, what do you think?" (@blaze @drift @sage @muse) ⏎'}
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          const first = names.find((m) => !muted.includes(m));
          if (e.key === 'Tab' && first) return (e.preventDefault(), complete(first));
          if (e.key === 'Enter') send();
        }}
      />
      {names.length > 0 && !busy && (
        <span className="mention-menu">
          {names.map((m) => (
            <button key={m} className="mention-opt" disabled={muted.includes(m)} title={muted.includes(m) ? `${MINDS[m].label.split(' · ')[0]} is muted` : 'Tab picks the first one'} onMouseDown={(e) => (e.preventDefault(), complete(m))}>
              {muted.includes(m) ? '🤐' : MINDS[m].emoji} @{m}
            </button>
          ))}
        </span>
      )}
      {note && <span className="jump-note">{note}</span>}
    </span>
  );
}

/** Now card AND rows (same UX everywhere): "🗯 The crew argued about this" — grows open (saved motion preference: height + fade, no jump). */
export function DebateToggle({ id, lines }: { id: string; lines: DebateLine[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`debate-toggle ${open ? 'open' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button className="debate-btn" onClick={() => setOpen((o) => !o)}>
        🗯 {open ? 'Hide the fight' : 'The crew argued about this'}
      </button>
      <div className="debate-wrap">
        <div className="debate-inner">
          <DebateLines lines={lines} />
          <JumpIn id={id} />
        </div>
      </div>
    </div>
  );
}

/** 🪵 what 👽 Lazer logged into this item (D-764): read-only, fetched when you open it; grows open like the fight */
export function WorkLogToggle({ id, count }: { id: string; count: number }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<WorkLogEntry[] | null>(null);
  useEffect(() => {
    if (open) void getJson(`/api/lazer/worklog?id=${encodeURIComponent(id)}`).then((r) => setEntries(r.entries)).catch(() => setEntries([]));
  }, [open, id, count]);
  return (
    <div className={`debate-toggle worklog ${open ? 'open' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button className="debate-btn" title="Work you did through 👽 Lazer, logged here so 🪬 Retrox can see it" onClick={() => setOpen((o) => !o)}>
        🪵 {open ? 'Hide the work log' : `Lazer's work log (${count})`}
      </button>
      <div className="debate-wrap">
        <div className="debate-inner">
          {entries === null ? (
            <div className="muted small">Loading…</div>
          ) : (
            <ul className="worklog-list">
              {entries.map((e, i) => (
                <li key={i}>
                  <span className="muted small">{new Date(e.t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{e.auto ? ' · auto' : ''}</span>
                  <div><b>“{e.request}”</b></div>
                  <div className="small">{e.summary}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- ▶️ "♾️ step 3/8: …" on a session running a Redox flow (D-903): opens its live chart ----------------------------
export function RunLabelLink({ r }: { r: RunLabel }) {
  const word = r.state === 'needs-you' ? '🔴 ' : '';
  const text = r.at ? `♾️ ${word}step ${r.at}/${r.total}${r.label ? `: ${r.label}` : ''}` : `♾️ ${r.profile}: starting`;
  return (
    <NavLink
      className="run-label"
      stop
      href={`/redox/${encodeURIComponent(r.profile)}/run/${r.id}`}
      title={`Running the ♾️ ${r.profile} flow${r.state === 'needs-you' ? ': it needs you' : ''}. Click to watch it live.`}
    >
      {text}
    </NavLink>
  );
}

// ---- 🕰️ an item's history: the audit log 🪬 Retrox reads, finally visible to you too --------------------------------
type HistLine = { t: number; op: string; who?: string; [k: string]: unknown };
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const q = (v: unknown) => `“${str(v).slice(0, 160)}${str(v).length > 160 ? '…' : ''}”`;
const tokShort = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const when = (t: number) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const STATE_WORD: Record<string, string> = { start: '▶ Started', pause: '⏸ Paused', done: '✅ Done', skip: '⏩ Skipped this repeat', reopen: '↩ Reopened', archive: '📦 Archived', unarchive: '📤 Unarchived' };
const TO_WORD: Record<string, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };
function blockerWord(b: unknown): string {
  const x = b as { kind?: string; at?: number; why?: string } | undefined;
  if (!x?.kind) return '';
  if (x.kind === 'time') return x.at ? `until ${when(x.at)}` : 'until a time';
  if (x.kind === 'task') return 'until another task is done';
  if (x.kind === 'session') return 'until a session is done';
  return x.why ? `until you tick it (${x.why})` : 'until you tick it';
}
function linkWord(l: unknown): string {
  const x = l as { kind?: string; url?: string; path?: string; app?: string } | undefined;
  return x?.url ?? x?.path ?? x?.app ?? (x?.kind === 'lazer' ? 'a 👽 Lazer prompt' : 'a link');
}
/** one audit line in plain words; an op this list doesn't know yet still shows, raw */
function histText(l: HistLine): string {
  const why = str(l.why) ? ` (${l.why})` : '';
  switch (l.op) {
    case 'created': return `🌱 Created as ${q(l.title)}${l.from ? ', the next repeat' : ''}`;
    case 'deleted': return '🗑 Deleted';
    case 'restored': return '♻️ Restored';
    case 'state':
      if (l.action) return `${STATE_WORD[str(l.action)] ?? str(l.action)}${str(l.reason) ? `: ${l.reason}` : ''}`;
      return `Moved to ${TO_WORD[str(l.to)] ?? str(l.to)}${why}`;
    case 'title': return `✏️ Renamed to ${q(l.to)}`;
    case 'notes': return str(l.text) ? `🗒 Notes changed: ${q(l.text)}` : '🗒 Notes cleared';
    case 'checkpoint': return str(l.text) ? `📍 Left-off note: ${q(l.text)}` : '📍 Left-off note cleared';
    case 'due': return typeof l.to === 'number' ? `📅 Due ${when(l.to)}` : '📅 Due date removed';
    case 'repeat': return l.to ? '🔁 Repeat set' : '🔁 Repeat turned off';
    case 'priority': return `Priority set to ${String(l.to)}`;
    case 'new-to-me': return l.to ? '🌱 Marked new to you' : '🌱 No longer marked new to you';
    case 'feel': return l.to === 'ugh' ? '😖 Marked ugh' : l.to === 'like' ? '😍 Marked as liked' : '🥪 Ugh / like tap cleared';
    case 'tags': return Array.isArray(l.to) && l.to.length ? `🏷️ Tags: ${l.to.map((n) => `#${n}`).join(' ')}` : '🏷️ Tags removed';
    case 'link+': return `🔗 Link added: ${linkWord(l.link)}`;
    case 'link-': return `🔗 Link removed: ${linkWord(l.link)}`;
    case 'step+': return `➕ Step added: ${q(l.title)}${l.blocker ? ` 🚧 ${blockerWord(l.blocker)}` : ''}`;
    case 'step✓': return `☑️ Step ticked: ${q(l.title)}${why}`;
    case 'step↩': return `⬜ Step un-ticked: ${q(l.title)}${why}`;
    case 'step-rename': return `✏️ Step renamed: ${q(l.from)} → ${q(l.to)}`;
    case 'step-move': return `↕️ Step moved: ${q(l.title)}`;
    case 'step-': return `➖ Step removed: ${q(l.title)}`;
    case 'block': return `🚧 ${q(l.title)} now waits ${blockerWord(l.blocker)}${why}`;
    case 'unblock': return `🚧 ${q(l.title)} no longer waits`;
    case 'lazer-done': return `👽 Lazer finished it: ${q(l.result)}`;
    case 'worklog': return `🪵 Lazer's work log: ${q(l.request)}`;
    // ▶️ D-904: a Redox run's short summary, never the whole run
    case 'redox-run': return `♾️ Ran the ${str(l.profile)} flow: ${l.status === 'done' ? 'done' : 'stopped'} · ${str(l.steps)} steps · ${Number(l.min) || 0} min${typeof l.tokens === 'number' ? ` · ${tokShort(l.tokens)} tokens` : ''}${str(l.at) ? ` · stopped at ${l.at}` : ''}${str(l.why) ? ` (${l.why})` : ''}`;
    default: {
      const { t: _t, op, who: _w, id: _id, ...rest } = l;
      const more = Object.entries(rest).map(([k, v]) => `${k}: ${typeof v === 'string' ? v.slice(0, 80) : JSON.stringify(v)}`).join(' · ');
      return `${op}${more ? ` · ${more}` : ''}`;
    }
  }
}

/** 🕰️ what changed on this item, and when (newest first); fetched only when you open it */
export function HistoryToggle({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<HistLine[] | null>(null);
  useEffect(() => {
    if (open) void getJson(`/api/audit?id=${encodeURIComponent(id)}`).then((r) => setLines(r.lines)).catch(() => setLines([]));
  }, [open, id]);
  return (
    <div className={`debate-toggle history ${open ? 'open' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button className="debate-btn" title="Every change to this item, and when: steps, blockers, notes, due dates… (a task's sessions too). Kept for the months set in ⚙ Settings." onClick={() => (open || emit({ type: 'history:open', id }), setOpen((o) => !o))}>
        🕰️ {open ? 'Hide the history' : 'History'}
      </button>
      <div className="debate-wrap">
        <div className="debate-inner">
          {lines === null ? (
            <div className="muted small">Loading…</div>
          ) : !lines.length ? (
            <div className="muted small">Nothing changed yet (or it was before the history started).</div>
          ) : (
            <ul className="history-list">
              {lines.map((l, i) => (
                <li key={i}>
                  <span className="muted small">{when(l.t)}{l.who ? ` · ${l.who}` : ''}</span> {histText(l)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** ~25 min ●●●○○ — Moma's estimate + difficulty, so you never have to estimate (D-63). */
export function Effort({ s }: { s: Scored }) {
  const m = s.moma;
  if (!m?.estimateMin) return null;
  const d = m.difficulty ?? 0;
  return (
    <span className="effort" title={`Moma's estimate: ~${m.estimateMin} min of your focus${m.learnMin ? ` + ~${m.learnMin} min to learn it first (new to you)` : ''} · difficulty ${d}/5`}>
      ~{dur(m.estimateMin)}
      {m.learnMin ? <span className="learn-min"> +{dur(m.learnMin)} 🌱</span> : null} <span className="dots">{'●'.repeat(d)}{'○'.repeat(Math.max(0, 5 - d))}</span>
    </span>
  );
}

/** Archive needs a reason (D-24): 1–4 or your own. */
export function ArchiveBox({ onPick }: { onPick: (reason: string) => void }) {
  const [custom, setCustom] = useState('');
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if ((e.target as HTMLElement).tagName !== 'INPUT' && n >= 1 && n <= ARCHIVE_REASONS.length) onPick(ARCHIVE_REASONS[n - 1]);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  return (
    <div className="editor reasons" onClick={(e) => e.stopPropagation()}>
      <span className="muted small">Why?</span>
      {ARCHIVE_REASONS.map((r, i) => (
        <button key={r} className="btn" onClick={() => onPick(r)}>
          <kbd>{i + 1}</kbd> {r}
        </button>
      ))}
      <input
        placeholder="or your own reason ⏎"
        value={custom}
        onChange={(e) => setCustom(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && custom.trim() && onPick(custom.trim())}
      />
    </div>
  );
}

/** ⏱ fix the real focus minutes — Moma learns her estimates from these (sessions + tasks). */
export function LedgerBox({ value, auto, onSave }: { value: number; auto: number; onSave: (m: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <div className="editor" onClick={(e) => e.stopPropagation()}>
      <span className="muted small">Real focus time in minutes (auto said {auto}). Moma learns estimates from this:</span>
      <input
        autoFocus
        className="prio-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && /^\d+$/.test(text.trim())) onSave(Number(text.trim()));
        }}
      />
    </div>
  );
}

/** Your priority: any whole number, default 100 (D-35). */
export function PriorityBox({ value, onSave }: { value: number; onSave: (p: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <div className="editor" onClick={(e) => e.stopPropagation()}>
      <span className="muted small">Priority (any whole number, default 100, higher = earlier):</span>
      <input
        autoFocus
        className="prio-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && /^-?\d+$/.test(text.trim())) onSave(Number(text.trim()));
        }}
      />
    </div>
  );
}

// ---- the row's action panel — ONE implementation for sessions and tasks ----------------------------------
export type ActionButton = { icon: string; label: string; key: string; onClick: () => void; disabled?: boolean; tour?: string; danger?: boolean }; // danger = red (deletes) // tour = a data-tour target (👋)

/** ▴ Fold: close the open panel and keep it shut until the mouse leaves the row — else hover reopens it at once. */
export function useFold(close: () => void) {
  const [folded, setFolded] = useState(false);
  return {
    folded,
    fold: () => ((document.activeElement as HTMLElement)?.blur(), close(), setFolded(true)),
    unfold: () => folded && setFolded(false),
  };
}

/** Labelled buttons on the Now card; on rows the panel grows open on hover, wraps when long, ▴ Fold sits last on the right. */
export function ActionPanel({ buttons, big, onFold, children }: { buttons: ActionButton[]; big?: boolean; onFold: () => void; children?: ReactNode }) {
  const all = big ? buttons : [...buttons, { icon: '▴', label: 'Fold', key: 'Esc', onClick: onFold }];
  return (
    <div className="actions-wrap">
      <div className="actions-inner">
        {!big && children}
        <div className="actions" onClick={(e) => e.stopPropagation()}>
          {all.map((b) => (
            <button key={b.label} className={`btn ${b.label === 'Fold' ? 'fold-btn' : ''} ${b.danger ? 'danger' : ''}`} title={b.key} disabled={b.disabled} data-tour={b.tour} onClick={b.onClick}>
              {b.icon} {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * ❓ "Are you sure?" before Done, Archive and Delete (D-555): one accidental click costs too much. The App draws the
 * popup and owns its keys (Shift+Y yes · N or Esc no), so buttons and keys share it.
 */
export function confirmThen(text: string, yes: () => unknown): void {
  window.dispatchEvent(new CustomEvent('stagent:confirm', { detail: { text, yes } }));
}

/** 🙈 a masked name, "(Hidden item 🙈)" or "(Something you nailed 🙈)": dimmed toward the background + italic (D-318, D-358) */
export const isMasked = (title: string) => /^\((Hidden item|Something you nailed) 🙈\)$/.test(title);
export function Title({ text }: { text: string }) {
  return isMasked(text) ? <span className="hidden-name">{text}</span> : <>{text}</>;
}

// 🔌 🕶️ are dark silhouettes that vanish on dark themes; the same 4-shadow outline as 🐾 makes them read.
const DARK_EMOJI = /(🔌|🕶️|🩺|🔮|🎬|🔙|📱)/; // 🔮 🎬 are dark too: they vanished on the dark themes
export function outlineDark(text: string): ReactNode {
  return text.split(DARK_EMOJI).map((p, i) => (DARK_EMOJI.test(p) ? <span key={i} className="dark-emoji">{p}</span> : p));
}

/** 📜 glide the page to an element (its CSS scroll-margin-top respected). Our own animation, not scrollIntoView's
 *  'smooth': Chrome / Edge turn that into an instant jump when Windows "Animation effects" is off, and animations stay on here. */
let glide: { to: number; raf: number } | undefined;
const stopGlide = () => glide && (cancelAnimationFrame(glide.raf), (glide = undefined));
if (typeof window !== 'undefined') window.addEventListener('wheel', stopGlide, { passive: true }); // your wheel wins
export function glideTo(el: Element | null | undefined): void {
  if (!el) return;
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const max = document.documentElement.scrollHeight - innerHeight;
  const to = Math.max(0, Math.min(max, el.getBoundingClientRect().top + scrollY - margin));
  if (glide && Math.abs(glide.to - to) < 2) return; // already on its way there (a click + the route effect both ask)
  stopGlide();
  const from = scrollY;
  if (Math.abs(to - from) < 1) return;
  const ms = Math.min(750, 320 + Math.abs(to - from) * 0.12), t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms);
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; // ease in-out: no jolt at either end
    window.scrollTo(0, from + (to - from) * e);
    if (k < 1 && glide) glide.raf = requestAnimationFrame(step);
    else glide = undefined;
  };
  glide = { to, raf: requestAnimationFrame(step) };
}

/** A neumorphic dropdown. Not a native <select>: its option list is drawn by the OS and ignores the theme. */
export function NeuSelect<T extends string>({ value, options, onChange, title }: { value: T; options: [T, string][]; onChange: (v: T) => void; title?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => box.current?.contains(e.target as Node) || setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false)); // capture: before the page's own Esc
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc, true);
    return () => (document.removeEventListener('mousedown', away), window.removeEventListener('keydown', esc, true));
  }, [open]);
  return (
    <span className="neu-select" ref={box}>
      <button type="button" className={`neu-select-btn ${open ? 'open' : ''}`} title={title} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>{options.find(([v]) => v === value)?.[1] ?? value}</span>
        <span className="neu-select-caret">▾</span>
      </button>
      {open && (
        <ul className="neu-select-list" role="listbox">
          {options.map(([v, label]) => (
            <li key={v} role="option" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => (onChange(v), setOpen(false))}>
              {label}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** 🧘 is a break running? App keeps it current each render, for code outside React (jump, task links) */
export const breakNow = { on: false };

/** 🧘 work during a break asks first (D-374): "End the break and …?" (Shift+Y / N). No break → it just runs. */
export function afterBreak(what: string, run: () => unknown): void {
  if (!breakNow.on) return void run();
  confirmThen(`You’re on a break. End it and ${what}?`, async () => {
    await post('/api/coach/end', {});
    breakNow.on = false;
    run();
  });
}

/** 👻 📬 opened from the header (or I / B): App switches to the Queue, scrolls to that card and makes it glow */
export const showCard = (which: 'ghost' | 'dump') => window.dispatchEvent(new CustomEvent('stagent:show-card', { detail: which }));
