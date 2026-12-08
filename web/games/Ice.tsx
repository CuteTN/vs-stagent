import { useEffect, useRef } from 'react';
import { emit } from '../events.ts';
import { board, drawEmoji, FH, FW, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';
import { clampPull, CH, COLS, CRACK_SPEED, CW, FACE, faceX, GH, GRAVITY, GROUND, GW, GX, GY, launch, makeBlocks, MIN_PULL, POUCH, ROCK_R, ROWS, stepRock, type Block } from './sling.ts';

// ---- 🧊 Ice Slinger (replaces the first draft, 🗿 Stone on ice) --------------------------------------------------------
// A slingshot at the foot of an icy mountain; high up its face, one row of ice per animal, the animal frozen in the
// deepest block. Pull, let go, and the stone flies a real arc (sling.ts): break the two blocks in front, then the
// animal's own, and it's yours. A miss only lands somewhere else: nothing refreezes, so every hit counts.

const RELOAD = 0.45, WIN_BEAT = 1.1, GRAB_R = 60;
/** the aim shows only the first stretch of the flight, near the slingshot: the rest of the arc is the player's call */
const AIM_T = 0.2, AIM_DOTS = 6;
/** the slingshot: a Y of wood; the band runs from each prong's tip to the pouch */
const TIP_L: [number, number] = [80, 418], TIP_R: [number, number] = [115, 414], FORK: [number, number] = [97, 462];

interface Look { rays: number[][]; shake: number }
interface Stone { x: number; y: number; vx: number; vy: number; rot: number; still: number; age: number }
interface Bit { x: number; y: number; vx: number; vy: number; life: number; s: number; c: string; rot: number; vr: number }

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function IceSlinger({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const blocks = makeBlocks();
    const look = new Map<Block, Look>(blocks.map((b) => [b, { rays: [], shake: 0 }]));
    // animal i is frozen at the back of row i (the server already shuffled them)
    const spots = prizes.slice(0, ROWS).map((emoji, i) => ({ emoji, name: nameOf(emoji), b: blocks[i * COLS + COLS - 1] }));
    const stones: Stone[] = [];
    const bits: Bit[] = [];
    let pull: [number, number] | undefined; // while you hold the stone: where it is, relative to the pouch
    let snap = { t: 1, dx: 0, dy: 0 }; // the band after a shot: it springs past the pouch and settles
    let reload = 0, shots = 0, raf = 0, last = performance.now(), time = 0;
    let won: { i: number; t: number } | undefined;

    const cellX = (b: Block) => GX + b.c * CW, cellY = (b: Block) => GY + b.r * CH;
    // a few air bubbles frozen in each block: real ice is never one flat colour
    const bubbles = new Map<Block, number[][]>(blocks.map((b) => [b, Array.from({ length: 2 + Math.floor(Math.random() * 4) }, () => [rand(8, CW - 8), rand(8, CH - 8), rand(0.8, 2.2)])]));
    const tint = new Map<Block, number>(blocks.map((b) => [b, rand(-1, 1)]));

    // ---- the scenery: it never changes during a game, so it's painted once into layers (blur and all) and only
    // copied each frame. Rolled per game: hills, crags, snow, so no two mountains look quite the same.
    const layer = (paint: (g: CanvasRenderingContext2D) => void) => {
      const c = document.createElement('canvas');
      c.width = FW * dpr;
      c.height = FH * dpr;
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      paint(g);
      return c;
    };
    const mountainPath = (g: CanvasRenderingContext2D) => {
      g.beginPath();
      g.moveTo(FW, FACE[0][0]);
      for (const [y, x] of FACE) g.lineTo(x, y);
      g.lineTo(FW, FACE[FACE.length - 1][0]);
      g.closePath();
    };
    const nearIce =(x: number, y: number, m: number) => x > GX - m && x < GX + GW + m && y > GY - m && y < GY + GH + m;
    // the bare mountain, kept on its own: the rock lip over the ice is cut from this same picture, so it matches
    const rock = layer((g) => {
      board(g);
      // far hills, faint, so the sky has depth
      g.fillStyle = 'rgba(200,215,235,0.07)';
      g.beginPath();
      g.moveTo(0, GROUND);
      for (let x = 0; x <= 480; x += 40) g.lineTo(x, rand(370, 455));
      g.lineTo(480, GROUND);
      g.fill();
      const sg = g.createLinearGradient(0, GROUND, 0, FH);
      sg.addColorStop(0, '#dfe8f2');
      sg.addColorStop(1, '#aebdcd');
      g.fillStyle = sg;
      g.fillRect(0, GROUND, FW, FH - GROUND);

      const mg = g.createLinearGradient(340, 0, FW, FH);
      mg.addColorStop(0, '#5b6c84');
      mg.addColorStop(1, '#384560');
      g.fillStyle = mg;
      mountainPath(g);
      g.fill();
      g.save();
      mountainPath(g);
      g.clip();
      // light from the left: the rock is paler along its face, darker inside
      g.filter = 'blur(12px)';
      g.strokeStyle = 'rgba(175,195,220,0.3)';
      g.lineWidth = 30;
      g.beginPath();
      for (const [y, x] of FACE) g.lineTo(x, y);
      g.stroke();
      g.filter = 'none';
      // crags: dark cracks with a lit lip, running down and out like weathered rock
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (let k = 0; k < 30; k++) {
        let y = rand(-20, FH), x = rand(faceX(y) + 8, FW + 10);
        if (nearIce(x, y, 4)) continue;
        const pts = [[x, y]];
        for (let s = 0; s < 2 + Math.floor(Math.random() * 4); s++) pts.push([(x -= rand(2, 16)), (y += rand(6, 22))]);
        for (const [style, ox] of [['rgba(20,28,42,0.5)', 0], ['rgba(200,214,232,0.13)', -1.2]] as const) {
          g.strokeStyle = style;
          g.lineWidth = rand(1.2, 2.2);
          g.beginPath();
          for (const [px, py] of pts) g.lineTo(px + ox, py + ox);
          g.stroke();
        }
      }
      // snow lying in the hollows
      g.fillStyle = 'rgba(232,241,250,0.3)';
      for (let k = 0; k < 18; k++) {
        const y = rand(0, FH), x = rand(faceX(y) + 14, FW), rx = rand(12, 36);
        if (nearIce(x, y, rx + 10)) continue;
        g.beginPath();
        g.ellipse(x, y, rx, rand(3, 8), rand(-0.35, 0.05), 0, Math.PI * 2);
        g.fill();
      }
      // the ice sits in a bed of frost that fades into the rock, so the wall looks grown in, not stuck on
      g.filter = 'blur(14px)';
      g.fillStyle = 'rgba(175,210,235,0.2)';
      g.beginPath();
      g.roundRect(GX - 20, GY - 14, GW + 40, GH + 34, 24);
      g.fill();
      g.filter = 'none';
      g.restore();
    });
    const scene = layer((g) => {
      g.drawImage(rock, 0, 0, FW, FH);
      g.save();
      mountainPath(g);
      g.clip();
      g.filter = 'blur(3px)';
      g.fillStyle = 'rgba(120,165,200,0.55)';
      g.beginPath();
      g.roundRect(GX - 2, GY - 4, GW + 8, GH + 8, 6);
      g.fill();
      // meltwater that froze on its way down the rock under the wall
      g.filter = 'blur(1.5px)';
      for (let k = 0; k < 7; k++) {
        const x = rand(GX + 6, GX + GW + 8), len = rand(18, 80);
        g.strokeStyle = `rgba(200,230,248,${rand(0.12, 0.28)})`;
        g.lineWidth = rand(2, 6);
        g.beginPath();
        g.moveTo(x, GY + GH);
        g.quadraticCurveTo(x + rand(-4, 4), GY + GH + len / 2, x - len * 0.12, GY + GH + len);
        g.stroke();
      }
      g.filter = 'none';
      g.restore();
      // snow along the rock's edge, thicker on the slope below; none where the ice itself is the face
      g.strokeStyle = 'rgba(234,242,250,0.62)';
      for (const [part, lw] of [[FACE.filter(([y]) => y < GY), 2.5], [FACE.filter(([y]) => y > GY + GH), 4]] as const) {
        g.lineWidth = lw;
        g.beginPath();
        for (const [y, x] of part) g.lineTo(x, y);
        g.stroke();
      }
    });
    // drawn over the ice: a rough rock lip over its right and bottom edges (so the wall sits in the mountain, not on
    // it), and a snow cornice along its top, spilling onto the rock beside it. Looks only: stones still hit the ice.
    const frost = layer((g) => {
      const right = GX + GW, bottom = GY + GH;
      const edge: [number, number][] = [];
      for (let y = GY - 8; y <= bottom; y += 9) edge.push([right - rand(2, 7), y]);
      for (let x = right - 6; x >= GX - 4; x -= 9) edge.push([x, bottom - rand(1, 5)]);
      edge.push([GX - 6, bottom + 4]);
      g.beginPath();
      g.moveTo(right + 16, GY - 8);
      for (const [x, y] of edge) g.lineTo(x, y);
      g.lineTo(GX - 6, bottom + 10);
      g.lineTo(right + 16, bottom + 10);
      g.closePath();
      g.save();
      g.clip();
      g.drawImage(rock, 0, 0, FW, FH);
      g.restore();
      g.strokeStyle = 'rgba(10,18,30,0.5)'; // the lip's edge, in shadow
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.beginPath();
      for (const [x, y] of edge) g.lineTo(x, y);
      g.stroke();
      g.beginPath();
      g.moveTo(GX - 6, GY + 3);
      for (let x = GX - 6; x <= GX + GW + 30; x += 7) g.lineTo(x, GY - 3 - rand(0, 5) + Math.max(0, x - GX - GW) * 0.12);
      for (let x = GX + GW + 30; x >= GX - 6; x -= 9) g.lineTo(x, GY + 2 + rand(0, 4));
      g.closePath();
      const cg = g.createLinearGradient(0, GY - 9, 0, GY + 6);
      cg.addColorStop(0, '#f4f8fc');
      cg.addColorStop(1, '#c6d6e6');
      g.fillStyle = cg;
      g.fill();
    });
    // jagged rays from where it hit: more cracks, more and longer rays, so the block visibly whitens before it goes
    const crack = (b: Block, px: number, py: number) => {
      const lk = look.get(b)!;
      for (let k = 0; k < 3; k++) {
        let a = Math.random() * Math.PI * 2, x = px, y = py;
        const pts = [x, y];
        const segs = 2 + Math.floor(Math.random() * 3) + Math.floor((b.cracks / b.hp) * 3);
        for (let s = 0; s < segs; s++) {
          a += (Math.random() - 0.5) * 0.9;
          const len = 5 + Math.random() * 10;
          (x += Math.cos(a) * len), (y += Math.sin(a) * len);
          pts.push(x, y);
        }
        lk.rays.push(pts);
      }
      lk.shake = 0.16;
      b.cracks++;
      for (let k = 0; k < 5; k++) bits.push({ x: px, y: py, vx: rand(-160, 30), vy: rand(-120, 40), life: rand(0.4, 0.8), s: rand(2, 4), c: '#e4f4fc', rot: rand(0, 6), vr: rand(-12, 12) });
      if (b.cracks >= b.hp) shatter(b);
    };
    const shatter = (b: Block) => {
      b.broken = true;
      const x0 = cellX(b), y0 = cellY(b);
      for (let k = 0; k < 16; k++)
        bits.push({ x: x0 + rand(6, CW - 6), y: y0 + rand(6, CH - 6), vx: rand(-170, 40), vy: rand(-140, 20), life: rand(0.9, 1.5), s: rand(5, 11), c: Math.random() < 0.5 ? '#d8eefa' : '#b4d9ef', rot: rand(0, 6), vr: rand(-8, 8) });
      const i = spots.findIndex((s) => s.b === b);
      if (i >= 0 && !won) (won = { i, t: 0 }), (pull = undefined), (cv.style.cursor = 'default');
    };
    const puff = (x: number, y: number, speed: number) => {
      for (let k = 0; k < Math.min(8, 2 + speed / 120); k++) bits.push({ x, y, vx: rand(-90, 60), vy: rand(-110, -10), life: rand(0.3, 0.7), s: rand(2, 4), c: 'rgba(240,246,252,0.85)', rot: 0, vr: 0 });
    };

    const grabbable = (x: number, y: number) => !won && reload <= 0 && Math.hypot(x - POUCH[0], y - POUCH[1]) < GRAB_R;
    const down = (e: PointerEvent) => {
      const [x, y] = fieldPoint(cv, e);
      if (!grabbable(x, y)) return;
      cv.setPointerCapture(e.pointerId);
      pull = clampPull(x - POUCH[0], y - POUCH[1]);
      cv.style.cursor = 'grabbing';
    };
    const move = (e: PointerEvent) => {
      const [x, y] = fieldPoint(cv, e);
      if (pull) {
        pull = clampPull(x - POUCH[0], y - POUCH[1]);
        // the pouch can't go into the snow
        if (POUCH[1] + pull[1] > GROUND - ROCK_R) pull[1] = GROUND - ROCK_R - POUCH[1];
      } else cv.style.cursor = grabbable(x, y) ? 'grab' : 'default';
    };
    const up = () => {
      if (!pull) return;
      const [dx, dy] = pull;
      pull = undefined;
      cv.style.cursor = 'default';
      if (Math.hypot(dx, dy) < MIN_PULL) return; // barely pulled: the stone just settles back
      const [vx, vy] = launch(dx, dy);
      if (vx < 0) emit({ type: 'game:slingback' }); // 🤫 flung away from the mountain
      stones.push({ x: POUCH[0] + dx, y: POUCH[1] + dy, vx, vy, rot: 0, still: 0, age: 0 });
      snap = { t: 0, dx, dy };
      reload = RELOAD;
      shots++;
    };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    const blockPath = (x: number, y: number) => {
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, CW - 2, CH - 2, 3);
    };
    const drawStone = (x: number, y: number, rot: number, a = 1) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y);
      ctx.rotate(rot);
      const g = ctx.createRadialGradient(-3, -3, 1, 0, 0, ROCK_R + 1);
      g.addColorStop(0, '#bcc1c9');
      g.addColorStop(1, '#5d636d');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, ROCK_R + 0.5, ROCK_R - 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,34,42,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    };
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(scene, 0, 0, FW, FH);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // a broken block leaves an ice cave: dark deep inside, a cold blue glow where the light gets in
      for (const b of blocks) {
        if (!b.broken) continue;
        const x = cellX(b), y = cellY(b);
        const hg = ctx.createLinearGradient(x, 0, x + CW, 0);
        hg.addColorStop(0, '#26506a');
        hg.addColorStop(1, '#0f2232');
        ctx.fillStyle = hg;
        ctx.fillRect(x, y, CW, CH);
        const top = ctx.createLinearGradient(0, y, 0, y + 14); // the ceiling's shadow
        top.addColorStop(0, 'rgba(6,14,22,0.55)');
        top.addColorStop(1, 'rgba(6,14,22,0)');
        ctx.fillStyle = top;
        ctx.fillRect(x, y, CW, 14);
      }

      // the ice, with its cracks: see-through enough that the frost bed behind shows at the seams
      for (const b of blocks) {
        if (b.broken) continue;
        const lk = look.get(b)!;
        const dx = lk.shake > 0 ? Math.sin(time * 70) * lk.shake * 8 : 0, dy = lk.shake > 0 ? Math.cos(time * 55) * lk.shake * 4 : 0;
        const x = cellX(b) + dx, y = cellY(b) + dy;
        const g = ctx.createLinearGradient(x, y, x + CW, y + CH);
        g.addColorStop(0, 'rgba(212,237,250,0.82)');
        g.addColorStop(0.55, 'rgba(164,207,233,0.78)');
        g.addColorStop(1, 'rgba(124,176,210,0.82)');
        ctx.fillStyle = g;
        blockPath(x, y);
        ctx.fill();
        const t = tint.get(b)!; // each block a shade of its own
        ctx.fillStyle = t > 0 ? `rgba(255,255,255,${t * 0.1})` : `rgba(40,95,135,${-t * 0.12})`;
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        for (const [bx, by, br] of bubbles.get(b)!) {
          ctx.beginPath();
          ctx.arc(x + bx, y + by, br, 0, Math.PI * 2);
          ctx.fill();
        }
        if (b.cracks) {
          ctx.fillStyle = `rgba(245,250,255,${(b.cracks / b.hp) * 0.3})`; // cracked ice clouds over
          blockPath(x, y);
          ctx.fill();
        }
        ctx.save();
        blockPath(x, y);
        ctx.clip();
        const shx = ((time * 40) % (FW + 400)) - 200; // one soft sheen drifting across the wall
        const sh = ctx.createLinearGradient(shx - 90, 0, shx + 90, 0);
        sh.addColorStop(0, 'rgba(255,255,255,0)');
        sh.addColorStop(0.5, 'rgba(255,255,255,0.22)');
        sh.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sh;
        ctx.fillRect(x, y, CW, CH);
        ctx.translate(dx, dy);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const [pass, style, lw] of [[1, 'rgba(40,90,125,0.45)', 2], [0, 'rgba(255,255,255,0.9)', 1]] as const) {
          ctx.strokeStyle = style;
          ctx.lineWidth = lw;
          ctx.beginPath();
          for (const pts of lk.rays) {
            ctx.moveTo(pts[0] + pass * 0.6, pts[1] + pass * 0.8);
            for (let k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k] + pass * 0.6, pts[k + 1] + pass * 0.8);
          }
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(235,248,255,0.16)';
        ctx.lineWidth = 1;
        blockPath(x + 0.5, y + 0.5);
        ctx.stroke();
      }
      ctx.drawImage(frost, 0, 0, FW, FH);

      // the animals: dim and blurred through the ice, sharp once freed
      spots.forEach((s, i) => {
        const cx = cellX(s.b) + CW / 2, cy = cellY(s.b) + CH / 2;
        if (won?.i === i) {
          const p = Math.min(1, won.t / 0.35);
          const k = 0.6 + p * 0.6 - Math.max(0, won.t - 0.35) * 0.15;
          const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, CW);
          glow.addColorStop(0, `rgba(255,230,140,${0.6 * p})`);
          glow.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, CW, 0, Math.PI * 2);
          ctx.fill();
          drawEmoji(ctx, s.emoji, cx, cy - p * 5, 36 * k, OUTLINE); // a thin edge: dark animals stay visible in the dark hole
          ctx.font = '600 12px system-ui, sans-serif';
          ctx.fillStyle = `rgba(247,248,251,${p})`;
          ctx.fillText(s.name, cx, cy + CH / 2 + 2);
          return;
        }
        const thin = s.b.cracks / s.b.hp; // thinner ice shows more
        const dim = won ? 0.18 : 0.45 + thin * 0.3;
        ctx.globalAlpha = dim;
        const blur = Math.round((1.6 - thin * 0.8) * 5) / 5; // in 0.2 px steps: a handful of cached pictures, not one per frame
        drawEmoji(ctx, s.emoji, cx, cy - 5 + Math.sin(time * 1.3 + i) * 1, 28, `blur(${blur}px)`);
        ctx.font = '10px system-ui, sans-serif';
        ctx.fillStyle = '#1c3550';
        ctx.fillText(s.name, cx, cy + 19);
        ctx.globalAlpha = 1;
      });

      for (const st of stones) drawStone(st.x, st.y, st.rot, Math.min(1, (6 - st.age) / 0.4, st.still > 0 ? 1 - st.still / 0.8 : 1));

      // the slingshot: the band's back half, the stone in the pouch, the band's front half over it
      const sp = snap.t < 0.35 ? Math.exp(-snap.t * 9) * Math.cos(snap.t * 38) : 0; // released: the pouch overshoots and settles
      const px = POUCH[0] + (pull ? pull[0] : snap.dx * sp), py = POUCH[1] + (pull ? pull[1] : snap.dy * sp);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#6b3d14';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(FORK[0], GROUND + 3);
      ctx.lineTo(...FORK);
      ctx.lineTo(...TIP_L);
      ctx.moveTo(...FORK);
      ctx.lineTo(...TIP_R);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,220,170,0.25)'; // a lit edge on the wood
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(FORK[0] - 3, GROUND);
      ctx.lineTo(FORK[0] - 3, FORK[1]);
      ctx.lineTo(TIP_L[0] - 3, TIP_L[1] + 2);
      ctx.stroke();
      ctx.strokeStyle = '#2a1a10';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(...TIP_L);
      ctx.lineTo(px - ROCK_R * 0.6, py);
      ctx.stroke();
      const ready = !won && (pull || reload < RELOAD * 0.999);
      if (ready) drawStone(px, py, 0, pull ? 1 : 1 - reload / RELOAD);
      ctx.strokeStyle = '#3a2416';
      ctx.beginPath();
      ctx.moveTo(px + ROCK_R * 0.6, py);
      ctx.lineTo(...TIP_R);
      ctx.stroke();

      // the aim: a few dots along the first moment of the flight, fading out
      if (pull && Math.hypot(pull[0], pull[1]) >= MIN_PULL) {
        const [vx, vy] = launch(pull[0], pull[1]);
        for (let k = 1; k <= AIM_DOTS; k++) {
          const t = (AIM_T * k) / AIM_DOTS;
          ctx.fillStyle = `rgba(247,248,251,${0.95 * (1 - k / (AIM_DOTS + 2))})`;
          ctx.beginPath();
          ctx.arc(px + vx * t, py + vy * t + 0.5 * GRAVITY * t * t, 4 - k * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (const p of bits) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.5));
        ctx.fillStyle = p.c;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66);
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      if (!shots && !won) {
        ctx.font = '13px system-ui, sans-serif';
        ctx.fillStyle = `rgba(205,210,221,${0.6 + Math.sin(time * 2) * 0.2})`;
        ctx.fillText('Grab the stone, pull back, let go.', 175, 300);
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); // never negative: the first rAF stamp can predate setup
      last = now;
      time += dt;
      reload = Math.max(0, reload - dt);
      snap.t += dt;
      for (const st of stones) {
        for (const h of stepRock(blocks, st, dt)) {
          if (h.speed <= CRACK_SPEED) continue;
          if (h.b && !h.b.broken) crack(h.b, Math.max(cellX(h.b) + 4, Math.min(cellX(h.b) + CW - 4, h.x)), Math.max(cellY(h.b) + 4, Math.min(cellY(h.b) + CH - 4, h.y)));
          else if (!h.b) puff(h.x, h.y, h.speed);
        }
        st.rot += (st.vx / ROCK_R) * dt; // rolls as it goes
        st.age += dt;
        if (Math.hypot(st.vx, st.vy) < 25 || st.still > 0) st.still += dt;
      }
      for (let k = stones.length - 1; k >= 0; k--) {
        const st = stones[k];
        if (st.still > 0.8 || st.age > 6 || st.x < -40 || st.x > FW + 40 || st.y > FH + 40) stones.splice(k, 1);
      }
      for (const lk of look.values()) lk.shake = Math.max(0, lk.shake - dt);
      for (const p of bits) (p.vy += 520 * dt), (p.x += p.vx * dt), (p.y += p.vy * dt), (p.rot += p.vr * dt), (p.life -= dt);
      for (let k = bits.length - 1; k >= 0; k--) if (bits[k].life <= 0 || bits[k].y > FH + 20) bits.splice(k, 1);
      if (won) {
        won.t += dt;
        if (won.t > WIN_BEAT && won.t - dt <= WIN_BEAT) done.current(won.i); // a beat to see which one it was
      }
      draw();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" style={{ cursor: 'default', touchAction: 'none' }} />;
}
