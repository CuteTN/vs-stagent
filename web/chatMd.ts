import DOMPurify from 'dompurify';
import { marked } from 'marked';

// Claude's markdown → safe HTML: the chats on the PC, and a session's reply on the phone (30b)
const WEB = /^(https?:|mailto:)/i;
/** an absolute Windows path, a UNC path or a file:// link, alone in a `code` span */
const LOCAL_CODE = /^(?:[a-zA-Z]:[\\/]|\\\\[^\\]|file:\/\/)[^\n]*$/;

/**
 * Markdown → safe HTML. A link to your own disk (`c:\x\a.ts`, `file:///…`, `src/a.ts:42`) can't be followed by the
 * browser (and the sanitizer drops it): it becomes a `data-local` link the page opens through the server.
 * `change` may still change the content; it's made safe after that. `breaks`: one line break counts, as in a chat.
 */
export function chatMd(text: string, { breaks = true, change }: { breaks?: boolean; change?: (content: DocumentFragment) => void } = {}): { __html: string } {
  const html = marked.parse(text, { async: false, breaks }) as string;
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
  change?.(box.content);
  return { __html: DOMPurify.sanitize(box.innerHTML, { ADD_ATTR: ['target'] }) };
}
