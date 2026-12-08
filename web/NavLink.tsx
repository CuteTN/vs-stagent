// 🔗 Every in-app navigation is a real <a href>: hover shows where it goes, Ctrl / ⌘ / middle click / "Open in new tab"
// open it in another browser tab (the URL alone rebuilds the page, router.ts). A plain left click stays a single-page
// move: no reload, and `onGo` can do the extras (select, scroll, close a popup) the URL can't say.
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { goHref } from './router.ts';

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'onClick'> & {
  href: string;
  /** a plain click; default = follow `href` inside the page */
  onGo?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** the link sits on something clickable (a card): keep every click, new-tab ones too, from reaching it */
  stop?: boolean;
  /** Shift+click is the page's (📅 a range of days), not the browser's "open in a new window" */
  shiftIsOurs?: boolean;
  children: ReactNode;
};

export function NavLink({ href, onGo, stop, shiftIsOurs, className, children, ...rest }: Props) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    if (stop) e.stopPropagation();
    // the browser's own: new tab (Ctrl / ⌘ / middle), new window (Shift), download (Alt)
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || (e.shiftKey && !shiftIsOurs)) return;
    e.preventDefault();
    if (onGo) onGo(e);
    else goHref(href);
  };
  return (
    <a {...rest} href={href} className={`nav ${className ?? ''}`} onClick={click} onAuxClick={stop ? (e) => e.stopPropagation() : undefined}>
      {children}
    </a>
  );
}
