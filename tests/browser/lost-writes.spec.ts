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
const openNote = async (page: import('playwright').Page) => {
  await page.evaluate(() => self.PRR.actions.items(self.PRR.block.hit(self.PRR.block.onPage()[0]!.container)!).find((i: any) => i.key === 'note')!.run());
  await tick(page);
  return page.locator('.prr-note:not(.prr-ai) textarea').first();
};
const stored = (page: import('playwright').Page, kind: 'data' | 'drafts') => page.evaluate((k) => { const w = window as any; return w.fake[k][w.fake.rows[0].node_id]; }, kind);

it('Save note does not replace a note saved in another tab, and shows both', async (page: import('playwright').Page) => {
  const field = await openNote(page);
  await field.fill('mine');
  await page.evaluate(() => { const w = window as any; w.fake.data[w.fake.rows[0].node_id] = { note: 'theirs' }; });
  await page.getByRole('button', { name: 'Save note' }).click();
  await tick(page);
  assert.equal((await stored(page, 'data')).note, 'theirs');
  assert.equal(await field.inputValue(), 'mine\n\ntheirs');
  await page.getByRole('button', { name: 'Save note' }).click();
  await tick(page);
  assert.equal((await stored(page, 'data')).note, 'mine\n\ntheirs');
});

it('words typed while a note is being saved stay in the box', async (page: import('playwright').Page) => {
  const field = await openNote(page);
  await field.fill('one');
  await page.getByRole('button', { name: 'Save note' }).click();
  await field.fill('one two');
  await tick(page);
  assert.equal(await field.inputValue(), 'one two');
});

it('typing a reply does not replace a draft saved in another tab, and shows both', async (page: import('playwright').Page) => {
  await page.getByRole('button', { name: 'Draft reply with AI' }).first().click();
  const field = page.locator('.prr-reply textarea').first();
  await page.evaluate(() => { const w = window as any; w.fake.drafts[w.fake.rows[0].node_id] = { text: 'theirs' }; });
  await field.fill('mine');
  await tick(page);
  assert.equal(await field.inputValue(), 'mine\n\ntheirs');
  assert.equal((await stored(page, 'drafts')).text, 'mine\n\ntheirs');
});
