// Fixes from the twentieth review, on the content scripts with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S, SUGGESTION, menu, started, finish, reload, boxed } = A;

let browser: any;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name: string, run: any, setup = {}) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run));

const panel = (page: import('playwright').Page) => page.locator('.prr-ai').first();
const press = (page: import('playwright').Page, name: string) => panel(page).getByRole('button', { name, exact: true }).click();
const suggested = async (page: import('playwright').Page) => {
  assert.ok(await menu(page, 'improve'));
  await press(page, 'Improve with AI');
  await started(page);
  await finish(page, 'job1', { comment: SUGGESTION });
  await panel(page).locator('textarea').waitFor();
};
it('a suggestion found again after a reload does not replace a comment that has changed since', async (page: import('playwright').Page) => {
  await suggested(page);
  await page.evaluate(() => { window.fake.rows[0].body = 'Rewritten since.'; (window as any).__fixtureRaw = 'Rewritten since.'; });
  await reload(page);
  await panel(page).locator('textarea').waitFor();
  await press(page, 'Put in comment box');
  await panel(page).getByText(/Your comment changed since this suggestion/).waitFor();
  assert.ok(!(await boxed(page)).includes(SUGGESTION));
});

it('a closed suggestion stays closed after a reload, and comes back when asked for', async (page: import('playwright').Page, rows: any) => {
  await suggested(page);
  await panel(page).locator('[data-at="close"]').first().click();
  await page.waitForFunction((n: number) => /=x$/.test(window.fake.data[n].suggestion), rows[0].node_id);
  await reload(page);
  assert.strictEqual(await page.locator('.prr-ai textarea').count(), 0);
  await menu(page, 'improve');
  await panel(page).locator('textarea').waitFor();
  assert.strictEqual(await panel(page).locator('textarea').inputValue(), SUGGESTION);
});

it('a marked comment the page does not show is still sent when its saved text is read', async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const row = Object.assign({}, window.fake.rows[0], { id: 9001, node_id: 'Z9', thread: 'TZ9', body: 'Off the page.' });
    window.fake.rows.push(row);
    window.fake.data.Z9 = { status: 'improve' };
  });
  await page.evaluate(() => { self.PRR.ai.improveAll(); });
  await started(page);
  assert.deepStrictEqual(await page.evaluate(() => window.fake.jobs.job1.input.comments.map((c: any) => c.key)), ['Z9']);
});

it('a question about the page you left is cancelled', async (page: import('playwright').Page) => {
  const answer = await page.evaluate(async () => {
    const asked = self.PRRUI.confirm.ask({ title: 'Submit?', lines: [] });
    history.pushState({}, '', '/acme/widgets/pull/43');
    return Promise.race([asked, new Promise((r) => setTimeout(() => r('open'), 2000))]);
  });
  assert.strictEqual(answer, false);
});

it('a note that is too long says the limit and is not saved', async (page: import('playwright').Page) => {
  const out = await page.evaluate(async () => {
    let saves = 0;
    const note = self.PRRUI.privateNote.build({ text: '' }, { save: () => { saves++; return false; }, close() {} } as any);
    document.body.append(note.root);
    note.field.value = 'a'.repeat(4001);
    Array.from(note.root.querySelectorAll('button')).find((b) => b.textContent === 'Save note')!.click();
    await new Promise((r) => setTimeout(r, 100));
    return { saves, text: note.root.textContent };
  });
  assert.strictEqual(out.saves, 0);
  assert.match(out.text, /Notes can be up to 4,000 characters\. This one is 4,001\./);
});
