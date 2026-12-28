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

it('the note from the AI is shown beside the draft, with its code drawn as code', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page, { view: 'disagrees', state: 'answered', reply: 'The early return covers it.', proof: [], note: 'Your call if `total` should throw instead.' });
  assert.match(await panel(page).textContent(), /Note from AI: Your call if total should throw instead\./);
  assert.strictEqual(await panel(page).locator('p code').innerText(), 'total');
  assert.strictEqual(await box(page).inputValue(), 'The early return covers it.');
});

it('a provider with no reply or check job draws no Draft reply button', {}, async (page: import('playwright').Page) => {
  await page.evaluate(() => { window.fake.offers = ['improve', 'ask']; });
  await A.arrange(page, 'waiting');
  await page.clock.runFor(400);
  assert.strictEqual(await draftButton(page).count(), 0);
  assert.strictEqual(await calls(page, 'ai.reply'), 0);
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

it('a refusal shows the helper\u2019s words, keeps the text and is not sent again by itself; a new press is a new request', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', { send: { ok: true, sent: false, reason: 'pending-review', message: 'Submit your pending review first, then press Reply.' } });
  await draft(page);
  await send(page).press('Enter');
  await panel(page).getByText('Submit your pending review first, then press Reply.').waitFor();
  await page.clock.runFor(500);
  assert.strictEqual((await sends(page)).length, 1);
  assert.match(await box(page).inputValue(), /The guard is in/);
  await send(page).click();
  await page.clock.runFor(500);
  const list = await sends(page);
  assert.strictEqual(list.length, 2);
  assert.notStrictEqual(list[0].request_id, list[1].request_id);
});

it('an unknown outcome keeps the request id for the next press, so the helper only looks', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', { send: { ok: false, state: 'host-error' } });
  await draft(page);
  await send(page).click();
  await panel(page).getByText('We could not confirm it was sent. Check the thread before you try again.').waitFor();
  assert.ok(await box(page).evaluate((n) => (n as any).readOnly), 'the text stays as sent');
  await panel(page).getByRole('link', { name: 'See the thread' }).waitFor();
  await panel(page).getByRole('button', { name: 'Draft again with AI' }).waitFor();
  await panel(page).getByRole('button', { name: 'Check and send' }).click();
  await page.clock.runFor(500);
  const list = await sends(page);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].request_id, list[1].request_id);
});

it('nothing found: an empty box, Reply off, and the reason', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', { touches: '' });
  await draft(page, { view: 'unsure', state: 'needs_you', reply: '', proof: [], note: 'No change was found for this comment.' });
  assert.strictEqual(await box(page).inputValue(), '');
  assert.ok(await send(page).isDisabled());
  assert.match(await panel(page).textContent(), /No change was found for this comment\./);
});

it('Cancel stops the job, and a draft a session saved is under its comment, also after a reload', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await startDraft(page);
  await started(page);
  await panel(page).getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => window.fake.calls.includes('ai.cancel'));
  await page.evaluate(() => { window.fake.drafts[window.fake.rows[0].node_id] = { text: 'Saved by the session.' }; });
  await reload(page);
  await box(page).waitFor();
  assert.strictEqual(await box(page).inputValue(), 'Saved by the session.');
  await panel(page).getByRole('button', { name: 'Delete draft' }).click();
  await page.waitForFunction(() => Object.keys(window.fake.drafts).length === 0);
});

it('switched off, or with no answer command: nothing drawn and nothing started', { settings: { draft_reply: false } }, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  assert.strictEqual(await draftButton(page).count(), 0);
  assert.strictEqual(await calls(page, 'ai.reply'), 0);
});

it('no answer command draws no Draft reply button', { command: 'missing' }, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  assert.strictEqual(await draftButton(page).count(), 0);
});

const focused = (page: import('playwright').Page) => page.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a!.getAttribute('data-act') || a!.tagName; });

it('a draft that could not be saved says so and keeps the text', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await page.evaluate(() => {
    const first = window.chrome.runtime.sendMessage;
    window.chrome.runtime.sendMessage = async (m) => ((m! as any).op === 'reply_draft_save' ? { ok: false, state: 'host-error' } : first(m));
  });
  await box(page).fill('My own words.');
  await panel(page).getByText(/Your draft was not saved/).waitFor();
  assert.strictEqual(await box(page).inputValue(), 'My own words.');
  assert.strictEqual(await box(page).evaluate((el) => ((el.getRootNode() as HTMLElement) as any).activeElement === el), true);
});

