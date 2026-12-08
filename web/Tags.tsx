import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Snapshot } from '../shared/types.ts';
import { cleanTagName, findTag, leastUsedSquare, matches, parseExpr, printExpr, SQUARE_CLASS, SQUARES, TAG_MAX, tokenize, UNTAGGED, wantedTags, type Lens, type Square, type Tag } from '../shared/tags.ts';
import { post } from './bits.tsx';
import { go, href } from './router.ts';
import { NavLink } from './NavLink.tsx';

// 🏷️ Tags + 🕶️ lenses (Phase 12, wiki/tags.md, D-234…D-257).
// ONE tag picker (D-255) used on the card, in the task editor and on ⚙; one square picker for making and recolouring.

export const tagApi = {
  set: (id: string, tags: string[]) => post('/api/tags', { op: 'set', id, tags }),
  create: (name: string, square: Square) => post('/api/tags', { op: 'create', name, square }),
  edit: (tagId: string, patch: { name?: string; square?: Square }) => post('/api/tags', { op: 'edit', tagId, ...patch }),
  remove: (tagId: string) => post('/api/tags', { op: 'delete', tagId }),
  lens: (lens: string | null) => post('/api/lens', { op: 'switch', lens }),
  saveLens: (lens: { id?: string; name?: string; expr?: string; newItemsGet?: string[] }) => post('/api/lens', { op: 'save', lens }),
  removeLens: (id: string) => post('/api/lens', { op: 'delete', id }),
};

const byIds = (ids: string[] | undefined, tags: Tag[]): Tag[] => (ids ?? []).flatMap((id) => tags.find((t) => t.id === id) ?? []);

/** A luggage tag (D-248): pointed end + hole, tinted by its square. From the task = faded + 📦. */
export function TagChip({ tag, fromTask, onRemove }: { tag: Tag; fromTask?: boolean; onRemove?: () => void }) {
  return (
    <span className={`ltag ${SQUARE_CLASS[tag.square]} ${fromTask ? 'from-task' : ''}`} title={fromTask ? `#${tag.name}: from its task. Counts for the 🕶️ lens, not this session's own tag` : `#${tag.name}`}>
      <span className="ltag-sq">{tag.square}</span>
      <span className="ltag-name">{tag.name}</span>
      {fromTask && <span className="ltag-box">📦</span>}
      {onRemove && (
        <button className="ltag-x" title={`Remove #${tag.name}`} onMouseDown={(e) => e.preventDefault()} onClick={(e) => (e.stopPropagation(), onRemove())}>
          ✕
        </button>
      )}
    </span>
  );
}

/** The card's tag row: at the bottom, above the buttons (D-248). Own tags solid, the task's faded, then 🏷️ to edit. */
export function TagRow({ own, fromTask, tags, editing, onEdit, onSet }: { own?: string[]; fromTask?: string[]; tags: Tag[]; editing?: boolean; onEdit: () => void; onSet: (ids: string[]) => void }) {
  const mine = byIds(own, tags);
  const inherited = byIds(fromTask, tags).filter((t) => !own?.includes(t.id));
  // ✎ edited right here, like 🐾 steps and 📍 checkpoint: the row turns into the picker; Esc, ✓ or clicking away closes it
  if (editing) return <TagRowEdit own={own} inherited={inherited} tags={tags} onDone={onEdit} onSet={onSet} />;
  return (
    <div className="tag-row" onClick={(e) => e.stopPropagation()}>
      {mine.map((t) => (
        <TagChip key={t.id} tag={t} />
      ))}
      {inherited.map((t) => (
        <TagChip key={t.id} tag={t} fromTask />
      ))}
      <button className={`tag-edit ${editing ? 'on' : ''}`} title="Tags (they decide which 🕶️ lens shows it)" onClick={onEdit}>
        🏷️ {mine.length ? '✎ tag' : '+ tag'}
      </button>
    </div>
  );
}

/**
 * The tag row in edit mode. Closes on a mousedown outside it, not on blur: removing a chip (✕) drops focus to <body>,
 * and a blur check would read that as "clicked away" and close mid-edit.
 */
