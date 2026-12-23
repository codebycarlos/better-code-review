// Improve with AI, with a stand-in helper. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./ai-support.js');
const { S, BODY, SUGGESTION, menu, calls, started, finish, reload } = A;

let browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name, setup, run, options) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, options));

const panel = (page) => page.locator('.prr-ai').first();
const suggestion = (page) => panel(page).locator('textarea');
const press = (page, name) => panel(page).getByRole('button', { name, exact: true }).click();
const run = async (page, instruction) => {
  assert.ok(await menu(page, 'improve'), 'the three dots offer Improve with AI');
  if (instruction) await panel(page).getByLabel('Tell the AI what to change').fill(instruction);
  await press(page, 'Improve with AI');
  await started(page);
};
const suggested = async (page) => { await run(page); await finish(page, 'job1', { comment: SUGGESTION }); await suggestion(page).waitFor(); };

for (const [name, fixture, suffix] of [['classic', 'classic-files-pending.html', '/files'], ['new Files changed', 'react-pending-real.html', '/changes']]) {
  it(name + ': instruction, waiting, suggestion, Update comment sends the text last seen', {}, async (page) => {
    await run(page, 'friendlier');
    assert.match(await panel(page).textContent(), /AI is writing a suggestion\. You can carry on\./);
    assert.strictEqual(await page.evaluate(() => window.fake.jobs.job1.fields.instruction), 'friendlier');
    await finish(page, 'job1', { comment: SUGGESTION });
    await suggestion(page).waitFor();
    assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
    assert.match(await panel(page).textContent(), /AI suggestion.*Your comment has not changed yet/);
    assert.strictEqual(await calls(page, 'comment_update'), 0);
    await press(page, 'Update comment');
    await panel(page).getByText('Comment updated. Still pending.').waitFor();
    const sent = await page.evaluate(() => window.fake.updates);
    assert.deepStrictEqual(sent.map((u) => [u.text, u.seen]), [[SUGGESTION, BODY]]);
    await press(page, 'Undo');
    await panel(page).getByText(/Your earlier text is back/).waitFor();
    assert.deepStrictEqual(await page.evaluate(() => [window.fake.updates[1].text, window.fake.updates[1].seen]), [BODY, SUGGESTION]);
  }, { fixture, suffix });
}

it('the hidden mark is never shown and is put back on the way out', {}, async (page) => {
  await page.evaluate((body) => { window.fake.rows[0].body = body; }, BODY + '\n\n<!-- pr-review:1 k1 f1 -->');
  await suggested(page);
  assert.doesNotMatch(await suggestion(page).inputValue(), /<!--/);
  await press(page, 'Update comment');
  await page.waitForFunction(() => window.fake.updates.length === 1);
  assert.match(await page.evaluate(() => window.fake.updates[0].text), /\n\n<!-- pr-review:1 k1 f1 -->$/);
});

it('what you typed while the AI ran is kept, and the new suggestion waits beside it', {}, async (page) => {
  await suggested(page);
  await press(page, 'Try again');
  await started(page, 2);
  await suggestion(page).fill('My own words.');
  await finish(page, 'job2', { comment: 'Another `find` suggestion.' });
  await panel(page).getByText('A new suggestion').waitFor();
  assert.strictEqual(await suggestion(page).inputValue(), 'My own words.');
  await press(page, 'Use this suggestion');
  assert.strictEqual(await suggestion(page).inputValue(), 'Another `find` suggestion.');
});

it('a second press on Update comment sends one edit', {}, async (page) => {
  await suggested(page);
  await panel(page).locator('[data-at="update"]').evaluate((button) => { button.click(); button.click(); });
  await page.waitForTimeout(300);
  assert.strictEqual(await calls(page, 'comment_update'), 1);
});

it('a second Improve while one runs starts no second job', {}, async (page) => {
  await run(page);
  await menu(page, 'improve');
  await page.waitForTimeout(200);
  assert.strictEqual(await calls(page, 'ai_start'), 1);
});

