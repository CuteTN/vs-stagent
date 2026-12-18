import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LazerItem, RedoxChange, RedoxNote, RedoxPlan, RedoxProfileView, RetroChecks, RetroPick, RetroxState, Snapshot, Win } from '../shared/types.ts';
import { confirmThen, getJson, lazerPrefill, post, Title } from './bits.tsx';
import { ProfileChips } from './RedoxPage.tsx';
import { FlowChart, FlowLegend } from './Flow.tsx';
import { flowBlocks, parseFlow, type Flow, type FNode } from './flow.ts';
import { useMentions } from './Mentions.tsx';
import { chatMd, onChatClick, QuestionCard, SentFiles, useAttachments } from './chatKit.tsx';
import { creatureName, winCreature } from './Pond.tsx';
import { NavLink } from './NavLink.tsx';
import { go, goHref, href, refOf, resolveRef } from './router.ts';

// 🪬 Retrox tab (wiki/retrox.md): chat on the left, his live chart on the right, a button makes the chart full width (D-514).
// No retro open → the first "message" is the searchable dropdown of done items (D-492).

const DRAFT_KEY = 'vs-stagent.retrox.draft';
const TASKS_ONLY_KEY = 'vs-stagent.retrox.tasksOnly'; // the list's "Tasks only" box, kept between visits
const LEGEND_KEY = 'vs-stagent.retrox.legend'; // ❓ stays open once you opened it, until you close it
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** "5 min ago", "3 h ago", "2 days ago" */
const since = (t: number) => {
  const m = Math.floor((Date.now() - t) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / 1440);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};
const RETROX_MODELS = [
  { v: 'opus', label: 'Opus' },
  { v: 'sonnet', label: 'Sonnet' },
  { v: 'haiku', label: 'Haiku (cheap)' },
];
const COLD = /^(Go ask Lazer\.|I don['’]t do the talkie\. Lazer does\.)/; // his two off-topic lines (D-496) → 👽 Ask Lazer (D-513)

/** His chart and Redox blocks live on the right; in the chat they shrink to one line. A block still streaming = "drawing…". */
/** 🎬 → a skill (D-766): VS-Stagent writes Lazer's prompt from the frame itself, so it never depends on Retrox agreeing */
const STEP_WORD: Partial<Record<FNode['kind'], string>> = { agent: '🤖 agent', check: '🔍 cross-check by a fresh agent', you: '🙋 needs me: stop and ask', wait: '🚧 wait: stop and tell me', cond: '❓ decide', call: '⤵ subflow' };
function skillPrompt(name: string, steps: FNode[], item: { id: string; title: string }): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/^redox-?/, '')
      .slice(0, 40) || 'my-workflow';
  const lines = steps
    .filter((n) => STEP_WORD[n.kind] && n.label)
    .map((n, i) => `${i + 1}. ${n.label} (${STEP_WORD[n.kind]})${n.prompt ? `\n   prompt that works: ${n.prompt}` : ''}`);
  return [
    `Build me a Claude skill from the 🎬 "${name}" run of my retro of "${item.title}" (@${item.id}).`,
    `Put it in ~/.claude/skills/${slug}/ (rename it if a better name fits; never a name starting with "redox"). If a skill of mine already covers this, update that one instead and tell me.`,
    '',
    'Its steps, in order:',
    ...lines,
    '',
    'The skill runs the agent steps itself and stops to ask me at the steps that need me.',
    `Also save ~/.claude/skills/${slug}/checks.md: 3–8 pairs, a line "Q: …" then a line "A: …", whose answers prove the skill still does this.`,
    'Ask me anything you need before you start.',
  ].join('\n');
}

const SKILL_RE = /```skill[^\n]*\n([\s\S]*?)\n```/g;
/** 🎬 his skill suggestion for 👽 Lazer (D-743): `name:` / `new:` lines, `---`, then the whole prompt */
function skillBlocks(text: string): { name: string; isNew: boolean; prompt: string }[] {
  return [...text.matchAll(SKILL_RE)].flatMap((m) => {
    const [head, ...body] = m[1].split(/\n---\s*\n/);
    const name = head.match(/^\s*name:\s*\/?([a-z0-9][a-z0-9-]*)/im)?.[1];
    const prompt = body.join('\n---\n').trim();
    return name && prompt ? [{ name, isNew: !/^\s*new:\s*no\b/im.test(head), prompt }] : [];
  });
}

const tidy = (t: string) =>
  t
    .replace(SKILL_RE, '\n\n> 🎬 *A skill for 👽 Lazer to build: below ↓*\n\n')
    .replace(/```skill[\s\S]*$/, '\n\n> 🎬 *writing the skill prompt…*')
    .replace(/````redox[^\n]*\n[\s\S]*?\n````/g, '\n\n> ♾️ *Redox changes: review them on the right →*\n\n')
    .replace(/```flow[^\n]*\n[\s\S]*?\n```/g, '\n\n> 🗺️ *Chart updated →*\n\n')
    .replace(/````redox[\s\S]*$/, '\n\n> ♾️ *writing the Redox changes…*')
    .replace(/```flow[\s\S]*$/, '\n\n> 🗺️ *drawing…*');

/** ❓ the legend opens at the top of the chart panel: glide up to it. Our own animation, not scrollTo's 'smooth' (Windows
 *  "Animation effects" off turns that into a jump; animations stay on here). */
