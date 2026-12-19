import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { removeDir, tempDir } from './helpers.ts';

const dataDir = (process.env.VS_STAGENT_DATA = tempDir('capped'));
after(() => removeDir(dataDir));
const { parseResets } = await import('../server/capped.ts');

// ⛽ the reset time in Claude's own words. "Now" = Thursday Dec 10 2026, 2:00pm
const now = new Date(2026, 11, 10, 14).getTime();
const cases: [string, Date | undefined][] = [
  ["You've hit your session limit · resets 3:45pm", new Date(2026, 11, 10, 15, 45)],
  ['resets 3pm', new Date(2026, 11, 10, 15)],
  ['resets 1pm', new Date(2026, 11, 11, 13)], // past → tomorrow
  ['resets at 15:30', new Date(2026, 11, 10, 15, 30)],
  ['weekly limit · resets Mon 12:00am', new Date(2026, 11, 14)],
  ['resets Dec 12, 3pm (Asia/Saigon)', new Date(2026, 11, 12, 15)],
  ['resets Jan 2, 9am', new Date(2027, 0, 2, 9)], // next year
  ['API Error: Rate limit reached', undefined],
  ['resets 99:99', undefined],
];
for (const [words, expected] of cases) test(words, () => assert.equal(parseResets(words, now), expected?.getTime()));
