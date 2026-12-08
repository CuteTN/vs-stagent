import { useMemo, useState, type ReactNode } from 'react';
import { layout, modelName, type FGraph, type Flow, type FNode, type StepMark } from './flow.ts';

// 🗺️ Retrox's chart, drawn by us in the app's theme (D-499, D-515): dagre places the boxes, we draw HTML boxes + SVG
// arrows. Every step an agent can do alone shares one colour; a 🔍 cross-check is its own step (D-500).

const ICON: Partial<Record<FNode['kind'], string>> = { agent: '🤖', check: '🔍', wait: '🚧', call: '⤵' };
const TIP: Partial<Record<FNode['kind'], string>> = {
  you: 'Needs you',
  agent: 'An agent does it alone',
  check: 'A context-free agent cross-checks the step before',
  wait: '🚧 A blocker: waiting on someone or something',
  call: 'A reusable subflow: click to open it',
};

/** a smooth line through dagre's bend points */
function curve(p: { x: number; y: number }[]): string {
  if (p.length < 2) return '';
  let d = `M${p[0].x},${p[0].y}`;
  for (let i = 1; i < p.length - 1; i++) d += ` Q${p[i].x},${p[i].y} ${(p[i].x + p[i + 1].x) / 2},${(p[i].y + p[i + 1].y) / 2}`;
  return `${d} L${p[p.length - 1].x},${p[p.length - 1].y}`;
}

/** 🌀 the back arrow's tooltip: how many rounds, and what happens at the limit (🟢 moves on · 🔴 asks you, D-925) */
function limitTip(label: string): string {
  const n = label.match(/🌀\D*(\d+)/)?.[1] ?? '';
  return label.includes('🟢')
    ? `🌀🟢 Loop limit: at most ${n} rounds. At the limit the run moves on by itself, and the session tells you it did.`
    : `🌀🔴 Loop limit: at most ${n} rounds. At the limit the run stops and needs you: carry on, change something, or stop.`;
}

const MARK_TIP: Record<StepMark, string> = { new: '🆕 New for this task: not in the profile', changed: '✏️ Changed for this task' };

/** ▶️ a running step's status, in the Queue's own words (D-901). A step with none yet = not reached. */
export interface LiveStep { state: 'now' | 'needs-you' | 'done'; ms?: number; rounds?: number }
const LIVE: Record<LiveStep['state'], { icon: string; word: string }> = { now: { icon: '🔵', word: 'Working' }, 'needs-you': { icon: '🔴', word: 'Needs you' }, done: { icon: '🟢', word: 'Done' } };
const took = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : ms < 3_600_000 ? `${Math.round(ms / 60_000)} min` : `${(ms / 3_600_000).toFixed(1)} h`);

/** 🔰 🌟 the small labels under a step's text: its model, fresh start, main chat / own agent (D-892…D-898) */
function Tags({ n }: { n: FNode }) {
  if (!n.runs && !n.fresh && n.lane !== 'main' && !n.own) return null;
  const r = n.runs;
  const tip = !r
    ? ''
    : !r.inherited
      ? '🔰 The model (and how hard it thinks) this step runs on'
      : r.model
        ? n.own && r.model === 'opus' && !n.model
          ? '🔰 Opus: the main chat runs on Fable, and agents never do'
          : '🔰 The main chat’s model: this step names none of its own'
        : '🔰 The chart names no model: whatever the session runs on';
  return (
    <span className="flow-tags">
      {r && (
        <span className={`flow-tag t-model ${r.inherited ? 'inherited' : ''}`} title={tip}>
          <span className="dark-emoji">🔰</span> {[r.model ? modelName(r.model) : 'session’s model', r.effort].filter(Boolean).join(' · ')}
        </span>
      )}
      {n.fresh && n.kind !== 'check' && (
        <span className="flow-tag t-fresh" title="🌟 Starts fresh: an agent that knows nothing but what this step needs">
          🌟 fresh
        </span>
      )}
      {/* an own agent runs it even inside the main chat's branch: say only what really happens */}
      {n.lane === 'main' && !n.own && (
        <span className="flow-tag t-main" title="This branch stays in the main chat (it needs what the chat already knows); the other branches run as agents">
          👑 main chat
        </span>
      )}
      {n.own && (
        <span className="flow-tag t-own" title="Runs as its own agent (side by side, starting fresh, or on another model than the main chat)">
          🤖 own agent
        </span>
      )}
    </span>
  );
}

/** a 🎬 frame's steps in flow order, nested frames included */
function framed(g: FGraph, cluster: string): FNode[] {
  const ids = new Set([cluster]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of g.clusters) if (c.parent && ids.has(c.parent) && !ids.has(c.id)) (ids.add(c.id), (grew = true));
  }
  return g.nodes.filter((n) => n.parent && ids.has(n.parent));
}

/** `marks` (by step id) = what a chart for one task changed vs its profile's chart (D-699) ·
 *  `onSkill` = a [👽 Make it a skill] button on each 🎬 frame (D-766) */
