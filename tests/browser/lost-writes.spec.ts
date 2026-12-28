// Notes and reply drafts written from two places. The stand-in refuses a write made from older words, as lib/keep does. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name: string, run: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await page.evaluate(() => {
    const w = window as any, first = w.chrome.runtime.sendMessage;
    w.chrome.runtime.sendMessage = async (m: any) => {
      const f = m.fields || {};
      if (m.op === 'comment_save' && 'note' in f) {
        await new Promise((r) => setTimeout(r, 100));
        const now = (w.fake.data[f.node_id] || {}).note || '';
        if (f.was !== undefined && now !== f.was && now !== f.note) return { ok: true, node_id: f.node_id, note: now, conflict: true };
      }
      if (m.op === 'reply_draft_save') {
        const now = (w.fake.drafts[f.node_id] || {}).text || '';
        if (f.was !== undefined && now !== f.was.trim() && now !== f.text.trim()) return { ok: true, saved: false, conflict: now };
      }
      return first(m);
    };
  });
  await run(page);
}));
const tick = async (page: import('playwright').Page) => { for (let i = 0; i < 5; i++) await page.clock.runFor(300); };
const stored = (page: import('playwright').Page, kind: 'data' | 'drafts') => page.evaluate((k) => { const w = window as any; return w.fake[k][w.fake.rows[0].node_id]; }, kind);

it('typing a reply does not replace a draft saved in another tab, and shows both', async (page: import('playwright').Page) => {
  await page.getByRole('button', { name: 'Draft reply with AI' }).first().click();
  const field = page.locator('.prr-reply textarea').first();
  await page.evaluate(() => { const w = window as any; w.fake.drafts[w.fake.rows[0].node_id] = { text: 'theirs' }; });
  await field.fill('mine');
  await tick(page);
  assert.equal(await field.inputValue(), 'mine\n\ntheirs');
  assert.equal((await stored(page, 'drafts')).text, 'mine\n\ntheirs');
});

it('a draft merged in another tab is not added again as you keep typing', async (page: import('playwright').Page) => {
  await page.getByRole('button', { name: 'Draft reply with AI' }).first().click();
  const field = page.locator('.prr-reply textarea').first();
  await tick(page);
  await field.fill('hello');
  await tick(page);
  await page.evaluate(() => { const w = window as any; w.fake.drafts[w.fake.rows[0].node_id] = { text: 'x\n\nhello' }; });
  await field.fill('hello!');
  await tick(page);
  assert.equal(await field.inputValue(), 'x\n\nhello!');
  await page.evaluate(() => { const w = window as any; w.fake.drafts[w.fake.rows[0].node_id] = { text: 'x\n\nhello!?' }; });
  await field.fill('y\n\nhello!');
  await tick(page);
  assert.equal(await field.inputValue(), 'y\n\nhello!?');
  assert.equal((await stored(page, 'drafts')).text, 'y\n\nhello!?');
});

it('a kept draft found beside the AI words is saved over without a conflict', async (page: import('playwright').Page) => {
  // the save of the AI's draft fails, so this tab has not yet learnt what is kept
  await page.evaluate(() => {
    const w = window as any, send = w.chrome.runtime.sendMessage;
    let failed = false;
    w.chrome.runtime.sendMessage = async (m: any) => {
      if (m.op !== 'reply_draft_save' || failed) return send(m);
      failed = true;
      w.fake.drafts[m.fields.node_id] = { text: 'old' };
      return { ok: false, state: 'storage' };
    };
  });
  await page.getByRole('button', { name: 'Draft reply with AI' }).first().click();
  await page.locator('.prr-reply').first().getByRole('button', { name: 'Draft with AI' }).click();
  await A.started(page);
  await A.finish(page, 'job1', { view: 'agrees', state: 'answered', reply: 'The guard is in.', proof: [], note: '' });
  await page.locator('.prr-reply').first().getByText('Your draft was not saved').waitFor();
  const field = page.locator('.prr-reply textarea').first();
  await page.evaluate(async () => { await self.PRR.block.refresh(); self.PRR.loop.schedule(); });
  await tick(page);
  await field.fill('new');
  await tick(page);
  assert.equal(await field.inputValue(), 'new');
  assert.equal((await stored(page, 'drafts')).text, 'new');
});
