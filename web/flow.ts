import dagre from '@dagrejs/dagre';

// 🗺️ Retrox's chart (wiki/retrox.md, syntax v2 + switch, D-525): his ```flow text → a graph → dagre places it (D-578).
// Pure: parse + layout here, the drawing in Flow.tsx. A syntax error throws FlowError; the page keeps the last good chart.

export type StepKind = 'you' | 'agent' | 'check' | 'wait';
export type NodeKind = StepKind | 'cond' | 'fork' | 'join' | 'call' | 'start' | 'end';
/** 🔰 D-893: always the latest of each; Fable only as the main chat's model (D-912) */
export type Model = 'haiku' | 'sonnet' | 'opus' | 'fable';
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export const MODELS: Model[] = ['haiku', 'sonnet', 'opus', 'fable']; // weakest → strongest
export const modelName = (m: Model) => m[0].toUpperCase() + m.slice(1);
export interface FNode {
  id: string;
  kind: NodeKind;
  label: string;
  prompt?: string;
  ref?: string;
  parent?: string;
  model?: Model; // 🔰 agent / check steps (D-892)
  effort?: Effort; // 🔰 next to the model (D-908)
  fresh?: boolean; // 🌟 must start with no context (D-914); a check always does
  lane?: 'main' | 'side'; // inside a parallel: the branch that stays in the main chat (D-896), or one an agent runs
  own?: boolean; // 🤖 runs as its own agent (D-895, D-922): worked out here, so the chart, the page and Redox agree
  max?: number; // 🌀 a loop's diamond: how many rounds before it stops for you (D-906); undefined = no limit
  onLimit?: 'go' | 'ask'; // 🌀 at the limit: 🟢 move on by itself, or 🔴 stop and ask you (D-925)
  // 🔰 what an agent / check step really runs on: its own model, else the main chat's (an agent under a Fable main chat:
  // Opus, D-912). `inherited` = it came from the main chat, not the step. No model anywhere = the session's own.
  runs?: { model?: Model; effort?: Effort; inherited: boolean };
}
export interface FEdge { from: string; to: string; label?: string; kind?: 'back' | 'jump' }
export interface FCluster { id: string; label: string; parent?: string }
export interface FGraph { nodes: FNode[]; edges: FEdge[]; clusters: FCluster[] }
export interface Flow { title?: string; model?: Model; effort?: Effort; main: FGraph; defs: Record<string, FGraph> }

/** 🌀 a loop with no `max` stops for you after this many rounds (D-906) */
export const LOOP_MAX = 5;

export class FlowError extends Error {
  constructor(msg: string, public line?: number) {
    super(line ? `line ${line}: ${msg}` : msg);
  }
}

// ---- lines → an indent tree --------------------------------------------------------------------------------------
interface Raw { indent: number; text: string; line: number; kids: Raw[]; kidIndent?: number }

function tree(src: string): Raw[] {
  const root: Raw = { indent: -1, text: '', line: 0, kids: [] };
  const stack: Raw[] = [root];
  src.split('\n').forEach((rawLine, i) => {
    const line = i + 1;
    const noTabs = rawLine.replace(/\t/g, '    ');
    const text = stripComment(noTabs).trim();
    if (!text) return;
    const indent = noTabs.length - noTabs.trimStart().length;
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent.kidIndent === undefined) parent.kidIndent = indent;
    else if (parent.kidIndent !== indent) throw new FlowError('the indentation doesn’t line up with the lines above', line);
    if (parent !== root && !parent.text.endsWith(':')) throw new FlowError('unexpected indent', line);
    const node: Raw = { indent, text, line, kids: [] };
    parent.kids.push(node);
    if (text.endsWith(':')) stack.push(node);
  });
  return root.kids;
}

/** "# …" starts a comment, except inside quotes */
function stripComment(s: string): string {
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i++;
    else if (c === '"') q = !q;
    else if (c === '#' && !q) return s.slice(0, i);
  }
  return s;
}

