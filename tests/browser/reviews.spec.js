// The side panel and its list of saved reviews against a stand-in helper: no gh and no GitHub is reached
// Environment: PRR_PLAYWRIGHT, PRR_CHROME, PRR_SHOTS (a folder for screenshots), PRR_AXE (the path of axe-core's axe.min.js)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness');

const PR_URL = 'https://github.com/acme/widgets/pull/42';
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const AXE = String(process.env.PRR_AXE ?? '');
const haveAxe = AXE ? fs.existsSync(AXE) : false;
const skip = H.skip;
const HEAD = 'a'.repeat(40);
const MOVED = 'b'.repeat(40);

// 45 reviews, newest first
function fixture() {
  const now = Date.now();
  const reviews = [];
  const states = {};
  for (let i = 1; i <= 45; i++) {
    const id = 'acme-widgets-' + (100 + i) + '-20261220-0000' + String(i).padStart(2, '0');
    reviews.push({ id, owner: 'acme', repo: 'widgets', pr: 100 + i, title: 'Change number ' + i, head_sha: HEAD, created_at: new Date(now - i * 3600 * 1000).toISOString(),
      verdict: i % 2 ? 'Request changes' : 'Approve', findings: i === 1 ? 1 : i, archived: i === 6 });
    states[id] = { state: 'open', head_sha: HEAD, comments: { total: 2, added: 2, submitted: false }, error: '' };
  }
  const id = (n) => reviews[n - 1].id;
  states[id(2)].head_sha = MOVED;                                       // the head moved
  states[id(3)].comments = { total: 3, added: 1, submitted: false };    // comments not added
  states[id(4)] = { state: 'merged', head_sha: HEAD, comments: null, error: '' };
  states[id(5)] = { state: 'closed', head_sha: HEAD, comments: null, error: '' };
  states[id(8)].comments = { total: 2, added: 0, submitted: true };     // submitted: nothing is missing
  reviews[6].title = '<img src=x onerror="window.__pwned=1"> retry loop';
  reviews[6].repo = 'gadgets';
  const fx = { reviews, states, hostFails: false, prStateFails: false };
  Object.defineProperty(fx, 'id', { value: id, enumerable: false });   // a function cannot be sent to the worker
  return fx;
}

function installStub(fx) {
  self.__fx = fx;
  self.__calls = [];
  chrome.runtime.sendNativeMessage = (_name, msg, cb) => {
    self.__calls.push({ op: msg.op, caller: msg.caller, fields: msg });
    const ok = (extra) => Object.assign({ v: 2, ok: true }, extra);
    const bad = (state, detail) => ({ v: 2, ok: false, state, detail });
    const f = self.__fx;
    let reply;
    if (msg.op === 'list_reviews') reply = ok({ reviews: [], pick: '' });
    else if (msg.op === 'all_reviews') reply = f.hostFails ? bad('host-error', 'The helper did not answer.') : ok({ reviews: f.reviews.map((r) => Object.assign({}, r)), total: f.reviews.length });
    else if (msg.op === 'pr_state') {
      if (f.prStateFails) reply = bad('github', 'gh is signed out');
      else if (msg.review_ids.length > 20) reply = bad('bad-message', 'at most 20');
      else reply = ok({ states: Object.fromEntries(msg.review_ids.map((id) => [id, f.states[id] || { state: 'unknown', head_sha: '', comments: null, error: 'gone' }])) });
    } else if (msg.op === 'archive') {
      const done = [];
      const failed = [];
      msg.review_ids.forEach((id) => {
        const row = f.reviews.find((r) => r.id === id);
        if (row) { row.archived = msg.archived; done.push(id); } else failed.push({ id, state: 'review-missing' });
      });
      reply = ok({ archived: msg.archived, done, failed });
    } else reply = bad('bad-op', msg.op);
    setTimeout(() => cb(reply), 5);
  };
}

