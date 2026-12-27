// The side panel's list of unfinished pull requests: saved pages are read by the content script, and a real panel page shows them.
// Environment: PRR_PLAYWRIGHT, PRR_CHROME, PRR_SHOTS (a folder for screenshots), PRR_AXE (the path of axe-core's axe.min.js)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const BASE = 'https://github.com/acme/widgets/pull/';
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const AXE = String(process.env.PRR_AXE ?? '');
const skip = H.skip;
// with nothing unfinished, the first list is not drawn at all: only the Inbox is
const gone = async (panel: import('playwright').Page) => assert.equal(await panel.locator('#reviews .prrv-row, #reviews .prrv-empty, #reviews h2:visible').count(), 0);
const SUBMIT = /<details id="review-changes-modal".*?<\/details>/;

// the saved Conversation page with `count` pending comments; 0 is the page after the review was submitted or deleted
function page({ count = 2, pr = 42, login = 'ada', title = 'Print the parcel label once', timeline = '' } = {}) {
  return H.fixture('classic-conversation.html')
    .replace('content="secretperson"', 'content="' + login + '"')
    .replace('<title>Synthetic conversation page</title>', '<title>' + title + ' by grace · Pull Request #' + pr + ' · acme/widgets</title>')
    .replace(SUBMIT, count ? '<details id="review-changes-modal" class="js-reviews-container"><summary>Submit review <span class="Counter">' + count + '</span></summary></details>' : '')
    .replace('<div class="js-discussion">', '<div class="js-discussion">' + timeline);
}

async function setup({ scheme = 'light', width = 360 } = {}) {
  const ctx = await H.launch(scheme);
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width, height: 700 });
  await panel.addInitScript(() => { window.__opened = []; if (chrome.tabs) chrome.tabs.update = (async (_id: any, p: any) => { (window as any).__opened.push(p.url); }) as any; });
  const errors: any[] = [];
  panel.on('pageerror', (e: any) => errors.push(String(e)));
  await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html');
  await panel.waitForSelector('#inbox h2');
  const visit = async (opts: any, tail = '') => {
    const tab = await H.open(ctx, BASE + (opts.pr || 42) + tail, page(opts));
    await tab.waitForTimeout(600);
    return tab;
  };
  const rows = () => panel.locator('.prrv-row').allInnerTexts();
  const until = (n: number) => panel.waitForFunction((want: any) => document.querySelectorAll('.prrv-row').length === want, n, { timeout: 5000 });
  return { ctx, panel, visit, rows, until, errors };
}

async function axe(panel: import('playwright').Page) {
  if (!AXE || !fs.existsSync(AXE)) return [];
  await panel.evaluate(fs.readFileSync(AXE, 'utf8'));
  return panel.evaluate(async () => (await window.axe.run(document)).violations.map((v: any) => v.id + ': ' + v.nodes.map((n: any) => n.target.join(' ')).join(', ')));
}

async function shot(panel: import('playwright').Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await panel.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true, animations: 'disabled' });
}

