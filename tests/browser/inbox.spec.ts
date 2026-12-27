// The Inbox in a real panel page, with the service worker's fetch replaced by made-up answers. Nothing reaches GitHub.
// Environment: PRR_PLAYWRIGHT, PRR_CHROME, PRR_AXE, PRR_SHOTS (a folder for screenshots of each state, light and dark)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const skip = H.skip;
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const AXE = String(process.env.PRR_AXE ?? '');
const PANEL = 'chrome-extension://' + H.extensionId() + '/panel/panel.html';

const raw = (number: any, title: any, category: any, author = 'sam') => ({ number, title, category, repoNameWithOwner: 'acme/widgets', author: { displayLogin: author } });
const ok = (results: any, totalCount = results.length) => ({ status: 200, body: JSON.stringify({ payload: { pullsInboxSurfaceContentRoute: { results, error: null, pageInfo: { totalCount } } } }) });
const LISTED = {
  'review-requested': ok([raw(51, 'Add a discount for large orders', 'REVIEW_REQUESTED'), raw(48, 'Show prices with two decimals', 'REVIEW_REQUESTED', 'alex')]),
  'needs-action': ok([raw(39, 'Round the delivery cost', 'MERGE_CONFLICTS')]),
  'ready-to-merge': ok([raw(37, 'Fix the empty basket message', 'READY_TO_MERGE')])
};
const each = (reply: any) => ({ 'review-requested': reply, 'needs-action': reply, 'ready-to-merge': reply });

// Sets what GitHub answers from now on: {status, body} by filter, 'offline' or 'never'
const answer = (worker: import('playwright').Worker, answers: any) => worker.evaluate((made) => {
  (self as any).__answers = made;
  self.__asked = self.__asked || 0;
  self.fetch = async (url) => {
    self.__asked++;
    const one = (self as any).__answers[new URL(url as any).searchParams.get('filter')!];
    if (one === 'never') return new Promise(() => {});
    if (one === 'offline' || !one) throw new TypeError('Failed to fetch');
    return new Response(one.body, { status: one.status });
  };
}, answers);

// one unfinished pull request, as the content script records it
const seed = (worker: import('playwright').Worker) => worker.evaluate(() => self.PRR_SEEN.update({ login: 'ada', owner: 'acme', repo: 'widgets', pr: '42', title: 'Keep the cart total right', total: 5, drawn: [], visit: true }));

async function setup({ scheme = 'light', answers = LISTED, unfinished = true } = {}) {
  const ctx = await H.launch(scheme);
  const worker = ctx.serviceWorkers()[0];
  await answer(worker, answers);
  if (unfinished) await seed(worker);
  const errors: string[] = [];
  const open = async () => {
    const panel = await ctx.newPage();
    await panel.setViewportSize({ width: 360, height: 700 });
    await panel.addInitScript(() => { window.__opened = []; if (chrome.tabs) chrome.tabs.update = ((async (_id: any, p: any) => { window.__opened.push(p.url); }) as any); });
    panel.on('pageerror', (e: any) => errors.push(String(e)));
    await panel.goto(PANEL);
    return panel;
  };
  const asked = () => worker.evaluate(() => self.__asked);
  return { ctx, worker, open, asked, errors };
}

const text = (panel: any) => panel.locator('main').innerText();
const says = (panel: any, words: any) => panel.waitForFunction((want: string) => document.querySelector('main')!.innerText.includes(want), words, { timeout: 5000 });

async function check(panel: string, name: string) {
  if (AXE && fs.existsSync(AXE)) {
    await (panel as any).evaluate(fs.readFileSync(AXE, 'utf8'));
    assert.deepEqual(await (panel as any).evaluate(async () => (await window.axe.run(document)).violations.map((v: any) => v.id)), [], name);
  }
  assert.equal(await (panel as any).evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, name + ' fits');
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await (panel as any).screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true, animations: 'disabled' });
}

