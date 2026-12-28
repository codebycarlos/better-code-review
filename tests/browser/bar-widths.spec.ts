// The bar on classic Files changed, drawn by the real content scripts: the toggle, the arrows and the cells.
// Headless only. PRR_SHOTS names a folder for pictures.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const S = require('./harness.ts');
const { on, close } = require('./sticky-support.ts');

test.after(close);

const WIDTHS = [1100];
const ROWS = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, node_id: 'PRRC_' + (i + 1), author: 'me', mine: true, pending: true, body: 'Comment ' + (i + 1), ai: i === 0, thread: 'T' + (i + 1), resolved: false, path: 'src/app.ts', line: i + 1, old: false, outdated: false }));
const DATA = { PRRC_1: { status: 'improve' }, PRRC_2: { status: 'ready' }, PRRC_3: { status: 'improve' }, PRRC_4: { status: 'ready' } };
const FILES = Array.from({ length: 23 }, (_, i) => ({ path: 'src/file-' + (i + 1) + '.ts', state: i < 3 ? 'viewed' : 'unviewed' }));

const bar = (tab: any, options: { width: number; [more: string]: unknown }) => on('classic Files changed', tab, { rows: ROWS, data: DATA, files: FILES, ...options });

for (const width of WIDTHS) {
  test(width + 'px: the toggle, the arrows and the cells do what they say', { skip: S.skip, timeout: 60000 }, async () => {
    await bar(async (tab: any) => {
      const tracker = tab.locator('.prr-tracker'), button = (name: string | RegExp) => tracker.getByRole('button', { name });
      const next = button('Next pending comment');
      await next.hover();
      const tip = tracker.locator('.prr-tip', { hasText: 'Next pending comment' });
      await tip.waitFor({ state: 'visible' });
      const box = await tip.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, 'the tooltip is inside the window');
      await next.click();
      assert.equal(await tracker.locator('.prr-track-cell[aria-current]').count(), 1);
      // a cell shows its comment inside the window
      await tracker.locator('.prr-track-cell').first().hover();
      const card = await tracker.locator('.prr-track-card').boundingBox();
      assert.ok(card.x >= 0 && card.x + card.width <= width, 'the preview is inside the window');
      assert.match(await tracker.locator('.prr-track-pop').innerText(), /Comment 1\b/);
      await tab.keyboard.press('Escape');
      await tracker.getByRole('radio', { name: /^Files, 3 of 23 viewed/ }).click();
      assert.equal(await tracker.getByRole('radio', { name: /^Files, 3 of 23 viewed/ }).isChecked(), true);
      assert.equal(await button('Next unviewed file').count(), 1);
      assert.equal(await button('Next pending comment').count(), 0);
      await tracker.getByRole('radio', { name: /^Pending comments, 2 of 20 ready/ }).click();
      assert.equal(await next.count(), 1);
      assert.doesNotMatch(await tracker.innerText(), /need work|first comment/i);
    }, { width, scheme: 'light' });
  });
}
