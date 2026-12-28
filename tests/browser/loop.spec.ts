// The one redraw loop (lib/loop.js), the layout check (content/anchors/layout.js) and the self-check stamp (content/selfcheck.js).
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');
const index = require('./fixture-index.ts');

const LOOP = fs.readFileSync(path.join(H.EXT, 'lib', 'loop.js'), 'utf8');
const OWN = '[class^="prr-"], [class*=" prr-"], [id^="prr-"], [data-prr-checks], [data-prr-check-note], [data-prr-chip]';
const fixture = (name: string) => fs.readFileSync(path.join(index.FIXTURES, name), 'utf8');

let ctx: any = null;
before(async () => { if (!H.skip) ctx = await H.launch(); });
after(async () => { if (ctx) await ctx.close(); });

async function alone(layout: any) {
  const page = await ctx.newPage();
  await page.setContent('<!doctype html><html><body><main id="github"></main></body></html>');
  await page.evaluate(([source, kind]: any) => {
    const html = document.documentElement;
    (window as any).ran = { first: 0, second: 0, third: 0 };
    (window as any).kind = kind;
    (self as any).PRR = {
      config: { graceMs: 0, debounceMs: 20 } as any, flag: { on: true }, gate: { closed: false, layout: 'none', state: '', detail: '' },
      anchors: { layout: { kind: () => (window as any).kind, left: () => 0 } } as any,
      setState(state: any, detail: any) { html.dataset.prrState = state; html.dataset.prrDetail = detail || ''; },
      wake() {}
    };
    self.PRR.isOff = () => (self.PRR.flag.on !== true ? true : self.PRR.gate.closed);
    new Function(source)();
    const count = (name: string) => () => { if (!self.PRR.isOff()) (window as any).ran[name] += 1; };
    self.PRR.loop.register('rows', count('third'));
    self.PRR.loop.register('checks', () => { (window as any).ran.second += 1; throw new Error('the checks pass broke'); });
    self.PRR.loop.register('addressed', count('first'));
    self.PRR.loop.start();
  }, [LOOP, layout]);
  await page.waitForTimeout(100);
  return page;
}
const ran = (page: import('playwright').Page) => page.evaluate(() => ({ ...(window as any).ran, state: document.documentElement.dataset.prrState, detail: document.documentElement.dataset.prrDetail, layout: document.documentElement.dataset.prrLayout }));

test('the unknown layout closes the gate: every pass cleans up, what is left is removed and the state says why', { skip: H.skip }, async () => {
  for (const [layout, state] of [['unknown', 'unknown-layout']]) {
    const page = await alone('react');
    try {
      await page.evaluate((kind: string) => {
        const left = document.createElement('div');
        left.className = 'prr-notice';
        document.body.appendChild(left);
        (window as any).kind = kind;
        self.PRR.loop.schedule();
      }, layout);
      await page.waitForTimeout(150);
      const s = await ran(page);
      assert.deepEqual([s.first, s.third, s.layout], [1, 1, layout], 'no pass drew after the gate closed');
      assert.equal(await page.evaluate(() => document.querySelectorAll('.prr-notice').length), 0);
      assert.equal(await page.evaluate(() => self.PRR.gate.state), state);
    } finally { await page.close(); }
  }
});

const state = (page: import('playwright').Page) => page.evaluate((own: any) => {
  const d = document.documentElement.dataset;
  return { layout: d.prrLayout, state: d.prrState, detail: d.prrDetail, selfcheck: d.prrSelfcheck ? JSON.parse(d.prrSelfcheck) : null, own: document.querySelectorAll(own).length };
}, OWN);
const routeOf = (file: string) => index.rows().find((row: any) => row.file === file).url;
const show = (file: string, url?: string) => H.open(ctx, 'https://github.com' + (url || routeOf(file)), fixture(file));

test('the react layout: the new Files changed pages are read as react and the passes draw', { skip: H.skip }, async () => {
  for (const file of ['react-files.html', 'react-menu-files.html', 'react-pending-real.html', 'react-inline-reply.html']) {
    const page = await show(file);
    try {
      const s = await state(page);
      assert.deepEqual([s.layout, s.selfcheck.layout], ['react', 'react'], file);
      assert.ok(!/-layout$/.test(s.state!), file + ' ' + s.state);
    } finally { await page.close(); }
  }
});

test('the classic layout: the Conversation and Checks pages are read as classic and the passes draw', { skip: H.skip }, async () => {
  for (const file of ['classic-menu-conversation.html', 'checks-page.html']) {
    const page = await show(file);
    try {
      const s = await state(page);
      assert.deepEqual([s.layout, s.selfcheck.layout], ['classic', 'classic'], file);
      assert.ok(!/-layout$/.test(s.state!), file + ' ' + s.state);
      if (file === 'classic-menu-conversation.html') assert.ok(s.own > 0, file + ': something was drawn');
    } finally { await page.close(); }
  }
});

test('the preview layout (Conversation is named Overview) is drawn on like any other', { skip: H.skip }, async () => {
  // one pending comment, so there is something to put on the bar
  const comment = '<div data-testid="review-thread-1"><div id="r1" data-marker-navigation-comment-id="PRRC_1" class="ReviewThreadContainer__a"><div data-testid="comment-header" class="ActivityHeaderContainer__a"><a data-testid="avatar-link">ada</a><span data-testid="pending-badge">Pending</span></div><div class="BodyHTMLContainer__a"><div><div class="markdown-body"><p>A point</p></div></div></div></div></div>';
  const page = await H.open(ctx, 'https://github.com' + routeOf('preview-conversation.html'), fixture('preview-conversation.html').replace('</body>', comment + '<style>[class*="StickyHeaderSlotBar"] { min-height: 48px; }</style></body>'));
  try {
    const first = await state(page);
    assert.equal(first.layout, 'preview');
    assert.notEqual(first.state, 'preview-layout');
    // ours are on GitHub's bar before anything scrolls, and stay one set, before its Submit review, when GitHub fills it
    const SLOT = '[class*="StickyHeaderSlotBar"]';
    await page.locator(SLOT + ' > .prr-page-actions').waitFor();
    await page.locator(SLOT).evaluate((bar: Element) => bar.insertAdjacentHTML('beforeend', '<div class="gh-filled"><button class="x-ReviewMenuButton">Submit review</button></div>'));
    await page.locator('.gh-filled > .prr-page-actions + button').waitFor();
    assert.equal(await page.locator('.prr-page-actions').count(), 1);
  } finally { await page.close(); }
});

test('an unknown layout: a pull request page where nothing is recognised reads loading, then unknown-layout, and nothing is drawn', { skip: H.skip }, async () => {
  const page = await H.open(ctx, 'https://github.com/owner/repo/pull/1/changes', '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>new</title></head><body><main><p>A layout nobody has seen.</p></main></body></html>');
  try {
    const first = await state(page);
    assert.deepEqual([first.layout, first.own], ['loading', 0]);
    await page.waitForFunction(() => document.documentElement.dataset.prrState === 'unknown-layout', null, { timeout: 15000 });
    const later = await state(page);
    assert.deepEqual([later.layout, later.own, later.selfcheck.layout, later.selfcheck.verified], ['unknown', 0, 'unknown', false]);
    assert.match(later.detail, /nothing on this pull request page was recognised/);
  } finally { await page.close(); }
});
