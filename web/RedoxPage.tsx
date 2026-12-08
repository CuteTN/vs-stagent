import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { RedoxProfileView, RedoxRunView } from '../shared/types.ts';
import { getJson, Title } from './bits.tsx';
import { FlowChart, FlowLegend, type LiveStep } from './Flow.tsx';
import { flowBlocks, flowDiff, flowSteps, modelName, parseFlow, type Flow } from './flow.ts';
import { NavLink } from './NavLink.tsx';
import { tok } from './Spin.tsx';
import { href } from './router.ts';

// 📖 One ♾️ Redox profile on its own page, /redox/<name> (D-697): its line, uses, README and the chart drawn from the
// README's flow block. /redox/<name>/run/<id> (D-917): one run of it, its fitted chart drawn on top, live while it runs
// (each step in the Queue's own status words, D-901), with what it changed vs the profile's chart (D-699).

type Profile = RedoxProfileView & {
  readme?: string;
  files: string[];
  runs: RedoxRunView[];
};

const RUN_WORD: Record<RedoxRunView['status'], string> = {
  fitted: '⚪ Not started',
  running: '🔵 Running',
  done: '🟢 Done',
  stopped: '⚫ Stopped',
};
const hhmm = (t: number) =>
  new Date(t).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

const FOLD_KEY = 'vs-stagent.redox.folds'; // which sections you opened / closed, kept between visits
const folds = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}');
  } catch {
    return {};
  }
};

