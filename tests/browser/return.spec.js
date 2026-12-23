// Coming back to a review: is it addressed, Set status on a posted comment, Review new commits. Stand-in helper, headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.js');
const { S, started, finish, calls, reload } = A;

let browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const BAR = { extra: '<div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes</button></div></div>' };
const it = (name, setup, run) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, BAR));

const check = (page) => page.getByRole('button', { name: 'Check with AI if addressed' }).first();
const actions = async (page) => { await page.getByRole('button', { name: 'Actions' }).click(); };

it('the AI\u2019s opinion is one line that changes no status and goes out of date after a push', {}, async (page) => {
  await A.arrange(page, 'posted');
  await check(page).click();
  await started(page);
  await finish(page, 'job1', { answer: 'addressed', why: 'The guard now runs first.', quote: '+return item ? price : 0;' });
  await page.getByText(/AI review says: looks addressed at ccccccc\. The guard now runs first\./).waitFor();
  assert.strictEqual(await page.evaluate(() => window.fake.data[window.fake.rows[0].node_id].status), undefined);
  assert.strictEqual(await page.evaluate(() => window.fake.sends.length + window.fake.updates.length), 0);
  await page.evaluate(() => { window.fake.since = { head: 'e'.repeat(40) }; });
  await reload(page);
  await page.getByText(/AI review said: looks addressed at ccccccc\./).waitFor();
});

it('addressed without a quote from the changed lines is unsure', {}, async (page) => {
  await A.arrange(page, 'posted');
  await check(page).click();
  await started(page);
  await finish(page, 'job1', { answer: 'addressed', why: 'Trust me.', quote: 'nothing of the sort' });
  await page.getByText(/AI review could not tell\./).waitFor();
});

it('nothing near the comment changed: the AI is not asked', {}, async (page) => {
  await A.arrange(page, 'posted', { since: { changed: false } });
  await check(page).click();
  await page.getByText(/Nothing near this comment has changed/).waitFor();
  assert.strictEqual(await calls(page, 'ai_start'), 0);
});

it('Set status offers Addressed and Clear status, with AI switched off too', { settings: { check_ai: false } }, async (page) => {
  await A.arrange(page, 'posted');
  assert.strictEqual(await check(page).count(), 0);
  await page.getByRole('button', { name: 'Set status' }).first().click();
  await page.getByRole('menuitem', { name: /Addressed/ }).click();
  await page.getByRole('button', { name: /Status: Addressed|Addressed/ }).first().click();
  await page.getByRole('menuitem', { name: /Clear status/ }).waitFor();
});

it('Actions checks every posted comment, and Review new commits sends only a flag', {}, async (page) => {
  await A.arrange(page, 'posted');
  await actions(page);
  await page.getByRole('menuitem', { name: /Check with AI what was addressed/ }).waitFor();
  await page.getByRole('menuitem', { name: /Review new commits/ }).click();
  await page.waitForFunction(() => window.fake.started.length === 1);
  const sent = await page.evaluate(() => window.fake.started[0]);
  assert.strictEqual(sent.since_review, true);
  assert.ok(!('prompt' in sent) && !('since' in sent));
});

it('after a force push it says the whole pull request is reviewed', {}, async (page) => {
  await A.arrange(page, 'posted', { since: { forced: true, commits: 0 } });
  await actions(page);
  await page.getByText('The history changed, so this reviews the whole pull request.').waitFor();
});

it('a review command with no {since} hides Review new commits', {}, async (page) => {
  await A.arrange(page, 'posted', { since: { command: false } });
  await actions(page);
  assert.strictEqual(await page.getByRole('menuitem', { name: /Review new commits/ }).count(), 0);
});
