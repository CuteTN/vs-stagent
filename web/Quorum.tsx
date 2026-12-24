import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { FIGHT_CONTINUE, isBusy, MINDS, SPEAKER_EMOJI, type AgentNode, type DebateLine, type MindName, type MomaScore, type SessionView, type Snapshot, type Subtask, type TaskView } from '../shared/types.ts';
import { JumpIn, nextRunText, post, RunLabelLink, useNow } from './bits.tsx';
import { useMiddleDrag } from './useMiddleDrag.ts';

// ⚖️ Quorum tab: 🛸 Moma → her 4 minds → (dashed) each mind's top pick;
// every live session → its agents → their agents; open tasks → their steps (D-57: same graph UI).
// Edges flow while something works. Hand-rolled tidy-tree layout: neumorphic cards + one SVG layer.

const TASK_COLOR = 'var(--task)'; // 🎨 per theme (D-218)

// 🎤 what you just told the crew, until they answer. Lives outside the component, so leaving the tab and coming back keeps it (D-223)
type Talk = { line: DebateLine; fresh: boolean; fight?: string; len: number };
let talk: Talk | null = null;
let pinnedFight: string | null = null;
const talkSubs = new Set<() => void>();
const setTalk = (t: Talk | null) => {
  talk = t;
  talkSubs.forEach((f) => f());
};
const subscribeTalk = (f: () => void) => {
  talkSubs.add(f);
  return () => void talkSubs.delete(f);
};

// 🗯 each fight plays once (D-223): seen it, even half of it → next time it's just the result; ▶ replay plays it again
const SEEN_KEY = 'stagent:fights-seen';
const seenFights = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
  } catch {
    return [];
  }
};
const markSeen = (k: string) => {
  const seen = seenFights();
  if (!seen.includes(k)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, k].slice(-80)));
};
const SIZE = {
  moma: { w: 240, h: 96 }, // 3 lines: name · runs + cost · ⏰ next run
  earth: { w: 170, h: 96 }, // 🌏 you — human input (same height as Moma → the line between them is level)
  mind: { w: 200, h: 78 },
  session: { w: 240, h: 120 }, // name · title (up to 3 lines) · state
  agent: { w: 220, h: 80 }, // type · description (2 lines)
  task: { w: 240, h: 104 }, // title (up to 3 lines) · state
  sub: { w: 200, h: 64 }, // a step, 2 lines
};
const GAP = 28;
const LEVEL = 156; // vertical distance between tree levels
const SUB_LEVEL = 80; // 📝 a step under the step before it (D-423): a tight column
const PAD = 30;
const MOMA_Y = PAD;
const MINDS_Y = MOMA_Y + 140;
const TREES_Y = MINDS_Y + 170;
const BUBBLE_W = 250;
const EARTH_GAP = 56; // air between 🌏 you and 🛸 Moma
const MIND_SPACING = BUBBLE_W + 60; // centre-to-centre: bubbles keep their width, ~60px of air between them
const BUBBLE_ROOM = 100; // extra space under the minds while the crew is talking (lines are ≤ ~18 words)

const MIND_COLOR: Record<MindName, string> = { blaze: '#FF7A45', drift: '#4CC3FF', sage: '#B48CFF', muse: '#FF6FB5' };
const YOU_COLOR = '#FFD23F'; // 🌏 you, when you jump into the fight
const MIND_NAMES = Object.keys(MINDS) as MindName[];

interface TNode {
  key: string;
  kind: 'session' | 'agent' | 'task' | 'sub';
  color: string;
  s?: SessionView;
  a?: AgentNode;
  t?: TaskView;
  sub?: Subtask;
  group?: AgentNode[]; // ✅ finished agents folded into one node (they'd spam the row); hover lists them
  flow?: boolean; // the edge INTO this node is "working"
  children: TNode[];
  width: number; // subtree width
  cx: number; // centre x
  y: number; // top y
}

/** Each hopping icon gets its own phase, so a busy quorum doesn't bounce in lockstep. */
const phase = (id: string): CSSProperties => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { animationDelay: `-${h % 900}ms` };
};

const node = (n: Omit<TNode, 'width' | 'cx' | 'y'>): TNode => ({ ...n, width: 0, cx: 0, y: 0 });

