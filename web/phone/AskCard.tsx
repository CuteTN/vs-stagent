import { useState } from 'react';
import type { AskQuestion } from '../../shared/types.ts';
import { post } from './api.ts';

// 📱 🔐 What Claude waits for (Phase 30c, D-1124, D-1125): a permission (the whole command or file change, [Allow] asks once
// more, [Deny] doesn't) or a multiple-choice question. The dialog on the PC stays open: whoever answers first wins.

export interface Ask {
  id: string;
  tool: string;
  folder: string;
  fields: { name: string; text: string }[];
  tooLong?: boolean;
  questions?: AskQuestion[];
}
interface Props {
  who: string; // Claude, or 👽 Lazer (30d)
  route: string;
  target: object; // whose question: a session's id
  ask: Ask;
  say: (text: string, bad?: boolean) => void;
  onStatus: (status: number) => boolean;
}

function useDecide({ route, target, ask, say, onStatus }: Props) {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const decide = async (decision: 'allow' | 'deny', answers?: Record<string, string>) => {
    setBusy(true);
    try {
      const r = await post(route, { ...target, ask: ask.id, decision, ...(answers ? { answers } : {}) });
      if (onStatus(r.status)) return;
      if (r.body.ok) setOver(true); // the card goes with the next view; no second tap meanwhile
      say(r.body.message ?? 'That didn’t work.', !r.body.ok);
    } catch {
      say('Can’t reach your PC. Try again.', true);
    } finally {
      setBusy(false);
    }
  };
  return { decide, off: busy || over };
}

/** red / green for an edit, like a diff; everything else as it is */
const toneOf = (name: string) => (name === 'old_string' ? 'out' : name === 'new_string' ? 'in' : '');

export function PermissionCard(props: Props) {
  const { ask } = props;
  const [sure, setSure] = useState(false);
  const { decide, off } = useDecide(props);
  return (
    <section className="card ask">
      <h2>🔐 {props.who} wants to use {ask.tool}</h2>
      {ask.fields.map((field) => (
        <div key={field.name} className="ask-field">
          <div className="muted small">{field.name}</div>
          <pre className={toneOf(field.name)}>{field.text}</pre>
        </div>
      ))}
      {ask.folder && <p className="muted small">in {ask.folder}</p>}
      {ask.tooLong && <p className="hint">It’s too long to show here, so you can only allow it on the PC.</p>}
      {sure ? (
        <div className="ask-buttons">
          <button className="pill" disabled={off} onClick={() => setSure(false)}>
            Back
          </button>
          <button className="pill yes" disabled={off} onClick={() => decide('allow')}>
            Yes, allow it
          </button>
        </div>
      ) : (
        <div className="ask-buttons">
          <button className="pill" disabled={off} onClick={() => decide('deny')}>
            Deny
          </button>
          {!ask.tooLong && (
            <button className="pill yes" disabled={off} onClick={() => setSure(true)}>
              Allow…
            </button>
          )}
        </div>
      )}
    </section>
  );
}

const THEIR_OTHER = /^(other|something else)\b/i; // ours lets you type

export function QuestionCard(props: Props & { questions: AskQuestion[] }) {
  const { questions } = props;
  const [picked, setPicked] = useState<Record<number, string[]>>({});
  const [own, setOwn] = useState<Record<number, string>>({});
  const { decide, off } = useDecide(props);
  const answerOf = (i: number) => [...(picked[i] ?? []), (own[i] ?? '').trim()].filter(Boolean).join(', ');
  const pick = (i: number, label: string, many: boolean) => {
    const now = picked[i] ?? [];
    setPicked({ ...picked, [i]: now.includes(label) ? now.filter((other) => other !== label) : many ? [...now, label] : [label] });
    if (!many) setOwn({ ...own, [i]: '' });
  };
  const type = (i: number, text: string, many: boolean) => {
    setOwn({ ...own, [i]: text });
    if (!many && text.trim()) setPicked({ ...picked, [i]: [] }); // one answer: your words replace the pick
  };
  return (
    <section className="card ask">
      <h2>❓ {props.who} asks</h2>
      {questions.map((q, i) => (
        <div key={q.question} className="ask-question">
          <p>
            {q.question} {q.multiSelect && <span className="muted small">(pick any)</span>}
          </p>
          {q.options
            .filter((option) => !THEIR_OTHER.test(option.label))
            .map((option) => {
              const on = (picked[i] ?? []).includes(option.label);
              return (
                <button key={option.label} className={`option ${on ? 'on' : ''}`} aria-pressed={on} disabled={off} onClick={() => pick(i, option.label, !!q.multiSelect)}>
                  <b>{option.label}</b>
                  {option.description && <span className="muted small">{option.description}</span>}
                  {option.preview && <span className="option-preview">{option.preview}</span>}
                </button>
              );
            })}
          <input className="field" aria-label={`Your own answer: ${q.question}`} placeholder="Or your own words" value={own[i] ?? ''} maxLength={2000} onChange={(e) => type(i, e.target.value, !!q.multiSelect)} />
        </div>
      ))}
      <div className="ask-buttons">
        <button className="pill" disabled={off} onClick={() => decide('deny')}>
          Skip
        </button>
        <button className="pill yes" disabled={off || !questions.every((_, i) => answerOf(i))} onClick={() => decide('allow', Object.fromEntries(questions.map((q, i) => [q.question, answerOf(i)])))}>
          Answer
        </button>
      </div>
    </section>
  );
}

/** ❓ open on the PC only: you can read it here, not answer it (D-1199) */
export function PcQuestionCard({ questions }: { questions: AskQuestion[] }) {
  return (
    <section className="card ask">
      <h2>❓ Claude asks, on your PC</h2>
      {questions.map((q) => (
        <div key={q.question} className="ask-question">
          <p>{q.question}</p>
          {q.options.map((option) => (
            <div key={option.label} className="option">
              <b>{option.label}</b>
              {option.description && <span className="muted small">{option.description}</span>}
              {option.preview && <span className="option-preview">{option.preview}</span>}
            </div>
          ))}
        </div>
      ))}
      <p className="hint">You can only answer this one on the PC: VS-Stagent was restarted, or off, while it was open. The next question can be answered here again.</p>
    </section>
  );
}