test('pending comments on a page show in the open panel, and go once the review is submitted', { skip }, async () => {
  const s = await setup();
  try {
    await gone(s.panel);
    const tab = await s.visit({ count: 2 });
    await s.until(1);
    assert.match((await s.rows())[0], /acme\/widgets #42[\s\S]*Print the parcel label once[\s\S]*2 pending comments/);
    await tab.close();
    await s.visit({ count: 0 });
    await s.until(0);
    await gone(s.panel);
    assert.deepEqual(s.errors, []);
  } finally { await s.ctx.close(); }
});

test('a tab without comments and a page not fully loaded clear nothing', { skip }, async () => {
  const s = await setup();
  try {
    await s.visit({ count: 3 });
    await s.until(1);
    for (const tail of ['/checks', '/commits', '/files']) await s.visit({ count: 0 }, tail);
    await s.visit({ count: 0, timeline: '<form class="ajax-pagination-form">30 hidden items</form>' });
    assert.match((await s.rows())[0], /3 pending comments/);
  } finally { await s.ctx.close(); }
});

test('each GitHub account sees its own, newest first, and two tabs both count', { skip }, async () => {
  const s = await setup();
  try {
    await Promise.all([s.visit({ pr: 42, count: 1 }), s.visit({ pr: 43, count: 4 })]);
    await s.until(2);
    await s.visit({ pr: 44, count: 1 });
    await s.until(3);
    assert.match((await s.rows())[0], /#44/);
    await s.visit({ pr: 45, count: 1, login: 'linus' });
    await s.until(1);
    assert.match((await s.rows())[0], /#45/);
    await s.visit({ pr: 46, count: 0, login: 'ada' });
    await s.until(3);
  } finally { await s.ctx.close(); }
});

test('a card opens by keyboard and is removed by hand', { skip }, async () => {
  const s = await setup();
  try {
    await s.visit({ pr: 42 });
    await s.visit({ pr: 43 });
    await s.until(2);
    const { panel } = s;
    await panel.bringToFront();
    // the header's Preferences button and switch come before the cards
    for (let i = 0; i < 4 && !(await panel.evaluate(() => (document.activeElement as HTMLElement)!.dataset.key)); i++) await panel.keyboard.press('Tab');
    assert.equal(await panel.evaluate(() => (document.activeElement as HTMLElement)!.dataset.key), 'acme/widgets#43');
    await panel.keyboard.press('Enter');
    await panel.waitForFunction(() => window.__opened.length === 1);
    assert.deepEqual(await panel.evaluate(() => window.__opened), [BASE + '43/files']);
    await panel.keyboard.press('Tab');
    assert.equal(await panel.evaluate(() => document.activeElement!.getAttribute('aria-label')), 'Remove acme/widgets #43 from this list');
    const gap = await panel.locator('.prrv-row').first().evaluate((li: any) => li.querySelector('button').getBoundingClientRect().left - (li.querySelector('.prrv-where').getBoundingClientRect().right - parseFloat(getComputedStyle(li.querySelector('.prrv-where')).paddingRight)));
    assert.ok(gap >= 4, 'text and button do not touch, ' + gap);
    await panel.keyboard.press('Enter');
    await s.until(1);
    await panel.waitForFunction(() => (document.activeElement as HTMLElement)!.dataset.key === 'acme/widgets#42');
    assert.equal(await panel.locator('#reviews .prrv-said, [role=status].prrv-said').innerText(), 'Removed acme/widgets #43 from the list.');
  } finally { await s.ctx.close(); }
});

for (const scheme of ['light', 'dark']) {
  test('empty and listed pass axe and fit from 320px, ' + scheme, { skip }, async () => {
    const s = await setup({ scheme, width: 320 });
    try {
      const look = async (name: string) => {
        assert.deepEqual(await axe(s.panel), [], name);
        for (const width of [320, 400, 600]) {
          await s.panel.setViewportSize({ width, height: 700 });
          assert.equal(await s.panel.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, name + ' fits ' + width);
          await shot(s.panel, name + '-' + scheme + '-' + width);
        }
      };
      await look('empty');
      await s.visit({ pr: 42, count: 2 });
      await s.visit({ pr: 1284, count: 1, title: 'Retry the label upload when the printer says it is busy, and keep the order of parcels in packages/core/src/labels/queue' });
      await s.until(2);
      await look('several');
    } finally { await s.ctx.close(); }
  });
}

const BUTTON = '.prr-finish-review';

// the saved classic Files changed page; `count` 0 is the button with no number, null no button at all
const files = (count: any) => H.fixture('classic-files-header.html')
  .replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="user-login" content="ada">')
  .replace(/<span title="13"[^>]*js-pending-review-comment-count[^>]*>13<\/span>/g, count ? '<span class="Counter js-pending-review-comment-count">' + count + '</span>' : '')
  .replace(/js-reviews-toggle/g, count === null ? 'gone' : 'js-reviews-toggle')
  .replace(/Review changes|Submit review/g, (words: string) => (count === null ? 'Gone' : words));

test('Files changed: a bare submit button for a few seconds clears the saved count, and a page without one clears nothing', { skip }, async () => {
  const s = await setup();
  try {
    const url = 'https://github.com/acme/parcels/pull/128/files';
    await H.open(s.ctx, url, files(3));
    await s.until(1);
    const none = await H.open(s.ctx, url, files(null));
    await none.waitForTimeout(4200);
    assert.match((await s.rows())[0], /3 pending comments/, 'no submit control, no zero');
    const bare = await H.open(s.ctx, url, files(0));
    await bare.waitForTimeout(1500);
    assert.match((await s.rows())[0], /3 pending comments/, 'the number is given time to arrive');
    await s.until(0);
    assert.deepEqual(s.errors, []);
  } finally { await s.ctx.close(); }
});

test('Finish your review is on the Conversation tab, only for your own pending comments, and follows another tab', { skip }, async () => {
  const s = await setup();
  try {
    const one = await s.visit({ count: 1 });
    const button = one.locator(BUTTON);
    await button.waitFor();
    assert.equal(await button.getAttribute('aria-label'), 'Finish your review, 1 pending comment');
    assert.match(await button.getAttribute('href'), /\/acme\/widgets\/pull\/42\/files$/);
    const none = await s.visit({ pr: 43, count: 0 });
    assert.equal(await none.locator(BUTTON).count(), 0);
    const other = await s.visit({ pr: 42, count: 0, login: 'linus' });
    assert.equal(await other.locator(BUTTON).count(), 0, 'another account');
    const many = await s.visit({ count: 5 });
    await many.locator(BUTTON + '[aria-label="Finish your review, 5 pending comments"]').waitFor();
    await one.locator(BUTTON + '[aria-label="Finish your review, 5 pending comments"]').waitFor();
    // the review is submitted in this tab: the other loses its button
    await H.open(s.ctx, BASE + 42, page({ count: 0 }).replace('<div class="js-discussion">', '<button>Submit review</button><div class="js-discussion">'));
    await one.locator(BUTTON).waitFor({ state: 'detached', timeout: 8000 });
  } finally { await s.ctx.close(); }
});

test('Finish your review passes axe in light and dark, and fits at 400px', { skip: skip || (AXE ? false : 'PRR_AXE is not set') }, async () => {
  for (const scheme of ['light', 'dark']) {
    const s = await setup({ scheme });
    try {
      const tab = await s.visit({ count: 12 });
      await tab.locator(BUTTON).waitFor();
      await tab.evaluate((mode: any) => { document.documentElement.dataset.colorMode = mode; }, scheme);
      await tab.setViewportSize({ width: 400, height: 700 });
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      await shot(tab, 'finish-review-400-' + scheme);
    } finally { await s.ctx.close(); }
  }
});

test('a card says an AI review is running, then how many findings it saved', { skip }, async () => {
  const s = await setup();
  try {
    await s.visit({ pr: 42, count: 0 });
    const worker = s.ctx.serviceWorkers()[0]!;
    const run = (state: string, findings: number) => worker.evaluate(([state, findings]: any[]) => self.PRR_SEEN.review({ owner: 'acme', repo: 'widgets', pr: '42' }, { id: 'r1', state, findings }, false), [state, findings]);
    await run('running', 0);
    await s.until(1);
    assert.match((await s.rows())[0]!, /AI review: running/);
    await run('done', 2);
    await s.panel.waitForFunction(() => document.querySelector<HTMLElement>('.prrv-row')!.innerText.includes('AI review: 2 findings'));
    assert.deepEqual(await axe(s.panel), []);
    assert.deepEqual(s.errors, []);
  } finally { await s.ctx.close(); }
});
