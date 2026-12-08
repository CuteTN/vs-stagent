// 🏷️ Tags + 🕶️ lenses (Phase 12, wiki/tags.md, D-234…D-270). Shared by the server and the page.

/** The only tag colours (D-249): a square shown before the name. Same colour twice is fine. */
export const SQUARES = ['🟪', '🟫', '🟥', '🟦', '🟨', '🟧', '🟩'] as const;
export type Square = (typeof SQUARES)[number];
/** CSS class per square (the tint lives in styles.css, readable in every theme) */
export const SQUARE_CLASS: Record<Square, string> = { '🟪': 'sq-purple', '🟫': 'sq-brown', '🟥': 'sq-red', '🟦': 'sq-blue', '🟨': 'sq-yellow', '🟧': 'sq-orange', '🟩': 'sq-green' };
export const isSquare = (x: unknown): x is Square => SQUARES.includes(x as Square);

export interface Tag {
  id: string;
  name: string;
  square: Square;
}

/** A saved filter (D-241): an expression over tags (D-260). Stored with tag ids, so renaming a tag never breaks it. */
export interface Lens {
  id: string;
  name: string;
  expr: Expr | null; // null = empty = always true (D-261)
  newItemsGet: string[]; // tag ids a new task / 💡 Add gets when it has no #tag of its own (D-243, D-264)
}

// ---- 🧮 lens expressions (Phase 12b, D-260…D-263) ---------------------------------------------------------------
/** `untagged` = the system tag (D-262): true when the item has no tags at all (a session: none of its own, none from its task). */
export type Expr = { t: 'tag'; id: string } | { t: 'untagged' } | { t: 'not'; e: Expr } | { t: 'and'; of: Expr[] } | { t: 'or'; of: Expr[] };
export const UNTAGGED = 'untagged';
/** Words a tag can't be called (D-261): they mean something in an expression. */
export const RESERVED = ['and', 'or', 'not', UNTAGGED];
export const DELETED = '⚠️deleted'; // how a tag that was deleted after the lens was written prints (no item has it → false)

/** Does an item with these tags pass? */
export function matches(expr: Expr | null, itemTags: string[]): boolean {
  if (!expr) return true;
  switch (expr.t) {
    case 'tag':
      return itemTags.includes(expr.id);
    case 'untagged':
      return itemTags.length === 0;
    case 'not':
      return !matches(expr.e, itemTags);
    case 'and':
      return expr.of.every((e) => matches(e, itemTags));
    case 'or':
      return expr.of.some((e) => matches(e, itemTags));
  }
}

/** No lens = 🌐 All = everything. Otherwise its expression decides. */
export const shows = (itemTags: string[], lens: Pick<Lens, 'expr'> | undefined): boolean => !lens || matches(lens.expr, itemTags);

/** One piece of the text, with where it is (the ⚙ box colours each one). */
export interface Token {
  kind: 'and' | 'or' | 'not' | '(' | ')' | 'name' | 'bad';
  text: string;
  at: number;
}
const OPS: Record<string, Token['kind']> = { and: 'and', '&': 'and', '&&': 'and', or: 'or', '|': 'or', '||': 'or', not: 'not', '!': 'not' };

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  const re = /\s+|\(|\)|&&?|\|\|?|!|#?[\p{L}\p{N}_-]+|[^\s()&|!]+/gu;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const s = m[0];
    if (/^\s+$/.test(s)) continue;
    const op = OPS[s.toLowerCase()];
    const kind: Token['kind'] = s === '(' || s === ')' ? s : op ? op : /^#?[\p{L}\p{N}_-]+$/u.test(s) ? 'name' : 'bad';
    out.push({ kind, text: s, at: m.index });
  }
  return out;
}

export interface ExprError {
  message: string;
  at: number; // where in the text
  len: number;
}
export type Parsed = { ok: true; expr: Expr | null } | { ok: false; error: ExprError };

