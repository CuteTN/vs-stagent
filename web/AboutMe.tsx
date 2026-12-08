// 🪪 About me (D-807…D-816): one optional box on ⚙, your own words about you. 💘, 👽 Lazer (every chat) and 🛸 the
// crew read it, always as data about you, never as orders (D-815). Text that reads like an order asks first (D-816).
import { useEffect, useState } from 'react';
import { ABOUT_MAX } from '../shared/aboutMe.ts';
import type { AboutMeView } from '../shared/types.ts';
import { lineDiff } from '../server/diff.ts'; // pure, like animals.ts: the same diff Lazer is told about
import { confirmThen, post } from './bits.tsx';

const warn = (flags: string[]) =>
  `⚠️ This looks like an instruction to an AI (${flags.join(', ')}), not a description of you. Lazer and the crew read About me as facts about you, never as orders, but text like this is how prompt injection sneaks in. Save it anyway?`;

/** the ⚙ section's box: saves when you leave it (like every ⚙ field), asks first when the tripwire fires */
export function AboutMeSettings({ about }: { about?: AboutMeView }) {
  const saved = about?.text ?? '';
  const [text, setText] = useState(saved);
  const [focus, setFocus] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!focus) setText(saved); // Lazer changed it, or an Undo: show it, unless you're typing
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (text.trim() === saved.trim()) return setMsg('');
    const r = await post('/api/about', { op: 'set', text });
    if (r.flags?.length) {
      setMsg('Not saved yet.');
      return confirmThen(warn(r.flags), async () => {
        const f = await post('/api/about', { op: 'set', text, force: true });
        setMsg(f.ok ? '' : (f.message ?? 'Couldn’t save it.'));
      });
    }
    setMsg(r.ok ? '' : (r.message ?? 'Couldn’t save it.'));
  };

  return (
    <div className="about-me">
      <textarea
        className="about-box"
        rows={7}
        maxLength={ABOUT_MAX}
        value={text}
        placeholder={'Anything you want 👽 Lazer and 🛸 the crew to know about you, in your own words.\nINTP · climbing and synth music · bored by admin · I start faster when it feels like a puzzle · family first…'}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setFocus(true)}
        onBlur={() => (setFocus(false), save())}
      />
      <div className="about-foot small muted">
        <span>
          {text.length.toLocaleString()} / {ABOUT_MAX.toLocaleString()}
        </span>
        {msg && <span className="warn-text">{msg}</span>}
      </div>
    </div>
  );
}

function Diff({ before, after }: { before: string; after: string }) {
  const lines = lineDiff(before, after).filter((l) => l.t !== ' ');
  return (
    <pre className="redox-diff about-diff">
      {lines.map((l, i) => (
        <div key={i} className={l.t === '+' ? 'd-add' : l.t === '-' ? 'd-del' : 'd-fold'}>{`${l.t} ${l.s}`}</div>
      ))}
    </pre>
  );
}

/** in 👽 Lazer's chat: what he changed + [Undo] (D-813), or his ⚠️ change waiting for your click (D-816) */
export function AboutMeLazerBar({ about }: { about?: AboutMeView }) {
  const [show, setShow] = useState(false);
  const p = about?.pending;
  const u = about?.undo;
  if (p)
    return (
      <div className="pending-log about-bar">
        <div className="about-bar-row">
          <span>
            ⚠️ 🪪 Lazer wants to change <b>About me</b>, but it looks like an instruction ({p.flags.join(', ')}). Not saved.
          </span>
          <button className="btn mini" onClick={() => setShow((s) => !s)}>{show ? 'Hide change' : 'See change'}</button>
          <button className="btn mini" title="Only if these are your own words" onClick={() => post('/api/about', { op: 'save-pending' })}>✓ Save it</button>
          <button className="btn mini" onClick={() => post('/api/about', { op: 'discard-pending' })}>✗ Discard</button>
        </div>
        {show && <Diff before={p.before} after={p.text} />}
      </div>
    );
  if (u)
    return (
      <div className="pending-log about-bar">
        <div className="about-bar-row">
          <span>
            🪪 Lazer changed <b>About me</b>
          </span>
          <button className="btn mini" onClick={() => setShow((s) => !s)}>{show ? 'Hide change' : 'What changed'}</button>
          <button className="btn mini" title="Put back what it said before" onClick={() => post('/api/about', { op: 'undo' })}>↩ Undo</button>
          <button className="btn mini" title="Keep it, hide this" onClick={() => post('/api/about', { op: 'dismiss' })}>✓ Keep</button>
        </div>
        {show && <Diff before={u.before} after={u.after} />}
      </div>
    );
  return null;
}