it('a review submitted during a run: nothing is written', {}, async (page) => {
  await run(page);
  await page.evaluate(() => { window.fake.rows[0].pending = false; window.fake.update = { ok: true, updated: false, reason: 'submitted', message: 'Your review was submitted. Nothing was written.' }; });
  await finish(page, 'job1', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  assert.strictEqual(await calls(page, 'comment_update'), 0, 'nothing is applied without a press');
  await press(page, 'Update comment');
  await panel(page).getByText('Your review was submitted. Nothing was written.').waitFor();
  assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
  assert.strictEqual(await page.evaluate(() => window.fake.rows[0].body), BODY);
});

it('GitHub not reached on Update keeps the text and offers Try again', {}, async (page) => {
  await suggested(page);
  await page.evaluate(() => { window.fake.update = { ok: false, state: 'github' }; });
  await suggestion(page).fill('Edited by me.');
  await press(page, 'Update comment');
  await panel(page).getByText('GitHub could not be reached. Your text is kept.').waitFor();
  assert.strictEqual(await suggestion(page).inputValue(), 'Edited by me.');
  await page.evaluate(() => { window.fake.update = null; });
  await panel(page).locator('button:not([data-at])', { hasText: 'Try again' }).click();
  await panel(page).getByText('Comment updated. Still pending.').waitFor();
});

for (const [name, more, words] of [
  ['timeout', { job_state: 'failed', code: 'timeout' }, 'The AI took too long. Your comment has not changed.'],
  ['not signed in', { job_state: 'failed', code: 'command-failed', detail: 'Please log in' }, 'The AI is not signed in.'],
  ['plan used up', { job_state: 'failed', code: 'command-failed', detail: 'usage limit reached' }, 'Your AI plan has run out for now. Your text is kept.'],
  ['unusable answer', { job_state: 'done', answer: 'not an answer' }, 'The AI\u2019s answer could not be used. Your comment has not changed.']
]) {
  it('failure, ' + name + ': says so, keeps the instruction, writes nothing', {}, async (page) => {
    await run(page, 'shorter');
    await page.evaluate((m) => Object.assign(window.fake.jobs.job1.reply, m), more);
    await panel(page).getByText(words).waitFor();
    assert.strictEqual(await panel(page).getByLabel('Tell the AI what to change').inputValue(), 'shorter');
    assert.strictEqual(await calls(page, 'comment_update'), 0);
  });
}

it('Cancel stops the job and Dismiss forgets the suggestion', {}, async (page, rows) => {
  await run(page);
  await press(page, 'Cancel');
  await page.waitForFunction(() => window.fake.jobs.job1.reply.job_state === 'cancelled');
  await press(page, 'Improve with AI');
  await started(page, 2);
  await finish(page, 'job2', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await press(page, 'Dismiss');
  await page.waitForFunction((node) => !window.fake.data[node].suggestion, rows[0].node_id);
  assert.strictEqual(await page.locator('.prr-ai').count(), 0);
});

it('a reset while the comments are being read still draws them', {}, async (page) => {
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage;
    let slow = true;
    chrome.runtime.sendMessage = async (m) => {
      const late = slow && m.op === 'pr_comments';
      if (late) slow = false;
      const reply = await send(m);
      if (late) await new Promise((r) => setTimeout(r, 1500));
      return reply;
    };
    const rows = window.fake.rows;
    window.fake.rows = [];
    self.PRR.block.reset(); self.PRR.loop.schedule();
    window.later = rows;
  });
  await page.waitForFunction(() => window.fake.calls.filter((c) => c === 'pr_comments').length === 2);
  await page.evaluate(() => { window.fake.rows = window.later; self.PRR.block.reset(); self.PRR.loop.schedule(); });
  await page.waitForFunction(() => self.PRR.block.hit(self.PRR.block.onPage()[0].container) !== null, null, { timeout: 5000 });
});

