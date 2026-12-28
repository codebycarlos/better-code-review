// Ask AI about a comment, with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./ai-support.ts');
const { S, BODY, menu, calls, started, finish, reload } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name: any, setup: any, run: any, options?: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, options));

const panel = (page: import('playwright').Page) => page.locator('.prr-ai').first();
const field = (page: import('playwright').Page) => panel(page).getByLabel('Your question');
const ask = async (page: import('playwright').Page, words: string, count = 1) => {
  await field(page).fill(words);
  await field(page).press('Enter');
  await started(page, count);
};
const open = async (page: import('playwright').Page) => { assert.ok(await menu(page, 'ask'), 'the three dots offer Ask AI'); await field(page).waitFor(); };
const sent = (page: import('playwright').Page, job: string) => page.evaluate((j) => window.fake.jobs[j].input, job);

it('a question goes with the comment as one job, the answer is drawn as text, and so is a further question', {}, async (page: import('playwright').Page) => {
  await open(page);
  await ask(page, 'Is this right?');
  assert.match(await panel(page).textContent(), /AI is writing an answer/);
  const input = await sent(page, 'job1');
  assert.strictEqual(input.request, 'Is this right?');
  assert.strictEqual(input.comments.length, 1);
  assert.strictEqual(input.comments[0].thread.at(-1).body, BODY);
  assert.strictEqual(input.comments[0].path, 'src/a.ts');
  assert.strictEqual(input.comments[0].side, 'RIGHT');
  await finish(page, 'job1', { answer: 'Yes <b>bold</b>, see src/a.ts:12.' });
  await panel(page).locator('.prr-answer').waitFor();
  assert.strictEqual(await panel(page).locator('.prr-answer b').count(), 0);
  assert.match(await panel(page).locator('.prr-answer').textContent(), /<b>bold<\/b>/);
  await ask(page, 'Why?', 2);
  await finish(page, 'job2', { answer: 'Because.' });
  await panel(page).getByText('Because.').waitFor();
  assert.strictEqual(await panel(page).locator('.prr-answer').count(), 2);
  assert.strictEqual(await calls(page, 'ai.ask'), 2);
  assert.strictEqual(await calls(page, 'comment_update'), 0);
  assert.strictEqual(await page.evaluate(() => window.fake.rows[0].body), BODY);
});

it('Cancel stops the job and keeps the question', {}, async (page: import('playwright').Page) => {
  await open(page);
  await ask(page, 'Is this right?');
  await panel(page).getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => window.fake.calls.includes('ai.cancel'));
  assert.strictEqual(await field(page).inputValue(), 'Is this right?');
});

it('a double press asks once', {}, async (page: import('playwright').Page) => {
  await open(page);
  await field(page).fill('Once?');
  await panel(page).locator('form').evaluate((form) => { (form as HTMLFormElement).requestSubmit(); (form as HTMLFormElement).requestSubmit(); });
  await page.waitForTimeout(300);
  assert.strictEqual(await calls(page, 'ai.ask'), 1);
});

it('close and reopen after a reload finds the answer, without asking again', {}, async (page: import('playwright').Page) => {
  await open(page);
  await ask(page, 'Is this right?');
  await panel(page).getByRole('button', { name: 'Close' }).click();
  assert.strictEqual(await page.locator('.prr-ai').count(), 0);
  await reload(page);
  await open(page);
  await panel(page).getByText(/AI is writing an answer/).waitFor();
  await finish(page, 'job1', { answer: 'Yes.' });
  await panel(page).locator('.prr-answer').waitFor();
  await reload(page);
  await open(page);
  await panel(page).locator('.prr-answer').waitFor();
  assert.match(await panel(page).textContent(), /Is this right\?.*Yes\./);
  assert.strictEqual(await calls(page, 'ai.ask'), 1);
});

it('with the Ask switch off there is no entry and nothing starts', { settings: { ask: false } }, async (page: import('playwright').Page) => {
  assert.strictEqual(await menu(page, 'ask'), false);
  assert.ok(await menu(page, 'improve'));
  assert.strictEqual(await calls(page, 'ai.ask'), 0);
});
