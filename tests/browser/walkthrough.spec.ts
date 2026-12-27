// The walkthrough under the description on the Conversation page, on made-up pages with a stand-in helper
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');
const L = require('./layout.ts');

const entry = () => JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8')).content_scripts[0];
const OPEN = S.copyExtension();
const SHIPPED = S.copyExtension({ asShipped: true });
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const URL = 'https://github.com/acme/widgets/pull/42';
const OLD = 'c'.repeat(40);
const sha = (p: string) => crypto.createHash('sha256').update(p).digest('hex');

const hunk = (...rows: any[]) => [['@', 1, '@@ -1,6 +1,6 @@'], ...rows];
const FILES = [
  { path: 'src/cart/total.ts', status: 'changed', lines: hunk([' ', 1, 'export function total(cart: Cart) {'], ['-', 2, '  return cart.items.reduce((sum, i) => sum + find(i).price, 0);'], ['+', 2, '  // an item can have left the shop'], ['+', 3, '  return cart.items.reduce((sum, i) => sum + (find(i)?.price ?? 0), 0);'], [' ', 4, '}']) },
  { path: 'src/cart/discount.ts', status: 'added', lines: hunk(['+', 1, 'export const discount = (total: number) => (total > 50 ? 5 : 0);']) },
  { path: 'src/cart/summary.ts', status: 'changed', lines: hunk(['-', 4, "label: 'Total'"], ['+', 4, "label: 'Total after discount'"]) },
  { path: 'docs/cart.md', status: 'changed', lines: hunk(['+', 2, 'Totals skip items that have left the shop.']) }
];
const ANSWER = () => ({
  summary: 'The cart total no longer fails when an item has left the shop, and orders over 50 get a discount.',
  changes: [
    { title: 'A missing item no longer breaks the total', before: { text: 'The total failed with an error.', quote: 'find(i).price' }, after: { text: 'The item counts as zero.', quote: 'find(i)?.price ?? 0' }, files: [{ path: 'src/cart/total.ts' }], commits: ['aaaaaaa'] },
    { title: 'Orders over 50 get a discount', files: [{ path: 'src/cart/discount.ts' }, { path: 'src/cart/summary.ts' }], commits: ['bbbbbbb', 'aaaaaaa'] }
  ],
  points: [{ point: 1, change: 1, note: 'A missing item counts as zero' }, { point: 2, change: 2, note: '' }],
  out_of_scope: [{ path: 'docs/cart.md', text: 'Adds a note to the documentation.' }],
  picture: {
    nodes: [
      { id: 'page', label: 'Cart page', changed: false },
      { id: 'sum', label: 'Summary line', path: 'src/cart/summary.ts', line: 4, changed: true },
      { id: 'total', label: 'Add up the total', path: 'src/cart/total.ts', line: 3, changed: true },
      { id: 'off', label: 'Work out the discount', path: 'src/cart/discount.ts', line: 1, changed: true }
    ],
    edges: [{ from: 'page', to: 'sum', label: 'shows' }, { from: 'sum', to: 'total', label: 'asks for' }, { from: 'sum', to: 'off', label: 'asks for' }]
  }
});
const POINTS = [
  { text: 'No error for a removed item.', state: 'met', note: '' },
  { text: 'The discount is shown.', state: 'partly', note: '' },
  { text: 'The receipt shows it too.', state: 'missing', note: '' }
];
const ENTRY = (answer?: any) => ({
  head: OLD, files: FILES, commits: [{ sha: 'a'.repeat(40), title: 'Guard the lookup' }, { sha: 'b'.repeat(40), title: 'Add the discount' }],
  ticket: { state: 'read', title: 'Totals survive removed items', url: 'https://tickets.example.com/7', answer: '', points: POINTS },
  not_read: [], answers: [JSON.stringify(answer ?? ANSWER())]
});
const DONE = (more?: any, answer?: any) => Object.assign({ walkthrough: ENTRY(answer) }, more);