const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
const unq = (s: string) => s.replace(/\\(.)/g, '$1');
const ID = String.raw`([A-Za-z_][\w-]*)`;
const re = (s: string) => new RegExp(`^${s}$`);
const MODEL = '(haiku|sonnet|opus|fable)';
const EFFORT = '(low|medium|high|xhigh|max)';
const R = {
  title: re(String.raw`title\s+${STR}`),
  model: re(String.raw`model\s+${MODEL}(?:\s+effort\s+${EFFORT})?`), // the main chat's (D-907), top level only
  step: re(String.raw`(you|agent|check|wait)\s+${ID}\s+${STR}(.*)`), // + options in any order, read by stepOpts
  parallel: /^parallel\s*:$/,
  branch: /^branch(\s+main)?\s*:$/,
  if: re(String.raw`if\s+${STR}\s*:`),
  elif: re(String.raw`elif\s+${STR}\s*:`),
  else: /^else\s*:$/,
  switch: re(String.raw`switch\s+${STR}\s*:`),
  case: re(String.raw`case\s+${STR}\s*:`),
  default: /^default\s*:$/,
  loop: re(String.raw`loop\s+until\s+${STR}(?:\s+max\s+(\d+|none))?(?:\s+(go|ask))?\s*:`),
  workflow: re(String.raw`workflow\s+${STR}\s*:`),
  def: re(String.raw`def\s+${ID}\s*:`),
  call: re(String.raw`call\s+${ID}`),
  jump: re(String.raw`jump\s+${ID}`),
};

// ---- the indent tree → statements --------------------------------------------------------------------------------
interface StepOpts { prompt?: string; model?: Model; effort?: Effort; fresh?: boolean; main?: boolean }
type Stmt =
  | ({ t: 'step'; kind: StepKind; id: string; label: string; line: number } & StepOpts)
  | { t: 'parallel'; branches: { main: boolean; body: Stmt[] }[]; line: number }
  | { t: 'if'; arms: { cond?: string; body: Stmt[] }[]; line: number }
  | { t: 'switch'; q: string; cases: { label?: string; body: Stmt[] }[]; line: number }
  | { t: 'loop'; cond: string; max?: number; onLimit: 'go' | 'ask'; body: Stmt[]; line: number }
  | { t: 'workflow'; name: string; body: Stmt[]; line: number }
  | { t: 'call'; name: string; line: number }
  | { t: 'jump'; id: string; line: number };

/** what follows a step's label, in any order: prompt "…" · model … · effort … · fresh · main */
function stepOpts(kind: StepKind, tail: string, line: number): StepOpts {
  const o: StepOpts = {};
  let s = tail.trim();
  const ai = kind === 'agent' || kind === 'check';
  while (s) {
    let m: RegExpMatchArray | null;
    if ((m = s.match(new RegExp(String.raw`^prompt\s+${STR}`)))) o.prompt = unq(m[1]);
    else if ((m = s.match(new RegExp(`^model\\s+${MODEL}\\b`)))) {
      if (!ai) throw new FlowError('only agent and check steps get a model (the rest is you, or waiting)', line);
      // 🔰 D-912: Fable is too strong to hand to an agent unwatched: the main chat only, on your say-so
      if (m[1] === 'fable') throw new FlowError('agents never run on Fable: give the whole chart "model fable" at the top instead (main chat only)', line);
      o.model = m[1] as Model;
    } else if ((m = s.match(new RegExp(`^effort\\s+${EFFORT}\\b`)))) {
      if (!ai) throw new FlowError('only agent and check steps get an effort', line);
      o.effort = m[1] as Effort;
    } else if ((m = s.match(/^fresh\b/))) {
      if (!ai) throw new FlowError('only agent and check steps can start fresh', line);
      o.fresh = true;
    } else if ((m = s.match(/^main\b/))) o.main = true;
    else throw new FlowError(`can't read "${s.length > 30 ? s.slice(0, 30) + '…' : s}" after the step's label (prompt "…", model, effort, fresh or main)`, line);
    s = s.slice(m![0].length).trim();
  }
  return o;
}

