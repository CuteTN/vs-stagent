import { useEffect, useRef, useState } from 'react';
import { FEATURES } from '../../shared/features.ts';
import { drawEmoji, FH, FW, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';
import { CHUNKS } from './claw-chunks.ts';
import {
  at, BAND, buildCourse, buildWorld, CELL, CHUNK_COLS, CHUNK_W, COLUMNS, CUBE, emptyProofs, FLOORS, floorOf, isOrb, isPad, isPortal, newCube, ROWS, START_X, step, T,
  type Cube, type Proofs, type World,
} from './claw-physics.ts';

// ---- ✴️ Claw Dash (D-982…D-1000): the one hard game --------------------------------------------------------------------
// An auto-running cube on 5 stacked floors, one animal per floor. Whatever floor you're on when you reach the halls is
// locked, and its animal is yours. A checkpoint ◆ every 10% of the way; a crash puts you back on the last one you passed.

const TEST = FEATURES.clawTest;
const BY_ID = new Map(CHUNKS.map((c) => [c.id, c]));
const BAR_H = 30, SIDE_W = 44;
const VIEW_X = SIDE_W, VIEW_Y = BAR_H + 4, VIEW_W = FW - SIDE_W, VIEW_H = FH - VIEW_Y - 4;
const SCALE = VIEW_H / BAND;
/** the cube sits this far into the view: what's coming matters more than what's behind */
const LEAD = 0.22;
const DT = 1 / 240;
/** a checkpoint every this much of the course (D-1006) */
const CP_EVERY = 0.1;
const DEAD_S = 0.6, WIN_S = 1.3;
/** after a respawn the cube waits this long: time to see where you are before it runs */
const READY_S = 0.5;
/** a checkpoint is saved at the first spot past its line where the next CLEAR cells are free: time to react */
const CLEAR = 6;
/** where along each column the floor you're on is read: past the mouth and the landing zone's first cells */
const SAMPLE_DX = 7 * CELL;
const ORB_COLOR: Record<number, string> = { [T.OrbY]: '#ffd84a', [T.OrbP]: '#ff7ad9', [T.OrbR]: '#ff4d5e', [T.OrbK]: '#1b1d26', [T.OrbB]: '#4cc3ff', [T.OrbG]: '#6ee07a' };
const PAD_COLOR: Record<number, string> = { [T.PadY]: '#ffd84a', [T.PadP]: '#ff7ad9', [T.PadR]: '#ff4d5e', [T.PadB]: '#4cc3ff' };
const PORTAL_COLOR: Record<number, string> = { [T.PortalY]: '#ffd84a', [T.PortalB]: '#4cc3ff', [T.PortalG]: '#6ee07a' };

/** a chunk's look (D-1013): picked from its id, so a chunk always looks the same and two neighbours rarely match.
 *  Patterns are lines and squares only: nothing decorative may look like a spike (triangle) or an orb (circle) */
const THEMES = ['plain', 'brick', 'stripe', 'neon', 'rivet', 'crystal'] as const;
type Theme = (typeof THEMES)[number];
const themeOf = (id: string): Theme => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return THEMES[h % THEMES.length];
};

interface Panel { here: string; prev: string; next: string; chunks: string; reported: number }