// runs in the page: `fake` is the helper and the two settings, which files outside this part own
function fake(setup: any) {
  const state = Object.assign({ command: 'ok', run: null, walkthrough: null, stale: false, since: 0, settings: {}, start: null, calls: [] }, setup);
  const answer = (m: any) => {
    if (m.type !== 'row.op') return { ok: false };
    state.calls.push({ op: m.op, fields: m.fields });
    if (m.op === 'walkthrough_get' && state.fail > 0) { state.fail -= 1; return { ok: false }; }
    if (m.op === 'walkthrough_get') return { ok: true, answer_command: state.command, run: state.run, walkthrough: state.walkthrough, stale: state.stale, since: state.since };
    if (m.op === 'walkthrough_start') {
      if (state.start) return Object.assign({ ok: true, started: false }, state.start);
      state.run = { state: 'running' };
      return { ok: true, started: true, head: 'c'.repeat(40) };
    }
    if (m.op === 'walkthrough_cancel') { state.run = null; if (m.fields.remove) state.walkthrough = null; return { ok: true, cancelled: true }; }
    return { ok: false };
  };
  window.fake = state;
  state.stored = Object.assign({}, state.stored);
  const get = (keys: any, done: any) => {
    if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); }
    const out = keys === 'prr.settings' ? { 'prr.settings': state.settings } : keys in state.stored ? { [keys]: state.stored[keys] } : {};
    if (done) done(out);
    return Promise.resolve(out);
  };
  const event = { addListener() {}, removeListener() {} };
  state.changeSettings = (settings: any) => { state.settings = settings; window.dispatchEvent(new Event('focus')); };
  (window as any).chrome = {
    runtime: { id: 'fake', sendMessage: (((m: any, done: any) => { const reply = answer(m); setTimeout(() => done && done(reply), 10); }) as any), getManifest: (() => ({})) as any, onMessage: ({ addListener() {} } as any), getURL: (p: any) => p },
    storage: { local: { get: get as any, set: async (more: any) => { Object.assign(state.stored, JSON.parse(JSON.stringify(more))); } }, sync: { get: get as any, set: async () => {} }, onChanged: (event as any) }
  };
}

let browser: import('playwright').Browser;
before(async () => { if (!S.skip) browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, args: ['--headless=new'] }); });
after(async () => { if (browser) await browser.close(); });

// moves the page's clock on in steps, with a real frame after each: scrolling needs one
const pass = async (page: import('playwright').Page, ms: number) => {
  const steps = Math.max(2, Math.ceil(ms / 400));
  for (let i = 0; i < steps; i++) { await page.clock.runFor(Math.ceil(ms / steps)); await page.waitForTimeout(20); }
};
const host = '.prr-wt-host';
const stamp = (page: import('playwright').Page) => page.evaluate(() => document.documentElement.dataset.prrWalkthroughState);
const calls = (page: import('playwright').Page, op: string) => page.evaluate((name) => window.fake.calls.filter((c: any) => c.op === name), op);

async function withPage(setup: any, run: any, { html, url = URL, from = OPEN, width = 1280, scheme = 'light' }: any = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: (scheme as any) });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    await page.clock.install();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const body = html ?? S.fixture('walkthrough-conversation.html').replace('data-color-mode="dark"', 'data-color-mode="' + scheme + '"');
    await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body }) : route.abort()));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate('(' + fake + ')(' + JSON.stringify(setup) + ')');
    for (const file of entry().js) {
      await page.addScriptTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
      if (file === 'lib/settings.js') await page.evaluate(() => { self.PRR_SETTINGS.read = async () => Object.assign({ walkthrough: true, picture: true }, window.fake.settings); });
    }
    for (const file of entry().css) await page.addStyleTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    // Actions is another part's: here only the calls that reach it are counted
    await page.evaluate(() => { window.bar = []; self.PRR.block = Object.assign(self.PRR.block || {}, { redrawBar: () => window.bar.push(self.PRR.walkthrough.offer()) }); self.PRR.pageActions = Object.assign(self.PRR.pageActions || {}, { focus: () => { window.actionsFocused = true; } }); self.PRR.loop.schedule(); });
    await pass(page, 800);
    await run(page);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

