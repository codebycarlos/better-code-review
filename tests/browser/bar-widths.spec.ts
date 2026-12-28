// The whole bar on classic Files changed, drawn by the real content scripts, at the widths of the approved design: one 52px row,
// its parts in order and apart, what gives way first, and the toggle, the cells and the arrows at every width.
// Headless only. PRR_SHOTS names a folder for pictures.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const S = require('./harness.ts');
const { on, close } = require('./sticky-support.ts');

test.after(close);

const WIDTHS = [1440, 1100, 834, 600, 503, 390];
const ROWS = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, node_id: 'PRRC_' + (i + 1), author: 'me', mine: true, pending: true, body: 'Comment ' + (i + 1), ai: i === 0, thread: 'T' + (i + 1), resolved: false, path: 'src/app.ts', line: i + 1, old: false, outdated: false }));
const DATA = { PRRC_1: { status: 'improve' }, PRRC_2: { status: 'ready' }, PRRC_3: { status: 'improve' }, PRRC_4: { status: 'ready' } };
const FILES = Array.from({ length: 23 }, (_, i) => ({ path: 'src/file-' + (i + 1) + '.ts', state: i < 3 ? 'viewed' : 'unviewed' }));

const bar = (tab: any, options: { width: number; [more: string]: unknown }) => on('classic Files changed', tab, { rows: ROWS, data: DATA, files: FILES, ...options });

// every part of the row that is drawn, left to right as the design has them
const measure = (tab: any) => tab.evaluate(() => {
  const inside = (host: string, part: string) => Array.from(document.querySelectorAll(host)).flatMap((h) => Array.from(h.shadowRoot!.querySelectorAll(part)));
  const theirs = Array.from(document.querySelectorAll('.pr-toolbar .diffbar > .flex-auto > .d-flex summary')).filter((n) => n.checkVisibility({ visibilityProperty: true }) && !n.closest('[popover]'));
  const parts: [string, Element[]][] = [
    ['view', [...theirs, ...inside('.prr-view-gear', 'button[aria-haspopup]')]], ['cells', inside('.prr-tracker-host', '.prr-track')],
    ['toggle', inside('.prr-tracker-host', '.prr-track-toggle')], ['arrow', inside('.prr-tracker-host', '.prr-track-arrows button')],
    ['ours', inside('.prr-page-actions', 'button[aria-haspopup]')], ['review', [document.querySelector('.js-reviews-toggle')!]]
  ];
  const top = document.querySelector('.pr-toolbar')!.getBoundingClientRect();
  return {
    top: top.top, height: top.height, steps: document.documentElement.getAttribute('data-prr-bar')!.split(' ').filter(Boolean),
    wide: document.documentElement.scrollWidth, review: (document.querySelector('.js-review-changes') as HTMLElement).innerText.replace(/\s+/g, ' ').trim(),
    parts: parts.flatMap(([name, nodes]) => nodes.map((n) => { const b = n.getBoundingClientRect(); return { name, label: n.getAttribute('aria-label') || n.textContent!.trim(), text: n.textContent!.trim(), left: b.left, right: b.right, top: b.top, bottom: b.bottom }; })).filter((b) => b.right > b.left)
  };
});

for (const scheme of ['light', 'dark']) for (const mode of ['comments', 'files']) {
  test('one 52px row at every width, in order, nothing touching: ' + mode + ', ' + scheme, { skip: S.skip, timeout: 120000 }, async () => {
    const wrong: string[] = [];
    for (const width of WIDTHS) {
      await bar(async (tab: any) => {
        if (mode === 'files') { await tab.getByRole('button', { name: /^Files, 3 of 23 viewed/ }).click(); await tab.waitForTimeout(200); }
        if (process.env.PRR_SHOTS) await tab.locator('.pr-toolbar').screenshot({ path: path.join(process.env.PRR_SHOTS, ['bar', mode, scheme, width].join('-') + '.png') });
        const now = await measure(tab);
        const check = (ok: unknown, words: string) => { if (!ok) wrong.push(width + 'px: ' + words + ' [' + now.steps.join(' ') + ']'); };
        const names = now.parts.map((p: any) => p.name).filter((n: string, i: number, all: string[]) => n !== all[i - 1]);
        check(now.height === 52, 'the row is ' + now.height + 'px');
        check(now.wide <= width, 'the page scrolls sideways, ' + now.wide);
        check(names.join() === 'view,cells,toggle,arrow,ours,review', names.join());
        check(now.parts.filter((p: any) => p.name === 'arrow').length === 2 && now.parts.filter((p: any) => p.name === 'ours').length === 2, 'two arrows and two menus');
        now.parts.forEach((part: any, i: number) => {
          check(part.top >= now.top && part.bottom <= now.top + 52 && part.left >= 0 && part.right <= width, part.label + ' is out of the row');
          const gap = i ? part.left - now.parts[i - 1].right : 9;
          check(gap >= 4, now.parts[i - 1]?.label + ' and ' + part.label + ' are ' + gap + 'px apart');
        });
      }, { width, scheme });
    }
    assert.deepEqual(wrong, []);
  });
}