it('Close draft puts focus back on Draft reply', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await panel(page).getByRole('button', { name: 'Close draft' }).click();
  await page.waitForFunction(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a!.getAttribute('data-act') === 'draft'; });
  assert.strictEqual(await focused(page), 'draft');
});

it('switching off cancels a draft job that is still waiting its turn', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await page.evaluate(() => {
    const first = window.chrome.runtime.sendMessage;
    window.chrome.runtime.sendMessage = async (m) => {
      const out = await first(m);
      if ((m! as any).type === 'ai.reply') { out.state = 'waiting'; window.fake.jobs[out.job].reply.state = 'waiting'; }
      return out;
    };
  });
  await startDraft(page);
  await started(page);
  await page.clock.runFor(200);
  await page.evaluate(() => { self.PRR.flag.on = false; self.PRR.block.reset(); });
  await page.waitForFunction(() => window.fake.jobs.job1.reply.result?.state === 'cancelled');
});

it('a draft saved under another comment of the thread moves to the one that waits', {}, async (page: import('playwright').Page) => {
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

it('while a draft is open the buttons under the comment are hidden, and come back when it is closed', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  const copy = page.getByRole('button', { name: /Copy prompt/ }).first();
  await copy.waitFor();
  await draft(page);
  assert.strictEqual(await copy.isVisible(), false);
  await panel(page).getByRole('button', { name: 'Close draft' }).click();
  await copy.waitFor();
});

it('Improve with AI rewrites your notes, can be undone, and sends nothing', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draft(page);
  await box(page).fill('guard in, thanks');
  await panel(page).getByRole('button', { name: 'Improve with AI' }).click();
  await started(page, 2);
  await finish(page, 'job2', { comment: 'The guard is in now. Thanks.' });
  await panel(page).getByRole('button', { name: 'Undo' }).waitFor();
  assert.strictEqual(await box(page).inputValue(), 'The guard is in now. Thanks.');
  await panel(page).getByRole('button', { name: 'Undo' }).click();
  assert.strictEqual(await box(page).inputValue(), 'guard in, thanks');
  assert.strictEqual((await sends(page)).length, 0);
});

it('when the thread changed, the buttons say Draft again with AI and Reply anyway', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting', { send: { ok: true, sent: false, reason: 'changed', message: 'The thread changed since you read it. Nothing was sent.' } });
  await draft(page);
  await send(page).click();
  await panel(page).getByRole('button', { name: 'Reply anyway' }).waitFor();
  await panel(page).getByRole('button', { name: 'Draft again with AI' }).waitFor();
  await page.clock.runFor(400);
  assert.strictEqual((await sends(page)).length, 1);
});

const saved = async (page: import('playwright').Page, text: string) => {
  await page.evaluate((t) => { window.fake.drafts[window.fake.rows[0].node_id] = { text: t }; self.PRR.block.reset(); self.PRR.loop.schedule(); }, text);
  await page.waitForFunction((t) => [...document.querySelectorAll('[data-prr-block]')].some((n) => ((n.shadowRoot!.querySelector('[data-kind=draft] textarea') as HTMLElement) as HTMLInputElement)?.value === t), text);
};
const readAgain = async (page: import('playwright').Page) => {
  await page.evaluate(async () => { await self.PRR.block.refresh(); self.PRR.loop.schedule(); });
  await page.clock.runFor(1200);
};
const sentIs = async (page: import('playwright').Page, text: string) => {
  await send(page).click();
  await page.waitForFunction(() => window.fake.sends.length);
  assert.deepStrictEqual((await sends(page)).map((s: any) => s.text), [text]);
};

for (const [name, answer] of [['failed', 'return { ok: false, state: "host-error" };'], ['is slow', 'await new Promise((r) => setTimeout(r, 4000));']]) {
  it('an older saved draft never replaces the box when the save ' + name, {}, async (page: import('playwright').Page) => {
    await A.arrange(page, 'waiting');
    await saved(page, 'Old draft.');
    await page.evaluate((body: string) => { const f = chrome.runtime.sendMessage; const Wait = Object.getPrototypeOf(async () => {}).constructor; const act = new Wait('m', 'f', 'if (m.op === "reply_draft_save") { ' + body + ' } return f(m);'); chrome.runtime.sendMessage = (m) => act(m, f); }, answer);
    await box(page).fill('My own words.');
    await page.clock.runFor(800);
    await readAgain(page);
    assert.strictEqual(await box(page).inputValue(), 'My own words.');
    await sentIs(page, 'My own words.');
  });
}

it('what is sent is read from the box itself', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await saved(page, 'Old draft.');
  await box(page).evaluate((n) => { (n as HTMLInputElement).value = 'What the box shows.'; });
  await sentIs(page, 'What the box shows.');
});

