// Throwaway check for 🦊 Face on tab (D-187) against a FAKE ~/.claude (CLAUDE_CONFIG_DIR). Never touches real transcripts.
//   CLAUDE_CONFIG_DIR=<scratch>/fake-claude npx tsx scripts/tabface-test.ts
import fs from 'node:fs';
import path from 'node:path';

const dir = process.env.CLAUDE_CONFIG_DIR;
if (!dir || dir.includes('.claude')) throw new Error('set CLAUDE_CONFIG_DIR to a scratch folder');
const { PROJECTS_DIR } = await import('../server/paths.ts');
const { scanTranscripts } = await import('../server/transcripts.ts');
const { addTabFace } = await import('../server/tabface.ts');

const id = '11111111-2222-3333-4444-555555555555';
const file = path.join(PROJECTS_DIR, 'd--demo', `${id}.jsonl`);
fs.mkdirSync(path.dirname(file), { recursive: true });
const t = new Date().toISOString();
fs.writeFileSync(
  file,
  [
    { type: 'user', entrypoint: 'claude-vscode', cwd: 'd:\\demo', timestamp: t, origin: { kind: 'human' }, message: { role: 'user', content: 'hi' } },
    { type: 'ai-title', aiTitle: 'Fix the login bug', sessionId: id },
  ].map((l) => JSON.stringify(l)).join('\n') + '\n',
);
const fox = { id, folder: 'demo', animal: { emoji: '🦊', name: 'Fox', color: '' } } as any;
const check = (label: string, ok: boolean) => console.log(`${ok ? '✓' : '✗'} ${label}`);

let info = (await scanTranscripts()).find((x) => x.sessionId === id)!;
check('reads the ai title', info.title === 'Fix the login bug');
const r1 = addTabFace(fox, file, info.title);
info = (await scanTranscripts()).find((x) => x.sessionId === id)!;
check(`writes "🦊 Fix the login bug" (${info.title})`, r1.ok && info.title === '🦊 Fix the login bug');
const last = JSON.parse(fs.readFileSync(file, 'utf8').trim().split('\n').at(-1)!);
check('same line shape as VSCode', last.type === 'custom-title' && last.sessionId === id && last.customTitle === '🦊 Fix the login bug');
// you rename in VSCode → your name, then the face again
fs.appendFileSync(file, JSON.stringify({ type: 'custom-title', sessionId: id, customTitle: 'My own name' }) + '\n');
info = (await scanTranscripts()).find((x) => x.sessionId === id)!;
check('your VSCode rename wins', info.title === 'My own name');
addTabFace(fox, file, info.title);
info = (await scanTranscripts()).find((x) => x.sessionId === id)!;
check(`face goes on your name (${info.title})`, info.title === '🦊 My own name');
// another animal's face gets swapped, not stacked
const frog = { ...fox, animal: { emoji: '🐸', name: 'Frog', color: '' } };
addTabFace(frog, file, info.title);
info = (await scanTranscripts()).find((x) => x.sessionId === id)!;
check(`old face swapped (${info.title})`, info.title === '🐸 My own name');
// refuses paths outside the projects folder
check('refuses a path outside projects', !addTabFace(fox, path.join(dir, 'evil.jsonl'), 'x').ok);
// no title yet: the last prompt is used, WITHOUT VSCode's <ide_opened_file> / <ide_selection> parts
const id2 = '66666666-2222-3333-4444-555555555555';
const file2 = path.join(PROJECTS_DIR, 'd--demo', `${id2}.jsonl`);
fs.writeFileSync(
  file2,
  JSON.stringify({ type: 'user', entrypoint: 'claude-vscode', cwd: 'd:\demo', timestamp: t, origin: { kind: 'human' }, message: { role: 'user', content: [
    { type: 'text', text: '<ide_opened_file>The user opened the file d:\demo\package.json in the IDE.</ide_opened_file>' },
    { type: 'text', text: 'this project is mostly finished' },
  ] } }) + '\n',
);
const info2 = (await scanTranscripts()).find((x) => x.sessionId === id2)!;
check(`last prompt is clean (${info2.lastPrompt})`, info2.lastPrompt === 'this project is mostly finished');
addTabFace({ ...fox, id: id2, lastPrompt: info2.lastPrompt }, file2, info2.title);
const t2 = (await scanTranscripts()).find((x) => x.sessionId === id2)!.title;
check(`face on the clean prompt (${t2})`, t2 === '🦊 this project is mostly finished');
check('a stray tag in the name is dropped too', addTabFace({ ...fox, id: id2 }, file2, '<ide_selection>x</ide_selection> Real name').name === '🦊 Real name');
