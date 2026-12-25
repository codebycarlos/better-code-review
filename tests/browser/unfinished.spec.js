// The side panel's list of unfinished pull requests: saved pages are read by the content script, and a real panel page shows them.
// Environment: PRR_PLAYWRIGHT, PRR_CHROME, PRR_SHOTS (a folder for screenshots), PRR_AXE (the path of axe-core's axe.min.js)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness');

const BASE = 'https://github.com/acme/widgets/pull/';
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const AXE = String(process.env.PRR_AXE ?? '');
const skip = H.skip;
// with nothing unfinished, the first list is not drawn at all: only the Inbox is
const gone = async (panel) => assert.equal(await panel.locator('#reviews .prrv-row, #reviews .prrv-empty, #reviews h2:visible').count(), 0);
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
  await panel.addInitScript(() => { window.__opened = []; if (chrome.tabs) chrome.tabs.update = async (_id, p) => { window.__opened.push(p.url); }; });
  const errors = [];
  panel.on('pageerror', (e) => errors.push(String(e)));
  await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html');
  await panel.waitForSelector('#inbox h2');
  const visit = async (opts, tail = '') => {
    const tab = await H.open(ctx, BASE + (opts.pr || 42) + tail, page(opts));
    await tab.waitForTimeout(600);
    return tab;
  };
  const rows = () => panel.locator('.prrv-row').allInnerTexts();
  const until = (n) => panel.waitForFunction((want) => document.querySelectorAll('.prrv-row').length === want, n, { timeout: 5000 });
  return { ctx, panel, visit, rows, until, errors };
}

async function axe(panel) {
  if (!AXE || !fs.existsSync(AXE)) return [];
  await panel.evaluate(fs.readFileSync(AXE, 'utf8'));
  return panel.evaluate(async () => (await window.axe.run(document)).violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(', ')));
}

async function shot(panel, name) {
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
    await panel.keyboard.press('Tab');
    assert.equal(await panel.evaluate(() => document.activeElement.dataset.key), 'acme/widgets#43');
    await panel.keyboard.press('Enter');
    await panel.waitForFunction(() => window.__opened.length === 1);
    assert.deepEqual(await panel.evaluate(() => window.__opened), [BASE + '43']);
    await panel.keyboard.press('Tab');
    assert.equal(await panel.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Remove acme/widgets #43 from this list');
    const gap = await panel.locator('.prrv-row').first().evaluate((li) => li.querySelector('button').getBoundingClientRect().left - li.querySelector('a').getBoundingClientRect().right);
    assert.ok(gap >= 4, 'link and button do not touch, ' + gap);
    await panel.keyboard.press('Enter');
    await s.until(1);
    await panel.waitForFunction(() => document.activeElement.dataset.key === 'acme/widgets#42');
    assert.equal(await panel.locator('#reviews .prrv-said, [role=status].prrv-said').innerText(), 'Removed acme/widgets #43 from the list.');
  } finally { await s.ctx.close(); }
});

for (const scheme of ['light', 'dark']) {
  test('empty and listed pass axe and fit from 320px, ' + scheme, { skip }, async () => {
    const s = await setup({ scheme, width: 320 });
    try {
      const look = async (name) => {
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