export function ClawDash({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  const [proofs, setProofs] = useState<Proofs>();
  const [panel, setPanel] = useState<Panel>();
  const [report, setReport] = useState<{ chunk: string }>();
  const [note, setNote] = useState('');
  const paused = useRef(false);
  paused.current = !!report;

  useEffect(() => {
    fetch('/api/claw/proofs')
      .then((r) => (r.ok ? r.json() : emptyProofs()))
      .then(setProofs, () => setProofs(emptyProofs()));
  }, []);

  useEffect(() => {
    if (!proofs) return;
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const n = Math.min(FLOORS, prizes.length);
    const course = buildCourse([...BY_ID.values()], proofs, TEST);
    const world: World = buildWorld(course, BY_ID);
    // each floor its own colours, new every game (D-990): hues spread round the wheel, then shuffled
    const off = Math.random() * 72;
    const hues = [0, 1, 2, 3, 4].map((k) => (off + k * 72) % 360).sort(() => Math.random() - 0.5);

    let cube: Cube = newCube(START_X, 2); // the middle floor (D-996), on the empty run-in (D-1018)
    let camY = 2 * BAND, rot = 0, time = 0, acc = 0, last = performance.now(), raf = 0;
    let deadT = -1, wonT = -1, locked = -1, paid = false, crashed = false;
    let bits: { x: number; y: number; vx: number; vy: number }[] = [];
    let held = false;
    let readyT = 0, hintT = 0, hinted = false; // the checkpoint hint shows after your first crash only
    // ---- checkpoints (D-1006): one per 10% line, a snapshot of YOUR run there (spot, floor, gravity, used orbs).
    // A crash puts you on the last one; Backspace drops it (the start stays). mark = which line it belongs to
    const snap = (c: Cube): Cube => ({ ...c, used: new Set(c.used), wasHeld: false, buf: 0 });
    const cps: { c: Cube; mark: number }[] = [{ c: snap(cube), mark: 0 }];
    const markX = (k: number) => k * CP_EVERY * world.hallX;
    let nextMark = 1;
    /** clear ground ahead: no hazard, block face, orb, pad or portal near your row, and no gap under you */
    const clearAhead = (c: Cube) => {
      if (c.grav !== 1 || !c.ground) return false;
      const col0 = Math.floor(c.x / CELL), row = Math.round(c.y / CELL);
      for (let col = col0; col <= col0 + CLEAR; col++) {
        if (at(world, col, row - 1) !== T.Block) return false;
        for (let r = row; r <= row + 3; r++) if (at(world, col, r)) return false;
      }
      return true;
    };
    // ---- proofs: the floor read at each column's sample line; a run = since the last (re)spawn (D-984)
    let runStart = 0, nextSample = 0;
    const sampleFloor: number[] = [];
    const pending = { chunks: new Set<string>() };
    const sampleX = (j: number) => j * CHUNK_W + SAMPLE_DX;
    const flush = () => {
      if (!TEST || !pending.chunks.size) return;
      const body = { chunks: [...pending.chunks] };
      for (const id of body.chunks) proofs.chunks[id] = (proofs.chunks[id] ?? 0) + 1;
      pending.chunks.clear();
      void fetch('/api/claw/proof', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
    };
    const reachSample = (s: number) => {
      sampleFloor[s] = floorOf(cube.y);
      // reaching sample s alive = the chunk before it was crossed whole (if this run began at or before it)
      if (s - 1 >= runStart && s - 1 < COLUMNS) pending.chunks.add(course[sampleFloor[s - 1]][s - 1]);
    };

    const respawn = () => {
      // D-1006: back onto the last checkpoint, exactly as you were there
      const last = cps[cps.length - 1];
      cube = snap(last.c);
      nextMark = last.mark + 1;
      cube.wasHeld = held; // a button still held from the crash is not a click
      camY = floorOf(cube.y) * BAND;
      rot = 0;
      readyT = READY_S;
      // a proof needs a chunk crossed whole: the run starts at the first sample line ahead of the checkpoint
      let s = 0;
      while (s <= COLUMNS && (s < COLUMNS ? sampleX(s) : world.hallX + SAMPLE_DX) <= cube.x + CUBE / 2) s++;
      runStart = nextSample = s;
    };

    // ---- input: click / Space / ↑ / W; hold = jump again on every landing (D-989); Numpad 0 = report (test mode)
    const isTyping = (e: Event) => (e.target as HTMLElement | null)?.tagName === 'INPUT';
    const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW']);
    const kd = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      if (JUMP_KEYS.has(e.code)) {
        e.preventDefault();
        e.stopPropagation(); // the app's own hotkeys must not see the jump button
        held = true;
      } else if (e.code === 'Backspace' && deadT < 0 && wonT < 0) {
        // drop the last checkpoint: the next crash goes back to the one before (the start always stays)
        e.preventDefault();
        e.stopPropagation();
        if (cps.length > 1) cps.pop();
      } else if (TEST && e.code === 'Numpad0' && deadT < 0 && wonT < 0) {
        e.preventDefault();
        e.stopPropagation();
        held = false;
        const col = Math.max(0, Math.min(COLUMNS - 1, Math.floor(cube.x / CHUNK_W))), f = floorOf(cube.y);
        setNote('');
        setReport({ chunk: course[f][col] });
      }
    };
    const ku = (e: KeyboardEvent) => {
      if (JUMP_KEYS.has(e.code)) held = false;
    };
    const down = (e: PointerEvent) => {
      e.preventDefault();
      held = true;
    };
    const up = () => (held = false);
    cv.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', kd, true);
    window.addEventListener('keyup', ku, true);
    window.addEventListener('blur', up);

    // ---- drawing
    const sx = (x: number, camX: number) => VIEW_X + (x - camX) * SCALE;
    const sy = (y: number) => VIEW_Y + VIEW_H - (y - camY) * SCALE;
    const bandOfRow = (r: number) => Math.min(FLOORS - 1, Math.floor(r / ROWS));
    // a cell's theme: its floor's chunk in its column (row 0 of a band belongs to that band's floor); the halls are plain
    const themeAt = (c: number, r: number): Theme => {
      const j = Math.floor(c / CHUNK_COLS);
      return j >= 0 && j < COLUMNS ? themeOf(course[bandOfRow(Math.max(0, r))][j]) : 'plain';
    };

    const drawWorld = (camX: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(VIEW_X, VIEW_Y, VIEW_W, VIEW_H);
      ctx.clip();
      // each floor's backdrop
      for (let f = 0; f < FLOORS; f++) {
        const top = sy((f + 1) * BAND), bot = sy(f * BAND);
        if (bot < VIEW_Y || top > VIEW_Y + VIEW_H) continue;
        const g = ctx.createLinearGradient(0, top, 0, bot);
        g.addColorStop(0, `hsl(${hues[f]} 38% 20%)`);
        g.addColorStop(1, `hsl(${hues[f]} 42% 11%)`);
        ctx.fillStyle = g;
        ctx.fillRect(VIEW_X, top, VIEW_W, bot - top);
        // faint far squares drifting slower than the ground: a sense of speed without a busy picture
        ctx.fillStyle = `hsla(${hues[f]} 50% 60% / 0.05)`;
        for (let k = 0; k < 10; k++) {
          const px = (((k * 263 - camX * 0.3) % (VIEW_W + 120)) + VIEW_W + 120) % (VIEW_W + 120) + VIEW_X - 60;
          ctx.fillRect(px, top + ((k * 97) % Math.max(1, bot - top - 60)) + 10, 40, 40);
        }
      }
      // each chunk's backdrop motif, very faint and behind everything
      const s = CELL * SCALE;
      for (let f = 0; f < FLOORS; f++) {
        const top = sy((f + 1) * BAND), bot = sy(f * BAND);
        if (bot < VIEW_Y || top > VIEW_Y + VIEW_H) continue;
        for (let j = Math.max(0, Math.floor(camX / CHUNK_W)); j < COLUMNS && j * CHUNK_W < camX + VIEW_W / SCALE; j++) {
          const x0 = sx(j * CHUNK_W, camX), x1 = sx((j + 1) * CHUNK_W, camX);
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0, top, x1 - x0, bot - top);
          ctx.clip();
          ctx.strokeStyle = ctx.fillStyle = `hsla(${hues[f]} 60% 70% / 0.07)`;
          ctx.lineWidth = 2;
          const th = themeOf(course[f][j]);
          if (th === 'brick') for (let x = x0 + s * 2; x < x1; x += s * 6) ctx.strokeRect(x, top + s * 3, s * 3, bot - top - s * 4);
          else if (th === 'stripe') for (let x = x0 - (bot - top); x < x1; x += s * 2) (ctx.beginPath(), ctx.moveTo(x, bot), ctx.lineTo(x + (bot - top), top), ctx.stroke());
          else if (th === 'neon') for (let y = top + s; y < bot; y += s * 2) ctx.fillRect(x0, y, x1 - x0, 1);
          else if (th === 'rivet') for (let x = x0 + s; x < x1; x += s * 3) for (let y = top + s; y < bot - s; y += s * 3) ctx.fillRect(x - 1.5, y - 6, 3, 12), ctx.fillRect(x - 6, y - 1.5, 12, 3);
          else if (th === 'crystal') for (let x = x0 + s * 3; x < x1; x += s * 5) ctx.fillRect(x, top, s * 0.6, bot - top);
          ctx.restore();
        }
      }
      // the halls: lighter, and their animal at the end
      const hx = sx(world.hallX, camX);
      if (hx < VIEW_X + VIEW_W) {
        ctx.fillStyle = 'rgba(255,240,200,0.06)';
        ctx.fillRect(Math.max(VIEW_X, hx), VIEW_Y, VIEW_W, VIEW_H);
      }
      const c0 = Math.floor(camX / CELL) - 1, c1 = c0 + Math.ceil(VIEW_W / SCALE / CELL) + 2;
      const r0 = Math.floor(camY / CELL) - 2, r1 = r0 + ROWS + 4;
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const t = at(world, c, r);
          if (!t) continue;
          const x = sx(c * CELL, camX), y = sy((r + 1) * CELL), h = hues[bandOfRow(Math.max(0, r))];
          if (t === T.Block) {
            const th = themeAt(c, r);
            ctx.fillStyle = th === 'neon' ? `hsl(${h} 30% 14%)` : th === 'crystal' ? `hsl(${h} 35% 40%)` : `hsl(${h} 30% 32%)`;
            ctx.fillRect(x, y, s + 0.5, s + 0.5);
            // the theme's pattern inside the block
            ctx.fillStyle = `hsla(${h} 40% 75% / 0.16)`;
            if (th === 'brick') ctx.fillRect(x, y + s / 2 - 0.5, s, 1), ctx.fillRect(x + ((c + r) % 2 ? s / 2 : 0), y, 1, s / 2), ctx.fillRect(x + ((c + r) % 2 ? 0 : s / 2), y + s / 2, 1, s / 2);
            else if (th === 'stripe') for (let k = 0; k < 3; k++) ctx.fillRect(x, y + (k + 0.5) * (s / 3) - 1, s, 2);
            else if (th === 'rivet') for (const [dx, dy] of [[4, 4], [s - 7, 4], [4, s - 7], [s - 7, s - 7]]) ctx.fillRect(x + dx, y + dy, 3, 3);
            else if (th === 'crystal') ctx.fillRect(x + 3, y + 3, s * 0.35, s * 0.35);
            // a lit edge on any face that's open: blocks read as shapes, not as one smear (neon: a glowing one)
            ctx.fillStyle = th === 'neon' ? `hsl(${h} 90% 66%)` : `hsl(${h} 45% 58%)`;
            if (at(world, c, r + 1) !== T.Block) ctx.fillRect(x, y, s + 0.5, 2.5);
            if (at(world, c, r - 1) !== T.Block) ctx.fillRect(x, y + s - 1.5, s + 0.5, 1.5);
            if (at(world, c - 1, r) !== T.Block) ctx.fillRect(x, y, 1.5, s + 0.5);
            if (at(world, c + 1, r) !== T.Block) ctx.fillRect(x + s - 1.5, y, 1.5, s + 0.5);
          } else if (t === T.SpikeUp || t === T.SpikeDown) {
            ctx.fillStyle = `hsl(${h} 25% 88%)`;
            ctx.strokeStyle = `hsl(${h} 40% 30%)`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            if (t === T.SpikeUp) (ctx.moveTo(x + 2, y + s), ctx.lineTo(x + s / 2, y + 3), ctx.lineTo(x + s - 2, y + s));
            else (ctx.moveTo(x + 2, y), ctx.lineTo(x + s / 2, y + s - 3), ctx.lineTo(x + s - 2, y));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (isOrb(t)) {
            const used = cube.used.has(r * world.cols + c);
            const cx = x + s / 2, cy = y + s / 2;
            ctx.globalAlpha = used ? 0.35 : 1;
            ctx.strokeStyle = ORB_COLOR[t];
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, s * 0.48 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = ORB_COLOR[t];
            ctx.beginPath();
            ctx.arc(cx, cy, s * 0.3, 0, Math.PI * 2);
            ctx.fill();
            if (t === T.OrbK) (ctx.strokeStyle = '#f4f1ea'), ctx.stroke();
            ctx.globalAlpha = 1;
          } else if (isPad(t)) {
            ctx.fillStyle = PAD_COLOR[t];
            ctx.beginPath();
            ctx.ellipse(x + s / 2, y + s, s * 0.45, s * 0.22, 0, Math.PI, 0);
            ctx.fill();
          } else if (isPortal(t) && at(world, c, r - 1) !== t) {
            // drawn once, from its bottom cell: an upright ring 3 cells tall
            ctx.strokeStyle = PORTAL_COLOR[t];
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(x + s / 2, y + s - s * 1.5, s * 0.32, s * 1.45, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      // the animals at the end of their halls
      for (let f = 0; f < n; f++) {
        const ax = sx(world.animalX, camX), ay = sy(f * BAND + CELL);
        if (ax < VIEW_X - 80 || ax > VIEW_X + VIEW_W + 80) continue;
        const win = wonT >= 0 && locked === f;
        const glow = ctx.createRadialGradient(ax + 20, ay - 40, 6, ax + 20, ay - 40, 70);
        glow.addColorStop(0, `rgba(255,230,140,${win ? 0.6 : 0.3})`);
        glow.addColorStop(1, 'rgba(255,230,140,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(ax - 60, ay - 120, 160, 140);
        drawEmoji(ctx, prizes[f], ax + 20, ay - 38, win ? 74 : 58, OUTLINE);
      }
      // checkpoints on the path: small diamonds, the one a crash would use lit and pulsing
      // the 10% lines: faint, so you can see the next checkpoint coming
      ctx.strokeStyle = 'rgba(255,216,107,0.16)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      for (let k = 1; k * CP_EVERY < 1; k++) {
        const lx = sx(markX(k), camX);
        if (lx < VIEW_X || lx > VIEW_X + VIEW_W) continue;
        ctx.beginPath();
        ctx.moveTo(lx, VIEW_Y);
        ctx.lineTo(lx, VIEW_Y + VIEW_H);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const lit = cps.length - 1;
      for (let i = 0; i < cps.length; i++) {
        const cp = cps[i].c;
        const px = sx(cp.x + CUBE / 2, camX), py = sy(cp.y) - 3;
        if (px < VIEW_X - 20 || px > VIEW_X + VIEW_W + 20) continue;
        const r = i === lit ? 7 + Math.sin(time * 5) * 1.2 : 5;
        ctx.fillStyle = i === lit ? '#ffd86b' : 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.moveTo(px, py - r * 1.6);
        ctx.lineTo(px + r, py - r * 0.6);
        ctx.lineTo(px, py + r * 0.4);
        ctx.lineTo(px - r, py - r * 0.6);
        ctx.closePath();
        ctx.fill();
      }
      // the cube: the ✴️ itself, spinning in the air, settling flat on a landing (blinking while it waits after a respawn)
      if (deadT < 0 && !(readyT > 0 && Math.floor(readyT * 10) % 2)) {
        const cx = sx(cube.x + CUBE / 2, camX), cy = sy(cube.y + CUBE / 2);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        if (cube.grav < 0) ctx.scale(1, -1);
        drawEmoji(ctx, '✴️', 0, 0, CUBE * SCALE * 1.12);
        ctx.restore();
      }
      for (const b of bits) {
        ctx.fillStyle = `rgba(255,170,80,${Math.max(0, 1 - deadT / DEAD_S)})`;
        ctx.fillRect(sx(b.x, camX) - 4, sy(b.y) - 4, 8, 8);
      }
      ctx.restore();
    };

    const drawSide = () => {
      // the 5 floors, top floor at the top, each in its colours with its animal; yours lit (D-990)
      const here = locked >= 0 ? locked : floorOf(cube.y);
      const bh = (FH - VIEW_Y - 4) / FLOORS;
      for (let f = 0; f < FLOORS; f++) {
        const y = VIEW_Y + (FLOORS - 1 - f) * bh;
        ctx.fillStyle = `hsl(${hues[f]} 38% ${f === here ? 30 : 16}%)`;
        ctx.beginPath();
        ctx.roundRect(3, y + 2, SIDE_W - 7, bh - 4, 6);
        ctx.fill();
        if (f === here) {
          ctx.strokeStyle = locked >= 0 ? '#ffd86b' : `hsl(${hues[f]} 70% 70%)`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.globalAlpha = f === here ? 1 : 0.55;
        if (f < n) drawEmoji(ctx, prizes[f], SIDE_W / 2 - 2, y + bh / 2, 24, OUTLINE);
        ctx.globalAlpha = 1;
      }
    };

    const drawBar = () => {
      // how far you are, the halls' line marked, and the % (D-998)
      const x0 = SIDE_W + 8, x1 = FW - 70, y = BAR_H / 2;
      const end = world.animalX;
      const frac = Math.max(0, Math.min(1, cube.x / end)), hall = world.hallX / end;
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath();
      ctx.roundRect(x0, y - 4, x1 - x0, 8, 4);
      ctx.fill();
      ctx.fillStyle = '#ffb347';
      ctx.beginPath();
      ctx.roundRect(x0, y - 4, Math.max(8, (x1 - x0) * frac), 8, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let k = 1; k * CP_EVERY < 1; k++) ctx.fillRect(x0 + ((x1 - x0) * markX(k)) / end - 0.5, y - 5, 1, 10);
      ctx.fillStyle = '#ffd86b';
      ctx.fillRect(x0 + (x1 - x0) * hall - 1, y - 9, 2, 18);
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e8ebf2';
      ctx.fillText(`${Math.floor(Math.max(0, Math.min(1, cube.x / world.hallX)) * 100)}%`, x1 + 10, y + 1);
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#151a29';
      ctx.fillRect(0, 0, FW, FH);
      const camX = cube.x - LEAD * (VIEW_W / SCALE);
      drawWorld(camX);
      drawSide();
      drawBar();
      if (locked >= 0 && wonT < 0) {
        ctx.font = '600 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe9a8';
        ctx.fillText(`🔒 ${nameOf(prizes[locked])}’s hall`, VIEW_X + VIEW_W / 2, VIEW_Y + 26);
      }
      if (hintT > 0) {
        ctx.globalAlpha = Math.min(1, hintT);
        ctx.font = '600 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe9a8';
        ctx.fillText('◆ Back to your last checkpoint · Backspace drops it, so you go back one more', VIEW_X + VIEW_W / 2, VIEW_Y + 26);
        ctx.globalAlpha = 1;
      }
      if (wonT >= 0) {
        ctx.font = '700 20px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe9a8';
        ctx.fillText(`${nameOf(prizes[locked])} is yours!`, VIEW_X + VIEW_W / 2, VIEW_Y + 30);
      }
    };

    let panelT = 0;
    const updatePanel = () => {
      const col = Math.max(0, Math.min(COLUMNS - 1, Math.floor(cube.x / CHUNK_W))), f = floorOf(cube.y);
      const ids = [...BY_ID.keys()];
      const proven = ids.filter((id) => (proofs.chunks[id] ?? 0) > 0).length;
      setPanel({
        here: course[f][col],
        prev: col > 0 ? course[sampleFloor[col - 1] ?? f][col - 1] : '—',
        next: col < COLUMNS - 1 ? course[f][col + 1] : 'the halls',
        chunks: `${proven} / ${ids.length}`,
        reported: Object.keys(proofs.reported).length,
      });
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 20, (now - last) / 1000)); // never negative: the first rAF stamp can predate setup
      last = now;
      if (paused.current) return void draw();
      time += dt;
      if (deadT >= 0) {
        deadT += dt;
        for (const b of bits) (b.x += b.vx * dt), (b.y += b.vy * dt), (b.vy -= 900 * dt);
        if (deadT > DEAD_S) (deadT = -1), (bits = []), respawn(), !hinted && ((hinted = true), (hintT = 4));
      } else if (wonT >= 0) {
        wonT += dt;
        if (wonT > WIN_S && !paid) (paid = true), flush(), done.current(locked, crashed ? [] : ['oneshot']);
      } else if (readyT > 0) {
        readyT -= dt;
        if (readyT <= 0) (acc = 0), (cube.wasHeld = held);
      } else {
        acc += dt;
        while (acc >= DT && deadT < 0 && wonT < 0) {
          acc -= DT;
          if (step(world, cube, held, DT)) {
            flush();
            deadT = 0;
            crashed = true;
            bits = Array.from({ length: 14 }, (_, k) => ({ x: cube.x + 15, y: cube.y + 15, vx: Math.cos(k) * (120 + (k % 4) * 60), vy: Math.sin(k * 1.7) * 200 + 160 }));
            break;
          }
          if (nextMark * CP_EVERY < 1 && cube.x >= markX(nextMark) && clearAhead(cube)) cps.push({ c: snap(cube), mark: nextMark++ });
          while (nextSample <= COLUMNS && cube.x + CUBE / 2 >= (nextSample < COLUMNS ? sampleX(nextSample) : world.hallX + SAMPLE_DX)) reachSample(nextSample++);
          // the halls: your floor locks once you're in (D-986)
          if (locked < 0 && cube.x >= world.hallX + 4 * CELL) locked = Math.min(n - 1, floorOf(cube.y));
          if (locked >= 0 && cube.x + CUBE >= world.animalX + 10) (wonT = 0), (cube.x = world.animalX + 10 - CUBE);
        }
        rot = cube.ground ? Math.round(rot / (Math.PI / 2)) * (Math.PI / 2) : rot + cube.grav * 7 * dt;
      }
      // the camera keeps one floor in view and slides when you change floor (D-990)
      hintT = Math.max(0, hintT - dt);
      const target = floorOf(cube.y) * BAND;
      camY += (target - camY) * Math.min(1, dt * 7);
      if (TEST && (panelT += dt) > 0.25) (panelT = 0), updatePanel();
      draw();
    };
    const flushTimer = window.setInterval(flush, 10_000);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(flushTimer);
      flush();
      cv.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku, true);
      window.removeEventListener('blur', up);
    };
  }, [proofs, prizes]);

  const send = async () => {
    if (!report) return;
    await fetch('/api/claw/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...report, note }) });
    if (proofs) {
      proofs.reported[`chunk:${report.chunk}`] = note || '(no note)';
    }
    setReport(undefined);
  };

  return (
    <>
      <canvas ref={canvas} className="game-canvas" style={{ cursor: 'pointer', touchAction: 'none' }} />
      {TEST && (
        <div className="claw-test small">
          {report ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <b>🚩 Report a problem</b> in <code>{report.chunk}</code>
              <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What's wrong? (optional)" maxLength={300} />
              <button className="btn" type="submit">
                Save
              </button>
              <button className="btn" type="button" onClick={() => setReport(undefined)}>
                Cancel
              </button>
            </form>
          ) : (
            panel && (
              <span>
                🧪 Test mode · here <code>{panel.here}</code> · before <code>{panel.prev}</code> · next <code>{panel.next}</code> · chunks proven {panel.chunks} · reported {panel.reported} · Numpad 0 = report a problem
              </span>
            )
          )}
        </div>
      )}
    </>
  );
}