function block(raws: Raw[], inParallel = false): Stmt[] {
  const out: Stmt[] = [];
  for (const r of raws) {
    const x = r.text;
    let m: RegExpMatchArray | null;
    const need = () => {
      if (!r.kids.length) throw new FlowError('this block is empty', r.line);
    };
    if ((m = x.match(R.step))) {
      const o = stepOpts(m[1] as StepKind, m[4], r.line);
      if (o.main && !inParallel) throw new FlowError('"main" only on a step that is a branch of its own, right under "parallel:"', r.line);
      out.push({ t: 'step', kind: m[1] as StepKind, id: m[2], label: unq(m[3]), ...o, line: r.line });
    } else if (R.parallel.test(x)) {
      need();
      const branches = r.kids.map((k) => {
        const b = k.text.match(R.branch);
        if (!b) {
          const body = block([k], true);
          return { main: body[0].t === 'step' && !!body[0].main, body };
        }
        if (!k.kids.length) throw new FlowError('this branch is empty', k.line);
        return { main: !!b[1], body: block(k.kids) };
      });
      // 🤖 D-896: one branch stays in the main chat, never two (a chat can't do two things at once)
      if (branches.filter((b) => b.main).length > 1) throw new FlowError('only one branch can stay in the main chat', r.line);
      out.push({ t: 'parallel', branches, line: r.line });
    } else if ((m = x.match(R.if))) (need(), out.push({ t: 'if', arms: [{ cond: unq(m[1]), body: block(r.kids) }], line: r.line }));
    else if ((m = x.match(R.elif)) || R.else.test(x)) {
      const prev = out[out.length - 1];
      if (prev?.t !== 'if' || prev.arms[prev.arms.length - 1].cond === undefined) throw new FlowError(`"${x.split(/\s/)[0].replace(':', '')}" needs an "if" right above it`, r.line);
      need();
      prev.arms.push({ cond: m ? unq(m[1]) : undefined, body: block(r.kids) });
    } else if ((m = x.match(R.switch))) {
      need();
      const cases = r.kids.map((k) => {
        const c = k.text.match(R.case);
        if (!c && !R.default.test(k.text)) throw new FlowError('inside a switch: only case "…": or default:', k.line);
        if (!k.kids.length) throw new FlowError('this case is empty', k.line);
        return { label: c ? unq(c[1]) : undefined, body: block(k.kids) };
      });
      out.push({ t: 'switch', q: unq(m[1]), cases, line: r.line });
    } else if ((m = x.match(R.loop))) {
      need();
      const max = m[2] === undefined ? LOOP_MAX : m[2] === 'none' ? undefined : Number(m[2]);
      if (max === 0) throw new FlowError('"max 0" never runs the loop: leave max out (5) or write "max none"', r.line);
      if (max === undefined && m[3]) throw new FlowError(`"${m[3]}" is what happens at the limit: "max none" has none`, r.line);
      // 🔴 ask unless it says go: charts from before D-925 keep stopping for you
      out.push({ t: 'loop', cond: unq(m[1]), max, onLimit: m[3] === 'go' ? 'go' : 'ask', body: block(r.kids), line: r.line });
    }
    else if ((m = x.match(R.workflow))) (need(), out.push({ t: 'workflow', name: unq(m[1]), body: block(r.kids), line: r.line }));
    else if ((m = x.match(R.call))) out.push({ t: 'call', name: m[1], line: r.line });
    else if ((m = x.match(R.jump))) out.push({ t: 'jump', id: m[1], line: r.line });
    else if (R.def.test(x) || R.title.test(x) || R.model.test(x)) throw new FlowError(`"${x.split(/\s/)[0]}" only at the top level`, r.line);
    else if (R.case.test(x) || R.default.test(x)) throw new FlowError(`"${x.split(/\s/)[0].replace(':', '')}" only inside a switch`, r.line);
    else if (R.branch.test(x)) throw new FlowError('"branch:" only inside parallel', r.line);
    else throw new FlowError(`can't read "${x.length > 40 ? x.slice(0, 40) + '…' : x}"`, r.line);
  }
  return out;
}

