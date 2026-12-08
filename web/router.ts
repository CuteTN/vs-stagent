import { useSyncExternalStore } from 'react';

// 🔗 URLs (D-219…D-222). The point: a refresh puts you back exactly where you were.
//   /queue[/<item>]  /quorum[/<item>]  /calendar[/<YYYY-MM-DD>]  /lazer  /retrox  /stats?days=  /pond  /badges  /game  /settings[/<section>]  /guide[/<section>]  /quizzes  /redox/<profile>[/run/<id>]
//   /queue?q=… keeps the search. "/" (and anything unknown) → /queue.
// Tab switches go into history (Back works); everything else only replaces the URL (no history spam).

export type Tab = 'queue' | 'quorum' | 'calendar' | 'lazer' | 'retrox' | 'pond' | 'badges' | 'game' | 'stats' | 'guide' | 'settings' | 'quizzes' | 'redox';
// redox = a ♾️ profile's own page, /redox/<name>[#flow=…] (D-697, D-698): no tab of its own, reached from 🪬 Retrox or a link
const TABS: Tab[] = ['queue', 'quorum', 'calendar', 'lazer', 'retrox', 'pond', 'badges', 'game', 'stats', 'guide', 'settings', 'quizzes', 'redox'];

export interface Route {
  tab: Tab;
  /** the item (queue / quorum) or the section (guide / settings) after the tab */
  ref?: string;
  /** the query string, read-only (use setParam to change it) */
  params: URLSearchParams;
  /** what comes after the item: /redox/<profile>/run/<id> → ['run', '<id>'] (D-917) */
  rest: string[];
}

let cache: { key: string; route: Route } | undefined;
function read(): Route {
  const key = location.pathname + location.search;
  if (cache?.key === key) return cache.route; // useSyncExternalStore needs the same object while nothing changed
  const [first, second, ...rest] = location.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const tab = TABS.includes(first as Tab) ? (first as Tab) : 'queue';
  cache = { key, route: { tab, ref: TABS.includes(first as Tab) ? second : undefined, params: new URLSearchParams(location.search), rest: TABS.includes(first as Tab) ? rest : [] } };
  return cache.route;
}

const CHANGE = 'stagent:route';
const listen = (fn: () => void) => {
  window.addEventListener('popstate', fn);
  window.addEventListener(CHANGE, fn);
  return () => (window.removeEventListener('popstate', fn), window.removeEventListener(CHANGE, fn));
};
export const useRoute = (): Route => useSyncExternalStore(listen, read);
/** the tab right now, for code that runs outside a render (key handlers, timers) */
export const currentTab = (): Tab => read().tab;

function write(url: string, replace: boolean): void {
  if (url === location.pathname + location.search) return;
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  window.dispatchEvent(new Event(CHANGE));
}

/** The URL for a tab (+ item / section). Keeps the query only when staying on the same tab. Every <a href> uses it. */
export function href(tab: Tab, ref?: string, params?: Record<string, string | undefined>): string {
  const q = new URLSearchParams(tab === read().tab ? location.search : '');
  for (const [k, v] of Object.entries(params ?? {})) v ? q.set(k, v) : q.delete(k);
  const qs = q.toString();
  return `/${tab}${ref ? `/${encodeURIComponent(ref)}` : ''}${qs ? `?${qs}` : ''}`;
}

/** Go to a tab (+ item / section). A new tab = a history entry; within the same tab the URL is only replaced. */
export function go(tab: Tab, ref?: string, opts: { replace?: boolean; params?: Record<string, string | undefined> } = {}): void {
  write(href(tab, ref, opts.params), opts.replace ?? tab === read().tab);
}

/** Follow an in-app URL (what a plain click on a <NavLink> does when it has no handler of its own). */
export function goHref(url: string): void {
  const tab = url.split(/[/?]/).filter(Boolean)[0];
  write(url, tab === read().tab);
}

/** Change one query value in place (search, stats range…): never a history entry. */
export function setParam(name: string, value: string | undefined): void {
  const q = new URLSearchParams(location.search);
  value ? q.set(name, value) : q.delete(name);
  const qs = q.toString();
  write(`${location.pathname}${qs ? `?${qs}` : ''}`, true);
}

/** "/" or an unknown path → /queue, without a history entry (old bookmarks keep working) */
export function normalise(): void {
  const first = location.pathname.split('/').filter(Boolean)[0];
  if (!TABS.includes(first as Tab)) write(`/queue${location.search}`, true);
}

// ---- item refs (D-221): words for you, 4 characters for the computer ----------------------------------------------
const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/, '');
// the LAST 4: task ids start with a timestamp (same for a whole day), the end is random for tasks and sessions alike
const short = (id: string) => id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toLowerCase();

/** `fox-3f2a` for a session, `renew-passport-9c1d` for a task */
export function refOf(item: { id: string; animal?: { name: string }; title?: string }): string {
  const words = slug(item.animal?.name ?? item.title ?? '') || 'item';
  return `${words}-${short(item.id)}`;
}

/** An item's own page: the Queue (or the Quorum) with it selected. Opens the same in a new browser tab. */
export const itemHref = (item: { id: string; animal?: { name: string }; title?: string }, tab: 'queue' | 'quorum' = 'queue'): string => href(tab, refOf(item));

/** The 4 characters find it; the words only break ties (a renamed task or an ended session still opens). */
export function resolveRef<T extends { id: string; animal?: { name: string }; title?: string }>(ref: string | undefined, items: T[]): T | undefined {
  if (!ref) return undefined;
  const tail = ref.slice(ref.lastIndexOf('-') + 1).toLowerCase();
  const hits = items.filter((x) => short(x.id) === tail);
  return hits.length <= 1 ? hits[0] : (hits.find((x) => refOf(x) === ref) ?? hits[0]);
}
