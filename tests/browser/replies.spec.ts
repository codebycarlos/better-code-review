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
const draftAll = async (page: import('playwright').Page, name: string) => {
  await page.getByRole('button', { name: 'Review tools' }).click();
  await page.getByRole('menuitem', { name }).click();
};

it('twelve comments give two AI calls and twelve drafts or reasons; no send all', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', {}, 12);
  await draftAll(page, 'Draft 12 replies with AI');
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

const SUMMARY = '<div class="timeline-comment"><a class="author">coderabbitai</a><div class="js-comment-body"><details><summary>Nitpick comments (2)</summary><blockquote>' +
  '<details><summary>src/cart/total.ts (2)</summary><blockquote><p><code>12-14</code>: <strong>Check the item exists.</strong></p><p>It can be missing.</p>' +
  '<p><code>40</code>: <strong>Unused branch.</strong></p></blockquote></details></blockquote></details></div></div>';

it('the points inside a bot summary are listed under it, closed, with Copy prompt and no Draft reply', {}, async (page: import('playwright').Page) => {
  await page.evaluate((html: string) => document.body.insertAdjacentHTML('afterbegin', html), SUMMARY);
  await A.arrange(page, 'waiting');
  const summary = page.getByText('2 more points folded inside this summary');
  await summary.waitFor();
  const list = page.locator('.prr-points');
  assert.strictEqual(await list.getAttribute('open'), null);
  await summary.click();
  assert.strictEqual(await list.getByRole('button', { name: /Draft reply/ }).count(), 0);
  await list.getByRole('button', { name: 'Copy prompt, src/cart/total.ts:12' }).click();
  await list.getByRole('menuitem', { name: /Prompt to address this point/ }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /Check the item exists\./);
  assert.doesNotMatch(copied, /reply save/);
  assert.match(copied, /change the code to address it/);
  await page.evaluate(() => { self.PRR.block.redraw(); self.PRR.block.reset(); self.PRR.loop.schedule(); });
  await page.waitForTimeout(1200);
  assert.strictEqual(await page.locator('.prr-points').count(), 1);
});

it('on your own pull request the header says drafting, then how many drafts wait, and nothing is sent', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', {}, 3);
  await draftAll(page, 'Draft 3 replies with AI');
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

it('Draft replies includes a comment marked Addressed, and leaves its status alone', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', {}, 2);
  const node = await page.evaluate(async () => {
    const first = window.fake.rows[0].node_id;
    window.fake.data = { [first]: { status: 'addressed' } };
    await self.PRR.block.refresh();
    self.PRR.loop.schedule();
    return first;
  });
  await draftAll(page, 'Draft 2 replies with AI');
  await page.waitForFunction(() => Object.keys(window.fake.jobs).length === 1);
  assert.strictEqual(await page.evaluate(() => window.fake.jobs.job1.input.comments.length), 2);
  assert.strictEqual(await page.evaluate((n: string) => window.fake.data[n].status, node), 'addressed');
});

it('drafting them all draws the page once for each step, not once a comment', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', {}, 12);
  await page.evaluate(() => { const w = window as any, real = self.PRR.block.redraw; w.draws = 0; self.PRR.block.redraw = () => { w.draws++; real(); }; });
  await page.evaluate(() => { self.PRR.reply.draftAll(); });
  await page.waitForFunction(() => Object.keys(window.fake.jobs).length === 2);
  assert.ok(await page.evaluate(() => (window as any).draws) <= 3, 'started in ' + await page.evaluate(() => (window as any).draws) + ' draws');
  await page.evaluate(() => { (window as any).draws = 0; });
  const jobs = await page.evaluate(() => Object.entries(window.fake.jobs).map(([id, j]) => [id, (j as any).input.comments.map((f: any) => f.id)]));
  for (const [job, ids] of jobs) await finish(page, job, { replies: Object.fromEntries(ids.map((id: string) => [String(id), { view: 'disagrees', state: 'answered', reply: 'No change needed.', proof: [], note: '' }])) });
  await page.waitForTimeout(1000);
  assert.ok(await page.evaluate(() => (window as any).draws) <= 6, 'answered in ' + await page.evaluate(() => (window as any).draws) + ' draws');
});
