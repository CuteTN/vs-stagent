import { useEffect, useRef, useState } from 'react';
import { live } from '../shared/settings.ts';
import type { CoachView, SessionView, Snapshot } from '../shared/types.ts';
import { confirmThen, dur, post, Title } from './bits.tsx';
import { QuizCard, randomQuiz } from './Quiz.tsx';
import { VERIFIED, type Quiz } from './quizzes/index.ts';
import { SuggestionCard } from './Tasks.tsx';
import { NavLink } from './NavLink.tsx';
import { href, itemHref } from './router.ts';

// Phase 7 coach (wiki/coach.md → build spec, D-151…D-158). Never forced, never nagged.

const short = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}m` : ''}`);

/** 🏆 Today's wins: one thin strip, hidden at 0 (D-152). */
export function WinsStrip({ coach }: { coach: CoachView }) {
  if (!coach.wins.length) return null;
  const total = coach.wins.reduce((n, w) => n + w.focusMin, 0);
  return (
    <div className="wins-strip" data-tour="wins">
      <div className="wins-line">
        <b>
          🏆 {coach.wins.length} win{coach.wins.length > 1 ? 's' : ''} · {short(total)}
        </b>
        <span className="muted"> — </span>
        {coach.wins.map((w, i) => (
          <span key={w.id + w.at} className="win" title={`${w.title} · ${new Date(w.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`}>
            {i > 0 && <span className="muted"> · </span>}
            {w.emoji} <Title text={w.title} /> <span className="muted">{short(w.focusMin)}</span>
          </span>
        ))}
      </div>
      {coach.winsLine && <div className="wins-moma">🛸 {coach.winsLine}</div>}
    </div>
  );
}

/** The live meter: the server's minutes + the time since that snapshot while something is open. */
function meterNow(coach: CoachView, generatedAt: number, now: number): number {
  return coach.meterMin + (coach.meterRunning ? Math.max(0, Math.floor((now - generatedAt) / 60_000)) : 0);
}

/** 💟 on the NOW card: what finishing it would earn — grows as you work (D-156). Hidden below 5 min. */
export function NowTicket({ coach, generatedAt, now }: { coach: CoachView; generatedAt: number; now: number }) {
  const worked = meterNow(coach, generatedAt, now);
  const t = Math.min(live.ticketMax, Math.floor(worked / live.breakRatio)); // ⚙ D-206
  if (coach.brk) return null;
  if (t < 5)
    return (
      <span className="now-ticket warming" title={`The break you'd earn by finishing something. It starts at ${5 * live.breakRatio} min of work since your last break (work ÷ ${live.breakRatio}, max ${live.ticketMax} min).`}>
        💟 {worked} min worked · ticket at {5 * live.breakRatio}
      </span>
    );
  return (
    <span className="now-ticket" title="Finish something ([✓ Done], or archive a session as done) → this break goes to your bank. Size = the time you worked since your last break ÷ your break ratio in [⚙ → 💟 Breaks].">
      💟 finish → {t} min break
    </span>
  );
}

const TAKE = (bank: number) => [...new Set([5, 10, 20].filter((m) => m < bank).concat(bank))];

/** 💟 bank chip in the header: Take → 5 · 10 · 20 · all (D-157). */
export function BankChip({ coach }: { coach: CoachView }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!coach.bank || coach.brk) return null;
  return (
    <span className="bank" ref={box} data-tour="bank">
      <button className="bank-chip" title={`Break minutes you earned today (max ${live.bankMax}, gone at midnight). Click to take some.`} onClick={() => setOpen((o) => !o)}>
        <span className="glyph">💟</span> {coach.bank}
        <span className="fit-3"> min</span>
      </button>
      <span className={`bank-menu ${open ? 'open' : ''}`}>
        <span className="muted small">Take a break:</span>
        {TAKE(coach.bank).map((m) => (
          <button key={m} className="btn" onClick={() => (setOpen(false), post('/api/coach/take', { min: m }))}>
            {m === coach.bank ? `all ${m}` : m} min
          </button>
        ))}
      </span>
    </span>
  );
}

