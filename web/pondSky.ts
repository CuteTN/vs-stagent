import { live } from '../shared/settings.ts';
// 🌗 The pond's sky keeps your real clock: the sun crosses by day, the real moon phase at night, stars, fireflies
// at dusk. A calm cue for how far the day has gone. Only the Pond uses this file. All cheap: a few gradients + dots.
// Preview any hour with the 🕓 clock above the pond (`pondClock`).

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

// sky colours (top, horizon), kept muted so the pond still sits well in a dark page
const NIGHT: [RGB, RGB] = [[11, 17, 36], [29, 42, 69]];
const DAY: [RGB, RGB] = [[44, 84, 128], [108, 150, 184]];
const GLOW: [RGB, RGB] = [[52, 58, 104], [204, 128, 104]]; // sunrise / sunset

export interface Sky {
  hour: number;
  /** 0 = full day … 1 = full night */
  night: number;
  /** 0…1, peaks while the sun is at the horizon */
  glow: number;
  top: string;
  horizon: string;
  /** what's up there, in view px (y is inside the sky strip) */
  orb: { x: number; y: number; r: number; moon: boolean; tip: string };
  /** moon phase 0…1 (0 new · 0.5 full) */
  phase: number;
}

/** 🕓 The pond's own clock: your real time + an offset you set with the clock above the pond. It keeps running from
 *  there (set 4:00 AM → a minute later it's 4:01 AM). Not saved: a reload, or "↺ Now", brings back the real time. */
export const pondClock = { offset: 0 };
export const pondNow = () => new Date(Date.now() + pondClock.offset);
const hhmm = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;
const MOONS: [string, string][] = [['🌑', 'New moon'], ['🌒', 'Waxing crescent'], ['🌓', 'First quarter'], ['🌔', 'Waxing gibbous'], ['🌕', 'Full moon'], ['🌖', 'Waning gibbous'], ['🌗', 'Last quarter'], ['🌘', 'Waning crescent']];

