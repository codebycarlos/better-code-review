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
const press = (page, name) => panel(page).getByRole('button', { name, exact: true, includeHidden: true }).click();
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
    assert.strictEqual(await panel(page).getByRole('button', { name: 'Try again', exact: true, includeHidden: true }).count(), 1);
  });
}

it('Cancel stops the job and Close forgets the suggestion', {}, async (page, rows) => {
  await run(page);
  await press(page, 'Cancel');
  await page.waitForFunction(() => window.fake.jobs.job1.reply.job_state === 'cancelled');
  await press(page, 'Improve with AI');
  await started(page, 2);
  await finish(page, 'job2', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await press(page, 'Close');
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

const DARK = ['bgColor-default:#0d1117', 'bgColor-muted:#151b23', 'fgColor-default:#f0f6fc', 'fgColor-muted:#9198a1', 'borderColor-default:#3d444d',
  'button-default-bgColor-rest:#212830', 'button-default-borderColor-rest:#3d444d', 'button-default-fgColor-rest:#f0f6fc', 'button-primary-bgColor-rest:#238636'].map((v) => '--' + v).join(';');
const shot = async (page, name) => {
  const dir = process.env.PRR_SHOTS;
  if (!dir) return;
  for (const [suffix, colorScheme, width] of [['light', 'light', 1280], ['dark', 'dark', 1280], ['400', 'light', 400]]) {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 900 });
    // the fixture has GitHub's page colours but not its variables
    const vars = colorScheme === 'dark' ? await page.addStyleTag({ content: ':root{' + DARK + '}' }) : null;
    await page.locator('[data-prr-block]').first().screenshot({ path: dir + '/' + name + '-' + suffix + '.png' });
    if (vars) await vars.evaluate((n) => n.remove());
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 900 });
};

it('one way to close each box, one quiet 28px X on the box padding, and nothing said before it is asked', {}, async (page) => {
  await menu(page, 'ask');
  await suggested(page);
  const boxes = page.locator('.prr-ai');
  assert.strictEqual(await boxes.count(), 2);
  for (const box of await boxes.all()) {
    assert.doesNotMatch(await box.textContent(), /Only you see this|Your comment has not changed\./);
    assert.strictEqual(await box.getByRole('button', { name: /^(Dismiss|Copy)$/, includeHidden: true }).count(), 0);
    const close = box.getByRole('button', { name: 'Close', includeHidden: true });
    const [x, outer] = [await close.boundingBox(), await box.boundingBox()];
    assert.deepStrictEqual([x.width, x.height], [28, 28]);
    assert.ok(Math.abs(outer.x + outer.width - (x.x + x.width) - 13) < 1, 'the X is on the padding');
    assert.strictEqual(await close.evaluate((b) => getComputedStyle(b).borderTopColor), 'rgba(0, 0, 0, 0)');
  }
  await shot(page, 'suggestion-and-ask');
});

it('at 400px a button that wraps stays on the right', {}, async (page) => {
  await menu(page, 'improve');
  await page.setViewportSize({ width: 400, height: 900 });
  const right = async (name) => {
    const [b, box] = [await panel(page).getByRole('button', { name, exact: true, includeHidden: true }).boundingBox(), await panel(page).boundingBox()];
    assert.ok(Math.abs(box.x + box.width - (b.x + b.width) - 13) < 1, name + ' is on the right');
  };
  await right('Improve with AI');
  await shot(page, 'instruction');
  await page.setViewportSize({ width: 400, height: 900 });
  await press(page, 'Improve with AI');
  await started(page);
  await right('Cancel');
  await shot(page, 'waiting');
  await finish(page, 'job1', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await page.setViewportSize({ width: 400, height: 900 });
  await right('Try again');
  await right('Update comment');
});

it('opening and closing a box does not make the page jump', {}, async (page) => {
  await page.evaluate(() => {
    for (const where of ['prepend', 'append']) { const pad = document.createElement('div'); pad.style.height = '2000px'; document.body[where](pad); }
  });
  const place = (fromBottom) => page.evaluate((gap) => {
    const block = self.PRR.block.onPage()[0].container;
    window.scrollBy(0, block.getBoundingClientRect().bottom - (window.innerHeight - gap));
    return window.scrollY;
  }, fromBottom);
  const y = () => page.evaluate(() => window.scrollY);
  for (const key of ['improve', 'ask']) {
    const inView = await place(400);
    await menu(page, key);
    await page.waitForTimeout(200);
    assert.strictEqual(await y(), inView, key + ' opened in view');
    await panel(page).getByRole('button', { name: 'Close', includeHidden: true }).click();
    await page.waitForTimeout(200);
    assert.strictEqual(await y(), inView, key + ' closed');
    const low = await place(0);
    await menu(page, key);
    await page.waitForTimeout(200);
    const field = await panel(page).locator('input').boundingBox();
    assert.ok(field.y + field.height <= 900, 'the field is in view');
    assert.ok(await y() - low < 250, key + ' moved the page ' + (await y() - low) + 'px');
    await panel(page).getByRole('button', { name: 'Close', includeHidden: true }).click();
  }
});

it('PRR.ai.open opens Improve from the comment the page shows', {}, async (page) => {
  await page.evaluate(() => self.PRR.ai.open(self.PRR.block.onPage()[0], 'improve'));
  await panel(page).getByLabel('Tell the AI what to change').waitFor();
});

const WRITTEN = '**Yes**, but only here.\n\n- `find` returns nothing.\n\n```ts\nconst item = find(id); // ' + 'a long line '.repeat(20) + '\n```\n\nSee src/a.ts:12.';
const drawn = (box) => box.evaluate((n) => {
  const pre = n.querySelector('pre');
  return { strong: n.querySelector('strong').textContent, items: n.querySelectorAll('li').length, raw: /\*\*|```/.test(n.textContent),
    scrolls: pre.scrollWidth > pre.clientWidth, inside: pre.getBoundingClientRect().right <= n.closest('.prr-ai').getBoundingClientRect().right };
});
const DRAWN = { strong: 'Yes', items: 1, raw: false, scrolls: true, inside: true };

it('a new suggestion is drawn as markdown, and Use this puts the text as written in the box', {}, async (page) => {
  await suggested(page);
  await press(page, 'Try again');
  await started(page, 2);
  await suggestion(page).fill('My own words.');
  await finish(page, 'job2', { comment: WRITTEN });
  const box = panel(page).locator('.prr-fresh .prr-answer');
  await box.waitFor();
  assert.deepStrictEqual(await drawn(box), DRAWN);
  await press(page, 'Use this suggestion');
  assert.strictEqual(await suggestion(page).inputValue(), WRITTEN);
});
