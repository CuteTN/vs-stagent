import { useEffect, useRef } from 'react';
import { emit } from '../events.ts';
import { drawEmoji, board, FH, FW, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';

// ---- 🥤 Cups Tracker ----------------------------------------------------------------------------------------------
// Six cups, one animal under each. Watch the shuffle, pick a cup: whoever is under it scores. First found 3 times wins.
// A wrong pick isn't punished beyond scoring someone else: the player aims by following the cup they want.
const GOAL = 3;
const COL_X = [170, 360, 550], ROW_BASE = [250, 430]; // a cup's position = where its rim sits on the table
const BW = 100, TW = 70, CUP_H = 100, LIFT = 82, PET_UP = 34, PET_PX = 50;
const SCORE_Y = FH - 60;
// seconds. A lifted cup shows its animal for SHOW_S; the guess's reveal stays up REVEAL_S so the +1 can be read
const LIFT_S = 0.35, SHOW_S = 1.5, SETTLE_S = 0.2, REVEAL_S = 1.0, WIN_S = 1.2;
// the ramp starts where the old one topped out (10 steps at 0.32 s), then doubled in length: anything gentler, the same animal came up 3 times
// in a row too easily. Each round 2 steps more and ~5% faster, floored where a cup is still a cup and not a blur
const STEPS0 = 20, STEP0_S = 0.32, STEP_K = 0.95, STEP_MIN_S = 0.2, MAX_STEPS = 36;
/** a short still beat after each step: without it, back-to-back moves blur into one and can't be followed */
const HOLD = 0.12;
/** a decoy is a feint: each half is quicker than a real step, so it reads as a twitch, not two real swaps */
const DECOY_K = 0.6;
/** per step, when no cup is shaking: the chance one starts to tremble in place for 2–4 steps */
const SHAKE_CHANCE = 0.12;
// a crossing pair arcs to opposite sides; longer trips arc wider, capped so the bottom row never reaches the score row
const BOW0 = 24, BOW_K = 0.14, BOW_MAX = 60;

// ---- the moves: pure (no DOM), so they can be checked headless --------------------------------------------------------
/** p[s] = the slot the cup at slot s moves to. Slots: 0 1 2 on top, 3 4 5 below */
type Perm = number[];
const ID: Perm = [0, 1, 2, 3, 4, 5];
const RING = [0, 1, 2, 5, 4, 3]; // clockwise around the grid
const SQUARES = [[0, 1, 4, 3], [1, 2, 5, 4]]; // each clockwise
const MOVE_KINDS = 10;
const cyclePerm = (order: number[], dir: 1 | -1): Perm => {
  const p = [...ID];
  order.forEach((s, k) => (p[s] = order[(k + dir + order.length) % order.length]));
  return p;
};
const swapsPerm = (...pairs: [number, number][]): Perm => {
  const p = [...ID];
  for (const [a, b] of pairs) (p[a] = b), (p[b] = a);
  return p;
};
const pick2 = (rnd: () => number): [number, number] => {
  const a = Math.floor(rnd() * 6);
  return [a, (a + 1 + Math.floor(rnd() * 5)) % 6];
};
/** one shuffle step of `kind` (0..9) as the moves to play in order; only the decoy has two */
function moveSteps(kind: number, rnd: () => number): Perm[] {
  const dir: 1 | -1 = rnd() < 0.5 ? 1 : -1;
  switch (kind) {
    case 0: return [swapsPerm(pick2(rnd))];
    case 1: return [cyclePerm(RING, dir)];
    case 2: return [cyclePerm(SQUARES[rnd() < 0.5 ? 0 : 1], dir)];
    case 3: return [swapsPerm([0, 5], [2, 3])]; // the outer corners: the middle column stays, so the four cross in the centre
    case 4: return [cyclePerm([0, 1, 2], dir)];
    case 5: return [cyclePerm([3, 4, 5], dir)];
    case 6: return [swapsPerm([0, 3], [1, 4], [2, 5])];
    case 7: {
      // two whole columns trade places, top with top and bottom with bottom
      const a = Math.floor(rnd() * 3), b = (a + 1 + Math.floor(rnd() * 2)) % 3;
      return [swapsPerm([a, b], [a + 3, b + 3])];
    }
    case 8: {
      // a square's opposite corners trade, both pairs at once: the four cross in the square's middle
      const q = SQUARES[rnd() < 0.5 ? 0 : 1];
      return [swapsPerm([q[0], q[2]], [q[1], q[3]])];
    }
    default: {
      const pair = pick2(rnd);
      return [swapsPerm(pair), swapsPerm(pair)];
    }
  }
}
/** a step that leaves slot `still` alone (the shaking cup): drawn at random until one does; every kind but the ring,
 * the row swap and a 2-swap that picks it can, so this ends in a few draws. The fallback only guards the impossible */
function stepAvoiding(still: number, rnd: () => number): Perm[] {
  for (let k = 0; k < 60; k++) {
    const perms = moveSteps(Math.floor(rnd() * MOVE_KINDS), rnd);
    if (perms.every((p) => p[still] === still)) return perms;
  }
  const others = ID.filter((x) => x !== still);
  return [swapsPerm([others[0], others[1]])];
}
// ---- end of the moves ------------------------------------------------------------------------------------------------

interface Cup {
  /** the prize index of the animal under it: it never changes, the cup carries it */
  a: number;
  slot: number;
  /** set while moving: the slot it left */
  from?: number;
  /** 0 = down, 1 = lifted; eases toward `up` */
  lift: number;
  up: boolean;
}
interface Plus { x: number; y: number; t: number }
type Phase = 'shown' | 'lower' | 'shuffle' | 'guess' | 'reveal' | 'won';

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const slotXY = (s: number): [number, number] => [COL_X[s % 3], ROW_BASE[Math.floor(s / 3)]];
const stepsFor = (round: number, bonus: number) => Math.min(MAX_STEPS, STEPS0 + 2 * (round - 1) + bonus);
const stepSecs = (round: number) => Math.max(STEP_MIN_S, STEP0_S * STEP_K ** (round - 1));

export function CupTrackers({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    // never more than 6 cups; fewer prizes just leave slots empty, the moves still work on whatever is there
    const n = Math.min(6, prizes.length);
    const names = prizes.map(nameOf);
    const slots = [...ID];
    for (let i = 5; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const cups: Cup[] = Array.from({ length: n }, (_, a) => ({ a, slot: slots[a], lift: 0, up: true }));
    const scores = new Array(n).fill(0);
    const pulse = new Array(n).fill(0);
    const pluses: Plus[] = [];
    const firstBonus = Math.random() < 0.5 ? 1 : 0;

    let phase: Phase = 'shown', pt = 0, time = 0, round = 1;
    const found = new Set<number>();
    let inspected = false;
    // shake = the slot whose cup trembles in place during this step (a pure distraction: the moves never touch it)
    let queue: { perm: Perm; dur: number; shake: number }[] = [];
    // centre = set for a ring or square turn: those cups travel round it on a circle, never cutting toward the middle
    let move: { perm: Perm; dur: number; t: number; shake: number; centre?: [number, number] } | undefined;
    let picked: Cup | undefined, scored = false;
    let hover: Cup | undefined;
    let winner = -1, paid = false;
    let raf = 0, last = performance.now();

    const cupAt = (x: number, y: number) =>
      cups.find((c) => {
        const [cx, by] = slotXY(c.slot);
        return Math.abs(x - cx) <= BW / 2 && y <= by + 4 && y >= by - CUP_H - 4;
      });
    const click = (e: PointerEvent) => {
      if (phase !== 'guess') return;
      const c = cupAt(...fieldPoint(cv, e));
      if (!c) return;
      picked = c;
      c.up = true;
      scored = false;
      hover = undefined;
      cv.style.cursor = 'default';
      (phase = 'reveal'), (pt = 0);
    };
    const pointer = (e: PointerEvent) => {
      hover = phase === 'guess' ? cupAt(...fieldPoint(cv, e)) : undefined;
      cv.style.cursor = hover ? 'pointer' : 'default';
    };
    const leave = () => (hover = undefined);
    cv.addEventListener('pointerdown', click);
    cv.addEventListener('pointermove', pointer);
    cv.addEventListener('pointerleave', leave);

    const startMove = () => {
      move = { ...queue.shift()!, t: 0 };
      const moving = ID.filter((sl) => move!.perm[sl] !== sl);
      // one cycle through 4+ cups = a turn (ring or square); swaps and a row's 3-cycle keep their bows
      let len = 0;
      for (let sl = moving[0]; moving.length && (len === 0 || sl !== moving[0]); sl = move.perm[sl]) len++;
      if (moving.length >= 4 && len === moving.length) {
        const pts = moving.map(slotXY);
        move.centre = [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
      }
      for (const c of cups) (c.from = c.slot), (c.slot = move.perm[c.slot]);
    };

    const step = (dt: number) => {
      for (const c of cups) c.lift = c.up ? Math.min(1, c.lift + dt / LIFT_S) : Math.max(0, c.lift - dt / LIFT_S);
      for (let i = 0; i < n; i++) pulse[i] = Math.max(0, pulse[i] - dt * 2.5);
      for (let k = pluses.length - 1; k >= 0; k--) if ((pluses[k].t += dt) > 1) pluses.splice(k, 1);
      pt += dt;
      if (phase === 'shown') {
        for (const c of cups) c.up = true;
        if (pt > LIFT_S + SHOW_S) {
          for (const c of cups) c.up = false;
          (phase = 'lower'), (pt = 0);
        }
      } else if (phase === 'lower' && pt > LIFT_S + SETTLE_S) {
        const s = stepSecs(round);
        queue = [];
        let shake = -1, shakeLeft = 0;
        for (let k = 0; k < stepsFor(round, firstBonus); k++) {
          if (shakeLeft <= 0 && Math.random() < SHAKE_CHANCE) (shake = Math.floor(Math.random() * 6)), (shakeLeft = 2 + Math.floor(Math.random() * 3));
          const perms = shakeLeft > 0 ? stepAvoiding(shake, Math.random) : moveSteps(Math.floor(Math.random() * MOVE_KINDS), Math.random);
          for (const perm of perms) queue.push({ perm, dur: perms.length > 1 ? s * DECOY_K : s, shake: shakeLeft > 0 ? shake : -1 });
          if (--shakeLeft <= 0) shake = -1;
        }
        startMove();
        (phase = 'shuffle'), (pt = 0);
      } else if (phase === 'shuffle' && move) {
        move.t += dt;
        if (move.t >= move.dur * (1 + HOLD)) {
          for (const c of cups) c.from = undefined;
          move = undefined;
          if (queue.length) startMove();
          else (phase = 'guess'), (pt = 0);
        }
      } else if (phase === 'reveal' && picked) {
        if (!scored && pt > LIFT_S) {
          // scored once the cup is up, so the +1 lands when the animal is actually seen
          scored = true;
          const a = picked.a;
          scores[a]++;
          found.add(a);
          if (found.size === n && !inspected) (inspected = true), emit({ type: 'game:inspector' }); // fires now: any game, test coins too
          pulse[a] = 1;
          const [x, by] = slotXY(picked.slot);
          pluses.push({ x, y: by - PET_UP - 40, t: 0 });
          if (scores[a] >= GOAL) (winner = a), (phase = 'won'), (pt = 0);
        } else if (scored && pt > LIFT_S + REVEAL_S) {
          round++;
          picked = undefined;
          (phase = 'shown'), (pt = 0);
        }
      } else if (phase === 'won' && !paid && pt > WIN_S) {
        paid = true; // a beat to see who it was, then the coin is spent exactly once
        done.current(winner, round === 3 ? ['lock'] : []); // 3 rounds = the same animal found every single time
      }
    };

    // the cup's shading, built once in the cup's own frame (rim centre at 0,0) and reused for every cup by translating
    const body = ctx.createLinearGradient(-BW / 2, 0, BW / 2, 0);
    body.addColorStop(0, '#6e1118');
    body.addColorStop(0.2, '#c62f38');
    body.addColorStop(0.36, '#ff7d84');
    body.addColorStop(0.5, '#e0404a');
    body.addColorStop(0.82, '#a51f28');
    body.addColorStop(1, '#5c0d13');
    const lip = ctx.createLinearGradient(-BW / 2, 0, BW / 2, 0);
    lip.addColorStop(0, '#9aa0ad');
    lip.addColorStop(0.32, '#ffffff');
    lip.addColorStop(0.62, '#e3e6ec');
    lip.addColorStop(1, '#8c929f');
    const top = ctx.createLinearGradient(-TW / 2, 0, TW / 2, 0);
    top.addColorStop(0, '#7d151c');
    top.addColorStop(0.4, '#d84b53');
    top.addColorStop(1, '#6a1017');
    // the body's half-width at height y (0 = rim, -CUP_H = top), so the ridges follow the taper
    const halfW = (y: number) => (BW / 2 - 3) + ((TW / 2 - BW / 2 + 3) * -y) / CUP_H;

    const drawCup = (x: number, y: number, k: number, glow: boolean, shaking = false) => {
      ctx.save();
      ctx.translate(x, y);
      if (shaking) {
        // rocks on its rim like something under it wants out, with a little hop now and then
        ctx.rotate(Math.sin(time * 38) * 0.07);
        ctx.translate(Math.sin(time * 29) * 2, -Math.abs(Math.sin(time * 11)) * 3);
      }
      ctx.scale(k, k);
      if (glow) {
        // only a soft halo (no outline): a traced edge looked like a hard yellow frame round the cup
        ctx.shadowColor = `rgba(255,214,120,${0.55 + Math.sin(time * 6) * 0.15})`;
        ctx.shadowBlur = 26;
      }
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-halfW(-10), -10);
      ctx.lineTo(-TW / 2, -CUP_H);
      ctx.lineTo(TW / 2, -CUP_H);
      ctx.lineTo(halfW(-10), -10);
      ctx.closePath();
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // two ridges, bowed like the cup's round body seen from slightly above
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 2;
      for (const ry of [-CUP_H * 0.42, -CUP_H * 0.58]) {
        const w = halfW(ry);
        ctx.beginPath();
        ctx.moveTo(-w, ry);
        ctx.quadraticCurveTo(0, ry + 7, w, ry);
        ctx.stroke();
      }
      ctx.fillStyle = top;
      ctx.beginPath();
      ctx.ellipse(0, -CUP_H, TW / 2, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // the rolled white lip at the rim, curving toward the viewer
      ctx.fillStyle = lip;
      ctx.beginPath();
      ctx.moveTo(-BW / 2, -12);
      ctx.quadraticCurveTo(0, -5, BW / 2, -12);
      ctx.lineTo(BW / 2, -4);
      ctx.quadraticCurveTo(0, 6, -BW / 2, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    /** a cup's spot on the table now: [x, rim y, depth -1..1 (+ = swinging toward the viewer)] */
    const cupPos = (c: Cup): [number, number, number] => {
      const [tx, ty] = slotXY(c.slot);
      if (c.from === undefined || !move || c.from === c.slot) return [tx, ty, 0];
      const [fx, fy] = slotXY(c.from);
      const e = ease(Math.min(1, move.t / move.dur));
      if (move.centre) {
        // round the centre: the angle sweeps, the distance blends (a ring's corners sit further out than its middles)
        const [mx, my] = move.centre;
        const a0 = Math.atan2(fy - my, fx - mx), r0 = Math.hypot(fx - mx, fy - my);
        let da = Math.atan2(ty - my, tx - mx) - a0;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da <= -Math.PI) da += 2 * Math.PI;
        const a = a0 + da * e, r = r0 + (Math.hypot(tx - mx, ty - my) - r0) * e;
        const y = my + Math.sin(a) * r;
        return [mx + Math.cos(a) * r, y, Math.max(-1, Math.min(1, (y - my) / BOW_MAX))];
      }
      const dx = tx - fx, dy = ty - fy, len = Math.hypot(dx, dy);
      // the bow is perpendicular to the trip, so two cups trading places go round opposite sides; a cup heading right
      // swings down (in front), one heading left swings up (behind): crossing cups never sit on top of each other
      const bow = Math.min(BOW_MAX, BOW0 + len * BOW_K) * Math.sin(Math.PI * e);
      const ox = (-dy / len) * bow, oy = (dx / len) * bow;
      return [fx + dx * e + ox, fy + dy * e + oy, oy / BOW_MAX];
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      board(ctx);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // the table
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.beginPath();
      ctx.roundRect(40, 120, FW - 80, 350, 26);
      ctx.fill();

      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillStyle = '#cdd2dd';
      const hint =
        phase === 'shown' ? 'Remember who is where' :
        phase === 'lower' || phase === 'shuffle' ? 'Keep your eye on the cup…' :
        phase === 'guess' ? 'Pick a cup' :
        phase === 'reveal' ? (scored ? `${names[picked!.a]}! +1` : '') :
        `${names[winner]} is yours!`;
      ctx.fillText(hint, FW / 2, 40);
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(205,210,221,0.6)';
      ctx.textAlign = 'left';
      ctx.fillText(`Round ${round}`, 24, 40);
      ctx.textAlign = 'center';

      const placed = cups.map((c) => ({ c, p: cupPos(c) }));
      for (const { p } of placed) {
        // the shadow stays on the table and fades as the cup goes up
        ctx.fillStyle = 'rgba(8,10,20,0.35)';
        ctx.beginPath();
        ctx.ellipse(p[0], p[1] + 2, BW * 0.55, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // nearer (lower) cups last, so whatever swings in front really is drawn in front
      placed.sort((u, v) => u.p[1] - v.p[1]);
      for (const { c, p } of placed) {
        const [x, y, depth] = p;
        const l = ease(c.lift);
        if (l > 0) {
          const win = phase === 'won' && c.a === winner;
          if (win) {
            const g = ctx.createRadialGradient(x, y - PET_UP, 6, x, y - PET_UP, 60);
            g.addColorStop(0, `rgba(255,230,140,${0.5 + Math.sin(time * 6) * 0.15})`);
            g.addColorStop(1, 'rgba(255,230,140,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y - PET_UP, 60, 0, Math.PI * 2);
            ctx.fill();
          }
          drawEmoji(ctx, prizes[c.a], x, y - PET_UP, PET_PX, OUTLINE);
        }
        const hov = hover === c && phase === 'guess';
        const shaking = phase === 'shuffle' && move !== undefined && move.shake === c.slot;
        drawCup(x, y - l * LIFT - (hov ? 6 : 0), 1 + depth * 0.06, hov, shaking);
      }

      for (const p of pluses) {
        ctx.globalAlpha = 1 - p.t;
        ctx.font = '700 20px system-ui, sans-serif';
        ctx.fillStyle = '#ffd86b';
        ctx.fillText('+1', p.x, p.y - p.t * 30);
      }
      ctx.globalAlpha = 1;

      // the score row: each animal and its dots, one per time it was found
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, SCORE_Y, FW, FH - SCORE_Y);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(0, SCORE_Y + 0.5);
      ctx.lineTo(FW, SCORE_Y + 0.5);
      ctx.stroke();
      const sw = FW / Math.max(1, n), sy = SCORE_Y + 30;
      for (let i = 0; i < n; i++) {
        const cx = sw * i + sw / 2;
        if (winner === i) {
          const g = ctx.createRadialGradient(cx, sy, 4, cx, sy, 52);
          g.addColorStop(0, 'rgba(255,230,140,0.5)');
          g.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = g;
          ctx.fillRect(cx - 56, SCORE_Y, 112, FH - SCORE_Y);
        }
        ctx.globalAlpha = winner >= 0 && winner !== i ? 0.4 : 1;
        drawEmoji(ctx, prizes[i], cx - 24, sy, 28 * (1 + pulse[i] * 0.2), OUTLINE);
        for (let d = 0; d < GOAL; d++) {
          ctx.beginPath();
          ctx.arc(cx + 6 + d * 15, sy, 5, 0, Math.PI * 2);
          if (d < scores[i]) {
            ctx.fillStyle = '#ffd86b';
            ctx.fill();
          } else {
            ctx.strokeStyle = 'rgba(205,210,221,0.45)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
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
      cv.removeEventListener('pointermove', pointer);
      cv.removeEventListener('pointerleave', leave);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" style={{ cursor: 'default' }} />;
}
