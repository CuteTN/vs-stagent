import { createContext, useContext, useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import { NavLink } from './NavLink.tsx';
import { DateTimeField } from './DateField.tsx';
import { itemHref } from './router.ts';
import { isDayOff, live } from '../shared/settings.ts';
import type { Blocker, JumpTarget, Repeat, SessionState, SessionView, Snapshot, Suggestion, TaskView } from '../shared/types.ts';
import { parseHashTags, type Tag } from '../shared/tags.ts';
import { TagPicker, TagRow, tagHint } from './Tags.tsx';
import { DAY_RE, parseWhen, repeatLabel } from '../shared/when.ts';
import { ActionPanel, afterBreak, ago, breakNow, confirmThen, ArchiveBox, DebateToggle, dueTip, dur, Effort, hhmm, LedgerBox, post, PriorityBox, ScoreBadge, untangleWith, interestingWith, useFold, WorkLogToggle, HistoryToggle, type ActionButton, type Editing } from './bits.tsx';
import { COLORS } from '../server/animals.ts'; // 🎨 the same 12 as sessions (D-565)
import { mentionSlug } from '../shared/mention.ts';
import { FeelChip, feelButtons } from './Feel.tsx';
import { emit } from './events.ts';

// 📝 personal tasks (wiki/tasks.md): same queue, same look as sessions, one icon for all.

export const TASK_COLOR = 'var(--task)'; // 🎨 per theme (D-218)
const tint = (t: TaskView) => ({ '--c': t.color ?? TASK_COLOR, viewTransitionName: `s-${t.id}` }) as CSSProperties; // 🎨 its own colour (D-565)

/** A refusal with a reason (🚧 loops, 🔁 rules, a blocked start) → a toast, so a click never fails silently. */
function sayWhy<T extends { message?: string; error?: string } | undefined>(r: T): T {
  if (r?.message && (r.error || (r as { ok?: boolean }).ok === false)) window.dispatchEvent(new CustomEvent('stagent:toast', { detail: r.message }));
  return r;
}

const api = {
  action: (id: string, action: string, reason?: string) => post('/api/task/action', { id, action, reason }).then(sayWhy),
  update: (id: string, patch: Record<string, unknown>) => post('/api/task/update', { id, patch }).then(sayWhy),
  sub: (id: string, op: string, extra: Record<string, unknown> = {}) => post('/api/task/sub', { id, op, ...extra }).then(sayWhy),
  open: (id: string, link?: number) => post('/api/task/open', { id, link }), // link = index; none = the highlighted one
};
export const taskApi = api;

const TARGET_ICON: Record<JumpTarget['kind'], string> = { url: '🌐', path: '📂', vscode: '💻', app: '🧩', lazer: '👽' };
export function targetLabel(t: JumpTarget): string {
  const v = t.kind === 'url' ? t.url.replace(/^mailto:/, '✉️ ').replace(/^https?:\/\//, '') : t.kind === 'app' ? t.app : t.kind === 'lazer' ? t.prompt : t.path;
  return `${t.kind === 'url' && t.url.startsWith('mailto:') ? '' : TARGET_ICON[t.kind] + ' '}${v.length > 48 ? v.slice(0, 47) + '…' : v}`;
}

/** a link's address for a real <a> (hover preview); apps and 👽 prompts have none. `scheme` = your VSCode edition's */
function linkHref(t: JumpTarget, scheme = 'vscode'): string | undefined {
  const file = (p: string) => p.replace(/\\/g, '/').replace(/^\/?/, '/');
  if (t.kind === 'url') return t.url;
  if (t.kind === 'path') return `file://${file(t.path)}`;
  if (t.kind === 'vscode') return `${scheme}://file${file(t.path)}`;
  return undefined;
}

function dueLabel(due: number): string {
  const d = new Date(due);
  const today = new Date().toDateString() === d.toDateString();
  return today ? hhmm(due) : d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** What a 🚧 step can point at: the page's tasks + sessions (App provides them, so rows don't thread props). */
export const PickCtx = createContext<{ tasks: TaskView[]; sessions: SessionView[]; vscodeScheme?: string }>({ tasks: [], sessions: [] });

/** `🚧 after Fri 21:00` · `🚧 after "Collect data"` · `🚧 after 🦊 Fox` · `🚧 Anna replies` (D-354) */
export function blockLabel(title: string, b: Blocker, pick: { tasks: TaskView[]; sessions: SessionView[] }): string {
  if (b.kind === 'time') return `🚧 after ${dueLabel(b.at)}`;
  if (b.kind === 'task') return `🚧 after "${pick.tasks.find((x) => x.id === b.id)?.title ?? 'a task'}"`;
  if (b.kind === 'session') {
    const s = pick.sessions.find((x) => x.id === b.id);
    return `🚧 after ${s ? `${s.animal.emoji} ${s.animal.name}` : 'a session'}`;
  }
  return `🚧 ${title}`;
}

/**
 * 🚧 on the card: how many blockers are still unresolved in total. "Unresolved" = every undone step
 * with a blocker, wherever it sits: ahead in the list, or an earlier one un-ticked to wait again.
 * Not blocked right now but some wait ahead → a quieter "🚧 N ahead" chip.
 */
function BlockerChip({ t, pick }: { t: TaskView; pick: { tasks: TaskView[]; sessions: SessionView[] } }) {
  if (t.state === 'done' || t.archived) return null;
  const open = t.subtasks.filter((x) => !x.done && x.blocker);
  if (!open.length) return null;
  const list = open.map((x) => `• ${blockLabel(x.title, x.blocker!, pick)}`).join('\n');
  if (!t.blocked)
    return (
      <span className="blocked-chip ahead" title={`Not blocked yet. Still waiting on later:\n${list}`}>
        🚧 {open.length} ahead
      </span>
    );
  const b = t.blocked.blocker;
  const why = b.kind === 'manual' && b.why ? ` · ${b.why}` : '';
  return (
    // the name lives in the steps line ("next: 🚧 …"); the chip only counts, the tooltip has the details
    <span className="blocked-chip" title={`Can’t start yet: ${t.blocked.title}${why}\n\nAll ${open.length} unresolved:\n${list}`}>
      🚧 {open.length}
    </span>
  );
}

const KINDS: { kind: Blocker['kind']; label: string }[] = [
  { kind: 'manual', label: '✋ I tick it' },
  { kind: 'time', label: '📅 Date + time' },
  { kind: 'task', label: '📝 A task is done' },
  { kind: 'session', label: '🦊 A session is done' },
];
const nextHour = () => new Date().setMinutes(60, 0, 0);

// 🚧 hold: a 🚧 change can make a task blocked (or not), which would move its card to (or out of) the Blocked section
// while you're still editing it. So while its steps are open, the card stays in the section it was in; it moves when
// you fold them. "Steps open" lives here too: a card drawn in another section is a new card and would forget it.
const openSteps = new Set<string>();
/** ♾️ a Redox profile fits this task well (D-733): a click copies a prompt that starts a Claude session on that profile */
function RedoxFitChip({ t, fit }: { t: TaskView; fit: { name: string; score: number } }) {
  const prompt = `/redox Use the "${fit.name}" profile for VS-Stagent task ${t.id} "${t.title}".`;
  return (
    <button
      className="redox-fit"
      title={`Your ♾️ Redox profile "${fit.name}" fits this task (by its tags, ${Math.round(fit.score * 100)}%). Click to copy a prompt that starts a Claude session with it:\n${prompt}`}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard.writeText(prompt).then(
          () => window.dispatchEvent(new CustomEvent('stagent:toast', { detail: { text: `♾️ Copied: paste it into a new Claude session to start "${t.title}" with the ${fit.name} profile.`, kind: 'ok' } })),
          () => window.dispatchEvent(new CustomEvent('stagent:toast', { detail: { text: '♾️ Couldn’t copy: your browser said no.', kind: 'warn' } })),
        );
      }}
    >
      ♾️ {fit.name}
    </button>
  );
}

