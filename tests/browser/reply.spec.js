// Draft reply with AI and Reply, with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.js');
const { S, started, finish, calls, reload } = A;

let browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name, setup, run) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run));

const panel = (page) => page.locator('.prr-reply').first();
const draftButton = (page) => page.getByRole('button', { name: 'Draft reply with AI' }).first();
const send = (page) => panel(page).getByRole('button', { name: 'Reply', exact: true });
const box = (page) => panel(page).getByPlaceholder('Write your reply');
const sends = (page) => page.evaluate(() => window.fake.sends);
const draft = async (page, value) => {
  await draftButton(page).click();
  await started(page);
  await finish(page, 'job1', value || { view: 'agrees', state: 'changed', reply: 'The guard is in.', proof: [{ sha: A.SHA.slice(0, 7), path: 'src/a.ts' }], note: '' });
  await panel(page).locator('.prr-answer').waitFor();
};

it('a draft waits in an editable box with its proof, and nothing is sent by drafting', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  assert.strictEqual(await box(page).inputValue(), 'It was addressed in bbbbbbb. The guard is in.');
  assert.match(await panel(page).textContent(), /AI agrees with this comment\. Proof: bbbbbbb, src\/a\.ts line 12/);
  assert.match(await panel(page).textContent(), /Only you see this/);
  assert.strictEqual((await sends(page)).length, 0);
});

it('the note from the AI is shown beside the draft, with its code drawn as code', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await draft(page, { view: 'disagrees', state: 'answered', reply: 'The early return covers it.', proof: [], note: 'Your call if `total` should throw instead.' });
  assert.match(await panel(page).textContent(), /Note from AI: Your call if total should throw instead\./);
  assert.strictEqual(await panel(page).locator('p code').innerText(), 'total');
  assert.strictEqual(await box(page).inputValue(), 'The early return covers it.');
});

it('a script click and a made-up event send nothing', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await send(page).evaluate((b) => { b.click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForTimeout(400);
  assert.strictEqual((await sends(page)).length, 0);
});

it('a double press sends one reply, with the edited words', {}, async (page) => {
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

it('a refusal shows the helper\u2019s words, keeps the text and is not sent again by itself; a new press is a new request', {}, async (page) => {
  await A.arrange(page, 'waiting', { send: { ok: true, sent: false, reason: 'pending-review', message: 'Submit your pending review first, then press Reply.' } });
  await draft(page);
  await send(page).press('Enter');
  await panel(page).getByText('Submit your pending review first, then press Reply.').waitFor();
  await page.waitForTimeout(500);
  assert.strictEqual((await sends(page)).length, 1);
  assert.match(await box(page).inputValue(), /The guard is in/);
  await send(page).click();
  await page.waitForTimeout(500);
  const list = await sends(page);
  assert.strictEqual(list.length, 2);
  assert.notStrictEqual(list[0].request_id, list[1].request_id);
});

it('an unknown outcome keeps the request id for the next press, so the helper only looks', {}, async (page) => {
  await A.arrange(page, 'waiting', { send: { ok: false, state: 'host-error' } });
  await draft(page);
  await send(page).click();
  await panel(page).getByText('We could not confirm it was sent. Check the thread before you try again.').waitFor();
  await send(page).click();
  await page.waitForTimeout(500);
  const list = await sends(page);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].request_id, list[1].request_id);
});

it('nothing found: an empty box, Reply off, and the reason', {}, async (page) => {
  await A.arrange(page, 'waiting', { touches: '' });
  await draft(page, { view: 'unsure', state: 'needs_you', reply: '', proof: [], note: 'No change was found for this comment.' });
  assert.strictEqual(await box(page).inputValue(), '');
  assert.ok(await send(page).isDisabled());
  assert.match(await panel(page).textContent(), /No change was found for this comment\./);
});

it('Cancel stops the job, and a draft a session saved is under its comment, also after a reload', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await draftButton(page).click();
  await started(page);
  await panel(page).getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => window.fake.calls.includes('ai_cancel'));
  await page.evaluate(() => { window.fake.drafts[window.fake.rows[0].node_id] = { text: 'Saved by the session.' }; });
  await reload(page);
  await box(page).waitFor();
  assert.strictEqual(await box(page).inputValue(), 'Saved by the session.');
  await panel(page).getByRole('button', { name: 'Dismiss' }).click();
  await page.waitForFunction(() => Object.keys(window.fake.drafts).length === 0);
});

it('switched off, or with no answer command: nothing drawn and nothing started', { settings: { draft_reply: false } }, async (page) => {
  await A.arrange(page, 'waiting');
  assert.strictEqual(await draftButton(page).count(), 0);
  assert.strictEqual(await calls(page, 'ai_start'), 0);
});

it('no answer command draws no Draft reply button', { command: 'missing' }, async (page) => {
  await A.arrange(page, 'waiting');
  assert.strictEqual(await draftButton(page).count(), 0);
});

const focused = (page) => page.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a.getAttribute('data-act') || a.tagName; });

it('a draft that could not be saved says so and keeps the text', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await page.evaluate(() => {
    const first = window.chrome.runtime.sendMessage;
    window.chrome.runtime.sendMessage = async (m) => (m.op === 'reply_draft_save' ? { ok: false, state: 'host-error' } : first(m));
  });
  await box(page).fill('My own words.');
  await panel(page).getByText(/Your draft was not saved/).waitFor();
  assert.strictEqual(await box(page).inputValue(), 'My own words.');
  assert.strictEqual(await box(page).evaluate((el) => el.getRootNode().activeElement === el), true);
});

it('Dismiss puts focus back on Draft reply', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await panel(page).getByRole('button', { name: 'Dismiss' }).click();
  await page.waitForFunction(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a.getAttribute('data-act') === 'draft'; });
  assert.strictEqual(await focused(page), 'draft');
});

it('switching off cancels a draft job that is still waiting its turn', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await page.evaluate(() => {
    const first = window.chrome.runtime.sendMessage;
    window.chrome.runtime.sendMessage = async (m) => {
      const out = await first(m);
      if (m.op === 'ai_start') { out.job_state = 'waiting'; window.fake.jobs[out.job].reply.job_state = 'waiting'; }
      return out;
    };
  });
  await draftButton(page).click();
  await started(page);
  await page.waitForTimeout(200);
  await page.evaluate(() => { self.PRR.flag.on = false; self.PRR.block.reset(); });
  await page.waitForFunction(() => window.fake.jobs.job1.reply.job_state === 'cancelled');
});

it('a draft saved under another comment of the thread moves to the one that waits', {}, async (page) => {
  await A.arrange(page, 'waiting');
  await page.evaluate(() => {
    const rows = window.fake.rows;
    window.fake.drafts = { OLDER: { text: 'From a session.' } };
    rows.unshift(Object.assign({}, rows[0], { id: rows[0].id - 1, node_id: 'OLDER' }));
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  });
  await page.waitForFunction(() => Object.keys(window.fake.drafts).join() !== 'OLDER');
  await box(page).waitFor();
  assert.strictEqual(await box(page).inputValue(), 'From a session.');
});
