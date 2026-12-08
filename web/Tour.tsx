import { useEffect, useRef, useState } from 'react';
import { TOUR, type TourTab } from './tour-steps.ts';

// 👋 The tour layer (D-164): dims the page, cuts a spotlight around each step's targets, one bubble with
// Next / Back / Skip. Knows nothing about the features — it only finds elements by selector.

// a newcomer can't tell 🌊 from 🎨 by the emoji alone, so the speaker's name goes with it
// the four minds say what they are every time they speak: the tour only names Blaze in words, the label does the rest
const NAME: Record<string, string> = { '🛸': 'Moma', '🔥': 'Blaze, Moma’s mind for urgency', '🌊': 'Drift, Moma’s mind for flow', '☯️': 'Sage, Moma’s mind for value', '🎨': 'Muse, Moma’s mind for interest', '👽': 'Lazer', '🪬': 'Retrox' };

type Box = { x: number; y: number; w: number; h: number };
const PAD = 6;
const BUBBLE_W = 440; // room for Skip + 14 dots + Back + Next (more steps → the dots wrap, the buttons never get squeezed)

function measure(sel: string): Box | null {
  const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed');
  if (!els.length) return null;
  const rs = els.map((e) => e.getBoundingClientRect());
  const x = Math.min(...rs.map((r) => r.left));
  const y = Math.min(...rs.map((r) => r.top));
  const w = Math.max(...rs.map((r) => r.right)) - x;
  const h = Math.max(...rs.map((r) => r.bottom)) - y;
  // clip to the viewport: a page-tall target (the queue) shouldn't push the spotlight off screen
  const top = Math.max(y, 0);
  const bottom = Math.min(y + h, innerHeight);
  return { x: x - PAD, y: top - PAD, w: w + PAD * 2, h: Math.max(0, bottom - top) + PAD * 2 };
}

export function Tour({ start = 0, onTab, onEnd }: { start?: number; onTab: (t: TourTab) => void; onEnd: (finished: boolean) => void }) {
  const [i, setI] = useState(start);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [bh, setBh] = useState(200);
  const bubble = useRef<HTMLDivElement>(null);
  const step = TOUR[i];
  const last = i === TOUR.length - 1;

  useEffect(() => onTab(step.tab), [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // follow the targets every frame (scrolling, cards moving, tabs switching) — re-render only when something moved
  useEffect(() => {
    let raf = 0;
    let prev = '';
    let scrolled = false;
    const t0 = performance.now();
    const loop = () => {
      const found = step.targets.map(measure).filter((b): b is Box => !!b && b.w > 0);
      // first sighting off screen → bring it into view once
      if (!scrolled && found.length) {
        scrolled = true;
        const el = document.querySelector<HTMLElement>(step.targets[0]);
        const r = el?.getBoundingClientRect();
        const off = r && (r.top < 60 || r.bottom > innerHeight - 40 || r.left < 0 || r.right > innerWidth);
        if (el && r && off && r.height < innerHeight * 0.7) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      }
      const key = JSON.stringify(found.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)]));
      if (key !== prev && (found.length || performance.now() - t0 > 1500)) ((prev = key), setBoxes(found));
      if (bubble.current) setBh(bubble.current.offsetHeight);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // keys win over the page's own shortcuts while the tour is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (!['ArrowRight', 'ArrowLeft', 'Enter', 'Escape', ' '].includes(k)) {
        if (k.length === 1) e.stopPropagation(); // no J/K/Q/… behind the curtain
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (k === 'Escape') onEnd(false);
      else if (k === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
      else if (last) onEnd(true);
      else setI((n) => n + 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [last, onEnd]);

  // bubble: below the spotlight, else above, else inside it near the bottom
  const u = boxes.length
    ? boxes.reduce((a, b) => {
        const x = Math.min(a.x, b.x);
        const y = Math.min(a.y, b.y);
        return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
      })
    : null;
  const gap = 14;
  let top: number;
  let left: number;
  if (!u) ((top = innerHeight / 2 - bh / 2), (left = innerWidth / 2 - BUBBLE_W / 2));
  else {
    // never cover ANY spotlight: below all of them, else above, else beside, else inside near the bottom
    const clampX = (x: number) => Math.min(Math.max(12, x), innerWidth - BUBBLE_W - 12);
    const clampY = (y: number) => Math.min(Math.max(12, y), innerHeight - bh - 12);
    left = clampX(u.x + u.w / 2 - BUBBLE_W / 2);
    if (u.y + u.h + gap + bh < innerHeight - 12) top = u.y + u.h + gap;
    else if (u.y - gap - bh > 12) top = u.y - gap - bh;
    else if (u.x + u.w + gap + BUBBLE_W < innerWidth - 12) ((left = u.x + u.w + gap), (top = clampY(u.y + u.h / 2 - bh / 2)));
    else if (u.x - gap - BUBBLE_W > 12) ((left = u.x - gap - BUBBLE_W), (top = clampY(u.y + u.h / 2 - bh / 2)));
    else top = innerHeight - bh - 24;
  }

  return (
    <div className="tour-layer" aria-live="polite">
      <svg className="tour-dim" width="100%" height="100%">
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="white" />
            {boxes.map((b, n) => (
              <rect key={n} className="tour-hole" rx={12} fill="black" style={{ x: b.x, y: b.y, width: b.w, height: b.h }} />
            ))}
          </mask>
        </defs>
        <rect width="100%" height="100%" className="tour-shade" mask="url(#tour-mask)" />
      </svg>
      {boxes.map((b, n) => (
        <div key={n} className="tour-ring" style={{ left: b.x, top: b.y, width: b.w, height: b.h }} />
      ))}
      <div ref={bubble} className="tour-bubble" role="dialog" aria-label={step.title} style={{ top, left, width: BUBBLE_W }}>
        <div key={i} className="tour-body">
          <div className="tour-head">
            <b>{step.title}</b>
            <span className="muted small">
              {i + 1} / {TOUR.length}
            </span>
          </div>
          <p className="tour-say">{step.say}</p>
          <p className="tour-line">
            <span className="tour-who">{step.who}</span> <b className="small">{NAME[step.who]}:</b> <i>“{step.line}”</i>
          </p>
        </div>
        <div className="tour-btns">
          <button className="link" onClick={() => onEnd(false)}>
            Skip tour
          </button>
          <span className="tour-dots">
            {TOUR.map((_, n) => (
              <span key={n} className={n === i ? 'on' : ''} />
            ))}
          </span>
          {i > 0 && (
            <button className="btn" onClick={() => setI(i - 1)}>
              ← Back
            </button>
          )}
          <button className="btn primary" autoFocus onClick={() => (last ? onEnd(true) : setI(i + 1))}>
            {last ? 'Done 🛸' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  );
}
