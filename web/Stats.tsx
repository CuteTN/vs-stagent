import { useEffect, useRef, useState, type ReactNode } from 'react';
import { setParam } from './router.ts';
import type { EnergyView, StatsView } from '../shared/types.ts';
import { dur, getJson, post, Title } from './bits.tsx';
import { useDemo } from './demo.ts';
import { ExportButton } from './Export.tsx';
import { isDayOff } from '../shared/settings.ts';

// 📊 Stats tab + 🔋 energy chip (D-178…D-184). Colours: validated with the dataviz validator on this app's surface
// (#3b3f4a, dark): crew pastels ☯️ 🔥 🌊 🎨 pass CVD + normal-vision; contrast < 3:1 → every chart has visible labels + a
// numbers table. Magnitude = one hue (blue), dark → light. Text always in text colours, never the series colour.

const BLUE = '#3987e5';
const ORANGE = '#d95926';
const RAMP = ['#184f95', '#1c5cab', '#256abf', '#2a78d6', '#3987e5', '#5598e7', '#6da7ec', '#86b6ef', '#9ec5f4']; // sequential, low → high
// pastels (you asked) — validated on #3b3f4a: order ☯️ 🔥 🌊 🎨 keeps pink and violet apart (CVD ΔE 9.4, normal 18.8, all ≥ 3:1);
// only the lightness band "fails", which is what pastel means. Dark text on them.
const CREW: { key: 'drift' | 'blaze' | 'sage' | 'muse' | 'you'; emoji: string; name: string; color: string }[] = [
  { key: 'sage', emoji: '☯️', name: 'Sage', color: '#b3a2f8' },
  { key: 'blaze', emoji: '🔥', name: 'Blaze', color: '#f6a06c' },
  { key: 'drift', emoji: '🌊', name: 'Drift', color: '#7fb5f6' },
  { key: 'muse', emoji: '🎨', name: 'Muse', color: '#f58fb8' },
  { key: 'you', emoji: '🌏', name: 'Your own call', color: '#7d8290' }, // 🌏 = you, everywhere (as in the Quorum)
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BATT = ['🔋', '🔋🔋', '🔋🔋🔋'];
const short = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/** 👻 "Mon 23": a 4-week range repeats weekdays */
const dayLabel = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
const wd = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' });
/** ⛱️ a day off gets a mark on every day chart (D-395) */
const off = (iso: string) => isDayOff(new Date(iso + 'T12:00:00'));
const offTip = (iso: string) => (off(iso) ? '⛱️ day off · ' : '');

/** 🔋 header chip: your energy (guessed, or what you tapped); hover = why; click = set it / back to the guess. */
export function EnergyChip({ energy }: { energy: EnergyView }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const set = (level: number | null) => (setOpen(false), post('/api/energy', { level }));
  return (
    <span className="bank" ref={box} data-tour="energy">
      <button
        className={`energy-chip e${energy.level}`}
        title={`${energy.override ? 'You set this (until your next break)' : 'My guess'}: ${energy.why.join(' · ')}. Moma leans short & easy when low, the hard one when high.`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="glyph">{BATT[energy.level - 1]}</span>
        {energy.override && <span className="small"> <span className="glyph">✋</span></span>}
      </button>
      <span className={`bank-menu ${open ? 'open' : ''}`}>
        <span className="muted small">Energy:</span>
        {[1, 2, 3].map((l) => (
          <button key={l} className={`btn ${energy.override && energy.level === l ? 'on' : ''}`} onClick={() => set(l)}>
            {BATT[l - 1]} {['low', 'ok', 'high'][l - 1]}
          </button>
        ))}
        <button className={`btn ${!energy.override ? 'on' : ''}`} title={`My guess right now: ${BATT[energy.auto - 1]}`} onClick={() => set(null)}>
          ↺ guess
        </button>
      </span>
    </span>
  );
}

function Card({ title, sub, children, table }: { title: string; sub?: ReactNode; children: ReactNode; table?: [string[], (string | number)[][]] }) {
  return (
    <section className="stat-card">
      <div className="stat-head">
        <b>{title}</b>
        {sub && <span className="muted small">{sub}</span>}
      </div>
      {children}
      {table && table[1].length > 0 && (
        <details className="stat-table">
          <summary className="muted small">numbers</summary>
          <table>
            <thead>
              <tr>{table[0].map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {table[1].map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <div className="stat-empty muted small">{children}</div>;

export function StatsTab() {
  // the range rides in the URL (?days=), so a refresh keeps it (D-222)
  const [days, setDaysState] = useState(() => [7, 28, 60].includes(Number(new URLSearchParams(location.search).get('days'))) ? Number(new URLSearchParams(location.search).get('days')) : 7);
  const setDays = (d: number) => (setDaysState(d), setParam('days', d === 7 ? undefined : String(d)));
  const [s, setS] = useState<StatsView | null>(null);
  const isDemo = useDemo();
  useEffect(() => {
    let alive = true;
    const load = () => getJson(`/api/stats?days=${days}`).then((d) => alive && setS(d)).catch(() => {});
    load();
    const h = setInterval(load, 60_000);
    return () => ((alive = false), clearInterval(h));
  }, [days, isDemo]);
  if (!s) return <main className="stats-tab muted" data-tour="stats">Counting…</main>;
  const fresh = !s.since || Date.now() - s.since < 3 * 86_400_000;
  const maxH = Math.max(1, ...s.hours.flat());
  const maxW = Math.max(1, ...s.where.map((x) => x.min));
  const maxWin = Math.max(1, ...s.wins.map((x) => x.count));
  const maxBreak = Math.max(1, ...s.breaks.flatMap((x) => [x.earned, x.taken]));
  const maxDrag = Math.max(1, ...s.drag.map((x) => x.waitedH));
  const gh = s.ghosts;
  const ghostN = gh.days.reduce((n, d) => n + d.count, 0);
  const ghostMin = gh.days.reduce((n, d) => n + d.min, 0);
  const maxGhostDay = Math.max(1, ...gh.days.map((d) => d.min));
  const maxGhostWhy = Math.max(1, ...gh.reasons.map((r) => r.min));
  const care = s.care ?? []; // (an older server sends none)
  const maxCare = Math.max(1, ...care.flatMap((x) => [x.water, x.stretch]));
  const spend = s.spend ?? []; // (an older server sends none)
  const maxSpend = Math.max(0.001, ...spend.map((x) => x.crew + x.moma));
  const spent = { crew: spend.reduce((n, x) => n + x.crew, 0), moma: spend.reduce((n, x) => n + x.moma, 0), runs: spend.reduce((n, x) => n + x.runs, 0) };
  const spendDays = spend.filter((x) => x.runs).length;
  const naps = s.naps ?? [];
  const maxNap = Math.max(1, ...naps.map((x) => x.had));
  const napTotal = { had: naps.reduce((n, x) => n + x.had, 0), through: naps.reduce((n, x) => n + x.through, 0) };
  const careTotal = { water: care.reduce((n, x) => n + x.water, 0), stretch: care.reduce((n, x) => n + x.stretch, 0) };
  const totals = { earned: s.breaks.reduce((n, x) => n + x.earned, 0), taken: s.breaks.reduce((n, x) => n + x.taken, 0), wins: s.wins.reduce((n, x) => n + x.count, 0) };
  const labelEvery = s.wins.length > 14 ? 7 : 1;
  const e = s.energy;
  return (
    <main className="stats-tab" data-tour="stats">
      <div className="stats-bar">
        <b>📊 Stats</b>
        <div className="seg">
          {[
            [7, 'This week'],
            [28, '4 weeks'],
            [60, '2 months'],
          ].map(([d, l]) => (
            <button key={d} className={`btn ${days === d ? 'on' : ''}`} onClick={() => setDays(d as number)}>
              {l}
            </button>
          ))}
        </div>
        {(() => {
          // ⛱️ how many days off in this range (D-395)
          let n = 0;
          for (let i = 0; i < days; i++) if (isDayOff(new Date(Date.now() - i * 86_400_000))) n++;
          return n ? <span className="muted small">⛱️ {n} day{n === 1 ? '' : 's'} off</span> : null;
        })()}
        <ExportButton />
        {fresh && <span className="muted small">Your activity log started recently — these fill in as you work (kept 2 months).</span>}
      </div>

      <div className="stats-grid">
        {/* 🔋 energy right now + the signals behind the guess */}
        <Card title={`🔋 Energy now: ${BATT[e.level - 1]} ${['low', 'ok', 'high'][e.level - 1]}`} sub={e.override ? 'set by you, until your next break' : 'my guess'}>
          <div className="tiles">
            <div className="tile"><div className="tile-v">{dur(e.signals.sinceBreakMin)}</div><div className="muted small">since a break</div></div>
            <div className="tile"><div className="tile-v">{dur(e.signals.todayMin)}</div><div className="muted small">worked today</div></div>
            <div className="tile"><div className="tile-v">{e.signals.switches15}</div><div className="muted small">switches · 15 min</div></div>
            <div className="tile">
              <div className="tile-v">{e.signals.replyMs ? dur(Math.max(1, Math.round(e.signals.replyMs / 60_000))) : '—'}</div>
              <div className="muted small">to answer{e.signals.usualReplyMs ? ` (usually ${dur(Math.max(1, Math.round(e.signals.usualReplyMs / 60_000)))})` : ''}</div>
            </div>
            <div className="tile"><div className="tile-v">{e.signals.bestHours.length ? e.signals.bestHours.map((h) => `${h}h`).join(' · ') : '—'}</div><div className="muted small">your best hours</div></div>
          </div>
          <div className="muted small">Why: {e.why.join(' · ')}</div>
        </Card>
      </div>

      {/* 📊 foldable sections, open / closed remembered (D-567, D-568, D-570) */}
      <StatSection id="time" title="🕒 Time">
        {/* 🕒 best hours: weekday × hour, one hue */}
        <Card
          title="🕒 Best hours"
          sub="when you're actually at it"
          table={[['Day', ...[8, 10, 12, 14, 16, 18].map((h) => `${h}–${h + 2}h`)], s.hours.map((row, i) => [DAYS[i], ...[8, 10, 12, 14, 16, 18].map((h) => `${row[h] + row[h + 1]} min`)])]}
        >
          {maxH <= 1 ? (
            <Empty>Nothing yet — every prompt, jump and task stretch adds to this.</Empty>
          ) : (
            <div className="heat">
              <div />
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="heat-h muted">{h % 3 === 0 ? h : ''}</div>
              ))}
              {s.hours.map((row, d) => [
                <div key={`d${d}`} className="heat-d muted small">{DAYS[d]}</div>,
                ...row.map((m, h) => (
                  <div
                    key={`${d}-${h}`}
                    className={`heat-c ${m ? "on" : ""}`}
                    style={{ background: m ? RAMP[Math.min(RAMP.length - 1, Math.round(Math.sqrt(m / maxH) * (RAMP.length - 1)))] /* √ spreads the quieter hours */ : undefined }}
                    title={`${DAYS[d]} ${h}:00–${h + 1}:00 · ${m ? `${m} min` : 'nothing'}`}
                  />
                )),
              ])}
            </div>
          )}
          {maxH > 1 && (
            <div className="ramp-legend muted small">
              less {RAMP.map((c) => <span key={c} style={{ background: c }} />)} more
            </div>
          )}
        </Card>
        {/* 🗂 where time goes */}
        <Card title="🗂 Where time goes" sub="finished work, by repo or task" table={[['What', 'Time'], s.where.map((x) => [`${x.kind === 'repo' ? '📁' : '📝'} ${x.label}`, dur(x.min)])]}>
          {!s.where.length ? (
            <Empty>Nothing finished in this range yet.</Empty>
          ) : (
            <div className="hbars">
              {s.where.map((x) => (
                <div key={x.label} className="hbar" title={`${x.label} · ${dur(x.min)}`}>
                  <span className="hbar-l">{x.kind === 'repo' ? '📁' : '📝'} <Title text={x.label} /></span>
                  <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(x.min / maxW) * 100}%`, background: BLUE }} /></span>
                  <span className="hbar-v">{dur(x.min)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        {/* 👻 ghosts (D-644): what pulled you away, so you can fix it in real life */}
        <Card
          title="👻 Ghosts"
          sub={ghostN ? `${ghostN} · ${dur(ghostMin)} · usually ${gh.perWorkDay} min a work day` : 'what pulled you away'}
          table={[['Day', 'Ghosts', 'Time'], gh.days.filter((d) => d.count).map((d) => [dayLabel(d.day), d.count, dur(d.min)])]}
        >
          {!ghostN ? (
            <Empty>No ghosts caught yet. Press [👻] (hotkey I) the next time something pulls you away.</Empty>
          ) : (
            <>
              <div className="hbars">
                {gh.days.filter((d) => d.count).map((d) => (
                  <div key={d.day} className="hbar" title={`${dayLabel(d.day)} · ${d.count} ghost${d.count > 1 ? 's' : ''} · ${dur(d.min)}`}>
                    <span className="hbar-l">{dayLabel(d.day)} · {d.count}×</span>
                    <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(d.min / maxGhostDay) * 100}%`, background: BLUE }} /></span>
                    <span className="hbar-v">{dur(d.min)}</span>
                  </div>
                ))}
              </div>
              <div className="muted small stat-gap">Who or what</div>
              <div className="hbars">
                {gh.reasons.map((r) => (
                  <div key={r.reason} className="hbar" title={`${r.reason} · ${r.count}× · ${dur(r.min)}`}>
                    <span className="hbar-l">
                      👻 <Title text={r.reason} />
                    </span>
                    <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(r.min / maxGhostWhy) * 100}%`, background: BLUE, opacity: r.reason === 'unknown' ? 0.55 : 1 }} /></span>
                    <span className="hbar-v">{r.count}× · {dur(r.min)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
        {/* 🐢 drag */}
        <Card title="🐢 Drag" sub="how long things sat before you started them" table={[['Task', 'Waited', ''], s.drag.map((x) => [x.title, dragText(x.waitedH), x.started ? 'started' : 'still waiting'])]}>
          {!s.drag.length ? (
            <Empty>No tasks to judge yet. Lucky you.</Empty>
          ) : (
            <div className="hbars">
              {s.drag.map((x) => (
                <div key={x.title} className="hbar" title={`${x.title} · ${dragText(x.waitedH)}${x.started ? '' : ' and counting'}`}>
                  <span className="hbar-l">📝 <Title text={x.title} /></span>
                  <span className="hbar-track"><span className="hbar-fill" style={{ width: `${(x.waitedH / maxDrag) * 100}%`, background: BLUE, opacity: x.started ? 1 : 0.55 }} /></span>
                  <span className="hbar-v">{dragText(x.waitedH)}{x.started ? '' : ' ⏳'}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </StatSection>
      <StatSection id="wins" title="🏆 Wins">
        {/* 🏆 wins trend + ❤️‍🔥 streak: never the 🐉 here, it's the Pond's secret (D-651) */}
        <Card
          title="🏆 Wins"
          sub={`${totals.wins} in ${s.days === 7 ? 'this week' : s.days === 28 ? '4 weeks' : '2 months'}${s.streak ? ` · ❤️‍🔥 streak: ${s.streak} working days` : ''}`}
          table={[['Day', 'Wins', 'Time'], s.wins.filter((x) => x.count).map((x) => [`${wd(x.day)} ${short(x.day)}`, x.count, dur(x.min)])]}
        >
          <div className="vbars" style={{ gridTemplateColumns: `repeat(${s.wins.length}, 1fr)` }}>
            {s.wins.map((x, i) => (
              <div key={x.day} className={`vbar ${off(x.day) ? 'off' : ''}`} title={`${offTip(x.day)}${wd(x.day)} ${short(x.day)} · ${x.count} win${x.count === 1 ? '' : 's'} · ${dur(x.min)}`}>
                <span className="vbar-area">
                  <span className="vbar-v small">{x.count && s.wins.length <= 14 ? x.count : ''}</span>
                  <span className="vbar-fill" style={{ height: `calc((100% - 24px) * ${x.count / maxWin})`, background: BLUE }} />
                </span>
                <span className="vbar-x muted">{i % labelEvery === 0 ? (s.days === 7 ? wd(x.day) : short(x.day)) : ''}</span>
              </div>
            ))}
          </div>
        </Card>
      </StatSection>
      <StatSection id="mirror" title="🪞 Mirror">
        {/* 🎯 Moma's estimate vs reality: tasks only (D-819) */}
        <Card
          title="🎯 Moma's estimates vs reality"
          sub="📝 tasks: her guess when you started vs the time in doing"
          table={[['Task', 'Moma said', 'It took'], s.estimates.map((x) => [`📝 ${x.title}`, dur(x.est), dur(x.real)])]}
        >
          {!s.estimates.length ? (
            <Empty>Every task you start from now on keeps Moma's estimate from that moment. Once it's done, it shows here.</Empty>
          ) : (
            <>
              <div className="hero">
                <span className="hero-v">±{s.estimateError}%</span>
                <span className="muted small">
                  typical miss · tasks take {Math.abs(s.estimateBias ?? 0)}% {(s.estimateBias ?? 0) >= 0 ? 'longer' : 'less'} than she thinks
                </span>
              </div>
              <Scatter points={s.estimates} />
            </>
          )}
        </Card>
        {/* ⚖️ crew mirror per week */}
        <Card
          title="⚖️ Who you followed"
          sub="whose top pick you went for, per week"
          table={[['Week of', ...CREW.map((c) => `${c.emoji} ${c.name}`)], s.crew.map((w) => [short(w.week), ...CREW.map((c) => w[c.key])])]}
        >
          {!s.crew.length ? (
            <Empty>Every item you pick (jump, prompt, start) shows up here.</Empty>
          ) : (
            <>
              <div className="legend small">
                {CREW.map((c) => (
                  <span key={c.key}><i style={{ background: c.color }} /> {c.name}</span>
                ))}
              </div>
              {s.crew.map((w) => {
                const total = CREW.reduce((n, c) => n + w[c.key], 0) || 1;
                return (
                  <div key={w.week} className="stack-row">
                    <span className="muted small stack-l">{short(w.week)}</span>
                    <span className="stack">
                      {CREW.map((c) =>
                        w[c.key] ? (
                          <span key={c.key} className="stack-seg" style={{ width: `${(w[c.key] / total) * 100}%`, background: c.color }} title={`${c.emoji} ${c.name}: ${w[c.key]} of ${total} (${Math.round((w[c.key] / total) * 100)}%)`}>
                            {w[c.key] / total >= 0.12 ? `${Math.round((w[c.key] / total) * 100)}%` : ''}
                          </span>
                        ) : null,
                      )}
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </Card>
      </StatSection>
      <StatSection id="bills" title="💰 Bills">
        {/* 🛸 $ on Moma (D-229) */}
        <Card
          title="🛸 Moma's bill"
          sub={`${usd(spent.crew + spent.moma)} · ${spent.runs} runs${spendDays ? ` · ~${usd((spent.crew + spent.moma) / spendDays)} a day` : ''}`}
          table={[['Day', 'Crew', 'Moma', 'Total', 'Runs'], spend.filter((x) => x.runs).map((x) => [`${wd(x.day)} ${short(x.day)}`, usd(x.crew), usd(x.moma), usd(x.crew + x.moma), x.runs])]}
        >
          {!spent.runs ? (
            <Empty>Nothing spent yet. Every run Moma and the crew make is counted here.</Empty>
          ) : (
            <>
              <div className="legend small">
                <span><i style={{ background: BLUE }} /> crew (4 minds)</span>
                <span><i style={{ background: ORANGE }} /> Moma (fights, recaps)</span>
              </div>
              <div className="vbars" style={{ gridTemplateColumns: `repeat(${spend.length}, 1fr)` }}>
                {spend.map((x, i) => (
                  <div key={x.day} className={`vbar ${off(x.day) ? 'off' : ''}`} title={`${offTip(x.day)}${wd(x.day)} ${short(x.day)} · crew ${usd(x.crew)} · Moma ${usd(x.moma)} · ${x.runs} runs`}>
                    <span className="stack">
                      <span className="vbar-fill" style={{ height: `${(x.moma / maxSpend) * 100}%`, background: ORANGE }} />
                      <span className="vbar-fill" style={{ height: `${(x.crew / maxSpend) * 100}%`, background: BLUE }} />
                    </span>
                    <span className="vbar-x muted">{i % labelEvery === 0 ? (s.days === 7 ? wd(x.day) : short(x.day)) : ''}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
        {/* 👽 🪬 our own agents' bills (D-540, D-568) */}
        <AgentBill who="lazer" title="👽 Lazer's bill" empty="Nothing yet. Every message Lazer answers is counted here." spend={spend} days={s.days} labelEvery={labelEvery} />
        <AgentBill who="retrox" title="🪬 Retrox's bill" empty="Nothing yet. Every retro's cost is counted here (each retro also shows its own on the [🪬 Retrox] tab)." spend={spend} days={s.days} labelEvery={labelEvery} />
      </StatSection>
      <StatSection id="care" title="🧘 Care">
        {/* 💟 breaks earned vs taken */}
        <Card
          title="💟 Breaks"
          sub={`earned ${dur(totals.earned)} · taken ${dur(totals.taken)}`}
          table={[['Day', 'Earned', 'Taken'], s.breaks.filter((x) => x.earned || x.taken).map((x) => [`${wd(x.day)} ${short(x.day)}`, dur(x.earned), dur(x.taken)])]}
        >
          <div className="legend small">
            <span><i style={{ background: BLUE }} /> earned</span>
            <span><i style={{ background: ORANGE }} /> taken</span>
          </div>
          <div className="vbars pairs" style={{ gridTemplateColumns: `repeat(${s.breaks.length}, 1fr)` }}>
            {s.breaks.map((x, i) => (
              <div key={x.day} className={`vbar ${off(x.day) ? 'off' : ''}`} title={`${offTip(x.day)}${wd(x.day)} ${short(x.day)} · earned ${dur(x.earned)} · taken ${dur(x.taken)}`}>
                <span className="pair">
                  <span className="vbar-fill" style={{ height: `${(x.earned / maxBreak) * 100}%`, background: BLUE }} />
                  <span className="vbar-fill" style={{ height: `${(x.taken / maxBreak) * 100}%`, background: ORANGE }} />
                </span>
                <span className="vbar-x muted">{i % labelEvery === 0 ? (s.days === 7 ? wd(x.day) : short(x.day)) : ''}</span>
              </div>
            ))}
          </div>
        </Card>
        {/* 💧 🧘 reminders done (D-228) */}
        <Card
          title="💧 Water + 🧘 stretch"
          sub={`💧 ${careTotal.water}× · 🧘 ${careTotal.stretch}×`}
          table={[['Day', '💧 Water', '🧘 Stretch'], care.filter((x) => x.water || x.stretch).map((x) => [`${wd(x.day)} ${short(x.day)}`, x.water, x.stretch])]}
        >
          {!careTotal.water && !careTotal.stretch ? (
            <Empty>Nothing yet. Press [✓ Done] on a 💧 or 🧘 reminder and it counts here.</Empty>
          ) : (
            <>
              <div className="legend small">
                <span><i style={{ background: BLUE }} /> water</span>
                <span><i style={{ background: ORANGE }} /> stretch</span>
              </div>
              <div className="vbars pairs" style={{ gridTemplateColumns: `repeat(${care.length}, 1fr)` }}>
                {care.map((x, i) => (
                  <div key={x.day} className={`vbar ${off(x.day) ? 'off' : ''}`} title={`${offTip(x.day)}${wd(x.day)} ${short(x.day)} · 💧 ${x.water}× · 🧘 ${x.stretch}×`}>
                    <span className="pair">
                      <span className="vbar-fill" style={{ height: `${(x.water / maxCare) * 100}%`, background: BLUE }} />
                      <span className="vbar-fill" style={{ height: `${(x.stretch / maxCare) * 100}%`, background: ORANGE }} />
                    </span>
                    <span className="vbar-x muted">{i % labelEvery === 0 ? (s.days === 7 ? wd(x.day) : short(x.day)) : ''}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
        {/* 🎐 naps you had vs went through: no work in their last 3/4 (D-859, D-863) */}
        <Card
          title="🎐 Nap time"
          sub={`${napTotal.through} of ${napTotal.had} gone through (no work in their last 3/4)`}
          table={[['Day', 'Naps', 'Gone through'], naps.filter((x) => x.had).map((x) => [`${wd(x.day)} ${short(x.day)}`, x.had, x.through])]}
        >
          {!napTotal.had ? (
            <Empty>Nothing yet. Every 🎐 nap time that ends while the app is running counts here.</Empty>
          ) : (
            <>
              <div className="legend small">
                <span><i style={{ background: BLUE }} /> naps</span>
                <span><i style={{ background: ORANGE }} /> gone through</span>
              </div>
              <div className="vbars pairs" style={{ gridTemplateColumns: `repeat(${naps.length}, 1fr)` }}>
                {naps.map((x, i) => (
                  <div key={x.day} className={`vbar ${off(x.day) ? 'off' : ''}`} title={`${offTip(x.day)}${wd(x.day)} ${short(x.day)} · ${x.through} of ${x.had} gone through`}>
                    <span className="pair">
                      <span className="vbar-fill" style={{ height: `${(x.had / maxNap) * 100}%`, background: BLUE }} />
                      <span className="vbar-fill" style={{ height: `${(x.through / maxNap) * 100}%`, background: ORANGE }} />
                    </span>
                    <span className="vbar-x muted">{i % labelEvery === 0 ? (s.days === 7 ? wd(x.day) : short(x.day)) : ''}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
        {s.bedtime && (
          // 🌙 nights still on after that night's bedtime, last 4 weeks (D-409): a mirror, not a score
          <Card title="🌙 Bedtime" sub="the last 4 weeks, after each night's bedtime">
            {s.bedtime.lateNights ? (
              <div className="tiles">
                <div className="tile"><div className="tile-v">{s.bedtime.lateNights}</div><div className="muted small">nights still on</div></div>
                <div className="tile"><div className="tile-v">{dur(s.bedtime.avgMin)}</div><div className="muted small">late, on average</div></div>
                {s.bedtime.latest && <div className="tile"><div className="tile-v">{dur(s.bedtime.latest.min)}</div><div className="muted small">the latest · {wd(s.bedtime.latest.night)} {short(s.bedtime.latest.night)}</div></div>}
              </div>
            ) : (
              <Empty>No late nights in 4 weeks. Suspiciously healthy.</Empty>
            )}
          </Card>
        )}
      </StatSection>
    </main>
  );
}

const usd = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : `${n.toFixed(2)}`);
const dragText = (h: number) => (h < 24 ? `${h} h` : `${Math.round(h / 24)} d`);

/** Estimate (x) vs real time (y), both in minutes; the diagonal = spot on. Above it = took longer. */
function Scatter({ points }: { points: { title: string; est: number; real: number }[] }) {
  const W = 320, H = 200, P = 30;
  const max = Math.max(10, ...points.flatMap((p) => [p.est, p.real]));
  const x = (v: number) => P + (v / max) * (W - P - 8);
  const y = (v: number) => H - P - (v / max) * (H - P - 8);
  return (
    <svg className="scatter" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Moma's estimate versus the real time, per finished task">
      <line x1={x(0)} y1={y(0)} x2={x(max)} y2={y(max)} className="diag" />
      <text x={x(max) - 4} y={y(max) + 14} className="axis-t" textAnchor="end">spot on</text>
      <line x1={P} y1={H - P} x2={W - 8} y2={H - P} className="axis" />
      <line x1={P} y1={8} x2={P} y2={H - P} className="axis" />
      <text x={(W + P) / 2} y={H - 8} className="axis-t" textAnchor="middle">Moma said (min)</text>
      <text x={10} y={(H - P) / 2} className="axis-t" textAnchor="middle" transform={`rotate(-90 10 ${(H - P) / 2})`}>took (min)</text>
      {points.map((p, i) => (
        <circle key={i} cx={x(p.est)} cy={y(p.real)} r={5} fill={BLUE} stroke="var(--bg)" strokeWidth={2} {...{ title: `📝 ${p.title} · Moma said ${dur(p.est)} · took ${dur(p.real)}` }} />
      ))}
    </svg>
  );
}

/** 📊 a foldable group of cards (D-567); open / closed is remembered per section */
function StatSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const key = `vs-stagent.stats.${id}`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) !== 'closed');
  const flip = () => (localStorage.setItem(key, open ? 'closed' : 'open'), setOpen(!open));
  return (
    <section className={`stat-sec ${open ? 'open' : ''}`}>
      <button className="stat-sec-h" onClick={flip} title={open ? 'Fold this section' : 'Open this section'}>
        <span className="muted">{open ? '▾' : '▸'}</span> {title}
      </button>
      {open && <div className="stats-grid">{children}</div>}
    </section>
  );
}

/** 👽 Lazer's / 🪬 Retrox's bill (D-540, D-568): US$ per day from their own runs, the same bars as Moma's */
function AgentBill({ who, title, empty, spend, days, labelEvery }: { who: 'lazer' | 'retrox'; title: string; empty: string; spend: StatsView['spend']; days: number; labelEvery: number }) {
  const val = (x: StatsView['spend'][number]) => x[who] ?? 0;
  const turns = (x: StatsView['spend'][number]) => (who === 'lazer' ? x.lazerTurns : x.retroxTurns) ?? 0;
  const total = spend.reduce((n, x) => n + val(x), 0);
  const n = spend.reduce((k, x) => k + turns(x), 0);
  const active = spend.filter((x) => turns(x)).length;
  const max = Math.max(0.001, ...spend.map(val));
  return (
    <Card
      title={title}
      sub={`${usd(total)} · ${n} answer${n === 1 ? '' : 's'}${active ? ` · ~${usd(total / active)} a day used` : ''}`}
      table={[['Day', 'US$', 'Answers'], spend.filter((x) => turns(x)).map((x) => [`${wd(x.day)} ${short(x.day)}`, usd(val(x)), turns(x)])]}
    >
      {!n ? (
        <Empty>{empty}</Empty>
      ) : (
        <div className="vbars" style={{ gridTemplateColumns: `repeat(${spend.length}, 1fr)` }}>
          {spend.map((x, i) => (
            <div key={x.day} className={`vbar ${off(x.day) ? 'off' : ''}`} title={`${offTip(x.day)}${wd(x.day)} ${short(x.day)} · ${usd(val(x))} · ${turns(x)} answers`}>
              <span className="stack">
                <span className="vbar-fill" style={{ height: `${(val(x) / max) * 100}%`, background: BLUE }} />
              </span>
              <span className="vbar-x muted">{i % labelEvery === 0 ? (days === 7 ? wd(x.day) : short(x.day)) : ''}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
