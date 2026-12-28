// Improve with AI, with a stand-in provider and GitHub's edit box. Headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./ai-support.ts');
const { S, BODY, SUGGESTION, menu, calls, started, finish, reload, boxed } = A;

let browser: any;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const it = (name: string, setup: any, run: any, options?: any) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, options));

const panel = (page: import('playwright').Page) => page.locator('.prr-ai').first();
const suggestion = (page: import('playwright').Page) => panel(page).locator('textarea');
const press = (page: import('playwright').Page, name: string) => panel(page).getByRole('button', { name, exact: true, includeHidden: true }).click();
const run = async (page: import('playwright').Page, instruction?: any) => {
  assert.ok(await menu(page, 'improve'), 'the three dots offer Improve with AI');
  if (instruction) await panel(page).getByLabel('Tell the AI what to change').fill(instruction);
  await press(page, 'Improve with AI');
  await started(page);
};
const PUT = 'Put in comment box';
const DONE = 'The text is in GitHub\u2019s box.';
const suggested = async (page: import('playwright').Page) => { await run(page); await finish(page, 'job1', { comment: SUGGESTION }); await suggestion(page).waitFor(); };

for (const [name, fixture, suffix] of [['classic', 'classic-files-pending.html', '/files'], ['new Files changed', 'react-pending-real.html', '/changes']]) {
  it(name + ': one press is one job, and the suggestion goes into GitHub\u2019s box', {}, async (page: import('playwright').Page, rows: any) => {
    await run(page, 'friendlier');
    assert.match(await panel(page).textContent(), /AI is writing a suggestion\. You can carry on\./);
    const input = await page.evaluate(() => window.fake.jobs.job1.input);
    assert.deepStrictEqual([input.request, input.pr.url, input.comments.length], ['friendlier', 'https://github.com/acme/widgets/pull/42', 1]);
    assert.deepStrictEqual([input.comments[0].key, input.comments[0].thread.at(-1).body], [rows[0].node_id, BODY]);
    await finish(page, 'job1', { comment: SUGGESTION });
    await suggestion(page).waitFor();
    assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
    assert.match(await panel(page).textContent(), /AI suggestion.*Your comment has not changed yet/);
    assert.deepStrictEqual(await boxed(page), suffix === '/files' ? [] : [BODY]);   // no edit box is opened to read the text
    await press(page, PUT);
    await panel(page).getByText(DONE).waitFor();
    assert.deepStrictEqual(await boxed(page), [SUGGESTION]);
    assert.strictEqual(await calls(page, 'ai.improve'), 1);
    assert.strictEqual(await calls(page, 'comment_update'), 0);
  }, { fixture, suffix });
}

it('Ready is set only once GitHub holds the text, and Cancel offers the suggestion again', {}, async (page: import('playwright').Page, rows: any) => {
  const node = rows[0].node_id;
  const status = () => page.evaluate((n: number) => (window.fake.data[n] || {}).status, node);
  // GitHub's Cancel puts the saved text back and hides the form
  const shut = () => page.evaluate((body: string) => { const form = document.querySelector('form.js-comment-update'); form!.querySelector('textarea')!.value = body; (form as HTMLElement)!.style.display = 'none'; }, BODY);
  await suggested(page);
  await press(page, PUT);
  await panel(page).getByText(DONE).waitFor();
  assert.notStrictEqual(await status(), 'ready');
  await shut();
  await suggestion(page).waitFor({ timeout: 10000 });
  assert.notStrictEqual(await status(), 'ready');
  await press(page, PUT);
  await panel(page).getByText(DONE).waitFor();
  await page.evaluate((text: string) => { window.fake.rows[0].body = text; }, SUGGESTION);
  await shut();
  await page.waitForFunction((n: number) => window.fake.data[n].status === 'ready', node);
  await page.getByText(DONE).waitFor({ state: 'detached' });
});