// ---- statements → a graph ------------------------------------------------------------------------------------------
type Port = { node: string; label?: string };

type Lane = FNode['lane'];

/** 🤖 who does a step (D-895, D-922): its own agent when it must start fresh (every check), runs side by side outside
 *  the main chat's branch, or needs another model than the main chat's. Everything else: the main chat itself. */
function ownAgent(n: FNode, mainModel?: Model): boolean {
  if (n.kind === 'check') return true;
  if (n.kind !== 'agent') return false;
  return !!n.fresh || n.lane === 'side' || (!!n.model && n.model !== mainModel);
}

function build(body: Stmt[], startLabel: string, endLabel: string, defs: Set<string>, mainModel?: Model): FGraph {
  const g: FGraph = { nodes: [], edges: [], clusters: [] };
  let n = 0;
  const node = (kind: NodeKind, label: string, parent?: string, extra: Partial<FNode> = {}) => {
    const id = `n${n++}`;
    g.nodes.push({ id, kind, label, parent, ...extra });
    return id;
  };
  const link = (from: Port[], to: string) => from.forEach((p) => g.edges.push({ from: p.node, to, label: p.label }));
  const jumps: { from: Port[]; id: string; line: number }[] = [];
  const steps = new Map<string, string>(); // step id → node (a jump's target)
  const twice = new Set<string>(); // ids used by more than one step: harmless until a jump needs one of them
  let lane: Lane; // the parallel branch we're in: set per branch, put back after (the walk is depth-first)

  /** returns where the flow leaves this list (exits) and the first nodes it enters (heads: a loop jumps back to them) */
  function emit(list: Stmt[], entries: Port[], parent?: string): { exits: Port[]; heads: string[] } {
    let cur = entries;
    let heads: string[] | undefined;
    for (const s of list) {
      const r = one(s, cur, parent);
      heads ??= r.heads;
      cur = r.exits;
    }
    return { exits: cur, heads: heads ?? [] };
  }

  function one(s: Stmt, entries: Port[], parent?: string): { exits: Port[]; heads: string[] } {
    switch (s.t) {
      case 'step': {
        // the same id twice used to throw, and one slip hid every chart he drew: only a jump to it is ambiguous
        const id = node(s.kind, s.label, parent, { prompt: s.prompt, ref: s.id, model: s.model, effort: s.effort, fresh: s.fresh, lane });
        if (steps.has(s.id)) twice.add(s.id);
        else steps.set(s.id, id);
        link(entries, id);
        return { exits: [{ node: id }], heads: [id] };
      }
      case 'parallel': {
        const fork = node('fork', '', parent);
        link(entries, fork);
        const join = node('join', '', parent);
        const outer = lane;
        // a branch inside a side branch stays side: only the main chat's own branch can hand the main lane down
        for (const b of s.branches) {
          lane = outer === 'side' || !b.main ? 'side' : 'main';
          link(emit(b.body, [{ node: fork }], parent).exits, join);
        }
        lane = outer;
        return { exits: [{ node: join }], heads: [fork] };
      }
      case 'if': {
        const exits: Port[] = [];
        let d = '';
        let first = '';
        for (const arm of s.arms) {
          if (arm.cond !== undefined) {
            const next = node('cond', arm.cond, parent);
            link(d ? [{ node: d, label: 'no' }] : entries, next);
            d = next;
            first ||= next;
            exits.push(...emit(arm.body, [{ node: d, label: 'yes' }], parent).exits);
          } else exits.push(...emit(arm.body, [{ node: d, label: 'no' }], parent).exits);
        }
        if (s.arms[s.arms.length - 1].cond !== undefined) exits.push({ node: d, label: 'no' });
        return { exits, heads: [first] };
      }
      case 'switch': {
        const d = node('cond', s.q, parent);
        link(entries, d);
        const exits: Port[] = [];
        for (const c of s.cases) exits.push(...emit(c.body, [{ node: d, label: c.label ?? 'other' }], parent).exits);
        if (!s.cases.some((c) => c.label === undefined)) exits.push({ node: d, label: 'other' });
        return { exits, heads: [d] };
      }
      case 'loop': {
        const r = emit(s.body, entries, parent);
        const d = node('cond', s.cond, parent, { max: s.max, ...(s.max ? { onLimit: s.onLimit } : {}) });
        link(r.exits, d);
        // 🌀 the limit rides on the back arrow: that's where it bites (D-906)
        for (const h of r.heads) g.edges.push({ from: d, to: h, label: s.max ? `no · 🌀${s.onLimit === 'go' ? '🟢' : '🔴'} ${s.max}` : 'no', kind: 'back' });
        return { exits: [{ node: d, label: 'yes' }], heads: r.heads };
      }
      case 'workflow': {
        const id = `c${g.clusters.length}`;
        g.clusters.push({ id, label: s.name, parent });
        return emit(s.body, entries, id);
      }
      case 'call': {
        if (!defs.has(s.name)) throw new FlowError(`nothing called "${s.name}": add "def ${s.name}:"`, s.line);
        const id = node('call', s.name, parent, { ref: s.name });
        link(entries, id);
        return { exits: [{ node: id }], heads: [id] };
      }
      case 'jump':
        jumps.push({ from: entries, id: s.id, line: s.line });
        return { exits: [], heads: [] }; // it doesn't come back
    }
  }

  const start = node('start', startLabel);
  const { exits } = emit(body, [{ node: start }]);
  const end = node('end', endLabel);
  link(exits, end);
  for (const j of jumps) {
    const to = steps.get(j.id);
    if (!to) throw new FlowError(`jump: no step called "${j.id}" here`, j.line);
    if (twice.has(j.id)) throw new FlowError(`jump: two steps are called "${j.id}"`, j.line);
    for (const p of j.from) g.edges.push({ from: p.node, to, label: p.label, kind: 'jump' });
  }
  for (const x of g.nodes) if (ownAgent(x, mainModel)) x.own = true;
  return g;
}

