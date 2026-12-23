// Ask AI about a comment, with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./ai-support.js');
const { S, HEAD, BODY, menu, calls, started, finish, reload } = A;

let browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name, setup, run, options) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, options));

const panel = (page) => page.locator('.prr-ai').first();
const field = (page) => panel(page).getByLabel('Your question');
const ask = async (page, words, count = 1) => {
  await field(page).fill(words);
  await field(page).press('Enter');
  await started(page, count);
};
const open = async (page) => { assert.ok(await menu(page, 'ask'), 'the three dots offer Ask AI'); await field(page).waitFor(); };
const SUPPLIED = { supplied: [{ path: 'src/a.ts', from: 1, to: 20 }] };

it('a question, the answer as text with a link only to a supplied line, and a further question', {}, async (page) => {
  await page.evaluate((head) => { self.PRR.anchors.head = () => head; }, HEAD);
  await open(page);
  await ask(page, 'Is this right?');
  assert.match(await panel(page).textContent(), /AI is writing an answer/);
  await finish(page, 'job1', { answer: 'Yes <b>bold</b>, see src/a.ts:12.' }, SUPPLIED);
  await panel(page).locator('.prr-answer').waitFor();
  assert.strictEqual(await panel(page).locator('.prr-answer b').count(), 0);
  assert.match(await panel(page).locator('.prr-answer').textContent(), /<b>bold<\/b>/);
  const links = await panel(page).locator('.prr-answer a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
  assert.deepStrictEqual(links, ['https://github.com/acme/widgets/blob/' + HEAD + '/src/a.ts#L12']);
  await ask(page, 'Why?', 2);
  await finish(page, 'job2', { answer: 'Because.' }, SUPPLIED);
  await panel(page).getByText('Because.').waitFor();
  assert.strictEqual(await panel(page).locator('.prr-answer').count(), 2);
  assert.strictEqual(await calls(page, 'comment_update'), 0);
  assert.strictEqual(await page.evaluate(() => window.fake.rows[0].body), BODY);
});

it('a line the AI was not given is refused and the question is kept', {}, async (page) => {
  await open(page);
  await ask(page, 'Is this right?');
  await finish(page, 'job1', { answer: 'See src/other.ts:900.' }, SUPPLIED);
  await panel(page).getByText('The AI\u2019s answer could not be used. Your comment has not changed.').waitFor();
  assert.strictEqual(await field(page).inputValue(), 'Is this right?');
  assert.strictEqual(await panel(page).locator('.prr-answer').count(), 0);
});

it('a double press asks once', {}, async (page) => {
  await open(page);
  await field(page).fill('Once?');
  await panel(page).locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
  await page.waitForTimeout(300);
  assert.strictEqual(await calls(page, 'ai_start'), 1);
});

it('close and reopen after a reload finds the answer, without asking again', {}, async (page) => {
  await open(page);
  await ask(page, 'Is this right?');
  await panel(page).getByRole('button', { name: 'Close' }).click();
  assert.strictEqual(await page.locator('.prr-ai').count(), 0);
  await reload(page);
  await open(page);
  await panel(page).getByText(/AI is writing an answer/).waitFor();
  await finish(page, 'job1', { answer: 'Yes.' }, SUPPLIED);
  await panel(page).locator('.prr-answer').waitFor();
  await reload(page);
  await open(page);
  await panel(page).locator('.prr-answer').waitFor();
  assert.match(await panel(page).textContent(), /Is this right\?.*Yes\./);
  assert.strictEqual(await calls(page, 'ai_start'), 1);
});

it('a failure keeps the question', {}, async (page) => {
  await open(page);
  await ask(page, 'Is this right?');
  await page.evaluate(() => Object.assign(window.fake.jobs.job1.reply, { job_state: 'failed', code: 'timeout' }));
  await panel(page).getByText('The AI took too long. Your comment has not changed.').waitFor();
  assert.strictEqual(await field(page).inputValue(), 'Is this right?');
});

it('with the Ask switch off there is no entry and nothing starts', { settings: { ask: false } }, async (page) => {
  assert.strictEqual(await menu(page, 'ask'), false);
  assert.ok(await menu(page, 'improve'));
  assert.strictEqual(await calls(page, 'ai_start'), 0);
});

test('as shipped, a script of the page cannot read an answer', { skip: S.skip, timeout: 60000 }, async () => {
  const shipped = S.copyExtension({ asShipped: true });
  await A.withPage(await launch(), {}, async (page) => {
    await menu(page, 'ask');
    await page.waitForTimeout(300);
    await page.keyboard.type('Is this right?');
    await page.keyboard.press('Enter');
    await started(page);
    await finish(page, 'job1', { answer: 'SECRET-ANSWER.' });
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => ({
      text: document.documentElement.outerHTML, boxes: Array.from(document.querySelectorAll('textarea, input'), (b) => b.value).join(''),
      roots: Array.from(document.querySelectorAll('[data-prr-block]')).filter((h) => h.shadowRoot).length
    }));
    assert.strictEqual(seen.roots, 0);
    assert.ok(!(seen.text + seen.boxes).includes('SECRET-ANSWER'));
  }, { from: shipped });
});