const t = (name: any, run: any) => test(name, { skip: S.skip, timeout: 120000 }, run);
const wt = (page: import('playwright').Page, selector: string) => page.locator(host + ' ' + selector);
const shown = (page: import('playwright').Page, text: string) => wt(page, 'span:not([role]):text-is("' + text + '")');
const offer = (page: import('playwright').Page) => page.evaluate(() => self.PRR.walkthrough.offer());
const press = (page: import('playwright').Page) => page.evaluate(() => self.PRR.walkthrough.press());
const focused = (part: any) => part.evaluate((n: any) => n.getRootNode().activeElement === n);
const inView = (page: import('playwright').Page) => page.evaluate(() => { const b = document.querySelector('.prr-wt-host')!.getBoundingClientRect(); return b.top >= 0 && b.top < window.innerHeight; });
// enough page below and above for a scroll to show
const spaced = (html: string) => html.replace('<body>', '<body><div style="height:1400px"></div>').replace('</body>', '<div style="height:1400px"></div></body>');

t('before it is asked for there is no box and no button, only the offer for Actions', () => withPage({}, async (page: import('playwright').Page) => {
  assert.equal(await stamp(page), 'shown');
  assert.equal(await page.locator(host).count(), 0);
  assert.deepEqual(await offer(page), { state: 'none', since: 0 });
  assert.deepEqual(await page.evaluate(() => window.bar.at(-1)), { state: 'none', since: 0 });
  assert.equal((await calls(page, 'walkthrough_start')).length, 0);
}));

t('press starts it with no instructions from the page, puts the waiting box in view with its heading focused, then draws the sections', () => withPage({}, async (page: import('playwright').Page) => {
  await press(page);
  assert.equal(await page.evaluate(() => document.querySelector('#issue-1234567')!.nextElementSibling!.className), 'prr-wt-host', 'drawn at once');
  assert.equal(await inView(page), true);
  assert.equal(await focused(wt(page, 'h2')), true);
  assert.equal(await wt(page, '[role=status]').textContent(), 'AI is writing the walkthrough…');
  assert.equal((await offer(page))!.state, 'waiting');
  assert.equal((await wt(page, 'button:text-is("Cancel")').boundingBox())!.height, 28);
  const [sent] = await calls(page, 'walkthrough_start');
  assert.deepEqual([sent.fields.owner, sent.fields.repo, sent.fields.pr, sent.fields.again], ['acme', 'widgets', 42, false]);
  assert.equal(sent.fields.instructions, undefined);
  await page.evaluate((found) => { window.fake.run = null; window.fake.walkthrough = found; }, ENTRY());
  await wt(page, 'section h3.sub').first().waitFor();
  assert.equal((await offer(page))!.state, 'done');
  assert.equal(await wt(page, '[role=status]').textContent(), 'Walkthrough ready');
  assert.equal(await focused(wt(page, 'h2')), true, 'the focus stays on the heading');
  assert.deepEqual(await wt(page, 'h3').allInnerTexts(), ['Summary', 'Ticket\n1 met, 1 partly, 1 missing', 'Changes the ticket did not ask for', 'A missing item no longer breaks the total', 'Orders over 50 get a discount', 'Other changes']);
  assert.ok((await wt(page, 'h3:text-is("Summary")').boundingBox())!.width <= 1, 'no second bar under the title');
  assert.equal(await wt(page, 'details[open]').count(), 0);
  assert.equal(await wt(page, 'svg.pic').count(), 1);
  assert.equal(await wt(page, 'svg.pic').getAttribute('aria-label'), 'Picture of the change, described in the list below');
  assert.match((await wt(page, 'ul.hidden li').allTextContents()).join(' '), /Summary line \(changed\), asks for, to Add up the total \(changed\)\./);
  assert.deepEqual([...new Set(await wt(page, 'svg .flag').allTextContents())], ['Changed']);
  assert.equal(await wt(page, 'svg rect.back').count(), 3, 'a plate behind each arrow label');
  assert.equal(await wt(page, 'ul.hidden li').count(), 3);
  assert.match(await wt(page, '.point').nth(2).innerText(), /Missing\s+The receipt shows it too\.\s+No change does this/);
}));

