import { creatureName } from '../Pond.tsx';

// 🎮 What every game shares (wiki/games.md). A game is a component that gets its prize animals and calls onPrize(i)
// exactly once, when the player reaches prize i. It never stores anything: leaving = the coin was never spent (D-883).

export interface GameProps {
  /** the animals the server rolled (emoji), in the order the game shows them */
  prizes: string[];
  /** call once, when the player reaches prizes[i]: the server spends the coin then (D-940). `flags`: a 🤫 bonus badge
   * this game earned on the way ('sticky', 'heavy', 'couple', 'lazy', 'lock'); the server ignores any it doesn't know for that game */
  onPrize: (i: number, flags?: string[]) => void;
}

/** the play field in its own px; the canvas scales to fit (.game-canvas) */
export const FW = 720, FH = 560;

export const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

/** "Monkey" for 🐒 (the animal list's name, without the emoji) */
export const nameOf = (emoji: string): string => creatureName(emoji).replace(emoji, '').trim() || emoji;

/** the canvas twin of .dark-emoji: a 1 px edge in the theme's text colour at 70% (a canvas can't read the CSS class) */
export function outline(el: Element): string {
  const hex = getComputedStyle(el).getPropertyValue('--text').trim().replace('#', '');
  const [r, g, b] = hex.length === 6 ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [247, 248, 251];
  const c = `rgba(${r},${g},${b},0.7)`;
  return `drop-shadow(1px 0 0 ${c}) drop-shadow(-1px 0 0 ${c}) drop-shadow(0 1px 0 ${c}) drop-shadow(0 -1px 0 ${c})`;
}

/**
 * An emoji drawn the cheap way: rendered once (with its outline / blur baked in) and then only copied. A canvas `filter`
 * (drop-shadow, blur) is redone from scratch on every draw, and colour emoji are slow to rasterise: done live for every
 * egg and card each frame, that was the lag. Centred on (x, y) like fillText with textAlign center + baseline middle.
 */
const sprites = new Map<string, HTMLCanvasElement>();
export function drawEmoji(ctx: CanvasRenderingContext2D, emoji: string, x: number, y: number, px: number, filter = 'none'): void {
  const size = Math.max(4, Math.round(px));
  const dpr = window.devicePixelRatio || 1;
  const key = `${emoji}|${size}|${filter}|${dpr}`;
  let s = sprites.get(key);
  if (!s) {
    if (sprites.size > 400) sprites.clear(); // a few sizes per animal is normal; this only stops a slow leak
    s = document.createElement('canvas');
    const pad = Math.ceil(size * 0.35) + 8; // room for the outline / blur around the glyph
    s.width = s.height = Math.ceil((size + pad * 2) * dpr);
    const g = s.getContext('2d')!;
    g.scale(dpr, dpr);
    g.filter = filter;
    g.font = `${size}px ${EMOJI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, size / 2 + pad, size / 2 + pad);
    sprites.set(key, s);
  }
  const w = s.width / dpr;
  ctx.drawImage(s, x - w / 2, y - w / 2, w, w);
}

/** sizes the canvas for the screen's pixel ratio; draw in field px after this */
export function setupCanvas(cv: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; dpr: number } {
  const ctx = cv.getContext('2d')!;
  const dpr = window.devicePixelRatio || 1;
  cv.width = FW * dpr;
  cv.height = FH * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, dpr };
}

/** a pointer position in field px */
export function fieldPoint(cv: HTMLCanvasElement, e: { clientX: number; clientY: number }): [number, number] {
  const r = cv.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * FW, ((e.clientY - r.top) / r.height) * FH];
}

/** the board's background: the same soft night-blue gradient in every game */
export function board(ctx: CanvasRenderingContext2D): void {
  const g = ctx.createLinearGradient(0, 0, 0, FH);
  g.addColorStop(0, '#2b3350');
  g.addColorStop(1, '#1c2236');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FW, FH);
}