/** "work AND (study OR NOT gym)" → an Expr. NOT binds first, then AND, then OR; any case; & | ! too (D-261, D-263). */
export function parseExpr(text: string, tags: Tag[]): Parsed {
  const toks = tokenize(text);
  if (!toks.length) return { ok: true, expr: null };
  let i = 0;
  const end = text.length;
  const fail = (message: string, t?: Token): Parsed => ({ ok: false, error: { message, at: t?.at ?? end, len: t?.text.length ?? 0 } });
  class Stop {
    constructor(public r: Parsed) {}
  }
  const peek = () => toks[i];
  const word = (k: Token['kind']) => ({ and: 'AND', or: 'OR', not: 'NOT', '(': '(', ')': ')', name: 'a tag', bad: '' })[k];

  function atom(): Expr {
    const t = peek();
    if (!t) throw new Stop(fail(i ? `Something is missing after “${toks[i - 1].text}”: a tag or “(”` : 'Type a tag'));
    if (t.kind === '(') {
      i++;
      const e = or();
      if (peek()?.kind !== ')') throw new Stop(fail('A “(” is never closed: add “)”', t));
      i++;
      return e;
    }
    if (t.kind === 'name') {
      i++;
      const name = t.text.replace(/^#/, '');
      if (name.toLowerCase() === UNTAGGED) return { t: 'untagged' };
      const tag = findTag(tags, name);
      if (!tag) throw new Stop(fail(`No tag called “${name}”`, t));
      return { t: 'tag', id: tag.id };
    }
    if (t.kind === 'bad') throw new Stop(fail(t.text === DELETED ? 'A tag in this lens was deleted: take it out' : `“${t.text}” isn't a tag, AND, OR, NOT or a bracket`, t));
    throw new Stop(fail(`Expected a tag here, not ${word(t.kind)}`, t));
  }
  function not(): Expr {
    if (peek()?.kind === 'not') {
      i++;
      return { t: 'not', e: not() };
    }
    return atom();
  }
  function chain(kind: 'and' | 'or', next: () => Expr): Expr {
    const of = [next()];
    while (peek()?.kind === kind) {
      i++;
      of.push(next());
    }
    return of.length === 1 ? of[0] : { t: kind, of };
  }
  const and = () => chain('and', not);
  const or = (): Expr => chain('or', and);

  try {
    const e = or();
    const t = peek();
    if (t) {
      if (t.kind === ')') return fail('This “)” has no “(”', t);
      if (t.kind === 'name' || t.kind === '(' || t.kind === 'not') return fail(`Missing AND or OR before “${t.text}”`, t);
      return fail(`Didn't expect “${t.text}” here`, t);
    }
    return { ok: true, expr: e };
  } catch (x) {
    if (x instanceof Stop) return x.r;
    throw x;
  }
}

/** Back to words (D-263: & | ! show as AND OR NOT), only the brackets that matter. A deleted tag prints as ⚠️deleted. */
export function printExpr(expr: Expr | null, tags: Tag[], parent: 'top' | 'or' | 'and' | 'not' = 'top'): string {
  if (!expr) return '';
  const name = (id: string) => tags.find((t) => t.id === id)?.name ?? DELETED;
  switch (expr.t) {
    case 'tag':
      return name(expr.id);
    case 'untagged':
      return UNTAGGED;
    case 'not':
      return `NOT ${printExpr(expr.e, tags, 'not')}`;
    case 'and': {
      const s = expr.of.map((e) => printExpr(e, tags, 'and')).join(' AND ');
      return parent === 'not' ? `(${s})` : s;
    }
    case 'or': {
      const s = expr.of.map((e) => printExpr(e, tags, 'or')).join(' OR ');
      return parent === 'and' || parent === 'not' ? `(${s})` : s;
    }
  }
}

/** Tags the expression asks FOR (not under a NOT): ⏬ copies these into "new items get". */
export function wantedTags(expr: Expr | null, neg = false): string[] {
  if (!expr) return [];
  if (expr.t === 'tag') return neg ? [] : [expr.id];
  if (expr.t === 'untagged') return [];
  if (expr.t === 'not') return wantedTags(expr.e, !neg);
  return [...new Set(expr.of.flatMap((e) => wantedTags(e, neg)))];
}

/** Every tag id the expression mentions (for "is this tag used in a lens?"). */
export function exprTags(expr: Expr | null): string[] {
  if (!expr) return [];
  if (expr.t === 'tag') return [expr.id];
  if (expr.t === 'untagged') return [];
  if (expr.t === 'not') return exprTags(expr.e);
  return [...new Set(expr.of.flatMap(exprTags))];
}

/** Only shapes we know (state.json is hand-editable): anything else → undefined. */
export function cleanExpr(x: any): Expr | null | undefined {
  if (x === null) return null;
  if (!x || typeof x !== 'object') return undefined;
  if (x.t === 'tag') return typeof x.id === 'string' ? { t: 'tag', id: x.id } : undefined;
  if (x.t === 'untagged') return { t: 'untagged' };
  if (x.t === 'not') {
    const e = cleanExpr(x.e);
    return e ? { t: 'not', e } : undefined;
  }
  if ((x.t === 'and' || x.t === 'or') && Array.isArray(x.of) && x.of.length) {
    const of = x.of.map(cleanExpr);
    return of.every(Boolean) ? { t: x.t, of } : undefined;
  }
  return undefined;
}

/** Longest tag name (the boxes stop there too; `#name` in quick-add matches up to this). */
export const TAG_MAX = 30;

/** "Gym-plan " / "#gym plan" → "gym-plan": what a tag name may be (no spaces: `#name` must work in quick-add). */
export const cleanTagName = (raw: unknown): string =>
  typeof raw === 'string'
    ? raw
        .trim()
        .replace(/^#+/, '')
        .replace(/\s+/g, '-')
        .replace(/[^\p{L}\p{N}_-]/gu, '')
        .slice(0, TAG_MAX)
    : '';
/** `and`, `or`, `not`, `untagged` mean something in a lens expression → not a tag name (D-261) */
export const isReservedName = (name: string): boolean => RESERVED.includes(name.toLowerCase());

// `#study` in a title: starts with a letter, so "issue #123" stays plain text
const HASH = /(^|\s)#(\p{L}[\p{L}\p{N}_-]{0,29})(?=\s|$)/gu;

/** "Read ch. 3 #study by fri" → { title: "Read ch. 3 by fri", names: ["study"] } */
export function parseHashTags(text: string): { title: string; names: string[] } {
  const names: string[] = [];
  const title = text
    .replace(HASH, (_, pre: string, name: string) => (names.push(name), pre))
    .replace(/\s+/g, ' ')
    .trim();
  return { title, names: [...new Set(names.map((n) => n.toLowerCase()))] };
}

export const findTag = (tags: Tag[], name: string): Tag | undefined => {
  const n = cleanTagName(name).toLowerCase();
  return tags.find((t) => t.name.toLowerCase() === n);
};

/** A tag made without the picker, by quick-add (D-256): the square the fewest tags use; a tie → the first in order. */
export function leastUsedSquare(tags: Tag[]): Square {
  const n = (s: Square) => tags.filter((t) => t.square === s).length;
  return SQUARES.reduce((best, s) => (n(s) < n(best) ? s : best), SQUARES[0]);
}