t('a ticket point opens and focuses its change, and only a missing one says no change adds it', () => {
  const answer = ANSWER();
  answer.points = [{ point: 1, change: 2, note: '' }];
  return withPage(DONE({}, answer), async (page: import('playwright').Page) => {
    assert.equal(await wt(page, 'details[data-id=box1] > summary .count').innerText(), 'Change 2 of 3');
    assert.doesNotMatch(await wt(page, '.point').nth(1).innerText(), /No change does this/);
    await wt(page, 'button:text-is("Go to change 2")').focus();
    await page.keyboard.press('Enter');
    assert.equal(await wt(page, 'details[data-id=box1]').evaluate((d) => (d as HTMLDetailsElement).open), true);
    assert.equal(await focused(wt(page, 'details[data-id=box1] > summary')), true);
  });
});

t('backticks are drawn as code, each part has its own paragraph, and with no ticket the note names only the description', () => {
  const found = ENTRY();
  const one = ANSWER(), two = { summary: 'Also `total()` is faster.' };
  one.summary = 'The `cart` total is safe.';
  one.changes[0].title = 'Guard `find`';
  one.changes[0].after!.text = 'It uses `0`.';
  found.answers = [JSON.stringify(one), JSON.stringify(two)];
  found.ticket = { state: 'none', title: '', url: '', answer: '', points: [] };
  return withPage({ walkthrough: found }, async (page: import('playwright').Page) => {
    assert.deepEqual(await wt(page, 'h3:text-is("Summary") + .body > p').evaluateAll((all) => all.slice(0, 2).map((p) => p.textContent)), ['The cart total is safe.', 'Also total() is faster.']);
    assert.deepEqual(await wt(page, 'h3:text-is("Summary") + .body > p > code').allTextContents(), ['cart', 'total()']);
    assert.equal(await wt(page, 'details[data-id=box0] > summary code').textContent(), 'find');
    assert.equal(await wt(page, 'details[data-id=box0] .two code').textContent(), '0');
    assert.equal(await wt(page, 'h3:text-is("Changes the description does not mention")').count(), 1);
  });
});

t('the fold button hides it all but the heading, and is remembered for this pull request', async () => {
  await withPage(DONE(), async (page: import('playwright').Page) => {
    await wt(page, 'button[aria-label="Walkthrough"][aria-expanded="true"]').focus();
    await page.keyboard.press('Enter');
    await wt(page, 'button[aria-label="Walkthrough"][aria-expanded="false"]').waitFor();
    assert.equal(await wt(page, 'details').count(), 0);
    assert.equal(await wt(page, '.body').count(), 0);
    assert.equal(await focused(wt(page, 'button[aria-label="Walkthrough"][aria-expanded="false"]')), true);
    assert.deepEqual(await page.evaluate(() => window.fake.stored['prr.walkthrough.folded']), ['acme/widgets#42']);
    await press(page);
    await wt(page, 'details').first().waitFor();
  });
  await withPage(DONE({ stored: { 'prr.walkthrough.folded': ['acme/widgets#42'] } }), async (page: import('playwright').Page) => {
    assert.equal(await wt(page, 'details').count(), 0);
    assert.equal(await wt(page, 'h2').count(), 1);
  });
});

t('Go to walkthrough scrolls a finished one to the top and focuses its heading', () => withPage(DONE(), async (page: import('playwright').Page) => {
  await press(page);
  const top = await page.evaluate(() => document.querySelector('.prr-wt-host')!.getBoundingClientRect().top);
  assert.ok(Math.abs(top - 80) <= 2, 'at ' + top);
  assert.equal(await focused(wt(page, 'h2')), true);
  assert.equal((await calls(page, 'walkthrough_start')).length, 0);
}, { html: spaced(S.fixture('walkthrough-conversation.html')) }));