export function parseFlow(src: string): Flow {
  const raws = tree(src);
  let title: string | undefined;
  let model: Model | undefined;
  let effort: Effort | undefined;
  const defRaws: Raw[] = [];
  const main: Raw[] = [];
  for (const r of raws) {
    const t = r.text.match(R.title);
    const mm = r.text.match(R.model);
    if (t) title = unq(t[1]);
    else if (mm) (model = mm[1] as Model), (effort = mm[2] as Effort | undefined);
    else if (R.def.test(r.text)) {
      if (!r.kids.length) throw new FlowError('this def is empty', r.line);
      defRaws.push(r);
    } else main.push(r);
  }
  const names = new Set(defRaws.map((d) => d.text.match(R.def)![1]));
  if (names.size !== defRaws.length) throw new FlowError('two defs share a name');
  const defs: Record<string, FGraph> = {};
  for (const d of defRaws) {
    const name = d.text.match(R.def)![1];
    defs[name] = build(block(d.kids), `⤵ ${name}`, '↩ back', names, model);
  }
  if (!main.length) throw new FlowError('no steps yet');
  const flow: Flow = { title, model, effort, main: build(block(main), '▶ Start', '🏁 Done', names, model), defs };
  for (const g of [flow.main, ...Object.values(defs)])
    for (const n of g.nodes) {
      if (n.kind !== 'agent' && n.kind !== 'check') continue;
      if (n.model) n.runs = { model: n.model, effort: n.effort, inherited: false };
      else n.runs = { model: n.own && model === 'fable' ? 'opus' : model, effort: n.effort ?? effort, inherited: true };
    }
  return flow;
}

const graphs = (f: Flow) => [f.main, ...Object.values(f.defs)];
const STEP_NODE = new Set<NodeKind>(['you', 'agent', 'check', 'wait']);

