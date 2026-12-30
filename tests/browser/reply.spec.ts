// Draft reply, with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S, started, finish, calls } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name: any, setup: any, run: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run));

const aiActions = (page: import('playwright').Page) => page.getByRole('button', { name: / actions, / }).first();
const draftButton = (page: import('playwright').Page) => page.locator('.prr-agent:popover-open [data-item="draft"]');

it('Draft reply saves a pending reply', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await aiActions(page).click();
  await draftButton(page).click();
  await started(page);
  await finish(page, 'job1', { reply: 'The guard is in.' });
  await page.clock.runFor(1500);
  await page.getByText('The guard is in.').waitFor();
  assert.strictEqual(await calls(page, 'reply_pending'), 1);
});

for (const [name, answer] of [['failed', 'return { ok: false, state: "host-error" };'], ['is slow', 'await new Promise((r) => setTimeout(r, 4000));']]) {
}

const sent = (page: import('playwright').Page) => page.evaluate(() => Object.values(window.fake.jobs).map((job) => (job as any).input));