function glideTop(el: HTMLElement | null): void {
  if (!el || el.scrollTop === 0) return;
  const from = el.scrollTop;
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 320);
    el.scrollTop = from * (1 - (1 - (1 - k) ** 3)); // ease-out
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function RetroxView({ retrox, routeRef, snap }: { retrox: RetroxState | null; routeRef?: string; snap: Snapshot | null }) {
  const [picks, setPicks] = useState<RetroPick[] | null>(null);
  const [wide, setWide] = useState(false);
  const [side, setSide] = useState<'chart' | 'changes'>('chart');
  const [note, setNote] = useState('');
  const [legend, setLegend] = useState(() => localStorage.getItem(LEGEND_KEY) === '1');
  const sideBody = useRef<HTMLDivElement>(null);
  useEffect(() => localStorage.setItem(LEGEND_KEY, legend ? '1' : '0'), [legend]);
  const open = retrox?.open;
  const items = retrox?.items ?? [];
  const busy = retrox?.status === 'thinking';

  const loadPicks = () =>
    getJson('/api/retrox/picks') // (demo-aware: the tour has its own list)
      .then((x) => setPicks(x.picks))
      .catch(() => setPicks([]));
  useEffect(() => void loadPicks(), [open?.id, open?.writtenAt]);

  // 🔗 the URL names the retro: a refresh / a new browser tab shows the same one. A ref opens only a retro that already
  // has a chat (starting a new one costs tokens: that takes a pick)
  const asked = useRef<string | undefined>(undefined);
  // 🔙 (back to the list): the URL goes to /retrox before the server has closed it; until then this retro must not
  // pull its own URL back (that reopened it)
  const leaving = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!open) leaving.current = undefined;
    if (!picks || (open && leaving.current === open.id)) return;
    const want = routeRef ? resolveRef(routeRef, picks) : undefined;
    if (want && want.id !== open?.id && want.hasRetro && !want.hidden && asked.current !== want.id) {
      asked.current = want.id;
      void post('/api/retrox/open', { id: want.id });
      return;
    }
    if (open && (!want || want.id === open.id)) {
      const ref = refOf({ id: open.id, title: open.title });
      if (routeRef !== ref) go('retrox', ref, { replace: true });
    } else if (!open && routeRef && !want?.hasRetro) go('retrox', undefined, { replace: true });
  }, [picks, routeRef, open?.id]);

  // 🗺️ the newest chart that parses; a broken newest one keeps the last good one on screen with a ⚠️
  const blocks = useMemo(() => items.flatMap((it) => (it.kind === 'assistant' && !it.streaming ? flowBlocks(it.text) : [])), [items]);
  const key = blocks.join('\u0000');
  const chart = useMemo((): { flow?: Flow; error?: string } => {
    let error: string | undefined;
    for (let i = blocks.length - 1; i >= 0; i--) {
      try {
        return { flow: parseFlow(blocks[i]), error };
      } catch (e) {
        error ??= (e as Error).message;
      }
    }
    return { error };
  }, [key]);

  // ♾️ after ✅ Final: his answer as a diff, fetched once he's done talking
  const lastRedox = [...items].reverse().find((it) => it.kind === 'assistant' && !it.streaming && it.text.includes('````redox'));
  const [changes, setChanges] = useState<RedoxPlan | { error: string } | null>(null);
  // 🧪 the checks move on without a new chat line (the checker answers, he labels): their state is part of the key
  const ck = open?.checks;
  const changesKey = `${open?.id}|${lastRedox?.at}|${busy}|${open?.writtenAt}|${ck ? `${ck.key}${ck.status}${ck.round}${ck.results.map((x) => x.label ?? '').join('')}` : ''}`;
  useEffect(() => {
    if (!lastRedox || busy) return setChanges(null);
    getJson('/api/retrox/changes')
      .then((x) => {
        const c = x.none ? null : x;
        setChanges(c);
        if (c && 'changes' in c && !c.written) setSide('changes');
      })
      .catch(() => setChanges(null));
  }, [changesKey]);
  useEffect(() => setSide('chart'), [open?.id]);

  return (
    <main className={`retrox-tab ${wide ? 'wide' : ''}`} data-tour="retrox">
      <div className="lazer-head retrox-head">
        <span className={`lazer-face ${retrox?.status ?? 'idle'}`}>🪬</span>
        <b>Retrox</b>
        {open && (
          <span className="retro-item" title={`Finished item · retro started ${day(open.startedAt)}`}>
            {open.emoji} {open.title}
          </span>
        )}
        <span className="muted small">
          {busy ? <><span className="snow-spin">❄️</span> thinking…</> : retrox?.status === 'waiting' ? '🔴 waiting for your answer on the card' : ck?.status === 'running' ? <><span className="snow-spin">🧪</span> checking…</> : open ? 'ready' : 'one job: a retro of something you finished'}
        </span>
        <span className="lazer-actions">
          {/* no 💰 here on purpose (D-619): a price tag mid-retro makes you overthink it; the cost is in 📊 Stats → 💰 Bills */}
          {/* the only place to pick his model (setting retroxModel); his next message runs on it and the chat carries on */}
          <select
            value={retrox?.model ?? 'opus'}
            disabled={busy}
            title={busy ? 'Wait until he has answered' : 'His model (applies to his next message)'}
            onChange={(e) => post('/api/settings', { retroxModel: e.target.value })}
          >
            {RETROX_MODELS.map((m) => (
              <option key={m.v} value={m.v}>
                {m.label}
              </option>
            ))}
          </select>
          {open && (
            <button
              className="btn danger"
              disabled={busy}
              title={busy ? 'Wait until he has answered' : open.writtenAt || open.before ? 'Delete this whole retro chat (Recycle Bin). What you wrote to ♾️ Redox stays, and the item keeps its ♾️ mark.' : 'Delete this whole retro chat (Recycle Bin), as if you never started it.'}
              onClick={() =>
                confirmThen(`Delete the whole retro chat of "${open.title}"? It goes to the Recycle Bin.${open.writtenAt || open.before ? ' What it wrote to ♾️ Redox stays.' : ''}`, () =>
                  post('/api/retrox/delete', {}).then((r) => {
                    if (!r.ok) return setNote(r.message ?? 'Couldn’t delete it.');
                    leaving.current = open.id;
                    goHref(href('retrox'));
                    void loadPicks();
                  }),
                )
              }
            >
              ✕
            </button>
          )}
          {open && (
            <NavLink
              className="btn"
              href={href('retrox')}
              title="Back to the list of finished items. This retro stays: pick it again any time."
              onGo={() => {
                leaving.current = open.id;
                goHref(href('retrox'));
                void post('/api/retrox/open', { id: null });
              }}
            >
              <span className="dark-emoji">🔙</span>
            </NavLink>
          )}
        </span>
      </div>

      <div className="retrox-body">
        <section className="retrox-chat">
          {open ? <Chat items={items} busy={busy} retrox={retrox!} setNote={setNote} snap={snap} /> : <Picker picks={picks} onPick={(p) => (setNote(''), post('/api/retrox/open', { id: p.id }).then((r) => !r.ok && setNote(r.message ?? 'Couldn’t start it.')))} />}
          {(note || retrox?.lastError) && <div className="jump-note">{note || `⚠️ ${retrox?.lastError}`}</div>}
        </section>

        <section className="retrox-side">
          <div className="retrox-side-head">
            {changes && 'changes' in changes ? (
              <span className="seg">
                <button className={`btn ${side === 'chart' ? 'on' : ''}`} onClick={() => setSide('chart')}>🗺️ Chart</button>
                <button className={`btn ${side === 'changes' ? 'on' : ''}`} onClick={() => setSide('changes')}>♾️ Redox changes</button>
              </span>
            ) : (
              <b>{open ? `🗺️ ${chart.flow?.title ?? 'The flow'}` : '♾️ Redox profiles'}</b>
            )}
            {chart.error && side === 'chart' && (
              <span className="flow-warn" title={`${chart.flow ? 'The newest chart has a mistake, so the last good one stays. ' : ''}${chart.error}`}>
                ⚠️ {chart.flow ? 'newest chart has a mistake' : chart.error}
              </span>
            )}
            {chart.error && side === 'chart' && open && !busy && (
              // he can't see the page: a chart that doesn't draw stays broken until someone tells him why
              <button
                className="btn mini"
                title="Sends him the mistake; he answers with the whole chart, fixed"
                onClick={() => post('/api/retrox/send', { text: `Your newest chart doesn't draw: ${chart.error}. Send the whole chart again, fixed.` }).then((r) => !r.ok && setNote(r.message ?? 'Retrox did not hear you.'))}
              >
                🪬 Ask him to fix it
              </button>
            )}
            {open && side === 'chart' && (
              <button className={`btn mini legend-btn ${legend ? 'on' : ''}`} title={legend ? 'Hide what the colours and shapes mean' : 'What do the colours and shapes mean?'} onClick={() => (!legend && glideTop(sideBody.current), setLegend((v) => !v))}>
                ?
              </button>
            )}
            <button className="btn mini retrox-wide-btn" title={wide ? 'Chat and chart side by side' : 'Chart full width'} onClick={() => setWide((w) => !w)}>
              {wide ? '⇤ Side by side' : '⇥ Full width'}
            </button>
          </div>
          <div className="retrox-side-body neu-scroll" ref={sideBody}>
            {open && side === 'chart' && (
              // grows open (height + fade), never snaps
              <div className={`legend-wrap ${legend ? 'open' : ''}`}>
                <div>
                  <FlowLegend />
                </div>
              </div>
            )}
            {side === 'changes' && changes ? (
              <Changes c={changes} onWritten={() => loadPicks()} />
            ) : !open ? (
              <Profiles picks={picks} />
            ) : chart.flow ? (
              <FlowChart key={key.length} flow={chart.flow} onSkill={open ? (name, steps) => lazerPrefill(skillPrompt(name, steps, open)) : undefined} />
            ) : (
              <div className="lazer-empty">
                <div className="big">🗺️</div>
                <p>The chart appears here as Retrox draws it.</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

// ---- ♾️ the profiles (D-594): what's in each; delete here. Rename + merge go through Retrox in a retro (D-599) ----------
/** 📝 the pending notes, one chip for Redox as a whole (D-717); opens to one line each */
function PendingNotes({ notes }: { notes: RedoxNote[] }) {
  const [open, setOpen] = useState(false);
  if (!notes.length) return null;
  return (
    <div className="redox-notes">
      <button
        className={`btn mini ${open ? 'on' : ''}`}
        title="Notes ♾️ Redox wrote while running a flow on a task: what didn't fit, a better prompt, a new trap. A retro of that task folds them in; nobody has to. Old ones are deleted after the time set in ⚙ Settings."
        onClick={() => setOpen((o) => !o)}
      >
        📝 {notes.length} pending note{notes.length === 1 ? '' : 's'} {open ? '▾' : '▸'}
      </button>
      {/* grows open (height + fade), never snaps */}
      <div className={`redox-prof-wrap ${open ? 'open' : ''}`}>
        <ul className="redox-prof-items">
          {notes.map((n) => (
            <li key={n.file}>
              <b>{n.title ? <Title text={n.title} /> : n.id}</b> <span className="muted small">· {n.profile ?? '?'} · {since(n.at)}</span>
              {n.first && <div className="muted small">{n.first}</div>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Profiles({ picks }: { picks: RetroPick[] | null }) {
  const [list, setList] = useState<RedoxProfileView[] | null>(null);
  const [notes, setNotes] = useState<RedoxNote[]>([]);
  const [openName, setOpenName] = useState<string | undefined>();
  const [msg, setMsg] = useState('');
  const load = () =>
    getJson('/api/redox/profiles')
      .then((x) => (setList(x.profiles), setNotes(x.notes ?? [])))
      .catch(() => setList([]));
  useEffect(() => void load(), [picks]); // picks reload after a Write: so do these
  if (!list) return <div className="muted small">Loading…</div>;
  if (!list.length)
    return (
      <div className="lazer-empty">
        <div className="big">♾️</div>
        <p>No ♾️ Redox profiles yet. A profile is your tuned workflow for one kind of task (a UI fix, a data fix…). Each retro you write goes into one; Retrox proposes which.</p>
        <PendingNotes notes={notes} />
      </div>
    );
  return (
    <div className="redox-profiles">
      <p className="muted small">
        Your tuned workflows, one per kind of task. Each profile is its own Claude skill, <code>redox-&lt;name&gt;</code>. A session loads the small ♾️ <code>/redox</code> router, which suggests one by your tags; you pick. Rename or merge: ask Retrox in a retro.
      </p>
      <PendingNotes notes={notes} />
      {list.map((p) => (
        <div key={p.name} className="redox-prof">
          <div className="redox-prof-head">
            <button className="btn mini" title={openName === p.name ? 'Hide its items' : 'Show the items retro’d into it'} onClick={() => setOpenName((n) => (n === p.name ? undefined : p.name))}>
              {openName === p.name ? '▾' : '▸'}
            </button>
            <NavLink className="redox-prof-name" href={href('redox', p.name)} title="Open this profile’s own page: its README and its chart">
              <b>{p.name}</b> ↗
            </NavLink>
            <span className="muted small">
              {p.items.length} item{p.items.length === 1 ? '' : 's'}
            </span>
            <button
              className="btn mini danger redox-prof-del"
              title="Delete this profile: its skill folder goes. The items keep their ♾️ (they were retro’d)."
              onClick={() =>
                confirmThen(`Delete the ♾️ Redox profile "${p.name}"? Its skill folder and everything Retrox wrote in it go.`, () =>
                  post('/api/redox/delete', { name: p.name }).then((r) => (setMsg(r.ok ? '' : (r.message ?? 'Couldn’t delete it.')), load())),
                )
              }
            >
              🗑️
            </button>
          </div>
          <div className="redox-line">{p.line}</div>
          <ProfileChips p={p} />
          {/* grows open (height + fade), never snaps */}
          <div className={`redox-prof-wrap ${openName === p.name ? 'open' : ''}`}>
            <ul className="redox-prof-items">
              {p.items.map((x) => (
                <li key={x.id}>
                  {x.emoji} <Title text={x.title} /> <span className="muted small">{day(x.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
      {msg && <div className="err-text small">{msg}</div>}
    </div>
  );
}

// ---- the dropdown: done tasks + sessions archived as done (D-492, D-510, D-511, D-538, D-561, D-562) ----------------
// 🔁 every done copy of a repeating task is its own item: one row per series, newest first; ▸ opens the older ones (D-604)
type Block = { head: RetroPick; rest: RetroPick[]; key?: string };
type Row = { p: RetroPick; block: Block; child?: boolean };

function Picker({ picks, onPick }: { picks: RetroPick[] | null; onPick: (p: RetroPick) => void }) {
  const [q, setQ] = useState('');
  // chosen by a click or ↑↓, kept by id: opening a series shifts the rows. Nothing starts until ▶ Start (it costs tokens)
  const [selId, setSelId] = useState<string | undefined>();
  const [openSeries, setOpenSeries] = useState<Set<string>>(() => new Set());
  const [tasksOnly, setTasksOnly] = useState(() => localStorage.getItem(TASKS_ONLY_KEY) !== '0'); // ticked for a fresh user; your own choice is kept
  useEffect(() => localStorage.setItem(TASKS_ONLY_KEY, tasksOnly ? '1' : '0'), [tasksOnly]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (picks ?? []).filter((p) => (!tasksOnly || p.kind === 'task') && (!n || p.title.toLowerCase().includes(n)));
  }, [picks, q, tasksOnly]);
  const blocks = useMemo(() => {
    const out: Block[] = [];
    const bySeries = new Map<string, Block>();
    for (const p of list) {
      const b = p.series ? bySeries.get(p.series) : undefined;
      if (b) b.rest.push(p);
      else {
        const nb: Block = { head: p, rest: [], key: p.series };
        if (p.series) bySeries.set(p.series, nb);
        out.push(nb);
      }
    }
    return out;
  }, [list]);
  const isOpen = (b: Block) => !!b.key && b.rest.length > 0 && openSeries.has(b.key);
  // what ↑↓ walks through: heads, plus the older ones of an open series
  const rows = useMemo(() => blocks.flatMap((b): Row[] => [{ p: b.head, block: b }, ...(isOpen(b) ? b.rest.map((p) => ({ p, block: b, child: true })) : [])]), [blocks, openSeries]);
  const at = (p: RetroPick) => rows.findIndex((r) => r.p === p);
  const sel = rows.findIndex((r) => r.p.id === selId);
  const setSel = (i: number) => setSelId(rows[i]?.p.id);
  const chosen = sel >= 0 ? rows[sel].p : undefined;
  const pickable = (i: number) => rows[i] && !rows[i].p.hidden;
  const move = (d: 1 | -1) => {
    for (let k = 1; k <= rows.length; k++) {
      const i = ((sel < 0 ? (d === 1 ? -1 : 0) : sel) + d * k + rows.length) % rows.length; // nothing chosen yet: ↓ = the first, ↑ = the last
      if (pickable(i)) return setSel(i);
    }
  };
  const toggle = (b: Block, open?: boolean) =>
    b.key &&
    setOpenSeries((s) => {
      const n = new Set(s);
      if (open ?? !n.has(b.key!)) n.add(b.key!);
      else n.delete(b.key!);
      return n;
    });
  // typing a search chooses its first match (Enter starts it); a cleared search chooses nothing
  useEffect(() => setSelId(q.trim() ? rows.find((r) => !r.p.hidden)?.p.id : undefined), [list]);

  const option = (p: RetroPick, extra?: { series: Block }) => {
    const i = at(p);
    const s = extra?.series;
    const retroAt = s ? Math.max(0, ...[s.head, ...s.rest].map((x) => x.retroAt ?? 0)) || undefined : p.retroAt;
    return (
      <button
        key={p.id}
        className={`retro-opt ${i >= 0 && i === sel ? 'on' : ''} ${p.hidden ? 'hidden-item' : ''}`}
        disabled={p.hidden}
        tabIndex={i < 0 ? -1 : undefined}
        title={p.hidden ? 'Your lens hides it' : `Choose it${s ? ' (the newest of the series)' : ''}, then [▶ Start retro] below. Double-click starts right away.`}
        onClick={() => setSelId(p.id)}
        onDoubleClick={() => onPick(p)}
      >
        <span className="retro-opt-emoji">{p.emoji}</span>
        <b>{p.title}</b>
        <span className="retro-opt-marks">
          {s && (
            <span className="retro-series-count" title={`🔁 A repeating task: done ${s.rest.length + 1} times. This row is the newest; ▸ shows the others.`}>
              🔁 ×{s.rest.length + 1}
            </span>
          )}
          {/* ♾️, not ✅: a ✅ next to a done task reads as "done", not "retro'd" */}
          {(s ? [s.head, ...s.rest].some((x) => x.unfinished) : p.unfinished) && (
            <span className="retro-unfinished" title={`${s ? 'One of them has a retro' : 'A retro'} you started but never finished: no [✅ Final] + [♾️ Write] yet. Pick it to carry on where you left off.`}>
              ⏳
            </span>
          )}
          {retroAt && <span title={`${s ? 'One of them was retro’d' : 'Retro’d'} and written to ♾️ Redox ${day(retroAt)}. Pick it to go again.`}>♾️</span>}
          {(s ? [s.head, ...s.rest].some((x) => x.pendingNotes) : p.pendingNotes) && (
            <span title={`♾️ Redox left ${s ? 'notes on one of them' : `${p.pendingNotes} note${p.pendingNotes === 1 ? '' : 's'}`} while running a flow: a retro folds them in.`}>📝</span>
          )}
          {p.chatsGone && <span title="The work chats are gone. Retrox works from the steps + audit log.">❗</span>}
          {p.retroChatGone && <span title="The old Retrox chat is gone: he has to read up on it again.">❗</span>}
        </span>
        <span className="muted small">{s ? `last ${day(p.at)}` : day(p.at)}</span>
      </button>
    );
  };

  return (
    <div className="retro-pick">
      <p className="retro-pick-intro">🪬 A retro of something you finished: Retrox studies how you really did it, asks you short questions and draws how it should have gone. Pick one below.</p>
      <div className="retro-pick-search">
        <input
          className="search"
          autoFocus
          placeholder={tasksOnly ? '🔍 Search finished tasks' : '🔍 Search finished tasks + sessions'}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            const r = rows[sel];
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') (e.preventDefault(), move(e.key === 'ArrowDown' ? 1 : -1));
            if (e.key === 'Enter' && pickable(sel)) (e.preventDefault(), onPick(r.p));
            // → opens a series, ← closes it (from one of its older rows too: back to its head)
            if (e.key === 'ArrowRight' && r?.block.rest.length && !r.child && e.currentTarget.selectionStart === e.currentTarget.value.length) (e.preventDefault(), toggle(r.block, true));
            if (e.key === 'ArrowLeft' && r?.block.rest.length && isOpen(r.block) && e.currentTarget.selectionStart === e.currentTarget.value.length) {
              e.preventDefault();
              toggle(r.block, false);
              setSel(rows.findIndex((x) => x.p === r.block.head));
            }
          }}
        />
        <label className="retro-filter" title="Hide sessions: only tasks you finished">
          <input type="checkbox" checked={tasksOnly} onChange={(e) => setTasksOnly(e.target.checked)} /> Tasks only
        </label>
      </div>
      <div className="retro-pick-list neu-scroll">
        {picks === null && <div className="muted small">Loading…</div>}
        {picks?.length === 0 && <div className="lazer-empty"><p>Nothing finished yet. Finish a task or archive a session as done, then come back.</p></div>}
        {picks && picks.length > 0 && !list.length && <div className="muted small">Nothing matches.</div>}
        {blocks.map((b) =>
          !b.rest.length ? (
            option(b.head)
          ) : (
            <div key={b.head.id} className="retro-series">
              <div className="retro-series-head">
                {option(b.head, { series: b })}
                <button className="btn mini retro-series-toggle" title={isOpen(b) ? 'Hide the older ones (←)' : `Show the other ${b.rest.length} (→)`} onClick={() => toggle(b)}>
                  {isOpen(b) ? '▾' : '▸'}
                </button>
              </div>
              {/* grows open (height + fade), never snaps */}
              <div className={`retro-series-wrap ${isOpen(b) ? 'open' : ''}`}>
                <div>{b.rest.map((p) => option(p))}</div>
              </div>
            </div>
          ),
        )}
      </div>
      <div className={`retro-pick-go ${chosen ? 'ready' : ''}`}>
        <span className="retro-pick-chosen">
          {chosen ? (
            <>
              {chosen.emoji} <b>{chosen.title}</b>
            </>
          ) : (
            <span className="muted">Choose a finished item above (click, or ↑↓)</span>
          )}
        </span>
        <button
          className="btn retro-start"
          disabled={!chosen || chosen.hidden}
          title={
            chosen?.unfinished
              ? 'Back to the retro you started: no [✅ Final] + [♾️ Write] yet · Enter'
              : chosen?.hasRetro
                ? 'Opens its retro chat again (no new chat) · Enter'
                : 'Starts a new retro: Retrox reads it and asks you questions (this costs tokens) · Enter'
          }
          onClick={() => chosen && onPick(chosen)}
        >
          {chosen?.unfinished ? '⏳ Continue retro' : chosen?.hasRetro ? '🪬 Open retro' : '▶ Start retro'}
        </button>
      </div>
    </div>
  );
}

// ---- the chat --------------------------------------------------------------------------------------------------------
function Chat({ items, busy, retrox, setNote, snap }: { items: LazerItem[]; busy: boolean; retrox: RetroxState; setNote: (s: string) => void; snap: Snapshot | null }) {
  const [text, setText] = useState(() => localStorage.getItem(DRAFT_KEY) ?? '');
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // "/" your skills (a pointer for Redox: they never run in his chat) · "@" tasks + sessions, like Lazer's box
  const mentions = useMentions({ text, setText, input, snap, skillsUrl: '/api/retrox/skills' });
  const attach = useAttachments(setNote); // 📎 D-1111
  const waiting = retrox.status === 'waiting'; // ❓ a question card is open
  const stick = useRef(true);
  useEffect(() => {
    if (text) localStorage.setItem(DRAFT_KEY, text);
    else localStorage.removeItem(DRAFT_KEY);
  }, [text]);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items]);
  useEffect(() => input.current?.focus(), [retrox.open?.id]);

  async function send(t = text) {
    if (!t.trim() && !attach.files.length) return;
    setNote('');
    const r = await post('/api/retrox/send', { text: t, files: await attach.payload() });
    if (r.ok) (setText(''), attach.clear());
    else setNote(r.message ?? 'Retrox did not hear you.');
  }
  const talked = items.some((it) => it.kind === 'assistant');

  return (
    <>
      <div
        className="lazer-list"
        ref={list}
        onClick={onChatClick('retrox')}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
      >
        {items.map((it, i) => (
          <Line key={i} it={it} before={items.slice(0, i)} />
        ))}
        {busy && !items.some((it) => it.kind === 'assistant' && it.streaming) && <div className="lazer-note"><span className="snow-spin">❄️</span></div>}
      </div>
      {attach.chips}
      <div className="lazer-input">
        <div className="lazer-box" onDrop={attach.onDrop} onDragOver={attach.onDragOver}>
          {mentions.menu}
          <textarea
            ref={input}
            rows={4}
            placeholder={waiting ? 'Answer the card above first ↑' : 'Answer Retrox… (/ = skills · @ = tasks & sessions · paste or drop images and files · Enter = send · Shift+Enter = new line · Esc = stop)'}
            value={text}
            {...mentions.boxProps}
            onPaste={attach.onPaste}
            onKeyDown={(e) => {
              if (mentions.onKeyDown(e)) return; // the open menu takes Enter / Tab / arrows / Esc first
              if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), send());
              if (e.key === 'Escape' && busy) (e.preventDefault(), post('/api/retrox/interrupt', {}));
            }}
          />
        </div>
        {attach.button}
        {busy ? (
          <button className="btn" title="Stop (Esc)" onClick={() => post('/api/retrox/interrupt', {})}>
            ⏹ Stop
          </button>
        ) : (
          <button className="btn" disabled={(!text.trim() && !attach.files.length) || waiting} onClick={() => send()}>
            ⏎ Send
          </button>
        )}
        <button
          className="btn retro-final"
          disabled={busy || waiting || !talked}
          title="Done talking: Retrox writes up what goes into ♾️ Redox. You see every change before anything is written."
          onClick={() => post('/api/retrox/final', {}).then((r) => !r.ok && setNote(r.message ?? 'Retrox did not hear you.'))}
        >
          ✅ Final
        </button>
      </div>
    </>
  );
}

function Line({ it, before }: { it: LazerItem; before: LazerItem[] }) {
  const [open, setOpen] = useState(false);
  switch (it.kind) {
    case 'user':
      return (
        <div className="msg you">
          <div className="sent-at">{new Date(it.at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
          {it.text}
          <SentFiles files={it.files} who="retrox" />
        </div>
      );
    case 'question':
      return <QuestionCard it={it} who="retrox" />;
    case 'assistant': {
      const cold = !it.streaming && COLD.test(it.text.trim());
      const yours = cold ? [...before].reverse().find((x) => x.kind === 'user') : undefined;
      return (
        <div className={`msg retrox ${it.streaming ? 'streaming' : ''}`}>
          <span className="who">🪬</span>
          <div className="md">
            <div dangerouslySetInnerHTML={chatMd(tidy(it.text))} />
            {yours?.kind === 'user' && (
              <button className="btn mini" title="Your message goes into Lazer’s box (not sent)" onClick={() => lazerPrefill(yours.text)}>
                👽 Ask Lazer
              </button>
            )}
            {!it.streaming &&
              skillBlocks(it.text).map((s) => (
                <div key={s.name} className="skill-card">
                  <div>
                    <span className="dark-emoji">🎬</span> <b>/{s.name}</b> <span className="muted small">{s.isNew ? 'a new skill' : 'an update to your skill'}</span>
                  </div>
                  {s.name.startsWith('redox') ? (
                    <span className="err-text small">⚠️ Names starting with "redox" are VS-Stagent’s: ask Retrox for another name.</span>
                  ) : (
                    <button className="btn" title={`Puts Retrox's prompt into 👽 Lazer's box (not sent): you read it, then send. Lazer builds it in your skills folder like any skill, and saves its checks next to it.\n\n${s.prompt.slice(0, 600)}${s.prompt.length > 600 ? '…' : ''}`} onClick={() => lazerPrefill(s.prompt)}>
                      👽 Build with Lazer
                    </button>
                  )}
                </div>
              ))}
          </div>
        </div>
      );
    }
    case 'tool':
      return (
        <div className={`tool-line ${it.ok === false ? 'bad' : ''}`} onClick={() => setOpen((o) => !o)} title="Click to see the output">
          <span>{it.ok === undefined ? '⏳' : it.ok ? '✓' : '✗'}</span> <b>{it.name}</b> <span className="muted">{it.input}</span>
          {open && it.output && <pre>{it.output}</pre>}
        </div>
      );
    case 'note':
      return <div className="lazer-note">{it.text}</div>;
    default:
      return null;
  }
}

// ---- ♾️ every change before Write (D-559) --------------------------------------------------------------------------
const KIND: Record<RedoxChange['kind'], string> = { new: '🆕 new', edit: '✏️ changed', delete: '🗑️ deleted', same: '= no change' };

/** "or pick another profile ▾": our own menu, not a <select> (its open list is the browser's, deaf to the theme).
 *  Names only; a profile's one line is its hover. */
function ProfileMenu({ profiles, onPick }: { profiles: { name: string; line: string }[]; onPick: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false));
    addEventListener('mousedown', away);
    addEventListener('keydown', esc, true);
    return () => (removeEventListener('mousedown', away), removeEventListener('keydown', esc, true));
  }, [open]);
  return (
    <span className="profile-pick" ref={box}>
      <button className={`btn ${open ? 'on' : ''}`} title="Put it into another profile instead: Retrox writes his answer again for that one (one more turn)" onClick={() => setOpen((o) => !o)}>
        or pick another profile {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="profile-menu" role="menu">
          {profiles.map((p) => (
            <button key={p.name} className="opt" role="menuitem" title={p.line} onClick={() => (setOpen(false), onPick(p.name))}>
              ♾️ <b>{p.name}</b>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

/** ✨ after Write: which animals earned the aura (its own win, and its sessions' for a task). Only that they earn one:
 *  what an aura does stays the Pond's secret (D-607). */
function auraToast(wins: Win[]): void {
  const names = [...new Set(wins.filter((w) => !w.coin).map((w) => creatureName(winCreature(w))))];
  if (wins.some((w) => w.coin)) names.push('the animal its 🪙 coin wins in a 🎮 game'); // no animal yet: it gets the aura when it arrives (D-941)
  const text = names.length
    ? `✨ Written. In the 🐠 Pond, ${names.join(', ')} ${names.length === 1 ? 'earns' : 'earn'} an aura.`
    : '✨ Written. Its animal couldn’t be found in the 🐠 Pond, so no aura this time.';
  window.dispatchEvent(new CustomEvent('stagent:toast', { detail: { text, kind: names.length ? 'ok' : 'warn' } }));
}

const CHECK_STATUS: Record<RetroChecks['status'], string> = {
  running: '🧪 A fresh agent is reading only the new files and answering the checks…',
  labelling: '🧪 Retrox is going through the answers…',
  done: '🧪 Checks',
  error: '🧪 The checks didn’t finish',
  stopped: '🧪 3 rounds of checks done for this ✅ Final',
};
const LABEL_TIP: Record<string, string> = { '✅': 'Same as expected', '✏️': 'Changed on purpose in this retro', '❌': 'Broken: Write stays off until Retrox fixes it' };

/** 🧪 each check: the question, what it should say, what a fresh agent read in the new files, and Retrox's label (D-690, D-691) */
function Checks({ c }: { c: RetroChecks }) {
  return (
    <div className="redox-checks">
      <div className="redox-checks-head">
        <b>{CHECK_STATUS[c.status]}</b>
        <span className="muted small">round {Math.min(c.round, 3)} of 3</span>
      </div>
      {c.error && <div className="flow-warn">⚠️ {c.error}</div>}
      {c.results.map((x, i) => (
        <div key={i} className={`redox-check ${x.label === '❌' ? 'bad' : ''}`}>
          <span className="redox-check-label" title={x.label ? LABEL_TIP[x.label] : 'Not labelled yet'}>{x.label ?? (c.status === 'running' ? '⏳' : '·')}</span>
          <div>
            <div><b>{x.q}</b></div>
            <div className="small"><span className="muted">expected:</span> {x.want}</div>
            {x.got !== undefined && <div className="small"><span className="muted">got:</span> {x.got}</div>}
            {x.why && <div className="small muted">{x.why}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** where a change lands, as you'd find it in the skills folder: "redox-ui-update/README.md", "redox-old/README.md" */
const shownPath = (p: string, profile: string) => (p.startsWith('../') ? p.slice(3) : `redox-${profile}/${p}`);

function Changes({ c, onWritten }: { c: RedoxPlan | { error: string }; onWritten: () => void }) {
  const [msg, setMsg] = useState('');
  const [name, setName] = useState('');
  const nameBox = useRef<HTMLInputElement>(null);
  const plan = 'error' in c ? undefined : c;
  useEffect(() => setName(plan?.profile ?? ''), [plan?.key]);
  if (!plan) return <div className="flow-warn">⚠️ {(c as { error: string }).error} Ask Retrox to fix it, then press [✅ Final] again.</div>;
  const real = plan.changes.filter((x) => x.kind !== 'same');
  const target = plan.isNew ? name.trim().toLowerCase().replace(/^redox-/, '') || plan.profile : plan.profile;
  // another existing profile: his files were written for his pick, so he answers again for that one (one more turn)
  const repick = (to: string) =>
    to !== plan.profile &&
    post('/api/retrox/final', { profile: to }).then((r) => setMsg(r.ok ? `🪬 Retrox is writing it for ${to}…` : (r.message ?? 'Retrox did not hear you.')));
  return (
    <div className="redox-changes">
      <p className="muted small">
        What this retro adds to ♾️ Redox, your tuned workflows. Redox lives in your Claude skills folder, shared by every session: a small router + one profile per kind of task. Nothing is written until you click [♾️ Write].
      </p>
      <div className="redox-profile">
        <span className="redox-profile-label">♾️ Profile</span>
        {plan.isNew && !plan.written ? (
          <input
            ref={nameBox}
            className="redox-name"
            value={name}
            title="A new profile: rename it if you like (lowercase, digits, hyphens). Only its folder name changes."
            onChange={(e) => setName(e.target.value)}
          />
        ) : (
          <b>{plan.profile}</b>
        )}
        {plan.isNew && !plan.written && (
          <button className="btn" title="No such profile yet: [♾️ Write] makes it. Click to rename it first." onClick={() => (nameBox.current?.focus(), nameBox.current?.select())}>
            🆕 new · rename
          </button>
        )}
        {plan.profiles.some((p) => p.name !== plan.profile) && !plan.written && (
          <ProfileMenu profiles={plan.profiles.filter((p) => p.name !== plan.profile)} onPick={repick} />
        )}
      </div>
      {plan.line && <p className="redox-line">{plan.line}</p>}
      {plan.renameOf && <p className="small">✏️ Renames the profile <b>{plan.renameOf}</b> → <b>{plan.profile}</b>.</p>}
      {plan.mergeFrom && <p className="small">🔀 Merges <b>{plan.mergeFrom}</b> into it: those profiles go away, their items move here.</p>}
      {plan.stale && !plan.written && (
        <div className="redox-stale">
          <span>⚠️ This profile changed since the retro opened (another retro, or you, wrote it). Writing now would undo that.</span>
          <button
            className="btn"
            title="Retrox reads the profile again, merges his changes into it and answers again; the checks then run again"
            onClick={() => post('/api/retrox/merge', {}).then((r) => setMsg(r.ok ? '🪬 Retrox is merging…' : (r.message ?? 'Retrox did not hear you.')))}
          >
            🔀 Merge latest
          </button>
        </div>
      )}
      {plan.checks && !plan.written && <Checks c={plan.checks} />}
      {!real.length && <p>No changes: Redox already says all of it.</p>}
      {real.map((f) => (
        <div key={f.path} className="redox-file">
          <div className="redox-file-head">
            <b>{shownPath(f.path, target)}</b> <span className="muted small">{KIND[f.kind]}</span>
          </div>
          <pre className="redox-diff">
            {f.lines.map((l, i) => (
              <div key={i} className={`d-${l.t === '+' ? 'add' : l.t === '-' ? 'del' : l.t === '…' ? 'fold' : 'same'}`}>
                {l.t === '…' ? `⋯ ${l.s}` : `${l.t} ${l.s}`}
              </div>
            ))}
          </pre>
        </div>
      ))}
      <div className="redox-write">
        {plan.written ? (
          <span className="ok-text">✓ Written to Redox → {plan.profile}</span>
        ) : (
          <button
            className="btn"
            disabled={!!plan.blocked}
            title={plan.blocked ?? 'Write these changes into ♾️ Redox'}
            onClick={async () => {
              const r = await post('/api/retrox/write', { key: plan.key, ...(plan.isNew ? { name: target } : {}) });
              setMsg(r.ok ? '' : (r.message ?? 'Couldn’t write it.'));
              if (r.ok) (onWritten(), auraToast(r.auraWins ?? []));
            }}
          >
            ♾️ Write
          </button>
        )}
        {!plan.written && plan.blocked && !msg && <span className="muted small">{plan.blocked}</span>}
        {msg && <span className="err-text small">{msg}</span>}
      </div>
    </div>
  );
}
