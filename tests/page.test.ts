import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { standInSession } from './claudeStandIn.ts';
import { openBrowser, skipPages, type Browser } from './browser.ts';
import { QUIET_STATE, TestServer, until } from './helpers.ts';

// The built page in a hidden Edge: every page opens without an error, and the basics work by click.
const server = new TestServer({ ...QUIET_STATE, recovered: { at: Date.now(), backupAt: Date.now() - 3600_000, brokenFile: 'c:\\x\\state-broken.json' } });
let page: Browser;
let fox: Awaited<ReturnType<typeof standInSession>> | undefined;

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
  await fox?.close();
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

test('⚖️ Quorum: hold the middle button and drag, it moves in all four directions', { skip: skipPages }, async () => {
  await open('/quorum');
  await until('the drawing', () => page.run(`!!document.querySelector('.quorum-canvas')`));
  await page.run(`(() => { const canvas = document.querySelector('.quorum-canvas'), box = canvas.parentElement; canvas.style.minWidth = canvas.style.minHeight = '4000px'; box.scrollTo(500, 500); })()`);
  const at = () => page.run(`(() => { const box = document.querySelector('.quorum-scroll'); return [box.scrollLeft, box.scrollTop]; })()`);
  const box = await page.run(`(() => { const { left, top } = document.querySelector('.quorum-scroll').getBoundingClientRect(); return [left, top]; })()`);
  const mouse = (type: string, x: number, y: number, button = 'middle') => page.send('Input.dispatchMouseEvent', { type, x: box[0] + x, y: box[1] + y, button, buttons: type === 'mouseReleased' ? 0 : button === 'middle' ? 4 : 1, clickCount: 1 });
  await mouse('mousePressed', 300, 200);
  await mouse('mouseMoved', 200, 150);
  assert.deepEqual(await at(), [600, 550]); // your hand goes left and up, the drawing with it
  await mouse('mouseMoved', 340, 260);
  assert.deepEqual(await at(), [460, 440]);
  await mouse('mouseReleased', 340, 260);
  await mouse('mouseMoved', 100, 100, 'none');
  assert.deepEqual(await at(), [460, 440]); // let go: it stays
  await mouse('mousePressed', 300, 200, 'left');
  await mouse('mouseMoved', 200, 150, 'left');
  await mouse('mouseReleased', 200, 150, 'left');
  assert.deepEqual(await at(), [460, 440]);
});

test('⏰ [Send later] on a card: the message waits there, then [Send now]', { skip: skipPages }, async () => {
  const id = 'aaaaaaaa-0000-4000-8000-000000000001';
  fox = await standInSession(server, id, 'Paint the shed', ['Which colour?']);
  await open('/queue');
  await page.shows('Paint the shed');
  const card = `[...document.querySelectorAll('.card, .item, li, article')].filter((el) => el.innerText.includes('Paint the shed')).at(-1)`;
  await page.run(`${card}.click()`);
  await page.run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }))`);
  await until('the message box', () => page.run(`!!document.querySelector('textarea')`));
  await page.run(`(() => {
    const box = document.querySelector('textarea');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, 'Go on with the roof');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await until('[⏰ Send later]', () => page.click('Send later').then(() => page.run(`!!document.querySelector('.msg-later')`)));
  await page.shows('When the limit resets');
  await page.run(`document.querySelector('.msg-later').scrollIntoView({ block: 'center' })`);
  if (process.env.SHOTS) await page.screenshot(path.join(process.env.SHOTS, 'pc-later-pick.png'));
  await page.click('Send at', '.msg-later');
  await page.shows('Go on with the roof”');
  if (process.env.SHOTS) await page.screenshot(path.join(process.env.SHOTS, 'pc-later.png'));
  await page.click('Send now');
  await until('it arrives', () => fox!.inbox()[0]?.startsWith('Go on with the roof'));
  await page.hides('Go on with the roof”');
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
