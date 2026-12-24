import { useEffect, useMemo, useRef, useState } from 'react';
import { chatMd } from '../../chatMd.ts';
import { useWholeText, type FileProps } from './CodeView.tsx';
import { fileUrl, folderOf } from './where.ts';

// 📝 🌐 📊 Text files you read as a page: markdown, HTML, a table (D-1156)

const Problem = ({ text }: { text: string }) => <p className="muted">{text}</p>;
const Shortened = () => <p className="muted small">Only the first 5,000 lines are here. The [Source] button has all of them.</p>;

/** `../img/a.png`, seen from the file's own folder; undefined = not in the project */
export function fromFolder(folder: string, href: string): string | undefined {
  const parts = href.startsWith('/') ? [] : folder.split('/').filter(Boolean);
  let plain = href.replace(/[?#].*$/, '');
  try {
    plain = decodeURIComponent(plain);
  } catch {
    /* already plain */
  }
  for (const part of plain.split(/[\\/]+/)) {
    if (part === '..') {
      if (!parts.length) return undefined;
      parts.pop();
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

export function MarkdownView(props: FileProps & { onLink: (href: string) => void }) {
  const { text, problem, shortened } = useWholeText(props);
  const folder = folderOf(props.path);
  const page = useMemo(() => {
    if (text === undefined) return undefined;
    const frontmatter = /^---\n([\s\S]*?)\n---(\n|$)/; // a skill's name and description: show them, not two lines and a jumble
    return chatMd(text.replace(frontmatter, '```yaml\n$1\n```\n'), {
      breaks: false,
      change: (content) => {
        for (const image of content.querySelectorAll('img')) {
          const source = image.getAttribute('src') ?? '';
          const local = /^[a-z][\w+.-]*:|^\/\//i.test(source) ? undefined : fromFolder(folder, source);
          if (local) image.setAttribute('src', fileUrl('media', props.root, local));
          else image.replaceWith(`🖼️ ${image.getAttribute('alt') || 'picture'} (on the internet, not loaded)`);
        }
        // a link in a file counts from that file's folder, not from the project's
        for (const link of content.querySelectorAll('a[data-local]')) {
          const href = link.getAttribute('data-local') ?? '';
          if (/^([a-z]:|\\\\|file:)/i.test(href)) continue;
          const lines = /(#L\d+(-L?\d+)?|:\d+(-\d+)?)$/i.exec(href)?.[0] ?? '';
          link.setAttribute('data-local', `${fromFolder(folder, href.slice(0, href.length - lines.length)) ?? href}${lines}`);
        }
      },
    });
  }, [text]);
  if (problem) return <Problem text={problem} />;
  if (!page) return <Problem text="Loading…" />;
  const click = (e: React.MouseEvent) => {
    const link = (e.target as Element).closest('a[data-local]');
    if (link) (e.preventDefault(), props.onLink(link.getAttribute('data-local')!));
  };
  return (
    <>
      <div className="md page" onClick={click} dangerouslySetInnerHTML={page} />
      {shortened && <Shortened />}
    </>
  );
}

/** no script runs, nothing comes from the internet, and it can't reach the app around it */
const NO_INTERNET = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:">`;

export function HtmlView(props: FileProps) {
  const { text, problem, shortened } = useWholeText(props, 20_000);
  if (problem) return <Problem text={problem} />;
  if (text === undefined) return <Problem text="Loading…" />;
  return (
    <>
      <p className="muted small">Shown without its scripts, and without anything from the internet: buttons in it may do nothing.</p>
      <iframe className="html-page" sandbox="" referrerPolicy="no-referrer" title={props.path} srcDoc={NO_INTERNET + text} />
      {shortened && <Shortened />}
    </>
  );
}

/** a cell may hold the separator, a line break or "" for a quote */
export function parseTable(text: string, separator: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let index = 0; index < text.length; index++) {
    const letter = text[index];
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text[index + 1] === '"') (cell += '"'), index++;
      else quoted = false;
    } else if (letter === '"' && !cell) quoted = true;
    else if (letter === separator || letter === '\n') {
      rows.at(-1)!.push(cell);
      cell = '';
      if (letter === '\n') rows.push([]);
    } else cell += letter;
  }
  rows.at(-1)!.push(cell);
  return rows.filter((row) => row.length > 1 || row[0]);
}

export function separatorOf(text: string, path: string): string {
  if (/\.tsv$/i.test(path)) return '\t';
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined).replace(/"[^"]*"/g, '');
  const count = (separator: string) => first.split(separator).length;
  return [',', ';', '\t', '|'].reduce((best, separator) => (count(separator) > count(best) ? separator : best));
}

const ROWS = 200;
export function TableView(props: FileProps) {
  const { text, problem, shortened } = useWholeText(props);
  const [upTo, setUpTo] = useState(ROWS);
  const end = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => (text === undefined ? undefined : parseTable(text.replace(/^\ufeff/, ''), separatorOf(text, props.path))), [text]);
  const more = !!rows && rows.length - 1 > upTo;
  useEffect(() => {
    if (!more || !end.current) return;
    const near = new IntersectionObserver(([entry]) => entry.isIntersecting && setUpTo((count) => count + ROWS), { root: end.current.closest('.table-box'), rootMargin: '1200px' });
    near.observe(end.current);
    return () => near.disconnect();
  }, [more, upTo]);
  if (problem) return <Problem text={problem} />;
  if (!rows) return <Problem text="Loading…" />;
  if (!rows.length) return <Problem text="This file is empty." />;
  const [head, ...body] = rows;
  return (
    <>
      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th className="muted">#</th>
              {head.map((cell, index) => (
                <th key={index}>{cell}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.slice(0, upTo).map((row, index) => (
              <tr key={index}>
                <td className="muted">{index + 1}</td>
                {row.map((cell, column) => (
                  <td key={column}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div ref={end} />
      </div>
      <p className="muted small center">
        {body.length.toLocaleString()} row{body.length === 1 ? '' : 's'}
      </p>
      {shortened && <Shortened />}
    </>
  );
}