it('the hidden mark is never sent or shown and is put back in the box', {}, async (page: import('playwright').Page) => {
  await page.evaluate((body: string) => { (window as any).__fixtureRaw = body; }, BODY + '\n\n<!-- pr-review:1 k1 f1 -->');
  await suggested(page);
  assert.doesNotMatch(await suggestion(page).inputValue(), /<!--/);
  await press(page, PUT);
  await panel(page).getByText(DONE).waitFor();
  assert.deepStrictEqual(await boxed(page), [SUGGESTION + '\n\n<!-- pr-review:1 k1 f1 -->']);
});

it('what you typed while the AI ran is kept, and the new suggestion waits beside it', {}, async (page: import('playwright').Page) => {
  await suggested(page);
  await press(page, 'Rewrite');
  await started(page, 2);
  await suggestion(page).fill('My own words.');
  await finish(page, 'job2', { comment: 'Another `find` suggestion.' });
  await panel(page).getByText('A new suggestion').waitFor();
  assert.strictEqual(await suggestion(page).inputValue(), 'My own words.');
  await press(page, 'Use this suggestion');
  assert.strictEqual(await suggestion(page).inputValue(), 'Another `find` suggestion.');
});

it('a second Improve while one runs starts no second job', {}, async (page: import('playwright').Page) => {
  await run(page);
  await menu(page, 'improve');
  await page.waitForTimeout(200);
  assert.strictEqual(await calls(page, 'ai.improve'), 1);
});

it('a comment edited since the suggestion is left as it is', {}, async (page: import('playwright').Page) => {
  await suggested(page);
  await page.evaluate(() => { (window as any).__fixtureRaw = 'I rewrote it myself.'; });
  await press(page, PUT);
  await panel(page).getByText('Your comment changed since this suggestion, so nothing was changed.').waitFor();
  assert.deepStrictEqual(await boxed(page), ['I rewrote it myself.']);
  assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
});

it('a review submitted during a run: nothing is written', {}, async (page: import('playwright').Page) => {
  await run(page);
  await finish(page, 'job1', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await page.evaluate(() => { window.fake.rows[0].pending = false; self.PRR.block.reset(); self.PRR.loop.schedule(); });
  await suggestion(page).waitFor();
  await press(page, PUT);
  await page.waitForTimeout(500);
  assert.deepStrictEqual(await boxed(page), []);
});

for (const [name, result, words] of [
  ['timeout', { ok: false, state: 'timeout' }, 'The AI took too long. Your comment has not changed.'],
  ['the provider says why', { ok: false, state: 'failed', detail: 'Please log in.' }, 'Please log in.'],
  ['an answer that was refused', { ok: true, output: { results: [] } }, 'The AI\u2019s answer could not be used. Your comment has not changed.']
] as [string, any, string][]) {
  it('failure, ' + name + ': says so, keeps the instruction, writes nothing', {}, async (page: import('playwright').Page) => {
    await run(page, 'shorter');
    await page.evaluate((r: any) => Object.assign(window.fake.jobs.job1.reply, { state: 'done', result: r }), result);
    await panel(page).getByText(words).waitFor();
    assert.strictEqual(await panel(page).getByLabel('Tell the AI what to change').inputValue(), 'shorter');
    assert.deepStrictEqual(await boxed(page), []);
    assert.strictEqual(await panel(page).getByRole('button', { name: 'Try again', exact: true, includeHidden: true }).count(), 1);
  });
}

it('Cancel stops the job and Close hides the suggestion and keeps it', {}, async (page: import('playwright').Page, rows: any) => {
  await run(page);
  await press(page, 'Cancel');
  await page.waitForFunction(() => window.fake.jobs.job1.reply.state === 'done');
  await press(page, 'Improve with AI');
  await started(page, 2);
  await finish(page, 'job2', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await suggestion(page).fill('My own words.');
  await press(page, 'Close');
  assert.strictEqual(await page.locator('.prr-ai').count(), 0);
  assert.ok(await page.evaluate((node: any) => window.fake.data[node].suggestion, rows[0].node_id));
  await menu(page, 'improve');
  assert.strictEqual(await suggestion(page).inputValue(), 'My own words.');
});

it('a reset while the comments are being read still draws them', {}, async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage;
    let slow = true;
    chrome.runtime.sendMessage = async (m: any) => {
      const late = slow && m!.op === 'pr_comments' && !(m!.fields && m!.fields.cached);
      if (late) slow = false;
      const reply = await send(m);
      if (late) await new Promise((r) => setTimeout(r, 1500));
      return reply;
    };
    const rows = window.fake.rows;
    window.fake.rows = [];
    self.PRR.block.reset(); self.PRR.loop.schedule();
    (window as any).later = rows;
  });
  await page.waitForFunction(() => window.fake.calls.filter((c: any) => c === 'pr_comments').length >= 2);
  await page.evaluate(() => { window.fake.rows = (window as any).later; self.PRR.block.reset(); self.PRR.loop.schedule(); });
  await page.waitForFunction(() => self.PRR.block.hit(self.PRR.block.onPage()[0].container) !== null, null, { timeout: 5000 });
});