const held = new Map<string, boolean>(); // task id → was it blocked when you opened its steps
const HOLD = 'stagent:hold';
function setHold(id: string, blocked: boolean | null) {
  if (blocked === null ? !held.delete(id) : held.get(id) === blocked) return;
  if (blocked !== null) held.set(id, blocked);
  dispatchEvent(new Event(HOLD));
}
/** the Queue sorts by this, not `t.blocked`, so a card being edited stays put */
export const shownBlocked = (t: TaskView) => held.get(t.id) ?? !!t.blocked;
/** re-sort the Queue when a hold starts or ends */
export function useHoldTick(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const bump = () => setN((x) => x + 1);
    addEventListener(HOLD, bump);
    return () => removeEventListener(HOLD, bump);
  }, []);
  return n;
}

/**
 * One step: ⠿ drag · ☑ · title · 🚧 switch · ▲ ▼ ✕. The 🚧 switch turns it into a "must wait for" (D-385):
 * on → a small editor for what it waits on. A time / task / session ticks itself; a manual one you tick.
 */
export function StepRow({ t, s, i, drag, over, setDrag, setOver }: { t: TaskView; s: TaskView['subtasks'][number]; i: number; drag: string | null; over: string | null; setDrag: (id: string | null) => void; setOver: (id: string | null) => void }) {
  const pick = useContext(PickCtx);
  const b = s.blocker;
  const block = (blocker: Blocker | null) => api.sub(t.id, 'block', { subId: s.id, blocker });
  const others = pick.tasks.filter((x) => x.id !== t.id && !x.archived && x.state !== 'done' && !x.repeat); // a 🔁 task can't be waited on (D-541)
  const live = pick.sessions.filter((x) => !x.archived);
  return (
    <div
      className={`sub ${s.done ? 'done' : ''} ${b ? 'blocker' : ''} ${drag === s.id ? 'dragging' : ''} ${over === s.id && drag !== s.id ? 'drop-here' : ''}`}
      onDragOver={(e) => drag && (e.preventDefault(), setOver(s.id))}
      onDrop={(e) => (e.preventDefault(), drag && drag !== s.id && api.sub(t.id, 'move', { subId: drag, to: i }), setDrag(null), setOver(null))}
    >
      <div className="sub-line">
        {/* ⠿ drag to reorder (or ▲ ▼) */}
        <span className="sub-grip" draggable title="Drag to reorder" onDragStart={(e) => (e.dataTransfer.setData('text/plain', s.id), (e.dataTransfer.effectAllowed = 'move'), setDrag(s.id))} onDragEnd={() => (setDrag(null), setOver(null))}>
          ⠿
        </span>
        <input type="checkbox" checked={s.done} onChange={() => api.sub(t.id, 'toggle', { subId: s.id })} />
        <input className="sub-title" defaultValue={s.title} onBlur={(e) => e.target.value.trim() && e.target.value !== s.title && api.sub(t.id, 'rename', { subId: s.id, title: e.target.value })} />
        <button className={`sub-block-btn ${b ? 'on' : ''}`} title={b ? 'A blocker: the task can’t start until this clears. Click to make it a plain step' : 'Make it a blocker: the task can’t start until this clears'} onClick={() => block(b ? null : { kind: 'manual' })}>
          🚧
        </button>
        <button title="Move up" disabled={i === 0} onClick={() => api.sub(t.id, 'move', { subId: s.id, to: i - 1 })}>
          ▲
        </button>
        <button title="Move down" disabled={i === t.subtasks.length - 1} onClick={() => api.sub(t.id, 'move', { subId: s.id, to: i + 1 })}>
          ▼
        </button>
        <button className="danger" title="Remove" onClick={() => api.sub(t.id, 'remove', { subId: s.id })}>
          ✕
        </button>
      </div>
      {/* shown on a ticked step too: a wrong time ticks it early, and fixing the time is how you un-tick it */}
      {b && (
        <div className="sub-block">
          <select
            value={b.kind}
            onChange={(e) => {
              const k = e.target.value as Blocker['kind'];
              // a task / session needs picking first → only "manual" + "time" can be saved straight away
              if (k === 'manual') block({ kind: 'manual' });
              else if (k === 'time') block({ kind: 'time', at: nextHour() });
              else if (k === 'task' && others[0]) block({ kind: 'task', id: others[0].id });
              else if (k === 'session' && live[0]) block({ kind: 'session', id: live[0].id });
            }}
          >
            {KINDS.map((k) => (
              <option key={k.kind} value={k.kind} disabled={(k.kind === 'task' && !others.length) || (k.kind === 'session' && !live.length)}>
                {k.label}
              </option>
            ))}
          </select>
          {b.kind === 'time' && <DateTimeField value={b.at} onChange={(ms) => block({ kind: 'time', at: ms })} />}
          {b.kind === 'task' && (
            <select value={b.id} onChange={(e) => block({ kind: 'task', id: e.target.value })}>
              {!others.some((x) => x.id === b.id) && <option value={b.id}>{pick.tasks.find((x) => x.id === b.id)?.title ?? 'a task'}</option>}
              {others.map((x) => (
                <option key={x.id} value={x.id}>
                  📝 {x.title}
                </option>
              ))}
            </select>
          )}
          {b.kind === 'session' && (
            <select value={b.id} onChange={(e) => block({ kind: 'session', id: e.target.value })}>
              {!live.some((x) => x.id === b.id) && <option value={b.id}>a session</option>}
              {live.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.animal.emoji} {x.animal.name} · {x.title || x.folder}
                </option>
              ))}
            </select>
          )}
          <span className="muted small">{b.kind === 'manual' ? (b.why ?? 'You tick it when it clears.') : b.kind === 'session' ? 'Clears when it’s archived as done, or Moma’s recap says done.' : 'Ticks itself.'}</span>
        </div>
      )}
    </div>
  );
}

