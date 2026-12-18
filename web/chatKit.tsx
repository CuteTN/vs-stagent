// 💬 What 👽 Lazer's and 🪬 Retrox's chats share (D-1111): markdown with links that work (web links in a new tab, local
// files open in VSCode), ❓ multiple-choice question cards, and 📎 attachments (pick, paste or drop).
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useRef, useState, type ClipboardEvent, type DragEvent, type MouseEvent } from 'react';
import type { LazerItem } from '../shared/types.ts';
import { post } from './bits.tsx';

export type ChatWho = 'lazer' | 'retrox';

const WEB = /^(https?:|mailto:)/i;
/** an absolute Windows path, a UNC path or a file:// link, alone in a `code` span */
const LOCAL_CODE = /^(?:[a-zA-Z]:[\\/]|\\\\[^\\]|file:\/\/)[^\n]*$/;

/**
 * Markdown → safe HTML. A link to your own disk (`c:\x\a.ts`, `file:///…`, `src/a.ts:42`) can't be followed by the
 * browser (and the sanitizer drops it): it becomes a `data-local` link the page opens through the server.
 */
export function chatMd(text: string): { __html: string } {
  const html = marked.parse(text, { async: false, breaks: true }) as string;
  const box = document.createElement('template');
  box.innerHTML = html;
  for (const a of box.content.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') ?? '';
    if (WEB.test(href)) (a.setAttribute('target', '_blank'), a.setAttribute('rel', 'noopener noreferrer'));
    else if (!href.startsWith('#')) (a.setAttribute('data-local', href), a.setAttribute('href', '#'), a.setAttribute('title', `Open ${href}`));
  }
  for (const c of box.content.querySelectorAll('code')) {
    const t = c.textContent?.trim() ?? '';
    if (c.closest('pre, a') || !LOCAL_CODE.test(t)) continue;
    const a = document.createElement('a');
    a.setAttribute('href', '#');
    a.setAttribute('data-local', t);
    a.setAttribute('title', `Open ${t}`);
    c.replaceWith(a);
    a.append(c);
  }
  return { __html: DOMPurify.sanitize(box.innerHTML, { ADD_ATTR: ['target'] }) };
}

const toast = (text: string) => window.dispatchEvent(new CustomEvent('stagent:toast', { detail: text }));

/** Put on the chat list: a click on a local link opens that file in VSCode (a folder in Explorer) */
export function onChatClick(who: ChatWho) {
  return (e: MouseEvent) => {
    const a = (e.target as Element).closest?.('a[data-local]');
    if (!a) return;
    e.preventDefault();
    void post('/api/chat/open', { who, href: a.getAttribute('data-local') }).then((r) => !r.ok && r.message && toast(`🔗 ${r.message}`));
  };
}

// ---- ❓ a multiple-choice question ----------------------------------------------------------------------------------
const OTHER = '\u0000other';
/** the model's own "Other" option: ours below lets you type, so theirs would only be a second one */
const THEIR_OTHER = /^(other|something else)\b/i;

