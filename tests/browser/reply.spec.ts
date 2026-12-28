// Draft reply with AI and Reply, with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S, started, finish, calls, reload } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name: any, setup: any, run: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run));

const panel = (page: import('playwright').Page) => page.locator('.prr-reply').first();
const draftButton = (page: import('playwright').Page) => page.getByRole('button', { name: 'Draft reply with AI' }).first();
const startDraft = async (page: import('playwright').Page) => { await draftButton(page).click(); await panel(page).getByRole('button', { name: 'Draft with AI' }).click(); };
const send = (page: import('playwright').Page) => panel(page).getByRole('button', { name: 'Reply', exact: true });
const box = (page: import('playwright').Page) => panel(page).getByPlaceholder('Write your reply');
const sends = (page: import('playwright').Page) => page.evaluate(() => window.fake.sends);
const draft = async (page: import('playwright').Page, value?: any) => {
  await startDraft(page);
  await started(page);
  await finish(page, 'job1', value || { view: 'agrees', state: 'changed', reply: 'The guard is in.', proof: [{ sha: A.SHA.slice(0, 7), path: 'src/a.ts' }], note: '' });
  await panel(page).getByRole('button', { name: 'Improve with AI' }).waitFor();
};

it('a draft waits in an editable box with its proof, and nothing is sent by drafting', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  assert.strictEqual(await box(page).inputValue(), 'It was addressed in bbbbbbb. The guard is in.');
  assert.match(await panel(page).textContent(), /AI agrees with this comment\. See: bbbbbbb, src\/a\.ts line 12/);
  assert.match(await panel(page).textContent(), /Not sent until you press Reply/);
  assert.doesNotMatch(await panel(page).textContent(), /Only you see this/);
  assert.strictEqual((await sends(page)).length, 0);
});

it('a script click and a made-up event send nothing', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await send(page).evaluate((b) => { (b as any).click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.clock.runFor(400);
  assert.strictEqual((await sends(page)).length, 0);
});

it('a double press sends one reply, with the edited words', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await box(page).fill('My own words.');
  await send(page).dblclick();
  await panel(page).getByText('Reply sent.').waitFor();
  const list = await sends(page);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].text, 'My own words.');
  assert.match(list[0].request_id, /^[A-Za-z0-9_-]{8,64}$/);
  assert.strictEqual(list[0].last_body, 'Comment ' + list[0].comment_id);
});

for (const [name, answer] of [['failed', 'return { ok: false, state: "host-error" };'], ['is slow', 'await new Promise((r) => setTimeout(r, 4000));']]) {
}

const sent = (page: import('playwright').Page) => page.evaluate(() => Object.values(window.fake.jobs).map((job) => (job as any).input));
