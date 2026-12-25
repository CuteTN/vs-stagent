import type { SideCard, SideQueue } from '../shared/vscode.ts';

// The Queue in the side bar. Plain page code: it gets the list, draws it, and says which session you clicked.

declare function acquireVsCodeApi(): { postMessage(message: object): void; getState(): { search?: string } | undefined; setState(state: object): void };
const vscode = acquireVsCodeApi();

let queue: SideQueue | undefined;
let up: boolean | undefined;
let canStart = false;
let starting = false;
let going: string | undefined; // the session you clicked, until its tab is there
let problem: { id: string; text: string } | undefined;

function el<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className = '', ...inside: (Node | string | undefined)[]): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...inside.filter((x) => x !== undefined));
  return node;
}

const search = el('input', 'search');
search.type = 'text';
search.placeholder = 'Search, ended sessions too';
search.setAttribute('aria-label', 'Search sessions');
search.value = vscode.getState()?.search ?? '';
const list = el('div', 'list');
document.body.append(search, list);

function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (60 * 24))}d`;
}

function cardView(card: SideCard, isFirst: boolean): HTMLElement {
  const button = el(
    'button',
    `card${isFirst ? ' first' : ''}${going === card.id ? ' going' : ''}`,
    el('span', 'line', el('span', 'face', card.emoji), el('span', 'title', card.title)),
    el('span', 'line small', `${card.icon} ${card.word}${card.since ? ` · ${ago(card.since)}` : ''}`, el('span', 'folder', card.folder)),
    card.gist && card.gist !== card.title ? el('span', 'gist', card.gist) : undefined,
    problem?.id === card.id ? el('span', 'problem', problem.text) : undefined,
  );
  button.dataset.id = card.id;
  button.style.setProperty('--animal', card.color);
  button.title = `${card.name} · ${card.title}\n${card.folder}${card.branch ? ` · ${card.branch}` : ''}`;
  button.onclick = () => {
    going = card.id;
    problem = undefined;
    vscode.postMessage({ type: 'go', id: card.id });
    draw();
  };
  return button;
}

const group = (title: string, cards: SideCard[], markFirst = false) => (cards.length ? [el('h2', '', title), ...cards.map((card, i) => cardView(card, markFirst && i === 0))] : []);

function draw(): void {
  const focusedId = (document.activeElement as HTMLElement | null)?.dataset?.id;
  const words = search.value.trim().toLowerCase();
  search.hidden = !up;
  if (up === undefined) return;
  if (!up) return list.replaceChildren(offView());
  if (!queue) return;
  const all = [...queue.waiting, ...queue.running, ...queue.ended];
  const found = all.filter((c) => [c.title, c.name, c.folder, c.branch, c.gist].some((text) => text?.toLowerCase().includes(words)));
  const cards = words ? group(`${found.length} found`, found) : [...group('Waiting', queue.waiting, true), ...group('Running', queue.running)];
  list.replaceChildren(...(cards.length ? cards : [el('p', 'empty', words ? 'No session with that name.' : 'No open session. Type above to find an ended one.')]));
  // a new list must not take your place in it
  if (focusedId) list.querySelector<HTMLElement>(`[data-id="${CSS.escape(focusedId)}"]`)?.focus();
}

function offView(): HTMLElement {
  if (starting) return el('div', 'off', el('p', '', 'Starting VS-Stagent. This can take half a minute.'));
  const button = el('button', 'start', 'Start VS-Stagent');
  button.onclick = () => {
    starting = true;
    setTimeout(() => ((starting = false), draw()), 90_000); // it didn't come up: you can try again
    vscode.postMessage({ type: 'start' });
    draw();
  };
  return el('div', 'off', el('p', '', "VS-Stagent isn't running."), canStart ? button : el('p', '', 'Start it once from its own folder. After that, a button here can do it.'));
}

search.oninput = () => (vscode.setState({ search: search.value }), draw());
document.addEventListener('keydown', (e) => {
  const cards = [...list.querySelectorAll<HTMLElement>('.card')];
  if (e.key === 'Escape' && search.value) ((search.value = ''), vscode.setState({ search: '' }), draw(), search.focus());
  else if (e.key === 'Enter' && document.activeElement === search) cards[0]?.click();
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const at = cards.indexOf(document.activeElement as HTMLElement);
    const next = at + (e.key === 'ArrowDown' ? 1 : -1);
    (next < 0 ? search : cards[Math.min(next, cards.length - 1)])?.focus();
  } else return;
  e.preventDefault();
});

window.addEventListener('message', ({ data }) => {
  if (data.type === 'show') {
    ({ up, queue, canStart } = data);
    if (up) starting = false;
  }
  if (data.type === 'went' && going === data.id) {
    going = undefined;
    problem = data.problem ? { id: data.id, text: data.problem } : undefined;
  }
  draw();
});
setInterval(draw, 30_000); // "3m" moves on
vscode.postMessage({ type: 'ready' });
