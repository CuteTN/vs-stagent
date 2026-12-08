import { useEffect, useRef } from 'react';
import { emit } from '../events.ts';
import { drawEmoji, FH, FW, fieldPoint, nameOf, outline, setupCanvas, type GameProps } from './kit.ts';

// ---- 🐙 Awaken Kraken (wiki/games.md, Phase 28: D-1045…D-1053, buffed D-1056…D-1062) ------------------------------
// 5 bubbles circle a Kraken, one animal in each. You're a ⛵ boat at the bottom, left / right only, one shot per click
// or Space, as fast as you like (D-1051, D-1056). 30 shots burst a bubble, any bubble, and the first to burst is yours
// (D-1045, D-1060). A shot past everything does nothing (D-1046). A shot into the Kraken, its body or one of its 2
// tentacles that sweep in and out between the bubbles (D-1057), is the miss: the bubbles trade places round the
// circle, each keeping its animal and hits (D-1047), and the Kraken squirts ink that settles into a ring over them all,
// following it. 10 hits anywhere on the ink clear it (D-1062); shots on the ink over a bubble count for that bubble too; the game
// never pauses (D-1048); hitting the Kraken while the ink is up does nothing at all (D-1049); the score row goes dark
// (D-1052). The circle turns faster and now and then turns back, easing through the turn (D-1058). Its mood comes in random
// spells, slower or faster, and a hit makes it grumpy (faster, 💢) for a while; it always calms down (D-1061). It drifts
// in straight lines anywhere in its area (D-1050). The ink is real-looking: soft puffs that billow, swirl and thin out
// (D-1059; the idea of the 🐠 Pond's octopus ink, none of its code, D-888).

const HITS = 30, INK_HP = 10;
const ORBIT = 108, BUB_R = 27, BODY_R = 50, INK_W = 40; // the ink ring blocks shots across ORBIT ± INK_W
const SPIN = 1.0, SPIN_ACC = 0.85, TURN_EVERY: [number, number] = [4, 9]; // rad/s · rad/s² (a turn takes ~2½ s) · s
// its mood (D-1061): random spells of slow and fast, and a hit makes it grumpy for a while; it always calms down again
const CALM: [number, number] = [0.55, 1.3], CALM_S: [number, number] = [2.5, 7], GRUMPY: [number, number] = [1.5, 1.75], GRUMPY_S: [number, number] = [4, 7], MOOD_EASE = 0.7;
const SHUFFLE_S = 0.8;
const AREA = { x0: 170, x1: FW - 170, y0: 196, y1: 318 }, DRIFT = 38; // where the Kraken's centre wanders, px/s
const BOAT_Y = 516, BOAT_SPEED = 460, SHOT_SPEED = 640, SHOT_R = 4;
const ROW_Y = 26;
// 🦑 tentacles: reach out through a gap between two bubbles, sway, pull back in, come out somewhere else
const ARMS = 2, ARM_OUT = ORBIT + 44, ARM_IN = BODY_R * 0.55, ARM_BASE_W = 20, ARM_TIP_W = 5, ARM_SEGS = 14;
const ARM_REACH_S = 0.55, ARM_HOLD: [number, number] = [1.1, 2.2], ARM_HIDE: [number, number] = [0.7, 2.2];
// 🐙 ink: brown-black, like the Pond's octopus
const INK_RGB = '20,13,12', INK_PUFFS = 72, JET_S = 0.4;

interface Bubble { i: number; slot: number; off: number; offFrom: number; hits: number; shake: number }
interface Shot { x: number; y: number; inInk?: boolean } // inInk: it has reached the ink and flies on through it, unseen
interface Bit { x: number; y: number; vx: number; vy: number; life: number; c: string; r: number }
interface Arm { gap: number; phase: 'hide' | 'out' | 'hold' | 'in'; t: number; dur: number; ext: number; seed: number }
/** one puff of ink. `ring`: it settles at (ang, rad) round the Kraken and follows it; jet puffs just drift and fade */
interface Puff { x: number; y: number; vx: number; vy: number; r: number; r0: number; life: number; seed: number; ring?: { ang: number; rad: number }; fade?: number }

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const KEYS: Record<string, number> = { ArrowLeft: 1, a: 1, A: 1, ArrowRight: 2, d: 2, D: 2 };