async function setup(scheme = 'light', size = { width: 400, height: 860 }, shape = null) {
  const ctx = await H.launch(scheme);
  const worker = ctx.serviceWorkers()[0];
  const fx = fixture();
  if (shape) shape(fx);
  await worker.evaluate(installStub, fx);
  await H.open(ctx, PR_URL, H.fixture('classic-conversation.html'));
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://github.com/*' }))[0].id);
  const panel = await ctx.newPage();
  await panel.setViewportSize(size);
  await panel.addInitScript(() => {
    chrome.tabs.update = async (id, props) => { window.__updated = { id, props }; };
  });
  if (haveAxe) await panel.addInitScript({ content: fs.readFileSync(AXE, 'utf8') });   // an init script is not blocked by the page's script policy
  await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html?tab=' + tabId);
  await panel.waitForSelector('.prrv-filter', { timeout: 10000 });
  const calls = () => worker.evaluate(() => self.__calls.map((c) => ({ op: c.op, caller: c.caller, fields: c.fields })));
  const settled = () => panel.waitForFunction(() => !document.querySelector('.prrv-note').textContent.startsWith('Checking'), null, { timeout: 10000 });
  return { ctx, worker, panel, tabId, calls, settled, fx };
}

const filter = (s, name) => s.panel.locator('.prrv-filter', { hasText: name });
const count = async (s, name) => (await filter(s, name).locator('.prrv-count').textContent()).trim();
const titles = (s) => s.panel.locator('.prrv-row .prrv-title').allTextContents();
const shot = async (s, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await s.panel.screenshot({ path: path.join(SHOTS, name + '.png') });
};

test('the panel opens on Saved reviews, with no tab strip and the diagnostics button under the list', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    assert.equal(await s.panel.locator('h1').textContent(), 'Saved reviews');
    assert.equal(await s.panel.title(), 'Saved reviews');
    assert.equal(await s.panel.locator('[role="tablist"], [role="tab"], [role="tabpanel"]').count(), 0);
    assert.equal(await s.panel.locator('main .prrv-row').first().isVisible(), true);
    assert.equal(await s.panel.locator('footer button#diag').textContent(), 'Copy page diagnostics');
    const asked = new Set((await s.calls()).filter((c) => c.caller === 'extension').map((c) => c.op));
    assert.deepEqual([...asked].sort(), ['all_reviews', 'pr_state'], 'the panel reads the saved reviews and nothing about this pull request');
  } finally { await s.ctx.close(); }
});

test('the helper is asked only for what the panel is allowed to ask', { skip }, async () => {
  const s = await setup();
  try {
    const reply = await s.panel.evaluate(() => chrome.runtime.sendMessage({ v: 2, type: 'panel.op', op: 'open_editor', fields: {} }));
    assert.equal(reply.ok, false);
    assert.equal(reply.state, 'bad-op');
    assert.equal((await s.calls()).filter((c) => c.op === 'open_editor').length, 0);
  } finally { await s.ctx.close(); }
});

test('every review is listed 20 at a time, with the three filters and their counts', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    assert.deepEqual(await s.panel.locator('.prrv-filter').evaluateAll((els) => els.map((e) => e.firstChild.textContent)), ['Active', 'Needs attention', 'Archived']);
    assert.equal(await count(s, 'Active'), '44');
    assert.equal(await count(s, 'Needs attention'), '1');
    assert.equal(await count(s, 'Archived'), '1');
    assert.equal(await s.panel.locator('.prrv-row').count(), 20);
    assert.equal(await s.panel.locator('.prrv-more').textContent(), 'Show more');
    await s.panel.click('.prrv-more');
    assert.equal(await s.panel.locator('.prrv-row').count(), 40);
    assert.equal(await s.panel.evaluate(() => document.activeElement.className), 'prrv-link', 'focus moves to the first new row');
    await s.panel.click('.prrv-more');
    assert.equal(await s.panel.locator('.prrv-row').count(), 44);
    assert.equal(await s.panel.locator('.prrv-more').count(), 0);
    const calls = await s.calls();
    const asked = calls.filter((c) => c.op === 'pr_state');
    assert.deepEqual(asked.map((c) => c.fields.review_ids.length), [20, 20, 4], 'GitHub is asked about 20 reviews at a time');
    assert.ok(calls.filter((c) => c.op === 'all_reviews').every((c) => c.caller === 'extension'));
    assert.ok(calls.every((c) => c.op !== 'archive'), 'nothing is archived on its own');
  } finally { await s.ctx.close(); }
});

