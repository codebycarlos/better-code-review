// The side panel's pull request list against a stand-in helper: no gh and no GitHub is reached.
// The helper's own side (one card for two reviews, offline, gh signed out) is tests/helper/test-ext-panel.py.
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

function board(extra) {
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString().replace(/\.\d+Z$/, 'Z');
  const card = (pr, group, headline, detail, more) => Object.assign({ owner: 'acme', repo: 'widgets', pr, title: 'Change number ' + pr, own: false, group, headline, detail, at: '' }, more);
  return Object.assign({
    ok: true, error: '', checked_at: ago(2), cards: [
      card(42, 'turn', '20 pending comments', 'Not submitted yet'),
      card(43, 'turn', 'Author pushed 3 commits', 'Since your review,', { at: ago(2 * 1440), title: '<img src=x onerror="window.__pwned=1"> retry loop' }),
      card(44, 'turn', '8 comments need a reply', 'From 3 reviewers', { own: true }),
      card(45, 'turn', 'The AI review failed', 'Ran out of AI plan usage'),
      card(46, 'waiting', 'Waiting for the author', 'You requested changes', { at: ago(2 * 1440) }),
      card(47, 'done', 'Merged', 'Merged', { at: ago(3 * 1440) }),
      card(48, 'done', 'You approved', 'Approved', { at: ago(4 * 1440) })
    ]
  }, extra);
}

function installStub(first) {
  self.__reply = first;
  self.__calls = [];
  chrome.runtime.sendNativeMessage = (_name, msg, cb) => {
    self.__calls.push(msg);
    const reply = msg.op === 'list_reviews' ? self.__reply : { ok: false, state: 'bad-op', detail: msg.op };
    if (reply) setTimeout(() => cb(Object.assign({ v: 2 }, reply)), 5);
  };
}

// `reply` null is a helper that has not answered yet
async function setup(reply, scheme = 'light', width = 360) {
  const ctx = await H.launch(scheme);
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(installStub, reply);
  await H.open(ctx, PR_URL, H.fixture('classic-conversation.html'));
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://github.com/*' }))[0].id);
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width, height: 900 });
  await panel.addInitScript(() => { window.__opened = []; chrome.tabs.update = async (_id, p) => { window.__opened.push(p.url); }; });
  await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html?tab=' + tabId);
  await panel.waitForSelector('.prrv-head');
  const errors = [];
  panel.on('pageerror', (e) => errors.push(String(e)));
  const set = async (next) => { await worker.evaluate((r) => { self.__reply = r; }, next); await panel.click('.prrv-refresh'); await panel.waitForTimeout(300); };
  return { ctx, panel, worker, set, errors, calls: () => worker.evaluate(() => self.__calls) };
}

const text = (panel, sel) => panel.locator(sel).first().innerText();
const opened = (panel) => panel.evaluate(() => window.__opened);

async function shot(panel, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await panel.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true, animations: 'disabled' });
}

async function axe(panel) {
  if (!haveAxe) return [];
  await panel.evaluate(fs.readFileSync(AXE, 'utf8'));
  return panel.evaluate(async () => (await window.axe.run(document)).violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target.join(' ')).join(', ')));
}

test('cards are grouped, Done starts closed, and GitHub text stays text', { skip }, async () => {
  const s = await setup(board());
  try {
    const { panel } = s;
    await panel.waitForSelector('.prrv-row');
    assert.deepEqual(await panel.locator('.prrv-toggle').allInnerTexts().then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim())), ['Your turn 4', 'Waiting 1', 'Done 2']);
    assert.equal(await panel.locator('#prrv-done').isVisible(), false);
    assert.equal(await panel.locator('.prrv-row:visible').count(), 5);
    assert.equal(await text(panel, '.prrv-when'), 'Checked 2 min ago');
    assert.match(await text(panel, '#prrv-turn .prrv-row:nth-child(1)'), /acme\/widgets #42\s+Open now/);
    assert.equal(await panel.locator('.prrv-link[aria-current="page"]').count(), 1);
    assert.match(await text(panel, '#prrv-turn .prrv-row:nth-child(2)'), /<img src=x[\s\S]*Since your review, 2 days ago/);
    assert.match(await text(panel, '#prrv-turn .prrv-row:nth-child(3)'), /Yours/);
    assert.equal(await panel.evaluate(() => window.__pwned || document.querySelectorAll('img').length), 0);
    const first = (await s.calls()).find((c) => c.op === 'list_reviews' && c.caller === 'extension');
    assert.deepEqual([first.op, first.board, first.caller], ['list_reviews', true, 'extension']);

    await panel.locator('[data-key="group-done"]').focus();
    await panel.keyboard.press('Enter');
    assert.equal(await panel.locator('#prrv-done').isVisible(), true);
    await shot(panel, 'done-open-light');
    await panel.locator('#prrv-done .prrv-link').first().focus();
    await s.set(board());
    assert.equal(await panel.locator('#prrv-done').isVisible(), true, 'the group stays open after a refresh');

    await panel.locator('#prrv-turn .prrv-link').nth(1).focus();
    await panel.keyboard.press('Enter');
    assert.deepEqual(await opened(panel), ['https://github.com/acme/widgets/pull/43']);
    assert.deepEqual(s.errors, []);
  } finally { await s.ctx.close(); }
});