/** A foldable section: the head is a button; the body grows open (height + fade), never snaps. `open` = until you choose. */
function Sec({ id, title, open: byDefault, children }: { id: string; title: ReactNode; open: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(() => folds()[id] ?? byDefault);
  const toggle = () =>
    setOpen((o) => {
      localStorage.setItem(FOLD_KEY, JSON.stringify({ ...folds(), [id]: !o }));
      return !o;
    });
  return (
    <section className={`redox-page-sec ${open ? 'open' : ''}`}>
      <button className="redox-sec-head" aria-expanded={open} title={open ? 'Fold it away' : 'Open it'} onClick={toggle}>
        <span className="redox-sec-arrow">{open ? '▾' : '▸'}</span>
        <h2>{title}</h2>
      </button>
      <div className="redox-sec-wrap">
        <div className="redox-sec-body">{children}</div>
      </div>
    </section>
  );
}
const md = (text: string) => ({
  __html: DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }) as string),
});
const day = (t: number) =>
  new Date(t).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const since = (t: number) => {
  const m = Math.floor((Date.now() - t) / 60_000);
  if (m < 60) return m < 1 ? 'just now' : `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / 1440);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};

/** 🧟 ZOMBIE FEATURE (D-919): the old links carried the whole chart in #flow=… (deflate-raw + base64url). Nothing
 *  makes them any more (runs have ids now) and they were hardly ever used; this only keeps old links in past chats
 *  opening. Safe to delete once nobody cares about those. */
async function inflate(b64: string): Promise<string> {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

const tryParse = (src?: string): { flow?: Flow; error?: string } => {
  if (!src) return {};
  try {
    return { flow: parseFlow(src) };
  } catch (e) {
    return { error: (e as Error).message };
  }
};

/** ♾️ a profile's use count + strongest model, as labels with Retrox's blue edge (D-921): here and in his profile list */
export function ProfileChips({ p }: { p: RedoxProfileView }) {
  return (
    <div className="redox-chips">
      <span className="redox-chip" title="Counted each time a session loads this profile (by the /redox router or by hand)">
        {p.uses ? `used ${p.uses.loaded}×` : 'not used yet'}
      </span>
      {!!p.uses?.go && (
        <span className="redox-chip" title="Each time you said go on its flow">
          go {p.uses.go}×
        </span>
      )}
      {!!p.uses?.lastAt && <span className="redox-chip">last {since(p.uses.lastAt)}</span>}
      {p.tokens && (
        <span className="redox-chip" title={`🔢 Tokens one run of it took, on average over its ${p.tokens.runs} finished run${p.tokens.runs === 1 ? '' : 's'} (its agents included, cache reads left out)`}>
          ≈ {tok(p.tokens.avg)} tokens a run
        </span>
      )}
      {p.strongest && (
        <span className={`redox-chip ${p.strongest === 'fable' ? 'warn' : ''}`} title="🔰 The strongest model its chart uses, main chat included">
          <span className="dark-emoji">🔰</span> {modelName(p.strongest)}
          {p.strongest === 'fable' ? ' ⚠️' : ''}
        </span>
      )}
    </div>
  );
}

/** `tick` = the live snapshot: every push refetches, so a running chart moves on by itself (D-901) */
export function RedoxPage({ name, run, tick }: { name?: string; run?: string; tick?: unknown }) {
  const [p, setP] = useState<Profile | null>(null);
  const [r, setR] = useState<RedoxRunView | null>(null);
  const [runErr, setRunErr] = useState('');
  const [err, setErr] = useState('');
  const [hash, setHash] = useState(location.hash);
  const [adaptedSrc, setAdaptedSrc] = useState<string | undefined>();
  const [legend, setLegend] = useState(false);

  useEffect(() => {
    setP(null); // another profile: never show the last one's while this one loads
  }, [name]);
  useEffect(() => {
    if (!name) return setErr('Which profile? Open one from the ♾️ list on the 🪬 Retrox tab.');
    // every live push too: the runs list ("2 going now") and its status words keep up with the runs
    getJson(`/api/redox/profile?name=${encodeURIComponent(name)}`)
      .then((r) => (r.ok ? (setP(r.profile), setErr('')) : (setP(null), setErr(r.message ?? 'No such profile.'))))
      .catch(() => setErr('VS-Stagent didn’t answer.'));
  }, [name, run, tick]);

  useEffect(() => {
    if (!run) return (setR(null), setRunErr(''));
    if (r && r.id !== run) setR(null); // another run: never draw the last one's chart under this one's link
    // a run that's over doesn't change: stop asking once it has ended
    if (r?.id === run && (r.status === 'done' || r.status === 'stopped')) return;
    getJson(`/api/redox/run?id=${encodeURIComponent(run)}`)
      .then((x) => (x.ok ? (setR(x.run), setRunErr('')) : setRunErr(x.message ?? 'No such run.')))
      .catch(() => setRunErr('VS-Stagent didn’t answer.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, tick]);

  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const data = new URLSearchParams(hash.slice(1)).get('flow');
    if (!data) return setAdaptedSrc(undefined);
    inflate(data).then(setAdaptedSrc, () => setAdaptedSrc('\u0000')); // \0 = the link is broken
  }, [hash]);

  const base = useMemo(() => tryParse(p?.readme ? flowBlocks(p.readme).at(-1) : undefined), [p?.readme]);
  const adapted = useMemo(
    () =>
      r
        ? tryParse(r.flow)
        : adaptedSrc === '\u0000'
          ? {
              error: 'This link’s chart is broken (cut short when it was copied?).',
            }
          : tryParse(adaptedSrc),
    [adaptedSrc, r?.flow],
  );
  const live = useMemo(() => (r && r.status !== 'fitted' ? (r.steps as Record<string, LiveStep>) : undefined), [r]);
  const onTask = !!run || adaptedSrc !== undefined;
  const total = adapted.flow ? flowSteps(adapted.flow).length : 0;
  const diff = useMemo(() => (adapted.flow && base.flow ? flowDiff(adapted.flow, base.flow) : undefined), [adapted.flow, base.flow]);
  const changed = diff ? Object.keys(diff.marks).length + diff.left.length : 0;

  return (
    <main className="redox-page neu-scroll">
      <div className="redox-page-head">
        <NavLink className="btn" href={href('retrox')} title="Back to the 🪬 Retrox tab and its ♾️ profile list">
          ← 🪬 Retrox
        </NavLink>
        <h1>♾️ {name}</h1>
        {(adapted.flow || base.flow) && (
          <button
            className={`btn mini legend-btn ${legend ? 'on' : ''}`}
            title={legend ? 'Hide what the colours and shapes mean' : 'What do the colours and shapes mean?'}
            onClick={() => setLegend((v) => !v)}
          >
            ?
          </button>
        )}
      </div>
      {/* a run outlives its profile (deleted by hand): still show the run, say why the rest is missing */}
      {err && <div className="flow-warn">⚠️ {r ? `${err} This run is still here; the profile it came from isn’t.` : err}</div>}
      {!p && !r && !err && <div className="muted small">Loading…</div>}
      {/* grows open (height + fade), never snaps */}
      <div className={`legend-wrap ${legend ? 'open' : ''}`}>
        <div>
          <FlowLegend />
        </div>
      </div>
      {(p || r) && (
        <>
          {p && (
            <>
              <p className="redox-line">{p.line}</p>
              <ProfileChips p={p} />
              <p className="muted small">
                {p.items.length} retro’d item{p.items.length === 1 ? '' : 's'} · a Claude skill of its own, <code>redox-{p.name}</code>
              </p>
              {p.strongest === 'fable' && <div className="flow-warn">⚠️ This profile runs its main chat on Fable, Claude’s strongest and priciest model. Each run says so before it starts.</div>}
            </>
          )}

          {run && runErr && <div className="flow-warn">⚠️ {runErr}</div>}
          {(r || adaptedSrc !== undefined || adapted.error) && (
            <Sec id="task" title={r ? `▶️ This run · ${RUN_WORD[r.status]}` : '🗺️ This task’s chart'} open>
              {r && (
                <p className="small">
                  {r.item && (
                    <>
                      For <b>{r.item.title}</b> ·{' '}
                    </>
                  )}
                  {r.status === 'fitted' ? `fitted ${hhmm(r.createdAt)}: it goes live when you say go in its session` : `started ${hhmm(r.startedAt ?? r.createdAt)}`}
                  {r.endedAt ? ` · ended ${hhmm(r.endedAt)}` : ''}
                  {r.why ? ` · ${r.why}` : ''}
                  {r.status !== 'fitted' && ` · ${Object.values(r.steps).filter((s) => s.state === 'done').length} of ${total} steps done`}
                  {r.tokens !== undefined && ` · ${tok(r.tokens)} tokens${r.status === 'running' ? ' so far' : ''}`}
                </p>
              )}
              {adapted.flow?.model === 'fable' && <div className="flow-warn">⚠️ This run’s main chat is on Fable.</div>}
              <p className="muted small">
                ♾️ Redox fitted the profile’s flow to the task it’s helping with.{' '}
                {diff ? (
                  changed ? (
                    <>
                      <span className="mark-key new">🆕 new</span> <span className="mark-key changed">✏️ changed</span> compared with the profile’s chart below.
                    </>
                  ) : (
                    'Same steps as the profile’s chart.'
                  )
                ) : base.flow ? null : (
                  'The profile has no chart to compare it with.'
                )}
              </p>
              {adapted.error && <div className="flow-warn">⚠️ {adapted.error}</div>}
              {adapted.flow && <FlowChart flow={adapted.flow} marks={diff?.marks} live={live} />}
              {diff && diff.left.length > 0 && <p className="small">➖ Left out for this task: {diff.left.join(' · ')}</p>}
            </Sec>
          )}

          {p && p.runs.length > 0 && (
            <Sec
              id={onTask ? 'runs-under-task' : 'runs'}
              title={`▶️ Runs (${p.runs.filter((x) => x.status === 'running').length} going now)`}
              open={!onTask && p.runs.some((x) => x.status === 'running')}
            >
              <ul className="redox-runs">
                {p.runs.map((x) => (
                  <li key={x.id} className={x.id === run ? 'on' : ''}>
                    <NavLink href={`/redox/${encodeURIComponent(p.name)}/run/${x.id}`} title="Open this run’s chart">
                      {RUN_WORD[x.status]}
                    </NavLink>{' '}
                    {x.item ? <Title text={x.item.title} /> : <span className="muted">no task</span>} <span className="muted small">· {hhmm(x.startedAt ?? x.createdAt)}{x.tokens !== undefined ? ` · ${tok(x.tokens)} tokens` : ''}</span>
                  </li>
                ))}
              </ul>
            </Sec>
          )}

          {/* with a task's chart on top, the profile's own one starts folded: you came for the task's */}
          {p && (
            <>
              <Sec id={onTask ? 'own-under-task' : 'own'} title={`🗺️ ${onTask ? 'The profile’s own chart' : 'Its chart'}`} open={!onTask}>
                {base.error && <div className="flow-warn">⚠️ The chart in its README has a mistake: {base.error}</div>}
                {base.flow ? <FlowChart flow={base.flow} /> : !base.error && <p className="muted small">No chart in its README yet.</p>}
              </Sec>

              <Sec id="readme" title="📄 README" open={false}>
                {p.readme ? (
                  <div className="md redox-readme" dangerouslySetInnerHTML={md(p.readme.replace(/```flow[^\n]*\n[\s\S]*?\n```/g, '> 🗺️ *The chart is drawn above.*'))} />
                ) : (
                  <p className="muted small">No README.md yet.</p>
                )}
                {p.files.length > 0 && <p className="muted small">More files in the profile: {p.files.join(' · ')}</p>}
              </Sec>

              {p.items.length > 0 && (
                <Sec id="items" title={`🏆 Retro’d into it (${p.items.length})`} open={false}>
                  <ul className="redox-prof-items">
                    {p.items.map((x) => (
                      <li key={x.id}>
                        {x.emoji} <Title text={x.title} /> <span className="muted small">{day(x.at)}</span>
                      </li>
                    ))}
                  </ul>
                </Sec>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
