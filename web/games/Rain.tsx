import { useEffect, useRef } from 'react';
import { drawEmoji, EMOJI_FONT, FH, FW, board, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';

// ---- 🌧️ Rain Catcher (D-937) ---------------------------------------------------------------------------------------
const GOAL = 50;
const HEAD_H = 64, SKY_Y = HEAD_H + 6, GROUND_Y = FH - 12;
const EW = 30, EH = 38;
const BASK_Y = 500, BASK_W = 92, BASK_H = 30, BASK_SPEED = 560;
// each animal drops ~0.62 eggs/s: catching every one of yours takes ~80 s, real play (misses, dodges) 90–120 s (D-929)
const PER_ANIMAL = 0.62;
const FALL_MIN = 105, FALL_MAX = 165;
// a new egg keeps clear of the ones still near the top, so two never arrive stacked and force a catch you didn't want
const SPACING = 62, SPACING_ZONE = 150;
const COLORS = ['#ff6b77', '#ffa94d', '#ffd84a', '#72dd8c', '#4cc3ff', '#c3a8ff'];
const STREAKS = 70;
// 🪨 now and then a rock: catch it and it breaks 2 eggs of whoever leads, then 3 more at random (any animal, the leader too)
const ROCK_GAP: [number, number] = [6, 11], ROCK_LEAD = 2, ROCK_RANDOM = 3;
/** 🏅 every animal over this many caught eggs at the same moment */
const HEAVY = 40;

/** i = the animal, or -1 for a 🪨 rock */
interface Egg { i: number; x: number; y: number; vy: number; ph: number; age: number }
interface Splat { i: number; x: number; t: number; bits: { dx: number; dy: number; vx: number; vy: number }[] }
interface Plus { i: number; x: number; y: number; t: number; text?: string }

// a bag of every animal, shuffled: over each round each animal drops the same number, so no one's luck runs dry
const shuffled = (n: number) => {
  const a = Array.from({ length: n }, (_, k) => k);
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1));
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
};

const eggPath = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  // narrower on top, round at the bottom: centred on (0,0)
  ctx.beginPath();
  ctx.moveTo(0, -h / 2);
  ctx.bezierCurveTo(w * 0.42, -h / 2, w / 2, h * 0.05, w / 2, h * 0.14);
  ctx.bezierCurveTo(w / 2, h * 0.38, w * 0.28, h / 2, 0, h / 2);
  ctx.bezierCurveTo(-w * 0.28, h / 2, -w / 2, h * 0.38, -w / 2, h * 0.14);
  ctx.bezierCurveTo(-w / 2, h * 0.05, -w * 0.42, -h / 2, 0, -h / 2);
  ctx.closePath();
};