/** every step, in the order it was written (main chart first, then the subflows): "step 3/8" counts these */
export const flowSteps = (f: Flow): FNode[] => graphs(f).flatMap((g) => g.nodes.filter((n) => STEP_NODE.has(n.kind) && n.ref));

/** 🔰 the strongest model a chart uses, main chat included (D-912): shown on the profile, Fable warns */
export function strongestModel(f: Flow): Model | undefined {
  let best = f.model ? MODELS.indexOf(f.model) : -1;
  for (const n of flowSteps(f)) if (n.model) best = Math.max(best, MODELS.indexOf(n.model));
  return best < 0 ? undefined : MODELS[best];
}

/** 🗺️ what Redox's chart for this task changed vs the profile's own (D-699), by step id (ids are unique per chart) */
export type StepMark = 'new' | 'changed';
const STEP_KINDS = new Set<NodeKind>(['you', 'agent', 'check', 'wait']);
export function flowDiff(next: Flow, base: Flow): { marks: Record<string, StepMark>; left: string[] } {
  const steps = (f: Flow) => {
    const m = new Map<string, FNode>();
    for (const g of [f.main, ...Object.values(f.defs)]) for (const n of g.nodes) if (STEP_KINDS.has(n.kind) && n.ref) m.set(n.ref, n);
    return m;
  };
  const a = steps(next);
  const b = steps(base);
  const marks: Record<string, StepMark> = {};
  for (const [ref, n] of a) {
    const old = b.get(ref);
    if (!old) marks[ref] = 'new';
    else if (old.label !== n.label || old.kind !== n.kind || (old.prompt ?? '') !== (n.prompt ?? '') || old.model !== n.model || old.effort !== n.effort || !!old.fresh !== !!n.fresh) marks[ref] = 'changed';
  }
  return { marks, left: [...b].filter(([ref]) => !a.has(ref)).map(([, n]) => n.label) };
}

/** The last complete ```flow block in a message (a half-streamed one doesn't count) */
export function flowBlocks(text: string): string[] {
  return [...text.matchAll(/```flow[^\n]*\n([\s\S]*?)\n```/g)].map((m) => m[1]);
}

// ---- layout ------------------------------------------------------------------------------------------------------------
export interface Placed extends FNode { x: number; y: number; w: number; h: number }
export interface PlacedEdge extends FEdge { points: { x: number; y: number }[]; lx?: number; ly?: number }
export interface PlacedCluster extends FCluster { x: number; y: number; w: number; h: number }
export interface Layout { w: number; h: number; nodes: Placed[]; edges: PlacedEdge[]; clusters: PlacedCluster[] }

const CH = 7.2; // ~px per character at the chart's font size
const LINE = 18;

/** Rough box size from the text: wrap at a max width, grow in height. */
/** the small labels under a step (Flow.tsx Tags): their text, to size the box before it is drawn */
/** "🔰 Sonnet · high" · "🔰 session's model" when the chart names none */
export const runsText = (r: NonNullable<FNode['runs']>) => `🔰 ${[r.model ? modelName(r.model) : 'session’s model', r.effort].filter(Boolean).join(' · ')}`;

export function tagTexts(n: FNode): string[] {
  const out: string[] = [];
  if (n.runs) out.push(runsText(n.runs));
  if (n.fresh && n.kind !== 'check') out.push('🌟 fresh');
  if (n.lane === 'main' && !n.own) out.push('👑 main chat');
  if (n.own) out.push('🤖 own agent');
  return out;
}

const TAG_CH = 6.4; // ~px per character at the labels' smaller size

