import type { HLJSApi } from 'highlight.js';

// 🎨 Colours for code. The package only loads when you open a file.
let loading: Promise<HLJSApi> | undefined;
const load = () =>
  (loading ??= Promise.all([import('highlight.js/lib/common'), import('highlight.js/lib/languages/powershell'), import('highlight.js/lib/languages/dockerfile'), import('highlight.js/lib/languages/dos')]).then(([{ default: highlighter }, powershell, dockerfile, dos]) => {
    highlighter.registerLanguage('powershell', powershell.default);
    highlighter.registerLanguage('dockerfile', dockerfile.default);
    highlighter.registerLanguage('dos', dos.default);
    return highlighter;
  }));

const NAMES: Record<string, string> = { dockerfile: 'dockerfile', makefile: 'makefile', '.gitignore': 'bash', '.bashrc': 'bash' };
const ENDINGS: Record<string, string> = { mdx: 'markdown', jsonc: 'json', json5: 'json', cts: 'typescript', mts: 'typescript', psm1: 'powershell', vue: 'xml', svelte: 'xml', conf: 'ini', editorconfig: 'ini' };
const MAX_LENGTH = 400_000; // more would freeze a phone for seconds: plain text then

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** coloured HTML cut into lines: a colour that runs over several lines is closed and opened again on each */
export function splitLines(html: string): string[] {
  const open: string[] = [];
  return html.split('\n').map((line) => {
    const before = open.join('');
    for (const [tag] of line.matchAll(/<span[^>]*>|<\/span>/g)) tag === '</span>' ? open.pop() : open.push(tag);
    return before + line + '</span>'.repeat(open.length);
  });
}

/** one safe piece of HTML per line; the highlighter escapes the text itself */
export async function colour(lines: string[], fileName: string): Promise<string[]> {
  const plain = () => lines.map(escape);
  const text = lines.join('\n');
  if (text.length > MAX_LENGTH) return plain();
  const highlighter = await load().catch(() => undefined);
  const name = fileName.toLowerCase(), ending = name.slice(name.lastIndexOf('.') + 1);
  const language = NAMES[name] ?? ENDINGS[ending] ?? ending;
  if (!highlighter?.getLanguage(language)) return plain();
  return splitLines(highlighter.highlight(text, { language, ignoreIllegals: true }).value);
}
