import { useEffect, useRef } from 'react';
import { drawEmoji, FH, FW, nameOf, outline, type GameProps } from './kit.ts';

// ---- 🧱 Brick Breaker (D-930) --------------------------------------------------------------------------------------
const PRIZE_Y = 52, PRIZE_R = 24;
// 6 rows, the top 2 take 2 hits: a minute or two to break through (D-929; 5 single rows took a bot 26 s, 7 rows with 3 tough ones about 4 min)
// wall to wall: an open lane at either side let the ball up the edges too easily, so the side animals won far more often
const COLS = 12, ROWS = 6, TOUGH = 2, GAP = 4, BW = (FW - (COLS - 1) * GAP) / COLS, BH = 16, BX0 = 0, BY0 = 106;
const PAD_Y = 520, PAD_W = 104, PAD_H = 12;
const BALL_R = 7, SPEED0 = 360, SPEED_MAX = 470;
const ROW_COLORS = ['#ff6b77', '#ff9d5c', '#ffd23f', '#7ce394', '#4cc3ff', '#c3b5ff'];

interface Brick { x: number; y: number; hp: number; full: number; c: string }
interface Bit { x: number; y: number; vx: number; vy: number; life: number; c: string }

export function BrickBreaker({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    cv.width = FW * dpr;
    cv.height = FH * dpr;
    const OUTLINE = outline(cv);
    const spots = prizes.map((emoji, i) => ({ emoji, name: nameOf(emoji), x: (FW / prizes.length) * (i + 0.5), y: PRIZE_Y }));
    const bricks: Brick[] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) bricks.push({ x: BX0 + c * (BW + GAP), y: BY0 + r * (BH + GAP), hp: r < TOUGH ? 2 : 1, full: r < TOUGH ? 2 : 1, c: ROW_COLORS[r] });
    const bits: Bit[] = [];
    let pad = FW / 2, padV = 0, keys = 0;
    let speed = SPEED0;
    // the ball waits on the paddle a moment, then takes off a random way (a drop = the same: that's its only cost)
    const ball = { x: FW / 2, y: PAD_Y - BALL_R - 2, vx: 0, vy: 0, wait: 0.9 };
    const serve = () => Object.assign(ball, { x: pad, y: PAD_Y - BALL_R - 2, vx: 0, vy: 0, wait: 0.7 });
    const launch = () => {
      const a = -Math.PI / 2 + (Math.random() * 2 - 1) * 1.05; // anywhere from far left to far right, always upward
      (ball.vx = Math.cos(a) * speed), (ball.vy = Math.sin(a) * speed);
    };
    let won: { i: number; t: number } | undefined;
    let raf = 0, last = performance.now(), time = 0;

    const toField = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * FW;
    };
    const move = (e: PointerEvent) => (pad = Math.max(PAD_W / 2, Math.min(FW - PAD_W / 2, toField(e))));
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

    // keep the ball from flying almost flat (it would take ages to come back down)
    const steady = () => {
      const s = Math.hypot(ball.vx, ball.vy) || 1;
      let vx = ball.vx / s, vy = ball.vy / s;
      if (Math.abs(vy) < 0.3) (vy = 0.3 * Math.sign(vy || -1)), (vx = Math.sign(vx || 1) * Math.sqrt(1 - vy * vy));
      (ball.vx = vx * speed), (ball.vy = vy * speed);
    };
    const burst = (b: Brick) => {
      for (let k = 0; k < 7; k++) bits.push({ x: b.x + Math.random() * BW, y: b.y + Math.random() * BH, vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 90, life: 0.7 + Math.random() * 0.4, c: b.c });
    };

    const stepBall = (dt: number) => {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.x < BALL_R) (ball.x = BALL_R), (ball.vx = Math.abs(ball.vx));
      if (ball.x > FW - BALL_R) (ball.x = FW - BALL_R), (ball.vx = -Math.abs(ball.vx));
      if (ball.y < BALL_R) (ball.y = BALL_R), (ball.vy = Math.abs(ball.vy));
      // 🐾 a prize: the first one touched is yours
      for (let i = 0; i < spots.length && !won; i++) if (Math.hypot(ball.x - spots[i].x, ball.y - spots[i].y) < PRIZE_R + BALL_R) won = { i, t: 0 };
      if (won) return;
      // a brick: bounce off the side it was hit from (the shallower overlap), and it breaks
      for (const b of bricks) {
        if (b.hp <= 0) continue;
        const nx = Math.max(b.x, Math.min(ball.x, b.x + BW)), ny = Math.max(b.y, Math.min(ball.y, b.y + BH));
        if (Math.hypot(ball.x - nx, ball.y - ny) > BALL_R) continue;
        const ox = Math.min(ball.x + BALL_R - b.x, b.x + BW - (ball.x - BALL_R)), oy = Math.min(ball.y + BALL_R - b.y, b.y + BH - (ball.y - BALL_R));
        if (ox < oy) ball.vx = ball.x < b.x + BW / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
        else ball.vy = ball.y < b.y + BH / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
        if (--b.hp <= 0) burst(b);
        speed = Math.min(SPEED_MAX, speed + 2);
        steady();
        break; // one brick per touch
      }
      // the paddle: where it lands decides the angle (the middle sends it straight up, the ends out wide)
      if (ball.vy > 0 && ball.y + BALL_R >= PAD_Y && ball.y + BALL_R <= PAD_Y + PAD_H + 6 && Math.abs(ball.x - pad) <= PAD_W / 2 + BALL_R) {
        const off = Math.max(-1, Math.min(1, (ball.x - pad) / (PAD_W / 2)));
        const a = -Math.PI / 2 + off * 1.05 + padV * 0.0004; // a moving paddle drags the ball a little its way
        (ball.vx = Math.cos(a) * speed), (ball.vy = Math.sin(a) * speed);
        ball.y = PAD_Y - BALL_R;
        steady();
      }
      if (ball.y > FH + BALL_R) serve(); // dropped: no lives, no game over, it just comes back a random way (D-927)
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = ctx.createLinearGradient(0, 0, 0, FH);
      g.addColorStop(0, '#2b3350');
      g.addColorStop(1, '#1c2236');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, FW, FH);
      // the prizes, each on a soft spot of light, its name under it
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      spots.forEach((s, i) => {
        const hit = won?.i === i;
        const k = hit ? 1 + Math.min(1, won!.t * 3) * 0.35 : 1 + Math.sin(time * 2 + i) * 0.03;
        const glow = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, PRIZE_R * 1.7);
        glow.addColorStop(0, hit ? 'rgba(255,230,140,0.55)' : 'rgba(195,181,255,0.22)');
        glow.addColorStop(1, 'rgba(195,181,255,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(s.x, s.y, PRIZE_R * 1.7, 0, Math.PI * 2);
        ctx.fill();
        drawEmoji(ctx, s.emoji, s.x, s.y + 2, 34 * k, OUTLINE); // a thin edge: dark animals stay visible on the dark board
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = won && !hit ? 'rgba(205,210,221,0.35)' : '#cdd2dd';
        ctx.fillText(s.name, s.x, s.y + PRIZE_R + 12);
      });
      for (const b of bricks) {
        if (b.hp <= 0) continue;
        ctx.fillStyle = b.c;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, BW, BH, 5);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(b.x + 4, b.y + 3, BW - 8, 3);
        if (b.hp < b.full) {
          // hit once: a crack across it (its own shape, from where it sits)
          const k = (b.x * 7 + b.y * 3) % 11;
          ctx.strokeStyle = 'rgba(29,33,41,0.75)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(b.x + 8 + k, b.y);
          ctx.lineTo(b.x + 18 + k, b.y + BH * 0.55);
          ctx.lineTo(b.x + 26 + k / 2, b.y + BH * 0.35);
          ctx.lineTo(b.x + 36, b.y + BH);
          ctx.stroke();
        }
      }
      for (const p of bits) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
        ctx.fillStyle = p.c;
        ctx.fillRect(p.x, p.y, 4, 4);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f7f8fb';
      ctx.beginPath();
      ctx.roundRect(pad - PAD_W / 2, PAD_Y, PAD_W, PAD_H, 6);
      ctx.fill();
      // the ball (blinks while it waits to be served)
      if (!(ball.wait > 0 && Math.floor(time * 6) % 2)) {
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); // never negative: the first rAF stamp can predate setup
      last = now;
      time += dt;
      const before = pad;
      if (keys & 1) pad -= 520 * dt;
      if (keys & 2) pad += 520 * dt;
      pad = Math.max(PAD_W / 2, Math.min(FW - PAD_W / 2, pad));
      padV = padV * 0.8 + ((pad - before) / Math.max(dt, 1e-3)) * 0.2;
      if (won) {
        won.t += dt;
        if (won.t > 0.9 && won.t - dt <= 0.9) done.current(won.i); // a beat to see which one it was
      } else if (ball.wait > 0) {
        ball.wait -= dt;
        ball.x = pad;
        if (ball.wait <= 0) launch();
      } else {
        // small steps: a fast ball must never skip through a brick
        const n = Math.ceil((speed * dt) / 4);
        for (let k = 0; k < n && !won; k++) stepBall(dt / n);
      }
      for (const p of bits) (p.vy += 400 * dt), (p.x += p.vx * dt), (p.y += p.vy * dt), (p.life -= dt);
      for (let k = bits.length - 1; k >= 0; k--) if (bits[k].life <= 0) bits.splice(k, 1);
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