const MANY = Array.from({ length: 120 }, (_, i) => ({ ...ROWS[0], id: i + 1, node_id: 'PRRC_' + (i + 1), thread: 'T' + (i + 1), author: 'kim', mine: false, pending: false, ai: false, resolved: i < 100 }));
const LONG = Array.from({ length: 300 }, (_, i) => ({ path: 'src/file-' + (i + 1) + '.ts', state: i < 150 ? 'viewed' : 'unviewed' }));

test('your own pull request with hundreds of files and comments still fits at 390px, on either side of the toggle', { skip: S.skip, timeout: 60000 }, async () => {
  await bar(async (tab: any) => {
    for (const side of [/^Comments, 100 of 120 addressed/, /^Files, 150 of 300 viewed/]) {
      await tab.getByRole('button', { name: side }).click();
      await tab.waitForTimeout(200);
      const now = await measure(tab);
      assert.deepEqual([now.height, now.wide], [52, 390], now.steps.join(' '));
      assert.ok(now.parts.every((p: any, i: number) => !i || p.left - now.parts[i - 1].right >= 4), JSON.stringify(now.parts));
    }
  }, { width: 390, author: 'me', rows: MANY, data: {}, files: LONG });
});

test('narrowed and widened again: the view controls go first, then Review tools is an icon, and it all comes back', { skip: S.skip, timeout: 60000 }, async () => {
  await bar(async (tab: any) => {
    const seen = async (width: number) => {
      await tab.setViewportSize({ width, height: 800 });
      await tab.waitForTimeout(250);
      const now = await measure(tab), ours = now.parts.filter((p: any) => p.name === 'ours');
      assert.equal(now.height, 52, width + 'px');
      assert.deepEqual(ours.map((p: any) => p.label), ['Copy prompt', 'Review tools'], width + 'px: both keep their names');
      assert.equal(ours[0].text.replace('Copy prompt', ''), '', 'Copy prompt is never in words');
      return { gear: now.parts[0].label === 'View options', icon: ours[1].text !== 'Review tools', review: now.review.replace(/ ?\d+.*$/, ''), steps: now.steps.join(' ') };
    };
    const down = [];
    for (const width of WIDTHS) down.push(await seen(width));
    down.forEach((now, i) => assert.ok(!now.icon || now.gear, WIDTHS[i] + 'px: Review tools shrank before the view controls went'));
    assert.deepEqual([down[0]!.gear, down[0]!.icon], [false, false], 'everything in full at 1440');
    assert.deepEqual(down.slice(3).map((now) => [now.gear, now.icon]), [[true, true], [true, true], [true, true]]);
    assert.deepEqual(down.map((now) => now.review), ['Review changes', 'Review changes', 'Review changes', 'Review changes', 'Review', 'Review']);
    const up = [];
    for (const width of [...WIDTHS].reverse()) up.unshift(await seen(width));
    assert.deepEqual(up, down, 'the same width is the same bar');
  }, { width: 1440, scheme: 'light' });
});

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
      await button(/^Files, 3 of 23 viewed/).click();
      assert.equal(await button(/^Files, 3 of 23 viewed/).getAttribute('aria-pressed'), 'true');
      assert.equal(await button('Next unviewed file').count(), 1);
      assert.equal(await button('Next pending comment').count(), 0);
      await button(/^Comments, 2 of 20 ready/).click();
      assert.equal(await next.count(), 1);
      assert.doesNotMatch(await tracker.innerText(), /need work|first comment/i);
    }, { width, scheme: 'light' });
  });
}

test('while the comments are read the tracker holds its place and says Loading comments, with no count to press', { skip: S.skip, timeout: 60000 }, async () => {
  await bar(async (tab: any) => {
    const tracker = tab.locator('.prr-tracker');
    await tracker.waitFor();
    assert.equal(await tracker.locator('.prr-track-label').innerText(), 'Loading comments');
    assert.deepEqual([await tracker.locator('.prr-track-cell').count(), await tracker.getByRole('button').count()], [0, 0]);
    assert.equal(await tab.locator('.prr-loading').count(), 0, 'it is said once');
    await tab.evaluate(() => (window as any).release());
    await tracker.getByRole('button', { name: /^Comments, 2 of 20 ready/ }).waitFor();
    assert.equal((await measure(tab)).height, 52);
  }, { width: 1440, slow: true });
});