it('after a reload a running job is followed and a finished one is shown', {}, async (page: import('playwright').Page) => {
  await run(page);
  await reload(page);
  await panel(page).getByText(/AI is writing a suggestion/).waitFor();
  await finish(page, 'job1', { comment: SUGGESTION });
  await suggestion(page).waitFor();
  await reload(page);
  await suggestion(page).waitFor();
  assert.strictEqual(await suggestion(page).inputValue(), SUGGESTION);
  assert.strictEqual(await calls(page, 'ai.improve'), 1);
});

// three comments of yours on one page: copies of the fixture's one, each with its own id
const SEVERAL = async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const first = self.PRR.block.onPage()[0].container, rows = window.fake.rows;
    for (let i = 1; i < 3; i++) {
      const copy = first.cloneNode(true);
      (copy as HTMLElement).querySelectorAll('[data-prr-block], .prr-label, textarea').forEach((n: any) => n.remove());
      (copy as HTMLElement).id = 'r' + (7000000 + i);
      first.after(copy);
      rows.push(Object.assign({}, rows[0], { id: 7000000 + i, node_id: 'N' + (7000000 + i), thread: 'TX' + i }));
    }
    window.fake.data = Object.fromEntries(rows.slice(0, 1).concat(rows.slice(-2)).map((r: any) => [r.node_id, { status: 'improve' }]));
    window.fake.boxes();
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  });
  await page.waitForFunction(() => self.PRR.block.state().data && self.PRR.ai.marked() === 3 && self.PRR.ai.flags().improve);
};

it('Improve all marked comments is one AI call, each suggestion under its own comment, none applied', {}, async (page: import('playwright').Page) => {
  await SEVERAL(page);
  await page.evaluate(() => { self.PRR.ai.improveAll(); });
  await started(page);
  assert.strictEqual(await page.evaluate(() => window.fake.jobs.job1.input.comments.length), 3);
  await finish(page, 'job1', { comment: SUGGESTION });
  await page.locator('.prr-ai textarea').nth(2).waitFor();
  assert.strictEqual(await page.locator('[data-prr-block] .prr-ai').count(), 3);
  assert.strictEqual(await calls(page, 'ai.improve'), 1);
  assert.deepStrictEqual(await boxed(page), []);
});

it('cancelling one of several leaves the job running for the rest', {}, async (page: import('playwright').Page) => {
  await SEVERAL(page);
  await page.evaluate(() => { self.PRR.ai.improveAll(); });
  await started(page);
  await press(page, 'Cancel');
  assert.strictEqual(await calls(page, 'ai.cancel'), 0);
  await finish(page, 'job1', { comment: SUGGESTION });
  await page.locator('.prr-ai textarea').nth(1).waitFor();
});

for (const [name, setup] of [['the switch off', { settings: { improve: false, ask: false }, data: [{ status: 'improve', suggestion: 'old' }] }],
  ['an AI that does not answer', { command: 'missing', data: [{ status: 'improve', suggestion: 'old' }] }]]) {
  it('with ' + name + ' nothing is drawn and nothing is started', setup, async (page: import('playwright').Page) => {
    assert.strictEqual(await menu(page, 'improve'), false);
    assert.strictEqual(await menu(page, 'ask'), false);
    assert.strictEqual(await page.locator('.prr-ai').count(), 0);
    assert.strictEqual(await page.getByRole('button', { name: /with AI/ }).count(), 0);
    assert.strictEqual(await calls(page, 'ai.improve'), 0);
    if ((setup as any).settings) assert.strictEqual(await calls(page, 'ai.hello'), 0);
  });
}

