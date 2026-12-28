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

test('the arrows skip addressed comments until none is left, but not one with a new reply', { skip }, async () => {
  const items = comments(5, ['open', 'addressed', 'resolved', 'addressed', 'open']);
  items[3] = { ...items[3]!, newReply: true } as any;
  const page = await draw({ ...DATA, comments: { set: 'address', items, at: 0 } });
  await page.getByRole('button', { name: 'Next comment to address' }).click();
  await update(page, { ...DATA, comments: { set: 'address', items: comments(3, ['addressed', 'resolved', 'addressed']), at: 0 } });
  await page.getByRole('button', { name: 'Next comment', exact: true }).click();
  assert.deepEqual(await asked(page), [['go', 3, 'comments', 'arrow', false], ['go', 1, 'comments', 'arrow', false]]);
  assert.deepEqual([await page.locator('.prr-track-cell.prr-track-done').count(), await page.locator('.prr-track-cell.prr-track-addressed').count()], [3, 2]);
  await page.close();
});

test('conversations to look at are a plain count', { skip }, async () => {
  const page = await draw({ ...DATA, comments: { set: 'look', items: comments(2, ['open', 'open']), at: -1 } });
  assert.equal(await page.getByRole('button', { name: 'Conversations, 2 to look at', exact: true }).innerText(), '2');
  await page.close();
});

test('the preview of a file has the size of its change and its comments, and a comment has its age', { skip }, async () => {
  const page = await draw({ ...DATA, mode: 'files', files: { items: [{ path: 'src/a.ts', state: 'unviewed', additions: 48, deletions: 17, comments: 2 }, { path: 'src/b.ts', state: 'viewed' }], at: -1 } });
  const card = page.locator('.prr-track-card');
  await cell(page, 0).hover();
  await card.waitFor();
  assert.match(await card.innerText(), /src\/a\.ts\s*\+48\s*\u221217[\s\S]*Not viewed\s*2 comments/);
  assert.deepEqual(await page.locator('.prr-track-squares > span').evaluateAll((all) => all.map((n) => (n as HTMLElement).dataset.kind)), ['done', 'done', 'done', 'gone', 'none']);
  await cell(page, 1).hover();
  await page.locator('.prr-track-card', { hasText: 'src/b.ts' }).waitFor();
  assert.doesNotMatch(await card.innerText(), /[+\u2212]|comment/);
  await update(page, { ...DATA, comments: { set: 'pending', items: [{ text: 'Words', created: new Date(Date.now() - 2 * 3600e3 - 5000).toISOString() }], at: -1 } });
  await cell(page, 0).hover();
  await page.locator('.prr-track-card', { hasText: '2 hours ago' }).waitFor();
  await page.close();
});

test('what is not known is not drawn', { skip }, async () => {
  const page = await draw({ ...DATA, files: null });
  // the count of the side that is known stays
  assert.deepEqual(await page.locator('.prr-track-mode').evaluateAll((all) => all.filter((n) => (n as HTMLElement).offsetWidth).map((n) => n.getAttribute('aria-label'))), ['Comments, 1 of 20 ready']);
  assert.equal(await page.locator('.prr-track-cell').count(), 20);
  await update(page, { mode: 'comments', files: null, comments: null });
  assert.equal(await page.locator('.prr-tracker').isVisible(), false);
  await update(page, { ...DATA, comments: { set: 'pending', items: [], at: -1 } });
  assert.equal(await page.locator('.prr-track-arrows').isVisible(), false);
  assert.equal(await page.locator('.prr-track-label').innerText(), 'no pending comments');
  assert.equal(await page.getByRole('button', { name: 'Comments, 0 of 0 ready' }).isVisible(), true);
  await page.close();
});

test('at the smallest size the count stands over the cells, and the toggle keeps its names', { skip }, async () => {
  const page = await draw({ ...DATA, size: 'bare' });
  assert.equal(await page.locator('.prr-track-label').innerText(), '1/20');
  assert.equal(await page.locator('.prr-track-mode > span').first().isVisible(), false);
  for (const name of ['Files, 2 of 4 viewed', 'Comments, 1 of 20 ready']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    assert.ok(box!.width >= 24 && box!.height >= 24, name);
    await page.getByRole('button', { name }).hover();
    assert.equal(await page.locator('.prr-tip', { hasText: name }).isVisible(), true, 'an icon alone says what it is: ' + name);
  }
  // conversations to look at have no done count, as in the toggle
  await update(page, { ...DATA, size: 'bare', comments: { set: 'look', items: comments(2), at: 0 } });
  assert.equal(await page.locator('.prr-track-label').innerText(), '2');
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

test('in a narrow window the name stays under the progress bar while the preview stays in the window', { skip }, async () => {
  for (const [mode, side] of [['comments', { comments: { set: 'pending', items: comments(80), at: 0 } }], ['files', { files: { items: files(Array(300).fill('unviewed')), at: 0 } }]] as const) {
    const page = await draw({ ...DATA, mode, ...side });
    await page.setViewportSize({ width: 390, height: 700 });
    for (const padding of ['100px 0 0 0', '100px 0 0 180px']) {
      await page.evaluate((space: string) => { document.body.style.cssText = 'margin: 0; padding: ' + space; }, padding);
      for (const at of ['first', 'last'] as const) {
        await page.mouse.move(0, 0);
        await page.locator('.prr-track-pop').waitFor({ state: 'hidden' });
        await page.locator('.prr-track-cell')[at]().hover();
        await page.locator('.prr-track-pop').waitFor();
        await page.waitForTimeout(100);
        const seen = await page.evaluate(() => {
          const box = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { left: r.left, right: r.right, middle: (r.left + r.right) / 2 }; };
          return { tip: box('.prr-track-tip'), pop: box('.prr-track-pop'), bar: box('.prr-track-cells') };
        });
        assert.ok(seen.pop.left >= 7.5 && seen.pop.right <= 382.5, 'the preview is in the window');
        assert.ok(seen.tip.left >= seen.pop.left - 0.5 && seen.tip.right <= seen.pop.right + 0.5, 'the name is on the preview');
        const reach = [seen.pop.left + (seen.tip.right - seen.tip.left) / 2, seen.pop.right - (seen.tip.right - seen.tip.left) / 2];
        assert.ok(Math.abs(seen.tip.middle - Math.max(reach[0]!, Math.min(seen.bar.middle, reach[1]!))) <= 1.5, mode + ' ' + at + ' ' + JSON.stringify(seen));
      }
    }
    await page.close();
  }
});
