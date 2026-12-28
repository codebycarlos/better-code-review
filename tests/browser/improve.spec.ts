// Improve with AI, with a stand-in provider and GitHub's edit box. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./ai-support.ts');
const { S, BODY, SUGGESTION, menu, calls, started, finish, reload, boxed } = A;

let browser: any;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name: string, setup: any, run: any, options?: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, options));

const panel = (page: import('playwright').Page) => page.locator('.prr-ai').first();
const suggestion = (page: import('playwright').Page) => panel(page).locator('textarea');
const press = (page: import('playwright').Page, name: string) => panel(page).getByRole('button', { name, exact: true, includeHidden: true }).click();
const run = async (page: import('playwright').Page, instruction?: any) => {
  assert.ok(await menu(page, 'improve'), 'the three dots offer Improve with AI');
  if (instruction) await panel(page).getByLabel('Tell the AI what to change').fill(instruction);
  await press(page, 'Improve with AI');
  await started(page);
};
const PUT = 'Put in comment box';
const DONE = 'The text is in GitHub\u2019s box.';
const suggested = async (page: import('playwright').Page) => { await run(page); await finish(page, 'job1', { comment: SUGGESTION }); await suggestion(page).waitFor(); };

for (const [name, fixture, suffix] of [['classic', 'classic-files-pending.html', '/files'], ['new Files changed', 'react-pending-real.html', '/changes']]) {
  it(name + ': one press is one job, and the suggestion goes into GitHub\u2019s box', {}, async (page: import('playwright').Page, rows: any) => {
    await run(page, 'friendlier');
    assert.match(await panel(page).textContent(), /AI is writing a suggestion\. You can carry on\./);
    const input = await page.evaluate(() => window.fake.jobs.job1.input);
    assert.deepStrictEqual([input.request, input.pr.url, input.comments.length], ['friendlier', 'https://github.com/acme/widgets/pull/42', 1]);
    assert.deepStrictEqual([input.comments[0].key, input.comments[0].thread.at(-1).body], [rows[0].node_id, BODY]);
    await finish(page, 'job1', { comment: SUGGESTION });
    await suggestion(page).waitFor();
    assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
    assert.match(await panel(page).textContent(), /AI suggestion.*Your comment has not changed yet/);
    assert.deepStrictEqual(await boxed(page), suffix === '/files' ? [] : [BODY]);   // no edit box is opened to read the text
    await press(page, PUT);
    await panel(page).getByText(DONE).waitFor();
    assert.deepStrictEqual(await boxed(page), [SUGGESTION]);
    assert.strictEqual(await calls(page, 'ai.improve'), 1);
    assert.strictEqual(await calls(page, 'comment_update'), 0);
  }, { fixture, suffix });
}

it('Ready is set only once GitHub holds the text, and Cancel offers the suggestion again', {}, async (page: import('playwright').Page, rows: any) => {
  const node = rows[0].node_id;
  const status = () => page.evaluate((n: number) => (window.fake.data[n] || {}).status, node);
  // GitHub's Cancel puts the saved text back and hides the form
  const shut = () => page.evaluate((body: string) => { const form = document.querySelector('form.js-comment-update'); form!.querySelector('textarea')!.value = body; (form as HTMLElement)!.style.display = 'none'; }, BODY);
  await suggested(page);
  await press(page, PUT);
  await panel(page).getByText(DONE).waitFor();
  assert.notStrictEqual(await status(), 'ready');
  await shut();
  await suggestion(page).waitFor({ timeout: 10000 });
  assert.notStrictEqual(await status(), 'ready');
  await press(page, PUT);
  await panel(page).getByText(DONE).waitFor();
  await page.evaluate((text: string) => { window.fake.rows[0].body = text; }, SUGGESTION);
  await shut();
  await page.waitForFunction((n: number) => window.fake.data[n].status === 'ready', node);
  await page.getByText(DONE).waitFor({ state: 'detached' });
});

it('the hidden mark is never sent or shown and is put back in the box', {}, async (page: import('playwright').Page) => {
  await page.evaluate((body: string) => { (window as any).__fixtureRaw = body; }, BODY + '\n\n<!-- pr-review:1 k1 f1 -->');
  await suggested(page);
  assert.doesNotMatch(await suggestion(page).inputValue(), /<!--/);
  await press(page, PUT);
  await panel(page).getByText(DONE).waitFor();
  assert.deepStrictEqual(await boxed(page), [SUGGESTION + '\n\n<!-- pr-review:1 k1 f1 -->']);
});

it('a second Improve while one runs starts no second job', {}, async (page: import('playwright').Page) => {
  await run(page);
  await menu(page, 'improve');
  await page.waitForTimeout(200);
  assert.strictEqual(await calls(page, 'ai.improve'), 1);
});

it('a comment edited since the suggestion is left as it is', {}, async (page: import('playwright').Page) => {
  await suggested(page);
  await page.evaluate(() => { (window as any).__fixtureRaw = 'I rewrote it myself.'; });
  await press(page, PUT);
  await panel(page).getByText('Your comment changed since this suggestion, so nothing was changed.').waitFor();
  assert.deepStrictEqual(await boxed(page), ['I rewrote it myself.']);
  assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
});