test('as shipped, a script of the page cannot read a suggestion', { skip: S.skip, timeout: 60000 }, async () => {
  const shipped = S.copyExtension({ asShipped: true });
  await A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
    await menu(page, 'improve');
    await page.waitForTimeout(200);
    await page.keyboard.press('Enter');                   // the instruction has the focus
    await started(page);
    await finish(page, 'job1', { comment: 'SECRET-SUGGESTION `find`' });
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => ({
      text: document.documentElement.outerHTML, boxes: Array.from(document.querySelectorAll('textarea, input'), (b) => (b as HTMLInputElement).value).join(''),
      roots: Array.from(document.querySelectorAll('[data-prr-block]')).filter((h) => h.shadowRoot).length
    }));
    assert.strictEqual(seen.roots, 0);
    assert.ok(!(seen.text + seen.boxes).includes('SECRET-SUGGESTION'));
  }, { from: shipped });
});

const DARK = ['bgColor-default:#0d1117', 'bgColor-muted:#151b23', 'fgColor-default:#f0f6fc', 'fgColor-muted:#9198a1', 'borderColor-default:#3d444d',
  'button-default-bgColor-rest:#212830', 'button-default-borderColor-rest:#3d444d', 'button-default-fgColor-rest:#f0f6fc', 'button-primary-bgColor-rest:#238636'].map((v) => '--' + v).join(';');
const shot = async (page: import('playwright').Page, name: string) => {
  const dir = process.env.PRR_SHOTS;
  if (!dir) return;
  for (const [suffix, colorScheme, width] of [['light', 'light', 1280], ['dark', 'dark', 1280], ['400', 'light', 400]]) {
    await page.emulateMedia({ colorScheme: colorScheme as any });
    await page.setViewportSize({ width: width as number, height: 900 });
    // the fixture has GitHub's page colours but not its variables
    const vars = colorScheme === 'dark' ? await page.addStyleTag({ content: ':root{' + DARK + '}' }) : null;
    await page.locator('[data-prr-block]').first().screenshot({ path: dir + '/' + name + '-' + suffix + '.png' });
    if (vars) await vars.evaluate((n: any) => n.remove());
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 900 });
};

it('one way to close each box, one quiet 28px X on the box padding, and nothing said before it is asked', {}, async (page: import('playwright').Page) => {
  await menu(page, 'ask');
  await suggested(page);
  const boxes = page.locator('.prr-ai');
  assert.strictEqual(await boxes.count(), 2);
  for (const box of await boxes.all()) {
    assert.doesNotMatch(await box.textContent(), /Only you see this|Your comment has not changed\./);
    assert.strictEqual(await box.getByRole('button', { name: /^(Dismiss|Copy)$/, includeHidden: true }).count(), 0);
    const close = box.getByRole('button', { name: 'Close', includeHidden: true });
    const [x, outer] = [await close.boundingBox(), await box.boundingBox()];
    assert.deepStrictEqual([x!.width, x!.height], [28, 28]);
    assert.ok(Math.abs(outer!.x + outer!.width - (x!.x + x!.width) - 13) < 1, 'the X is on the padding');
    assert.strictEqual(await close.evaluate((b: any) => getComputedStyle(b).borderTopColor), 'rgba(0, 0, 0, 0)');
  }
  await shot(page, 'suggestion-and-ask');
});