function TagRowEdit({ own, inherited, tags, onDone, onSet }: { own?: string[]; inherited: Tag[]; tags: Tag[]; onDone: () => void; onSet: (ids: string[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const away = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && done.current();
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);
  return (
    <div ref={box} className="tag-row editing" onClick={(e) => e.stopPropagation()}>
      {inherited.map((t) => (
        <TagChip key={t.id} tag={t} fromTask />
      ))}
      <TagPicker inline autoFocus tags={tags} selected={own ?? []} onChange={onSet} onClose={onDone} placeholder={inherited.length ? '🏷️ a tag… (faded ones come from its task)' : '🏷️ a tag… (new name → pick a colour)'} />
      <button className="tag-done" title="Done editing tags (Esc)" onClick={onDone}>
        ✓
      </button>
    </div>
  );
}

/** 🟪 🟫 🟥 🟦 🟨 🟧 🟩 — no ⬛ ⬜ (D-249) */
export function SquarePicker({ value, onPick, label }: { value?: Square; onPick: (s: Square) => void; label?: string }) {
  return (
    <span className="squares" role="radiogroup" aria-label={label ?? 'Colour'} onClick={(e) => e.stopPropagation()}>
      {SQUARES.map((s) => (
        <button key={s} className={`sq ${value === s ? 'on' : ''}`} role="radio" aria-checked={value === s} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(s)}>
          {s}
        </button>
      ))}
    </span>
  );
}

/**
 * THE tag picker (D-255): your tags as chips (✕ removes), type to find one, or type a new name → pick a square (Enter = the
 * least-used one). `only` limits the choice (a lens's "new items get"); `allowCreate` off = pick existing ones only.
 */
export function TagPicker({
  tags,
  selected,
  onChange,
  only,
  allowCreate = true,
  autoFocus,
  onClose,
  placeholder = '🏷️ Type a tag… (new name → pick a colour)',
  hint,
  inline,
}: {
  tags: Tag[];
  selected: string[];
  onChange: (ids: string[]) => void;
  only?: string[];
  allowCreate?: boolean;
  autoFocus?: boolean;
  onClose?: () => void;
  placeholder?: string;
  hint?: string;
  inline?: boolean; // in the task editor / on ⚙: no frame of its own
}) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(0);
  const pool = only ? tags.filter((t) => only.includes(t.id)) : tags;
  const name = cleanTagName(q);
  const n = name.toLowerCase();
  const hits = pool.filter((t) => !n || t.name.toLowerCase().includes(n)).slice(0, 8);
  const canCreate = allowCreate && !!n && !findTag(tags, n);
  const fresh = leastUsedSquare(tags);
  const chosen = byIds(selected, tags);

  const toggle = (id: string) => (onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]), setQ(''), setPick(0));
  async function create(square: Square) {
    const r = await tagApi.create(name, square);
    if (r.tag?.id) onChange([...selected, r.tag.id]);
    setQ('');
    setPick(0);
  }
  const opts = [...hits.map((t) => ({ key: t.id, run: () => toggle(t.id), tag: t })), ...(canCreate ? [{ key: 'new', run: () => create(fresh), tag: undefined }] : [])];
  const cur = Math.min(pick, opts.length - 1);

  return (
    <div className={`${inline ? 'inline-pick ' : 'editor pick-menu '}tag-picker`} onClick={(e) => e.stopPropagation()}>
      <div className="tag-picked">
        {chosen.map((t) => (
          <TagChip key={t.id} tag={t} onRemove={() => toggle(t.id)} />
        ))}
        <input
          autoFocus={autoFocus}
          className="pick-input"
          maxLength={TAG_MAX}
          placeholder={chosen.length ? '+ another…' : placeholder}
          value={q}
          onChange={(e) => (setQ(e.target.value), setPick(0))}
          onKeyDown={(e) => {
            const k = e.key;
            if ((k === 'ArrowDown' || k === 'ArrowUp') && opts.length) {
              e.preventDefault();
              setPick((p) => (Math.min(p, opts.length - 1) + (k === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length);
            } else if (k === 'Enter' && opts[cur]) (e.preventDefault(), opts[cur].run());
            else if (k === 'Backspace' && !q && selected.length) onChange(selected.slice(0, -1));
            else if (k === 'Escape' && onClose) (e.preventDefault(), e.stopPropagation(), onClose());
          }}
        />
      </div>
      {opts.map((o, i) => (
        <div key={o.key} className={`opt ${i === cur ? 'on' : ''} ${o.tag ? '' : 'new'}`} onMouseDown={(e) => (e.preventDefault(), o.tag && o.run())} onMouseEnter={() => setPick(i)}>
          {o.tag ? (
            <>
              <span className="opt-icon">{selected.includes(o.tag.id) ? '✓' : ''}</span>
              <TagChip tag={o.tag} />
              <span className="muted">{selected.includes(o.tag.id) ? 'on · Enter removes' : ''}</span>
            </>
          ) : (
            <>
              <span className="opt-icon">＋</span>
              <b>New tag “{name}”</b>
              <SquarePicker value={fresh} onPick={create} label={`Colour for ${name}`} />
            </>
          )}
        </div>
      ))}
      {!opts.length && !inline && <div className="opt-hint">{only && !pool.length ? 'Give the lens some tags first.' : 'No tags yet: type a name.'}</div>}
      {(hint || onClose) && (
        <div className="tag-pick-foot">
          <div className="opt-hint">{hint ?? '↑↓ pick · Enter add / remove · a new name: click a colour (Enter = the one ringed) · Esc close'}</div>
          {/* a clear way out, like the task editor's ✓ Done editing (the 🏷️ button still toggles it too) */}
          {onClose && !inline && (
            <button className="btn" onMouseDown={(e) => e.preventDefault()} onClick={onClose}>
              ✓ Done editing tags
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 🕶️ the header chip (D-250): `🕶️ Office ▾`, F opens it. 🌐 All · your lenses · ＋ New lens (→ ⚙). */
export function LensChip({ snap }: { snap: Snapshot }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const lens = snap.lenses.find((l) => l.id === snap.lens);
  useEffect(() => {
    const toggle = () => setOpen((o) => !o);
    window.addEventListener('stagent:lens', toggle); // key F (App)
    return () => window.removeEventListener('stagent:lens', toggle);
  }, []);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLButtonElement>('.lens-opt.on')?.focus(); // keyboard: ↑↓ Enter from here
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const pick = (id: string | null) => (setOpen(false), tagApi.lens(id));
  const rule = (l: Lens) => printExpr(l.expr, snap.tags) || 'everything';
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return (e.stopPropagation(), setOpen(false));
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('.lens-menu button') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  return (
    <span className="bank" ref={box} onKeyDown={onKey}>
      <button
        className={`lens-chip ${lens ? 'on' : ''}`}
        data-tour="lens"
        title={lens ? `Lens ${lens.name}: shows ${rule(lens)} (hotkey F)` : 'Lens: everything shows (hotkey F)'}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="glyph dark-emoji">🕶️</span> {lens?.name ?? 'All'} ▾
      </button>
      <span className={`bank-menu lens-menu ${open ? 'open' : ''}`}>
        <button className={`lens-opt ${!lens ? 'on' : ''}`} onClick={() => pick(null)}>
          🌐 All <span className="muted small">everything</span>
        </button>
        {snap.lenses.map((l) => (
          <button key={l.id} className={`lens-opt ${l.id === snap.lens ? 'on' : ''}`} onClick={() => pick(l.id)}>
            {/* icon + name in ONE span: .lens-opt is space-between, so a third flex child would sit centred */}
            <span>
              <span className="dark-emoji">🕶️</span> {l.name}
            </span>
            <span className="small muted lens-rule">{rule(l)}</span>
          </button>
        ))}
        <NavLink className="lens-opt new" href={href('settings', 'lenses')} onGo={() => (setOpen(false), go('settings', 'lenses'))}>
          ＋ New lens <span className="muted small">on ⚙</span>
        </NavLink>
      </span>
    </span>
  );
}

/** ⚙ 🕶️ Lenses section (D-241, D-255): your tags (rename · recolour · delete) and your lenses. Lenses are made only here. */
export function LensSettings({ snap }: { snap: Snapshot }) {
  const [newName, setNewName] = useState('');
  const [err, setErr] = useState('');
  const show = (r: any) => setErr(r?.error ?? '');
  const tags = snap.tags;

  async function addLens() {
    let name = 'New lens';
    for (let i = 2; snap.lenses.some((l) => l.name.toLowerCase() === name.toLowerCase()); i++) name = `New lens ${i}`;
    show(await tagApi.saveLens({ name, expr: '', newItemsGet: [] }));
  }

  return (
    <>
      <p className="muted small">
        A lens shows only the items you want to see right now. It's a rule over tags, like <code>work AND NOT (gym OR personal)</code>: an item shows when its tags make the rule true (a session also counts its task's tags; <code>untagged</code> = no tags at all). Hidden items vanish from this page, and the crew stops scoring them; 👽 Lazer still sees them. Switch lenses with the [<span className="dark-emoji">🕶️</span>] chip up top or hotkey <kbd>F</kbd>.
      </p>
      {err && <p className="err-text small">⚠️ {err}</p>}

      <h3><span className="dark-emoji">🕶️</span> Lenses</h3>
      <div className="lens-list">
        {snap.lenses.map((l) => (
          <LensCard key={l.id} lens={l} tags={tags} on={l.id === snap.lens} onResult={show} />
        ))}
        <button className="btn" onClick={addLens}>
          ＋ New lens
        </button>
      </div>

      <h3 className="tags-h">🏷️ Tags</h3>
      <p className="muted small">Tags are what lenses filter on. Make them right on a card ([🏷️ + tag]) or here. Deleting one takes it off every item and lens.</p>
      <div className="tag-admin">
        {tags.map((t) => (
          <TagAdminRow key={t.id} tag={t} lenses={snap.lenses} onResult={show} />
        ))}
        <div className="tag-admin-row">
          {/* column 1: what the new tag will look like (empty until you type) */}
          <span>{cleanTagName(newName) && <TagChip tag={{ id: '', name: cleanTagName(newName), square: leastUsedSquare(tags) }} />}</span>
          <input
            className="tag-name"
            maxLength={TAG_MAX}
            placeholder="+ new tag name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && cleanTagName(newName) && (tagApi.create(cleanTagName(newName), leastUsedSquare(tags)).then(show), setNewName(''))}
          />
          {cleanTagName(newName) && <SquarePicker value={leastUsedSquare(tags)} onPick={(s) => (tagApi.create(cleanTagName(newName), s).then(show), setNewName(''))} label="Colour for the new tag" />}
        </div>
      </div>
    </>
  );
}

function LensCard({ lens, tags, on, onResult }: { lens: Lens; tags: Tag[]; on: boolean; onResult: (r: any) => void }) {
  const [name, setName] = useState(lens.name);
  const [sure, setSure] = useState(false);
  useEffect(() => setName(lens.name), [lens.name]);
  // only what changed goes up (the server keeps the rest); expr goes up as the text you typed
  const save = (patch: { name?: string; expr?: string; newItemsGet?: string[] }) => tagApi.saveLens({ id: lens.id, ...patch }).then(onResult);
  const wanted = wantedTags(lens.expr).filter((id) => tags.some((t) => t.id === id));
  const sameAsWanted = wanted.length === lens.newItemsGet.length && wanted.every((x) => lens.newItemsGet.includes(x));
  const newHidden = !matches(lens.expr, lens.newItemsGet); // D-264: a new task here would vanish at once
  return (
    <div className={`lens-card ${on ? 'on' : ''}`}>
      <div className="lens-card-head">
        <span className="glyph dark-emoji">🕶️</span>
        <input className="lens-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== lens.name && save({ name })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        {on ? <span className="muted small">on now</span> : <button className="btn" onClick={() => tagApi.lens(lens.id)}>Switch to it</button>}
        <button className="btn danger" onClick={() => (sure ? tagApi.removeLens(lens.id).then(onResult) : setSure(true))} onMouseLeave={() => setSure(false)}>
          {sure ? 'Sure? 🗑' : '🗑'}
        </button>
      </div>
      <div className="lens-field">
        <div className="lens-label">
          Shows items that match
          <Help text={SHOWS_HELP} />
        </div>
        <ExprBox lens={lens} tags={tags} onSave={(expr) => save({ expr })} />
      </div>
      <div className="lens-field">
        <div className="lens-label">
          New items get
          <button className="lens-copy" title="The tags the rule asks for (not the NOT ones)" disabled={!wanted.length || sameAsWanted} onClick={() => save({ newItemsGet: wanted })}>
            ⏬
          </button>
          <Help text={NEW_HELP} />
        </div>
        <TagPicker inline tags={tags} selected={lens.newItemsGet} onChange={(ids) => save({ newItemsGet: ids })} placeholder="a new task without #tag gets… (optional)" />
        {newHidden && <div className="lens-warn small">⚠️ A new task {lens.newItemsGet.length ? 'with these tags' : 'without a #tag'} would be hidden by this lens the moment you add it.</div>}
      </div>
    </div>
  );
}

/** ⬜ untagged: the system tag (D-262). Not in the tag list; its square follows the theme (⬜ dark, ⬛ light, in CSS). */
function UntaggedChip() {
  return (
    <span className="ltag sq-untagged" title="untagged: items with no tags at all (a session: none of its own, none from its task)">
      <span className="ltag-sq sys-sq" />
      <span className="ltag-name">{UNTAGGED}</span>
    </span>
  );
}

/**
 * 🧮 The rule box (D-263): type `work AND (study OR NOT gym)`. Behind the (see-through) text, a copy paints each piece:
 * tags in their colour, AND / OR / NOT, a wavy line under a mistake. Suggests tags as you type; a live line says how many
 * items it shows now. Saves on Enter / leaving the box when it reads right; Esc puts the saved rule back.
 */
function ExprBox({ lens, tags, onSave }: { lens: Lens; tags: Tag[]; onSave: (text: string) => void }) {
  const saved = printExpr(lens.expr, tags);
  const [text, setText] = useState(saved);
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const [count, setCount] = useState<{ shown: number; total: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  useEffect(() => void (!focused && setText(saved)), [saved, focused]);
  const parsed = parseExpr(text, tags);
  const toks = tokenize(text);
  const fullErr = parsed.ok ? undefined : parsed.error;

  // live "shows 7 of 23 items now", counted on the server (hidden items included)
  useEffect(() => {
    const t = window.setTimeout(() => post('/api/lens', { op: 'preview', expr: text }).then((r) => setCount(r?.ok ? { shown: r.shown, total: r.total } : null)), 250);
    return () => window.clearTimeout(t);
  }, [text, lens.expr]);

  // the word under the caret → tag suggestions
  const word = toks.find((t) => (t.kind === 'name' || t.kind === 'bad') && t.at < caret && caret <= t.at + t.text.length);
  const typed = word ? text.slice(word.at, caret).replace(/^#/, '').toLowerCase() : '';
  const names = [...tags.map((t) => t.name), UNTAGGED];
  const sugg = focused && typed ? names.filter((n) => n.toLowerCase().startsWith(typed) && n.toLowerCase() !== word!.text.replace(/^#/, '').toLowerCase()).slice(0, 6) : [];
  const cur = Math.min(pick, sugg.length - 1);
  // still typing a tag that has suggestions ("wo" → work): not a mistake yet, no red
  const err = fullErr && !(sugg.length && word && fullErr.at === word.at) ? fullErr : undefined;

  const sync = () => {
    const el = input.current;
    if (!el) return;
    setCaret(el.selectionStart ?? 0);
    if (mirror.current) mirror.current.scrollLeft = el.scrollLeft;
  };
  const insert = (name: string) => {
    if (!word) return;
    const end = word.at + word.text.length;
    const next = text.slice(0, word.at) + name + (text.slice(end).startsWith(' ') ? '' : ' ') + text.slice(end);
    const at = word.at + name.length + 1;
    setText(next);
    setPick(0);
    requestAnimationFrame(() => (input.current?.setSelectionRange(at, at), sync()));
  };
  const commit = () => {
    if (!parsed.ok) return;
    if (printExpr(parsed.expr, tags) !== saved) onSave(text);
    else setText(saved); // same rule, maybe typed with & | ! → show it back as words
  };

  // paint the copy: plain gaps + one span per piece; a mistake gets the wavy line (an empty one at the end = a marker)
  const spans: ReactNode[] = [];
  let pos = 0;
  toks.forEach((t, i) => {
    if (t.at > pos) spans.push(text.slice(pos, t.at));
    const tag = t.kind === 'name' ? tags.find((x) => x.name.toLowerCase() === t.text.replace(/^#/, '').toLowerCase()) : undefined;
    const sys = t.kind === 'name' && t.text.replace(/^#/, '').toLowerCase() === UNTAGGED;
    const cls =
      t.kind === 'name' ? (tag ? `ex-tag ${SQUARE_CLASS[tag.square]}` : sys ? 'ex-tag sq-untagged' : 'ex-unknown') : t.kind === 'bad' ? 'ex-unknown' : t.kind === '(' || t.kind === ')' ? 'ex-paren' : 'ex-op';
    const bad = err && err.len && t.at < err.at + err.len && t.at + t.text.length > err.at;
    spans.push(
      <span key={i} className={`${cls} ${bad ? 'ex-err' : ''}`}>
        {t.text}
      </span>,
    );
    pos = t.at + t.text.length;
  });
  if (pos < text.length) spans.push(text.slice(pos));
  if (err && !err.len) spans.push(<span key="gap" className="ex-err ex-gap">{'  '}</span>);

  return (
    <div className="expr-box">
      <div className={`expr-wrap ${err ? 'bad' : ''}`}>
        <div className="expr-mirror" ref={mirror} aria-hidden>
          {spans}
        </div>
        <input
          ref={input}
          className="expr-input"
          spellCheck={false}
          autoComplete="off"
          value={text}
          placeholder="e.g. work AND NOT (gym OR personal)   — empty = everything"
          onChange={(e) => (setText(e.target.value), setPick(0), requestAnimationFrame(sync))}
          onSelect={sync}
          onScroll={sync}
          onKeyUp={sync}
          onFocus={() => (setFocused(true), requestAnimationFrame(sync))}
          onBlur={() => (setFocused(false), commit())}
          onKeyDown={(e) => {
            if (sugg.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              setPick((p) => (Math.min(p, sugg.length - 1) + (e.key === 'ArrowDown' ? 1 : sugg.length - 1)) % sugg.length);
            } else if (sugg.length && (e.key === 'Tab' || e.key === 'Enter')) (e.preventDefault(), insert(sugg[cur]));
            else if (e.key === 'Enter') (e.preventDefault(), commit());
            else if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), setText(saved), requestAnimationFrame(sync));
          }}
        />
        {sugg.length > 0 && (
          <div className="expr-sugg">
            {sugg.map((n, i) => {
              const t = tags.find((x) => x.name === n);
              return (
                <div key={n} className={`opt ${i === cur ? 'on' : ''}`} onMouseDown={(e) => (e.preventDefault(), insert(n))} onMouseEnter={() => setPick(i)}>
                  {t ? <TagChip tag={t} /> : <UntaggedChip />}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className={`expr-line small ${err ? 'err-text' : 'muted'}`}>
        {err
          ? `⚠️ ${err.message}${focused ? '' : ' (not saved)'}`
          : count
            ? `${text.trim() ? '' : 'Empty: '}shows ${count.shown} of ${count.total} open item${count.total === 1 ? '' : 's'} now${parsed.ok && focused && printExpr(parsed.expr, tags) !== text.trim() && text.trim() ? ` · reads as ${printExpr(parsed.expr, tags)}` : ''}`
            : ' '}
      </div>
    </div>
  );
}

const SHOWS_HELP =
  'A rule over tags. An item shows when its tags make it true (a session also counts its task’s tags).\n\nwork → items tagged #work\nNOT gym → everything without #gym\nwork AND NOT gym → #work, but not #gym\nstudy OR personal → either one\nuntagged → items with no tags at all\n\nNOT goes first, then AND, then OR; use ( ) to change that. & | ! work too. Empty = shows everything.';
const NEW_HELP =
  'Tags a new task gets by itself while this lens is on, when you don’t type a #tag (quick-add, [+ Add task] on a card, a new task from a session).\n\nAny tags. If a new task with them wouldn’t match the rule, you get a warning here: it would vanish the moment you add it. Empty = new tasks start untagged.\n\n[⏬] copies the tags the rule asks for (not the NOT ones).';

/** a small "?" with a longer explanation (hover, or focus with Tab) */
function Help({ text }: { text: string }) {
  return (
    <button className="help-q" data-tip={text} aria-label={text} onClick={(e) => e.preventDefault()}>
      ?
    </button>
  );
}

function TagAdminRow({ tag, lenses, onResult }: { tag: Tag; lenses: Lens[]; onResult: (r: any) => void }) {
  const [name, setName] = useState(tag.name);
  const [sure, setSure] = useState(false);
  useEffect(() => setName(tag.name), [tag.name]);
  return (
    <div className="tag-admin-row">
      <TagChip tag={{ ...tag, name: cleanTagName(name) || tag.name }} />
      <input
        className="tag-name"
        maxLength={TAG_MAX}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => cleanTagName(name) !== tag.name && (cleanTagName(name) ? tagApi.edit(tag.id, { name }).then(onResult) : setName(tag.name))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <SquarePicker value={tag.square} onPick={(square) => tagApi.edit(tag.id, { square }).then(onResult)} label={`Colour of ${tag.name}`} />
      {/* the lens you'll make most: one tag, same name, "new items get" left empty. Taken name = nothing to do */}
      {lenses.some((l) => l.name.toLowerCase() === tag.name.toLowerCase()) ? (
        <button className="btn off" aria-disabled="true" title={`There's already a lens called ${tag.name}`}>
          <span className="dark-emoji">🕶️</span> +
        </button>
      ) : (
        <button className="btn" title={`New lens "${tag.name}" = ${tag.name} OR untagged`} onClick={() => tagApi.saveLens({ name: tag.name, expr: `${tag.name} OR untagged`, newItemsGet: [] }).then(onResult)}>
          <span className="dark-emoji">🕶️</span> +
        </button>
      )}
      <button className="btn danger" onClick={() => (sure ? tagApi.remove(tag.id).then(onResult) : setSure(true))} onMouseLeave={() => setSure(false)}>
        {sure ? 'Delete everywhere? 🗑' : '🗑'}
      </button>
    </div>
  );
}

/** What quick-add will do with your #tags (D-243, D-256): `🟦 study · 🟪 gym (new)`, or the lens's "new items get". */
export function tagHint(names: string[], snap: Pick<Snapshot, 'tags' | 'lenses' | 'lens'> | undefined): { text: string; hidden?: string } | undefined {
  if (!snap) return undefined;
  const lens = snap.lenses.find((l) => l.id === snap.lens);
  const made: Tag[] = [];
  const parts: string[] = [];
  const ids: (string | undefined)[] = [];
  for (const n of names) {
    const t = findTag(snap.tags, n);
    if (t) (parts.push(`${t.square} ${t.name}`), ids.push(t.id));
    else {
      const sq = leastUsedSquare([...snap.tags, ...made]);
      made.push({ id: '', name: n, square: sq });
      parts.push(`${sq} ${n} (new)`);
      ids.push(undefined);
    }
  }
  if (!names.length && lens?.newItemsGet.length) for (const t of byIds(lens.newItemsGet, snap.tags)) parts.push(`${t.square} ${t.name}`);
  // the tags it will really get → would the lens on now hide it? (a new tag can't be in the rule; it only stops "untagged")
  const final = names.length ? ids.map((id, i) => id ?? `new:${names[i]}`) : (lens?.newItemsGet ?? []);
  const hidden = lens && !matches(lens.expr, final) ? lens.name : undefined;
  if (!parts.length && !hidden) return undefined;
  return { text: parts.join(' · '), hidden };
}
