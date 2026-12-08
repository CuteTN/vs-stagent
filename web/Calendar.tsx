import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { isWorkDay } from '../shared/settings.ts';
import type { Snapshot, TaskView, Win } from '../shared/types.ts';
import { getJson, hhmm, post } from './bits.tsx';
import { NavLink } from './NavLink.tsx';
import { go, href, itemHref } from './router.ts';
import { emit } from './events.ts';

// 📅 Calendar tab (wiki/ui.md, D-389, D-427, D-457): a month grid, today marked, tiny icons per day; click a day → its list.
// ⛱️ days off live here (not ⚙). It follows the 🕶️ lens: the page only gets visible items; hidden ones arrive as bare
// dates and show as "(Hidden item 🙈)" (D-469).

const key = (d: Date) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD, local
const at = (k: string) => new Date(`${k}T12:00`);
const longDay = (k: string) => at(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const HIDDEN = '(Hidden item 🙈)';

type DayInfo = { dues: TaskView[]; blocks: { t: TaskView; at: number; title: string }[]; hiddenDues: number; hiddenBlocks: number; wins: Win[] };

export function CalendarTab({ snap, day, onPick }: { snap: Snapshot; day?: string; onPick: (id: string) => void }) {
  const today = key(new Date());
  const sel = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
  const [month, setMonth] = useState(() => (sel ?? today).slice(0, 7)); // YYYY-MM on screen
  const [range, setRange] = useState<string | undefined>(); // shift-click: the far end of a range from `sel`
  const [wins, setWins] = useState<Win[]>([]);
  const winCount = snap.coach?.wins.length ?? 0;
  useEffect(() => {
    getJson('/api/pond').then((r) => setWins(r.wins ?? [])); // masked for hidden items already (D-246)
  }, [winCount]);
  const off = useMemo(() => new Set(snap.daysOff ?? []), [snap.daysOff]);

  // everything that lands on a day, keyed YYYY-MM-DD
  const byDay = useMemo(() => {
    const m = new Map<string, DayInfo>();
    const get = (k: string) => m.get(k) ?? (m.set(k, { dues: [], blocks: [], hiddenDues: 0, hiddenBlocks: 0, wins: [] }), m.get(k)!);
    for (const t of snap.tasks) {
      if (t.archived) continue;
      if (t.due && t.state !== 'done') get(key(new Date(t.due))).dues.push(t);
      for (const s of t.subtasks) if (!s.done && s.blocker?.kind === 'time') get(key(new Date(s.blocker.at))).blocks.push({ t, at: s.blocker.at, title: s.title });
    }
    for (const d of snap.hiddenDates?.due ?? []) get(key(new Date(d))).hiddenDues++;
    for (const d of snap.hiddenDates?.block ?? []) get(key(new Date(d))).hiddenBlocks++;
    for (const w of wins) get(key(new Date(w.at))).wins.push(w);
    return m;
  }, [snap.tasks, snap.hiddenDates, wins]);

  // Monday-first grid, whole weeks
  const first = at(`${month}-01`);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const cells: string[] = [];
  for (const d = new Date(start); cells.length < 42; d.setDate(d.getDate() + 1)) {
    cells.push(key(d));
    if (cells.length % 7 === 0 && d.getMonth() !== first.getMonth() && d > first) break;
  }
  const shift = (n: number) => {
    const d = at(`${month}-01`);
    d.setMonth(d.getMonth() + n);
    setMonth(key(d).slice(0, 7));
    const now = new Date();
    emit({ type: 'calendar:month', offset: (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth() });
  };
  const pickDay = (k: string, e: MouseEvent<HTMLAnchorElement>) => {
    if (e.shiftKey && sel && k !== sel) return setRange(k); // ⛱️ ranges in one go (D-300)
    setRange(undefined);
    go('calendar', k, { replace: true });
  };

  return (
    <main className="calendar-tab" data-tour="calendar">
      <div className="cal-head">
        <b>📅 {first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
        <span className="cal-nav">
          <button className="btn" title="Previous month" onClick={() => shift(-1)}>
            ◀
          </button>
          <NavLink className="btn" title="This month" href={href('calendar', today)} onGo={() => (month !== today.slice(0, 7) && emit({ type: 'calendar:month', offset: 0 }), setMonth(today.slice(0, 7)), go('calendar', today, { replace: true }))}>
            Today
          </NavLink>
          <button className="btn" title="Next month" onClick={() => shift(1)}>
            ▶
          </button>
        </span>
      </div>
      <div className="cal-grid">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((w) => (
          <div key={w} className="cal-wd">
            {w}
          </div>
        ))}
        {cells.map((k) => {
          const i = byDay.get(k);
          const inRange = sel && range && k >= (sel < range ? sel : range) && k <= (sel < range ? range : sel);
          const winIcons = i?.wins.map((w) => (w.coin ? '🪙' : w.creature ?? (w.kind === 'task' ? '🐟' : w.emoji))).join(' ');
          return (
            <NavLink
              key={k}
              href={href('calendar', k)}
              shiftIsOurs
              className={`cal-day ${k.slice(0, 7) !== month ? 'other' : ''} ${k === today ? 'today' : ''} ${k === sel ? 'sel' : ''} ${inRange ? 'range' : ''} ${off.has(k) ? 'off' : ''} ${isWorkDay(at(k)) ? '' : 'weekend'}`}
              onGo={(e) => pickDay(k, e)}
            >
              <span className="cal-num">{+k.slice(8)}</span>
              {/* icons only, no text (D-457) */}
              <span className="cal-icons">
                {off.has(k) && <span title="Day off">⛱️</span>}
                {!!(i?.dues.length || i?.hiddenDues) && <span title={`${(i?.dues.length ?? 0) + (i?.hiddenDues ?? 0)} due`}>⏰</span>}
                {!!(i?.blocks.length || i?.hiddenBlocks) && <span title="A blocker clears">🚧</span>}
                {/* hover 🏆 = just the animals won that day, no task names (D-427) */}
                {!!i?.wins.length && <span title={winIcons}>🏆</span>}
              </span>
            </NavLink>
          );
        })}
      </div>
      {sel && <DayList k={sel} range={range} info={byDay.get(sel)} off={off} today={today} onPick={onPick} onClearRange={() => setRange(undefined)} />}
    </main>
  );
}

/** The chosen day: ⛱️ on / off, then what's due, what clears, what you won. A shift-click range: one ⛱️ button for all. */
function DayList({ k, range, info, off, today, onPick, onClearRange }: { k: string; range?: string; info?: DayInfo; off: Set<string>; today: string; onPick: (id: string) => void; onClearRange: () => void }) {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const grace = key(y); // yesterday = the 1-day grace (D-390)
  const toast = (text: string) => window.dispatchEvent(new CustomEvent('stagent:toast', { detail: text }));
  const set = async (days: string[], on: boolean) => {
    const r = await post('/api/daysoff', { op: on ? 'add' : 'remove', days });
    if (r.error) return toast(`⛱️ ${r.error}`);
    if (on && r.due) toast(`⛱️ Heads up: ${r.due} ${r.due === 1 ? 'thing is' : 'things are'} due on ${days.length > 1 ? 'those days' : 'that day'}. The dates stay as they are.`); // D-392
  };
  if (range) {
    // only your work days, from yesterday on (D-300, D-390)
    const [a, b] = k < range ? [k, range] : [range, k];
    const days: string[] = [];
    for (const d = at(a); key(d) <= b; d.setDate(d.getDate() + 1)) if (isWorkDay(d) && key(d) >= grace) days.push(key(d));
    const allOff = days.length && days.every((d) => off.has(d));
    return (
      <section className="cal-list">
        <h2>
          {longDay(a)} → {longDay(b)}
        </h2>
        <div className="cal-actions">
          <button className="btn" disabled={!days.length} onClick={() => (set(days, !allOff), onClearRange())}>
            {allOff ? `Not days off any more (${days.length})` : `⛱️ ${days.length} work day${days.length === 1 ? '' : 's'} off`}
          </button>
          <span className="muted small">Shift+click picks a range. Only your work days, from yesterday on.</span>
        </div>
      </section>
    );
  }
  const canEdit = k >= grace;
  const isOff = off.has(k);
  return (
    <section className="cal-list">
      <h2>
        {longDay(k)}
        {k === today ? ' · today' : ''}
      </h2>
      <div className="cal-actions">
        <button className="btn" disabled={!canEdit} title={canEdit ? 'A whole day off: Moma plans around it, and your streak doesn’t break' : 'Only yesterday or later'} onClick={() => set([k], !isOff)}>
          {isOff ? '↩ Not a day off' : '⛱️ Day off'}
        </button>
        <span className="muted small">Shift+click another day for a range.</span>
      </div>
      {!info || (!info.dues.length && !info.hiddenDues && !info.blocks.length && !info.hiddenBlocks && !info.wins.length) ? (
        <div className="muted">Nothing on this day.</div>
      ) : (
        <ul className="cal-items">
          {info.dues.map((t) => (
            <li key={`d${t.id}`}>
              <NavLink className="link" href={itemHref(t)} onGo={() => onPick(t.id)}>
                ⏰ {hhmm(t.due!)} · {t.title}
              </NavLink>
              {isOff && <span className="warn-text"> ⚠️ due on your day off</span>}
            </li>
          ))}
          {Array.from({ length: info.hiddenDues }, (_, i) => (
            <li key={`hd${i}`} className="hidden-item">
              ⏰ {HIDDEN}
            </li>
          ))}
          {info.blocks.map((b, i) => (
            <li key={`b${i}`}>
              <NavLink className="link" href={itemHref(b.t)} onGo={() => onPick(b.t.id)}>
                🚧 {hhmm(b.at)} · {b.t.title} can start
              </NavLink>
            </li>
          ))}
          {Array.from({ length: info.hiddenBlocks }, (_, i) => (
            <li key={`hb${i}`} className="hidden-item">
              🚧 {HIDDEN}
            </li>
          ))}
          {!!info.wins.length && <li className="cal-wins" title="What moved into your 🐠 Pond that day">🏆 {info.wins.map((w) => (w.coin ? '🪙' : w.creature ?? (w.kind === 'task' ? '🐟' : w.emoji))).join(' ')}</li>}
        </ul>
      )}
    </section>
  );
}