it('an emptied box stays empty, even when saving that fails', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await saved(page, 'Old draft.');
  await page.evaluate(() => { const f = chrome.runtime.sendMessage; chrome.runtime.sendMessage = async (m) => ((m! as any).op === 'reply_draft_save' ? { ok: false, state: 'host-error' } : f(m)); });
  await box(page).fill('');
  await page.clock.runFor(800);
  await readAgain(page);
  assert.strictEqual(await box(page).inputValue(), '');
  assert.strictEqual((await sends(page)).length, 0);
});

it('Draft again keeps what you typed, also while the AI runs, and offers Undo', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await saved(page, 'Old draft.');
  await box(page).fill('My own words.');
  await page.clock.runFor(800);
  await page.locator('[data-kind=draft] [data-at=again]').first().click();
  await started(page);
  await box(page).fill('My own words, and more.');
  await finish(page, 'job1', { view: 'agrees', reply: 'AI words.', proof: [], why: 'x', note: '' });
  await panel(page).getByRole('button', { name: 'Undo' }).click();
  assert.strictEqual(await box(page).inputValue(), 'My own words, and more.');
});

it('edits to an AI suggestion are kept over a visit to the list', {}, async (page: import('playwright').Page) => {
  await A.menu(page, 'improve');
  await page.locator('[data-at=instruction-go]').first().click();
  await started(page);
  await finish(page, 'job1', { comment: A.SUGGESTION, reason: 'x', why: 'x' });
  await page.locator('[data-at=suggestion]').fill('AI words, much edited by me');
  const back = page.url();
  for (const [where, wait] of [['/acme/widgets/pulls', 1000], [back, 3000]]) {
    await page.evaluate((to: any) => { history.pushState({}, '', to); self.PRR.loop.schedule(); }, where);
    await page.clock.runFor(wait as number);
  }
  assert.strictEqual(await page.locator('[data-at=suggestion]').inputValue(), 'AI words, much edited by me');
});

it('a reply still pending in your review does not answer the thread, and drafting them all leaves it out', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  const before = await page.getByRole('button', { name: 'Draft reply with AI' }).count();
  await page.evaluate(() => {
    const first = window.fake.rows[0];
    window.fake.rows.push(Object.assign({}, first, { id: 7000, node_id: 'P1', author: 'me', mine: true, pending: true, body: 'Not submitted yet' }));
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  });
  await page.clock.runFor(1200);
  const [waits, drafts, thread] = await page.evaluate(() => { const B = self.PRR.block, data = B.state().data!; return [B.waiting(data).map((r) => r.thread), B.toDraft(data).map((r) => r.thread), window.fake.rows[0].thread]; });
  assert.ok(waits.includes(thread) && !drafts.includes(thread));
  assert.strictEqual(await page.getByRole('button', { name: 'Draft reply with AI' }).count(), before);
});

const sent = (page: import('playwright').Page) => page.evaluate(() => Object.values(window.fake.jobs).map((job) => (job as any).input));

it('Draft again sends what you typed to the AI as your notes', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await saved(page, 'Old draft.');
  await box(page).fill('Say no, the caller checks it.');
  await page.locator('[data-kind=draft] [data-at=again]').first().click();
  await started(page);
  assert.strictEqual((await sent(page))[0].request, 'Say no, the caller checks it.');
});

it('Improve on a reply sends the thread and the code with your words', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await saved(page, 'Old draft.');
  await box(page).fill('no, caller checks');
  await page.locator('[data-kind=draft] [data-at=improve]').first().click();
  await started(page);
  const [input] = await sent(page);
  const [comment] = input.comments;
  assert.strictEqual(comment.thread.at(-1).body, 'no, caller checks');
  assert.strictEqual(comment.path, 'src/a.ts');
  assert.strictEqual(comment.diff_hunk, '@@ -12 +12 @@');
});

it('X keeps the draft, and Delete draft can be undone', {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await draftButton(page).click();
  assert.strictEqual(await calls(page, 'ai_start'), 0);
  await box(page).fill('My notes.');
  await panel(page).getByRole('button', { name: 'Close draft' }).click();
  await page.getByRole('button', { name: 'Show reply draft' }).first().click();
  assert.strictEqual(await box(page).inputValue(), 'My notes.');
  await panel(page).getByRole('button', { name: 'Delete draft' }).click();
  await panel(page).getByRole('button', { name: 'Undo' }).click();
  assert.strictEqual(await box(page).inputValue(), 'My notes.');
});
