import { useEffect, useState, type KeyboardEvent, type RefObject } from 'react';
import { mentionSlug } from '../shared/mention.ts';
import type { Snapshot } from '../shared/types.ts';
import { getJson } from './bits.tsx';

// The "/" (skills) and "@" (tasks + sessions) menu of a chat box: 👽 Lazer's and 🪬 Retrox's share it. The server turns
// what you picked into context for the agent (lazerApi.ts expandMentions; skills.ts for Retrox, who can't run skills).

type Skill = { name: string; desc?: string };
type Opt = { key: string; insert: string; icon: string; label: string; sub?: string };
type Trigger = { kind: '/' | '@'; q: string; start: number };

/** "… /em" → skills menu; "… @pass" → tasks + sessions menu. Anywhere, after a space or at the start (not in D:/paths). */
function triggerAt(before: string): Trigger | null {
  const s = /(^|\s)\/([^\s/]*)$/.exec(before);
  if (s) return { kind: '/', q: s[2], start: before.length - s[2].length - 1 };
  const a = /(^|\s)@([^\s@]*)$/.exec(before);
  if (a) return { kind: '@', q: a[2], start: before.length - a[2].length - 1 };
  return null;
}

function rank<T>(list: T[], q: string, hay: (x: T) => [string, string?]): T[] {
  const n = q.toLowerCase();
  if (!n) return list;
  const score = (x: T) => {
    const [main, extra] = hay(x).map((h) => h?.toLowerCase() ?? '');
    return main.startsWith(n) ? 3 : main.includes(n) ? 2 : extra?.includes(n) ? 1 : 0;
  };
  return list
    .map((x, i) => ({ x, s: score(x), i }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((r) => r.x);
}

export function useMentions({ text, setText, input, snap, skillsUrl }: { text: string; setText: (t: string) => void; input: RefObject<HTMLTextAreaElement | null>; snap: Snapshot | null; skillsUrl: string }) {
  const [caret, setCaret] = useState(() => text.length);
  const [pick, setPick] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null); // Esc closes the menu for this one "/" or "@"
  const [skills, setSkills] = useState<Skill[] | null>(null);

  const trig = triggerAt(text.slice(0, caret));
  const trigKey = trig ? `${trig.kind}${trig.start}` : null;
  const menuOn = !!trig && trigKey !== dismissed;
  useEffect(() => {
    if (trig?.kind === '/' && !skills) getJson(skillsUrl).then(setSkills).catch(() => setSkills([]));
  }, [trig?.kind, skills]);
  useEffect(() => setPick(0), [trigKey, trig?.q]);

  let opts: Opt[] = [];
  if (menuOn && trig.kind === '/') {
    opts = rank(skills ?? [], trig.q, (s) => [s.name, s.desc]).map((s) => ({ key: s.name, insert: s.name, icon: '⚡', label: `/${s.name}`, sub: s.desc }));
  } else if (menuOn && trig.kind === '@') {
    const tasks: Opt[] = (snap?.tasks ?? [])
      .filter((t) => !t.archived && t.state !== 'done')
      .map((t) => {
        const token = mentionSlug(t.title) || t.id.slice(0, 8);
        return { key: t.id, insert: token, icon: '📝', label: t.title, sub: `@${token}${t.state === 'doing' ? ' · doing' : ''}` };
      });
    const sessions: Opt[] = (snap?.sessions ?? [])
      .filter((s) => !s.archived && s.state !== 'ended')
      .map((s) => ({ key: s.id, insert: s.animal.name.toLowerCase(), icon: s.animal.emoji, label: `${s.animal.name} · ${s.title || s.folder}` }));
    opts = rank([...tasks, ...sessions], trig.q, (o) => [`${o.insert} ${o.label}`, o.sub]);
  }
  opts = opts.slice(0, 8);
  const showMenu = menuOn && opts.length > 0;

  function choose(o: Opt) {
    if (!trig) return;
    const head = `${text.slice(0, trig.start)}${trig.kind}${o.insert} `;
    const next = head + text.slice(caret).replace(/^\S*\s?/, ''); // also eat the rest of a half-typed word
    setText(next);
    setCaret(head.length);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(head.length, head.length);
    });
  }
  const syncCaret = (e: { currentTarget: HTMLTextAreaElement }) => setCaret(e.currentTarget.selectionStart ?? 0);

  /** the box's keys first: true = the menu used it, the box must not (Enter picks, it doesn't send) */
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!showMenu) return false;
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      setPick((p) => (p + (k === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length);
      return true;
    }
    if ((k === 'Enter' && !e.shiftKey) || k === 'Tab') return e.preventDefault(), choose(opts[pick] ?? opts[0]), true;
    // close the menu only — keep the cursor in the box (the page's own Esc = "leave the box" must not fire)
    if (k === 'Escape') return e.preventDefault(), e.stopPropagation(), setDismissed(trigKey), true;
    return false;
  }

  const menu = showMenu ? (
    <div className="lazer-menu" key={trigKey}>
      {opts.map((o, i) => (
        <div key={o.key} className={i === pick ? 'opt on' : 'opt'} onMouseDown={(e) => (e.preventDefault(), choose(o))} onMouseEnter={() => setPick(i)}>
          <span className="opt-icon">{o.icon}</span>
          <b>{o.label}</b>
          {o.sub && <span className="muted">{o.sub}</span>}
        </div>
      ))}
      <div className="opt-hint">↑↓ pick · Enter / Tab insert · Esc close</div>
    </div>
  ) : null;

  return {
    menu,
    onKeyDown,
    setCaret,
    /** spread on the textarea: keeps the caret in sync; typing again reopens a closed menu */
    boxProps: {
      onChange: (e: { currentTarget: HTMLTextAreaElement; target: HTMLTextAreaElement }) => (setText(e.target.value), syncCaret(e), setDismissed(null)),
      onSelect: syncCaret,
    },
  };
}