it('a review submitted during a run: nothing is written', {}, async (page: import('playwright').Page) => {
  await run(page);
  await finish(page, 'job1', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await page.evaluate(() => { window.fake.rows[0].pending = false; self.PRR.block.reset(); self.PRR.loop.schedule(); });
  await suggestion(page).waitFor();
  await press(page, PUT);
  await page.waitForTimeout(500);
  assert.deepStrictEqual(await boxed(page), []);
});

for (const [name, result, words] of [
  ['timeout', { ok: false, state: 'timeout' }, 'The AI took too long. Your comment has not changed.'],
  ['the provider says why', { ok: false, state: 'failed', detail: 'Please log in.' }, 'Please log in.'],
  ['an answer that was refused', { ok: true, output: { results: [] } }, 'The AI\u2019s answer could not be used. Your comment has not changed.']
] as [string, any, string][]) {
  it('failure, ' + name + ': says so, keeps the instruction, writes nothing', {}, async (page: import('playwright').Page) => {
    await run(page, 'shorter');
    await page.evaluate((r: any) => Object.assign(window.fake.jobs.job1.reply, { state: 'done', result: r }), result);
    await panel(page).getByText(words).waitFor();
    assert.strictEqual(await panel(page).getByLabel('Tell the AI what to change').inputValue(), 'shorter');
    assert.deepStrictEqual(await boxed(page), []);
    assert.strictEqual(await panel(page).getByRole('button', { name: 'Try again', exact: true, includeHidden: true }).count(), 1);
  });
}

it('Cancel stops the job and Close hides the suggestion and keeps it', {}, async (page: import('playwright').Page, rows: any) => {
  await run(page);
  await press(page, 'Cancel');
  await page.waitForFunction(() => window.fake.jobs.job1.reply.state === 'done');
  await press(page, 'Improve with AI');
  await started(page, 2);
  await finish(page, 'job2', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await suggestion(page).fill('My own words.');
  await press(page, 'Close');
  assert.strictEqual(await page.locator('.prr-ai').count(), 0);
  assert.ok(await page.evaluate((node: any) => window.fake.data[node].suggestion, rows[0].node_id));
  await menu(page, 'improve');
  assert.strictEqual(await suggestion(page).inputValue(), 'My own words.');
});

it('after a reload a running job is followed and a finished one is shown', {}, async (page: import('playwright').Page) => {
  await run(page);
  await reload(page);
  await panel(page).getByText(/AI is writing a suggestion/).waitFor();
  await finish(page, 'job1', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await reload(page);
  await suggestion(page).waitFor();
  assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
  assert.strictEqual(await calls(page, 'ai.improve'), 1);
});

// three comments of yours on one page: copies of the fixture's one, each with its own id
const SEVERAL = async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const first = self.PRR.block.onPage()[0].container, rows = window.fake.rows;
    for (let i = 1; i < 3; i++) {
      const copy = first.cloneNode(true);
      (copy as HTMLElement).querySelectorAll('[data-prr-block], .prr-label, textarea').forEach((n: any) => n.remove());
      (copy as HTMLElement).id = 'r' + (7000000 + i);
      first.after(copy);
      rows.push(Object.assign({}, rows[0], { id: 7000000 + i, node_id: 'N' + (7000000 + i), thread: 'TX' + i }));
    }
    window.fake.data = Object.fromEntries(rows.slice(0, 1).concat(rows.slice(-2)).map((r: any) => [r.node_id, { status: 'improve' }]));
    window.fake.boxes();
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  });
  await page.waitForFunction(() => self.PRR.block.state().data && self.PRR.ai.marked() === 3 && self.PRR.ai.flags().improve);
};

it('Improve all marked comments is one AI call, each suggestion under its own comment, none applied', {}, async (page: import('playwright').Page) => {
  await SEVERAL(page);
  await page.evaluate(() => { self.PRR.ai.improveAll(); });
  await started(page);
  assert.strictEqual(await page.evaluate(() => window.fake.jobs.job1.input.comments.length), 3);
  await finish(page, 'job1', { comment: SUGGESTION });
  await page.locator('.prr-ai textarea').nth(2).waitFor();
  assert.strictEqual(await page.locator('[data-prr-block] .prr-ai').count(), 3);
  assert.strictEqual(await calls(page, 'ai.improve'), 1);
  assert.deepStrictEqual(await boxed(page), []);
});

it('cancelling one of several leaves the job running for the rest', {}, async (page: import('playwright').Page) => {
  await SEVERAL(page);
  await page.evaluate(() => { self.PRR.ai.improveAll(); });
  await started(page);
  await press(page, 'Cancel');
  assert.strictEqual(await calls(page, 'ai.cancel'), 0);
  await finish(page, 'job1', { comment: SUGGESTION });
  await page.locator('.prr-ai textarea').nth(1).waitFor();
});

for (const [name, setup] of [['the switch off', { settings: { improve: false, ask: false }, data: [{ status: 'improve', suggestion: 'old' }] }],
  ['an AI that does not answer', { command: 'missing', data: [{ status: 'improve', suggestion: 'old' }] }]]) {
  it('with ' + name + ' nothing is drawn and nothing is started', setup, async (page: import('playwright').Page) => {
    assert.strictEqual(await menu(page, 'improve'), false);
    assert.strictEqual(await menu(page, 'ask'), false);
    assert.strictEqual(await page.locator('.prr-ai').count(), 0);
    assert.strictEqual(await page.getByRole('button', { name: /with AI/ }).count(), 0);
    assert.strictEqual(await calls(page, 'ai.improve'), 0);
    if ((setup as any).settings) assert.strictEqual(await calls(page, 'ai.hello'), 0);
  });
}