test('GitHub is asked only while a panel is open, and two panels share one answer', { skip }, async () => {
  const s = await setup();
  try {
    await s.worker.evaluate(() => new Promise((next) => setTimeout(next, 500)));
    assert.equal(await s.asked(), 0);
    const [one, two] = await Promise.all([s.open(), s.open()]);
    await says(one, 'Ready to merge');
    await says(two, 'Ready to merge');
    assert.equal(await s.asked(), 3);
    await one.getByRole('button', { name: 'Refresh' }).click();
    await one.waitForFunction(() => !document.querySelector('[aria-disabled]'));
    assert.equal(await s.asked(), 6);
    assert.deepEqual(s.errors, []);
  } finally { await s.ctx.close(); }
});

test('rows open in the same tab, an unfinished one gets a line, and a new list keeps focus', { skip }, async () => {
  const both = { ...LISTED, 'review-requested': ok([raw(42, 'Keep the cart total right', 'REVIEW_REQUESTED'), raw(51, '<img src=x onerror=alert(1)>', 'REVIEW_REQUESTED')]) };
  const s = await setup({ answers: both });
  try {
    const panel = await s.open();
    await says(panel, 'Ready to merge');
    assert.match(await panel.locator('#reviews .prrv-row').innerText(), /#42[\s\S]*5 pending comments[\s\S]*Needs your review/);
    assert.equal(await panel.locator('#inbox .prrv-link[data-key="acme/widgets#42"]').count(), 0);
    assert.equal(await panel.locator('#inbox .prrv-title').first().innerText(), '<img src=x onerror=alert(1)>');
    assert.equal(await panel.locator('main img').count(), 0);
    assert.equal(await panel.locator('#inbox button').count(), 1, 'only Refresh: an inbox row has no remove button');
    const row = panel.locator('#inbox .prrv-link[data-key="acme/widgets#39"]');
    await row.focus();
    await panel.keyboard.press('Enter');
    assert.deepEqual(await panel.evaluate(() => window.__opened), ['https://github.com/acme/widgets/pull/39']);
    await answer(s.worker, LISTED);
    await panel.evaluate(() => (document.querySelector('#inbox button') as HTMLElement)!.click());
    await says(panel, 'Show prices with two decimals');
    assert.equal(await panel.evaluate(() => (document.activeElement as HTMLElement)!.dataset.key), 'acme/widgets#39');
  } finally { await s.ctx.close(); }
});

test('a change that alters nothing shown leaves the rows in place', { skip }, async () => {
  const s = await setup();
  try {
    const panel = await s.open();
    await says(panel, 'Ready to merge');
    await says(panel, '5 pending comments');
    await panel.evaluate(() => { (window as any).__rows = [...document.querySelectorAll('.prrv-row')]; });
    await s.worker.evaluate(() => chrome.storage.local.set({ 'other.key': 1 }));
    await panel.waitForTimeout(300);
    assert.equal(await panel.evaluate(() => [...document.querySelectorAll('.prrv-row')].every((row, i) => row === (window as any).__rows[i])), true);
    // and one that does change a card is still drawn
    await s.worker.evaluate(() => self.PRR_SEEN.update({ login: 'ada', owner: 'acme', repo: 'widgets', pr: '42', title: 'Keep the cart total right', total: 6, drawn: [], visit: true }));
    await says(panel, '6 pending comments');
    assert.deepEqual(s.errors, []);
  } finally { await s.ctx.close(); }
});

const signedOut = { status: 404, body: '{"error":"Couldn\'t authenticate you"}' };
const STATES = [
  ['listed', {}, 'Ready to merge'],
  ['loading', { answers: each('never') }, 'Loading…'],
  ['nothing-needs-you', { answers: each(ok([])) }, 'Nothing needs you.'],
  ['part-of-a-list', { answers: { ...LISTED, 'needs-action': ok([raw(39, 'Round the delivery cost', 'MERGE_CONFLICTS')], 7) } }, 'GitHub counts 7 here.'],
  ['no-unfinished-work', { unfinished: false }, 'Ready to merge'],
  ['signed-out', { answers: each(signedOut) }, 'Sign in to GitHub to see your inbox.'],
  ['could-not-refresh', { answers: each('offline') }, 'Could not reach GitHub.'],
  ['github-changed', { answers: each({ status: 200, body: '<html></html>' }) }, 'Could not read GitHub\'s inbox.'],
  ['one-section-failed', { answers: { ...LISTED, 'needs-action': ok([raw(9, 'Unrelated', undefined)]) } }, 'Could not read Needs action.']
];

for (const scheme of ['light', 'dark']) {
  for (const [name, options, words] of STATES) {
    test('the panel says ' + name + ', ' + scheme, { skip }, async () => {
      const s = await setup({ scheme, ...(options as any) });
      try {
        const panel = await s.open();
        await says(panel, words);
        const shown = await text(panel);
        if ((options as any).unfinished !== false) assert.match(shown, /unfinished reviews[\s\S]*#42/);
        else assert.doesNotMatch(shown, /unfinished reviews/);
        if (name !== 'nothing-needs-you') assert.doesNotMatch(shown, /Nothing needs you/);
        await check(panel, name + '-' + scheme);
        assert.deepEqual(s.errors, []);
      } finally { await s.ctx.close(); }
    });
  }
  test('a failed refresh keeps the last list, ' + scheme, { skip }, async () => {
    const s = await setup({ scheme });
    try {
      const panel = await s.open();
      await says(panel, 'Ready to merge');
      await answer(s.worker, each('offline'));
      await panel.getByRole('button', { name: 'Refresh' }).click();
      await says(panel, 'Could not reach GitHub.');
      assert.match(await text(panel), /This list is from \d\d:\d\d\./);
      assert.match(await text(panel), /Round the delivery cost/);
      await check(panel, 'could-not-refresh-with-list-' + scheme);
    } finally { await s.ctx.close(); }
  });
}

test('before the person agrees the Inbox asks GitHub nothing, and reads once they agree', { skip }, async () => {
  const s = await setup({ unfinished: false });
  try {
    await s.worker.evaluate(() => chrome.storage.local.remove('prr.consent'));
    const panel = await s.open();
    await says(panel, 'Read and turn on');
    assert.equal(await panel.locator('#inbox').isHidden(), true);
    assert.doesNotMatch(await text(panel), /still works/);
    await panel.waitForTimeout(500);
    assert.equal(await s.asked(), 0);
    await s.worker.evaluate(() => chrome.storage.local.set({ 'prr.consent': { version: 1 } }));
    await says(panel, 'Add a discount for large orders');
    assert.equal(await s.asked(), 3);
    assert.deepEqual(s.errors, []);
  } finally { await s.ctx.close(); }
});

test('signing in opens a new tab, and an open pull request is not loaded again', { skip }, async () => {
  const s = await setup({ answers: each(signedOut) });
  try {
    const panel = await s.open();
    await says(panel, 'Sign in to GitHub to see your inbox.');
    assert.equal(await panel.locator('#inbox .prrv-foot a').getAttribute('target'), '_blank');
    await panel.evaluate(() => {
      chrome.tabs.query = (async () => [{ id: 1, url: 'https://github.com/acme/widgets/pull/42/files' }]) as any;
      chrome.tabs.update = ((async (_id: any, p: any) => { window.__opened.push(p); }) as any);
    });
    await panel.locator('#reviews .prrv-link').click();
    await panel.waitForFunction(() => window.__opened.length === 1);
    assert.deepEqual(await panel.evaluate(() => window.__opened), [{ active: true }]);
  } finally { await s.ctx.close(); }
});

test('a failed remove says so on screen', { skip }, async () => {
  const s = await setup();
  try {
    const panel = await s.open();
    await panel.evaluate(() => { self.PRR_SEEN.remove = async () => { throw new Error('no'); }; });
    await panel.locator('.prrv-remove').click();
    await panel.locator('.prrv-failed', { hasText: 'Could not remove it.' }).waitFor();
  } finally { await s.ctx.close(); }
});

test('a review that leaves Unfinished makes the Inbox ask GitHub again', { skip }, async () => {
  const s = await setup();
  try {
    const panel = await s.open();
    await says(panel, 'Ready to merge');
    const before = await s.asked();
    await s.worker.evaluate(() => self.PRR_SEEN.update({ login: 'ada', owner: 'acme', repo: 'widgets', pr: '42', title: 'Keep the cart total right', total: 0, drawn: [], visit: true }));
    for (let i = 0; i < 50 && (await s.asked()) === before; i++) await panel.waitForTimeout(100);
    assert.equal(await s.asked(), before + 3);
  } finally { await s.ctx.close(); }
});
