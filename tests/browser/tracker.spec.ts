// The progress tracker (extension/ui/tracker.ts) on a bare page.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const { skip } = H;
const SCRIPTS = skip ? [] : ['kit', 'styles', 'tracker'].map((name) => fs.readFileSync(path.join(H.EXT, 'ui', name + '.js'), 'utf8'));
let browser: import('playwright').Browser;
after(async () => { await browser?.close(); });

type Page = import('playwright').Page;
const comments = (n: number, marked: (string | null)[] = []) => Array.from({ length: n }, (_, i) => ({ author: 'you', when: 'now', text: 'Comment number ' + (i + 1), path: 'src/a.ts', line: i + 1, status: marked[i] || null }));
const files = (states: string[]) => states.map((state, i) => ({ path: 'src/file-' + (i + 1) + '.ts', state }));
const DATA = { mode: 'comments', files: { items: files(['viewed', 'unviewed', 'viewed', 'changed']), at: 1 }, comments: { set: 'pending', items: comments(20, ['improve', 'ready']), at: 2 } };

async function draw(data: object) {
  browser ??= await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  await page.setContent('<body style="padding: 100px 200px"></body>');
  for (const content of SCRIPTS) await page.addScriptTag({ content });
  await page.evaluate((given: any) => {
    document.head.appendChild(document.createElement('style')).textContent = PRRUI.styles;
    const w = window as any;
    w.asked = [];
    w.made = PRRUI.tracker.build(given, { go: (i, how) => w.asked.push(['go', i, how.mode, how.from, how.wrapped]), mode: (mode) => w.asked.push(['mode', mode]) });
    document.body.append(w.made.root);
  }, data);
  return page;
}
const asked = (page: Page) => page.evaluate(() => (window as any).asked);
const update = (page: Page, data: object) => page.evaluate((given) => (window as any).made.update(given), data);
const cell = (page: Page, i: number) => page.locator('.prr-track-cell').nth(i);

test('hovering a cell shows its state and words, and pressing it goes there', { skip }, async () => {
  const page = await draw(DATA);
  assert.equal(await page.locator('.prr-track-label').innerText(), 'comments ready');
  assert.equal(await cell(page, 0).getAttribute('aria-label'), 'Comment 1 of 20, needs work, a.ts, line 1');
  await cell(page, 0).hover();
  const card = page.locator('.prr-track-pop');
  await card.waitFor();
  assert.match(await card.innerText(), /Comment 1 of 20 needs work[\s\S]*Comment number 1[\s\S]*a\.ts, line 1/);
  // the pointer can cross to the preview, and Escape puts it away
  await card.getByRole('button', { name: 'Go to comment' }).hover();
  await page.waitForTimeout(500);
  assert.equal(await card.isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await card.isVisible(), false);
  await cell(page, 1).click();
  assert.deepEqual(await asked(page), [['go', 1, 'comments', 'cell', false]]);
  await page.close();
});

test('the cells are one tab stop, the arrow keys move along them, and an update keeps the focus', { skip }, async () => {
  const page = await draw(DATA);
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  assert.equal(await cell(page, 3).evaluate((n) => n === document.activeElement), true);
  await page.locator('.prr-track-pop').waitFor();
  await update(page, { ...DATA, comments: { ...DATA.comments, items: comments(20, ['ready', 'ready']) } });
  assert.equal(await cell(page, 3).evaluate((n) => n === document.activeElement), true);
  assert.equal(await page.getByRole('button', { name: 'Comments, 2 of 20 ready' }).getAttribute('aria-pressed'), 'true');
  await page.close();
});

test('the arrows wrap through comments, and skip viewed files', { skip }, async () => {
  const page = await draw({ ...DATA, comments: { set: 'pending', items: comments(3), at: 2 } });
  await page.getByRole('button', { name: 'Next pending comment' }).click();
  await page.getByRole('button', { name: /^Files, 1 of 4|^Files, 2 of 4/ }).click();
  await update(page, { ...DATA, mode: 'files' });
  await page.getByRole('button', { name: 'Next unviewed file' }).click();
  assert.deepEqual(await asked(page), [['go', 0, 'comments', 'arrow', true], ['mode', 'files'], ['go', 3, 'files', 'arrow', false]]);
  await page.close();
});

test('what is not known is not drawn', { skip }, async () => {
  const page = await draw({ ...DATA, files: null });
  assert.equal(await page.locator('.prr-track-toggle').isVisible(), false);
  assert.equal(await page.locator('.prr-track-cell').count(), 20);
  await update(page, { mode: 'comments', files: null, comments: null });
  assert.equal(await page.locator('.prr-tracker').isVisible(), false);
  await update(page, { ...DATA, comments: { set: 'pending', items: [], at: -1 } });
  assert.equal(await page.locator('.prr-track-arrows').isVisible(), false);
  assert.equal(await page.locator('.prr-track-label').innerText(), 'no comments');
  await page.close();
});

test('at the smallest size the count stands over the cells, and the toggle keeps its names', { skip }, async () => {
  const page = await draw({ ...DATA, size: 'bare' });
  assert.equal(await page.locator('.prr-track-label').innerText(), '1/20');
  assert.equal(await page.locator('.prr-track-mode > span').first().isVisible(), false);
  for (const name of ['Files, 2 of 4 viewed', 'Comments, 1 of 20 ready']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    assert.ok(box!.width >= 24 && box!.height >= 24, name);
  }
  await page.close();
});

test('hundreds of comments share at most 24 cells, which are kept, and an update reads no layout', { skip }, async () => {
  const page = await draw({ ...DATA, comments: { set: 'pending', items: comments(400), at: 0 } });
  assert.ok(await page.locator('.prr-track-cell').count() <= 24);
  const reads = await page.evaluate((given: any) => {
    const w = window as any, first = document.querySelector('.prr-track-cell');
    let n = 0;
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { n += 1; return real.call(this); };
    for (let at = 0; at < 50; at += 1) w.made.update({ ...given, comments: { ...given.comments, at } });
    Element.prototype.getBoundingClientRect = real;
    return { n, kept: first === document.querySelector('.prr-track-cell') };
  }, { ...DATA, comments: { set: 'pending', items: comments(400), at: 0 } });
  assert.deepEqual(reads, { n: 0, kept: true });
  await cell(page, 0).click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.deepEqual(await asked(page), [['go', 1, 'comments', 'cell', false]]);
  await page.close();
});