function sessionTree(s: SessionView): TNode {
  const agents = s.agents ?? [];
  const ids = new Set(agents.map((a) => a.id));
  const kids = (parent?: string): TNode[] => {
    const all = agents
      .filter((a) => (parent ? a.parentId === parent : !a.parentId || !ids.has(a.parentId)))
      .map((a) => node({ key: a.id, kind: 'agent', color: s.animal.color, s, a, flow: !a.finished, children: kids(a.id) }));
    // a finished agent folds only when its whole subtree is finished, so nothing still running gets hidden
    const settled = (n: TNode): boolean => !!n.a?.finished && n.children.every(settled);
    const done = all.filter(settled);
    if (done.length < 2) return all;
    const group = done.flatMap(flatten).flatMap((n) => n.group ?? (n.a ? [n.a] : []));
    const fold = node({ key: `${parent ?? s.id}~done`, kind: 'agent', color: s.animal.color, s, a: done[0].a, group, children: [] });
    return [...all.filter((n) => !settled(n)), fold];
  };
  return node({ key: s.id, kind: 'session', color: s.animal.color, s, children: kids(undefined) });
}

/**
 * 📦 a task's children: its steps as ONE column (left), then its live sessions with their agents (right) — D-141.
 * Steps stack vertically, each under the one before (D-423): a long list grows down, not across. Sessions stay as they are (D-442).
 */
function taskTree(t: TaskView, sessions: SessionView[]): TNode {
  const next = t.subtasks.find((x) => !x.done);
  let chain: TNode[] = [];
  for (const sub of [...t.subtasks].reverse()) chain = [node({ key: sub.id, kind: 'sub', color: t.color ?? TASK_COLOR, t, sub, flow: t.state === 'doing' && sub === next, children: chain })];
  return node({
    key: t.id,
    kind: 'task',
    color: t.color ?? TASK_COLOR,
    t,
    children: [...chain, ...sessions.map((s) => ({ ...sessionTree(s), flow: isBusy(s.state) }))],
  });
}

function measure(n: TNode): number {
  const own = SIZE[n.kind].w;
  const kids = n.children.reduce((t, c) => t + measure(c), 0) + GAP * Math.max(0, n.children.length - 1);
  return (n.width = Math.max(own, kids));
}

function place(n: TNode, left: number, y: number): void {
  n.cx = left + n.width / 2;
  n.y = y;
  const kidsWidth = n.children.reduce((t, c) => t + c.width, 0) + GAP * Math.max(0, n.children.length - 1);
  let x = left + (n.width - kidsWidth) / 2;
  for (const c of n.children) {
    place(c, x, y + (n.kind === 'sub' && c.kind === 'sub' ? SUB_LEVEL : LEVEL)); // steps sit close under each other
    x += c.width + GAP;
  }
}

const flatten = (n: TNode): TNode[] => [n, ...n.children.flatMap(flatten)];

/** "Finished" per node kind: session turned 🟢 done, agent finished, task done, step ticked. */
const isDone = (n: TNode): boolean =>
  n.kind === 'session' ? n.s!.state === 'done' : n.kind === 'agent' ? n.a!.finished : n.kind === 'task' ? n.t!.state === 'done' : n.sub!.done;

/** Smooth vertical curve from the bottom-centre of a parent to the top-centre of a child. */
function curve(x1: number, y1: number, x2: number, y2: number): string {
  const my = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
}

const STATE_ICON: Record<SessionView['state'], string> = { 'needs-you': '🔴', done: '🟢', working: '🔵', background: '⏳', idle: '⚪', ended: '⚫' };
const TASK_ICON = { todo: '⬜', doing: '⏳', done: '✅' } as const;

/** 🤐 shut a mind up until you unmute it (D-301, D-397). The last one talking can't be muted (D-489). */
export function MuteButton({ mind, muted }: { mind: MindName; muted: MindName[] }) {
  const on = muted.includes(mind);
  const last = !on && muted.length >= Object.keys(MINDS).length - 1;
  const name = MINDS[mind].label.split(' · ')[0];
  return (
    <button
      className={`mute-btn ${on ? 'on' : ''}`}
      disabled={last}
      title={last ? `${name} is the last one talking: someone has to` : on ? `${name} is muted: no prompt, no vote, no lines. Click to let ${name} talk again` : `Shut ${name} up: no prompt, no vote, no lines, until you unmute`}
      onClick={(e) => (e.stopPropagation(), post('/api/moma/mute', { mind, on: !on }))}
    >
      {on ? '🤐' : '🗣️'}
    </button>
  );
}

