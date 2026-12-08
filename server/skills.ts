import fs from 'node:fs';
import path from 'node:path';
import { LAZER_HOME } from './lazer.ts';
import { CLAUDE_DIR } from './paths.ts';
import { state } from './state.ts';

// The "/" menu in the Lazer box. Names: what Claude itself reported at Lazer's last start (system init →
// state.lazer.commands, the real list incl. plugins). Descriptions: read from the SKILL.md files on disk.
// Before Lazer's first run there is no init yet → the folder scan alone.

export interface SkillInfo {
  name: string;
  desc?: string;
  alias?: boolean; // folder-name lookup only, not listed on its own
  file?: string; // its SKILL.md
}

// internal, or pointless in Lazer's box (💬 New Chat = clear; model is the header picker)
const HIDE = new Set(['clear', 'color', 'focus', 'heapdump', 'config', 'model', 'fast', 'effort', 'rename', 'workflow-launch-exec']);

/** `description: >` / `|` / quoted / plain — enough YAML for SKILL.md frontmatter. */
function frontmatter(md: string): { name?: string; description?: string } {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const lines = m[1].split(/\r?\n/);
  const get = (k: string) => {
    const i = lines.findIndex((l) => l.startsWith(`${k}:`));
    if (i < 0) return undefined;
    let v = lines[i].slice(k.length + 1).trim();
    if (v === '' || /^[>|][-+]?$/.test(v)) {
      const out: string[] = [];
      for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); j++) out.push(lines[j].trim());
      v = out.join(' ');
    }
    return v.replace(/^["']|["']$/g, '').trim() || undefined;
  };
  return { name: get('name'), description: get('description') };
}

function scan(dir: string, depth: number, out: Map<string, SkillInfo>): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const sub = path.join(dir, e.name);
    const file = path.join(sub, 'SKILL.md');
    if (fs.existsSync(file)) {
      try {
        const fm = frontmatter(fs.readFileSync(file, 'utf8'));
        const name = fm.name ?? e.name;
        if (!out.has(name)) out.set(name, { name, desc: fm.description, file });
        if (!out.has(e.name)) out.set(e.name, { name: e.name, desc: fm.description, alias: true, file }); // Claude may use the folder name
      } catch {
        /* unreadable → skip */
      }
    } else if (depth > 0) scan(sub, depth - 1, out); // e.g. skills/synced/<bucket>/<skill>
  }
}

let cache: { at: number; key: string; list: SkillInfo[] } | undefined;

export function listSkills(): SkillInfo[] {
  const key = JSON.stringify(state.lazer?.commands ?? []);
  if (cache && cache.key === key && Date.now() - cache.at < 30_000) return cache.list;
  const found = new Map<string, SkillInfo>();
  scan(path.join(LAZER_HOME, '.claude', 'skills'), 0, found);
  scan(path.join(CLAUDE_DIR, 'skills'), 2, found);
  const reported = state.lazer?.commands;
  let list: SkillInfo[];
  if (reported?.length) {
    // Claude's names win ("anthropic-skills:pdf"); the description comes from the file named after the last part
    list = reported
      .filter((name) => !name.startsWith('_') && !HIDE.has(name))
      .map((name) => ({ name, desc: found.get(name)?.desc ?? found.get(name.split(':').pop()!)?.desc }));
    // Claude only reports its list when Lazer's process starts (your first message after a restart), so a skill installed
    // since (e.g. ♾️ Redox after a retro) would be missing until then: add what's on disk that it didn't name
    const known = new Set(reported.map((n) => n.split(':').pop()!));
    for (const s of found.values()) if (!s.alias && !known.has(s.name)) list.push({ name: s.name, desc: s.desc });
  } else list = [...found.values()].filter((s) => !s.alias).map(({ name, desc }) => ({ name, desc }));
  // skills with a description first (yours), built-in commands after
  list.sort((a, b) => Number(!!b.desc) - Number(!!a.desc) || a.name.localeCompare(b.name));
  cache = { at: Date.now(), key, list };
  return list;
}

// ---- 🪬 Retrox's "/" menu: your skills never run in his chat (D-534), so a "/name" there is a pointer, not a command.
// The menu lists only skills that are files (built-in commands mean nothing to him); the message he gets carries what
// each named skill is, so he can point a ♾️ Redox profile at it instead of copying what it already documents.
const SKILL_BODY_MAX = 3000;

function fileSkills(): Map<string, SkillInfo> {
  const found = new Map<string, SkillInfo>();
  scan(path.join(CLAUDE_DIR, 'skills'), 2, found);
  return found;
}

/** his own output (♾️ Redox and its profiles) is left out: he reads those anyway, and pointing Redox at itself is circular (D-617) */
export const retroxSkills = (): SkillInfo[] =>
  [...fileSkills().values()]
    .filter((s) => !s.alias && !/^redox(-|$)/.test(s.name))
    .map(({ name, desc }) => ({ name, desc }))
    .sort((a, b) => a.name.localeCompare(b.name));

export function expandSkillMentions(text: string): string {
  const found = fileSkills();
  const names = [...new Set([...text.matchAll(/(^|\s)\/([\w:.-]+)/g)].map((m) => m[2]))];
  const blocks: string[] = [];
  for (const n of names.slice(0, 4)) {
    const s = found.get(n) ?? found.get(n.split(':').pop()!);
    if (!s?.file || /^redox(-|$)/.test(s.name)) continue;
    let body = '';
    try {
      body = fs.readFileSync(s.file, 'utf8').replace(/^---[\s\S]*?---\r?\n/, '').trim();
    } catch {
      /* unreadable → name + description only */
    }
    if (body.length > SKILL_BODY_MAX) body = `${body.slice(0, SKILL_BODY_MAX)}\n… (trimmed)`;
    blocks.push(`[/${n} = the user's skill "${s.name}": ${s.desc ?? '(no description)'}\nfile: ${s.file}\n${body}]`);
  }
  return blocks.length ? `${text}\n\n${CONTEXT_MARK} the /skills above: you can't run them; point Redox at them by name)\n${blocks.join('\n')}` : text;
}

/** what both expanders put between your words and the context: the chat bubble shows only what's before it */
export const CONTEXT_MARK = '(VS-Stagent context for';