/** slow swirls in the water: every puff nearby gets the same push, so neighbours stretch into strands together */
function swirl(x: number, y: number, t: number): [number, number] {
  const a = x / 41 + t * 0.21, b = y / 33 - t * 0.19, c = x / 19 - t * 0.29 + 1.3, d = y / 16 + t * 0.25;
  return [-(Math.sin(a) * Math.sin(b)) - 0.5 * Math.sin(c) * Math.sin(d), -(Math.cos(a) * Math.cos(b)) - 0.5 * Math.cos(c) * Math.cos(d)];
}

/** a soft round puff, drawn once: dense core, smoky edge */
let puffSprite: HTMLCanvasElement | undefined;
function puffImage(): HTMLCanvasElement {
  if (puffSprite) return puffSprite;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(${INK_RGB},1)`);
  grad.addColorStop(0.35, `rgba(${INK_RGB},0.9)`);
  grad.addColorStop(0.6, `rgba(${INK_RGB},0.45)`);
  grad.addColorStop(0.82, `rgba(${INK_RGB},0.12)`);
  grad.addColorStop(1, `rgba(${INK_RGB},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return (puffSprite = c);
}

export function AwakenKraken({ prizes, onPrize }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onPrize);
  done.current = onPrize;
  useEffect(() => {
    const cv = canvas.current!;
    const { ctx, dpr } = setupCanvas(cv);
    const OUTLINE = outline(cv);
    const n = prizes.length;
    const names = prizes.map(nameOf);
    const slotAngle = (s: number) => (Math.PI * 2 * s) / n - Math.PI / 2;

    const kraken = { x: FW / 2, y: (AREA.y0 + AREA.y1) / 2, tx: FW / 2, ty: AREA.y0, hit: 0, kx: 0, ky: 0 }; // kx, ky: the jet's shove
    const pickTarget = () => {
      kraken.tx = rnd(AREA.x0, AREA.x1);
      kraken.ty = rnd(AREA.y0, AREA.y1);
    };
    pickTarget();
    const bubbles: Bubble[] = prizes.map((_, i) => ({ i, slot: i, off: 0, offFrom: 0, hits: 0, shake: 0 }));
    // the circle: turns one way, and now and then eases into turning the other way (D-1058)
    let spin = 0, dir = Math.random() < 0.5 ? 1 : -1, spinV = SPIN * dir, nextTurn = rnd(...TURN_EVERY);
    // its mood: how fast it all goes, × SPIN and × DRIFT. A spell of `mood` lasts `moodT` s; `feel` eases toward it
    let mood = 1, feel = 1, moodT = rnd(...CALM_S), grumpy = false;
    let shuffleT = SHUFFLE_S;
    const arms: Arm[] = Array.from({ length: ARMS }, (_, k) => ({ gap: k * 2, phase: 'hide', t: 0, dur: rnd(0.3, 1.5), ext: 0, seed: rnd(0, 6.28) }));
    let ink: { hp: number; out: number } | undefined; // out > 0: draining away after its last hit
    const puffs: Puff[] = [];
    let jet = 0; // > 0: the siphon is still squirting
    let krakenHits = 0, inked = 0, inkBath = false;
    let boat = FW / 2, aim = FW / 2, keys = 0;
    const shots: Shot[] = [];
    const bits: Bit[] = [];
    let won: { b: Bubble; x: number; y: number; t: number } | undefined, paid = false;
    let time = 0;

    const bubbleXY = (b: Bubble): [number, number] => {
      const a = spin + slotAngle(b.slot) + b.off;
      return [kraken.x + Math.cos(a) * ORBIT, kraken.y + Math.sin(a) * ORBIT];
    };
    const splash = (x: number, y: number, c: string, k = 6, r = 3) => {
      for (let j = 0; j < k; j++) bits.push({ x, y, vx: (Math.random() - 0.5) * 180, vy: (Math.random() - 0.8) * 160, life: 0.45 + Math.random() * 0.35, c, r });
    };

    // ---- 🦑 tentacles ----
    /** the points along a tentacle, from inside the body out to its tip, swaying like it swims */
    const armPoints = (a: Arm): [number, number, number][] => {
      const ang = spin + slotAngle(0) + (Math.PI * 2 * (a.gap + 0.5)) / n; // the middle of a gap between bubbles
      const reach = ARM_IN + (ARM_OUT - ARM_IN) * a.ext;
      const ux = Math.cos(ang), uy = Math.sin(ang);
      const pts: [number, number, number][] = [];
      for (let k = 0; k <= ARM_SEGS; k++) {
        const f = k / ARM_SEGS, r = ARM_IN * 0.4 + (reach - ARM_IN * 0.4) * f;
        const sway = Math.sin(f * 3.2 - time * 3.4 + a.seed) * 13 * f + Math.sin(time * 1.3 + a.seed) * 6 * f * f;
        const w = ARM_BASE_W + (ARM_TIP_W - ARM_BASE_W) * f;
        pts.push([kraken.x + ux * r - uy * sway, kraken.y + uy * r + ux * sway, w]);
      }
      return pts;
    };
    const armHit = (x: number, y: number) =>
      arms.some((a) => {
        if (a.ext < 0.15) return false; // pulled in: only the body is there
        const p = armPoints(a);
        for (let k = 1; k < p.length; k++) {
          const [x1, y1] = p[k - 1], [x2, y2, w] = p[k];
          const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2));
          if (Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t)) < w / 2 + SHOT_R) return true;
        }
        return false;
      });
    const stepArms = (dt: number) => {
      for (const a of arms) {
        a.t += dt;
        if (a.t < a.dur) {
          if (a.phase === 'out') a.ext = ease(a.t / a.dur);
          else if (a.phase === 'in') a.ext = 1 - ease(a.t / a.dur);
          continue;
        }
        a.t = 0;
        if (a.phase === 'hide') {
          // come out through a gap the other arm isn't using
          const taken = new Set(arms.filter((o) => o !== a).map((o) => o.gap));
          const free = Array.from({ length: n }, (_, g) => g).filter((g) => !taken.has(g));
          a.gap = free[Math.floor(Math.random() * free.length)];
          (a.phase = 'out'), (a.dur = ARM_REACH_S);
        } else if (a.phase === 'out') (a.phase = 'hold'), (a.dur = rnd(...ARM_HOLD)), (a.ext = 1);
        else if (a.phase === 'hold') (a.phase = 'in'), (a.dur = ARM_REACH_S);
        else (a.phase = 'hide'), (a.dur = rnd(...ARM_HIDE)), (a.ext = 0);
      }
    };

    // ---- 🐙 ink (D-1059) ----
    // A ring puff is held (`ring` set, no `fade` yet): its x, y are then measured from the Kraken, so the ring rides
    // exactly with it and never trails off the bubbles it hides. Let go, it's back in the water and drifts on its own.
    const held = (p: Puff) => p.ring !== undefined && p.fade === undefined;
    /** the squirt: puffs shoot out all round, the water stops them, and they settle into a ring over the bubbles */
    const squirt = () => {
      for (let k = 0; k < INK_PUFFS; k++) {
        const ang = (Math.PI * 2 * k) / INK_PUFFS + rnd(-0.08, 0.08), rad = ORBIT + rnd(-INK_W * 0.55, INK_W * 0.55);
        const sp = rnd(300, 520);
        puffs.push({ x: Math.cos(ang) * 18, y: Math.sin(ang) * 18, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: 0, r0: rnd(18, 27), life: 0, seed: rnd(0, 6.28), ring: { ang: ang - spin * 0.25, rad } });
      }
      jet = JET_S;
    };
    /** the siphon keeps going for a moment: a rope of small fast puffs out the back, the Kraken shoved the other way */
    const stepJet = (dt: number) => {
      if (jet <= 0) return;
      const k = jet / JET_S;
      jet -= dt;
      const m = Math.floor(40 * dt + Math.random());
      for (let j = 0; j < m; j++) {
        const sp = rnd(80, 220) * (0.4 + 0.6 * k), side = rnd(-1, 1) * sp * 0.3;
        puffs.push({ x: kraken.x + rnd(-6, 6), y: kraken.y + 30, vx: side, vy: sp, r: 0, r0: rnd(8, 16), life: 0, seed: rnd(0, 6.28) });
      }
      kraken.ky -= 300 * k * dt; // jet propulsion: it lurches a little away from its own ink
    };
    const stepPuffs = (dt: number) => {
      const drag = 1 - Math.min(1, dt * 3.2);
      for (const p of puffs) {
        p.life += dt;
        p.r = p.r0 * (0.35 + 1.15 * (1 - Math.exp(-p.life * 2.2))) + p.life * 0.6; // billows out fast, then only creeps
        const h = held(p), ox = h ? kraken.x : 0, oy = h ? kraken.y : 0;
        const [sx, sy] = swirl(p.x + ox, p.y + oy, time);
        const stir = (h ? 22 : 60) * (0.5 + 0.5 * Math.exp(-p.life * 0.8)); // loose ink strands out more
        if (h) {
          // pulled toward its spot in the ring: the squirt's own speed wins first, then the ring takes over
          const a = spin * 0.25 + p.ring!.ang + Math.sin(time * 0.5 + p.seed) * 0.05;
          const pull = Math.min(1, p.life / 0.5) * 13.6;
          p.vx = p.vx * drag + (Math.cos(a) * p.ring!.rad - p.x) * pull * dt;
          p.vy = p.vy * drag + (Math.sin(a) * p.ring!.rad - p.y) * pull * dt;
        } else (p.vx *= drag), (p.vy *= drag);
        p.x += (p.vx + sx * stir) * dt;
        p.y += (p.vy + sy * stir + 2) * dt;
        if (p.fade !== undefined) p.fade += dt;
      }
      for (let k = puffs.length - 1; k >= 0; k--) {
        const p = puffs[k];
        if ((p.fade ?? 0) > 1.6 || (!p.ring && p.life > 2.2)) puffs.splice(k, 1);
      }
    };
    /** a hit on the ink: the puffs right there are knocked about (the ring pulls them back) */
    const tearInk = (x: number, y: number) => {
      const lx = x - kraken.x, ly = y - kraken.y;
      for (const p of puffs) {
        const d = Math.hypot(p.x - lx, p.y - ly);
        if (held(p) && d < 46) (p.vx += ((p.x - lx) / (d || 1)) * 80), (p.vy += ((p.y - ly) / (d || 1)) * 80 - 25);
      }
    };
    /** cleared: the ring lets go, back into the water, where the swirls pull it into strands and it thins away */
    const drainInk = () => {
      for (const p of puffs)
        if (held(p)) (p.x += kraken.x), (p.y += kraken.y), (p.fade = rnd(0, 0.3)), (p.vx += rnd(-40, 40)), (p.vy += rnd(-40, 40));
    };

    /** the miss: the bubbles trade places round the circle (each keeps its animal and hits) and the ink goes up */
    const shuffle = () => {
      const slots = bubbles.map((b) => b.slot);
      for (let tries = 0; tries < 10; tries++) {
        for (let i = slots.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [slots[i], slots[j]] = [slots[j], slots[i]];
        }
        if (slots.some((s, i) => s !== bubbles[i].slot)) break;
      }
      bubbles.forEach((b, i) => {
        const from = slotAngle(b.slot) + b.off;
        b.slot = slots[i];
        b.offFrom = b.off = wrap(from - slotAngle(b.slot)); // glides from where it is now to its new place
      });
      shuffleT = 0;
    };

    // free fire: one shot per click or Space press, as fast as you like (D-1056)
    const fire = () => {
      if (!won) shots.push({ x: boat, y: BOAT_Y - 22 });
    };

    const hitBubble = (b: Bubble, x: number, y: number) => {
      b.hits++;
      b.shake = 0.18;
      splash(x, y, ink ? '#3a3550' : '#bfe9ff', 4, 2.5);
      if (b.hits >= HITS && !won) {
        const [bx, by] = bubbleXY(b);
        won = { b, x: bx, y: by, t: 0 };
        if (ink && !ink.out) (ink.out = 0.01), drainInk(); // the ink drains away, so you see who came out
        splash(bx, by, '#d8f3ff', 22, 3.5);
      }
    };

    /** the Kraken was hit (body or tentacle) */
    const hitKraken = (x: number, y: number) => {
      kraken.hit = 0.35;
      splash(x, y, '#ff8fa3', 6, 3);
      if (ink) return; // while the ink is up, the Kraken shrugs it off: no new shuffle, the ink keeps its health (D-1049)
      krakenHits++;
      (grumpy = true), (mood = rnd(...GRUMPY)), (moodT = rnd(...GRUMPY_S)); // woken up cross: faster for a while (D-1061)
      shuffle();
      ink = { hp: INK_HP, out: 0 };
      squirt();
      if (++inked >= 5 && !inkBath) (inkBath = true), emit({ type: 'game:inkbath' }); // 🤫 fires now, test coins too
    };

    /**
     * one shot, one small step. Under the ink (D-1045, D-1048) a shot that reaches the ring takes 1 off the ink, then
     * flies on through it unseen: the first bubble it touches in there gets the hit, whichever it is (that's the
     * punishment: you can't see who's where). One that crosses the ring without touching a bubble is swallowed by the ink.
     * The Kraken and its tentacles can't be hit through the ink (D-1049). No ink: a tentacle, a bubble, then the body.
     */
    const stepShot = (s: Shot): boolean => {
      const d = Math.hypot(s.x - kraken.x, s.y - kraken.y);
      const under = bubbles.find((b) => {
        const [bx, by] = bubbleXY(b);
        return Math.hypot(s.x - bx, s.y - by) < BUB_R + SHOT_R;
      });
      if (ink && !ink.out) {
        if (Math.abs(d - ORBIT) <= INK_W + SHOT_R) {
          if (!s.inInk) {
            s.inInk = true;
            tearInk(s.x, s.y);
            if (--ink.hp <= 0) (ink.out = 0.01), drainInk();
          }
          return under ? (hitBubble(under, s.x, s.y), true) : false;
        }
        if (s.inInk) return true; // out the other side of the ring, no bubble touched: the ink swallowed it
      }
      if (armHit(s.x, s.y)) return hitKraken(s.x, s.y), true;
      if (under) return hitBubble(under, s.x, s.y), true;
      if (d < BODY_R + SHOT_R) return hitKraken(s.x, s.y), true;
      return s.y < -10;
    };

    // ---- input: the mouse or ← → / A D to move, a click or Space to shoot (D-1051) ----
    const move = (e: PointerEvent) => (aim = Math.max(30, Math.min(FW - 30, fieldPoint(cv, e)[0])));
    const down = (e: PointerEvent) => (move(e), fire());
    const key = (e: KeyboardEvent, isDown: boolean) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = KEYS[e.key];
      if (!k && e.key !== ' ') return;
      // A, D and Space are also the app's shortcuts: caught on the way down and stopped here, so steering the boat
      // never also acts on a task behind the game
      e.preventDefault();
      e.stopPropagation();
      if (k) keys = isDown ? keys | k : keys & ~k;
      else if (isDown && !e.repeat) fire();
    };
    const kd = (e: KeyboardEvent) => key(e, true), ku = (e: KeyboardEvent) => key(e, false);
    const blur = () => (keys = 0);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerdown', down);
    window.addEventListener('keydown', kd, true);
    window.addEventListener('keyup', ku, true);
    window.addEventListener('blur', blur);

    const step = (dt: number) => {
      // the boat: keys move it, otherwise it follows the pointer
      if (keys) {
        boat += ((keys & 2 ? 1 : 0) - (keys & 1 ? 1 : 0)) * BOAT_SPEED * dt;
        boat = aim = Math.max(30, Math.min(FW - 30, boat));
      } else boat += (aim - boat) * Math.min(1, dt * 12);
      // the Kraken drifts in straight lines, anywhere in its area (D-1050), plus what's left of a jet's shove
      const dx = kraken.tx - kraken.x, dy = kraken.ty - kraken.y, dist = Math.hypot(dx, dy);
      if (dist < 4) pickTarget();
      else (kraken.x += (dx / dist) * DRIFT * feel * dt), (kraken.y += (dy / dist) * DRIFT * feel * dt);
      kraken.x += kraken.kx * dt;
      kraken.y += kraken.ky * dt;
      kraken.kx *= 1 - Math.min(1, dt * 2.5);
      kraken.ky *= 1 - Math.min(1, dt * 2.5);
      kraken.x = Math.max(AREA.x0 - 20, Math.min(AREA.x1 + 20, kraken.x));
      kraken.y = Math.max(AREA.y0 - 30, Math.min(AREA.y1 + 20, kraken.y));
      kraken.hit = Math.max(0, kraken.hit - dt);
      // the circle: now and then it eases into turning the other way, never a snap (D-1058)
      if ((nextTurn -= dt) <= 0) (dir = -dir), (nextTurn = rnd(...TURN_EVERY));
      if ((moodT -= dt) <= 0) (grumpy = false), (mood = rnd(...CALM)), (moodT = rnd(...CALM_S)); // a new spell, calm
      feel += Math.max(-MOOD_EASE * dt, Math.min(MOOD_EASE * dt, mood - feel));
      const spinTo = dir * SPIN * feel;
      spinV += Math.max(-SPIN_ACC * dt, Math.min(SPIN_ACC * dt, spinTo - spinV));
      spin += spinV * dt;
      if (shuffleT < SHUFFLE_S) {
        shuffleT = Math.min(SHUFFLE_S, shuffleT + dt);
        for (const b of bubbles) b.off = b.offFrom * (1 - ease(shuffleT / SHUFFLE_S));
      }
      for (const b of bubbles) b.shake = Math.max(0, b.shake - dt);
      stepArms(dt);
      stepJet(dt);
      stepPuffs(dt);
      if (ink?.out) ink.out += dt;
      if (ink && ink.out > 0.6) ink = undefined; // the ring is gone for shots; its puffs still thin away on their own
      // shots, in small steps so a fast one never skips through a bubble or an arm
      for (let k = shots.length - 1; k >= 0; k--) {
        const s = shots[k];
        const m = Math.ceil((SHOT_SPEED * dt) / 6);
        let gone = false;
        for (let j = 0; j < m && !gone && !won; j++) {
          s.y -= (SHOT_SPEED * dt) / m;
          gone = stepShot(s);
        }
        if (gone || won) shots.splice(k, 1);
      }
      for (const p of bits) (p.vy += 300 * dt), (p.x += p.vx * dt), (p.y += p.vy * dt), (p.life -= dt);
      for (let k = bits.length - 1; k >= 0; k--) if (bits[k].life <= 0) bits.splice(k, 1);
      if (won) {
        won.t += dt;
        if (!paid && won.t > 1.3) {
          paid = true; // a beat to see who came out, then the coin is spent exactly once
          done.current(won.b.i, krakenHits === 0 ? ['calm'] : []); // 🤫 🕊️ Kraken Calmer: never touched it (D-1053)
        }
      }
    };

    // ---- drawing ----
    const sea = () => {
      const g = ctx.createLinearGradient(0, 0, 0, FH);
      g.addColorStop(0, '#0f2a4a');
      g.addColorStop(0.75, '#173f66');
      g.addColorStop(1, '#1e5582');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, FW, FH);
      // slow light ripples
      ctx.strokeStyle = 'rgba(160,210,255,0.06)';
      ctx.lineWidth = 2;
      for (let k = 0; k < 7; k++) {
        const y = 90 + k * 64 + Math.sin(time * 0.6 + k) * 6;
        ctx.beginPath();
        for (let x = 0; x <= FW; x += 24) ctx.lineTo(x, y + Math.sin(x / 70 + time + k) * 5);
        ctx.stroke();
      }
    };

    const drawRow = () => {
      // the score row: each animal's hits (dark while the ink is up, D-1052)
      const colW = FW / n;
      ctx.textBaseline = 'middle';
      prizes.forEach((emoji, i) => {
        const b = bubbles[i];
        const cx = colW * (i + 0.5), w = Math.min(100, colW - 30);
        const win = won?.b === b;
        if (win) {
          const glow = ctx.createRadialGradient(cx, ROW_Y + 8, 4, cx, ROW_Y + 8, 60);
          glow.addColorStop(0, 'rgba(255,230,140,0.5)');
          glow.addColorStop(1, 'rgba(255,230,140,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(cx - 62, ROW_Y - 40, 124, 96);
        }
        drawEmoji(ctx, emoji, cx - w / 2 + 11, ROW_Y, 22, OUTLINE);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = '#cdd2dd';
        ctx.textAlign = 'left';
        ctx.fillText(names[i], cx - w / 2 + 27, ROW_Y);
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.roundRect(cx - w / 2, ROW_Y + 17, w, 8, 4);
        ctx.fill();
        if (!ink || win) {
          ctx.fillStyle = win ? '#ffe08a' : '#8fd3ff';
          ctx.beginPath();
          ctx.roundRect(cx - w / 2, ROW_Y + 17, Math.max(8, (w * Math.min(HITS, b.hits)) / HITS), 8, 4);
          ctx.fill();
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = '#cdd2dd';
        ctx.fillText(ink && !win ? '🦑 ?' : `${Math.min(HITS, b.hits)} / ${HITS}`, cx, ROW_Y + 37);
      });
    };

    const drawBubble = (b: Bubble) => {
      if (won?.b === b) return;
      let [x, y] = bubbleXY(b);
      if (b.shake) x += Math.sin(time * 70) * 3 * (b.shake / 0.18);
      const g = ctx.createRadialGradient(x - 8, y - 10, 3, x, y, BUB_R);
      g.addColorStop(0, 'rgba(255,255,255,0.45)');
      g.addColorStop(0.6, 'rgba(170,220,255,0.16)');
      g.addColorStop(1, 'rgba(170,220,255,0.32)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, BUB_R, 0, Math.PI * 2);
      ctx.fill();
      // how close it is to bursting: an arc round its edge
      ctx.strokeStyle = 'rgba(220,240,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (b.hits) {
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, BUB_R + 3, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.min(HITS, b.hits)) / HITS);
        ctx.stroke();
      }
      drawEmoji(ctx, prizes[b.i], x, y + 1, 30, OUTLINE);
    };

    const drawArm = (a: Arm) => {
      if (a.ext <= 0.02) return;
      const p = armPoints(a);
      // a tapering limb: one filled outline down one side and back up the other
      const left: [number, number][] = [], right: [number, number][] = [];
      for (let k = 0; k < p.length; k++) {
        const [x, y, w] = p[k];
        const [nx, ny] = p[Math.min(p.length - 1, k + 1)], [px, py] = p[Math.max(0, k - 1)];
        const tx = nx - px, ty = ny - py, l = Math.hypot(tx, ty) || 1;
        left.push([x - (ty / l) * (w / 2), y + (tx / l) * (w / 2)]);
        right.push([x + (ty / l) * (w / 2), y - (tx / l) * (w / 2)]);
      }
      const g = ctx.createLinearGradient(p[0][0], p[0][1], p[p.length - 1][0], p[p.length - 1][1]);
      g.addColorStop(0, '#e2557d');
      g.addColorStop(1, '#ff9c8a');
      ctx.fillStyle = g;
      ctx.beginPath();
      left.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(right[k][0], right[k][1]);
      ctx.closePath();
      ctx.fill();
      // suckers down one side
      ctx.fillStyle = 'rgba(255,214,200,0.85)';
      for (let k = 3; k < p.length - 1; k += 2) {
        const [x, y, w] = p[k];
        const [lx, ly] = left[k];
        ctx.beginPath();
        ctx.arc(x + (lx - x) * 0.45, y + (ly - y) * 0.45, Math.max(1.2, w * 0.17), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawInk = () => {
      const img = puffImage();
      for (const p of puffs) {
        // the same ink over more water = thinner; jet puffs and a draining ring fade out
        let a = 0.95 * Math.min(1, Math.pow(p.r0 / Math.max(p.r, 1), 0.35)) * Math.min(1, p.life / 0.06);
        if (p.fade !== undefined) a *= Math.max(0, 1 - p.fade / 1.6);
        if (!p.ring) a *= Math.max(0, 1 - p.life / 2.2) * 0.8;
        if (a < 0.01) continue;
        const e = 0.25 * Math.sin(p.seed * 7); // no puff is a perfect circle
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(p.x + (held(p) ? kraken.x : 0), p.y + (held(p) ? kraken.y : 0));
        ctx.rotate(p.seed + p.life * 0.3 * Math.cos(p.seed * 3));
        ctx.scale(1 + e, 1 - e);
        ctx.drawImage(img, -p.r * 1.25, -p.r * 1.25, p.r * 2.5, p.r * 2.5);
        ctx.restore();
      }
      if (!ink || ink.out) return;
      // its health: a dot per hit it still takes, over the top
      for (let k = 0; k < INK_HP; k++) {
        ctx.fillStyle = k < ink.hp ? '#b9a8ff' : 'rgba(185,168,255,0.2)';
        ctx.beginPath();
        ctx.arc(kraken.x + (k - (INK_HP - 1) / 2) * 11, kraken.y - ORBIT - INK_W - 10, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawKraken = () => {
      const bob = Math.sin(time * 1.6) * 4;
      const s = 1 + (kraken.hit ? Math.sin((kraken.hit / 0.35) * Math.PI) * 0.12 : 0);
      for (const a of arms) drawArm(a); // behind the body: they come out from under it
      drawEmoji(ctx, '🐙', kraken.x, kraken.y + bob, 104 * s, OUTLINE);
      ctx.font = '15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      if (!krakenHits) {
        // still asleep: never woken (yet)
        ctx.fillStyle = `rgba(230,235,255,${0.35 + 0.3 * Math.sin(time * 2)})`;
        ctx.fillText('z', kraken.x + 38, kraken.y - 44 + bob - ((time * 8) % 10));
        ctx.fillText('Z', kraken.x + 48, kraken.y - 58 + bob - ((time * 8 + 5) % 10));
      } else if (kraken.hit || grumpy) {
        drawEmoji(ctx, '💢', kraken.x + 40, kraken.y - 46 + bob, 22);
      }
    };

    const drawBoat = () => {
      ctx.fillStyle = 'rgba(200,230,255,0.18)';
      ctx.beginPath();
      ctx.ellipse(boat, BOAT_Y + 16, 34, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      drawEmoji(ctx, '⛵', boat, BOAT_Y + Math.sin(time * 3) * 2, 44, OUTLINE);
      ctx.fillStyle = '#ffe08a';
      for (const s of shots) {
        if (s.inInk && ink && !ink.out) continue; // inside the ink: you can't see where it goes
        ctx.beginPath();
        ctx.arc(s.x, s.y, SHOT_R, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawWon = () => {
      if (!won) return;
      const t = won.t;
      const y = won.y - ease(Math.min(1, t / 0.9)) * 40;
      const glow = ctx.createRadialGradient(won.x, y, 4, won.x, y, 70);
      glow.addColorStop(0, 'rgba(255,230,140,0.6)');
      glow.addColorStop(1, 'rgba(255,230,140,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(won.x, y, 70, 0, Math.PI * 2);
      ctx.fill();
      drawEmoji(ctx, prizes[won.b.i], won.x, y, 34 + Math.min(1, t / 0.6) * 22, OUTLINE);
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sea();
      drawKraken();
      for (const b of bubbles) drawBubble(b);
      drawInk();
      for (const p of bits) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      drawWon();
      drawBoat();
      drawRow();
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
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku, true);
      window.removeEventListener('blur', blur);
    };
  }, [prizes]);
  return <canvas ref={canvas} className="game-canvas" style={{ cursor: 'crosshair' }} />;
}
