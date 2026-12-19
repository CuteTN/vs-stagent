import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { removeDir, tempDir } from './helpers.ts';

const dataDir = (process.env.VS_STAGENT_DATA = tempDir('chat'));
after(() => removeDir(dataDir));
const { attachLines, cleanAnswers, homeOf, questionsOf, saveUploads, splitAttachments, uploadPath } = await import('../server/chatKit.ts');

const base64 = (text: string) => Buffer.from(text).toString('base64');

test('📎 a picture goes into the message, any other file only into uploads/', () => {
  const saved = saveUploads('lazer', [
    { name: 'shot.png', type: 'image/png', data: base64('png') },
    { name: '..\\..\\evil.txt', type: 'text/plain', data: base64('hi') },
  ]);
  assert.ok(saved.ok);
  assert.equal(saved.images.length, 1);
  assert.equal(saved.rel.length, 2);
  for (const rel of saved.rel) {
    const file = path.resolve(homeOf('lazer'), rel);
    assert.equal(path.dirname(file), path.join(homeOf('lazer'), 'uploads'));
    assert.ok(fs.existsSync(file) && uploadPath('lazer', rel));
  }
  // the chat history gets its files back out of the message
  assert.deepEqual(splitAttachments('Look at this' + attachLines(saved.rel)), { text: 'Look at this', files: saved.rel });
});

test('📎 only files inside uploads/ are served', () => {
  for (const rel of ['uploads/../CLAUDE.md', '../state.json', 'c:/windows/win.ini', 'uploads', '']) assert.equal(uploadPath('lazer', rel), undefined, rel);
});

test('❓ every question needs an answer', () => {
  const questions = questionsOf({ questions: [{ question: 'Fruit?', options: [{ label: 'Apple' }, { label: 'Banana' }] }, { question: 'Why?', options: [{ label: 'Taste' }, { label: 'Colour' }] }] })!;
  assert.equal(questions.length, 2);
  assert.deepEqual(cleanAnswers(questions, { 'Fruit?': 'Banana', 'Why?': 'my own words' }), { 'Fruit?': 'Banana', 'Why?': 'my own words' });
  assert.equal(cleanAnswers(questions, { 'Fruit?': 'Banana' }), undefined);
});
