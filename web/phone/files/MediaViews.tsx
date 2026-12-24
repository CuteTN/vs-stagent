import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { fileUrl, type Kind } from './where.ts';

// 🖼️ 🎬 🎵 📕 Pictures, video, music and PDF, straight from the PC, piece by piece (D-1156, D-1158)

interface Props {
  root: string;
  path: string;
}
const MAX_ZOOM = 8, TAP_ZOOM = 2.5, DOUBLE_TAP_MS = 300, A_MOVE = 10;

/** two fingers zoom, one moves, a double tap goes in and out */
export function ImageView({ root, path }: Props) {
  const [problem, setProblem] = useState(false);
  const [at, setAt] = useState({ zoom: 1, x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const tap = useRef({ at: 0, moved: 0 });

  /** zoom by `by` around a point of the screen, moved by dx, dy; the picture never leaves its box */
  const change = (by: number, point: { x: number; y: number }, dx = 0, dy = 0) =>
    setAt((now) => {
      const { left, top, width, height } = box.current!.getBoundingClientRect();
      const zoom = Math.min(MAX_ZOOM, Math.max(1, now.zoom * by));
      const ratio = zoom / now.zoom;
      const fromMiddle = { x: point.x - left - width / 2, y: point.y - top - height / 2 };
      const within = (value: number, room: number) => Math.min(room, Math.max(-room, value));
      return {
        zoom,
        x: within(fromMiddle.x - (fromMiddle.x - now.x) * ratio + dx, ((zoom - 1) * width) / 2),
        y: within(fromMiddle.y - (fromMiddle.y - now.y) * ratio + dy, ((zoom - 1) * height) / 2),
      };
    });
  const middle = (points: { x: number; y: number }[]) => ({ x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length });
  const apart = ([one, two]: { x: number; y: number }[]) => (two ? Math.hypot(one.x - two.x, one.y - two.y) : 0);

  const down = (e: PointerEvent) => {
    box.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 1) tap.current.moved = 0;
    else tap.current.moved = A_MOVE; // two fingers are never a tap
  };
  const move = (e: PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    const before = [...fingers.current.values()];
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = [...fingers.current.values()];
    const from = middle(before), to = middle(now);
    tap.current.moved += Math.hypot(to.x - from.x, to.y - from.y);
    change(apart(before) ? apart(now) / apart(before) : 1, to, to.x - from.x, to.y - from.y);
  };
  const up = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId) || e.type !== 'pointerup' || tap.current.moved >= A_MOVE) return;
    if (e.timeStamp - tap.current.at < DOUBLE_TAP_MS) {
      change(at.zoom > 1 ? 1 / at.zoom : TAP_ZOOM, { x: e.clientX, y: e.clientY });
      tap.current.at = 0;
    } else tap.current.at = e.timeStamp;
  };

  if (problem) return <p className="muted">This picture can’t be shown here: too big, or a kind the phone doesn’t know.</p>;
  return (
    <>
      <div ref={box} className={`image-box ${at.zoom > 1 ? 'zoomed' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <img src={fileUrl('media', root, path)} alt={path} draggable={false} style={{ transform: `translate(${at.x}px, ${at.y}px) scale(${at.zoom})` }} onError={() => setProblem(true)} />
      </div>
      <p className="muted small center">Two fingers or a double tap to zoom</p>
    </>
  );
}

export function PlayerView({ root, path, kind }: Props & { kind: Kind }) {
  const [problem, setProblem] = useState(false);
  if (problem) return <p className="muted">Your phone can’t play this kind of {kind === 'video' ? 'video' : 'sound'}. MP4 and MP3 nearly always work.</p>;
  const source = { src: fileUrl('media', root, path), controls: true, preload: 'metadata', onError: () => setProblem(true) } as const;
  return kind === 'video' ? <video className="player" playsInline {...source} /> : <audio className="player" {...source} />;
}

// ---- 📕 PDF -------------------------------------------------------------------------------------------------------------

const PIECE = 262_144;

/** the bytes from `begin` up to `end`; the PC sends at most 2 MB at once */
async function bytesOf(url: string, begin: number, end: number): Promise<{ bytes: Uint8Array<ArrayBuffer>; size: number }> {
  const parts: Uint8Array[] = [];
  let at = begin, size = 0;
  while (at < end && (!size || at < size)) {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { range: `bytes=${at}-${end - 1}` } });
    if (response.status !== 206) throw new Error((await response.json().catch(() => undefined))?.message ?? 'Can’t open this PDF.');
    size = Number(response.headers.get('content-range')?.split('/')[1]);
    const part = new Uint8Array(await response.arrayBuffer());
    parts.push(part);
    at += part.length;
  }
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((offset, part) => (bytes.set(part, offset), offset + part.length), 0);
  return { bytes, size };
}

async function openPdf(url: string): Promise<PDFDocumentLoadingTask> {
  // the older build: also for phones whose browser is a few years behind
  const [reader, { default: worker }] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  reader.GlobalWorkerOptions.workerSrc = worker;
  const first = await bytesOf(url, 0, PIECE);
  const pieces = new reader.PDFDataRangeTransport(first.size, first.bytes);
  pieces.requestDataRange = (begin: number, end: number) => void bytesOf(url, begin, end).then(({ bytes }) => pieces.onDataRange(begin, bytes), () => pieces.abort());
  return reader.getDocument({ range: pieces, rangeChunkSize: PIECE, disableAutoFetch: true, disableStream: true, cMapUrl: '/pdfjs/cmaps/', standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/' });
}

export function PdfView({ root, path }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [problem, setProblem] = useState('');
  const [shape, setShape] = useState(1.414); // height / width of the first page: the others get the same room until they're drawn
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    let task: PDFDocumentLoadingTask | undefined, current = true;
    void (async () => {
      task = await openPdf(fileUrl('media', root, path));
      if (!current) return void task.destroy();
      const opened = await task.promise;
      const { width, height } = (await opened.getPage(1)).getViewport({ scale: 1 });
      if (current) (setShape(height / width), setPdf(opened));
    })().catch((e: Error) => current && setProblem(e.name === 'PasswordException' ? 'This PDF has a password, so it only opens on the PC.' : e.message || 'Can’t open this PDF.'));
    return () => ((current = false), void task?.destroy());
  }, [root, path]);
  if (problem) return <p className="muted">{problem}</p>;
  if (!pdf) return <p className="muted">Opening the PDF…</p>;
  return (
    <>
      <div className="chips file-tools">
        <button className="pill" aria-label="Smaller" disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)}>
          −
        </button>
        <button className="pill" aria-label="Bigger" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.5)}>
          +
        </button>
        <span className="muted small">
          {pdf.numPages} page{pdf.numPages === 1 ? '' : 's'}
        </span>
      </div>
      <div className="pdf-box">
        {Array.from({ length: pdf.numPages }, (_, index) => (
          <PdfPage key={index} pdf={pdf} number={index + 1} shape={shape} zoom={zoom} />
        ))}
      </div>
    </>
  );
}

/** drawn when it's near the screen, thrown away when it's far: 300 pages would fill the phone's memory */
function PdfPage({ pdf, number, shape, zoom }: { pdf: PDFDocumentProxy; number: number; shape: number; zoom: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ownShape, setOwnShape] = useState(shape);
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: box.current!.closest('.files'), rootMargin: '800px' });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let stop: (() => void) | undefined, current = true;
    void (async () => {
      const page = await pdf.getPage(number);
      const plain = page.getViewport({ scale: 1 });
      if (!current) return;
      setOwnShape(plain.height / plain.width);
      const width = box.current!.clientWidth * Math.min(devicePixelRatio, 3);
      const viewport = page.getViewport({ scale: Math.min(width, 3_000) / plain.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const drawing = page.render({ canvas, viewport });
      stop = () => drawing.cancel();
      await drawing.promise;
      if (current) box.current?.replaceChildren(canvas);
    })().catch((e: Error) => current && e.name !== 'RenderingCancelledException' && setProblem(true));
    return () => {
      current = false;
      stop?.();
      box.current?.replaceChildren();
    };
  }, [near, zoom]);
  return (
    <figure className="pdf-page" style={{ width: `${zoom * 100}%` }}>
      <div ref={box} className="pdf-paper" style={{ aspectRatio: `1 / ${ownShape}` }} />
      <figcaption className="muted small center">{problem ? `Page ${number} can’t be drawn` : number}</figcaption>
    </figure>
  );
}