t('a box opens by keyboard to before and after, the code, and links to Files changed and the commit', () => withPage(DONE(), async (page: import('playwright').Page) => {
  await wt(page, 'summary').first().focus();
  await page.keyboard.press('Enter');
  const box = wt(page, 'details[data-id=box0]');
  assert.equal(await box.evaluate((d) => (d as HTMLDetailsElement).open), true);
  assert.deepEqual(await box.locator('h4').allInnerTexts(), ['Before', 'After']);
  assert.equal(await box.locator('tr.add').count(), 2);
  assert.equal(await box.locator('.kw').first().innerText(), 'export');
  assert.equal(await box.locator('a:text-is("View in Files changed")').getAttribute('href'), '/acme/widgets/pull/42/files#diff-' + sha('src/cart/total.ts'));
  assert.equal(await box.locator('a:text-is("Whole file")').getAttribute('href'), '/acme/widgets/blob/' + OLD + '/src/cart/total.ts');
  await box.locator('details summary').click();
  assert.equal(await box.locator('a:text-is("aaaaaaa")').getAttribute('href'), '/acme/widgets/pull/42/commits/' + 'a'.repeat(40));
  await page.evaluate(() => document.dispatchEvent(new Event('turbo:load')));
  await pass(page, 400);
  assert.equal(await box.evaluate((d) => (d as HTMLDetailsElement).open), true, 'a redraw keeps the box open');
  assert.equal(await page.locator(host).count(), 1);
}));

t('Cancel with nothing older removes the box and gives the focus to Actions', () => withPage({}, async (page: import('playwright').Page) => {
  await press(page);
  await wt(page, 'button:text-is("Cancel")').click();
  await page.waitForFunction(() => window.actionsFocused);
  assert.equal(await page.locator(host).count(), 0);
  assert.equal((await offer(page))!.state, 'none');
  assert.equal((await calls(page, 'walkthrough_cancel')).length, 1);
}));

t('Cancel with an older one shows it again and focuses its heading', () => withPage(DONE({ run: { state: 'running' } }), async (page: import('playwright').Page) => {
  await wt(page, 'button:text-is("Cancel")').click();
  await wt(page, 'details').first().waitFor();
  await wt(page, 'button:text-is("Cancel")').waitFor({ state: 'detached' });
  assert.equal(await focused(wt(page, 'h2')), true);
}));

t('a failure says why and Try again starts over', () => withPage({ run: { state: 'failed', detail: 'The AI command did not finish.' } }, async (page: import('playwright').Page) => {
  assert.equal(await wt(page, '[role=alert]').innerText(), 'The AI command did not finish.');
  assert.equal((await offer(page))!.state, 'failed');
  assert.equal(await wt(page, 'h2').innerText(), 'Walkthrough');
  await wt(page, 'button:text-is("Try again")').click();
  await shown(page, 'AI is writing the walkthrough…').waitFor();
}));

t('a refusal to start and an unreadable answer are failures too', async () => {
  await withPage({ start: { message: 'GitHub could not be read. Try again.' } }, async (page: import('playwright').Page) => {
    await press(page);
    await wt(page, '[role=alert]').waitFor();
    assert.equal(await wt(page, '[role=alert]').innerText(), 'GitHub could not be read. Try again.');
  });
  await withPage(DONE({}, { nothing: true }), async (page: import('playwright').Page) => {
    assert.equal(await wt(page, '[role=alert]').innerText(), 'The AI answer could not be read.');
  });
});

t('after a push the old one stays, says how many commits came since, and Update asks again', () => withPage(DONE({ stale: true, since: 2 }), async (page: import('playwright').Page) => {
  await shown(page, '2 new commits since this was made').waitFor();
  assert.deepEqual(await offer(page), { state: 'stale', since: 2 });
  await wt(page, 'button:text-is("Update walkthrough")').click();
  await shown(page, 'AI is writing the walkthrough…').waitFor();
  assert.equal((await calls(page, 'walkthrough_start'))[0].fields.again, true);
}));