test('refresh is a named icon that asks GitHub again and keeps focus', { skip }, async () => {
  const s = await setup(board());
  try {
    const { panel } = s;
    await panel.waitForSelector('.prrv-row');
    const button = panel.getByRole('button', { name: 'Refresh pull requests' });
    assert.equal(await button.getAttribute('title'), 'Refresh pull requests');
    assert.equal(await button.innerText(), '');
    await button.focus();
    await panel.keyboard.press('Enter');
    await panel.waitForTimeout(300);
    assert.equal((await s.calls()).filter((c) => c.op === 'list_reviews' && c.caller === 'extension').at(-1).fresh, true);
    assert.equal(await panel.evaluate(() => document.activeElement.className.includes('prrv-refresh')), true);
  } finally { await s.ctx.close(); }
});

test('a pasted link opens that pull request; a wrong one says so and keeps the text', { skip }, async () => {
  const s = await setup(board());
  try {
    const { panel } = s;
    const input = panel.getByRole('textbox', { name: 'Pull request link' });
    await input.fill('https://github.com/acme/widgets');
    await input.press('Enter');
    assert.equal(await text(panel, '[role=alert]'), 'That is not a pull request link.');
    assert.equal(await input.inputValue(), 'https://github.com/acme/widgets');
    assert.equal(await input.getAttribute('aria-invalid'), 'true');
    assert.deepEqual(await opened(panel), []);
    await shot(panel, 'wrong-link-light');
    await input.fill('  github.com/acme/gadgets/pull/7/files#diff-1 ');
    assert.equal(await text(panel, '.prrv-open').then((t) => t.includes('not a pull request')), false);
    await panel.getByRole('button', { name: 'Open' }).click();
    assert.deepEqual(await opened(panel), ['https://github.com/acme/gadgets/pull/7']);
  } finally { await s.ctx.close(); }
});

test('offline, signed out and a silent helper keep the old cards', { skip }, async () => {
  const s = await setup(board());
  try {
    const { panel } = s;
    await panel.waitForSelector('.prrv-row');
    const old = new Date(Date.now() - 12 * 60000).toISOString();
    await s.set(board({ error: 'offline', checked_at: old }));
    assert.equal(await text(panel, '.prrv-notice'), 'Could not reach GitHub. Last checked 12 min ago.');
    assert.equal(await panel.locator('.prrv-row').count(), 7);
    await s.set(board({ error: 'signed-out', checked_at: old }));
    assert.match(await text(panel, '.prrv-notice'), /gh is signed out\. Last checked 12 min ago\. Run gh auth login/);
    await s.set({ ok: false, state: 'host-error', detail: 'gone' });
    assert.match(await text(panel, '.prrv-notice'), /The helper did not answer/);
    assert.equal(await panel.locator('.prrv-row').count(), 7);
  } finally { await s.ctx.close(); }
});

test('cards and lines sit on the 4px scale, and no focus ring cuts a chevron', { skip }, async () => {
  const s = await setup(board());
  try {
    const { panel } = s;
    await panel.waitForSelector('.prrv-row');
    const look = await panel.locator('.prrv-link').first().evaluate((n) => [getComputedStyle(n).padding, getComputedStyle(n).rowGap]);
    assert.deepEqual(look, ['12px', '4px']);
    const toggle = panel.locator('.prrv-toggle').first();
    const room = await toggle.evaluate((n) => n.querySelector('svg').getBoundingClientRect().left - n.getBoundingClientRect().left);
    assert.ok(room >= 4, 'the ring has room around the chevron, ' + room);
    assert.equal((await toggle.locator('svg').boundingBox()).x, (await panel.locator('.prrv-h1').boundingBox()).x, 'the chevron lines up with the title');
    await s.set(board({ cards: [] }));
    const line = await panel.locator('.prrv-empty').boundingBox();
    const hint = await panel.locator('.prrv-hint').boundingBox();
    assert.equal(Math.round(hint.y - line.y - line.height), 8);
  } finally { await s.ctx.close(); }
});

const STATES = [
  ['loading', null, /Checking GitHub/],
  ['cards', board(), /Your turn/],
  ['nothing-needs-you', board({ cards: board().cards.filter((c) => c.group !== 'turn') }), /Nothing needs you\./],
  ['empty', board({ cards: [] }), /Nothing needs you\.\s+Pull requests you have reviewed show here\./],
  ['offline', board({ error: 'offline', checked_at: new Date(Date.now() - 12 * 60000).toISOString() }), /Could not reach GitHub\. Last checked 12 min ago\./],
  ['signed-out', board({ error: 'signed-out', checked_at: '', cards: [] }), /gh is signed out\. Run gh auth login/],
  ['no-gh', board({ error: 'no-gh', checked_at: '', cards: [] }), /gh is not installed/],
  ['no-helper', { ok: false, state: 'host-missing' }, /The helper is not set up/]
];

for (const scheme of ['light', 'dark']) {
  test('every state reads right and passes axe, ' + scheme, { skip }, async () => {
    for (const [name, reply, want] of STATES) {
      const s = await setup(reply, scheme);
      try {
        await s.panel.waitForTimeout(400);
        assert.match(await s.panel.locator('#reviews').innerText(), want, name);
        assert.deepEqual(await axe(s.panel), [], name + ' axe');
        assert.equal(await s.panel.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, name + ' fits');
        await shot(s.panel, name + '-' + scheme);
        if (name === 'cards') {
          await s.panel.click('[data-key="group-done"]');
          assert.deepEqual(await axe(s.panel), [], 'done open axe');
          await shot(s.panel, 'done-open-' + scheme);
          await s.panel.getByRole('textbox').fill('not a link');
          await s.panel.getByRole('textbox').press('Enter');
          assert.deepEqual(await axe(s.panel), [], 'wrong link axe');
          await shot(s.panel, 'wrong-link-' + scheme);
        }
      } finally { await s.ctx.close(); }
    }
  });
}