/** The sky right now, for a pond `W` wide with a sky strip `skyH` tall. */
export function skyAt(now: Date, W: number, skyH: number): Sky {
  const [RISE, SET] = [live.sunrise, live.sunset]; // ⚙ D-206 (default 6:00 / 18:30)
  const hour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  const night = 1 - smooth(RISE - 0.6, RISE + 0.9, hour) * (1 - smooth(SET - 0.9, SET + 0.6, hour));
  const glow = Math.max(0, 1 - Math.abs(hour - RISE) / 1.1, 1 - Math.abs(hour - SET) / 1.1);
  const base = [mix(DAY[0], NIGHT[0], night), mix(DAY[1], NIGHT[1], night)];
  const top = css(mix(base[0], GLOW[0], glow * 0.7));
  const horizon = css(mix(base[1], GLOW[1], glow * 0.8));
  const phase = (((now.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000 / 29.530588853) % 1 + 1) % 1; // from a known new moon
  const isDay = hour >= RISE && hour < SET;
  // both cross left → right on a low arc; the moon takes the night shift
  const u = isDay ? (hour - RISE) / (SET - RISE) : ((hour - SET + 24) % 24) / (24 - SET + RISE);
  const x = 30 + u * (W - 60);
  const y = skyH - 8 - Math.sin(Math.PI * u) * (skyH - 34);
  const [face, name] = MOONS[Math.round(phase * 8) % 8];
  const left = SET - hour;
  const tip = isDay
    ? `☀️ ${hhmm(hour)} · ${left >= 1 ? `${Math.floor(left)} h ${Math.round((left % 1) * 60)} min` : `${Math.max(1, Math.round(left * 60))} min`} until the pond's sunset`
    : `${face} ${name} · ${hhmm(hour)}`;
  return { hour, night, glow, top, horizon, orb: { x, y, r: isDay ? 11 : 10, moon: !isDay, tip }, phase };
}

/** Sky gradient, stars, sun or moon. Call before the clouds; clips nothing, draws only inside the strip. */
export function drawSky(ctx: CanvasRenderingContext2D, s: Sky, W: number, skyH: number, time: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, skyH);
  g.addColorStop(0, s.top);
  g.addColorStop(1, s.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, skyH);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, skyH);
  ctx.clip();
  // ✨ stars: the same ones every night, each twinkling at its own pace
  if (s.night > 0.25) {
    const n = Math.min(70, Math.ceil(W / 18));
    for (let i = 0; i < n; i++) {
      const h = hash(`star${i}`);
      const tw = 0.55 + 0.45 * Math.sin(time * (0.6 + (h % 7) / 5) + (h % 63) / 10);
      ctx.fillStyle = `rgba(232,240,255,${((s.night - 0.25) / 0.75) * tw * (0.35 + ((h >>> 8) % 5) / 8)})`;
      const r = h % 9 === 0 ? 1.8 : 1.1;
      ctx.fillRect(((h % 1000) / 1000) * W, 4 + ((h >>> 12) % Math.max(1, skyH - 22)), r, r);
    }
  }
  const { x, y, r, moon } = s.orb;
  if (!moon) {
    const warm = mix([255, 236, 170], [255, 170, 110], s.glow);
    const halo = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 4.2);
    halo.addColorStop(0, css(warm, 0.38));
    halo.addColorStop(1, css(warm, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - r * 4.2, y - r * 4.2, r * 8.4, r * 8.4);
    ctx.fillStyle = css(warm);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const a = 0.35 + 0.65 * s.night; // fades in as the dusk goes
    const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 3.4);
    halo.addColorStop(0, `rgba(214,226,255,${0.2 * a * (0.3 + 0.7 * Math.sin(Math.PI * s.phase))})`);
    halo.addColorStop(1, 'rgba(214,226,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(x - r * 3.4, y - r * 3.4, r * 6.8, r * 6.8);
    ctx.fillStyle = `rgba(70,82,112,${0.55 * a})`; // the dark side, faintly there
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // the lit part: half a disc + the terminator's half-ellipse
    const waxing = s.phase < 0.5;
    const k = Math.cos(2 * Math.PI * s.phase); // 1 new · 0 quarter · -1 full
    ctx.fillStyle = `rgba(236,240,250,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !waxing); // waxing = lit on the right
    ctx.ellipse(x, y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, waxing ? k > 0 : k < 0);
    ctx.fill();
  }
  ctx.restore();
}

/** A ridge line: a few slow swells + sharper peaks. The same shape every visit (fixed phases per range). */
const ridge = (x: number, p: number, big: number, sharp: number) =>
  big * (0.55 + 0.25 * Math.sin(x / 191 + p) + 0.2 * Math.sin(x / 79 + p * 2.3)) + sharp * (1 - Math.abs(Math.sin(x / 97 + p * 0.7))) ** 1.6 + sharp * 0.18 * Math.sin(x / 13 + p); // swells · peaks · rocky texture

/**
 * ⛰ Mountains on the horizon: a far range with snow on the high peaks, hazy at the foot, then nearer rolling hills.
 * Lit by the same sky (blue by day, warm at sunrise / sunset, dark at night). Call right after drawSky; the sun and
 * moon set behind them.
 */
export function drawMountains(ctx: CanvasRenderingContext2D, s: Sky, W: number, skyH: number): void {
  const tint = (day: RGB, night: RGB, warm: RGB, k = 0.3) => mix(mix(day, night, s.night), warm, s.glow * k);
  const path = (f: (x: number) => number) => {
    ctx.beginPath();
    ctx.moveTo(0, skyH + 1);
    for (let x = 0; x <= W + 6; x += 6) ctx.lineTo(x, f(x));
    ctx.lineTo(W, skyH + 1);
    ctx.closePath();
  };
  // far range
  const far = (x: number) => skyH - 4 - ridge(x, 1.3, skyH * 0.5, skyH * 0.34);
  path(far);
  const farC = tint([88, 106, 142], [17, 22, 40], [150, 100, 116]); // at night: a dark silhouette against the stars
  const g = ctx.createLinearGradient(0, skyH * 0.3, 0, skyH);
  g.addColorStop(0, css(farC));
  g.addColorStop(1, css(mix(farC, [0, 0, 0], 0.12)));
  ctx.fillStyle = g;
  ctx.fill();
  // ❄ snow: only on the peaks above the snow line, with a ragged lower edge
  ctx.save();
  ctx.clip();
  const line = skyH * 0.52;
  ctx.fillStyle = css(tint([232, 238, 248], [112, 124, 156], [255, 196, 178], 0.45), 0.9);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let x = 0; x <= W + 6; x += 6) ctx.lineTo(x, Math.min(line + Math.sin(x / 9) * 2.5 + Math.sin(x / 23) * 3, far(x) + 7));
  ctx.lineTo(W, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // haze at the foot of the far range
  const haze = ctx.createLinearGradient(0, skyH - 26, 0, skyH);
  haze.addColorStop(0, css(mix(farC, [200, 210, 225], 0.3), 0));
  haze.addColorStop(1, css(mix(farC, [200, 210, 225], 0.3), 0.55 - 0.3 * s.night));
  ctx.fillStyle = haze;
  ctx.fillRect(0, skyH - 26, W, 26);
  // near hills: lower, rounder, greener
  path((x) => skyH + 1 - ridge(x + 400, 4.1, skyH * 0.26, skyH * 0.06));
  ctx.fillStyle = css(tint([62, 86, 74], [12, 17, 22], [96, 80, 70], 0.25));
  ctx.fill();
}

/** Night settles on the meadow: a soft blue shade over the land (call after the grass, before the animals). */
export function drawDusk(ctx: CanvasRenderingContext2D, s: Sky, W: number, y0: number, y1: number): void {
  if (s.night > 0.02) {
    ctx.fillStyle = `rgba(8,12,30,${0.38 * s.night})`;
    ctx.fillRect(0, y0, W, y1 - y0);
  }
  if (s.glow > 0.02) {
    ctx.fillStyle = `rgba(220,130,90,${0.07 * s.glow})`;
    ctx.fillRect(0, y0, W, y1 - y0);
  }
}

/** ✨ Fireflies over the meadow once it gets dark: each wanders its own slow loop and blinks at its own pace. */
export function drawFireflies(ctx: CanvasRenderingContext2D, s: Sky, W: number, y0: number, y1: number, time: number): void {
  const on = Math.max(s.night, s.hour > 12 ? s.glow * 0.8 : 0); // they come out at dusk, not at dawn
  if (on < 0.15) return;
  const n = Math.min(14, Math.ceil(W / 110));
  for (let i = 0; i < n; i++) {
    const h = hash(`fly${i}`);
    const p = (h % 628) / 100;
    const blink = Math.max(0, Math.sin(time * (0.5 + (h % 5) / 6) + p)) ** 3 * on;
    if (blink < 0.03) continue;
    const x = ((h % 1000) / 1000) * W + Math.sin(time * 0.21 + p) * 46 + Math.sin(time * 0.67 + p * 2) * 9;
    const y = y0 + 8 + (((h >>> 10) % 1000) / 1000) * (y1 - y0 - 8) + Math.cos(time * 0.29 + p) * 12;
    ctx.fillStyle = `rgba(214,255,120,${0.16 * blink})`;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(240,255,170,${0.95 * blink})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}