export function QuorumView({
  snap,
  focus,
  onSelect,
  onJump,
  onOpenTask,
}: {
  snap: Snapshot;
  focus: string | null;
  onSelect: (id: string) => void;
  onJump: (id: string) => void;
  /** double click on a task or one of its steps → that task, selected in the Queue */
  onOpenTask: (id: string) => void;
}) {
  const scrollBox = useRef<HTMLDivElement>(null);
  useMiddleDrag(scrollBox);
  const now = useNow(); // "⏰ in 4 min" counts down
  const live = snap.sessions.filter((s) => s.state !== 'ended' && !s.archived);
  // every open task joins the quorum (Moma scores it, a mind may pick it — D-134); a just-finished one stays 2 min so you see its ripple
  const GRACE = 120_000;
  const openTasks = snap.tasks.filter(
    (t) => !t.archived && (t.state !== 'done' || (t.doneAt ?? 0) > Date.now() - GRACE),
  );
  // the 2-min grace has to END by itself — no snapshot may arrive, so redraw when the oldest one runs out
  const [, redraw] = useState(0);
  const graceEnd = Math.min(...openTasks.filter((t) => t.state === 'done').map((t) => (t.doneAt ?? 0) + GRACE));
  useEffect(() => {
    if (!Number.isFinite(graceEnd)) return;
    const h = setTimeout(() => redraw((n) => n + 1), Math.max(0, graceEnd - Date.now()) + 50);
    return () => clearTimeout(h);
  }, [graceEnd]);
  // 🗯 the crew's latest fight: about the highest-scored item that has a debate —
  // unless you jumped into one: then the chart stays on YOUR fight even if the scores reshuffle
  const [pinned, setPinnedState] = useState<string | null>(() => pinnedFight);
  const setPinned = (id: string | null) => {
    pinnedFight = id; // kept outside → still your fight after a trip to another tab (the answer may land while you're away)
    setPinnedState(id);
  };
  const fights = [
    ...live.map((s) => ({ id: s.id, name: `${s.animal.emoji} ${s.animal.name} · ${s.title || s.folder}`, m: s.moma })),
    ...snap.tasks.filter((t) => !t.archived && t.state !== 'done').map((t) => ({ id: t.id, name: `📝 ${t.title}`, m: t.moma })), // finished = fight over
  ].filter((x) => x.m?.debate?.length);
  const fight = fights.find((x) => x.id === pinned) ?? fights.sort((a, b) => b.m!.score - a.m!.score)[0];
  const debateRaw = fight?.m?.debate ?? [];
  // while the bar collapses after a fight ends, keep showing the last one (no empty flash mid-animation)
  const lastFight = useRef(fight);
  if (fight) lastFight.current = fight;
  const shownFight = fight ?? lastFight.current;
  // 🎤 you just spoke (D-223): a NEW fight → the board clears at once (your bubble + the crew thinking);
  // the fight you're in → your line joins the queue of lines right away and waits its turn
  const pending = useSyncExternalStore(subscribeTalk, () => talk);
  const waitingFresh = !!pending?.fresh;
  const joining = !!pending && !pending.fresh && fight?.id === pending.fight && debateRaw.length <= pending.len + 1; // + 1 = your line; more = the crew answered
  const debate = waitingFresh ? [] : joining && debateRaw.length <= pending!.len ? [...debateRaw, pending!.line] : debateRaw;
  // play it like a conversation: one line every ~2.6 s, then settle on everyone's last word
  const [step, setStep] = useState(Infinity);
  const stepRef = useRef(step);
  stepRef.current = step;
  const [replay, setReplay] = useState(0);
  const ident = fight ? `${fight.id}|${fight.m!.fightAt ?? debateRaw[0]?.say}` : ''; // THIS fight (the same item can have a new one later)
  const fightKey = fight && !waitingFresh ? `${ident}|${debate.map((l) => l.say).join('|')}|${replay}` : '';
  const played = useRef<{ ident?: string; len: number; replay: number }>({ len: 0, replay: 0 });
  const cut = useRef<{ ident: string; at: Record<string, number> }>({ ident: '', at: {} }); // 🤐 mind → the line index it was muted at
  useLayoutEffect(() => {
    if (!fightKey) return;
    const p = played.current;
    const n = debate.length;
    const from =
      p.ident === ident && p.replay === replay
        ? Math.min(stepRef.current, p.len) // same fight, longer (you / the crew answered) → carry on in order, nothing skipped
        : p.replay === replay && seenFights().includes(ident)
          ? n // already watched (even half) → just the result
          : 0; // new to you, or ▶ replay
    played.current = { ident, len: n, replay };
    markSeen(ident);
    if (from >= n) return setStep(Infinity);
    setStep(from);
    let i = from;
    const t = window.setInterval(() => {
      i++;
      setStep(i);
      if (i >= n) window.clearInterval(t);
    }, 2600);
    return () => window.clearInterval(t);
  }, [fightKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const treesY = TREES_Y + (fight || pending ? BUBBLE_ROOM : 0); // room under the minds for their bubbles

  // Moma › crew › tasks › sessions › agents (D-135): a session hangs under its task when that task is on the chart;
  // without one (or its task is gone/archived) it stands at task level
  const shownTask = new Set(openTasks.map((t) => t.id));
  const under = (t: TaskView) => live.filter((s) => s.task?.id === t.id);
  const trees = [...openTasks.map((t) => taskTree(t, under(t))), ...live.filter((s) => !s.task || !shownTask.has(s.task.id)).map(sessionTree)];
  trees.forEach(measure);

  const treesWidth = trees.reduce((t, n) => t + n.width, 0) + GAP * 2 * Math.max(0, trees.length - 1);
  const mindsWidth = MIND_SPACING * (MIND_NAMES.length - 1) + BUBBLE_W + GAP * 2; // room for every mind's bubble side by side
  // 🌏 you sit left of Moma (your lines bubble out of the Earth); Moma talks to the right of the UFO
  const youTalk = !!pending || debate.some((l) => l.who === 'you');
  const leftSpan = SIZE.moma.w / 2 + EARTH_GAP + SIZE.earth.w + (youTalk ? 18 + BUBBLE_W : 0);
  const rightSpan = fight || pending ? SIZE.moma.w / 2 + 18 + BUBBLE_W : 0;
  const width = Math.max(treesWidth, mindsWidth, 2 * Math.max(leftSpan, rightSpan)) + PAD * 2;
  let x = (width - treesWidth) / 2;
  for (const t of trees) {
    place(t, x, treesY);
    x += t.width + GAP * 2;
  }
  const nodes = trees.flatMap(flatten);
  const height = Math.max(treesY + LEVEL, ...nodes.map((n) => n.y + SIZE[n.kind].h)) + PAD; // from where nodes really are (step columns are tighter)
  const byKey = new Map(nodes.map((n) => [n.key, n]));

  // Moma + minds (top)
  const mid = width / 2;
  const moma = snap.moma;
  const thinking = moma.state === 'running';
  const mindX = (i: number) => mid + (i - (MIND_NAMES.length - 1) / 2) * MIND_SPACING; // centred, however many minds
  // each mind's current top pick = the item (session or task) it voted highest
  const candidates: { id: string; emoji: string; moma?: MomaScore }[] = [
    ...live.map((s) => ({ id: s.id, emoji: s.animal.emoji, moma: s.moma })),
    ...snap.tasks.filter((t) => !t.archived && t.state !== 'done').map((t) => ({ id: t.id, emoji: '📝', moma: t.moma })),
  ];
  const pick = (m: MindName) => {
    let best: { id: string; emoji: string; score: number } | undefined;
    for (const c of candidates) {
      const v = c.moma?.votes.find((x) => x.mind === m);
      if (v && (!best || v.score > best.score)) best = { id: c.id, emoji: c.emoji, score: v.score };
    }
    return best;
  };

  const edges: { d: string; cls: string; color: string }[] = [];
  MIND_NAMES.forEach((m, i) => {
    edges.push({ d: curve(mid, MOMA_Y + SIZE.moma.h, mindX(i), MINDS_Y), cls: `moma-edge ${thinking ? 'flow' : ''}`, color: MIND_COLOR[m] });
    const p = pick(m);
    const target = p && byKey.get(p.id);
    if (target) edges.push({ d: curve(mindX(i), MINDS_Y + SIZE.mind.h, target.cx, target.y), cls: 'pick-edge', color: MIND_COLOR[m] });
  });
  for (const n of nodes)
    for (const c of n.children)
      edges.push({ d: curve(n.cx, n.y + SIZE[n.kind].h, c.cx, c.y), cls: c.flow ? 'agent-edge flow' : 'agent-edge', color: n.color });

  // 💧 ripple when something FINISHES (a change to done — never on page load, never for things already done)
  const prevDone = useRef<Map<string, boolean> | null>(null);
  const [ripples, setRipples] = useState<{ id: string; key: string; x: number; y: number; color: string }[]>([]);
  useEffect(() => {
    const now = new Map(nodes.map((n) => [n.key, isDone(n)]));
    const prev = prevDone.current;
    prevDone.current = now;
    if (!prev) return;
    const fresh = nodes.filter(
      (n) =>
        now.get(n.key) &&
        (prev.get(n.key) === false ||
          n.group?.some((g) => prev.get(g.id) === false) || // an agent just finished and folded into the ✅ group
          (n.kind === 'task' && prev.get(n.key) === undefined && (n.t!.doneAt ?? 0) > Date.now() - 10_000)),
    );
    if (!fresh.length) return;
    const stamp = Date.now();
    const add = fresh.map((n) => ({
      id: `${n.key}-${stamp}`,
      key: n.key,
      x: n.cx,
      y: n.y + SIZE[n.kind].h / 2,
      color: n.color === TASK_COLOR ? '#7CE394' : n.color,
    }));
    setRipples((r) => [...r, ...add]);
    window.setTimeout(() => setRipples((r) => r.filter((x) => !add.includes(x))), 1900);
  });
  const rippling = new Set(ripples.map((r) => r.key));
  const jd = (n: TNode) => (rippling.has(n.key) ? 'just-done' : '');

  const momaState = !moma.auto ? (moma.pausedReason ? 'paused' : 'manual') : thinking ? 'thinking…' : 'watching';
  const box = (n: TNode): CSSProperties =>
    ({ left: n.cx - SIZE[n.kind].w / 2, top: n.y, width: SIZE[n.kind].w, height: SIZE[n.kind].h, '--c': n.color }) as CSSProperties;

  const card = (n: TNode): ReactNode => {
    if (n.kind === 'session') {
      const s = n.s!;
      return (
        <div
          key={n.key}
          className={`gnode ${jd(n)} session-node ${s.state} ${focus === s.id ? 'focus' : ''}`}
          style={box(n)}
          title={`${s.title ? `${s.title}\n📁 ${s.folder}` : s.folder}\n\nClick: select · double-click: jump`}
          onClick={() => onSelect(s.id)}
          onDoubleClick={() => onJump(s.id)}
        >
          <span className="g-emoji" style={phase(s.id)}>{s.animal.emoji}</span>
          <div className="g-text">
            <b>{s.animal.name}</b>
            {/* ▶️ a Redox run takes the title's 3rd line: the node keeps its size (D-903) */}
            <div className={`muted ${s.redoxRun ? 'clamp-2' : 'clamp-3'}`}>{s.title || s.folder}</div>
            <div className="small">
              {STATE_ICON[s.state]} {s.state}
              {s.moma ? ` · 🛸 ${s.moma.score}` : ''}
              {n.children.length ? ` · ${(s.agents ?? []).length} agents` : ''}
            </div>
            {s.redoxRun && (
              <div className="small ellipsis">
                <RunLabelLink r={s.redoxRun} />
              </div>
            )}
          </div>
        </div>
      );
    }
    if (n.kind === 'agent') {
      const a = n.a!;
      if (n.group)
        return (
          <div key={n.key} className={`gnode ${jd(n)} agent-node fin`} style={box(n)} title={n.group.map((g) => `${g.activity} ${g.type}: ${g.description}`).join('\n')}>
            <span className="g-act">✅</span>
            <div className="g-text">
              <b>{n.group.length} agents done</b>
              <div className="small muted ellipsis">hover to see them</div>
            </div>
          </div>
        );
      return (
        <div key={n.key} className={`gnode ${jd(n)} agent-node ${a.finished ? 'fin' : 'busy'}`} style={box(n)} title={`${a.type}: ${a.description}`}>
          <span className="g-act" style={phase(a.id)}>{a.activity}</span>
          <div className="g-text">
            <b>{a.type}</b>
            <div className="small muted clamp-2">{a.description}</div>
          </div>
        </div>
      );
    }
    if (n.kind === 'task') {
      const t = n.t!;
      const done = t.subtasks.filter((x) => x.done).length;
      return (
        <div key={n.key} className={`gnode ${jd(n)} task-node ${t.state} ${focus === t.id ? 'focus' : ''}`} style={box(n)} title={t.notes ?? t.title} onClick={() => onSelect(t.id)} onDoubleClick={() => onOpenTask(t.id)}>
          <span className="g-emoji" style={phase(t.id)}>📝</span>
          <div className="g-text">
            <b className="clamp-3">{t.title}</b>
            <div className="small">
              {TASK_ICON[t.state]} {t.state}
              {t.subtasks.length ? ` · ${done}/${t.subtasks.length} steps` : ''}
              {t.moma ? ` · 🛸 ${t.moma.score}` : ''}
            </div>
          </div>
        </div>
      );
    }
    const sub = n.sub!;
    return (
      <div key={n.key} className={`gnode ${jd(n)} sub-node ${sub.done ? 'fin' : n.flow ? 'busy' : ''}`} style={box(n)} title={sub.title} onClick={() => onSelect(n.t!.id)} onDoubleClick={() => onOpenTask(n.t!.id)}>
        <span className="g-act" style={phase(sub.id)}>{sub.done ? '✅' : n.flow ? '👉' : '⬜'}</span>
        <div className="g-text">
          <div className="clamp-2">{sub.title}</div>
        </div>
      </div>
    );
  };

  // 🤐 muted mid-fight (D-398): lines it already said stay, the rest vanish, the stage says so (the ruling stays)
  const mutedNow = snap.moma.muted ?? [];
  if (cut.current.ident !== ident) cut.current = { ident, at: {} };
  for (const m of mutedNow) if (cut.current.at[m] === undefined) cut.current.at[m] = Math.min(step, debate.length);
  for (const m of Object.keys(cut.current.at)) if (!mutedNow.includes(m as MindName)) delete cut.current.at[m];
  const isCut = (l: DebateLine, i: number) => cut.current.at[l.who] !== undefined && i >= cut.current.at[l.who];
  const cutNames = Object.entries(cut.current.at).filter(([m, i]) => debate.some((l, j) => l.who === m && j >= i)).map(([m]) => MINDS[m as MindName].label.split(' · ')[0]);
  // 🗯 bubbles inside the chart: each speaker's latest line so far; the current one highlighted
  const said = new Map<DebateLine['who'], DebateLine>();
  if (waitingFresh) said.set('you', pending!.line); // a clean board: just you
  else debate.slice(0, Math.min(step + 1, debate.length)).forEach((l, i) => !isCut(l, i) && said.set(l.who, l));
  const current = waitingFresh ? pending!.line : step < debate.length && !isCut(debate[step], step) ? debate[step] : undefined;
  // 💭 placeholders: your line queued behind the crew's → "waiting for my turn"; your line out, no answer yet → the crew is thinking
  const thinkingAt: [DebateLine['who'], string][] = [];
  if (joining && step < pending!.len) {
    said.delete('you');
    thinkingAt.push(['you', 'waiting for my turn']);
  } else if (waitingFresh || joining) {
    said.delete('moma');
    thinkingAt.push(['moma', 'the crew is thinking it over']);
  }
  // Moma talks right of the UFO; YOU talk out of the 🌏 left of it (D-117 → D-130); minds under their own node
  const EARTH_X = mid - SIZE.moma.w / 2 - EARTH_GAP - SIZE.earth.w;
  const YOU_X = EARTH_X - 18 - BUBBLE_W;
  const youSpeaking = current?.who === 'you';
  // human input → Moma: a short line from the Earth into the UFO, flowing while your line plays
  edges.push({
    d: `M ${EARTH_X + SIZE.earth.w} ${MOMA_Y + SIZE.moma.h / 2} L ${mid - SIZE.moma.w / 2} ${MOMA_Y + SIZE.moma.h / 2}`,
    cls: `moma-edge ${youSpeaking ? 'flow' : ''}`,
    color: YOU_COLOR,
  });
  const bubblePos = (who: DebateLine['who']): CSSProperties =>
    who === 'moma'
      ? { left: mid + SIZE.moma.w / 2 + 18, top: MOMA_Y + SIZE.moma.h / 2, width: BUBBLE_W }
      : who === 'you'
        ? ({ left: YOU_X, top: MOMA_Y + SIZE.moma.h / 2, width: BUBBLE_W, '--c': YOU_COLOR } as CSSProperties)
        : ({ left: mindX(MIND_NAMES.indexOf(who)) - BUBBLE_W / 2, top: MINDS_Y + SIZE.mind.h + 14, width: BUBBLE_W, '--c': MIND_COLOR[who] } as CSSProperties);
  const speakerColor = (who: DebateLine['who']) => (who === 'moma' ? '#7CE394' : who === 'you' ? YOU_COLOR : MIND_COLOR[who]);

  // ↩ while a line plays, an arc runs from the speaker to whoever they're answering (D-116)
  const anchor = (who: DebateLine['who']) =>
    who === 'moma' ? { x: mid, y: MOMA_Y } : who === 'you' ? { x: EARTH_X + SIZE.earth.w / 2, y: MOMA_Y } : { x: mindX(MIND_NAMES.indexOf(who)), y: MINDS_Y };
  const replyArc = (() => {
    if (!current?.to) return undefined;
    const a = anchor(current.who);
    const b = anchor(current.to);
    const lift = Math.max(40, Math.abs(a.x - b.x) / 3); // arc above the nodes
    return { d: `M ${a.x} ${a.y} Q ${(a.x + b.x) / 2} ${Math.max(4, Math.min(a.y, b.y) - lift)}, ${b.x} ${b.y}`, color: speakerColor(current.who) };
  })();

  return (
    <>
    {/* slim bar — ALWAYS here (D-120): talking to the crew is THE manual trigger. With a fight: what it's about + replay. */}
    <div className="fight-bar-wrap open">
      <div className="fight-bar-inner">
        <div className="fight-bar">
          <span className="fight-what">
            {waitingFresh ? (
              <span className="muted">🗯 A new fight. The crew is listening…</span>
            ) : shownFight ? (
              <>
                🗯 fighting about <b>{shownFight.name}</b> <span className="muted">· 🛸 {shownFight.m!.score}</span>
              </>
            ) : (
              <span className="muted">🗯 Nobody's fighting. Start one 👉</span>
            )}
          </span>
          {cutNames.map((n) => (
            <span key={n} className="stage-line">🤐 {n} has been told to shut up</span>
          ))}
          {shownFight && !waitingFresh && (
            <button className="link" onClick={() => setReplay((n) => n + 1)}>
              ▶ replay
            </button>
          )}
          <JumpIn
            id={shownFight?.id}
            inputId="jump-in-main"
            muted={snap.moma.muted ?? []}
            onSend={(raw) => {
              // the same call the server makes (same 10-min rule, same @name parsing), drawn at once
              const m = raw.trim().match(/^@(blaze|drift|sage|muse|moma)\b[\s,:]*/i);
              const say = (m ? raw.trim().slice(m[0].length) : raw.trim()).slice(0, 200);
              if (!say) return;
              const f = shownFight?.m?.debate?.length ? shownFight : undefined;
              const fresh = !f || Date.now() - (f.m!.debateAt ?? 0) >= FIGHT_CONTINUE;
              setTalk({ line: { who: 'you', say, to: m?.[1].toLowerCase() as DebateLine['to'] }, fresh, fight: f?.id, len: f?.m?.debate?.length ?? 0 });
              if (f && !fresh) setPinned(f.id);
            }}
            onSent={(f) => {
              setTalk(null);
              if (f) setPinned(f);
            }}
            onFail={() => setTalk(null)}
          />
        </div>
      </div>
    </div>
    <div className="quorum-scroll" ref={scrollBox}>
      <div className="quorum-canvas" style={{ width, height }}>
        <svg className="edges" width={width} height={height}>
          {edges.map((e, i) => (
            <path key={i} d={e.d} className={e.cls} style={{ stroke: e.color }} />
          ))}
          {replyArc && <path key={`reply-${step}`} d={replyArc.d} className="reply-arc" style={{ stroke: replyArc.color }} />}
        </svg>

        <div
          className={`gnode moma-node ${thinking ? 'thinking' : ''} ${moma.auto ? '' : 'off'}`}
          style={{ left: mid - SIZE.moma.w / 2, top: MOMA_Y, width: SIZE.moma.w, height: SIZE.moma.h }}
          title={nextRunText(moma, now)}
        >
          <span className="ufo">🛸</span>
          <div className="g-text">
            <b>Moma</b> <span className="muted">· {momaState}</span>
            <div className="small muted">
              {moma.runsToday} runs · ${moma.costToday.toFixed(3)} today
            </div>
            <div className="small next-run ellipsis">{nextRunText(moma, now, true)}</div>
          </div>
        </div>

        <div
          className={`gnode earth-node ${youSpeaking ? 'speaking' : ''}`}
          style={{ left: EARTH_X, top: MOMA_Y, width: SIZE.earth.w, height: SIZE.earth.h }}
          title="You — the human. Click to talk to the crew."
          onClick={() => {
            // → the 🎤 box: focus it + a yellow glow so your eyes find it
            const box = document.getElementById('jump-in-main') as HTMLInputElement | null;
            if (!box) return;
            box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            box.focus({ preventScroll: true });
            box.classList.remove('call-me');
            void box.offsetWidth; // restart the animation on every click
            box.classList.add('call-me');
          }}
        >
          <span className="earth">🌏</span>
          <div>
            <b>You</b> <span className="muted">· human</span>
            <div className="small muted">{snap.steering.length ? `📌 ${snap.steering.length} note${snap.steering.length > 1 ? 's' : ''}` : '🎤 jump in ↑'}</div>
          </div>
        </div>

        {MIND_NAMES.map((m, i) => {
          const p = pick(m);
          const [name, lens] = MINDS[m].label.split(' · ');
          return (
            <div
              key={m}
              className={`gnode mind-node ${thinking && !mutedNow.includes(m) ? 'thinking' : ''} ${mutedNow.includes(m) ? 'muted' : ''}`}
              style={{ left: mindX(i) - SIZE.mind.w / 2, top: MINDS_Y, width: SIZE.mind.w, height: SIZE.mind.h, '--c': MIND_COLOR[m] } as CSSProperties}
              title={`${name} — ${lens}. You followed this mind ${Math.round((moma.followed?.[m] ?? 0) * 100)}% of the time (last 7 days); its vote counts ×${moma.weights[m].toFixed(2)} — the less you follow a mind, the more it counts`}
            >
              <span className="mind-emoji">{MINDS[m].emoji}</span>
              <div className="mind-text">
                <b>{name}</b> <span className="muted small">{lens}</span>
                <div className="small">
                  {moma.followN ? `followed ${Math.round((moma.followed?.[m] ?? 0) * 100)}% · ×${moma.weights[m].toFixed(2)}` : 'no follows yet · ×1.00'}
                  {p ? (
                    <span className="muted">
                      {' '}
                      · → {p.emoji} {p.score}
                    </span>
                  ) : null}
                </div>
              </div>
              <MuteButton mind={m} muted={mutedNow} />
            </div>
          );
        })}

        {nodes.map(card)}

        {[...said].map(([who, line]) => (
          <div
            key={`${who}|${line.say}`} // a new line from the same speaker pops in again
            className={`bubble ${who === 'moma' ? 'moma side' : who === 'you' ? 'you side-left' : 'mind'} ${line === current ? 'now' : ''}`}
            style={bubblePos(who)}
            title={line.say}
          >
            {line.to && <span className="reply-to">↩ {SPEAKER_EMOJI(line.to)} </span>}
            {line.say}
            {line.score !== undefined && <b className="flip"> → {line.score}</b>}
          </div>
        ))}
        {thinkingAt.map(([who, text]) => (
          <div key={`thinking-${who}`} className={`bubble thinking ${who === 'moma' ? 'moma side' : 'you side-left'}`} style={bubblePos(who)}>
            💭 {text}
            <span className="dots">...</span>
          </div>
        ))}

        {ripples.map((r) => (
          <div key={r.id} className="ripple-at" style={{ left: r.x, top: r.y, '--c': r.color } as CSSProperties}>
            <span className="ring" />
            <span className="ring r2" />
          </div>
        ))}

        {!trees.length && (
          <div className="quorum-empty" style={{ top: treesY, width }}>
            No live sessions, no open tasks. Moma is circling an empty sky.
          </div>
        )}
      </div>
    </div>
    </>
  );
}