/** `live` = a run page: every step gets a status row under it (Working / Needs you / Done) */
function size(n: FNode, live = false): { w: number; h: number } {
  const icon = n.kind === 'agent' || n.kind === 'check' || n.kind === 'wait' || n.kind === 'call' ? 3 : 0; // 🤖 🔍 🚧 ⤵ + a space
  const text = n.label.length + icon + (n.prompt ? 3 : 0);
  if (n.kind === 'fork' || n.kind === 'join') return { w: 56, h: 8 };
  if (n.kind === 'start' || n.kind === 'end') return { w: Math.max(84, text * CH + 28), h: 30 };
  if (n.kind === 'cond') {
    // a diamond's text sits in its middle half: twice the text box each way
    const inner = Math.min(150, Math.max(70, text * CH));
    const lines = Math.ceil((text * CH) / inner);
    return { w: inner * 2 + 8, h: Math.max(64, lines * LINE * 2 + 12) };
  }
  const w = Math.min(220, Math.max(110, text * CH + 30));
  const lines = Math.ceil((text * CH) / (w - 30));
  // 🔰 🌟 main chat: one row of small labels under the text
  // labels wrap like words: count the rows they fill at this width (each label = its text + padding + a gap)
  let tags = 0;
  let row = Infinity;
  for (const t of tagTexts(n)) {
    const tw = [...t].length * TAG_CH + 18; // 7 + 7 padding + the 4px gap
    if (row + tw > w - 24) (tags++, (row = tw));
    else row += tw;
  }
  const status = live && STEP_NODE.has(n.kind) ? 1 : 0;
  // a label row = 18px + 4px gap; 8px above the first (.flow-tags margin)
  return { w, h: (lines + status) * LINE + tags * 22 + 22 + (tags ? 8 : 0) + (status ? 4 : 0) };
}

/** where the line from a diamond's centre towards `to` crosses its edge (|dx|/half-width + |dy|/half-height = 1) */
function onDiamond(n: Placed, to: { x: number; y: number }): { x: number; y: number } {
  const cx = n.x + n.w / 2;
  const cy = n.y + n.h / 2;
  const dx = to.x - cx;
  const dy = to.y - cy;
  const k = Math.abs(dx) / (n.w / 2) + Math.abs(dy) / (n.h / 2);
  return k ? { x: cx + dx / k, y: cy + dy / k } : to;
}

export function layout(g: FGraph, live = false): Layout {
  const d = new dagre.graphlib.Graph({ compound: true, multigraph: true });
  d.setGraph({ rankdir: 'TB', nodesep: 26, ranksep: 38, edgesep: 12, marginx: 20, marginy: 28 });
  d.setDefaultEdgeLabel(() => ({}));
  for (const c of g.clusters) d.setNode(c.id, { label: c.label });
  for (const c of g.clusters) if (c.parent) d.setParent(c.id, c.parent);
  for (const n of g.nodes) {
    const s = size(n, live);
    d.setNode(n.id, { width: s.w, height: s.h });
    if (n.parent) d.setParent(n.id, n.parent);
  }
  g.edges.forEach((e, i) => d.setEdge(e.from, e.to, e.label ? { label: e.label, width: e.label.length * 6.6 + 10, height: 16, labelpos: 'c' } : {}, `e${i}`));
  dagre.layout(d);
  const nodes = g.nodes.map((n) => {
    const p = d.node(n.id);
    return { ...n, x: p.x - p.width / 2, y: p.y - p.height / 2, w: p.width, h: p.height };
  });
  const clusters = g.clusters.map((c) => {
    const p = d.node(c.id);
    return { ...c, x: p.x - p.width / 2, y: p.y - p.height / 2 - 14, w: p.width, h: p.height + 14 }; // room for its label
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = g.edges.map((e, i) => {
    const p = d.edge({ v: e.from, w: e.to, name: `e${i}` });
    const pts = [...(p.points ?? [])];
    // dagre ends lines on a box's rectangle: a diamond's corners are empty space, so end them on its edge
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (a?.kind === 'cond' && pts.length > 1) pts[0] = onDiamond(a, pts[1]);
    if (b?.kind === 'cond' && pts.length > 1) pts[pts.length - 1] = onDiamond(b, pts[pts.length - 2]);
    return { ...e, points: pts, lx: e.label ? p.x : undefined, ly: e.label ? p.y : undefined };
  });
  const gr = d.graph();
  return { w: gr.width ?? 0, h: gr.height ?? 0, nodes, edges, clusters };
}