/** 🏆 a win: who moved into the 🐠 pond + the 💟 ticket if one was printed ([Take it] [Later]). Never nags, fades on its own. */
export function TicketToast({ coach }: { coach: CoachView }) {
  const t = coach.lastTicket;
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => post('/api/coach/ticket-seen', {}), 15_000);
    return () => clearTimeout(h);
  }, [t?.at]);
  if (!t || coach.brk) return null;
  const moved = t.coin ? <>🪙 +1 coin: a <span className="dark-emoji">🎮</span> game wins its animal</> : t.creature ? `${t.creature} moved into your 🐠 pond` : '';
  // archived in VSCode → we guessed "done": one click says otherwise
  const notDone = t.undoId && (
    <button title="Archived in VSCode, but not finished: no win, no creature, no ticket" onClick={() => post('/api/coach/not-a-win', { id: t.undoId })}>
      Not done
    </button>
  );
  if (!t.min)
    return (
      <div className="toast ticket ok">
        <span>
          🏆 “<Title text={t.title} />” done · {moved}
        </span>
        <button onClick={() => post('/api/coach/ticket-seen', {})}>Nice</button>
        {notDone}
      </div>
    );
  return (
    <div className="toast ticket ok">
      <span>
        💟 <b>+{t.min} min</b> for “<Title text={t.title} />” · {t.bank} min banked{moved && <span className="muted"> · {moved}</span>}
      </span>
      <button onClick={() => post('/api/coach/take', { min: t.min })}>Take it</button>
      <button onClick={() => post('/api/coach/ticket-seen', {})}>Later</button>
      {notDone}
    </div>
  );
}

/** mm:ss left of the running break, ticking every second */
function useBreakLeft(b: CoachView['brk'], now: number): string {
  const [tick, setTick] = useState(Date.now());
  useEffect(() => {
    if (!b) return;
    const h = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(h);
  }, [b?.start]);
  const left = b ? Math.max(0, b.until - Math.max(now, tick)) : 0;
  return `${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}`;
}

/**
 * 🧘 the free-roaming break (D-372, D-373): no lock, you stay where you are (D-658) and the 💟 ticket floats in the
 * stack: 🧩 a quiz (one at a time, D-366, closable), 🐠 the Pond, 🚑 end it, ▾ shrink it to a chip like ⛱️ Day off.
 */
export function BreakTicket({ coach, now }: { coach: CoachView; now: number }) {
  const b = coach.brk;
  const left = useBreakLeft(b, now);
  const [quiz, setQuiz] = useState<Quiz>();
  const [small, setSmall] = useState(false);
  useEffect(() => (setQuiz(undefined), setSmall(false)), [b?.start]);
  if (!b) return null;
  if (small)
    return (
      <div className="dayoff-chip break-chip" title="Your break: open the ticket for a quiz, the Pond or to end it">
        💟 <span className="break-time">{left}</span>
        <button className="btn" title="Open the break ticket" onClick={() => setSmall(false)}>
          ▴
        </button>
      </div>
    );
  return (
    <div className="toast break-ticket">
      <div className="break-ticket-head">
        <span>
          💟 <b>Break</b> · {b.min} min
        </span>
        <span className="break-head-right">
          <span className="break-time">{left}</span>
          <button className="btn break-min" title="Shrink to a small chip" onClick={() => setSmall(true)}>
            ▾
          </button>
        </span>
      </div>
      {!quiz && <div className="muted small">Claude keeps working. Moma keeps an eye out. You don't.</div>} {/* hidden during a quiz: it read like part of the question */}
      {quiz && <QuizCard quiz={quiz} onNext={VERIFIED.length > 1 ? () => setQuiz(randomQuiz(quiz.id)) : undefined} onLeave={() => setQuiz(undefined)} />}
      <div className="break-ticket-btns">
        {VERIFIED.length > 0 &&
          (quiz ? (
            <button className="btn small" onClick={() => setQuiz(undefined)}>
              ✕ Close quiz
            </button>
          ) : (
            <button className="btn small" onClick={() => setQuiz(randomQuiz())}>
              🧩 Quiz
            </button>
          ))}
        {/* always there, also on the Pond: a button that comes and goes makes the ticket jump */}
        <NavLink className="btn small" href={href('pond')}>
          🐠 Pond
        </NavLink>
        <button className="btn small" onClick={() => confirmThen('End the break now? The minutes you didn’t use go back to your bank.', () => post('/api/coach/end', {}))}>
          🚑 End break
        </button>
      </div>
    </div>
  );
}

const DEVIL_LINES = [
  'The Queue is closed. Nothing here needs you for the next few minutes. Really.',
  'You came here on a break. Bold. Go look at the fish.',
  'Work will still be here. That’s the problem with work.',
  'This page is empty on purpose. So is your break, ideally.',
  'Claude is working. You are not. That’s the deal.',
];

/** 👿 the Queue during a break (D-374): blank on purpose, care cards only (D-564), and the emergency exit */
export function BreakQueue({ snap }: { snap: Snapshot }) {
  const line = useRef(DEVIL_LINES[Math.floor(Math.random() * DEVIL_LINES.length)]).current;
  const care = snap.suggestions.filter((s) => s.care);
  return (
    <main className="queue break-queue">
      <div className="break-devil">👿</div>
      <p className="break-line">{line}</p>
      {care.length > 0 && (
        <section className="suggestions">
          {care.map((s) => (
            <SuggestionCard key={s.id} s={s} />
          ))}
        </section>
      )}
      <button className="btn danger-btn break-sos" onClick={() => post('/api/coach/end', {})}>
        🚑 Emergency! End break early!
      </button>
    </main>
  );
}

/** After a break: what finished, what needs you (D-154). */
export function AwayCard({ snap, onPick }: { snap: Snapshot; onPick: (id: string) => void }) {
  const a = snap.coach.away;
  if (!a || snap.coach.brk) return null;
  const inside = (t?: number) => !!t && t >= a.from && t <= a.to;
  const finished = snap.sessions.filter((s) => s.state === 'done' && inside(s.stateSince));
  const wins = snap.coach.wins.filter((w) => inside(w.at));
  const needs = snap.sessions.filter((s) => s.state === 'needs-you' && !s.archived);
  const name = (s: SessionView) => `${s.animal.emoji} ${s.animal.name} · ${s.title || s.folder}`;
  const mins = Math.max(1, Math.round((a.to - a.from) / 60_000));
  return (
    <div className="notice away-card">
      <span className="notice-icon">🧘</span>
      <div className="away-body">
        <b>While you were away ({dur(mins)})</b>
        {!finished.length && !wins.length && !needs.length && <div className="small muted">Nothing happened. The backlog didn't miss you either.</div>}
        {(finished.length > 0 || wins.length > 0) && (
          <div className="small">
            ✅ Finished:{' '}
            {[...finished.map((s) => ({ id: s.id, label: name(s), to: itemHref(s) })), ...wins.map((w) => ({ id: w.id, label: `${w.emoji} ${w.title}`, to: itemHref(w) }))].map((x, i) => (
              <span key={x.id}>
                {i > 0 && ' · '}
                <NavLink className="link-btn" href={x.to} onGo={() => onPick(x.id)}>
                  {x.label}
                </NavLink>
              </span>
            ))}
          </div>
        )}
        {needs.length > 0 && (
          <div className="small">
            🔴 Needs you:{' '}
            {needs.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ' · '}
                <NavLink className="link-btn" href={itemHref(s)} onGo={() => onPick(s.id)}>
                  {name(s)}
                </NavLink>
              </span>
            ))}
          </div>
        )}
      </div>
      <button className="btn" onClick={() => post('/api/coach/away-seen', {})}>
        Got it
      </button>
    </div>
  );
}

