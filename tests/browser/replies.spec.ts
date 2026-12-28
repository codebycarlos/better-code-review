// Draft every reply, saved drafts' prompts and the points a bot hides in its summary. Stand-in helper, headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S, finish } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const BAR = { extra: '<div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes</button></div></div>' };
const it = (name: any, setup: any, run: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, BAR));

// the row of Files changed has no room for a button of its own
const draftAll = async (page: import('playwright').Page, n: number) => {
  await page.locator('.prr-page-actions').getByRole('button', { name: 'Copy prompt' }).click();
  await page.getByRole('menuitem', { name: new RegExp('^Draft replies with AI\\s*' + n + '\\b') }).click();
};

it('twelve comments give two AI calls and twelve drafts or reasons; no send all', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', {}, 12);
  await draftAll(page, 12);
  await page.waitForFunction(() => Object.keys(window.fake.jobs).length === 2);
  const jobs = await page.evaluate(() => Object.entries(window.fake.jobs).map(([id, j]) => [id, (j as any).input.comments.map((f: any) => f.id)]));
  assert.deepStrictEqual(jobs.map(([, ids]) => ids.length).sort((a: number, b: number) => a - b), [2, 10]);
  for (const [job, ids] of jobs) {
    // the first of each call is left out of the answer: it fails alone
    const given = Object.fromEntries(ids.slice(1).map((id: string) => [String(id), { view: 'disagrees', state: 'answered', reply: 'No change needed for ' + id + '.', proof: [], note: '' }]));
    await finish(page, job, { replies: given });
  }
  await page.waitForFunction(() => Object.keys(window.fake.drafts).length >= 10);
  assert.strictEqual(await page.evaluate(() => Object.keys(window.fake.drafts).length), 10);
  assert.strictEqual(await page.getByRole('button', { name: /send all|reply all/i }).count(), 0);
  assert.strictEqual(await page.evaluate(() => window.fake.sends.length), 0);
});

it('Copy prompt names no command, and asks for the drafts in the session', {}, async (page: import('playwright').Page) => {
  const got = await page.evaluate(() => {
    const data = { repo: 'acme/widgets', pr: 42, comments: [{ id: 7, path: 'a.ts', line: 1, author: 'sam-k', body: 'x', replies: [] }] };
    return ['reply', 'address'].map((kind) => self.PRR_PROMPTS.build(kind, data));
  });
  got.forEach((prompt) => assert.doesNotMatch(prompt, /reply save/));
  assert.match(got[0], /Give me each draft here\./);
});

it('on your own pull request the header says drafting, then how many drafts wait, and nothing is sent', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', {}, 3);
  await draftAll(page, 3);
  // the paragraph, not the text alone: the screen reader announcer repeats the same words a moment later
  const header = (words: string) => page.locator('p', { hasText: new RegExp('^' + words.replace(/\./g, '\\.') + '$') });
  await header('Drafting 3 replies').waitFor();
  await page.waitForFunction(() => Object.keys(window.fake.jobs).length === 1);
  const ids = await page.evaluate(() => window.fake.jobs.job1.input.comments.map((f: any) => f.id));
  await finish(page, 'job1', { replies: Object.fromEntries(ids.map((id: any) => [String(id), { view: 'disagrees', state: 'answered', reply: 'No change needed.', proof: [], note: '' }])) });
  await header('3 draft replies to check. None are sent until you press Reply.').waitFor();
  assert.strictEqual(await header('Drafting 3 replies').count(), 0);
  assert.strictEqual(await page.evaluate(() => window.fake.sends.length), 0);
});