export function FlowChart({ flow, marks, onSkill, live }: { flow: Flow; marks?: Record<string, StepMark>; onSkill?: (name: string, steps: FNode[]) => void; live?: Record<string, LiveStep> }) {
  const [sub, setSub] = useState<string | null>(null); // a ⤵ def opened from its call box
  const g = sub && flow.defs[sub] ? flow.defs[sub] : flow.main;
  const L = useMemo(() => layout(g, !!live), [g, !!live]);
  // ▶️ the arrows into a step that's working flow, like the Quorum's busy lines
  const working = useMemo(() => new Set(live ? L.nodes.filter((n) => n.ref && live[n.ref]?.state === 'now').map((n) => n.id) : []), [L, live]);
  return (
    <div className="flow">
      {sub && flow.defs[sub] && (
        <div className="flow-crumb">
          <button className="btn mini" onClick={() => setSub(null)}>← Main chart</button>
          <span className="muted small">⤵ {sub}: comes back where it was called</span>
        </div>
      )}
      <div className="flow-canvas" style={{ width: L.w, height: L.h }}>
        {L.clusters.map((c) => (
          <div key={c.id} className="flow-cluster" style={{ left: c.x, top: c.y, width: c.w, height: c.h }} title="🎬 A run of steps worth one workflow">
            {/* older charts (and his own labels) may still start with 🧰: one 🎬, never both */}
            <span><span className="dark-emoji">🎬</span> {c.label.replace(/^(?:🎬|🧰)\s*/u, '')}</span>
            {onSkill && (
              <button
                className="btn mini flow-skill"
                title="👽 Lazer builds these steps into a Claude skill of yours: the prompt goes into his box (not sent), you read it and send"
                onClick={() => onSkill(c.label.replace(/^(?:🎬|🧰)\s*/u, ''), framed(g, c.id))}
              >
                👽 Make it a skill
              </button>
            )}
          </div>
        ))}
        <svg className="flow-svg" width={L.w} height={L.h}>
          <defs>
            <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="flow-head" />
            </marker>
          </defs>
          {L.nodes
            .filter((n) => n.kind === 'cond')
            .map((n) => (
              <polygon key={n.id} className="flow-diamond" points={`${n.x + n.w / 2},${n.y} ${n.x + n.w},${n.y + n.h / 2} ${n.x + n.w / 2},${n.y + n.h} ${n.x},${n.y + n.h / 2}`} />
            ))}
          {L.edges.map((e, i) => (
            <path key={i} className={`flow-edge ${e.kind ?? ''} ${working.has(e.to) ? 'live-in' : ''}`} d={curve(e.points)} markerEnd="url(#flow-arrow)" />
          ))}
        </svg>
        {L.edges.map((e, i) =>
          e.label && e.lx !== undefined ? (
            <span
              key={i}
              className={`flow-elabel ${e.kind ?? ''}`}
              style={{ left: e.lx, top: e.ly }}
              title={e.label.includes('🌀') ? limitTip(e.label) : undefined}
            >
              {e.label}
            </span>
          ) : null,
        )}
        {L.nodes.map((n) => {
          const style = { left: n.x, top: n.y, width: n.w, height: n.h };
          if (n.kind === 'fork' || n.kind === 'join') return <div key={n.id} className="flow-bar" style={style} title={n.kind === 'fork' ? 'These run side by side' : 'Waits for all of them'} />;
          // ▶️ live: a step with no status yet isn't reached; dim it so "now" stands out
          const st = live && n.ref ? live[n.ref] : undefined;
          const liveCls = live && n.ref && n.kind !== 'call' ? (st ? `live-${st.state}` : 'live-todo') : '';
          const text = (
            <span>
              {ICON[n.kind] && <span className="flow-icon">{ICON[n.kind]}</span>}
              {n.label}
              {n.prompt && (
                <span className="flow-prompt" title={`💬 Better prompt: ${n.prompt}`}>
                  💬
                </span>
              )}
              <Tags n={n} />
              {st && (
                <span key={st.state} className={`flow-live live-${st.state}`}>
                  {LIVE[st.state].icon} {LIVE[st.state].word}
                  {st.ms ? ` · ${took(st.ms)}` : ''}
                  {st.rounds && st.rounds > 1 ? ` · round ${st.rounds}` : ''}
                </span>
              )}
            </span>
          );
          if (n.kind === 'call')
            return (
              <button key={n.id} className="flow-node k-call" style={style} title={TIP.call} onClick={() => setSub(n.ref ?? null)}>
                {text}
              </button>
            );
          const mark = n.ref && n.kind !== 'cond' ? marks?.[n.ref] : undefined;
          return (
            <div key={n.id} className={`flow-node k-${n.kind} ${mark ? `mark-${mark}` : ''} ${liveCls}`} style={style} title={mark ? `${MARK_TIP[mark]}\n${TIP[n.kind] ?? ''}` : TIP[n.kind]}>
              {text}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- ❓ what the colours and shapes mean: most people never learned flowcharts. Each sample uses the chart's own
// classes, so a colour changed in the CSS changes here too.
const box = (kind: string, text: string) => <span className={`flow-node legend k-${kind}`}>{text}</span>;
const arrow = (kind = '', label?: string) => (
  <span className="legend-arrow">
    <svg width="56" height="14">
      <path className={`flow-edge ${kind}`} d="M2,7 L50,7" markerEnd={`url(#legend-head)`} />
    </svg>
    {label && <span className={`flow-elabel legend ${kind}`}>{label}</span>}
  </span>
);
const LEGEND: { sample: ReactNode; what: string; more: string }[] = [
  { sample: box('start', 'Start'), what: 'Start / End', more: 'Where the flow begins and where it’s done. Read it from the top down, following the arrows.' },
  { sample: box('you', 'Read the ticket'), what: 'Your step', more: 'Something only you can do: decide, look, talk to someone.' },
  { sample: box('agent', '🤖 Find the code'), what: 'Agent step', more: 'An agent can do it alone, faster: no input from you, nothing to wait for.' },
  { sample: box('check', '🔍 Right file?'), what: 'Cross-check', more: 'A fresh agent that knows nothing else checks the step before it. Same colour as agent steps: an agent does it.' },
  { sample: box('wait', '🚧 QA is free'), what: 'Blocker', more: 'Waiting on someone or something. The only kind of delay that counts.' },
  {
    sample: (
      <svg width="64" height="40">
        <polygon className="flow-diamond" points="32,2 62,20 32,38 2,20" />
        <text x="32" y="24" textAnchor="middle" className="legend-q">?</text>
      </svg>
    ),
    what: 'Question (diamond)',
    more: 'A yes / no question, or one with several answers. Each arrow out of it is labelled with the answer that takes that way.',
  },
  { sample: <span className="legend-bars"><span className="flow-bar legend" /><span className="flow-bar legend" /></span>, what: 'Parallel (bars)', more: 'At the first bar the flow splits: the steps below it run side by side. At the second bar it waits until all of them are done.' },
  { sample: <span className="flow-cluster legend"><span><span className="dark-emoji">🎬</span> Workflow</span></span>, what: 'Workflow (dashed frame)', more: 'A run of steps worth turning into one workflow you can start in one go.' },
  { sample: box('call', '⤵ screenshots'), what: 'Subflow (dashed box)', more: 'A smaller flow used in more than one place. Click it to open it; when it’s done, the flow carries on after the box.' },
  { sample: <span className="flow-node legend k-you">Edit it<span className="flow-prompt">💬</span></span>, what: '💬 Better prompt', more: 'Hover the 💬 on a step: a better prompt for that step.' },
  { sample: <span className="flow-tag t-model"><span className="dark-emoji">🔰</span> Haiku · low</span>, what: '🔰 Model', more: 'Which Claude model an agent step runs on (Haiku: cheap and quick · Sonnet: everyday work · Opus: hard work), and how hard it thinks (low to max). Every agent and check step shows one; in faded italics when it simply uses the main chat’s model.' },
  { sample: <span className="flow-tag t-fresh">🌟 fresh</span>, what: '🌟 Fresh', more: 'An agent that starts knowing nothing but what this step needs, so it isn’t swayed by the rest. Cross-checks always start fresh.' },
  { sample: <span className="flow-tag t-main">👑 main chat</span>, what: '👑 Main chat', more: 'In steps that run side by side: this branch stays in your Claude chat, since it needs what the chat already knows. The other branches run as agents.' },
  { sample: <span className="flow-tag t-own">🤖 own agent</span>, what: '🤖 Own agent', more: 'This step runs as an agent of its own: every cross-check does, and so does a step that runs side by side with others, starts fresh, or needs another model than the main chat. Steps without it are done by the main chat itself.' },
  { sample: arrow(), what: 'Arrow', more: 'What comes next.' },
  { sample: arrow('back', 'no'), what: 'Loop back', more: 'Go back and repeat, until the loop’s question is answered yes.' },
  { sample: arrow('back', 'no · 🌀🔴 5'), what: '🌀🔴 Loop limit, asks', more: 'How many rounds a loop may take (5 unless the chart says otherwise). 🔴 = at the limit the run stops and needs you: carry on, change something, or stop.' },
  { sample: arrow('back', 'no · 🌀🟢 3'), what: '🌀🟢 Loop limit, moves on', more: '🟢 = at the limit the run leaves the loop by itself and carries on, and the session tells you it did. Ask Retrox (or the running session, for that run) to switch a loop between 🟢 and 🔴.' },
  { sample: arrow('jump'), what: 'Jump (dashed)', more: 'Go back (or ahead) to another step and carry on from there. Rare on purpose.' },
];

export function FlowLegend() {
  return (
    <div className="flow-legend">
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <marker id="legend-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="flow-head" />
          </marker>
        </defs>
      </svg>
      {LEGEND.map((l) => (
        <div key={l.what} className="legend-row">
          <span className="legend-sample">{l.sample}</span>
          <span>
            <b>{l.what}</b> <span className="muted">{l.more}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