export function RainCatcher({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const n = prizes.length;
    const colW = FW / n;
    const slots = prizes.map((emoji, i) => ({ emoji, name: nameOf(emoji), c: COLORS[i % COLORS.length], count: 0, shown: 0, pulse: 0 }));
    const eggs: Egg[] = [];
    const splats: Splat[] = [];
    const pluses: Plus[] = [];
    const streaks = Array.from({ length: STREAKS }, () => ({ x: Math.random() * FW, y: Math.random() * FH, v: 420 + Math.random() * 260, l: 10 + Math.random() * 16, a: 0.05 + Math.random() * 0.09 }));
    let bag: number[] = [];
    let spawnIn = 0.6;
    let rockIn = ROCK_GAP[0] + Math.random() * (ROCK_GAP[1] - ROCK_GAP[0]);
    let heavy = false;
    let bx = FW / 2, target = FW / 2, keys = 0;
    let bob = 0, bobV = 0; // the basket's little dip on a catch, as a spring so it settles instead of snapping back
    let won: { i: number; t: number } | undefined;
    let raf = 0, last = performance.now(), time = 0;

    const clampX = (x: number) => Math.max(BASK_W / 2 + 4, Math.min(FW - BASK_W / 2 - 4, x));
    const move = (e: PointerEvent) => (target = clampX(fieldPoint(cv, e)[0]));
    const key = (e: KeyboardEvent, down: boolean) => {
      const k = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? 2 : 0; // (no letters: those are the app's shortcuts)
      if (!k) return;
      e.preventDefault();
      keys = down ? keys | k : keys & ~k;
    };
    const kd = (e: KeyboardEvent) => key(e, true), ku = (e: KeyboardEvent) => key(e, false);
    cv.addEventListener('pointermove', move);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    const spawn = (rock = false) => {
      if (!bag.length && !rock) bag = shuffled(n);
      const i = rock ? -1 : bag.pop()!;
      let x = 0;
      for (let tries = 0; tries < 10; tries++) {
        x = EW + Math.random() * (FW - EW * 2);
        if (!eggs.some((e) => e.y < SKY_Y + SPACING_ZONE && Math.abs(e.x - x) < SPACING)) break;
      }
      eggs.push({ i, x, y: SKY_Y - EH / 2, vy: FALL_MIN + Math.random() * (FALL_MAX - FALL_MIN), ph: Math.random() * Math.PI * 2, age: 0 });
    };
    // 🪨 caught a rock: the leader loses 2 (a tie: one of them at random), then 3 eggs go at random, each one egg out of
    // everything in the basket, so an animal with more eggs is likelier to lose one. Returns how many broke.
    const smash = () => {
      let lost = 0;
      const top = Math.max(...slots.map((o) => o.count));
      if (top > 0) {
        const leaders = slots.filter((o) => o.count === top);
        const l = leaders[Math.floor(Math.random() * leaders.length)];
        const k = Math.min(ROCK_LEAD, l.count);
        (l.count -= k), (lost += k), (l.pulse = 1);
      }
      for (let r = 0; r < ROCK_RANDOM; r++) {
        const total = slots.reduce((t, o) => t + o.count, 0);
        if (!total) break;
        let pick = Math.random() * total;
        const o = slots.find((x) => (pick -= x.count) < 0) ?? slots.find((x) => x.count > 0)!;
        (o.count--, lost++), (o.pulse = 1);
      }
      return lost;
    };
    const wobbleX = (e: Egg) => Math.sin(time * 1.7 + e.ph) * 5;

    const step = (dt: number) => {
      if (!won) {
        spawnIn -= dt;
        if (spawnIn <= 0) {
          spawn();
          const gap = 1 / (PER_ANIMAL * n);
          spawnIn = gap * (0.6 + Math.random() * 0.8); // jitter: rain, not a metronome
        }
        rockIn -= dt;
        if (rockIn <= 0) (spawn(true), (rockIn = ROCK_GAP[0] + Math.random() * (ROCK_GAP[1] - ROCK_GAP[0])));
      }
      for (let k = eggs.length - 1; k >= 0; k--) {
        const e = eggs[k];
        const prev = e.y + EH / 2;
        e.age += dt;
        e.y += e.vy * dt;
        const ex = e.x + wobbleX(e);
        const bottom = e.y + EH / 2;
        const rim = BASK_Y + bob;
        // caught only as it crosses the rim from above: an egg already past the rim can't be scooped up sideways
        if (!won && prev <= rim + 4 && bottom > rim + 4 && Math.abs(ex - bx) < BASK_W / 2 + 2) {
          eggs.splice(k, 1);
          bobV += 110;
          if (e.i < 0) {
            const lost = smash();
            if (lost) pluses.push({ i: -1, x: ex, y: rim - 14, t: 0, text: `-${lost}` });
            continue;
          }
          const s = slots[e.i];
          s.count++;
          s.pulse = 1;
          if (slots.every((o) => o.count > HEAVY)) heavy = true;
          pluses.push({ i: e.i, x: ex, y: rim - 14, t: 0 });
          if (s.count >= GOAL) won = { i: e.i, t: 0 };
          continue;
        }
        if (bottom >= GROUND_Y) {
          eggs.splice(k, 1);
          if (e.i < 0) continue; // a rock just lands
          splats.push({ i: e.i, x: ex, t: 0, bits: Array.from({ length: 5 }, () => ({ dx: 0, dy: 0, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 70 })) });
        }
      }
      for (const s of splats) {
        s.t += dt;
        for (const b of s.bits) (b.vy += 320 * dt), (b.dx += b.vx * dt), (b.dy = Math.min(0, b.dy + b.vy * dt));
      }
      for (let k = splats.length - 1; k >= 0; k--) if (splats[k].t > 1.4) splats.splice(k, 1);
      for (const p of pluses) (p.t += dt), (p.y -= 34 * dt);
      for (let k = pluses.length - 1; k >= 0; k--) if (pluses[k].t > 0.9) pluses.splice(k, 1);
      for (const s of slots) (s.shown += (s.count - s.shown) * Math.min(1, dt * 8)), (s.pulse = Math.max(0, s.pulse - dt * 2.5));
      for (const r of streaks) {
        r.y += r.v * dt;
        r.x -= r.v * 0.12 * dt;
        if (r.y > FH + r.l) (r.y = -r.l), (r.x = Math.random() * (FW + 60));
      }
    };

    const drawHeader = () => {
      ctx.fillStyle = 'rgba(15,19,32,0.45)';
      ctx.fillRect(0, 0, FW, HEAD_H);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, HEAD_H, FW, 1);
      slots.forEach((s, i) => {
        const cx = colW * (i + 0.5);
        const hit = won?.i === i;
        const dim = won && !hit ? 0.35 : 1;
        if (hit) {
          const glow = ctx.createRadialGradient(cx, HEAD_H / 2, 4, cx, HEAD_H / 2, colW * 0.6);
          glow.addColorStop(0, `rgba(255,230,140,${0.45 * Math.min(1, won!.t * 3)})`);
          glow.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(cx - colW / 2, 0, colW, HEAD_H);
        }
        ctx.globalAlpha = dim;
        const k = hit ? 1 + Math.min(1, won!.t * 3) * 0.3 : 1 + s.pulse * 0.12;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(24 * k)}px ${EMOJI_FONT}`;
        drawEmoji(ctx, s.emoji, cx - colW / 2 + 22, 24, 24 * k, OUTLINE);
        ctx.textAlign = 'left';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.fillStyle = '#e4e7ef';
        const nameX = cx - colW / 2 + 40;
        let name = s.name;
        while (name.length > 3 && ctx.measureText(name).width > colW - 46) name = name.slice(0, -2) + '…';
        ctx.fillText(name, nameX, 18);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = s.c;
        ctx.fillText(`${s.count} / ${GOAL}`, nameX, 33);
        const barX = cx - colW / 2 + 10, barW = colW - 20, barY = 48;
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, 6, 3);
        ctx.fill();
        ctx.fillStyle = s.c;
        ctx.beginPath();
        ctx.roundRect(barX, barY, Math.max(6, (barW * Math.min(GOAL, s.shown)) / GOAL), 6, 3);
        ctx.fill();
        ctx.globalAlpha = 1;
      });
    };

    const drawEgg = (e: Egg) => {
      if (e.i < 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, e.age / 0.35) * (won ? 0.45 : 1);
        ctx.translate(e.x + wobbleX(e), e.y);
        ctx.rotate(e.age * 2 + e.ph); // tumbling, not wobbling like an egg
        drawEmoji(ctx, '🪨', 0, 0, 30, OUTLINE);
        ctx.restore();
        return;
      }
      const s = slots[e.i];
      ctx.save();
      ctx.globalAlpha = Math.min(1, e.age / 0.35) * (won ? 0.45 : 1);
      ctx.translate(e.x + wobbleX(e), e.y);
      ctx.rotate(Math.sin(time * 2.3 + e.ph) * 0.14);
      eggPath(ctx, EW, EH);
      const g = ctx.createLinearGradient(-EW / 2, -EH / 2, EW / 2, EH / 2);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, s.c);
      g.addColorStop(1, s.c);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,19,32,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = `18px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawEmoji(ctx, s.emoji, 0, 4, 18, OUTLINE);
      ctx.restore();
    };

    const drawBasket = () => {
      const y = BASK_Y + bob, x0 = bx - BASK_W / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(bx, GROUND_Y + 2, BASK_W * 0.5, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      // body: wider at the rim, a little narrower at the base
      ctx.fillStyle = '#b98a57';
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + BASK_W, y);
      ctx.lineTo(x0 + BASK_W - 10, y + BASK_H);
      ctx.lineTo(x0 + 10, y + BASK_H);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(80,52,26,0.45)';
      ctx.lineWidth = 1.5;
      for (let k = 1; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(x0, y + (BASK_H * k) / 3);
        ctx.lineTo(x0 + BASK_W, y + (BASK_H * k) / 3);
        ctx.stroke();
      }
      for (let k = 0; k <= 9; k++) {
        ctx.beginPath();
        ctx.moveTo(x0 + (BASK_W * k) / 9, y);
        ctx.lineTo(x0 + 10 + ((BASK_W - 20) * k) / 9, y + BASK_H);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = '#d9a86c';
      ctx.beginPath();
      ctx.roundRect(x0 - 4, y - 4, BASK_W + 8, 8, 4);
      ctx.fill();
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      board(ctx);
      ctx.lineWidth = 1;
      for (const r of streaks) {
        ctx.strokeStyle = `rgba(200,215,255,${r.a})`;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + r.l * 0.12, r.y - r.l);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, GROUND_Y, FW, FH - GROUND_Y);
      for (const s of splats) {
        const a = Math.max(0, 1 - s.t / 1.4);
        const c = slots[s.i].c;
        ctx.globalAlpha = a * 0.8;
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath();
        ctx.ellipse(s.x, GROUND_Y + 1, 9 + Math.min(1, s.t * 6) * 9, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = c;
        for (const b of s.bits) {
          ctx.beginPath();
          ctx.arc(s.x + b.dx, GROUND_Y + b.dy, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      for (const e of eggs) drawEgg(e);
      drawBasket();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 16px system-ui, sans-serif';
      for (const p of pluses) {
        ctx.globalAlpha = Math.max(0, 1 - p.t / 0.9);
        ctx.fillStyle = p.i < 0 ? '#ff6b77' : slots[p.i].c;
        ctx.fillText(p.text ?? '+1', p.x, p.y);
      }
      ctx.globalAlpha = 1;
      drawHeader();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); // never negative: the first rAF stamp can predate setup
      last = now;
      time += dt;
      if (keys & 1) target = clampX(target - BASK_SPEED * dt);
      if (keys & 2) target = clampX(target + BASK_SPEED * dt);
      bx += (target - bx) * Math.min(1, dt * 18); // a soft follow, quick enough to feel direct
      bobV += (-300 * bob - 14 * bobV) * dt;
      bob += bobV * dt;
      if (won) {
        won.t += dt;
        if (won.t > 0.9 && won.t - dt <= 0.9) done.current(won.i, heavy ? ['heavy'] : []); // a beat to see which one it was
      }
      step(dt);
      draw();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointermove', move);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" />;
}