test('a row shows the repo, the title as a link to the pull request, the verdict, findings, head commit and age', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    const row = s.panel.locator('.prrv-row').first();
    assert.equal(await row.locator('.prrv-repo').textContent(), 'acme/widgets #101');
    assert.equal(await row.locator('.prrv-title').textContent(), 'Change number 1');
    assert.equal(await row.locator('a').getAttribute('href'), 'https://github.com/acme/widgets/pull/101');
    assert.equal(await row.locator('.prrui-pill').first().textContent(), 'Request changes');
    assert.match(await row.locator('.prrv-meta').first().textContent(), /1 finding(?!s)/);
    assert.equal(await row.locator('code').textContent(), 'aaaaaaa');
    assert.equal(await row.locator('time').textContent(), '1 hour ago');
    assert.match(await s.panel.locator('.prrv-row').nth(1).locator('.prrv-meta').first().textContent(), /2 findings/);
    await row.locator('a').click();
    const updated = await s.panel.evaluate(() => window.__updated);
    assert.equal(updated.id, s.tabId);
    assert.equal(updated.props.url, 'https://github.com/acme/widgets/pull/101');
  } finally { await s.ctx.close(); }
});

test('Needs attention holds the reviews whose head moved, and says nothing about comments not added', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    await filter(s, 'Needs attention').click();
    assert.equal(await filter(s, 'Needs attention').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await titles(s), ['Change number 2']);
    assert.match(await s.panel.locator('.prrv-row').first().textContent(), /New commits since this review/);
    assert.doesNotMatch(await s.panel.locator('.prrv-list').textContent(), /not added/i);
    assert.doesNotMatch(await s.panel.locator('.prrv-list').textContent(), /Change number 8\b/, 'a submitted review needs nothing more');
  } finally { await s.ctx.close(); }
});

test('merged and closed pull requests sit under a hint and are archived only on the button', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    assert.equal(await s.panel.locator('.prrv-hint p').textContent(), '2 reviews are for pull requests that are merged or closed.');
    const merged = s.panel.locator('.prrv-row', { hasText: 'Change number 4' });
    assert.equal(await merged.locator('.prrui-pill', { hasText: 'Merged' }).count(), 1);
    assert.equal(await s.panel.locator('.prrv-row', { hasText: 'Change number 5' }).locator('.prrui-pill', { hasText: 'Closed' }).count(), 1);
    assert.equal(await count(s, 'Active'), '44', 'they are still active until the reviewer says otherwise');
    await s.panel.click('text=Archive all merged or closed');
    await s.panel.waitForFunction(() => document.querySelector('.prrv-hint').hidden);
    const archive = (await s.calls()).filter((c) => c.op === 'archive');
    assert.equal(archive.length, 1);
    assert.deepEqual(archive[0].fields.review_ids, [s.fx.id(4), s.fx.id(5)]);
    assert.equal(archive[0].fields.archived, true);
    assert.equal(await count(s, 'Active'), '42');
    assert.equal(await count(s, 'Archived'), '3');
    await s.panel.waitForFunction(() => /Archived 2 reviews\./.test(document.querySelector('[role="status"].prrui-sr').textContent));
  } finally { await s.ctx.close(); }
});