export function QuestionCard({ it, who }: { it: Extract<LazerItem, { kind: 'question' }>; who: ChatWho }) {
  const [picked, setPicked] = useState<Record<number, string[]>>({});
  const [other, setOther] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState('');
  const name = who === 'retrox' ? '🪬 Retrox' : '👽 Lazer';
  if (it.outcome) {
    return (
      <div className={`perm question ${it.outcome === 'answered' ? 'allowed' : 'gone'}`}>
        {it.questions.map((q) => (
          <div key={q.question}>
            ❓ {q.question} <b>{it.answers?.[q.question] ?? ''}</b>
          </div>
        ))}
        {it.outcome !== 'answered' && <span className="muted small">{it.outcome === 'skipped' ? '— skipped' : `— gone (${name} restarted)`}</span>}
      </div>
    );
  }
  const answerOf = (i: number): string => {
    const p = picked[i] ?? [];
    return p.map((x) => (x === OTHER ? (other[i] ?? '').trim() : x)).filter(Boolean).join(', ');
  };
  const ready = it.questions.every((_, i) => answerOf(i));
  const toggle = (i: number, label: string, multi: boolean) =>
    setPicked((s) => {
      const now = s[i] ?? [];
      return { ...s, [i]: multi ? (now.includes(label) ? now.filter((x) => x !== label) : [...now, label]) : [label] };
    });
  const send = (answers: Record<string, string> | null) =>
    post(`/api/${who}/answer`, { requestId: it.requestId, answers }).then((r) => setMsg(r.ok ? '' : (r.message ?? 'Not sent.')));
  return (
    <div className="perm question open">
      <div>❓ {name} asks</div>
      {it.questions.map((q, i) => (
        <div key={q.question} className="q-block">
          <div className="q-title">
            {q.header && <span className="q-head">{q.header}</span>} {q.question} {q.multiSelect && <span className="muted small">(pick any)</span>}
          </div>
          <div className="q-options">
            {q.options.filter((o) => !THEIR_OTHER.test(o.label)).map((o) => (
              <button key={o.label} className={`btn q-opt ${(picked[i] ?? []).includes(o.label) ? 'on' : ''}`} title={o.description} onClick={() => toggle(i, o.label, !!q.multiSelect)}>
                <b>{o.label}</b>
                {o.description && <span className="muted small">{o.description}</span>}
              </button>
            ))}
            <button className={`btn q-opt ${(picked[i] ?? []).includes(OTHER) ? 'on' : ''}`} onClick={() => toggle(i, OTHER, !!q.multiSelect)}>
              <b>✏️ Other</b>
              <span className="muted small">your own words</span>
            </button>
          </div>
          {(picked[i] ?? []).includes(OTHER) && (
            <input className="q-other" autoFocus placeholder="Type your answer" value={other[i] ?? ''} onChange={(e) => setOther((s) => ({ ...s, [i]: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && ready && send(Object.fromEntries(it.questions.map((x, j) => [x.question, answerOf(j)])))} />
          )}
        </div>
      ))}
      <div className="perm-buttons">
        <button className="btn" disabled={!ready} onClick={() => send(Object.fromEntries(it.questions.map((x, j) => [x.question, answerOf(j)])))}>
          ⏎ Answer
        </button>
        <button className="btn" title="Don't answer: he goes on without it, or asks in plain words" onClick={() => send(null)}>
          Skip
        </button>
        {msg && <span className="err-text small">{msg}</span>}
      </div>
    </div>
  );
}

// ---- 📎 attachments ---------------------------------------------------------------------------------------------------
const MAX_FILES = 8;
const MAX_MB = 10;

const toBase64 = (f: File) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(f);
  });

/** The files waiting to go with your next message: a 📎 button, paste (Ctrl+V an image) and drop onto the box */
export function useAttachments(setNote: (s: string) => void) {
  const [files, setFiles] = useState<File[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const add = (list: File[]) => {
    if (!list.length) return;
    const big = list.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (big) return setNote(`📎 ${big.name} is over ${MAX_MB} MB.`);
    setFiles((now) => {
      const next = [...now, ...list].slice(0, MAX_FILES);
      if (now.length + list.length > MAX_FILES) setNote(`📎 At most ${MAX_FILES} files at a time.`);
      return next;
    });
  };
  const named = (f: File, i: number) => (f.name && f.name !== 'image.png' ? f : new File([f], `pasted-${i + 1}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }));
  return {
    files,
    clear: () => setFiles([]),
    payload: () => Promise.all(files.map(async (f) => ({ name: f.name, type: f.type, data: await toBase64(f) }))),
    /** onPaste of the box: files from the clipboard (a screenshot) are attached, text pastes as usual */
    onPaste: (e: ClipboardEvent) => {
      const list = [...e.clipboardData.files];
      if (!list.length) return;
      e.preventDefault();
      add(list.map(named));
    },
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      add([...e.dataTransfer.files]);
    },
    onDragOver: (e: DragEvent) => e.dataTransfer.types.includes('Files') && e.preventDefault(),
    button: (
      <>
        <button className="btn attach-btn" title="📎 Attach images or files (or paste a screenshot with Ctrl+V, or drop files on the box)" onClick={() => picker.current?.click()}>
          <span className="dark-emoji">📎</span>
        </button>
        <input ref={picker} type="file" multiple hidden onChange={(e) => (add([...(e.target.files ?? [])]), (e.target.value = ''))} />
      </>
    ),
    chips: files.length ? (
      <div className="attach-chips">
        {files.map((f, i) => (
          <span key={i} className="attach-chip" title={`${f.name} · ${Math.max(1, Math.round(f.size / 1024))} KB`}>
            {f.type.startsWith('image/') ? <img src={URL.createObjectURL(f)} alt="" onLoad={(e) => URL.revokeObjectURL(e.currentTarget.src)} /> : '📄'}
            <span className="attach-name">{f.name}</span>
            <button className="btn mini" title="Remove" onClick={() => setFiles((now) => now.filter((_, j) => j !== i))}>
              ✕
            </button>
          </span>
        ))}
      </div>
    ) : null,
  };
}

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

/** 📎 what you attached, under your message: pictures small, other files as a name; a click opens it */
export function SentFiles({ files, who }: { files?: string[]; who: ChatWho }) {
  if (!files?.length) return null;
  return (
    <div className="sent-files">
      {files.map((f) => {
        const url = `/api/chat/file?who=${who}&f=${encodeURIComponent(f)}`;
        const name = f.replace(/^uploads\/\d{8}-\d{6}-(?:\d+-)?/, '');
        return IMAGE.test(f) ? (
          <a key={f} href={url} target="_blank" rel="noopener noreferrer" title={name}>
            <img src={url} alt={name} />
          </a>
        ) : (
          <a key={f} className="attach-chip" href={url} title={`Download ${name}`}>
            📄 <span className="attach-name">{name}</span>
          </a>
        );
      })}
    </div>
  );
}
