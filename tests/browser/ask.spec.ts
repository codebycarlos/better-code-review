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

it('with no old helper on the computer, Improve with AI and Ask AI are still offered and send', { helper: 'absent' }, async (page: import('playwright').Page) => {
  const keys = await page.evaluate(() => self.PRR.actions.items(self.PRR.block.hit(self.PRR.block.onPage()[0].container)!).map((i) => i.key));
  assert.ok(keys.includes('improve'), 'the three dots offer Improve with AI');
  await open(page);
  await ask(page, 'Is this right?', 1);
  assert.strictEqual(await calls(page, 'ai.ask'), 1);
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

it('a failure keeps the question', {}, async (page: import('playwright').Page) => {
  await open(page);
  await ask(page, 'Is this right?');
  await finish(page, 'job1', null, { ok: false, state: 'timeout' });
  await panel(page).getByText('The AI took too long. Ask again.').waitFor();
  assert.strictEqual(await field(page).inputValue(), 'Is this right?');
});

it('with the Ask switch off there is no entry and nothing starts', { settings: { ask: false } }, async (page: import('playwright').Page) => {
  assert.strictEqual(await menu(page, 'ask'), false);
  assert.ok(await menu(page, 'improve'));
  assert.strictEqual(await calls(page, 'ai.ask'), 0);
});

test('as shipped, a script of the page cannot read an answer', { skip: S.skip, timeout: 60000 }, async () => {
  const shipped = S.copyExtension({ asShipped: true });
  await A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
    await menu(page, 'ask');
    await page.waitForTimeout(300);
    await page.keyboard.type('Is this right?');
    await page.keyboard.press('Enter');
    await started(page);
    await finish(page, 'job1', { answer: 'SECRET-ANSWER.' });
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => ({
      text: document.documentElement.outerHTML, boxes: Array.from(document.querySelectorAll('textarea, input'), (b) => ((b as HTMLElement) as HTMLInputElement).value).join(''),
      roots: Array.from(document.querySelectorAll('[data-prr-block]')).filter((h) => h.shadowRoot).length
    }));
    assert.strictEqual(seen.roots, 0);
    assert.ok(!(seen.text + seen.boxes).includes('SECRET-ANSWER'));
  }, { from: shipped });
});

const active = (page: import('playwright').Page) => page.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return [a!.tagName, a!.getAttribute('data-at'), a!.getAttribute('aria-label')]; });

it('the field you type in stays, with the cursor, while an answer arrives', {}, async (page: import('playwright').Page) => {
  await open(page);
  await ask(page, 'First?');
  await field(page).fill('next words');
  await field(page).evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(4, 4));
  const was = await field(page).elementHandle();
  await finish(page, 'job1', { answer: 'Yes.' });
  await panel(page).getByText('Yes.').waitFor();
  assert.strictEqual(await was.evaluate((el) => el.isConnected && (el as HTMLTextAreaElement).selectionStart), 4);
  assert.strictEqual(await field(page).inputValue(), 'next words');
  assert.strictEqual((await active(page))[1], 'question');
  await field(page).press('Enter');
  await started(page, 2);
});

it('Copy is announced, and Close puts focus back', {}, async (page: import('playwright').Page) => {
  await open(page);
  await ask(page, 'Where?');
  await finish(page, 'job1', { answer: 'At src/a.ts:12.' });
  await panel(page).getByRole('button', { name: 'Copy' }).click();
  await page.locator('[data-prr-block] [role="status"]').filter({ hasText: 'Copied' }).first().waitFor({ state: 'attached' });
  await panel(page).getByRole('button', { name: 'Close' }).click();
  assert.strictEqual((await active(page))[0] === 'BODY', false);
});

const WRITTEN = '**Yes**, but only here.\n\n- `find` returns nothing.\n\n```ts\nconst item = find(id); // ' + 'a long line '.repeat(20) + '\n```\n\nSee src/a.ts:12.';
const drawn = (box: any) => box.evaluate((n: any) => {
  const pre = n.querySelector('pre');
  return { strong: n.querySelector('strong').textContent, items: n.querySelectorAll('li').length, raw: /\*\*|```/.test(n.textContent),
    scrolls: pre.scrollWidth > pre.clientWidth, inside: pre.getBoundingClientRect().right <= n.closest('.prr-ai').getBoundingClientRect().right };
});
const DRAWN = { strong: 'Yes', items: 1, raw: false, scrolls: true, inside: true };

it('an answer is drawn as markdown and its code scrolls inside the box', {}, async (page: import('playwright').Page) => {
  await open(page);
  await ask(page, 'Is this right?');
  await finish(page, 'job1', { answer: WRITTEN });
  const box = panel(page).locator('.prr-answer');
  await box.waitFor();
  assert.deepStrictEqual(await drawn(box), DRAWN);
});
