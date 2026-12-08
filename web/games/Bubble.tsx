import { useEffect, useRef } from 'react';
import { drawEmoji, EMOJI_FONT, FH, FW, board, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';
import { emit } from '../events.ts';

// ---- 🫧 Bubble Shooter (D-932, D-935) ------------------------------------------------------------------------------
// A hex grid: even rows hold 20 bubbles, odd rows 19 shifted half a bubble right.
const R = 18, D = R * 2, RH = R * Math.sqrt(3), TOP = 8;
// 11 filled rows (the top 2 shared with the animals), 5 colours, few clumps: a greedy bot needs ~20 shots (3…50),
// a person a minute or two. 4 colours or big clumps let one lucky pop chain right up to an animal (bot median 4)
const ROWS = 16, FILL_ROWS = 11, LIMIT_ROW = 13;
const COLORS = ['#ff6b77', '#ffd23f', '#7ce394', '#4cc3ff', '#c3b5ff'];
// a new bubble copies a neighbour's colour this often: small clumps make pops findable without making them free
const CLUMP = 0.1;
const LX = FW / 2, LY = 512, SPEED = 980, STEP = 4;
/** 🤫 bubbles gone in one shot (popped + dropped) for the Vicenary Visionary Popper badge */
const BIG_POP = 20;
const AIM_LEN = 130; // how far the aim line reaches from the launcher (field px)
// a bit under a full diameter, so a shot can slip through a gap that looks open
const HIT = D * 0.8;
const ANIMAL_R = 36, MIN_ANGLE = 0.14, CELEBRATE = 0.9;
const LIMIT_Y = TOP + R + LIMIT_ROW * RH + R + 4;

const cols = (r: number) => (r % 2 ? 19 : 20);
const cx = (r: number, c: number) => R + c * D + (r % 2 ? R : 0);
const cy = (r: number) => TOP + R + r * RH;

/** k = colour index, or -1 for a piece of an animal's bubble (a = which animal); ox/oy ease a just-stuck shot into its cell */
interface Cell { k: number; a: number; ox: number; oy: number }
type Grid = (Cell | null)[][];
type RC = [number, number];
interface Shot { x: number; y: number; dx: number; dy: number; bounces: number }

function nbrs(r: number, c: number): RC[] {
  const s = r % 2 ? 0 : -1; // which of the two cells above/below sit to the left depends on the row's shift
  const out: RC[] = [[r, c - 1], [r, c + 1], [r - 1, c + s], [r - 1, c + s + 1], [r + 1, c + s], [r + 1, c + s + 1]];
  return out.filter(([a, b]) => a >= 0 && a < ROWS && b >= 0 && b < cols(a));
}

/** an animal fills a triangle of 3 cells (2 on the ceiling, 1 under them) so its big bubble has real neighbours to pop */
function animalCells(i: number, n: number): { cells: RC[]; x: number; y: number } {
  const c = Math.max(0, Math.min(17, Math.round(((FW / n) * (i + 0.5) - 2 * R) / D)));
  return { cells: [[0, c], [0, c + 1], [1, c]], x: 2 * R + c * D, y: (2 * cy(0) + cy(1)) / 3 };
}

function makeGrid(n: number): Grid {
  const g: Grid = Array.from({ length: ROWS }, (_, r) => Array.from({ length: cols(r) }, () => null));
  for (let i = 0; i < n; i++) for (const [r, c] of animalCells(i, n).cells) g[r][c] = { k: -1, a: i, ox: 0, oy: 0 };
  for (let r = 0; r < FILL_ROWS; r++)
    for (let c = 0; c < cols(r); c++) {
      if (g[r][c]) continue;
      const near = nbrs(r, c).map(([a, b]) => g[a][b]).filter((x): x is Cell => !!x && x.k >= 0);
      const k = near.length && Math.random() < CLUMP ? near[Math.floor(Math.random() * near.length)].k : Math.floor(Math.random() * COLORS.length);
      g[r][c] = { k, a: -1, ox: 0, oy: 0 };
    }
  return g;
}

const rowAt = (y: number) => Math.max(0, Math.min(ROWS - 1, Math.round((y - TOP - R) / RH)));

function touching(g: Grid, x: number, y: number): boolean {
  if (y <= cy(0)) return true;
  const rr = rowAt(y);
  for (let r = Math.max(0, rr - 1); r <= Math.min(ROWS - 1, rr + 1); r++)
    for (let c = 0; c < cols(r); c++) if (g[r][c] && Math.hypot(cx(r, c) - x, cy(r) - y) < HIT) return true;
  return false;
}

/** moves the shot `dist` px in small steps (a fast shot must never skip through a bubble); true once it touches */
function advance(g: Grid, s: Shot, dist: number): boolean {
  const n = Math.max(1, Math.ceil(dist / STEP));
  for (let i = 0; i < n; i++) {
    s.x += (s.dx * dist) / n;
    s.y += (s.dy * dist) / n;
    if (s.x < R) (s.x = 2 * R - s.x), (s.dx = Math.abs(s.dx)), s.bounces++;
    if (s.x > FW - R) (s.x = 2 * (FW - R) - s.x), (s.dx = -Math.abs(s.dx)), s.bounces++;
    if (touching(g, s.x, s.y)) return true;
  }
  return false;
}

/** the free cell nearest to where the shot stopped, that can hold a bubble (on the ceiling or touching one) */
function snap(g: Grid, x: number, y: number): RC {
  let best: RC = [0, 0], bd = Infinity;
  const rr = rowAt(y);
  // the near rows almost always have one; the full sweep is only a safety net
  for (const [r0, r1] of [[rr - 1, rr + 1], [0, ROWS - 1]]) {
    for (let r = Math.max(0, r0); r <= Math.min(ROWS - 1, r1); r++)
      for (let c = 0; c < cols(r); c++) {
        if (g[r][c] || (r > 0 && !nbrs(r, c).some(([a, b]) => g[a][b]))) continue;
        const d = Math.hypot(cx(r, c) - x, cy(r) - y);
        if (d < bd) (bd = d), (best = [r, c]);
      }
    if (bd < Infinity) break;
  }
  return best;
}

interface Spot { x: number; y: number; k: number }
interface Settled { popped: Spot[]; dropped: Spot[]; freed: number[] }

/** puts colour k at (r, c) and plays out the classic rules; mutates the grid */
function settle(g: Grid, r: number, c: number, k: number): Settled {
  const out: Settled = { popped: [], dropped: [], freed: [] };
  // below the limit line it just falls away, breaking nothing: wrong shots never end the game (D-935)
  if (r > LIMIT_ROW) return out.dropped.push({ x: cx(r, c), y: cy(r), k }), out;
  g[r][c] = { k, a: -1, ox: 0, oy: 0 };
  const seen = new Set([r * 100 + c]);
  const group: RC[] = [[r, c]];
  for (let i = 0; i < group.length; i++)
    for (const [a, b] of nbrs(...group[i]))
      if (!seen.has(a * 100 + b) && g[a][b]?.k === k) seen.add(a * 100 + b), group.push([a, b]);
  if (group.length < 3) return out;
  for (const [a, b] of group) {
    g[a][b] = null;
    out.popped.push({ x: cx(a, b), y: cy(a), k });
    for (const [p, q] of nbrs(a, b)) {
      const n = g[p][q];
      if (n && n.a >= 0 && !out.freed.includes(n.a)) out.freed.push(n.a);
    }
  }
  // whatever no longer hangs from the ceiling drops (animals sit on the ceiling, so they hold their neighbours up too)
  const held = new Set<number>();
  const q: RC[] = [];
  for (let c0 = 0; c0 < cols(0); c0++) if (g[0][c0]) held.add(c0), q.push([0, c0]);
  for (let i = 0; i < q.length; i++)
    for (const [a, b] of nbrs(...q[i])) if (g[a][b] && !held.has(a * 100 + b)) held.add(a * 100 + b), q.push([a, b]);
  for (let a = 0; a < ROWS; a++)
    for (let b = 0; b < cols(a); b++) {
      const n = g[a][b];
      if (n && n.a < 0 && !held.has(a * 100 + b)) out.dropped.push({ x: cx(a, b), y: cy(a), k: n.k }), (g[a][b] = null);
    }
  return out;
}

function boardColours(g: Grid): number[] {
  const s = new Set<number>();
  for (const row of g) for (const n of row) if (n && n.k >= 0) s.add(n.k);
  return [...s];
}

const pickColour = (g: Grid) => {
  const on = boardColours(g);
  return on.length ? on[Math.floor(Math.random() * on.length)] : Math.floor(Math.random() * COLORS.length);
};

function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}

