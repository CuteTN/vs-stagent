// 🧩 Quizzes (Phase 16, wiki/quizzes.md): the card, the popup, and the 📖 Guide → Quiz bank page.
// Your answer is never saved, scored or rewarded (D-323); the only call out is the plain 📣 fact (D-822).
import { useEffect, useMemo, useState } from 'react';
import { lazerPrefill, NeuSelect, post } from './bits.tsx';
import { FEATURES } from '../shared/features.ts';
import { QUIZZES, rememberStatus, TOPICS, VERIFIED, type Quiz } from './quizzes/index.ts';
import { go, href } from './router.ts';
import { NavLink } from './NavLink.tsx';
import { emit } from './events.ts';

function shuffled<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** a random verified quiz, never the one you just had */
export function randomQuiz(not?: string): Quiz | undefined {
  const pool = VERIFIED.length > 1 ? VERIFIED.filter((q) => q.id !== not) : VERIFIED;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Opens the 🧩 popup anywhere: a quiz id, or a random verified one */
export const openQuiz = (id?: string) => window.dispatchEvent(new CustomEvent('stagent:quiz', { detail: id }));

export function TopicChips({ tags }: { tags: Quiz['tags'] }) {
  return (
    <span className="quiz-tags">
      {tags.map((t) => (
        <span key={t} className="quiz-tag">
          {TOPICS[t]}
        </span>
      ))}
    </span>
  );
}

/** 🚩 dev only (shared/features.ts): a verifier comment + verify / unverify right here; the server writes both into
 *  web/quizzes/*.ts, this page updates its own copy so breaks, the Pond and the bank follow at once (the file is what the
 *  next build picks up). The comment rides along with the flip only: deliberately no separate save. */
function VerifyBox({ quiz, onChange }: { quiz: Quiz; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [comment, setComment] = useState(quiz.verifierComment ?? '');
  const on = quiz.status === 'verified';
  const flip = async () => {
    setBusy(true);
    const r = await post('/api/dev/quiz', { id: quiz.id, status: on ? 'unverified' : 'verified', comment });
    setBusy(false);
    if (!r.ok) return setErr(r.error ?? 'failed');
    setErr('');
    quiz.status = on ? 'unverified' : 'verified';
    if (r.guideHash) quiz.guideHash = r.guideHash;
    quiz.verifierComment = comment.trim() || undefined; // trimmed, as the file has it
    rememberStatus(quiz); // shows until the next build has it
    const i = VERIFIED.indexOf(quiz);
    if (on && i >= 0) VERIFIED.splice(i, 1);
    if (!on && i < 0) VERIFIED.push(quiz);
    window.dispatchEvent(new CustomEvent('stagent:quiz-status'));
    onChange();
  };
  return (
    <div className="quiz-dev">
      <textarea
        className="quiz-dev-note"
        rows={2}
        placeholder="🚩 Verifier comment: what's off, how to improve it (for the next AI session)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      <div className="quiz-dev-row">
        <button className="btn small" disabled={busy} title="Development: writes the status and the comment into the quiz's source file" onClick={flip}>
          {on ? '↩ Unverify' : '✔ Verify'}
        </button>
        <span className="muted small">The comment is saved only when you click [✔ Verify] / [↩ Unverify]. Already verified? [↩ Unverify], then [✔ Verify] again.</span>
        {err && <span className="quiz-unverified">{err}</span>}
      </div>
    </div>
  );
}

/** One question: pick → ✅ / ❌ + the fact. `onNext` shows [Next ▸] once answered. */
export function QuizCard({ quiz, onNext, onLeave }: { quiz: Quiz; onNext?: () => void; onLeave?: () => void }) {
  const order = useMemo(() => shuffled(quiz.choices.map((_, i) => i)), [quiz]); // answers shuffle every time 🟡 D-325
  const [picked, setPicked] = useState<number>();
  const [, redraw] = useState(0);
  useEffect(() => setPicked(undefined), [quiz]);
  const done = picked !== undefined;
  const right = picked === quiz.answer;
  return (
    <div className="quiz-card">
      {quiz.status !== 'verified' && <span className="quiz-unverified">⚠️ not verified yet</span>}
      <p className="quiz-q">{quiz.q}</p>
      <div className="quiz-choices">
        {order.map((i) => (
          <button
            key={i}
            className={`quiz-choice ${done && i === quiz.answer ? 'right' : ''} ${done && i === picked && !right ? 'wrong' : ''}`}
            disabled={done}
            onClick={() => (setPicked(i), emit({ type: 'quiz:answered', id: quiz.id, right: i === quiz.answer }))}
          >
            {quiz.choices[i]}
          </button>
        ))}
      </div>
      {/* topics show with the fact, not before: a tag like 😴 sleep can hint at the answer */}
      {done && <TopicChips tags={quiz.tags} />}
      {done && (
        <div className="quiz-fact">
          <b>{right ? '✅ Right!' : '❌ Not quite.'}</b> {quiz.explain}
          {quiz.source && (
            <a className="quiz-source" href={quiz.source} target="_blank" rel="noreferrer">
              📚 source
            </a>
          )}
        </div>
      )}
      {FEATURES.verifyQuiz && <VerifyBox key={quiz.id} quiz={quiz} onChange={() => redraw((n) => n + 1)} />}
      <div className="quiz-foot">
        {done &&
          (quiz.guide ? (
            <NavLink className="btn small" href={href('guide', quiz.guide)} onGo={() => (onLeave?.(), go('guide', quiz.guide))}>
              📖 In the Guide
            </NavLink>
          ) : (
            // only the question, never the answer (D-371)
            <button className="btn small" onClick={() => (onLeave?.(), lazerPrefill(`${quiz.q} `), emit({ type: 'quiz:learn', id: quiz.id }))}>
              👽 Learn more with Lazer
            </button>
          ))}
        {done && onNext && (
          <button className="btn small next" onClick={onNext}>
            Next ▸
          </button>
        )}
      </div>
    </div>
  );
}

/** The popup: opened by openQuiz() from the 💭 Pond or the bank page. Esc or ✕ closes. */
export function QuizPopup() {
  const [quiz, setQuiz] = useState<Quiz>();
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<string | undefined>).detail;
      setQuiz(id ? QUIZZES.find((q) => q.id === id) : randomQuiz());
    };
    window.addEventListener('stagent:quiz', on);
    return () => window.removeEventListener('stagent:quiz', on);
  }, []);
  useEffect(() => {
    if (!quiz) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setQuiz(undefined));
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [quiz]);
  if (!quiz) return null;
  const close = () => setQuiz(undefined);
  return (
    <div className="quiz-wrap" onClick={close}>
      <div className="quiz-pop" onClick={(e) => e.stopPropagation()}>
        <div className="quiz-pop-head">
          <span>🧩 Quiz</span>
          <button className="quiz-x" title="Close (Esc)" onClick={close}>
            ✕
          </button>
        </div>
        <QuizCard quiz={quiz} onLeave={close} onNext={quiz.status === 'verified' && VERIFIED.length > 1 ? () => setQuiz(randomQuiz(quiz.id)) : undefined} />
      </div>
    </div>
  );
}