// ---- 🔔 forgotten-click alarm (D-158) ----------------------------------------------------------------------
const ALARM_KEY = 'stagent:alarmAt'; // shared by every open tab → max once per ⚙ alarmEveryMin overall
const LINES = [
  (e: string, n: string, m: number) => `${e} ${n} has waited ${m} min for one click. One. Click.`,
  (e: string, n: string, m: number) => `${e} ${n}: ${m} min on hold. Your call is important to it.`,
  (e: string, n: string, m: number) => `${e} ${n}, ${m} min without you. It started drafting your eulogy.`,
  (e: string, n: string, m: number) => `${e} ${n} has waited ${m} min. Glaciers have shipped faster.`,
];

/** A session `needs-you` > ⚙ alarmAfterMin while this page isn't focused → one silent browser notification. */
export function useAlarm(snap: Snapshot | null, onPick: (id: string) => void): void {
  const latest = useRef({ snap, onPick });
  latest.current = { snap, onPick };
  useEffect(() => {
    const check = () => {
      const { snap: s, onPick: pick } = latest.current;
      if (!s || !('Notification' in window) || Notification.permission !== 'granted' || document.hasFocus()) return;
      const now = Date.now();
      if (now - Number(localStorage.getItem(ALARM_KEY) ?? 0) < live.alarmEveryMin * 60_000) return;
      const w = s.sessions
        .filter((x) => x.state === 'needs-you' && !x.archived && x.stateSince && now - x.stateSince > live.alarmAfterMin * 60_000)
        .sort((a, b) => a.stateSince! - b.stateSince!)[0];
      if (!w) return;
      localStorage.setItem(ALARM_KEY, String(now));
      const min = Math.round((now - w.stateSince!) / 60_000);
      const line = LINES[Math.floor(now / 60_000) % LINES.length](w.animal.emoji, w.animal.name, min);
      const n = new Notification(line, { body: w.needsYou ?? w.title ?? w.folder, silent: true, tag: 'stagent-alarm' });
      n.onclick = () => (window.focus(), pick(w.id), n.close());
    };
    check();
    const h = setInterval(check, 30_000);
    return () => clearInterval(h);
  }, []);
}

/** Browsers only ask after a click: a one-time button, gone once allowed (or blocked). */
export function AlarmButton() {
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission);
  if (perm !== 'default') return null;
  return (
    <button className="alarm-btn" title={`One silent notification when something has waited on you > ${live.alarmAfterMin} min and you're in another window. Repeats after ${live.alarmEveryMin} min at the earliest.`} onClick={() => Notification.requestPermission().then(setPerm)}>
      <span className="glyph">🔔</span> Allow alarm
    </button>
  );
}
