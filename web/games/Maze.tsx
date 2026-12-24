import { useEffect, useRef } from 'react';
import { emit } from '../events.ts';
import { board, drawEmoji, FH, fieldPoint, FW, outline, setupCanvas, type GameProps } from './kit.ts';
import { distances, HEIGHT, makeMaze, pathTo, SIGHT, START, STEPS, WIDTH } from './maze-grid.ts';

// ---- 🌽 Corn Maze (D-1148…D-1150) ------------------------------------------------------------------------------------------
// You start in the middle of a dark corn field; an animal waits outside each of the 5 ways out. The one you step out to is
// yours. You always see the animals, never the whole maze: your lantern lights the paths near you, and what you've seen
// stays drawn. No losing and nothing chasing you: a dead end only costs the walk back.

const CELL = 26;
const LEFT = (FW - WIDTH * CELL) / 2, TOP = (FH - HEIGHT * CELL) / 2;
const WALK = 4.6; // cells per second
const WIN_BEAT = 1.3; // seconds the win is on screen before the prize page
const DARK_SEEN = 0.5; // how dark a path you saw but don't light right now is
const PLAYER = '🧑‍🌾';
const YOU = '#4cc3ff', LANTERN = '255,214,120';
const KEYS: Record<string, number> = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3, W: 0, D: 1, S: 2, A: 3 };

const centreX = (cell: number) => LEFT + ((cell % WIDTH) + 0.5) * CELL;
const centreY = (cell: number) => TOP + (Math.floor(cell / WIDTH) + 0.5) * CELL;