it('after a reload a running job is followed and a finished one is shown', {}, async (page) => {
  await run(page);
  await reload(page);
  await panel(page).getByText(/AI is writing a suggestion/).waitFor();
  await finish(page, 'job1', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await reload(page);
  await suggestion(page).waitFor();
  assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
  assert.strictEqual(await calls(page, 'ai_start'), 1);
});

it('Improve N comments with AI: one job each, each under its own comment, none applied', { mine: 2, data: [{ status: 'improve' }, { status: 'improve' }] }, async (page) => {
  await page.locator('.prr-page-actions button', { hasText: 'Improve 2 comments with AI' }).first().click();
  await started(page, 2);
  await finish(page, 'job1', { comment: SUGGESTION });
  await finish(page, 'job2', { comment: SUGGESTION });
  await page.locator('.prr-ai textarea').nth(1).waitFor();
  assert.strictEqual(await page.locator('[data-prr-block] .prr-ai').count(), 2);
  assert.strictEqual(await calls(page, 'ai_start'), 2);
  assert.strictEqual(await calls(page, 'comment_update'), 0);
}, { fixture: 'react-pending-real.html', suffix: '/changes', extra: '<div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes</button></div></div>' });

for (const [name, setup] of [['the switch off', { settings: { improve: false, ask: false }, data: [{ status: 'improve', suggestion: 'old' }] }],
  ['no answer command', { command: 'missing', data: [{ status: 'improve', suggestion: 'old' }] }]]) {
  it('with ' + name + ' nothing is drawn and nothing is started', setup, async (page) => {
    assert.strictEqual(await menu(page, 'improve'), false);
    assert.strictEqual(await menu(page, 'ask'), false);
    assert.strictEqual(await page.locator('.prr-ai').count(), 0);
    assert.strictEqual(await page.getByRole('button', { name: /with AI/ }).count(), 0);
    assert.strictEqual(await calls(page, 'ai_start'), 0);
    if (setup.settings) assert.strictEqual(await calls(page, 'ai_result'), 0);
  });
}

test('as shipped, a script of the page cannot read a suggestion', { skip: S.skip, timeout: 60000 }, async () => {
  const shipped = S.copyExtension({ asShipped: true });
  await A.withPage(await launch(), {}, async (page) => {
    await menu(page, 'improve');
    await page.waitForTimeout(200);
    await page.keyboard.press('Enter');                   // the instruction has the focus
    await started(page);
    await finish(page, 'job1', { comment: 'SECRET-SUGGESTION `find`' });
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => ({
      text: document.documentElement.outerHTML, boxes: Array.from(document.querySelectorAll('textarea, input'), (b) => b.value).join(''),
      roots: Array.from(document.querySelectorAll('[data-prr-block]')).filter((h) => h.shadowRoot).length
    }));
    assert.strictEqual(seen.roots, 0);
    assert.ok(!(seen.text + seen.boxes).includes('SECRET-SUGGESTION'));
  }, { from: shipped });
});

it('an update that went public says so without also saying still pending', {}, async (page) => {
  await page.evaluate(() => { window.fake.update = { ok: true, updated: true, message: 'You submitted the review, so this edit is public.' }; });
  await suggested(page);
  await press(page, 'Update comment');
  await panel(page).getByText('Comment updated.', { exact: true }).waitFor();
  assert.doesNotMatch(await panel(page).textContent(), /Still pending/);
});

it('Improve all starts six jobs and the rest wait their turn', { mine: 1 }, async (page) => {
  await page.evaluate(() => {
    const rows = window.fake.rows;
    for (let i = rows.length; i < 9; i++) rows.push(Object.assign({}, rows[0], { id: 5000 + i, node_id: 'X' + i, thread: 'TX' + i }));
    rows.forEach((r) => Object.assign(r, { pending: true, mine: true }));
    window.fake.data = Object.fromEntries(rows.map((r) => [r.node_id, { status: 'improve' }]));
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  });
  await page.waitForFunction(() => self.PRR.block.state().data?.comments.length === 9);
  await page.evaluate(() => self.PRR.ai.improveAll());
  await started(page, 6);
  await page.waitForTimeout(500);
  assert.strictEqual(await page.evaluate(() => Object.keys(window.fake.jobs).length), 6);
  await finish(page, 'job1', { comment: SUGGESTION });
  await started(page, 7);
});
