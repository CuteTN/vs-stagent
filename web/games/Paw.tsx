import { useEffect, useRef } from 'react';
import { emit } from '../events.ts';
import { board, drawEmoji, FW, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';

// ---- 🐾 Paw Swap (wiki/games.md, Phase 28: D-1035…D-1043) --------------------------------------------------------
// The match-3 genre, our own take: an 8 × 8 board of the 5 prize animals only (D-1037). Swap 2 neighbours to line up
// 3+ of one animal; every popped tile counts for its animal and the first to 30 is yours (D-1038). A swap that lines up
// nothing just swaps back (D-1039). Lines made by falling tiles pop and count too (D-1040). Specials go off at once
// (D-1041): 4 in a line clears its row / column, 5 clears every tile of that animal, a cross or an L clears the 3 × 3
// square round its corner; one per group, the biggest wins (D-1043).
// Tiles are told apart by prize index (each its own colour), not by emoji: two prizes may be the same animal.

const N = 8, TS = 56, BX = (FW - N * TS) / 2, BY = 96;
const GOAL = 30;
// hues spread round the wheel (~350° crimson · 55° lemon · 145° green · 205° sky · 265° violet · 320° pink): a salmon red
// and an amber yellow both went brown on the dark board and were hard to tell apart
const COLORS = ['#ff4d6d', '#ffe03d', '#3ddc84', '#38b6ff', '#a78bfa', '#f472d0'];
const SWAP_S = 0.17, CLEAR_S = 0.26, SHUFFLE_S = 0.5, WIN_S = 1.1, GRAVITY = 3200;
const LEGEND_Y = 22;

interface Tile { k: number; dy: number; vy: number }
interface Pop { k: number; r: number; c: number; t: number }
type Pos = [number, number]; // [row, col]
type Phase = 'idle' | 'swap' | 'back' | 'clear' | 'fall' | 'shuffle' | 'won';
interface Run { k: number; dir: 'h' | 'v'; cells: Pos[] }

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const key = ([r, c]: Pos) => r * N + c;

export function PawSwap({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const K = prizes.length;
    const names = prizes.map(nameOf);
    const counts = prizes.map(() => 0);
    const rnd = () => Math.floor(Math.random() * K);

    // ---- the board ----
    let grid: (Tile | null)[][] = [];
    const at = (r: number, c: number) => (r >= 0 && r < N && c >= 0 && c < N ? grid[r][c] : null);

    /** every straight run of 3+ of one animal */
    const runs = (): Run[] => {
      const out: Run[] = [];
      for (const dir of ['h', 'v'] as const)
        for (let a = 0; a < N; a++) {
          let start = 0;
          for (let b = 1; b <= N; b++) {
            const cur = dir === 'h' ? at(a, b) : at(b, a), first = dir === 'h' ? at(a, start) : at(start, a);
            if (b < N && cur && first && cur.k === first.k) continue;
            if (b - start >= 3 && first) out.push({ k: first.k, dir, cells: Array.from({ length: b - start }, (_, i): Pos => (dir === 'h' ? [a, start + i] : [start + i, a])) });
            start = b;
          }
        }
      return out;
    };

    /** a fresh board: no line already made, and at least one move */
    const fill = () => {
      for (let tries = 0; tries < 50; tries++) {
        grid = Array.from({ length: N }, () => Array<Tile | null>(N).fill(null));
        for (let r = 0; r < N; r++)
          for (let c = 0; c < N; c++) {
            let k = rnd();
            for (let g = 0; g < 10; g++) {
              const row = c >= 2 && at(r, c - 1)?.k === k && at(r, c - 2)?.k === k;
              const col = r >= 2 && at(r - 1, c)?.k === k && at(r - 2, c)?.k === k;
              if (!row && !col) break;
              k = rnd();
            }
            grid[r][c] = { k, dy: 0, vy: 0 };
          }
        if (!runs().length && hasMove()) return;
      }
    };

    const swapCells = (a: Pos, b: Pos) => ([grid[a[0]][a[1]], grid[b[0]][b[1]]] = [grid[b[0]][b[1]], grid[a[0]][a[1]]]);
    const hasMove = () => {
      for (let r = 0; r < N; r++)
        for (let c = 0; c < N; c++)
          for (const b of [[r, c + 1], [r + 1, c]] as Pos[]) {
            if (b[0] >= N || b[1] >= N) continue;
            swapCells([r, c], b);
            const ok = runs().length > 0;
            swapCells([r, c], b);
            if (ok) return true;
          }
      return false;
    };

    // ---- the game ----
    let phase: Phase = 'idle', pt = 0, time = 0;
    let swapping: { a: Pos; b: Pos } | undefined;
    let swappedKinds: number[] = [];
    let sel: Pos | undefined, drag: { from: Pos; x: number; y: number } | undefined, hover: Pos | undefined;
    let winner = -1, paid = false;
    const pops: Pop[] = [];
    const told = new Set<string>(); // 🤫 each secret's event once per game is plenty
    const secret = (type: 'game:linecut' | 'game:wipeout' | 'game:kaboom') => {
      if (!told.has(type)) told.add(type), emit({ type });
    };

    /** pop every group of lines; returns false when there was nothing to pop */
    const resolve = (): boolean => {
      const all = runs();
      if (!all.length) return false;
      // groups: runs that share a cell (a cross, an L, a T) go off as one
      const groups: Run[][] = [];
      for (const run of all) {
        const ks = new Set(run.cells.map(key));
        const joined = groups.filter((g) => g.some((o) => o.cells.some((p) => ks.has(key(p)))));
        const merged = [run, ...joined.flat()];
        for (const g of joined) groups.splice(groups.indexOf(g), 1);
        groups.push(merged);
      }
      const clear = new Map<number, Pos>();
      const add = (p: Pos) => at(p[0], p[1]) && clear.set(key(p), p);
      for (const g of groups) {
        g.forEach((run) => run.cells.forEach(add));
        const k = g[0].k;
        const five = g.some((run) => run.cells.length >= 5);
        const hs = new Set(g.filter((run) => run.dir === 'h').flatMap((run) => run.cells.map(key)));
        const corner = g.filter((run) => run.dir === 'v').flatMap((run) => run.cells).find((p) => hs.has(key(p)));
        const four = g.find((run) => run.cells.length === 4);
        // one special per group, the biggest wins (D-1043): 5-line, then 💣 cross / L, then 4-line
        if (five) {
          for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (at(r, c)?.k === k) add([r, c]);
          secret('game:wipeout');
        } else if (corner) {
          for (let r = corner[0] - 1; r <= corner[0] + 1; r++) for (let c = corner[1] - 1; c <= corner[1] + 1; c++) add([r, c]);
          secret('game:kaboom');
        } else if (four) {
          const [r0, c0] = four.cells[0];
          for (let i = 0; i < N; i++) add(four.dir === 'h' ? [r0, i] : [i, c0]);
          secret('game:linecut');
        }
      }
      for (const p of clear.values()) {
        const t = grid[p[0]][p[1]]!;
        counts[t.k]++;
        pops.push({ k: t.k, r: p[0], c: p[1], t: 0 });
        grid[p[0]][p[1]] = null;
      }
      // the first to 30 is yours; reached together → the most popped, then the animal you just swapped
      const top = counts.map((n, i) => ({ n, i })).filter((x) => x.n >= GOAL);
      if (top.length) {
        top.sort((a, b) => b.n - a.n || Number(swappedKinds.includes(b.i)) - Number(swappedKinds.includes(a.i)) || a.i - b.i);
        winner = top[0].i;
        (phase = 'won'), (pt = 0);
      } else (phase = 'clear'), (pt = 0);
      return true;
    };

    /** tiles fall into the gaps, new ones drop in from above the board */
    const collapse = () => {
      for (let c = 0; c < N; c++) {
        let w = N - 1;
        for (let r = N - 1; r >= 0; r--) {
          const t = grid[r][c];
          if (!t) continue;
          if (w !== r) (t.dy += (w - r) * TS), (grid[w][c] = t), (grid[r][c] = null);
          w--;
        }
        const missing = w + 1;
        for (let r = w; r >= 0; r--) grid[r][c] = { k: rnd(), dy: missing * TS + 12, vy: 0 };
      }
      (phase = 'fall'), (pt = 0);
    };

    /** nothing left to pop: carry on, or reshuffle a stuck board (not a miss, nothing counts) */
    const settle = () => {
      if (resolve()) return;
      if (hasMove()) return void (phase = 'idle');
      (phase = 'shuffle'), (pt = 0);
    };
    const reshuffle = () => {
      const ks = grid.flat().map((t) => t!.k);
      for (let tries = 0; tries < 200; tries++) {
        for (let i = ks.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [ks[i], ks[j]] = [ks[j], ks[i]];
        }
        grid = Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => ({ k: ks[r * N + c], dy: 0, vy: 0 })));
        if (!runs().length && hasMove()) return;
      }
      fill();
    };

    const trySwap = (a: Pos, b: Pos) => {
      if (phase !== 'idle' || Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return;
      swappedKinds = [at(a[0], a[1])!.k, at(b[0], b[1])!.k];
      swapCells(a, b);
      swapping = { a, b };
      (phase = 'swap'), (pt = 0);
      sel = undefined;
    };

    // ---- input: click a tile then a neighbour, or drag one onto a neighbour (D-1043) ----
    const cellAt = (x: number, y: number): Pos | undefined => {
      const c = Math.floor((x - BX) / TS), r = Math.floor((y - BY) / TS);
      return r >= 0 && r < N && c >= 0 && c < N ? [r, c] : undefined;
    };
    const down = (e: PointerEvent) => {
      if (phase !== 'idle') return;
      const [x, y] = fieldPoint(cv, e);
      const p = cellAt(x, y);
      if (!p) return void (sel = undefined);
      if (sel && Math.abs(sel[0] - p[0]) + Math.abs(sel[1] - p[1]) === 1) return trySwap(sel, p);
      sel = sel && key(sel) === key(p) ? undefined : p;
      drag = { from: p, x, y };
      cv.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const [x, y] = fieldPoint(cv, e);
      hover = cellAt(x, y);
      if (!drag || phase !== 'idle') return;
      const dx = x - drag.x, dy = y - drag.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < TS * 0.42) return;
      const [r, c] = drag.from;
      const to: Pos = Math.abs(dx) > Math.abs(dy) ? [r, c + Math.sign(dx)] : [r + Math.sign(dy), c];
      drag = undefined;
      if (to[0] >= 0 && to[0] < N && to[1] >= 0 && to[1] < N) trySwap([r, c], to);
    };
    const up = () => (drag = undefined);
    const leave = () => (hover = undefined);
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', leave);

    fill();

    const step = (dt: number) => {
      pt += dt;
      for (const p of pops) p.t += dt;
      for (let i = pops.length - 1; i >= 0; i--) if (pops[i].t > CLEAR_S * 1.6) pops.splice(i, 1);
      if (phase === 'swap' && pt >= SWAP_S) {
        if (!resolve()) {
          // lined up nothing: it just swaps back, nothing else moves (D-1039)
          swapCells(swapping!.a, swapping!.b);
          (phase = 'back'), (pt = 0);
        } else swapping = undefined;
      } else if (phase === 'back' && pt >= SWAP_S) {
        swapping = undefined;
        phase = 'idle';
      } else if (phase === 'clear' && pt >= CLEAR_S) collapse();
      else if (phase === 'fall') {
        let moving = false;
        for (const row of grid)
          for (const t of row) {
            if (!t || t.dy <= 0) continue;
            t.vy += GRAVITY * dt;
            t.dy = Math.max(0, t.dy - t.vy * dt);
            if (t.dy === 0) t.vy = 0;
            else moving = true;
          }
        if (!moving) settle();
      } else if (phase === 'shuffle') {
        if (pt >= SHUFFLE_S / 2 && pt - dt < SHUFFLE_S / 2) reshuffle();
        if (pt >= SHUFFLE_S) settle();
      } else if (phase === 'won' && !paid && pt > WIN_S) {
        paid = true; // a beat to see whose bar filled up, then the coin is spent exactly once
        done.current(winner);
      }
    };

    // ---- drawing ----
    const tileXY = (r: number, c: number): [number, number] => [BX + c * TS + TS / 2, BY + r * TS + TS / 2];
    const drawTile = (k: number, x: number, y: number, scale = 1, alpha = 1, ring?: string) => {
      const s = (TS - 6) * scale;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = COLORS[k % COLORS.length] + '70'; // strong enough that the colour still reads on the dark board
      ctx.strokeStyle = ring ?? COLORS[k % COLORS.length];
      ctx.lineWidth = ring ? 3 : 1.5;
      ctx.beginPath();
      ctx.roundRect(x - s / 2, y - s / 2, s, s, 10 * scale);
      ctx.fill();
      ctx.stroke();
      drawEmoji(ctx, prizes[k], x, y + 1, 32 * scale, OUTLINE);
      ctx.globalAlpha = 1;
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      board(ctx);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // the score row: a bar per animal, `18 / 30`
      const colW = FW / K;
      prizes.forEach((emoji, i) => {
        const cx = colW * (i + 0.5), w = Math.min(104, colW - 26);
        const win = winner === i;
        if (win) {
          const glow = ctx.createRadialGradient(cx, LEGEND_Y + 18, 4, cx, LEGEND_Y + 18, 62);
          glow.addColorStop(0, 'rgba(255,230,140,0.5)');
          glow.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(cx - 64, LEGEND_Y - 30, 128, 100);
        }
        drawEmoji(ctx, emoji, cx - w / 2 + 12, LEGEND_Y + 4, 24, OUTLINE);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = '#cdd2dd';
        ctx.textAlign = 'left';
        ctx.fillText(names[i], cx - w / 2 + 30, LEGEND_Y + 4);
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.roundRect(cx - w / 2, LEGEND_Y + 24, w, 9, 5);
        ctx.fill();
        ctx.fillStyle = win ? '#ffe08a' : COLORS[i % COLORS.length];
        ctx.beginPath();
        ctx.roundRect(cx - w / 2, LEGEND_Y + 24, Math.max(9, (w * Math.min(GOAL, counts[i])) / GOAL), 9, 5);
        ctx.fill();
        ctx.fillStyle = '#cdd2dd';
        ctx.fillText(`${Math.min(GOAL, counts[i])} / ${GOAL}`, cx, LEGEND_Y + 46);
      });
      // the board's well
      ctx.fillStyle = 'rgba(10,14,28,0.35)';
      ctx.beginPath();
      ctx.roundRect(BX - 8, BY - 8, N * TS + 16, N * TS + 16, 14);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.rect(BX - 8, BY - 4, N * TS + 16, N * TS + 12); // falling tiles appear from the top edge, not over the score row
      ctx.clip();
      const shuffleA = phase === 'shuffle' ? Math.abs(Math.cos((pt / SHUFFLE_S) * Math.PI)) : 1;
      const sw = swapping && (phase === 'swap' || phase === 'back') ? ease(Math.min(1, pt / SWAP_S)) : 1;
      for (let r = 0; r < N; r++)
        for (let c = 0; c < N; c++) {
          const t = grid[r][c];
          if (!t) continue;
          let [x, y] = tileXY(r, c);
          y -= t.dy;
          if (swapping && sw < 1) {
            // the two swapped tiles slide from where they were (each now sits in the other's cell)
            const { a, b } = swapping;
            const here = key([r, c]), other = here === key(a) ? b : here === key(b) ? a : undefined;
            if (other) {
              const [ox, oy] = tileXY(other[0], other[1]);
              (x = ox + (x - ox) * sw), (y = oy + (y - oy) * sw);
            }
          }
          const selected = sel && key(sel) === key([r, c]);
          const hov = phase === 'idle' && hover && key(hover) === key([r, c]);
          drawTile(t.k, x, y, selected ? 1.06 : hov ? 1.03 : 1, shuffleA, selected ? '#f7f8fb' : undefined);
        }
      for (const p of pops) {
        const [x, y] = tileXY(p.r, p.c);
        const f = Math.min(1, p.t / CLEAR_S);
        drawTile(p.k, x, y, 1 + f * 0.35, 1 - f);
      }
      ctx.restore();
    };

    let raf = 0, last = performance.now();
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
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      cv.removeEventListener('pointerleave', leave);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" style={{ cursor: 'pointer', touchAction: 'none' }} />;
}
