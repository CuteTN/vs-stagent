import { useEffect, type RefObject } from 'react';

// 🖐️ Hold the middle mouse button and drag: the box moves with your hand, in all four directions, like a PDF reader's (D-1164)

const A_DRAG = 4; // px; less is a plain middle click, which opens a link in a new tab

export function useMiddleDrag(boxRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let last: { x: number; y: number } | undefined;
    let moved = 0;
    const stop = () => {
      last = undefined;
      box.classList.remove('dragging');
    };
    const press = (e: MouseEvent) => {
      if (e.button !== 1) return;
      e.preventDefault(); // not the browser's own scroll compass
      last = { x: e.clientX, y: e.clientY };
      moved = 0;
    };
    const move = (e: MouseEvent) => {
      if (!last) return;
      if (!(e.buttons & 4)) return stop(); // let go outside the window
      moved += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y);
      if (moved > A_DRAG) box.classList.add('dragging');
      box.scrollBy({ left: last.x - e.clientX, top: last.y - e.clientY, behavior: 'instant' });
      last = { x: e.clientX, y: e.clientY };
    };
    const release = (e: MouseEvent) => e.button === 1 && stop();
    const click = (e: MouseEvent) => e.button === 1 && moved > A_DRAG && e.preventDefault(); // a drag that ends on a link opens nothing
    box.addEventListener('mousedown', press);
    box.addEventListener('auxclick', click, true);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', release);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      box.removeEventListener('mousedown', press);
      box.removeEventListener('auxclick', click, true);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', release);
      window.removeEventListener('blur', stop);
    };
  }, [boxRef]);
}
