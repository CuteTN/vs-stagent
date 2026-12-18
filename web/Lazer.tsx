import { emit } from './events.ts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LazerItem, LazerState, LazerTemplate, Snapshot } from '../shared/types.ts';
import { getJson, NeuSelect, post } from './bits.tsx';
import { useMentions } from './Mentions.tsx';
import { AboutMeLazerBar } from './AboutMe.tsx';
import { chatMd, onChatClick, QuestionCard, SentFiles, useAttachments } from './chatKit.tsx';

const BLANK = /\[[^\]\n]+\]/g; // 🔮 a template's blank to fill in: [what], [@item]

/** 🔮 Tab = the next [blank] after the caret (wrapping round); false = there is none, Tab does what it always does */
function selectNextBlank(el: HTMLTextAreaElement, from = el.selectionEnd): boolean {
  const all = [...el.value.matchAll(BLANK)];
  const next = all.find((m) => m.index! >= from) ?? all[0];
  if (!next) return false;
  el.focus();
  el.setSelectionRange(next.index!, next.index! + next[0].length);
  return true;
}

/** 🪵 "Working on" + [Auto log], at the top of the chat (D-752, D-725): you pick, Lazer switches it on a new mention */
function WorkingBar({ lazer, autoLog }: { lazer: LazerState | null; autoLog: boolean }) {
  const [pool, setPool] = useState<{ id: string; title: string }[]>([]);
  const w = lazer?.workingOn;
  const load = () => getJson('/api/lazer/pool').then((r) => setPool(r.items)).catch(() => {});
  useEffect(() => void load(), [w?.id]);
  const options: [string, string][] = [['', '— nothing —'], ...(w && !pool.some((p) => p.id === w.id) ? [[w.id, `${w.emoji} ${w.title}`] as [string, string]] : []), ...pool.map((p): [string, string] => [p.id, p.title])];
  return (
    <div className="working-bar" onMouseEnter={() => void load()}>
      <span title="The task or session you're doing with Lazer. He reminds you to log the work into it (or logs it himself with [Auto log]), so 🪬 Retrox sees it later. Naming an item with @ switches it; 💬 New Chat empties it.">
        🪵 Working on
      </span>
      <NeuSelect value={w?.id ?? ''} options={options} onChange={(id) => post('/api/lazer/working', { ref: id || null })} title="Pick the item you're working on with Lazer" />
      <label className="check-row" title="Ticked: Lazer logs his work into the Working on item by himself, once per message of yours, and tells you in one line (with Undo). Unticked: he only reminds you.">
        <input type="checkbox" checked={autoLog} onChange={(e) => post('/api/settings', { lazerAutoLog: e.target.checked })} />
        <span>Auto log</span>
      </label>
    </div>
  );
}

