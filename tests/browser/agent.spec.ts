// Explain and Address from the agent menu, against the stand-in agent.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const open = async (page: import('playwright').Page, item: string) => {
  await A.arrange(page, 'waiting');
  await page.getByRole('button', { name: / actions, / }).first().click();
  await page.locator('.prr-agent:popover-open [data-item="' + item + '"]').click();
};

test('Explain shows the answer under the comment, and Dismiss removes it', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'explain');
  await page.getByText(/is explaining/).waitFor();
  await A.started(page);
  await page.evaluate(() => {
    const job = Object.values((window as any).fake.jobs).at(-1) as any;
    Object.assign(job.reply, { state: 'done', result: { ok: true, output: { results: [{ key: job.input.comments[0].key, text: 'It guards an empty list.' }] } } });
  });
  await page.clock.runFor(600);
  await page.getByText('It guards an empty list.').waitFor();
  assert.ok(await page.getByText('only visible to you').isVisible());
  await page.getByRole('button', { name: /^Dismiss: Explanation/ }).click();
  await page.getByText('It guards an empty list.').waitFor({ state: 'detached' });
}));

test('Address runs once, sets Addressed and shows the commit', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'address');
  await page.getByText(/is addressing this/).waitFor();
  await page.waitForFunction(() => (window as any).fake.run);
  await page.evaluate(() => {
    const run = (window as any).fake.run;
    Object.assign(run, { state: 'done', results: [{ key: run.keys[0], outcome: 'addressed', note: 'Guarded the empty list.', reply: null, error: null }],
      commits: [{ hash: 'a'.repeat(40), title: 'Guard the empty list', description: '', url: 'https://github.com/o/r/commit/' + 'a'.repeat(40) }] });
  });
  await page.clock.runFor(6000);
  await page.getByText('Guarded the empty list.').waitFor();
  assert.ok(await page.getByRole('link', { name: 'Guard the empty list' }).isVisible());
  await page.getByRole('button', { name: /Status: Addressed/ }).first().waitFor();
}));

test('Stop before a commit changes nothing', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'address');
  await page.waitForFunction(() => (window as any).fake.run);
  await page.getByRole('button', { name: 'Stop: Address' }).click();
  await page.clock.runFor(6000);
  await page.getByText('Stopped. Nothing changed').waitFor();
}));

test('Stop after a commit offers Revert, which undoes it', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'address');
  await page.waitForFunction(() => (window as any).fake.run);
  await page.evaluate(() => Object.assign((window as any).fake.run, { commits: [{ hash: 'a'.repeat(40), title: 'Guard the empty list', description: '', url: 'https://github.com/o/r/commit/' + 'a'.repeat(40) }] }));
  await page.getByRole('button', { name: 'Stop: Address' }).click();
  // the dialog's buttons sit in a closed shadow root: the keyboard reaches them, from Leave it to Revert
  await page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
  await page.clock.runFor(200);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.clock.runFor(2000);
  await page.getByText('Reverted', { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(() => (window as any).fake.calls.filter((c: string) => c === 'revert').length), 1);
}));

test('Marked comments addresses every marked comment in one run, with one row', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await page.getByRole('button', { name: 'Test AI actions', exact: true }).click();
  await page.locator('[data-item="marked"]').click();
  await page.waitForFunction(() => (window as any).fake.run);
  await page.locator('[data-prr-bulk]').getByText('is working on the marked comments').waitFor();
  const keys = await page.evaluate(() => (window as any).fake.run.keys.length);
  assert.ok(keys > 0);
  assert.equal(await page.evaluate(() => (window as any).fake.calls.filter((c: string) => c === 'ai.address').length), 1);
}, { extra: '<div class="pr-toolbar"><button type="button" class="js-reviews-toggle">Submit review</button></div>' }));