/** one glossy bubble per colour, drawn once at screen resolution (a gradient per bubble per frame is wasted work) */
function sprite(colour: string, dpr: number): HTMLCanvasElement {
  const S = D + 4;
  const cv = document.createElement('canvas');
  cv.width = cv.height = Math.ceil(S * dpr);
  const c = cv.getContext('2d')!;
  c.scale(dpr, dpr);
  const m = S / 2;
  const g = c.createRadialGradient(m - R * 0.35, m - R * 0.4, 1, m, m, R * 1.15);
  g.addColorStop(0, mix(colour, '#ffffff', 0.55));
  g.addColorStop(0.45, colour);
  g.addColorStop(1, mix(colour, '#1c2236', 0.4));
  c.fillStyle = g;
  c.beginPath();
  c.arc(m, m, R - 0.5, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(15,18,30,0.25)';
  c.lineWidth = 1;
  c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.6)';
  c.beginPath();
  c.ellipse(m - R * 0.36, m - R * 0.44, R * 0.32, R * 0.18, -0.6, 0, Math.PI * 2);
  c.fill();
  return cv;
}

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

export function BubbleShooter({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const sprites = COLORS.map((c) => sprite(c, dpr));
    const g = makeGrid(prizes.length);
    const animals = prizes.map((emoji, i) => ({ emoji, name: nameOf(emoji), ...animalCells(i, prizes.length) }));
    let aim = -Math.PI / 2;
    let loaded = pickColour(g), next = pickColour(g);
    let reload = 1; // 0→1 while the next bubble rolls onto the launcher
    let shot: (Shot & { k: number }) | undefined;
    const pops: (Spot & { t: number })[] = [];
    const falling: (Spot & { vx: number; vy: number; t: number })[] = [];
    let won: { i: number; t: number } | undefined;
    let sticky = false;
    let raf = 0, last = performance.now(), time = 0;

    const point = (e: PointerEvent) => {
      const [px, py] = fieldPoint(cv, e);
      let a = Math.atan2(py - LY, px - LX);
      if (a > 0) a = px < LX ? -Math.PI : 0; // pointing below the launcher: hold the nearest side rather than flip
      aim = Math.max(-Math.PI + MIN_ANGLE, Math.min(-MIN_ANGLE, a));
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      point(e);
      if (shot || won || reload < 1) return;
      shot = { x: LX, y: LY, dx: Math.cos(aim), dy: Math.sin(aim), bounces: 0, k: loaded };
      loaded = next;
      next = pickColour(g);
      reload = 0;
    };
    cv.addEventListener('pointermove', point);
    cv.addEventListener('pointerdown', down);

    const land = (s: Shot & { k: number }) => {
      const [r, c] = snap(g, s.x, s.y);
      const out = settle(g, r, c, s.k);
      const cell = g[r][c];
      if (cell) (cell.ox = s.x - cx(r, c)), (cell.oy = s.y - cy(r));
      for (const p of out.popped) pops.push({ ...p, t: 0 });
      for (const p of out.dropped) falling.push({ ...p, vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 60, t: 0 });
      if (out.popped.length + out.dropped.length >= BIG_POP) emit({ type: 'game:bigpop' }); // 🤫 one shot cleared 20+, popped or dropped
      if (out.freed.length) {
        // one pop can touch two bubbles: the one nearer the shot is the one the player went for
        const at = (i: number) => Math.hypot(animals[i].x - s.x, animals[i].y - s.y);
        won = { i: out.freed.reduce((a, b) => (at(b) < at(a) ? b : a)), t: 0 };
        sticky = out.freed.length >= 2; // 🤫 still one prize, but a badge for the pop that reached 2+
      }
      // a colour that just left the board shouldn't stay loaded (it could never pop anything)
      const on = boardColours(g);
      if (on.length && !on.includes(loaded)) loaded = pickColour(g);
      if (on.length && !on.includes(next)) next = pickColour(g);
    };

    const drawBubble = (k: number, x: number, y: number, alpha = 1) => {
      const S = D + 4;
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprites[k], x - S / 2, y - S / 2, S, S);
      ctx.globalAlpha = 1;
    };

    // only the first stretch out of the launcher: the direction, never where it lands (the rest is the player's call)
    const drawAim = () => {
      ctx.save();
      ctx.strokeStyle = 'rgba(247,248,251,0.55)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.setLineDash([0.1, 12]);
      ctx.lineDashOffset = -time * 24;
      ctx.beginPath();
      ctx.moveTo(LX + Math.cos(aim) * (R + 6), LY + Math.sin(aim) * (R + 6));
      ctx.lineTo(LX + Math.cos(aim) * AIM_LEN, LY + Math.sin(aim) * AIM_LEN);
      ctx.stroke();
      ctx.restore();
    };

    const drawAnimal = (i: number) => {
      const s = animals[i];
      const hit = won?.i === i;
      const k = hit ? ease(won!.t / CELEBRATE) : 0;
      const x = s.x, y = s.y + k * 46; // set free: it lets go of the ceiling and floats down a little
      ctx.globalAlpha = won && !hit ? 0.4 : 1;
      const halo = ctx.createRadialGradient(x, y, ANIMAL_R * 0.6, x, y, ANIMAL_R * 1.6);
      const glow = hit ? 0.55 * Math.min(1, won!.t * 4) : 0.1 + Math.sin(time * 1.6 + i) * 0.04;
      halo.addColorStop(0, hit ? `rgba(255,230,140,${glow})` : `rgba(195,181,255,${glow})`);
      halo.addColorStop(1, 'rgba(195,181,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, ANIMAL_R * 1.6, 0, Math.PI * 2);
      ctx.fill();
      // a clear soap bubble: nearly see-through in the middle, brighter at the rim
      const body = ctx.createRadialGradient(x - 8, y - 10, 2, x, y, ANIMAL_R);
      body.addColorStop(0, 'rgba(255,255,255,0.14)');
      body.addColorStop(0.7, 'rgba(255,255,255,0.05)');
      body.addColorStop(1, 'rgba(220,230,255,0.2)');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(x, y, ANIMAL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hit ? 'rgba(255,230,140,0.85)' : 'rgba(247,248,251,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y, ANIMAL_R - 6, Math.PI * 1.08, Math.PI * 1.38);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawEmoji(ctx, s.emoji, x, y - 5, 30, OUTLINE); // dark animals stay visible on the dark board
      // the name fits inside the bubble's lower half; long names shrink rather than spill onto the bubbles around it
      ctx.font = '10px system-ui, sans-serif';
      const w = ctx.measureText(s.name).width;
      if (w > 56) ctx.font = `${Math.max(7, Math.floor((10 * 56) / w))}px system-ui, sans-serif`;
      ctx.fillStyle = '#cdd2dd';
      ctx.fillText(s.name, x, y + 20);
      ctx.globalAlpha = 1;
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      board(ctx);
      ctx.strokeStyle = 'rgba(247,248,251,0.12)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(0, LIMIT_Y);
      ctx.lineTo(FW, LIMIT_Y);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < cols(r); c++) {
          const n = g[r][c];
          if (n && n.k >= 0) drawBubble(n.k, cx(r, c) + n.ox, cy(r) + n.oy);
        }
      animals.forEach((_, i) => i !== won?.i && drawAnimal(i));
      if (won) drawAnimal(won.i); // on top, so it floats over the bubbles below it
      for (const p of pops) {
        const k = p.t / 0.35;
        drawBubble(p.k, p.x, p.y, Math.max(0, 1 - k * 2.5));
        ctx.strokeStyle = COLORS[p.k];
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, R * (0.8 + ease(k) * 0.9), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      for (const f of falling) drawBubble(f.k, f.x, f.y, Math.max(0, 1 - f.t / 1.1));
      if (!won && !shot) drawAim();
      // the launcher: a soft base and a short barrel that follows the aim
      ctx.fillStyle = 'rgba(247,248,251,0.06)';
      ctx.beginPath();
      ctx.arc(LX, LY + 8, 34, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(247,248,251,0.45)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(LX + Math.cos(aim) * 22, LY + Math.sin(aim) * 22);
      ctx.lineTo(LX + Math.cos(aim) * 34, LY + Math.sin(aim) * 34);
      ctx.stroke();
      const NX = LX + 78, NY = LY + 16;
      const e = ease(reload);
      drawBubble(loaded, NX + (LX - NX) * e, NY + (LY - NY) * e, 0.5 + e * 0.5);
      if (shot) drawBubble(shot.k, shot.x, shot.y);
      if (reload >= 1) {
        ctx.save();
        ctx.translate(NX, NY);
        ctx.scale(0.72, 0.72); // the waiting one reads as smaller, like a queue
        drawBubble(next, 0, 0, 0.9);
        ctx.restore();
      }
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(205,210,221,0.55)';
      ctx.fillText('next', NX, NY + 22);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); // never negative: the first rAF stamp can predate setup
      last = now;
      time += dt;
      if (shot && advance(g, shot, SPEED * dt)) {
        land(shot);
        shot = undefined;
      }
      reload = Math.min(1, reload + dt / 0.22);
      const settleK = Math.exp(-dt * 22);
      for (const row of g) for (const n of row) if (n && (n.ox || n.oy)) (n.ox *= settleK), (n.oy *= settleK), Math.hypot(n.ox, n.oy) < 0.05 && (n.ox = n.oy = 0);
      for (const p of pops) p.t += dt;
      for (let k = pops.length - 1; k >= 0; k--) if (pops[k].t > 0.35) pops.splice(k, 1);
      for (const f of falling) (f.vy += 900 * dt), (f.x += f.vx * dt), (f.y += f.vy * dt), (f.t += dt);
      for (let k = falling.length - 1; k >= 0; k--) if (falling[k].t > 1.1 || falling[k].y > FH + R) falling.splice(k, 1);
      if (won) {
        won.t += dt;
        if (won.t > CELEBRATE && won.t - dt <= CELEBRATE) done.current(won.i, sticky ? ['sticky'] : []); // a beat to see which one it was
      }
      draw();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointermove', point);
      cv.removeEventListener('pointerdown', down);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" style={{ cursor: 'crosshair' }} />;
}