test('Archive and Restore move a review between the lists and keep the keyboard in the list', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    const first = s.panel.locator('.prrv-row').first();
    assert.equal(await first.locator('button').getAttribute('aria-label'), 'Archive the review of acme/widgets #101');
    await first.locator('button').focus();
    await s.panel.keyboard.press('Enter');
    await s.panel.waitForFunction(() => document.querySelector('.prrv-row .prrv-title').textContent !== 'Change number 1');
    const archive = (await s.calls()).filter((c) => c.op === 'archive');
    assert.deepEqual(archive[0].fields.review_ids, [s.fx.id(1)]);
    assert.equal(archive[0].fields.archived, true);
    assert.equal(await count(s, 'Active'), '43');
    assert.equal(await s.panel.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Archive the review of acme/widgets #102', 'focus lands on the next row');
    await filter(s, 'Archived').click();
    assert.deepEqual((await titles(s)).slice(0, 2), ['Change number 1', 'Change number 6']);
    const restore = s.panel.locator('.prrv-row').first().locator('button');
    assert.equal(await restore.textContent(), 'Restore');
    assert.equal(await restore.getAttribute('aria-label'), 'Restore the review of acme/widgets #101');
    await restore.click();
    await s.panel.waitForFunction(() => document.querySelectorAll('.prrv-row').length === 1);
    assert.equal(await count(s, 'Active'), '44');
    assert.equal(await s.panel.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Restore the review of acme/widgets #106');
    assert.equal(await s.worker.evaluate(() => self.__fx.reviews[0].archived), false, 'the helper stand-in holds the restored flag');
  } finally { await s.ctx.close(); }
});

test('the last archived row leaves focus on a control, not on the page', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    await filter(s, 'Archived').click();
    await s.panel.locator('.prrv-row button').click();
    await s.panel.waitForSelector('.prrv-empty');
    assert.equal(await s.panel.locator('.prrv-empty').textContent(), "There aren't any archived reviews.");
    assert.equal(await s.panel.evaluate(() => document.activeElement.dataset.filter), 'archived');
  } finally { await s.ctx.close(); }
});

test('search narrows the list by repo, title, verdict or commit, and Escape clears it', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    await s.panel.fill('input[type="search"]', 'gadgets retry');
    assert.deepEqual(await titles(s), ['<img src=x onerror="window.__pwned=1"> retry loop']);
    await s.panel.fill('input[type="search"]', 'no such review anywhere');
    assert.equal(await s.panel.locator('.prrv-empty').textContent(), 'No results matched your search.');
    await s.panel.fill('input[type="search"]', 'acme/widgets #110');
    assert.deepEqual(await titles(s), ['Change number 10']);
    await s.panel.press('input[type="search"]', 'Escape');
    assert.equal(await s.panel.locator('input[type="search"]').inputValue(), '');
    assert.equal(await s.panel.locator('.prrv-row').count(), 20);
  } finally { await s.ctx.close(); }
});

test('review text is drawn as text, never as markup', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    assert.equal(await s.panel.locator('.prrv-row img').count(), 0);
    assert.equal(await s.panel.locator('.prrv-row', { hasText: 'retry loop' }).locator('.prrv-title').textContent(), '<img src=x onerror="window.__pwned=1"> retry loop');
    assert.equal(await s.panel.evaluate(() => window.__pwned), undefined);
  } finally { await s.ctx.close(); }
});

test('empty states say what to do in plain words', { skip }, async () => {
  const none = await setup('light', undefined, (fx) => { fx.reviews = []; });
  try {
    await none.settled();
    assert.equal(await none.panel.locator('.prrv-empty').evaluate((e) => e.firstChild.textContent), 'No saved reviews yet.');
    assert.equal(await none.panel.locator('.prrv-empty small').textContent(), 'Run pr-review review on a pull request.');
    assert.equal(await count(none, 'Active'), '0');
  } finally { await none.ctx.close(); }
  const quiet = await setup('light', undefined, (fx) => { fx.states[fx.id(2)].head_sha = HEAD; fx.states[fx.id(3)].comments = { total: 2, added: 2, submitted: false }; });
  try {
    await quiet.settled();
    await filter(quiet, 'Needs attention').click();
    assert.equal(await quiet.panel.locator('.prrv-empty').textContent(), "You're all caught up.");
  } finally { await quiet.ctx.close(); }
});