/**
 * 📝 Steps on the card, edited in place (D-411, D-425). Folded: `✅⬜⬜ 1/3 · next: Write the draft ▸` (D-433);
 * click → the list, editable, + a new step. Nothing yet → a quiet "+ step".
 */
function StepsBlock({ t }: { t: TaskView }) {
  const [open, setOpenState] = useState(() => openSteps.has(t.id));
  const setOpen = (o: boolean) => (o ? openSteps.add(t.id) : openSteps.delete(t.id), setOpenState(o), setHold(t.id, o ? !!t.blocked : null));
  useEffect(() => {
    if (open) setHold(t.id, !!t.blocked);
    return () => setHold(t.id, null); // gone from the page (search, lens, tab) → no hold left behind
  }, []);
  const moved = open && held.has(t.id) && held.get(t.id) !== !!t.blocked;
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [newSub, setNewSub] = useState('');
  const left = t.subtasks.filter((x) => !x.done);
  const add = () => newSub.trim() && (api.sub(t.id, 'add', { title: newSub }), setNewSub(''));
  if (!t.subtasks.length && !open)
    return t.state === 'done' || t.archived ? null : (
      <button className="target-chip steps-add" title="Break it into tiny steps" onClick={(e) => (e.stopPropagation(), setOpen(true))}>
        <span className="paw">🐾</span> + step
      </button>
    );
  return (
    <div className={`steps ${open ? 'open' : ''}`} onClick={(e) => open && e.stopPropagation()}>
      <button className="subs" title={open ? 'Fold the steps' : 'Open the steps (edit them right here)'} onClick={(e) => (e.stopPropagation(), setOpen(!open))}>
        {t.subtasks.map((x) => (x.done ? '✅' : '⬜')).join('')} {t.subtasks.length - left.length}/{t.subtasks.length}
        {left[0] && (
          <span>
            {' '}
            · next: <b>{left[0].blocker ? '🚧 ' : ''}{left[0].title}</b>
          </span>
        )}{' '}
        <span className="muted">{open ? '▴' : '▸'}</span>
      </button>
      {open && (
        <div className="sub-list">
          {t.subtasks.map((x, i) => (
            <StepRow key={x.id} t={t} s={x} i={i} drag={drag} over={over} setDrag={setDrag} setOver={setOver} />
          ))}
          <input autoFocus={!t.subtasks.length} placeholder="+ tiny next step ⏎" value={newSub} onChange={(e) => setNewSub(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} onBlur={add} />
          {moved && (
            <span className="muted small steps-moved">
              {t.blocked ? '🚧 Blocked now: it moves to the 🚧 Blocked section when you fold the steps (▴).' : '🔓 Not blocked any more: it goes back up the Queue when you fold the steps (▴).'}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 📍 The checkpoint note (D-410…D-413, D-426): where you are, edited in place any time. Shows 2 lines + ▸ more.
 * `stagent:checkpoint` with this id opens it for typing (the Queue hint's "Take me there", D-414).
 */
export function CheckpointNote({ id, text, onSave }: { id: string; text?: string; onSave: (text: string) => unknown }) {
  const [edit, setEdit] = useState(false);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState(text ?? '');
  useEffect(() => {
    if (!edit) setDraft(text ?? '');
  }, [text, edit]);
  useEffect(() => {
    const go = (e: Event) => (e as CustomEvent<string>).detail === id && setEdit(true);
    window.addEventListener('stagent:checkpoint', go);
    return () => window.removeEventListener('stagent:checkpoint', go);
  }, [id]);
  const save = () => (setEdit(false), draft.trim() !== (text ?? '').trim() && onSave(draft));
  if (edit)
    return (
      <div className="checkpoint editing" onClick={(e) => e.stopPropagation()}>
        <span>📍</span>
        <textarea
          autoFocus
          rows={Math.min(6, Math.max(2, draft.split('\n').length))}
          value={draft}
          placeholder="Where you are, so you can jump back in. Up to 500 characters; Moma's crew reads it, so a longer note costs a bit more per run."
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => (e.key === 'Escape' ? (setDraft(text ?? ''), setEdit(false)) : e.key === 'Enter' && (e.ctrlKey || e.metaKey) && save())}
        />
      </div>
    );
  if (!text)
    return (
      <button className="target-chip checkpoint-add" title="Leave a note on where you are: future-you will thank you" onClick={(e) => (e.stopPropagation(), setEdit(true))}>
        📍 + checkpoint
      </button>
    );
  const long = text.split('\n').length > 2 || text.length > 180;
  return (
    <div className={`checkpoint ${more ? 'open' : ''}`} title="Your checkpoint note: click to edit" onClick={(e) => (e.stopPropagation(), setEdit(true))}>
      📍 <span className="cp-text">{text}</span>
      {long && (
        <button className="link" onClick={(e) => (e.stopPropagation(), setMore(!more))}>
          {more ? '▴ less' : '▸ more'}
        </button>
      )}
    </div>
  );
}

/**
 * ⏰ Overtime: quiet, visual only, on the NOW card (D-378, D-459, D-480): a doing task past 1.5× Moma's estimate
 * (at least +15 min). Over the estimate only; being past your work hours alone never nudges.
 */
function Overtime({ t, now }: { t: TaskView; now: number }) {
  const est = t.moma?.estimateMin;
  if (t.state !== 'doing' || !est) return null;
  const spent = Math.round(((t.stints ?? []).reduce((n, [a, b]) => n + b - a, 0) + (t.doingSince ? now - t.doingSince : 0)) / 60_000);
  if (spent < Math.max(est * 1.5, est + 15)) return null;
  return (
    <span className="overtime" title={`Moma guessed ~${dur(est)}; you are at ${dur(spent)}. Just so you know.`}>
      ⏰ {dur(spent - est)} over
    </span>
  );
}

/** "after 21:00 / fri 9:00 / @task / "boss arrives"" in the quick-add box → cut before the due hint reads it (the server does the real parse). */
const AFTER_RE = new RegExp(`\\bafter\\s+(?:["“][^"”]+["”]|@\\S+|(?:(?:today|tonight|tomorrow|tmrw?|tmr|${DAY_RE}|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?)\\s+)?(?:at\\s+)?\\d{1,2}(?:[:.h]\\d{2}|\\s*(?:am|pm)))`, 'i');

const SESSION_DOT: Record<SessionState, string> = { 'needs-you': '🔴', done: '🟢', working: '🔵', background: '⏳', idle: '⚪', ended: '⚫' };

/**
 * 📦 Pick the ONE task a session works on (D-136): search open tasks · ＋ new task from this session · unlink.
 * Linking again MOVES the session (one task per session).
 */
export function TaskPicker({ s, tasks, onClose, toast }: { s: SessionView; tasks: TaskView[]; onClose: () => void; toast: (text: string, kind?: 'ok' | 'warn' | 'err') => void }) {
  const [q, setQ] = useState('');
  const open = tasks.filter((t) => !t.archived && t.state !== 'done');
  const n = q.trim().toLowerCase();
  const hits = (n ? open.filter((t) => t.title.toLowerCase().includes(n) || t.notes?.toLowerCase().includes(n)) : open).slice(0, 6);
  const newTitle = q.trim() || s.title || `${s.animal.name} · ${s.folder}`;

  async function link(taskId: string | null, title?: string) {
    const r = await post('/api/session/task', { id: s.id, taskId });
    toast(r.ok ? (taskId ? `📦 ${s.animal.emoji} ${s.animal.name} → 📝 ${title}` : `📦 ${s.animal.emoji} ${s.animal.name} unlinked`) : (r.error ?? 'Could not link'), r.ok ? 'ok' : 'warn');
    onClose();
  }
  async function create() {
    const r = await post('/api/task/create', { title: newTitle });
    if (r.task?.id) await link(r.task.id, r.task.title);
  }

  // same menu as Lazer's "/" and "@" (Lazer.tsx): icon · bold label · muted detail, ↑↓ Enter Esc
  const opts: { key: string; icon: string; label: string; sub?: string; cls?: string; run: () => void }[] = [
    ...hits.map((t) => ({
      key: t.id,
      icon: '📝',
      label: t.title,
      sub: [t.due && `⏰ ${dueLabel(t.due)}`, s.task?.id === t.id && 'current'].filter(Boolean).join(' · ') || undefined,
      run: () => link(t.id, t.title),
    })),
    { key: 'new', icon: '＋', label: `New task: ${newTitle}`, sub: 'create it + link this session', cls: 'new', run: create },
    ...(s.task ? [{ key: 'unlink', icon: '✕', label: `Unlink from ${s.task.title}`, cls: 'unlink', run: () => link(null) }] : []),
  ];
  const [pick, setPick] = useState(0);
  const cur = Math.min(pick, opts.length - 1);

  return (
    <div className="editor pick-menu" onClick={(e) => e.stopPropagation()}>
      <input
        autoFocus
        className="pick-input"
        placeholder={`📦 Which task is ${s.animal.emoji} ${s.animal.name} working on? Type to search…`}
        value={q}
        onChange={(e) => (setQ(e.target.value), setPick(0))}
        onKeyDown={(e) => {
          const k = e.key;
          if (k === 'ArrowDown' || k === 'ArrowUp') {
            e.preventDefault();
            setPick((p) => (Math.min(p, opts.length - 1) + (k === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length);
          } else if (k === 'Enter' || k === 'Tab') (e.preventDefault(), opts[cur]?.run());
          else if (k === 'Escape') (e.preventDefault(), e.stopPropagation(), onClose());
        }}
      />
      {opts.map((o, i) => (
        <div key={o.key} className={`opt ${i === cur ? 'on' : ''} ${o.cls ?? ''}`} onMouseDown={(e) => (e.preventDefault(), o.run())} onMouseEnter={() => setPick(i)}>
          <span className="opt-icon">{o.icon}</span>
          <b>{o.label}</b>
          {o.sub && <span className="muted">{o.sub}</span>}
        </div>
      ))}
      <div className="opt-hint">↑↓ pick · Enter / Tab choose · Esc close · one task per session — it gets that task's deadline</div>
    </div>
  );
}

/** 🔗 open one of a task's links (none = the highlighted one). A 👽 link goes to Lazer → his tab. */
export async function openLink(t: TaskView, link: number | undefined, toast: (text: string, kind?: 'ok' | 'warn' | 'err') => void): Promise<void> {
  // 🧘 a link that opens VSCode / an app (or hands Lazer a job) is work: during a break it asks first; a web page doesn't (D-374)
  const target = t.links?.[link ?? t.linkSel ?? 0];
  if (breakNow.on && target && target.kind !== 'url') return afterBreak('open it', (): unknown => openLink(t, link, toast));
  const r = await api.open(t.id, link);
  if (r.ok && r.lazer) {
    window.dispatchEvent(new Event('stagent:lazer'));
    return toast(`👽 Sent to Lazer: "${t.title}"`, 'ok');
  }
  toast(r.ok ? `Opened. Clock's running on "${t.title}".` : (r.message ?? 'Could not open'), r.ok ? 'ok' : 'warn');
}

const STATE = {
  todo: { icon: '⬜', word: 'To do' },
  doing: { icon: '⏳', word: 'Doing' },
  done: { icon: '✅', word: 'Done' },
} as const;

export function TaskItem({
  t,
  big,
  allTags,
  now,
  selected,
  editing,
  apps,
  setEditing,
  onSelect,
  toast,
  onDelete,
  onJump,
}: {
  t: TaskView;
  big?: boolean;
  allTags: Tag[]; // 🏷️ every tag
  now: number;
  selected: string | null;
  editing: Editing;
  apps: string[];
  setEditing: (e: Editing) => void;
  onSelect: (id: string | null) => void;
  toast: (text: string, kind?: 'ok' | 'warn' | 'err') => void;
  onDelete: (t: TaskView) => void; // 🗑 for real — Undo lives in the toast
  onJump?: (sessionId: string) => void; // 📦 its sessions: view + jump only (D-135)
}) {
  const ed = editing?.id === t.id ? editing.kind : null;
  const { folded, fold, unfold } = useFold(() => (ed && setEditing(null), selected === t.id && onSelect(null)));
  const st = STATE[t.state];
  const left = t.subtasks.filter((s) => !s.done);
  const overdue = t.due && t.due < now && t.state !== 'done';
  const openDays = Math.floor((now - t.createdAt) / 86_400_000);
  const drag = t.state === 'todo' && !t.archived && live.dragDays > 0 && openDays >= live.dragDays; // 🐢 it's been sitting here (D-124, ⚙ D-211)

  const open = (link?: number) => openLink(t, link, toast);
  const pick = useContext(PickCtx);
  // 🔁 ⏩ skip this one (D-656); 🏖️ when a daily / weekdays one lands on a day off: it was never meant for that day
  const daily = t.repeat && ('weekdays' in t.repeat || (t.repeat.unit === 'day' && t.repeat.every === 1));
  const vacation = !!(daily && t.due && isDayOff(new Date(t.due)) && t.state !== 'done' && !t.archived);
  const skipIcon = vacation ? '🏖️' : '⏩';
  const vacationHint = `🏖️ Due on your day off: click [${skipIcon} Skip once] below to skip it and get the next repeat.`;

  const buttons: ActionButton[] = [
    ...(t.state === 'done'
      ? [{ icon: '↩', label: 'Reopen', key: '', onClick: () => api.action(t.id, 'reopen') }]
      : [
          t.state === 'doing'
            ? { icon: '⏸', label: 'Pause', key: 'Space', onClick: () => api.action(t.id, 'pause') }
            : { icon: '▶', label: 'Start', key: 'Space', onClick: () => api.action(t.id, 'start') },
          { icon: '✓', label: 'Done', key: 'Alt+D', onClick: () => confirmThen(`Mark "${t.title}" done?`, () => api.action(t.id, 'done')) },
          ...(t.repeat && !t.archived
            ? [{ icon: skipIcon, label: 'Skip once', key: '', onClick: () => confirmThen(`Skip "${t.title}" this time? The next repeat appears; no win is counted.`, () => api.action(t.id, 'skip')) }]
            : []),
          // 🧶 stuck or unsure → Lazer asks small questions (D-273, D-284)
          { icon: '🧶', label: 'Untangle', key: '', onClick: () => (untangleWith(mentionSlug(t.title) || t.id.slice(0, 8)), emit({ type: 'untangle:asked', id: t.id })), tour: big ? 'untangle' : undefined },
          ...(t.archived ? [] : feelButtons(t.feel, (feel) => api.update(t.id, { feel }))), // 🥪 D-774
          // 💘 dull → Lazer reframes it once (D-777, D-810)
          { icon: '💘', label: 'Make it interesting', key: '', onClick: () => (interestingWith(mentionSlug(t.title) || t.id.slice(0, 8)), emit({ type: 'interesting:asked', id: t.id })) },
        ]),
    ed === 'task'
      ? { icon: '▴', label: 'Close edit', key: 'Esc', onClick: () => setEditing(null) }
      : { icon: '✎', label: 'Edit', key: 'E', onClick: () => setEditing({ id: t.id, kind: 'task' }) },
    t.archived
      ? { icon: '↩', label: 'Unarchive', key: 'Alt+A', onClick: () => api.action(t.id, 'unarchive') }
      : { icon: '📦', label: 'Archive', key: 'Alt+A', onClick: () => setEditing({ id: t.id, kind: 'archive' }) },
    { icon: '🗑', label: 'Delete', key: 'Alt+Del', onClick: () => confirmThen(`Delete "${t.title}"?`, () => onDelete(t)), danger: true },
  ];

  const tagRow = <TagRow own={t.tags} tags={allTags} editing={ed === 'tags'} onEdit={() => setEditing(ed === 'tags' ? null : { id: t.id, kind: 'tags' })} onSet={(ids) => api.update(t.id, { tags: ids })} />;

  return (
    <div
      id={`s-${t.id}`}
      className={`${big ? 'card now pulse' : 'row'} task ${t.state} ${t.archived ? 'is-archived' : ''} ${selected === t.id ? 'sel' : ''} ${folded ? 'folded' : ''}`}
      style={tint(t)}
      onClick={() => onSelect(t.id)}
      // a double-click on something clickable inside (a session's button, a link, a step box) belongs to that thing,
      // not the card: it bubbled up and opened the task's link too
      onDoubleClick={(e) => !big && !(e.target as Element).closest('button, a, input, select, textarea, [role="button"]') && (t.links?.length ? open() : setEditing({ id: t.id, kind: 'task' }))}
      onMouseLeave={unfold}
    >
      <div className="item-head">
        <span className={big ? 'halo' : 'emoji'}><span className="glyph">📝</span></span>
        <div className="who">
          <div className="name" title={t.title}>{t.title}</div>
          {t.notes && <div className="title">{t.notes.split('\n')[0]}</div>}
        </div>
        {t.due && (
          <span className={`due ${overdue ? 'overdue' : ''}`} title={t.state === 'done' ? undefined : dueTip(t.due, now, { startBy: t.startBy, startBuffer: t.startBuffer, workMin: t.moma?.estimateMin, learnMin: t.moma?.learnMin }) + (vacation ? `\n\n${vacationHint}` : '')}>
            ⏰ {isDayOff(new Date(t.due)) && t.state !== 'done' && <span title={vacation ? vacationHint : 'Due on one of your days off'}>⚠️ </span>}
            {dueLabel(t.due)}
          </span>
        )}
        <span className={`badge task-${t.state}`}>
          {st.icon} {st.word}
          {t.state === 'doing' && t.doingSince ? ` · ${ago(t.doingSince, now)}` : ''}
        </span>
        {t.state !== 'done' && !t.archived && <Effort s={t} />}
        {t.state !== 'done' && !t.archived && <ScoreBadge s={t} />}
        {t.state !== 'done' && !t.archived && (
          <button className="prio" title="Your priority (hotkey P)" onClick={(e) => (e.stopPropagation(), setEditing({ id: t.id, kind: 'priority' }))}>
            {t.priority}
          </button>
        )}
      </div>
      {/* the extras (🚧 🌱 🔁 🐢 ⏰) wrap on their own row */}
      <div className="item-chips">
        <BlockerChip t={t} pick={pick} />
        {t.learning && t.state !== 'done' && <span className="new-to-me" title="New to you: Moma adds time to learn it first">🌱 new</span>}
        {t.state !== 'done' && !t.archived && <FeelChip feel={t.feel} />}
        {t.repeat && <span className="repeat" title="Recurring: when you finish it, the next one appears">🔁 {repeatLabel(t.repeat)}</span>}
        {drag && <span className="drag" title={`Sitting here ${openDays} days. Moma may suggest a tiny first step.`}>🐢 {openDays} d</span>}
        {t.redoxFit && t.state !== 'done' && !t.archived && <RedoxFitChip t={t} fit={t.redoxFit} />}
        {big && <Overtime t={t} now={now} />}
      </div>

      <StepsBlock t={t} />
      {/* 📦 the sessions working on it, any workspace — click = jump (the link is changed on the session, D-135) */}
      {!!t.sessions?.length && (
        <div className="task-sessions" onClick={(e) => e.stopPropagation()}>
          {t.sessions.map((x) => (
            <button key={x.id} className={`sess-chip ${x.archived ? 'arch' : ''}`} title={`Jump to ${x.name} · ${x.title || x.folder} (${x.archived ? 'archived' : x.state})`} onClick={() => onJump?.(x.id)}>
              {x.emoji} {x.name} <span className="muted">· {x.title || x.folder}</span> <span className="small">{x.archived ? '📦' : SESSION_DOT[x.state]}</span>
            </button>
          ))}
          {!!t.sessionFocusMin && (
            <span className="muted small" title="Finished sessions' time (their own ledgers) — kept apart from the task's own clock">
              + {dur(t.sessionFocusMin)} in {t.sessions.filter((x) => x.archived).length || t.sessions.length} session{t.sessions.length > 1 ? 's' : ''}
            </span>
          )}
        </div>
      )}
      {/* 📍 always there, edited in place, any time (D-410); empty → "📍 + checkpoint" */}
      {!t.archived && <CheckpointNote id={t.id} text={t.leftOff} onSave={(text) => api.update(t.id, { leftOff: text })} />}
      {t.lazerDone && t.state !== 'done' && (
        <div className="lazer-review" onClick={(e) => e.stopPropagation()}>
          <div>
            <b>👽 Done by Lazer · review</b> <span className="muted small">{ago(t.lazerDone.at, now)} ago</span>
          </div>
          <div className="small">{t.lazerDone.result}</div>
          <div className="perm-buttons">
            <button className="btn" title="You checked it — mark done (the 👽 tag stays)" onClick={() => post('/api/task/lazer-review', { id: t.id, ok: true })}>
              ✓ Got it
            </button>
            <button className="btn" title="Back to todo — Lazer's result stays in the chat" onClick={() => post('/api/task/lazer-review', { id: t.id, ok: false })}>
              ↩ Not yet
            </button>
          </div>
        </div>
      )}
      {t.lazerDone && t.state === 'done' && <div className="muted small">👽 Done by Lazer</div>}
      {!!t.links?.length && (
        <div className="target-chips">
          {t.links.map((l, i) => {
            const href = linkHref(l, pick.vscodeScheme);
            const tip = i === (t.linkSel ?? 0) ? (t.links!.length > 1 ? 'Open (Enter) · L = next link' : 'Open (Enter)') : 'Open';
            // a real <a>: hover shows the address in the browser's corner, right-click copies it. A plain click still
            // goes through the server (it opens the right app + starts the clock); Ctrl / middle-click = the browser's own
            const click = (e: MouseEvent) => {
              e.stopPropagation();
              if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              open(i);
            };
            return href ? (
              <a key={i} href={href} className={`target-chip ${i === (t.linkSel ?? 0) ? 'on' : ''}`} title={tip} onClick={click}>
                ↗ {targetLabel(l)}
              </a>
            ) : (
              <button key={i} className={`target-chip ${i === (t.linkSel ?? 0) ? 'on' : ''}`} title={tip} onClick={click}>
                ↗ {targetLabel(l)}
              </button>
            );
          })}
        </div>
      )}
      {/* 🗯 same spot as on a session card: after what the item is about, before its time */}
      {big && t.moma?.debate && <DebateToggle id={t.id} lines={t.moma.debate} />}
      {t.ledger && (
        <div className="muted small">
          <button
            className="ledger"
            title="Time spent: only while it was [⏳ Doing] (paused time doesn't count). Click to fix — Moma learns from it."
            onClick={(e) => (e.stopPropagation(), setEditing({ id: t.id, kind: 'ledger' }))}
          >
            ⏱ {t.ledger.start < t.ledger.end ? `${hhmm(t.ledger.start)} → ${hhmm(t.ledger.end)} · ` : ''}
            {t.ledger.focusMin || t.ledger.edited ? dur(t.ledger.focusMin) : 'never started'}
            {t.ledger.edited ? ' ✎' : ' (auto) ✎'}
          </button>
        </div>
      )}
      {t.archived && <div className="muted small">📦 archived {ago(t.archived.at, now)} ago · {t.archived.reason}</div>}

      {/* 🏷️ its tags at the bottom, above the buttons (D-248); rows show them when they open */}
      {big && tagRow}
      {big && vacation && <div className="vacation-hint small">{vacationHint}</div>}
      {big && !!t.worklogs && <WorkLogToggle id={t.id} count={t.worklogs} />}
      {big && <HistoryToggle id={t.id} />}
      <ActionPanel buttons={buttons} big={big} onFold={fold}>
        {t.moma?.debate && <DebateToggle id={t.id} lines={t.moma.debate} />}
        {!!t.worklogs && <WorkLogToggle id={t.id} count={t.worklogs} />}
        <HistoryToggle id={t.id} />
        {tagRow}
        {vacation && <div className="vacation-hint small">{vacationHint}</div>}
      </ActionPanel>

      {ed === 'task' && <TaskEditor t={t} apps={apps} allTags={allTags} onClose={() => setEditing(null)} />}
      {ed === 'archive' && <ArchiveBox onPick={(r) => (setEditing(null), confirmThen(`Archive "${t.title}" (${r})?`, () => api.action(t.id, 'archive', r)))} />}
      {ed === 'priority' && <PriorityBox value={t.priority} onSave={(p) => (api.update(t.id, { priority: p }), setEditing(null))} />}
      {ed === 'ledger' && t.ledger && (
        <LedgerBox value={t.ledger.focusMin} auto={t.ledger.focusMinAuto} onSave={(m) => (post('/api/task/ledger', { id: t.id, focusMin: m }), setEditing(null))} />
      )}
    </div>
  );
}

/** 🔁 choices in the editor (quick-add understands more: "every 3 days", "every mon"…). */
const REPEATS: { label: string; value: Repeat | null }[] = [
  { label: '— no —', value: null },
  { label: '🔁 daily', value: { every: 1, unit: 'day' } },
  { label: '🔁 weekdays', value: { weekdays: true } },
  { label: '🔁 weekly', value: { every: 1, unit: 'week' } },
  { label: '🔁 every 2 weeks', value: { every: 2, unit: 'week' } },
  { label: '🔁 monthly', value: { every: 1, unit: 'month' } },
];

/** Title, notes, tags, due, links. Steps live on the card now (D-425). Saves as you go (blur / Enter / change). */
function TaskEditor({ t, apps, allTags, onClose }: { t: TaskView; apps: string[]; allTags: Tag[]; onClose: () => void }) {
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? '');
  // 🔗 several links (D-348): the row below adds one; ✕ on a chip removes it
  const [kind, setKind] = useState<JumpTarget['kind'] | ''>('');
  const [value, setValue] = useState('');
  const links = t.links ?? [];
  const appAt = (a: string) => links.findIndex((l) => l.kind === 'app' && l.app === a);

  const addLink = (k: typeof kind, v: string) => {
    if (!k || !v.trim()) return;
    const key = k === 'url' ? 'url' : k === 'app' ? 'app' : k === 'lazer' ? 'prompt' : 'path';
    setValue('');
    return api.update(t.id, { addLink: { kind: k, [key]: v.trim() } });
  };

  return (
    <div className="editor task-editor" onClick={(e) => e.stopPropagation()}>
      <label>
        <span>Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && api.update(t.id, { title })} />
      </label>
      <label>
        <span>Notes</span>
        <textarea
          rows={2}
          value={notes}
          placeholder="up to 500 characters · Moma's crew reads all of it, so longer notes cost a bit more per run"
          title="Up to 500 characters. Moma's crew reads all of it, so longer notes cost a bit more per run."
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => api.update(t.id, { notes })}
        />
      </label>

      <div className="field">
        <span>Tags</span>
        <TagPicker inline tags={allTags} selected={t.tags ?? []} onChange={(ids) => api.update(t.id, { tags: ids })} placeholder="🏷️ a tag… (they decide which 🕶️ lens shows it)" />
      </div>

      <div className="field">
        <span>New to me</span>
        <label className="check-line">
          <input type="checkbox" checked={!!t.learning} onChange={(e) => api.update(t.id, { learning: e.target.checked })} />
          <span>🌱 I'll have to learn something first: Moma adds learning time to her estimate</span>
        </label>
      </div>

      <div className="field">
        <span>Colour</span>
        <div className="swatches" role="radiogroup" aria-label="Card colour">
          {COLORS.map((c) => (
            <button key={c} className={`swatch ${t.color === c ? 'on' : ''}`} style={{ background: c }} role="radio" aria-checked={t.color === c} title={t.color === c ? 'This card’s colour' : 'Use this colour'} onClick={() => api.update(t.id, { color: c })} />
          ))}
        </div>
      </div>

      <label>
        <span>Due</span>
        <DateTimeField value={t.due} allowEmpty onChange={(ms) => api.update(t.id, { due: ms })} />
      </label>

      <label>
        <span>Repeats</span>
        <select
          value={REPEATS.findIndex((r) => JSON.stringify(r.value) === JSON.stringify(t.repeat ?? null))}
          onChange={(e) => api.update(t.id, { repeat: REPEATS[Number(e.target.value)]?.value ?? null })}
        >
          {REPEATS.map((r, i) => (
            <option key={r.label} value={i}>
              {r.label}
            </option>
          ))}
          {t.repeat && REPEATS.every((r) => JSON.stringify(r.value) !== JSON.stringify(t.repeat)) && (
            <option value={-1}>🔁 {repeatLabel(t.repeat)}</option>
          )}
        </select>
      </label>

      <div className="field">
        <span>Opens</span>
        {/* one click: your apps (no address to type); click again = remove */}
        <div className="app-chips">
          {apps.map((a) => {
            const at = appAt(a);
            return (
              <button key={a} className={`app-chip ${at >= 0 ? 'on' : ''}`} onClick={() => (at >= 0 ? api.update(t.id, { removeLink: at }) : addLink('app', a))}>
                🧩 {a}
              </button>
            );
          })}
        </div>
        {links.some((l) => l.kind !== 'app' || !apps.includes(l.app)) && (
          <>
            <span />
            <div className="app-chips">
              {links.map((l, i) =>
                l.kind === 'app' && apps.includes(l.app) ? null : (
                  <button key={i} className="app-chip on" title="Remove this link" onClick={() => api.update(t.id, { removeLink: i })}>
                    {targetLabel(l)} ✕
                  </button>
                ),
              )}
            </div>
          </>
        )}
        <span />
        <div className="target-row">
          <select value={kind} onChange={(e) => (setKind(e.target.value as typeof kind), setValue(''))}>
            <option value="">＋ add a link…</option>
            <option value="url">🌐 link / ✉️ mailto</option>
            <option value="app">🧩 app (or click a chip above)</option>
            <option value="path">📂 file or folder</option>
            <option value="vscode">💻 folder in VSCode</option>
            <option value="lazer">👽 ask Lazer to do it</option>
          </select>
          {kind === 'app' ? (
            <select value={value} onChange={(e) => addLink('app', e.target.value)}>
              <option value="">pick…</option>
              {apps.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          ) : kind ? (
            <input
              placeholder={
                kind === 'url' ? 'https://… or mailto:anna@…?subject=…' : kind === 'lazer' ? '/your-skill or a request' : 'C:\\Users\\you\\Documents\\file.pdf'
              }
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => addLink(kind, value)}
              onKeyDown={(e) => e.key === 'Enter' && addLink(kind, value)}
            />
          ) : null}
        </div>
        <span />
        <span className="muted small">Add your own apps to apps.json in %LOCALAPPDATA%\VS-Stagent (exe + args, or a uri like msteams:).</span>
      </div>
      {/* clear way out: everything saves as you go, so closing never loses anything */}
      <div className="editor-foot">
        <span className="muted small">Saves as you go · Esc closes</span>
        <button className="btn" onClick={onClose}>
          ✓ Done editing
        </button>
      </div>
    </div>
  );
}

/** 📝 quick add — "Reply Anna by 15:00" sets a due time. T focuses it. */
/**
 * 📝 quick add — understands "tomorrow 9am", "by fri", "tonight", "in 2h", "20/11", "every weekday 9:30" (D-124).
 * What it understood shows INSIDE the box (overlay → the layout never jumps while you type).
 */
export function QuickAdd({ snap }: { snap?: Pick<Snapshot, 'tags' | 'lenses' | 'lens'> | null }) {
  const [text, setText] = useState('');
  const h = text.trim() ? parseHashTags(text) : undefined; // 🏷️ "#study" → a tag (D-243)
  const after = h?.title.match(AFTER_RE); // 🚧 shown as its own hint, never mistaken for the due (D-439)
  const p = h ? parseWhen(after ? h.title.replace(after[0], ' ') : h.title) : undefined;
  const tags = h ? tagHint(h.names, snap ?? undefined) : undefined; // `🟦 study · 🟪 gym (new)` (D-256)
  const hint = [after && `🚧 ${after[0]}`, p?.due && `⏰ ${dueLabel(p.due)}`, p?.repeat && `🔁 ${repeatLabel(p.repeat)}`].filter(Boolean).join(' · ');
  // 🏷️ the tags it will get float just under the box (the box keeps its typing room; nothing below moves)
  const tagLine = tags && [tags.text && `🏷️ ${tags.text}`, tags.hidden && `🕶️ won't show in ${tags.hidden}`].filter(Boolean).join(' · ');
  return (
    <span className="quick-add-wrap">
      <input
        id="quick-add"
        className="quick-add"
        placeholder='📝 + task (T) — "Reply to Anna tomorrow 9am", "Read ch. 3 #study" ⏎'
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) {
            post('/api/task/create', { title: text }).then(sayWhy);
            setText('');
          }
        }}
      />
      {hint && <span className="quick-hint">{hint}</span>}
      {tagLine && <span className={`quick-tags ${tags?.hidden ? 'warn' : ''}`}>{tagLine}</span>}
    </span>
  );
}

/** 💡 proposal cards: wellness (plain timers) or Moma's one idea. Never a real item until you say so. */
export function SuggestionCard({ s }: { s: Suggestion }) {
  const act = (action: string) => post('/api/suggest', { id: s.id, action });
  return (
    <div className={`suggestion ${s.source}`}>
      <span className="s-emoji">{s.emoji}</span>
      <div className="s-text">
        <b>{s.title}</b>
        <div className="small muted">
          {s.why}
          {s.forLazer && ' · 👽 Lazer could do this'}
        </div>
      </div>
      {s.link ? (
        // 🔗 "this session works on that task" (D-142)
        <>
          <button className="btn" title="The session joins the task and gets its deadline" onClick={() => act('link')}>
            🔗 Link
          </button>
          <button className="btn" title="Not related — never suggested again" onClick={() => act('nah')}>
            Nah
          </button>
        </>
      ) : null}
      {s.untangle ? (
        // 🧶 a put-off task: Lazer asks small questions (D-284). Offered once per task either way
        <>
          <button className="btn" title="Opens 👽 Lazer with the question typed in" onClick={async () => (await act('untangle'), untangleWith(s.untangleRef ?? s.untangle!), emit({ type: 'untangle:asked', id: s.untangle! }))}>
            🧶 Untangle
          </button>
          <button className="btn" title="Not stuck — never offered again for this task" onClick={() => act('nah')}>
            Nah
          </button>
        </>
      ) : null}
      {s.nudge ? (
        // 💤 🎗️ 🤹🏻‍♂️ (D-405, D-407, D-482): 🔜 wears the animal-face outline (glyph)
        <>
          {s.nudge === 'bedtime' && (
            <button className="btn" onClick={() => act('going')}>
              💤 Going
            </button>
          )}
          {s.nudge === 'reminder' && (
            <button className="btn" onClick={() => act('done')}>
              ✓ Done
            </button>
          )}
          {s.nudge !== 'juggle' && (
            <button className="btn" title="Ask me again in 15 minutes" onClick={() => act('later')}>
              <span className="glyph">🔜</span> 15 more min
            </button>
          )}
          {s.nudge === 'juggle' && (
            <button className="btn" title="Got it: not again today" onClick={() => act('ok')}>
              OK
            </button>
          )}
        </>
      ) : null}
      {s.checkpoint ? (
        // 📍 you just left a task: a hint, never a forced box (D-414, D-434). Take me there keeps it up
        <>
          <button className="btn" title="Your note is fine as it is" onClick={() => act('noted')}>
            Already noted
          </button>
          <NavLink className="btn" title="Open its 📍 note on the card" href={itemHref({ id: s.checkpoint })} onGo={() => window.dispatchEvent(new CustomEvent('stagent:goto', { detail: { id: s.checkpoint, checkpoint: true } }))}>
            Take me there
          </NavLink>
          <button className="btn" onClick={() => act('nah')}>
            Nah
          </button>
        </>
      ) : null}
      {s.blockStep ? (
        // 🚧 a manual blocker's daily nudge (D-438): tick it, or ask again tomorrow
        <>
          <button className="btn" title="It cleared: tick that step" onClick={() => act('cleared')}>
            ✓ Cleared
          </button>
          <button className="btn" title="Not cleared yet: ask again later" onClick={() => act('later')}>
            Not yet
          </button>
        </>
      ) : null}
      {s.source === 'moma' && !s.link && !s.untangle && !s.learn && !s.blockStep && !s.checkpoint && !s.nudge && (
        <button
          className="btn"
          title="Lazer does it now — you'll find it in the [👽 Lazer] tab"
          onClick={async () => {
            await act('lazer'); // handled → Moma won't suggest it again
            const r = await post('/api/lazer/send', { text: `Please do this for me now: ${s.title}` });
            if (r.ok) window.dispatchEvent(new Event('stagent:lazer'));
          }}
        >
          👽 Do it with Lazer
        </button>
      )}
      {s.nudge ? null : s.source === 'wellness' ? (
        <>
          <button className="btn" onClick={() => act('done')}>
            ✓ Done
          </button>
          <button className="btn" onClick={() => act('later')}>
            ⏰ Later
          </button>
          <button className="link" title={`No more ${s.id === 'water' ? '💧 water' : '🧘 stretch'} reminders. Back on: its checkbox on [⚙ → 💧 🧘 💤 🎗️ Reminders]`} onClick={() => act('off')}>
            stop these
          </button>
        </>
      ) : s.link || s.untangle || s.blockStep || s.checkpoint ? null : (
        <>
          <button className="btn" onClick={() => act('add')}>
            + Add task
          </button>
          <button className="btn" onClick={() => act('nah')}>
            Nah
          </button>
        </>
      )}
    </div>
  );
}