export function CornMaze({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const { open, exits } = makeMaze(prizes.length);
    const cells = WIDTH * HEIGHT;

    let at = START, next = -1, along = 0; // standing on `at`, or `along` (0…1) of the way to `next`
    let facing = 1, stepped = 0;
    let held: number[] = []; // direction keys held down, the newest last
    let route: number[] = []; // where a click sent you, cell by cell
    let pointer: [number, number] | undefined;
    let pressing = false;
    let raf = 0, last = performance.now(), time = 0, won = -1, wonFor = 0, paid = false, mapped = false;

    const rim = (cell: number) => cell % WIDTH === 0 || cell % WIDTH === WIDTH - 1 || cell < WIDTH || cell >= cells - WIDTH;
    const seen = new Uint8Array(cells), walked = new Uint8Array(cells);
    const dark = new Float32Array(cells).fill(1), wantDark = new Float32Array(cells).fill(1);

    /** the lantern: along open paths only, so it never shows what's behind the corn */
    const look = () => {
      walked[at] = 1;
      const far = distances(open, at);
      let darkLeft = 0;
      for (let cell = 0; cell < cells; cell++) {
        const lit = far[cell] >= 0 && far[cell] <= SIGHT;
        if (lit) seen[cell] = 1;
        wantDark[cell] = lit ? (far[cell] / (SIGHT + 1)) * DARK_SEEN * 0.8 : seen[cell] ? DARK_SEEN : 1;
        if (!seen[cell] && !rim(cell)) darkLeft++;
      }
      // 🤫 🗺️ the whole field seen: fires now, test coins too (D-1151)
      if (!darkLeft && !mapped) (mapped = true), emit({ type: 'game:mapped' });
    };
    look();

    const canWalk = (cell: number, dir: number) => (open[cell] & (1 << dir)) !== 0;
    const x = () => centreX(at) + (next < 0 ? 0 : (centreX(next) - centreX(at)) * along);
    const y = () => centreY(at) + (next < 0 ? 0 : (centreY(next) - centreY(at)) * along);

    /** a click: walk there over what you've seen. Not a spot you know → the nearest one you do. An exit only when you mean it */
    const sendTo = ([px, py]: [number, number]) => {
      const from = next >= 0 ? next : at;
      const known = (cell: number) => seen[cell] === 1 && !exits.includes(cell);
      const exit = exits.find((cell) => seen[cell] && Math.hypot(centreX(cell) - px, centreY(cell) - py) < CELL * 0.9);
      const may = (cell: number) => known(cell) || cell === exit;
      const reach = distances(open, from, may);
      let goal = exit ?? -1;
      if (goal < 0) {
        let nearest = Infinity;
        for (let cell = 0; cell < cells; cell++) {
          const away = Math.hypot(centreX(cell) - px, centreY(cell) - py);
          if (reach[cell] >= 0 && away < nearest) (nearest = away), (goal = cell);
        }
      }
      route = goal < 0 ? [] : pathTo(open, from, goal, may);
    };

    const nextStep = (): number => {
      // the newest key first: hold two and you take the corner by itself
      for (let i = held.length - 1; i >= 0; i--) if (canWalk(at, held[i])) return at + STEPS[held[i]];
      if (held.length) return -1;
      return route.shift() ?? -1;
    };

    const step = (dt: number) => {
      if (won >= 0) return;
      // a key straight back turns you round at once, not at the next cell
      const back = held.length ? at + STEPS[held[held.length - 1]] : -1;
      if (next >= 0 && back >= 0 && next - at === at - back) ([at, next] = [next, at]), (along = 1 - along);
      let left = dt * WALK;
      while (left > 0) {
        if (next < 0) {
          next = nextStep();
          if (next < 0) return;
          along = 0;
        }
        if (next - at === 1) facing = 1;
        if (next - at === -1) facing = -1;
        const go = Math.min(left, 1 - along);
        along += go;
        left -= go;
        stepped += go;
        if (along < 1 - 1e-6) return;
        at = next;
        next = -1;
        along = 0;
        look();
        won = exits.indexOf(at);
        if (won >= 0) return;
      }
    };

    const key = (e: KeyboardEvent, down: boolean) => {
      const dir = KEYS[e.key];
      if (dir === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      // W A S D are the app's shortcuts too (A archives, D marks done…): stopped here, so walking never touches a task
      e.preventDefault();
      e.stopPropagation();
      if (down && e.repeat) return;
      held = held.filter((other) => other !== dir);
      if (down) held.push(dir), (route = []);
    };
    const keyDown = (e: KeyboardEvent) => key(e, true), keyUp = (e: KeyboardEvent) => key(e, false);
    const blur = () => ((held = []), (pressing = false));
    const press = (e: PointerEvent) => {
      pointer = fieldPoint(cv, e);
      pressing = true;
      sendTo(pointer);
    };
    const move = (e: PointerEvent) => {
      pointer = fieldPoint(cv, e);
      if (pressing) sendTo(pointer); // drag = keep leading the way
    };
    const release = () => (pressing = false);
    const leave = () => ((pointer = undefined), (pressing = false));
    cv.addEventListener('pointerdown', press);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', release);
    cv.addEventListener('pointerleave', leave);
    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('blur', blur);

    // ---- drawing. The field never changes: painted once, then copied each frame ----
    const field = document.createElement('canvas');
    field.width = FW * dpr;
    field.height = FH * dpr;
    {
      const g = field.getContext('2d')!;
      g.scale(dpr, dpr);
      board(g);
      g.fillStyle = '#8a6b45';
      g.beginPath();
      g.roundRect(LEFT + CELL, TOP + CELL, (WIDTH - 2) * CELL, (HEIGHT - 2) * CELL, 6);
      g.fill();
      for (const exit of exits) {
        const dir = [0, 1, 2, 3].find((way) => canWalk(exit, way))!;
        const inX = centreX(exit + STEPS[dir]), inY = centreY(exit + STEPS[dir]);
        g.strokeStyle = '#8a6b45';
        g.lineWidth = CELL * 0.72;
        g.beginPath();
        g.moveTo(centreX(exit), centreY(exit));
        g.lineTo(inX, inY);
        g.stroke();
      }
      for (let i = 0; i < 900; i++) {
        g.fillStyle = i % 2 ? 'rgba(60,42,24,0.28)' : 'rgba(230,200,150,0.16)';
        g.fillRect(LEFT + CELL + Math.random() * (WIDTH - 2) * CELL, TOP + CELL + Math.random() * (HEIGHT - 2) * CELL, 2, 1.5);
      }
      // the corn: a thick row wherever two cells aren't joined
      const rows: [number, number, number, number][] = [];
      for (let row = 1; row < HEIGHT; row++)
        for (let col = 1; col < WIDTH; col++) {
          const cell = row * WIDTH + col, left = LEFT + col * CELL, top = TOP + row * CELL;
          if (col < WIDTH - 1 && !canWalk(cell, 0)) rows.push([left, top, left + CELL, top]);
          if (row < HEIGHT - 1 && !canWalk(cell, 3)) rows.push([left, top, left, top + CELL]);
        }
      g.lineCap = 'round';
      for (const [colour, wide, drop] of [['rgba(0,0,0,0.3)', 10, 3], ['#2c5a30', 9, 0], ['#4b8a3f', 5.5, -1.2]] as const) {
        g.strokeStyle = colour;
        g.lineWidth = wide;
        g.beginPath();
        for (const [x1, y1, x2, y2] of rows) g.moveTo(x1, y1 + drop), g.lineTo(x2, y2 + drop);
        g.stroke();
      }
      for (const [x1, y1, x2, y2] of rows)
        for (let i = 0; i < 4; i++) {
          const share = (i + Math.random()) / 4, leafX = x1 + (x2 - x1) * share, leafY = y1 + (y2 - y1) * share;
          const lean = (Math.random() - 0.5) * 9;
          g.strokeStyle = Math.random() < 0.5 ? '#7dbb5a' : '#5fa04c';
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(leafX, leafY + 2);
          g.quadraticCurveTo(leafX, leafY - 4, leafX + lean, leafY - 5);
          g.stroke();
          if (Math.random() < 0.16) {
            g.fillStyle = '#ffd44d';
            g.beginPath();
            g.ellipse(leafX, leafY - 2, 1.9, 3.4, lean * 0.08, 0, Math.PI * 2);
            g.fill();
          }
        }
    }

    // one pixel per cell, blown up smoothly: soft edges for free
    const night = document.createElement('canvas');
    night.width = WIDTH;
    night.height = HEIGHT;
    const nightCtx = night.getContext('2d')!;
    const nightPixels = nightCtx.createImageData(WIDTH, HEIGHT);

    const drawNight = () => {
      for (let cell = 0; cell < cells; cell++) {
        nightPixels.data.set([16, 21, 36, rim(cell) ? 0 : dark[cell] * 250], cell * 4);
      }
      nightCtx.putImageData(nightPixels, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(LEFT + CELL - 6, TOP + CELL - 8, (WIDTH - 2) * CELL + 12, (HEIGHT - 2) * CELL + 14);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(night, LEFT, TOP, WIDTH * CELL, HEIGHT * CELL);
      ctx.restore();
    };

    const drawAnimals = () => {
      exits.forEach((exit, i) => {
        const mine = won === i, k = mine ? Math.min(1, wonFor * 3) : 0;
        const px = centreX(exit), py = centreY(exit) - (mine ? Math.abs(Math.sin(wonFor * 9)) * 9 : Math.max(0, Math.sin(time * 1.6 + i * 1.3)) * 2);
        const glow = ctx.createRadialGradient(px, py, 3, px, py, 26 + k * 34);
        glow.addColorStop(0, `rgba(255,230,140,${0.3 + k * 0.4})`);
        glow.addColorStop(1, 'rgba(255,230,140,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(px - 60, py - 60, 120, 120);
        ctx.globalAlpha = won >= 0 && !mine ? 0.4 : 1;
        drawEmoji(ctx, prizes[i], px, py, mine ? 30 + k * 12 : 30, OUTLINE);
        ctx.globalAlpha = 1;
      });
    };

    const drawYou = () => {
      // you've won: a step back, so you don't stand in front of your animal
      const gate = won < 0 ? 0 : STEPS[[0, 1, 2, 3].find((dir) => canWalk(at, dir))!], back = Math.min(1, wonFor * 4);
      const px = x() + (gate ? (centreX(at + gate) - centreX(at)) * back : 0), py = y() + (gate ? (centreY(at + gate) - centreY(at)) * back : 0), walking = next >= 0 && won < 0;
      const glow = ctx.createRadialGradient(px, py, 4, px, py, CELL * 2.6);
      glow.addColorStop(0, `rgba(${LANTERN},${0.3 + Math.sin(time * 7) * 0.02})`);
      glow.addColorStop(1, `rgba(${LANTERN},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(px - CELL * 3, py - CELL * 3, CELL * 6, CELL * 6);
      ctx.strokeStyle = YOU;
      ctx.fillStyle = 'rgba(76,195,255,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(px, py + 8, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.translate(px, py - 3 - (walking ? Math.abs(Math.sin(stepped * Math.PI)) * 2.5 : 0));
      ctx.rotate(walking ? Math.sin(stepped * Math.PI) * 0.08 : 0);
      ctx.scale(facing, 1);
      drawEmoji(ctx, PLAYER, 0, 0, 20, OUTLINE);
      ctx.restore();
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(field, 0, 0, FW, FH);
      ctx.fillStyle = 'rgba(255,240,200,0.55)'; // where you've been
      for (let cell = 0; cell < cells; cell++) {
        if (!walked[cell]) continue;
        ctx.beginPath();
        ctx.arc(centreX(cell), centreY(cell), 2, 0, Math.PI * 2);
        ctx.fill();
      }
      drawNight();
      if (route.length && won < 0) {
        const goal = route[route.length - 1];
        ctx.strokeStyle = YOU;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(centreX(goal), centreY(goal), 7 + Math.sin(time * 6), 0, Math.PI * 2);
        ctx.stroke();
      }
      drawAnimals();
      drawYou();
      if (pointer && won < 0) {
        ctx.fillStyle = YOU;
        ctx.strokeStyle = 'rgba(15,19,32,0.7)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pointer[0], pointer[1], 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 20, (now - last) / 1000));
      last = now;
      time += dt;
      step(dt);
      const ease = 1 - Math.exp(-dt * 9);
      for (let cell = 0; cell < cells; cell++) dark[cell] += (wantDark[cell] - dark[cell]) * ease;
      if (won >= 0) {
        wonFor += dt;
        if (!paid && wonFor > WIN_BEAT) (paid = true), done.current(won);
      }
      draw();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', press);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', release);
      cv.removeEventListener('pointerleave', leave);
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('blur', blur);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" />;
}