const active = (page) => page.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return [a.tagName, a.getAttribute('data-at'), a.getAttribute('aria-label')]; });

it('the field you type in stays, with the cursor, while an answer arrives', {}, async (page) => {
  await open(page);
  await ask(page, 'First?');
  await field(page).fill('next words');
  await field(page).evaluate((el) => el.setSelectionRange(4, 4));
  const was = await field(page).elementHandle();
  await finish(page, 'job1', { answer: 'Yes.' });
  await panel(page).getByText('Yes.').waitFor();
  assert.strictEqual(await was.evaluate((el) => el.isConnected && el.selectionStart), 4);
  assert.strictEqual(await field(page).inputValue(), 'next words');
  assert.strictEqual((await active(page))[1], 'question');
  await field(page).press('Enter');
  await started(page, 2);
});

it('Copy is announced, a reference that does not check out is said, and Close puts focus back', {}, async (page) => {
  await open(page);
  await ask(page, 'Where?');
  await finish(page, 'job1', { answer: 'At src/a.ts:12 and src/a.ts:99.' }, SUPPLIED);
  await panel(page).getByText('One reference could not be checked.').waitFor();
  await panel(page).getByRole('button', { name: 'Copy' }).click();
  await page.locator('[data-prr-block] [role="status"]').filter({ hasText: 'Copied' }).first().waitFor({ state: 'attached' });
  await panel(page).getByRole('button', { name: 'Close' }).click();
  assert.strictEqual((await active(page))[0] === 'BODY', false);
});

const WRITTEN = '**Yes**, but only here.\n\n- `find` returns nothing.\n\n```ts\nconst item = find(id); // ' + 'a long line '.repeat(20) + '\n```\n\nSee src/a.ts:12.';
const drawn = (box) => box.evaluate((n) => {
  const pre = n.querySelector('pre');
  return { strong: n.querySelector('strong').textContent, items: n.querySelectorAll('li').length, raw: /\*\*|```/.test(n.textContent),
    scrolls: pre.scrollWidth > pre.clientWidth, inside: pre.getBoundingClientRect().right <= n.closest('.prr-ai').getBoundingClientRect().right };
});
const DRAWN = { strong: 'Yes', items: 1, raw: false, scrolls: true, inside: true };

it('an answer is drawn as markdown, its code scrolls inside the box, and the reference is still a link', {}, async (page) => {
  await page.evaluate((head) => { self.PRR.anchors.head = () => head; }, HEAD);
  await open(page);
  await ask(page, 'Is this right?');
  await finish(page, 'job1', { answer: WRITTEN }, SUPPLIED);
  const box = panel(page).locator('.prr-answer');
  await box.waitFor();
  assert.deepStrictEqual(await drawn(box), DRAWN);
  assert.deepStrictEqual(await box.locator('a').allTextContents(), ['src/a.ts:12']);
});
