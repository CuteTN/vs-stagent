import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openBrowser, skipPages, type Browser } from './browser.ts';
import { QUIET_STATE, TestServer, until } from './helpers.ts';

// The built page in a hidden Edge: every page opens without an error, and the basics work by click.
const server = new TestServer({ ...QUIET_STATE, recovered: { at: Date.now(), backupAt: Date.now() - 3600_000, brokenFile: 'c:\\x\\state-broken.json' } });
let page: Browser;

const open = async (route: string) => {
  await page.send('Page.navigate', { url: server.url + route });
  await until(`${route} loads`, () => page.run(`location.pathname === ${JSON.stringify(route)} && document.readyState === 'complete' && !!document.querySelector('main')`).catch(() => false));
};

before(async () => {
  if (skipPages) return;
  await server.start();
  page = await openBrowser(path.join(server.dir, 'edge'));
});
after(async () => {
  await page?.close();
  await server.cleanUp();
});

test('a damaged data file is told once: [Got it] closes the notice', { skip: skipPages }, async () => {
  await open('/queue');
  await page.shows('Your data file was damaged');
  await page.click('Got it');
  await page.hides('Your data file was damaged');
});

test('Back shows a live page again', { skip: skipPages }, async () => {
  await open('/stats');
  await page.run('history.back()');
  await until('the Queue is back', () => page.run(`location.pathname === '/queue' && document.readyState === 'complete'`).catch(() => false));
  await server.post('/api/task/create', { title: 'Seen after Back' });
  await page.shows('Seen after Back');
});

test('a new task shows up by itself', { skip: skipPages }, async () => {
  await server.post('/api/task/create', { title: 'Buy a birthday card' });
  await page.shows('Buy a birthday card');
});

// D-1115: more pages than the 6 connections a browser allows per address
for (const route of ['/queue', '/quorum', '/calendar', '/lazer', '/retrox', '/stats', '/settings', '/guide', '/quizzes', '/redox'])
  test(`${route} opens without an error`, { skip: skipPages }, async () => {
    page.errors.length = 0;
    const from = Date.now();
    await open(route);
    assert.ok(Date.now() - from < 10_000, `took ${Date.now() - from} ms`); // pages left behind must give their live line back
    await until('something to read', () => page.run(`document.querySelector('main').innerText.trim().length > 20`));
    assert.deepEqual(page.errors, []);
  });
