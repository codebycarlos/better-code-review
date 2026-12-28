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
  assert.match(await card.innerText(), /Comment 1 of 20 needs work[\s\S]*Comment number 1[\s\S]*a\.ts, line\u00a01/);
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
  assert.equal(await page.getByRole('radio', { name: 'Comments, 2 of 20 ready' }).isChecked(), true);
  await page.close();
});

test('the arrows wrap through comments, and skip viewed files', { skip }, async () => {
  const page = await draw({ ...DATA, comments: { set: 'pending', items: comments(3), at: 2 } });
  await page.getByRole('button', { name: 'Next pending comment' }).click();
  // one radio group: the arrow keys switch, both ways, and the focus stays on the chosen one
  await page.getByRole('radio', { name: /^Pending comments, / }).focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.getByRole('radio', { name: /^Files, / }).isChecked(), true);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('radio', { name: /^Pending comments, / }).isChecked(), true);
  await update(page, { ...DATA, mode: 'files' });
  await page.getByRole('button', { name: 'Next unviewed file' }).click();
  assert.deepEqual(await asked(page), [['go', 0, 'comments', 'arrow', true], ['mode', 'files'], ['go', 3, 'files', 'arrow', false]]);
  await page.close();
});

test('the arrows skip addressed comments until none is left, but not one with a new reply', { skip }, async () => {
  const items = comments(5, ['open', 'addressed', 'resolved', 'addressed', 'open']);
  items[3] = { ...items[3]!, newReply: true } as any;
  const page = await draw({ ...DATA, comments: { set: 'address', items, at: 0 } });
  await page.getByRole('button', { name: 'Next conversation to address' }).click();
  await update(page, { ...DATA, comments: { set: 'address', items: comments(3, ['addressed', 'resolved', 'addressed']), at: 0 } });
  await page.getByRole('button', { name: 'Next conversation', exact: true }).click();
  assert.deepEqual(await asked(page), [['go', 3, 'comments', 'arrow', false], ['go', 1, 'comments', 'arrow', false]]);
  assert.deepEqual([await page.locator('.prr-track-cell.prr-track-done').count(), await page.locator('.prr-track-cell.prr-track-addressed').count()], [3, 2]);
  await page.close();
});
