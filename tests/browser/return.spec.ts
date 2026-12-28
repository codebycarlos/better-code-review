// Coming back to a review: is it addressed, Set status on a posted comment, Review new commits. Stand-in helper, headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S, started, finish, calls, reload } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const BAR = { extra: '<div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes</button></div></div>' };
const it = (name: any, setup: any, run: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, BAR));

const check = (page: import('playwright').Page) => page.getByRole('button', { name: /^Check changes with AI(,|$)/ }).first();
const actions = async (page: import('playwright').Page) => { await page.getByRole('button', { name: 'Review tools' }).click(); };

it('the AI\u2019s opinion is one line that changes no status and goes out of date after a push', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted');
  await check(page).click();
  await started(page);
  await finish(page, 'job1', { answer: 'addressed', why: 'The `guard` now runs first.', quote: '+return item ? price : 0;' });
  await page.getByText(/Looks addressed\. The guard now runs first\./).waitFor();
  assert.strictEqual(await page.locator('.prr-check code').innerText(), 'guard');
  assert.match(await page.locator('.prr-check').innerText(), /mark it as addressed/);
  assert.strictEqual(await page.locator('.prr-check').evaluate((n) => getComputedStyle(n).borderTopWidth + ' ' + getComputedStyle(n).paddingTop), '1px 12px');
  assert.strictEqual(await page.evaluate(() => window.fake.data[window.fake.rows[0].node_id].status), undefined);
  assert.strictEqual(await page.evaluate(() => window.fake.sends.length + window.fake.updates.length), 0);
  await page.evaluate(() => { window.fake.since = { head: 'e'.repeat(40) }; });
  await reload(page);
  await page.getByText('Earlier AI check', { exact: true }).waitFor();
});

it('addressed without a quote from the changed lines is unsure', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted');
  await check(page).click();
  await started(page);
  await finish(page, 'job1', { answer: 'addressed', why: 'Trust me.', quote: 'nothing of the sort' });
  await page.getByText(/AI could not tell\./).waitFor();
});

it('nothing near the comment changed: the AI is not asked', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted', { since: { changed: false } });
  await check(page).click();
  await page.getByText(/Nothing near this comment has changed/).waitFor();
  assert.strictEqual(await calls(page, 'ai.check'), 0);
});

it('a posted comment is marked addressed and opened again from its status, with AI switched off too', { settings: { check_ai: false } }, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted');
  assert.strictEqual(await check(page).count(), 0);
  await page.getByRole('button', { name: /^Status: Open/ }).first().click();
  await page.getByRole('menuitemradio', { name: 'Addressed' }).click();
  await page.getByRole('button', { name: /^Status: Addressed/ }).first().click();
  await page.getByRole('menuitemradio', { name: 'Open' }).click();
  await page.getByRole('button', { name: /^Status: Open/ }).first().waitFor();
});

it('Actions checks every posted comment, and Review new commits sends only a flag', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted');
  await actions(page);
  await page.getByRole('menuitem', { name: /Check changes with AI/ }).waitFor();
  await page.getByRole('menuitem', { name: /Review new commits/ }).click();
  await page.locator('[data-prr-confirm]').waitFor({ state: 'attached' });
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.fake.started.length === 1);
  const sent = await page.evaluate(() => window.fake.started[0]);
  assert.strictEqual(sent.since_review, true);
  assert.ok(!('prompt' in sent) && !('since' in sent));
});

it('after a force push it says the whole pull request is reviewed', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted', { since: { forced: true, commits: 0 } });
  await actions(page);
  await page.getByText('The history changed, so this reviews the whole pull request.').waitFor();
});

it('a review command with no {since} hides Review new commits', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted', { since: { command: false } });
  await actions(page);
  assert.strictEqual(await page.getByRole('menuitem', { name: /Review new commits/ }).count(), 0);
});

it('check all leaves out a comment marked Addressed, and one already answered for these commits', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted', {}, 4);
  await page.evaluate(() => {
    const [a, b] = window.fake.rows;
    window.fake.data = { [a.node_id]: { status: 'addressed' }, [b.node_id]: { ai: { answer: 'partly', why: 'x', sha: 'c'.repeat(40) } } };
  });
  await reload(page);
  await page.evaluate(() => { self.PRR.reply.checkAll(); });
  await started(page, 2);
  await page.waitForTimeout(500);
  assert.strictEqual(await calls(page, 'ai.check'), 2);
  assert.strictEqual(await calls(page, 'reply_facts'), 1);
});

it('after check all, answers on comments not drawn here are counted with a way to them', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted', {}, 12);
  const drawn = await page.evaluate(() => self.PRR.block.onPage().filter((p) => !p.issue).length);
  await page.evaluate(() => { self.PRR.reply.checkAll(); });
  for (let n = 1; n <= 12; n++) {
    await started(page, n);
    await finish(page, 'job' + n, { answer: 'not_addressed', why: 'Same.', quote: '' });
  }
  await page.getByText(/Not addressed yet\./).first().waitFor();
  assert.strictEqual(await page.getByText(/mark it as addressed/).count(), 0);
  await page.getByText(new RegExp((12 - drawn) + ' answers are on comments not shown here')).waitFor();
  assert.strictEqual(await page.getByRole('link', { name: 'See Conversation' }).getAttribute('href'), 'https://github.com/acme/widgets/pull/42');
});

for (const [name, value] of [['finishes', { answer: 'unsure', why: 'x', quote: '' }], ['fails', null]]) {
  it('focus stays on the check when Check with AI ' + name, {}, async (page: import('playwright').Page) => {
    await A.arrange(page, 'posted');
    await check(page).click();
    await started(page);
    await finish(page, 'job1', value, value ? undefined : { ok: false, state: 'failed', detail: 'No.' });
    await page.getByRole('button', { name: /^Check changes with AI(,|$)/ }).or(page.locator('.prr-check')).first().waitFor();
    await page.waitForTimeout(500);
    assert.strictEqual(await page.evaluate(() => { let n = document.activeElement; while (n && n.shadowRoot) n = n.shadowRoot.activeElement; return !!n && n !== document.body && n.tagName === 'BUTTON'; }), true);
  });
}

it('a closed AI check can be shown again without asking the AI again', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'posted');
  await check(page).click();
  await started(page);
  await finish(page, 'job1', { answer: 'addressed', why: 'The `guard` now runs first.', quote: '+return item ? price : 0;' });
  await page.getByText(/Looks addressed/).waitFor();
  await page.locator('.prr-check button[data-at="close"]').click();
  await page.locator('.prr-check').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /^Show AI check/ }).first().click();
  await page.getByText(/Looks addressed/).waitFor();
  assert.strictEqual(await calls(page, 'ai.check'), 1);
});