test('a failing GitHub read keeps the list and says why; a failing helper offers Try again', { skip }, async () => {
  const cut = await setup('light', undefined, (fx) => { fx.prStateFails = true; });
  try {
    await cut.settled();
    assert.equal(await cut.panel.locator('.prrv-row').count(), 20);
    assert.match(await cut.panel.locator('.prrv-note').textContent(), /GitHub could not be read/);
    assert.equal(await cut.panel.locator('.prrv-hint').isHidden(), true);
  } finally { await cut.ctx.close(); }
  const down = await setup('light', undefined, (fx) => { fx.hostFails = true; });
  try {
    await down.panel.waitForSelector('.prrv-error');
    assert.match(await down.panel.locator('.prrv-error').textContent(), /helper did not answer/);
    await down.worker.evaluate(() => { self.__fx.hostFails = false; });
    await down.panel.click('[data-kind="retry"]');
    await down.panel.waitForSelector('.prrv-row');
    assert.equal(await count(down, 'Active'), '44');
  } finally { await down.ctx.close(); }
});

test('the list has list semantics, labelled buttons and pressed filters', { skip }, async () => {
  const s = await setup();
  try {
    await s.settled();
    assert.equal(await s.panel.locator('ul.prrv-list').getAttribute('role'), 'list');
    assert.equal(await s.panel.locator('ul.prrv-list').getAttribute('aria-label'), 'Active reviews');
    assert.equal(await s.panel.locator('.prrv-filters').getAttribute('role'), 'group');
    assert.equal(await s.panel.locator('input[type="search"]').getAttribute('aria-label'), 'Search reviews');
    assert.equal(await s.panel.locator('.prrv-row button:not([aria-label])').count(), 0);
    await filter(s, 'Archived').focus();
    await s.panel.keyboard.press('Space');
    assert.equal(await filter(s, 'Archived').getAttribute('aria-pressed'), 'true');
    assert.equal(await filter(s, 'Active').getAttribute('aria-pressed'), 'false');
  } finally { await s.ctx.close(); }
});

for (const scheme of ['light', 'dark']) {
  test('the view in ' + scheme + ' has no horizontal scroll and passes the contrast check', { skip }, async () => {
    const s = await setup(scheme);
    try {
      await s.settled();
      const wide = await s.panel.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(wide, false);
      await shot(s, 'reviews-' + scheme);
      await filter(s, 'Needs attention').click();
      await shot(s, 'reviews-attention-' + scheme);
      await filter(s, 'Active').click();
      if (!haveAxe) return;
      const result = await s.panel.evaluate(() => window.axe.run(document.querySelector('#reviews'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }));
      assert.deepEqual(result.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(', ')), []);
    } finally { await s.ctx.close(); }
  });
}

for (const scheme of ['light', 'dark']) {
  test('the panel fits a phone width and follows the ' + scheme + ' scheme', { skip }, async () => {
    const s = await setup(scheme, { width: 320, height: 760 });
    try {
      await s.settled();
      const fit = await s.panel.evaluate(() => ({ wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, bg: getComputedStyle(document.body).backgroundColor }));
      assert.ok(fit.wide <= 0, 'no sideways scroll at 320px, over by ' + fit.wide);
      assert.equal(fit.bg, scheme === 'dark' ? 'rgb(13, 17, 23)' : 'rgb(255, 255, 255)');
      const gutter = await s.panel.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.prr-main')).paddingLeft));
      assert.equal(gutter, 16);
      await shot(s, 'panel-phone-' + scheme);
    } finally { await s.ctx.close(); }
  });
}