t('one failed read keeps the box, and three say it could not be read', () => withPage({ run: { state: 'running' } }, async (page: import('playwright').Page) => {
  await page.evaluate(() => { window.fake.fail = 1; });
  await pass(page, 1600);
  assert.equal(await shown(page, 'AI is writing the walkthrough…').count(), 1);
  assert.equal(await wt(page, '[role=alert]').count(), 0);
  await page.evaluate(() => { window.fake.fail = 3; });
  await wt(page, '[role=alert]:text-is("Could not load the walkthrough.")').waitFor();
}));

t('Write again replaces a finished one, and folding keeps an open change', () => withPage(DONE(), async (page: import('playwright').Page) => {
  await wt(page, 'details[data-id=box0] > summary').click();
  await wt(page, 'button[aria-label="Walkthrough"][aria-expanded="true"]').click();
  await wt(page, 'button[aria-label="Walkthrough"][aria-expanded="false"]').click();
  assert.equal(await wt(page, 'details[data-id=box0]').evaluate((d) => (d as HTMLDetailsElement).open), true);
  await wt(page, 'button:text-is("Write again")').click();
  await shown(page, 'AI is writing the walkthrough…').waitFor();
  assert.equal((await calls(page, 'walkthrough_start'))[0].fields.again, true);
}));

t('Remove asks first, then takes the finished walkthrough away', () => withPage(DONE(), async (page: import('playwright').Page) => {
  await wt(page, 'button:text-is("Remove")').click();
  await page.locator('[data-prr-confirm]').waitFor({ state: 'attached' });
  assert.equal((await calls(page, 'walkthrough_cancel')).length, 0);
  // the dialog is in a closed shadow root: Cancel has the focus and the next stop is Remove walkthrough
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.fake.calls.some((c: any) => c.op === 'walkthrough_cancel' && c.fields.remove === true));
}));

t('Try again after a failed update uses the finished parts again', () => withPage(DONE({ run: { state: 'failed', detail: 'No.' }, stale: true }), async (page: import('playwright').Page) => {
  await wt(page, 'button:text-is("Try again")').click();
  await page.waitForFunction(() => window.fake.calls.some((c: any) => c.op === 'walkthrough_start'));
  assert.equal((await calls(page, 'walkthrough_start'))[0].fields.again, false);
}));

t('a part of the answer that cannot be read is named', () => {
  const found = ENTRY();
  found.answers.push('I could not do it');
  return withPage({ walkthrough: found }, async (page: import('playwright').Page) => {
    assert.equal(await wt(page, ':text("Some of the AI answer could not be read")').count(), 1);
  });
});

const pageStyle = (scheme: string) => 'body{margin:0;padding:16px;font:14px -apple-system,sans-serif;background:' + (scheme === 'dark' ? '#0d1117;color:#f0f6fc' : '#fff;color:#1f2328')
  + '}nav,#partial-discussion-sidebar,#review-changes-modal,#issuecomment-1{display:none}#issue-1234567{border:1px solid #8886;border-radius:6px;padding:0 16px}';

t('a wide picture is a named stop for the Tab key, and a narrow frame gets one column', async () => {
  const wide = ANSWER();
  for (const id of ['a', 'b', 'c', 'd']) {
    wide.picture.nodes.push({ id, label: 'Part ' + id, changed: false });
    wide.picture.edges.push({ from: 'page', to: id, label: 'shows' });
  }
  await withPage(DONE({}, wide), async (page: import('playwright').Page) => {
    assert.deepEqual([await wt(page, '.picture').getAttribute('tabindex'), await wt(page, '.picture').getAttribute('aria-label')], ['0', 'Picture, scrolls sideways']);
  }, { width: 700 });
  await withPage(DONE(), async (page: import('playwright').Page) => {
    assert.equal(await wt(page, '.picture').getAttribute('tabindex'), null);
  });
  await withPage(DONE({}, wide), async (page: import('playwright').Page) => {
    await page.addStyleTag({ content: pageStyle('light') });
    await pass(page, 200);
    const got = await wt(page, '.picture').evaluate((p) => ({ inside: p.scrollWidth <= p.clientWidth, lefts: new Set([...p.querySelectorAll('rect:not(.back)')].map((r) => r.getAttribute('x'))).size, scale: p.querySelector('svg')!.getBoundingClientRect().width / Number(p.querySelector('svg')!.getAttribute('width')) }));
    assert.deepEqual(got, { inside: true, lefts: 1, scale: 1 });
    assert.equal(await wt(page, '.picture').getAttribute('tabindex'), null);
  }, { width: 360 });
  await withPage(DONE(), async (page: import('playwright').Page) => {
    await page.addStyleTag({ content: pageStyle('light') });
    await pass(page, 200);
    await wt(page, 'svg.pic').waitFor({ state: 'attached' });
    if (SHOTS) await wt(page, '.picture').screenshot({ path: path.join(SHOTS, 'picture-360.png') });
    assert.equal(await wt(page, '.picture').evaluate((p) => p.scrollWidth <= p.clientWidth), true);
  }, { width: 360 });
});

