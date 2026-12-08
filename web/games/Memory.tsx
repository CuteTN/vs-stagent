import { useEffect, useRef } from 'react';
import { drawEmoji, board, EMOJI_FONT, FH, FW, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';

// ---- 🧠 Memory Pairs (D-931) ---------------------------------------------------------------------------------------
// A match sends that pair away; the LAST animal left unmatched is the prize, so the player aims by never matching it.
const COLS = 5, CW = 100, CH = 100, GAP = 14;
const GX0 = (FW - COLS * CW - (COLS - 1) * GAP) / 2, GY0 = 112;
const LEGEND_Y = 38, LEGEND_STEP = 112;
// seconds: a flip is edge-on halfway; a miss stays up long enough to read both; a swap is slow enough to follow by eye
const FLIP_S = 0.28, MATCH_S = 0.35, PEEK_S = 0.8, FLY_S = 0.5, SWAP_S = 0.5, WIN_S = 0.9;
const FILLERS = ['🍃', '🍂', '🪨', '🌼', '🍄'];

interface Card {
  /** prize index for animal cards (only for the name), prizes.length + k for fillers; matching goes by emoji */
  pair: number;
  emoji: string;
  animal: boolean;
  slot: number;
  /** 0 = face down, 1 = face up; it eases toward `up` */
  f: number;
  up: boolean;
  /** 0..1 while flying away after a match */
  gone: number;
  leaving: boolean;
  slide?: { from: number; side: number };
}

type Phase = 'idle' | 'look' | 'back' | 'swap' | 'fly' | 'won';

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const slotXY = (s: number): [number, number] => [GX0 + (s % COLS) * (CW + GAP) + CW / 2, GY0 + Math.floor(s / COLS) * (CH + GAP) + CH / 2];

/** a card's soft shadow, blurred once and reused (it squashes with the card in a flip, like the card itself) */
const SH_PAD = 18;
let shadow: HTMLCanvasElement | undefined;
function cardShadow(): HTMLCanvasElement {
  if (shadow) return shadow;
  const dpr = window.devicePixelRatio || 1;
  shadow = document.createElement('canvas');
  shadow.width = Math.ceil((CW + SH_PAD * 2) * dpr);
  shadow.height = Math.ceil((CH + SH_PAD * 2) * dpr);
  const g = shadow.getContext('2d')!;
  g.scale(dpr, dpr);
  g.filter = 'blur(6px)';
  g.fillStyle = 'rgba(8,10,20,0.45)';
  g.beginPath();
  g.roundRect(SH_PAD, SH_PAD, CW, CH, 14);
  g.fill();
  return shadow;
}

export function MemoryPairs({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const n = prizes.length;
    const names = prizes.map(nameOf);
    const fillers = FILLERS.slice(0, Math.max(0, 10 - n));
    const kinds: Omit<Card, 'slot'>[] = [];
    const add = (pair: number, emoji: string, animal: boolean) => {
      for (let k = 0; k < 2; k++) kinds.push({ pair, emoji, animal, f: 0, up: false, gone: 0, leaving: false });
    };
    prizes.forEach((e, i) => add(i, e, true));
    fillers.forEach((e, k) => add(n + k, e, false));
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    const cards: Card[] = kinds.map((c, slot) => ({ ...c, slot }));

    let phase: Phase = 'idle', pt = 0, time = 0;
    let open: Card[] = [];
    let winner = -1, paid = false, couple = false;
    let hover: Card | undefined;
    let raf = 0, last = performance.now();

    const cardAt = (x: number, y: number) =>
      cards.find((c) => {
        if (c.leaving) return false;
        const [cx, cy] = slotXY(c.slot);
        return Math.abs(x - cx) <= CW / 2 && Math.abs(y - cy) <= CH / 2;
      });
    const click = (e: PointerEvent) => {
      if (phase !== 'idle') return;
      const [x, y] = fieldPoint(cv, e);
      const c = cardAt(x, y);
      if (!c || c.up) return;
      c.up = true;
      open.push(c);
      if (open.length === 2) (phase = 'look'), (pt = 0);
    };
    const move = (e: PointerEvent) => {
      const [x, y] = fieldPoint(cv, e);
      hover = cardAt(x, y);
    };
    const leave = () => (hover = undefined);
    cv.addEventListener('pointerdown', click);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerleave', leave);

    // twins: any 2 cards of one emoji match, and each match retires that emoji's lowest prize index still in play
    const retired = new Set<number>();
    const firstLeft = (emoji: string) => prizes.findIndex((e, i) => e === emoji && !retired.has(i));

    const step = (dt: number) => {
      for (const c of cards) {
        c.f = c.up ? Math.min(1, c.f + dt / FLIP_S) : Math.max(0, c.f - dt / FLIP_S);
        if (c.leaving) c.gone = Math.min(1, c.gone + dt / FLY_S);
      }
      pt += dt;
      if (phase === 'look') {
        const [a, b] = open;
        if (a.emoji === b.emoji && pt > FLIP_S + MATCH_S) {
          a.leaving = b.leaving = true;
          if (a.animal) retired.add(firstLeft(a.emoji));
          open = [];
          (phase = 'fly'), (pt = 0);
        } else if (a.emoji !== b.emoji && pt > FLIP_S + PEEK_S) {
          a.up = b.up = false;
          open = [];
          (phase = 'back'), (pt = 0);
        }
      } else if (phase === 'back' && pt > FLIP_S) {
        // a miss costs a swap: what the player remembered about two cards goes stale (never a game over, D-927)
        const live = cards.filter((c) => !c.leaving);
        const a = live.splice(Math.floor(Math.random() * live.length), 1)[0];
        const b = live[Math.floor(Math.random() * live.length)];
        a.slide = { from: a.slot, side: 1 };
        b.slide = { from: b.slot, side: -1 };
        [a.slot, b.slot] = [b.slot, a.slot];
        (phase = 'swap'), (pt = 0);
      } else if (phase === 'swap' && pt > SWAP_S) {
        for (const c of cards) c.slide = undefined;
        phase = 'idle';
      } else if (phase === 'fly' && pt > FLY_S) {
        // 🤫 only 4 cards on the table, and they're 2 different animal pairs: kept both to the very end
        const table = cards.filter((c) => !c.leaving);
        if (table.length === 4 && table.every((c) => c.animal) && new Set(table.map((c) => c.emoji)).size === 2) couple = true;
        const left = cards.filter((c) => c.animal && !c.leaving);
        if (left.length === 2 && left[0].emoji === left[1].emoji) {
          winner = firstLeft(left[0].emoji);
          for (const c of left) c.up = true;
          (phase = 'won'), (pt = 0);
        } else phase = 'idle';
      } else if (phase === 'won' && !paid && pt > FLIP_S + WIN_S) {
        paid = true; // a beat to see it face up and glowing, then the coin is spent exactly once
        done.current(winner, couple ? ['couple'] : []);
      }
    };

    const drawCard = (c: Card) => {
      let [x, y] = slotXY(c.slot);
      if (c.slide) {
        // eased slide on a gentle arc, the two cards bowing opposite ways so they visibly pass each other
        const [fx, fy] = slotXY(c.slide.from);
        const t = ease(Math.min(1, pt / SWAP_S));
        const dx = x - fx, dy = y - fy, len = Math.hypot(dx, dy) || 1;
        const bow = Math.sin(Math.PI * t) * 22 * c.slide.side;
        x = fx + dx * t - (dy / len) * bow;
        y = fy + dy * t + (dx / len) * bow;
      }
      const lift = hover === c && phase === 'idle' && !c.up ? 3 : 0;
      const sx = Math.max(0.02, Math.abs(Math.cos(c.f * Math.PI)));
      const face = c.f > 0.5;
      ctx.save();
      ctx.globalAlpha = 1 - c.gone;
      ctx.translate(x, y - lift - ease(c.gone) * 34);
      ctx.scale(sx, 1);
      const win = phase === 'won' && c.animal && !c.leaving;
      if (win) {
        ctx.shadowColor = `rgba(255,214,120,${0.6 + Math.sin(time * 6) * 0.25})`;
        ctx.shadowBlur = 26;
      } else ctx.drawImage(cardShadow(), -CW / 2 - SH_PAD, -CH / 2 - SH_PAD + 4 + lift, CW + SH_PAD * 2, CH + SH_PAD * 2); // a live shadowBlur on 20 cards every frame was the lag
      const g = ctx.createLinearGradient(0, -CH / 2, 0, CH / 2);
      if (face) g.addColorStop(0, '#4d5785'), g.addColorStop(1, '#3b446b');
      else g.addColorStop(0, '#6a5fb0'), g.addColorStop(1, '#4a4489');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-CW / 2, -CH / 2, CW, CH, 14);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.5;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (face) {
        ctx.strokeStyle = win ? 'rgba(255,220,140,0.95)' : c.animal ? 'rgba(255,214,140,0.5)' : 'rgba(255,255,255,0.12)';
        ctx.stroke();
        ctx.font = `48px ${EMOJI_FONT}`;
        drawEmoji(ctx, c.emoji, 0, c.animal ? -8 : 2, 48, OUTLINE);
        if (c.animal) {
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillStyle = '#cdd2dd';
          ctx.fillText(names[c.pair], 0, CH / 2 - 14);
        }
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.roundRect(-CW / 2 + 7, -CH / 2 + 7, CW - 14, CH - 14, 9);
        ctx.stroke();
        ctx.font = '22px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillText('✦', 0, 1);
      }
      ctx.restore();
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      board(ctx);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // the legend: who is still in the game (greyed = matched = gone)
      const lx0 = FW / 2 - ((n - 1) * LEGEND_STEP) / 2;
      prizes.forEach((emoji, i) => {
        const x = lx0 + i * LEGEND_STEP;
        const gone = retired.has(i), win = winner === i;
        if (win) {
          const glow = ctx.createRadialGradient(x, LEGEND_Y, 4, x, LEGEND_Y, 40);
          glow.addColorStop(0, 'rgba(255,230,140,0.55)');
          glow.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, LEGEND_Y, 40, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = gone ? 0.25 : 1;
        ctx.font = `28px ${EMOJI_FONT}`;
        drawEmoji(ctx, emoji, x, LEGEND_Y, 28, OUTLINE);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = '#cdd2dd';
        ctx.fillText(names[i], x, LEGEND_Y + 27);
        ctx.globalAlpha = 1;
      });
      // sliding cards last, so they pass over the rest
      for (const c of cards) if (!c.slide && c.gone < 1) drawCard(c);
      for (const c of cards) if (c.slide) drawCard(c);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); // never negative: the first rAF stamp can predate setup
      last = now;
      time += dt;
      step(dt);
      draw();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', click);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerleave', leave);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" style={{ cursor: 'pointer' }} />;
}
