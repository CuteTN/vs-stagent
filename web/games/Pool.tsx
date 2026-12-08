import { useEffect, useRef } from 'react';
import { emit } from '../events.ts';
import { drawEmoji, FH, FW, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';
import { aim, B, clampPull, CORNER_M, cueStart, CX, CY, freeSpot, H, L, moving, POCKETS, power, R, rack, RT, shot, SIDE_M, step, T, W, type Ball, type Pocket } from './pool-physics.ts';

// ---- 🎱 Billiard Pool ---------------------------------------------------------------------------------------------
// A top-down table, ten balls racked at the foot: two per animal, in that animal's colour. Pull back from the white
// ball and let go; pot them all. The animal on the LAST ball to drop is the prize, so the end game is a choice.
// No fouls and no losing: a potted white just comes back somewhere random on the table.

/** the score row under the table */
const ROW_Y = 504;
/** one per prize slot, all far from the felt's green and from each other */
const COLOURS = ['#f2c12e', '#2f6fde', '#e0453a', '#8a52d6', '#f08a24'];
const RAIL = 30, CUSHION = 11;
const GRAB_R = 80, WIN_BEAT = 1.3, SINK_T = 0.28, FADE_T = 0.45, STRIKE_T = 0.07;

interface Sink { ball: Ball; pocket: Pocket; x: number; y: number; t: number }

/** the drawn hole sits deeper than the capture circle (pool-physics.ts): the mouth reads as a funnel into it */
const holeOf = (p: Pocket): [number, number, number] =>
  p.side ? [p.x, p.y + (p.y < CY ? -12 : 12), 24] : [p.x + (p.x < CX ? -12 : 12), p.y + (p.y < CY ? -12 : 12), 27];

export function BilliardPool({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const animals = prizes.slice(0, 5).map((emoji, i) => ({ emoji, name: nameOf(emoji), colour: COLOURS[i % COLOURS.length] }));
    const kinds = animals.flatMap((_, i) => [i, i]);
    for (let k = kinds.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [kinds[k], kinds[j]] = [kinds[j], kinds[k]];
    }
    const balls: Ball[] = [cueStart(), ...rack(kinds)];
    const sinks: Sink[] = [];
    let cue: Ball | undefined = balls[0];
    let fade = FADE_T; // the white's fade-in after it comes back
    let pull: [number, number] | undefined;
    let strike: { t: number; ux: number; uy: number; gap: number; x: number; y: number } | undefined;
    let shots = 0, raf = 0, last = performance.now(), time = 0, paid = false;
    let won: { i: number; t: number } | undefined;

    // ---- the table never changes: painted once, then only copied
    const table = document.createElement('canvas');
    table.width = FW * dpr;
    table.height = FH * dpr;
    {
      const g = table.getContext('2d')!;
      g.scale(dpr, dpr);
      const bg = g.createLinearGradient(0, 0, 0, FH);
      bg.addColorStop(0, '#2b3350');
      bg.addColorStop(1, '#1c2236');
      g.fillStyle = bg;
      g.fillRect(0, 0, FW, FH);
      const o = RAIL + CUSHION;
      g.fillStyle = 'rgba(0,0,0,0.35)'; // the table's shadow on the floor
      g.beginPath();
      g.roundRect(L - o + 4, T - o + 8, W + 2 * o, H + 2 * o, 18);
      g.fill();
      const wood = g.createLinearGradient(0, T - o, 0, B + o);
      wood.addColorStop(0, '#7a4524');
      wood.addColorStop(0.5, '#5c321a');
      wood.addColorStop(1, '#4a2814');
      g.fillStyle = wood;
      g.beginPath();
      g.roundRect(L - o, T - o, W + 2 * o, H + 2 * o, 16);
      g.fill();
      g.strokeStyle = 'rgba(255,214,170,0.18)'; // a lit bevel on the rail's outer edge
      g.lineWidth = 2;
      g.stroke();
      g.strokeStyle = 'rgba(255,220,180,0.06)'; // grain
      g.lineWidth = 1;
      for (let k = 0; k < 40; k++) {
        const y = T - o + 3 + Math.random() * (H + 2 * o - 6);
        g.beginPath();
        g.moveTo(L - o + 6, y);
        g.bezierCurveTo(L + W * 0.3, y + Math.random() * 4 - 2, L + W * 0.7, y + Math.random() * 4 - 2, RT + o - 6, y);
        g.stroke();
      }
      // the felt runs under the cushions to the rail
      const felt = g.createRadialGradient(CX, CY, 40, CX, CY, W * 0.62);
      felt.addColorStop(0, '#2f8a52');
      felt.addColorStop(1, '#1d6139');
      g.fillStyle = felt;
      g.fillRect(L - CUSHION, T - CUSHION, W + 2 * CUSHION, H + 2 * CUSHION);
      g.fillStyle = 'rgba(255,255,255,0.025)'; // the cloth's nap: never one flat green
      for (let k = 0; k < 900; k++) g.fillRect(L + Math.random() * W, T + Math.random() * H, 1.2, 1.2);
      // the pockets: a dark throat from jaw to jaw, then the hole
      for (const p of POCKETS) {
        const [hx, hy, hr] = holeOf(p);
        const sx = p.x < CX ? -1 : 1, sy = p.y < CY ? -1 : 1;
        g.fillStyle = '#0d0f12';
        g.beginPath();
        if (p.side) {
          const ey = sy < 0 ? T : B;
          g.moveTo(CX - SIDE_M, ey);
          g.lineTo(CX - SIDE_M + 8, ey + sy * CUSHION);
          g.lineTo(CX + SIDE_M - 8, ey + sy * CUSHION);
          g.lineTo(CX + SIDE_M, ey);
        } else {
          const ex = sx < 0 ? L : RT, ey = sy < 0 ? T : B;
          g.moveTo(ex - sx * CORNER_M, ey);
          g.lineTo(ex - sx * (CORNER_M - 8), ey + sy * CUSHION);
          g.lineTo(ex + sx * CUSHION, ey + sy * CUSHION);
          g.lineTo(ex + sx * CUSHION, ey - sy * (CORNER_M - 8));
          g.lineTo(ex, ey - sy * CORNER_M);
        }
        g.closePath();
        g.fill();
        const hg = g.createRadialGradient(hx, hy, 2, hx, hy, hr);
        hg.addColorStop(0, '#000');
        hg.addColorStop(0.8, '#121418');
        hg.addColorStop(1, '#2a2d33');
        g.fillStyle = hg;
        g.beginPath();
        g.arc(hx, hy, hr, 0, Math.PI * 2);
        g.fill();
      }
      // cushions: a darker green band with its nose lit, the jaws cut at an angle into each pocket
      const band = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
        const ux = Math.sign(bx - ax), uy = Math.sign(by - ay);
        g.fillStyle = '#17532f';
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
        // the back runs on past the nose into each throat, like a real jaw
        g.lineTo(bx + nx * CUSHION + ux * 8, by + ny * CUSHION + uy * 8);
        g.lineTo(ax + nx * CUSHION - ux * 8, ay + ny * CUSHION - uy * 8);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(160,230,180,0.25)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
        g.stroke();
      };
      band(L + CORNER_M, T, CX - SIDE_M, T, 0, -1);
      band(CX + SIDE_M, T, RT - CORNER_M, T, 0, -1);
      band(L + CORNER_M, B, CX - SIDE_M, B, 0, 1);
      band(CX + SIDE_M, B, RT - CORNER_M, B, 0, 1);
      band(L, T + CORNER_M, L, B - CORNER_M, -1, 0);
      band(RT, T + CORNER_M, RT, B - CORNER_M, 1, 0);
      // diamonds on the rails, the head string and the foot spot: what makes it read as a pool table at a glance
      g.fillStyle = 'rgba(240,226,200,0.75)';
      const dy = RAIL / 2 + CUSHION;
      for (let k = 1; k < 8; k++) {
        if (k === 4) continue;
        for (const y of [T - dy, B + dy]) {
          g.beginPath();
          g.arc(L + (W * k) / 8, y, 2.2, 0, Math.PI * 2);
          g.fill();
        }
      }
      for (let k = 1; k < 4; k++)
        for (const x of [L - dy, RT + dy]) {
          g.beginPath();
          g.arc(x, T + (H * k) / 4, 2.2, 0, Math.PI * 2);
          g.fill();
        }
      g.strokeStyle = 'rgba(255,255,255,0.08)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(L + W * 0.25, T);
      g.lineTo(L + W * 0.25, B);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath();
      g.arc(L + W * 0.72, CY, 2, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.08)'; // the score row's divider
      g.beginPath();
      g.moveTo(24, ROW_Y);
      g.lineTo(FW - 24, ROW_Y);
      g.stroke();
    }

    const ready = () => !won && !!cue && fade >= FADE_T && !moving(balls) && !sinks.length;
    const down = (e: PointerEvent) => {
      if (!ready()) return;
      const [x, y] = fieldPoint(cv, e);
      if (Math.hypot(x - cue!.x, y - cue!.y) > GRAB_R) return;
      cv.setPointerCapture(e.pointerId);
      pull = clampPull(x - cue!.x, y - cue!.y);
      cv.style.cursor = 'grabbing';
    };
    const move = (e: PointerEvent) => {
      const [x, y] = fieldPoint(cv, e);
      if (pull && cue) pull = clampPull(x - cue.x, y - cue.y);
      else cv.style.cursor = ready() && Math.hypot(x - cue!.x, y - cue!.y) <= GRAB_R ? 'grab' : 'default';
    };
    /** animal balls potted since the last shot: 2 = 🤫 Two in the Pocket */
    let inShot = 0;
    const up = () => {
      if (!pull || !cue) return;
      const [dx, dy] = pull;
      pull = undefined;
      cv.style.cursor = 'default';
      const v = shot(dx, dy);
      if (!v) return; // let go over the ball itself: no shot
      const l = Math.hypot(dx, dy);
      strike = { t: 0, ux: -dx / l, uy: -dy / l, gap: 6 + power(dx, dy) * 60, x: cue.x, y: cue.y };
      [cue.vx, cue.vy] = v;
      shots++;
      inShot = 0;
    };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    const drawBall = (b: Ball, x: number, y: number, k = 1, a = 1) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(x + 2.5 * k, y + 3 * k, R * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = b.kind < 0 ? '#f4f1e6' : animals[b.kind].colour;
      ctx.beginPath();
      ctx.arc(x, y, R * k, 0, Math.PI * 2);
      ctx.fill();
      if (b.kind >= 0) {
        // the number spot of a real ball, carrying the animal instead
        ctx.fillStyle = '#fbfaf5';
        ctx.beginPath();
        ctx.arc(x, y, R * 0.72 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(x, y);
        ctx.scale(k, k); // one cached sprite size, scaled: a sinking ball would otherwise make a sprite per frame
        drawEmoji(ctx, animals[b.kind].emoji, 0, 0.5, R * 1.2);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      // light and shade over colour and spot alike, so the spot sits on a sphere, not a sticker
      const g = ctx.createRadialGradient(x - R * 0.35 * k, y - R * 0.4 * k, 1, x, y, R * k);
      g.addColorStop(0, 'rgba(255,255,255,0.6)');
      g.addColorStop(0.3, 'rgba(255,255,255,0)');
      g.addColorStop(0.7, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.4)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, R * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawStick = (x: number, y: number, ux: number, uy: number, gap: number, a: number) => {
      // ux, uy = the way the shot goes; the stick lies behind the ball, pointing along it
      const tx = x - ux * (R + gap), ty = y - uy * (R + gap);
      const len = 330;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(tx + 4, ty + 6);
      ctx.lineTo(tx - ux * len + 4, ty - uy * len + 6);
      ctx.stroke();
      const sg = ctx.createLinearGradient(tx, ty, tx - ux * len, ty - uy * len);
      sg.addColorStop(0, '#e8d6b0');
      sg.addColorStop(0.6, '#c49a5c');
      sg.addColorStop(0.62, '#3a2416');
      sg.addColorStop(1, '#22150c');
      ctx.strokeStyle = sg;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(tx - ux * 6, ty - uy * 6);
      ctx.lineTo(tx - ux * len, ty - uy * len);
      ctx.stroke();
      ctx.strokeStyle = '#5b8fd6'; // chalked tip
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - ux * 6, ty - uy * 6);
      ctx.stroke();
      ctx.restore();
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(table, 0, 0, FW, FH);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const s of sinks) {
        const p = Math.min(1, s.t / SINK_T);
        const [hx, hy] = holeOf(s.pocket);
        drawBall(s.ball, s.x + (hx - s.x) * p, s.y + (hy - s.y) * p, 1 - p * 0.55, 1 - p * 0.85);
      }
      for (const b of balls) drawBall(b, b.x, b.y, 1, b === cue ? Math.min(1, fade / FADE_T) : 1);

      if (cue && pull) {
        const pw = power(pull[0], pull[1]);
        const l = Math.hypot(pull[0], pull[1]) || 1;
        const ux = -pull[0] / l, uy = -pull[1] / l;
        if (pw > 0) {
          const a = aim(balls, cue, ux, uy);
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(255,255,255,0.6)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cue.x + ux * R, cue.y + uy * R);
          ctx.lineTo(a.x, a.y);
          ctx.stroke();
          ctx.setLineDash([]);
          if (a.kind === 'ball') {
            ctx.strokeStyle = 'rgba(255,255,255,0.55)';
            ctx.beginPath();
            ctx.arc(a.x, a.y, R, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,240,170,0.85)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(a.hit.x + a.dirX * R, a.hit.y + a.dirY * R);
            ctx.lineTo(a.hit.x + a.dirX * (R + 46), a.hit.y + a.dirY * (R + 46));
            ctx.stroke();
          } else {
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            ctx.beginPath();
            ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        drawStick(cue.x, cue.y, ux, uy, 6 + pw * 60, 1);
      }
      if (strike && strike.t < STRIKE_T + 0.2) {
        // the stick drives through the ball's old spot, then fades
        const p = Math.min(1, strike.t / STRIKE_T);
        drawStick(strike.x, strike.y, strike.ux, strike.uy, strike.gap * (1 - p) - p * 4, 1 - Math.max(0, strike.t - STRIKE_T) / 0.2);
      }

      // the score row: how many of each animal's balls are still on the table
      const slot = FW / animals.length, ry = (ROW_Y + FH) / 2;
      animals.forEach((an, i) => {
        const left = balls.filter((b) => b.kind === i).length + sinks.filter((s) => s.ball.kind === i).length;
        const x = slot * (i + 0.5);
        const hit = won?.i === i;
        ctx.globalAlpha = won ? (hit ? 1 : 0.25) : left ? 1 : 0.28;
        if (hit) {
          const gl = ctx.createRadialGradient(x - 14, ry, 2, x - 14, ry, 34);
          gl.addColorStop(0, `rgba(255,230,140,${Math.min(0.6, won!.t)})`);
          gl.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = gl;
          ctx.fillRect(x - 50, ROW_Y, 72, FH - ROW_Y);
        }
        ctx.fillStyle = an.colour;
        ctx.beginPath();
        ctx.arc(x - 14, ry, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbfaf5';
        ctx.beginPath();
        ctx.arc(x - 14, ry, 10, 0, Math.PI * 2);
        ctx.fill();
        drawEmoji(ctx, an.emoji, x - 14, ry + 0.5, 16);
        ctx.font = '600 15px system-ui, sans-serif';
        ctx.fillStyle = '#e8eaf0';
        ctx.textAlign = 'left';
        ctx.fillText(`× ${left}`, x + 6, ry + 1);
        ctx.textAlign = 'center';
      });
      ctx.globalAlpha = 1;

      if (won) {
        // the prize above the table: the animal grows in, its name under it
        const p = Math.min(1, won.t / 0.35);
        const an = animals[won.i];
        const gl = ctx.createRadialGradient(CX, 38, 4, CX, 38, 60);
        gl.addColorStop(0, `rgba(255,230,140,${0.45 * p})`);
        gl.addColorStop(1, 'rgba(255,230,140,0)');
        ctx.fillStyle = gl;
        ctx.fillRect(CX - 70, 0, 140, 80);
        drawEmoji(ctx, an.emoji, CX - 4 - 40, 36, 22 + p * 12, OUTLINE);
        ctx.font = '600 16px system-ui, sans-serif';
        ctx.fillStyle = `rgba(247,248,251,${p})`;
        ctx.textAlign = 'left';
        ctx.fillText(an.name, CX - 18, 37);
        ctx.textAlign = 'center';
      } else if (!shots) {
        ctx.font = '13px system-ui, sans-serif';
        ctx.fillStyle = `rgba(205,210,221,${0.6 + Math.sin(time * 2) * 0.2})`;
        ctx.fillText('Pull back from the white ball and let go. The last ball in is yours.', CX, 30);
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); // never negative: the first rAF stamp can predate setup
      last = now;
      time += dt;
      if (strike) strike.t += dt;
      for (const { ball, pocket } of step(balls, dt)) {
        sinks.push({ ball, pocket, x: ball.x, y: ball.y, t: 0 });
        if (ball === cue) cue = undefined;
        else if (++inShot === 2) emit({ type: 'game:doubledip' }); // 2 animal balls off one shot: fires now, test coins too
        // the moment the last animal ball drops, it's decided: a white falling on the same shot changes nothing
        else if (!won && !balls.some((b) => b.kind >= 0)) (won = { i: ball.kind, t: 0 }), (pull = undefined);
      }
      for (const s of sinks) s.t += dt;
      for (let k = sinks.length - 1; k >= 0; k--) if (sinks[k].t > SINK_T) sinks.splice(k, 1);
      if (!cue && !won && !moving(balls) && !sinks.length) {
        // a scratch: back somewhere random once the table is still, so it can't be placed for an easy pot
        const [x, y] = freeSpot(balls);
        cue = { x, y, vx: 0, vy: 0, kind: -1 };
        balls.push(cue);
        fade = 0;
      }
      fade = Math.min(FADE_T, fade + dt);
      if (won) {
        won.t += dt;
        if (won.t > WIN_BEAT && !paid) (paid = true), done.current(won.i); // a beat to see which one it was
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