/** 🪵 a log Lazer just made: Undo until it's written (D-754) */
function PendingLogs({ lazer }: { lazer: LazerState | null }) {
  const [, tick] = useState(0);
  const logs = lazer?.pendingLogs ?? [];
  useEffect(() => {
    if (!logs.length) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [logs.length]);
  if (!logs.length) return null;
  return (
    <div className="pending-logs">
      {logs.map((l) => (
        <div key={l.lid} className="pending-log">
          🪵 {l.auto ? 'Auto-logged' : 'Logged'} into <b>{l.title}</b>
          <button className="btn mini" title="Take it back: it's not written yet" onClick={() => post('/api/lazer/log-undo', { lid: l.lid })}>
            ↩ Undo {Math.max(0, Math.ceil((l.until - Date.now()) / 1000))} s
          </button>
        </div>
      ))}
    </div>
  );
}

/** 🔮 templates (D-712…D-715): built-in + yours, searchable (D-759); a pick is added to the box, its first [blank] selected */
function Templates({ onPick }: { onPick: (t: LazerTemplate) => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<LazerTemplate[]>([]);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<LazerTemplate> | null>(null);
  const [msg, setMsg] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const load = () => getJson('/api/lazer/templates').then((r) => setList(r.templates)).catch(() => {});
  useEffect(() => {
    if (!open) return;
    void load();
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false));
    addEventListener('mousedown', away);
    addEventListener('keydown', esc, true);
    return () => (removeEventListener('mousedown', away), removeEventListener('keydown', esc, true));
  }, [open]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? list.filter((t) => `${t.name} ${t.text} ${t.why}`.toLowerCase().includes(n)) : list;
  }, [list, q]);
  const save = async () => {
    const r = await post('/api/lazer/template', edit ?? {});
    if (!r.ok) return setMsg(r.message ?? 'Couldn’t save it.');
    setMsg('');
    setEdit(null);
    void load();
  };
  return (
    <div className="tpl" ref={box}>
      <button className={`btn ${open ? 'on' : ''}`} title="🔮 Message templates: pick one, fill in its [blanks] (Tab jumps to the next), send" onClick={() => setOpen((o) => !o)}>
        <span className="dark-emoji">🔮</span>
      </button>
      {open && (
        <div className="tpl-menu neu-scroll">
          <input className="search" autoFocus placeholder="🔍 Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
          {shown.map((t) => (
            <div key={t.id} className="tpl-row">
              <button className="tpl-pick" title={t.text} onClick={() => (onPick(t), setOpen(false), emit({ type: 'lazer:template' }))}>
                <b>{t.name}</b>
                <span className="muted small">{t.why}</span>
              </button>
              {!t.builtIn && (
                <span className="tpl-own">
                  <button className="btn mini" title="Edit this template" onClick={() => setEdit(t)}>✏️</button>
                  <button className="btn mini" title="Delete this template" onClick={() => post('/api/lazer/template', { delete: true, id: t.id }).then(load)}>🗑️</button>
                </span>
              )}
            </div>
          ))}
          {!shown.length && <div className="muted small">Nothing matches.</div>}
          {edit ? (
            <div className="tpl-edit">
              <input placeholder="Name, with an emoji first (📬 Inbox triage)" value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              <textarea rows={2} placeholder="The message. [Blanks] in brackets: Tab jumps between them." value={edit.text ?? ''} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
              <input placeholder="What it does, in one line" value={edit.why ?? ''} onChange={(e) => setEdit({ ...edit, why: e.target.value })} />
              <span className="tpl-edit-btns">
                <button className="btn" onClick={save}>✓ Save</button>
                <button className="btn" onClick={() => (setEdit(null), setMsg(''))}>Cancel</button>
              </span>
              {msg && <span className="err-text small">{msg}</span>}
            </div>
          ) : (
            <button className="btn mini tpl-new" onClick={() => setEdit({})} title="A template of your own. You can also ask Lazer to save one.">
              ＋ New template
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// 👽 Lazer tab (wiki/lazer.md): ONE chat, a real Claude Code session with your skills — no MCP, no SDK.
// Allow / Deny cards come straight from Claude's permission prompts (S13).


const MODELS = [
  { v: '', label: 'your default model' },
  { v: 'opus', label: 'Opus' },
  { v: 'sonnet', label: 'Sonnet' },
  { v: 'haiku', label: 'Haiku (cheap)' },
];
const MODES = [
  { v: 'default', label: 'ask for tools' },
  { v: 'acceptEdits', label: 'accept edits' },
  { v: 'auto', label: 'auto' },
  { v: 'plan', label: 'plan only' },
];
const STARTERS = ['what should I do next?', "what's waiting on me?", 'find the session where I…', 'add a task: ']; // VS-Stagent things only: no personal skills (it ships to others)
const DRAFT_KEY = 'vs-stagent.lazer.draft'; // your half-typed message survives tab switches + browser restarts

export function LazerView({ lazer, focusKey, snap }: { lazer: LazerState | null; focusKey: number; snap: Snapshot | null }) {
  const [text, setText] = useState(() => localStorage.getItem(DRAFT_KEY) ?? '');
  const [confirm, setConfirm] = useState<'chat' | 'lazer' | null>(null);
  const [note, setNote] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true); // follow new messages unless you scrolled up
  const items = lazer?.items ?? [];
  const busy = lazer?.status === 'thinking';
  const waiting = lazer?.status === 'waiting';
  const attach = useAttachments(setNote); // 📎 D-1111

  useEffect(() => {
    if (text) localStorage.setItem(DRAFT_KEY, text);
    else localStorage.removeItem(DRAFT_KEY);
  }, [text]);

  // ---- "/" skills and "@" tasks + sessions (shared with 🪬 Retrox) ----
  const mentions = useMentions({ text, setText, input, snap, skillsUrl: '/api/lazer/skills' });
  const setCaret = mentions.setCaret;

  useEffect(() => input.current?.focus(), [focusKey]);
  // 🧶 "Untangle with Lazer" types its line in here (not sent: you press Enter, D-273)
  useEffect(() => {
    const fill = (e: Event) => {
      const t = String((e as CustomEvent).detail ?? '');
      setText(t);
      setCaret(t.length);
      requestAnimationFrame(() => (input.current?.focus(), input.current?.setSelectionRange(t.length, t.length)));
    };
    window.addEventListener('stagent:lazer-prefill', fill);
    return () => window.removeEventListener('stagent:lazer-prefill', fill);
  }, []);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items]);

  async function send(t = text) {
    if (!t.trim() && !attach.files.length) return;
    setNote('');
    const r = await post('/api/lazer/send', { text: t, files: await attach.payload() });
    if (r.ok) (setText(''), attach.clear());
    else setNote(r.message ?? 'Lazer did not hear you.');
  }

  return (
    <main className="lazer-tab" data-tour="lazer">
      <div className="lazer-head">
        <span className={`lazer-face ${lazer?.status ?? 'idle'}`}>👽</span>
        <b>Lazer</b>
        <span className="muted small">
          {busy ? '💭 thinking…' : waiting ? '🔴 waiting for your answer on the card below' : 'ready'}
        </span>
        <select value={lazer?.model ?? ''} onChange={(e) => post('/api/lazer/options', { model: e.target.value })} title="Model (applies to your next message)">
          {MODELS.map((m) => (
            <option key={m.v} value={m.v}>
              {m.label}
            </option>
          ))}
        </select>
        <select value={lazer?.mode ?? 'default'} onChange={(e) => post('/api/lazer/options', { mode: e.target.value })} title="Permission mode (applies to your next message)">
          {MODES.map((m) => (
            <option key={m.v} value={m.v}>
              {m.label}
            </option>
          ))}
        </select>
        <span className="lazer-actions">
          {confirm ? (
            <>
              <span className="small">{confirm === 'chat' ? 'Start a new chat? (Lazer keeps its memory)' : 'Wipe chat AND memory? (Recycle Bin)'}</span>
              <button className="btn" onClick={() => (post('/api/lazer/new', { memory: confirm === 'lazer' }), setConfirm(null))}>
                Yes
              </button>
              <button className="btn" onClick={() => setConfirm(null)}>
                No
              </button>
            </>
          ) : (
            <>
              <button className="btn" title="New conversation — Lazer still remembers you. Old chat → Recycle Bin." onClick={() => setConfirm('chat')}>
                💬 New Chat
              </button>
              <button className="btn" title="Back to the very start: chat AND memory → Recycle Bin. Beam me up." onClick={() => setConfirm('lazer')}>
                👽 New Lazer
              </button>
            </>
          )}
        </span>
      </div>

      <WorkingBar lazer={lazer} autoLog={snap?.settings.lazerAutoLog ?? true} />

      <div className="lazer-list" ref={list} onClick={onChatClick('lazer')} onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}>
        {!items.length && (
          <div className="lazer-empty">
            <div className="big">👽</div>
            <p>Your helper on the side: quick side prompts, managing your list, finding any session. Your skills work here.</p>
            <div className="starters">
              {STARTERS.map((s) => (
                <button key={s} className="btn" onClick={() => (s.endsWith(': ') || s.endsWith('…') ? (setText(s.replace('…', '')), input.current?.focus()) : send(s))}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {items.map((it, i) => (
          <Line key={i} it={it} />
        ))}
        {lazer?.lastError && <div className="lazer-note err-text">⚠️ {lazer.lastError}</div>}
      </div>

      <PendingLogs lazer={lazer} />
      <AboutMeLazerBar about={snap?.aboutMe} />
      {attach.chips}
      <div className="lazer-input">
        <div className="lazer-box" onDrop={attach.onDrop} onDragOver={attach.onDragOver}>
          {mentions.menu}
          <textarea
            ref={input}
            rows={4}
            placeholder={waiting ? 'Answer the card above first ↑' : 'Talk to Lazer… (/ = skills · @ = tasks & sessions · paste or drop images and files · Enter = send · Shift+Enter = new line · Esc = stop)'}
            value={text}
            {...mentions.boxProps}
            onPaste={attach.onPaste}
            onKeyDown={(e) => {
              if (mentions.onKeyDown(e)) return;
              if (e.key === 'Tab' && !e.shiftKey && selectNextBlank(e.currentTarget)) return e.preventDefault(); // 🔮 next [blank] (D-714)
              if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), send());
              if (e.key === 'Escape' && busy) (e.preventDefault(), post('/api/lazer/interrupt', {}));
            }}
          />
        </div>
        {/* 🔮 templates right of the box, above Send */}
        <div className="lazer-side">
          {attach.button}
          <Templates
            onPick={(tpl) => {
              // added to what's already there, never replacing it; its first [blank] is selected to type over
              const head = text.trim() ? `${text.replace(/\s+$/, '')} ` : '';
              const next = head + tpl.text;
              setText(next);
              setCaret(next.length);
              requestAnimationFrame(() => {
                const el = input.current;
                if (el && !selectNextBlank(el, head.length)) (el.focus(), el.setSelectionRange(next.length, next.length));
              });
            }}
          />
          {busy ? (
            <button className="btn" title="Stop (Esc)" onClick={() => post('/api/lazer/interrupt', {})}>
              ⏹ Stop
            </button>
          ) : (
            <button className="btn" disabled={(!text.trim() && !attach.files.length) || waiting} onClick={() => send()}>
              ⏎ Send
            </button>
          )}
        </div>
      </div>
      {note && <div className="jump-note">{note}</div>}
    </main>
  );
}

function Line({ it }: { it: LazerItem }) {
  const [open, setOpen] = useState(false);
  switch (it.kind) {
    case 'user':
      // 🕘 when you sent it, on top (D-490): a chat resumed for days needs it; Lazer itself gets nothing extra
      return (
        <div className="msg you">
          <div className="sent-at">{new Date(it.at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
          {it.text}
          <SentFiles files={it.files} who="lazer" />
        </div>
      );
    case 'question':
      return <QuestionCard it={it} who="lazer" />;
    case 'assistant':
      return (
        <div className={`msg lazer ${it.streaming ? 'streaming' : ''}`}>
          <span className="who">👽</span>
          <div className="md" dangerouslySetInnerHTML={chatMd(it.text)} />
        </div>
      );
    case 'tool':
      // folded to one line (like VSCode's Focus view); click to peek at the output
      return (
        <div className={`tool-line ${it.ok === false ? 'bad' : ''}`} onClick={() => setOpen((o) => !o)} title="Click to see the output">
          <span>{it.ok === undefined ? '⏳' : it.ok ? '✓' : '✗'}</span> <b>{it.name}</b> <span className="muted">{it.input}</span>
          {open && it.output && <pre>{it.output}</pre>}
        </div>
      );
    case 'permission':
      return (
        <div className={`perm ${it.outcome ?? 'open'}`}>
          <div>
            🔐 Lazer wants to use <b>{it.tool}</b>
            <code>{it.input}</code>
          </div>
          {it.outcome ? (
            <span className="muted small">{it.outcome === 'allowed' ? '✓ allowed' : it.outcome === 'denied' ? '✗ denied' : '— gone (Lazer restarted)'}</span>
          ) : (
            <div className="perm-buttons">
              <button className="btn" onClick={() => post('/api/lazer/permission', { requestId: it.requestId, decision: 'allow' })}>
                ✓ Allow
              </button>
              {it.canAlways && (
                <button className="btn" title="Allow, and don't ask again for this kind of command" onClick={() => post('/api/lazer/permission', { requestId: it.requestId, decision: 'always' })}>
                  ✓✓ Always
                </button>
              )}
              <button className="btn" onClick={() => post('/api/lazer/permission', { requestId: it.requestId, decision: 'deny' })}>
                ✗ Deny
              </button>
            </div>
          )}
        </div>
      );
    case 'note':
      return <div className="lazer-note">{it.text}</div>;
  }
}