t('a bad picture is left out without a word, and the picture switch hides a good one', async () => {
  const bad = ANSWER();
  bad.picture.edges[0].to = 'nowhere';
  await withPage(DONE({}, bad), async (page: import('playwright').Page) => {
    assert.equal(await wt(page, '.drawing svg').count(), 0);
    assert.equal(await wt(page, '[role=alert]').count(), 0);
    assert.equal(await wt(page, 'h3:text-is("Summary")').count(), 1);
  });
  await withPage(DONE({ settings: { picture: false } }), async (page: import('playwright').Page) => {
    assert.equal(await wt(page, '.drawing svg').count(), 0);
  });
});

t('with the answer command missing or the switch off, nothing is drawn and nothing starts', async () => {
  await withPage({ command: 'missing' }, async (page: import('playwright').Page) => {
    assert.equal(await stamp(page), 'off');
    assert.equal(await page.locator(host).count(), 0);
    assert.equal(await offer(page), null);
  });
  await withPage({ settings: { walkthrough: false } }, async (page: import('playwright').Page) => {
    assert.equal(await page.locator(host).count(), 0);
    assert.equal((await calls(page, 'walkthrough_get')).length + (await calls(page, 'walkthrough_start')).length, 0);
    assert.equal(await offer(page), null);
    await page.evaluate(() => window.fake.changeSettings({}));
    await page.waitForFunction(() => self.PRR.walkthrough.offer());
  });
});

t('AI and GitHub text is drawn as text, never as markup', () => {
  const hostile = '<img src=x onerror="document.title=1">';
  const answer = ANSWER();
  answer.summary = hostile;
  answer.changes[0].title = hostile;
  answer.picture.nodes[0].label = hostile;
  return withPage(DONE({}, answer), async (page: import('playwright').Page) => {
    assert.equal(await wt(page, 'img').count(), 0);
    assert.equal(await wt(page, 'h3:text-is("Summary") + .body > p').first().innerText(), hostile);
    assert.notEqual(await page.title(), '1');
  });
});

const REAL = () => S.fixture('real-conversation.html');

t('on the real Conversation page it follows the description box, lines up with it, and keeps GitHub\'s gaps', () => withPage(DONE(), async (page: import('playwright').Page) => {
  const got = await page.evaluate(() => {
    const own = document.querySelector('.prr-wt-host'), box = document.getElementById('pullrequest-7654321');
    const a = own!.getBoundingClientRect(), b = box!.getBoundingClientRect(), item = own!.closest('.TimelineItem')!.getBoundingClientRect();
    return { after: own!.previousElementSibling!.id, parent: own!.parentElement!.id, left: a.left - b.left, above: a.top - b.bottom, below: item.bottom - a.bottom };
  });
  assert.deepEqual(got, { after: 'pullrequest-7654321', parent: 'issue-1234567', left: 0, above: 16, below: 16 });
}, { html: REAL() }));

