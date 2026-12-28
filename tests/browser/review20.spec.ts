// Fixes from the twentieth review, on the content scripts with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S, SUGGESTION, menu, calls, started, finish, reload, boxed } = A;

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

it('a helper that does not answer the check takes no button away', async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const real = Date.now;
    Date.now = () => real() + 120000;
    window.fake.command = 'silent';
    self.PRR.loop.schedule();
  });
  await page.waitForTimeout(800);
  assert.ok(await calls(page, 'ai.hello') >= 2, 'it was asked again');
  assert.strictEqual(await page.evaluate(() => self.PRR.ai.flags().improve), true);
});

it('the start of a job is said aloud', async (page: import('playwright').Page, rows: any) => {
  await menu(page, 'improve');
  await press(page, 'Improve with AI');
  await page.waitForFunction((n: any) => self.PRR.ai.box(n)!.querySelector('[role="status"]')!.textContent === 'AI is writing a suggestion', rows[0].node_id);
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

const reply = (page: import('playwright').Page) => page.locator('.prr-reply').first();
const draft = async (page: import('playwright').Page) => {
  await page.getByRole('button', { name: 'Draft reply with AI' }).first().click();
  await reply(page).getByRole('button', { name: 'Draft with AI' }).click();
  await started(page);
  await finish(page, 'job1', { reply: 'The guard is in.', note: '', proof: [] });
  await reply(page).getByPlaceholder('Write your reply').waitFor();
};

it('Try again after a failed Improve improves your words, and says what the AI said', async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await reply(page).getByPlaceholder('Write your reply').fill('My words.');
  await reply(page).getByRole('button', { name: 'Improve with AI' }).click();
  await started(page, 2);
  await finish(page, 'job2', {}, { ok: false, state: 'failed', detail: 'The token limit of this file was passed.' });
  await reply(page).getByText('The token limit of this file was passed.').waitFor();
  await reply(page).getByRole('button', { name: 'Try again' }).click();
  await started(page, 3);
  assert.strictEqual(await page.evaluate(() => window.fake.jobs.job3.kind), 'improve');
  assert.strictEqual(await reply(page).getByPlaceholder('Write your reply').inputValue(), 'My words.');
});

it('a provider without the improve job draws no Improve button on a reply', async (page: import('playwright').Page) => {
  await page.evaluate(() => { window.fake.offers = ['reply', 'check']; });
  await A.arrange(page, 'waiting');
  await draft(page);
  assert.strictEqual(await reply(page).getByRole('button', { name: 'Improve with AI' }).count(), 0);
});

it('a question about the page you left is cancelled', async (page: import('playwright').Page) => {
  const answer = await page.evaluate(async () => {
    const asked = self.PRRUI.confirm.ask({ title: 'Submit?', lines: [] });
    history.pushState({}, '', '/acme/widgets/pull/43');
    return Promise.race([asked, new Promise((r) => setTimeout(() => r('open'), 2000))]);
  });
  assert.strictEqual(answer, false);
});

it('the wait for the diff starts again on the next page', async (page: import('playwright').Page) => {
  const waits = await page.evaluate(async () => {
    const A = self.PRR.anchors;
    self.PRR.config.graceMs = 500;
    document.body.replaceChildren();
    await new Promise((r) => setTimeout(r, 700));
    const before = A.waiting();
    history.pushState({}, '', '/acme/widgets/pull/43/files');
    return [A.pageKind(), before, A.waiting()];
  });
  assert.deepStrictEqual(waits, ['unknown', false, true]);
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

it('one failed status check leaves the review row as it was', async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const status = { running: null, last: null, review: null, preset: 'standard', estimate: { percent: null }, limits: { running: 0, max: 3 } };
    (window as any).checks = 0;
    (window as any).down = [2];
    const call = async (op: string) => {
      if (op === 'review_status') {
        (window as any).checks++;
        if ((window as any).down.includes((window as any).checks) || (window as any).gone) return { ok: false, state: 'failed', detail: 'BOOM' };
        return JSON.parse(JSON.stringify(Object.assign({ ok: true }, status)));
      }
      return op === 'github_info' ? { ok: true, state: 'OPEN', head: 'a'.repeat(40), login: 'me', author: 'sam', own: false, unavailable: '' } : { ok: false };
    };
    const at = document.createElement('div');
    at.id = 'row';
    document.body.append(at);
    (window as any).seen = [];
    new MutationObserver(() => (window as any).seen.push(at.textContent)).observe(at, { subtree: true, childList: true, characterData: true });
    self.PRRUI.reviewerRow.mount(at, { pr: { owner: 'acme', repo: 'widgets', pr: '42' }, call, pollMs: 30, words: (r: any) => r.detail });
  });
  await page.waitForFunction(() => (window as any).checks >= 5, null, { timeout: 10000 });
  assert.ok(!(await page.evaluate(() => (window as any).seen.some((t: any) => t.includes('BOOM')))));
  await page.evaluate(() => { (window as any).gone = true; });
  await page.waitForFunction(() => (window as any).seen.some((t: any) => t.includes('BOOM')), null, { timeout: 10000 });
});

it('asking for a suggestion does not leave the keyboard on Close', async (page: import('playwright').Page) => {
  await menu(page, 'improve');
  await panel(page).getByRole('button', { name: 'Improve with AI', exact: true }).focus();
  await page.keyboard.press('Enter');
  await started(page);
  await page.waitForTimeout(400);
  assert.strictEqual(await page.evaluate(() => {
    const walk = (el: any): any => (el && el.shadowRoot && el.shadowRoot.activeElement ? walk(el.shadowRoot.activeElement) : el);
    return walk(document.activeElement).getAttribute('data-at') === 'close';
  }), false);
});