it('at 400px a button that wraps stays on the right', {}, async (page: import('playwright').Page) => {
  await menu(page, 'improve');
  await page.setViewportSize({ width: 400, height: 900 });
  const right = async (name: string) => {
    const [b, box] = [await panel(page).getByRole('button', { name, exact: true, includeHidden: true }).boundingBox(), await panel(page).boundingBox()];
    assert.ok(Math.abs(box!.x + box!.width - (b!.x + b!.width) - 13) < 1, name + ' is on the right');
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
  await right('Rewrite');
  await right(PUT);
});

it('opening and closing a box does not make the page jump', {}, async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    for (const where of ['prepend', 'append']) { const pad = document.createElement('div'); pad.style.height = '2000px'; (document.body as any)[where](pad); }
  });
  const place = (fromBottom: any) => page.evaluate((gap: any) => {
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
    assert.ok(field!.y + field!.height <= 900, 'the field is in view');
    assert.ok(await y() - low < 250, key + ' moved the page ' + (await y() - low) + 'px');
    await panel(page).getByRole('button', { name: 'Close', includeHidden: true }).click();
  }
});

it('PRR.ai.open opens Improve from the comment the page shows', {}, async (page: import('playwright').Page) => {
  await page.evaluate(() => self.PRR.ai.open(self.PRR.block.onPage()[0], 'improve'));
  await panel(page).getByLabel('Tell the AI what to change').waitFor();
});

const WRITTEN = '**Yes**, but only here.\n\n- `find` returns nothing.\n\n```ts\nconst item = find(id); // ' + 'a long line '.repeat(20) + '\n```\n\nSee src/a.ts:12.';
const drawn = (box: any) => box.evaluate((n: any) => {
  const pre = n.querySelector('pre');
  return { strong: n.querySelector('strong').textContent, items: n.querySelectorAll('li').length, raw: /\*\*|```/.test(n.textContent),
    scrolls: pre.scrollWidth > pre.clientWidth, inside: pre.getBoundingClientRect().right <= n.closest('.prr-ai').getBoundingClientRect().right };
});
const DRAWN = { strong: 'Yes', items: 1, raw: false, scrolls: true, inside: true };

it('a new suggestion is drawn as markdown, and Use this puts the text as written in the box', {}, async (page: import('playwright').Page) => {
  await suggested(page);
  await press(page, 'Rewrite');
  await started(page, 2);
  await suggestion(page).fill('My own words.');
  await finish(page, 'job2', { comment: WRITTEN });
  const box = panel(page).locator('.prr-fresh .prr-answer');
  await box.waitFor();
  assert.deepStrictEqual(await drawn(box), DRAWN);
  await press(page, 'Use this suggestion');
  assert.strictEqual(await suggestion(page).inputValue(), WRITTEN);
});

it('closing Improve puts the keyboard back on its button', {}, async (page: import('playwright').Page) => {
  await page.locator('[data-act="improve-comment"]').first().click();
  await press(page, 'Close');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('*')).some((n) => (n.shadowRoot?.activeElement as HTMLElement | null)?.dataset.act === 'improve-comment'));
});

it('a pending reply whose Needs work is kept on its thread counts for Improve all', {}, async (page: import('playwright').Page) => {
  const count = await page.evaluate(async () => {
    const [reply] = window.fake.rows;
    const first = Object.assign({}, reply, { id: 1, node_id: 'FIRST', pending: false, mine: false, author: 'sam-k' });
    window.fake.rows.unshift(first);
    window.fake.data = { [first.node_id]: { status: 'improve' } };
    await self.PRR.block.refresh();
    return self.PRR.ai.marked();
  });
  assert.strictEqual(count, 1);
});

it('a saved suggestion makes the thread Ready, with every pending comment of yours in it', { data: [{ status: 'improve' }] }, async (page: import('playwright').Page, rows: any) => {
  await page.evaluate(() => { const f = (window as any).fake; f.rows.push({ ...f.rows[0], id: 990, node_id: 'TWIN', body: 'And here?' }); f.data.TWIN = { status: 'improve' }; });
  await reload(page);
  await suggested(page);
  await press(page, PUT);
  await panel(page).getByText(DONE).waitFor();
  await page.evaluate((text: string) => { window.fake.rows[0].body = text; const form = document.querySelector<HTMLElement>('form.js-comment-update'); form!.style.display = 'none'; }, SUGGESTION);
  await page.waitForFunction((node: string) => (window as any).fake.data[node]?.status === 'ready' && (window as any).fake.data.TWIN.status === 'ready', rows[0].node_id, { timeout: 10000 });
});