t('GitHub\'s timeline line never crosses a box, at 1280 and 400, light and dark', async () => {
  for (const scheme of ['light', 'dark']) {
    for (const width of [1280, 400]) {
      for (const [, setup] of STATES.slice(1)) {
        await withPage(setup, async (page: import('playwright').Page) => {
          // tall enough that a whole card is in the window
          await page.setViewportSize({ width, height: 3000 });
          const all = wt(page, '.w > .card');
          await all.first().waitFor();
          for (let i = 0; i < await all.count(); i += 1) await L.notCrossed(all.nth(i), 'card ' + i + ' ' + scheme + ' ' + width);
        }, { width, scheme, html: REAL().replace('data-color-mode="dark"', 'data-color-mode="' + scheme + '"') });
      }
    }
  }
});

t('with no description box, or on Files changed, nothing is added', async () => {
  const gone = REAL().replace(/<rails-partial class="d-contents__KzrRnz">\s*<div class="TimelineItem TimelineItem--condensed[\s\S]*?<\/rails-partial>/, '');
  await withPage({}, async (page: import('playwright').Page) => {
    assert.equal(await stamp(page), 'no-anchor');
    assert.equal(await page.locator(host).count(), 0);
  }, { html: gone });
  await withPage({}, async (page: import('playwright').Page) => {
    assert.equal(await stamp(page), 'idle');
    assert.equal(await page.locator(host).count(), 0);
  }, { url: URL + '/files' });
});

t('as shipped the shadow root is closed', () => withPage(DONE(), async (page: import('playwright').Page) => {
  const seen = await page.evaluate(() => {
    const own = document.querySelector('.prr-wt-host');
    return { root: own!.shadowRoot, text: own!.textContent, drawn: own!.getBoundingClientRect().height > 20 };
  });
  assert.deepEqual(seen, { root: null, text: '', drawn: true });
}, { from: SHIPPED }));

const STATES = [
  ['1-none', {}],
  ['2-waiting', { run: { state: 'running' } }],
  ['3-failed', { run: { state: 'failed', detail: 'The AI command did not finish.' } }],
  ['4-done', DONE()],
  ['5-box-open', DONE()],
  ['6-stale', DONE({ stale: true, since: 2 })],
  ['7-folded', DONE({ stored: { 'prr.walkthrough.folded': ['acme/widgets#42'] } })],
  ['8-failed-with-old', DONE({ run: { state: 'failed', detail: 'The AI command did not finish.' } })]
];
t('every state fits at 1280 and 400 wide, light and dark', async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const scheme of ['light', 'dark']) {
    for (const width of [1280, 400]) {
      for (const [name, setup] of STATES) {
        await withPage(setup, async (page: import('playwright').Page) => {
          if (name === '5-box-open') {
            await wt(page, 'details[data-id=box0] > summary').click();
            await wt(page, 'details[data-id=box0c] > summary').click();
          }
          await pass(page, 100);
          const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
          assert.ok(fits, name + ' scrolls sideways at ' + width);
          if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '-' + scheme + '-' + width + '.png'), fullPage: true });
        }, { width, scheme, html: REAL().replace('data-color-mode="dark"', 'data-color-mode="' + scheme + '"') });
      }
    }
  }
});

t('Cancel while it is still starting cancels once the start answers', () => withPage({}, async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const f = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = (((m: any, done: any) => {
      if (m!.op !== 'walkthrough_start') return f(m, done);
      setTimeout(() => { window.fake.run = { state: 'running' }; done({ ok: true, started: true }); }, 1500);
    }) as any);
  });
  await press(page);
  await wt(page, 'button:text-is("Cancel")').click();
  await pass(page, 2500);
  assert.equal(await page.evaluate(() => window.fake.run), null);
  assert.equal(await page.locator(host).count(), 0);
}));

t('coming back to the tab asks again, so commits pushed meanwhile are seen', async () => {
  await withPage(DONE({}), async (page: import('playwright').Page) => {
    const before = (await calls(page, 'walkthrough_get')).length;
    await page.evaluate(() => window.fake.changeSettings({}));
    await page.waitForFunction((n: number) => window.fake.calls.filter((c: any) => c.op === 'walkthrough_get').length > n, before);
  });
});