const PAGE = 10;

type Show = 'all' | 'verified' | 'unverified' | 'stale' | 'comment';
const SHOW: [Show, string][] = [
  ['all', 'All questions'],
  ['verified', '✅ Verified'],
  ['unverified', '⚠️ Not verified yet'],
  ['stale', '⚠️ Out of date'],
  ...(FEATURES.verifyQuiz ? [['comment', '🚩 With a verifier comment'] as [Show, string]] : []),
];

/** 📖 Guide → 🧩 Quiz bank (D-368, D-446): every question, unverified ones marked; click one → the popup */
export function QuizBankPage() {
  const [topics, setTopics] = useState<Quiz['tags']>([]);
  const [show, setShow] = useState<Show>('all');
  const [statuses, setStatuses] = useState(0); // a quiz verified from its popup (dev): redraw the list
  useEffect(() => {
    const on = () => setStatuses((n) => n + 1);
    window.addEventListener('stagent:quiz-status', on);
    return () => window.removeEventListener('stagent:quiz-status', on);
  }, []);
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);
  const list = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return QUIZZES.filter((q) => {
      if (show === 'comment' ? !q.verifierComment : show !== 'all' && q.status !== show) return false;
      if (topics.length && !topics.some((t) => q.tags.includes(t))) return false;
      const hay = [q.q, ...q.choices, q.explain, ...q.tags, ...q.tags.map((t) => TOPICS[t])].join(' ').toLowerCase(); // search matches tags too (D-446)
      return words.every((w) => hay.includes(w));
    });
  }, [topics, show, text, statuses]);
  useEffect(() => setPage(0), [topics, show, text]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const toggle = (t: Quiz['tags'][number]) => setTopics((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]));
  return (
    <main className="guide quiz-bank">
      <h1>🧩 Quiz bank</h1>
      <p className="muted">
        Small questions for fun and learning. Nothing is scored: a right answer only counts toward a 🏅 badge. Breaks and the 🐠 Pond only ask the ✅ verified ones. <NavLink className="link" href={href('guide')}>← back to the Guide</NavLink>
      </p>
      <div className="quiz-filters">
        <input className="search" placeholder="🔍 search questions and topics" value={text} onChange={(e) => setText(e.target.value)} />
        <NeuSelect value={show} options={SHOW} onChange={(v) => (v !== show && emit({ type: 'quizbank:filter', show: v }), setShow(v))} title="Which questions to list" />
      </div>
      <div className="quiz-topic-filter">
        {(Object.keys(TOPICS) as Quiz['tags']).map((t) => (
          <button key={t} className={`quiz-tag ${topics.includes(t) ? 'on' : ''}`} onClick={() => toggle(t)}>
            {TOPICS[t]}
          </button>
        ))}
      </div>
      <p className="muted small">
        {list.length} of {QUIZZES.length} questions · {VERIFIED.length} verified
      </p>
      <div className="quiz-list">
        {list.slice(page * PAGE, page * PAGE + PAGE).map((q) => (
          <button key={q.id} className="quiz-row guide-sec" onClick={() => openQuiz(q.id)}>
            <span className="quiz-row-q">{q.q}</span>
            <span className="quiz-row-meta">
              <TopicChips tags={q.tags} />
              {q.status === 'verified' ? <span className="quiz-ok">✅ verified</span> : <span className="quiz-unverified">{q.status === 'stale' ? '⚠️ out of date' : '⚠️ not verified yet'}</span>}
            </span>
          </button>
        ))}
        {!list.length && <p className="muted">Nothing matches. Even the quiz bank has limits.</p>}
      </div>
      {pages > 1 && (
        <div className="quiz-pages">
          <button className="btn small pager" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            ◂ Prev
          </button>
          <span className="muted small">
            {page + 1} / {pages}
          </span>
          <button className="btn small pager" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>
            Next ▸
          </button>
        </div>
      )}
    </main>
  );
}
