// The walkthrough under the description on the Conversation page, on made-up pages with a stand-in helper
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.js');

const entry = () => JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8')).content_scripts[0];
const OPEN = S.copyExtension();
const SHIPPED = S.copyExtension({ asShipped: true });
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const URL = 'https://github.com/acme/widgets/pull/42';
const OLD = 'c'.repeat(40);
const sha = (p) => crypto.createHash('sha256').update(p).digest('hex');

const hunk = (...rows) => [['@', 1, '@@ -1,6 +1,6 @@'], ...rows];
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
const ENTRY = (answer) => ({
  head: OLD, files: FILES, commits: [{ sha: 'a'.repeat(40), title: 'Guard the lookup' }, { sha: 'b'.repeat(40), title: 'Add the discount' }],
  ticket: { state: 'read', title: 'Totals survive removed items', url: 'https://tickets.example.com/7', answer: '', points: POINTS },
  not_read: [], answers: [JSON.stringify(answer ?? ANSWER())]
});
const DONE = (more, answer) => Object.assign({ walkthrough: ENTRY(answer) }, more);

// runs in the page: `fake` is the helper and the two settings, which files outside this part own
function fake(setup) {
  const state = Object.assign({ command: 'ok', run: null, walkthrough: null, stale: false, since: 0, settings: {}, start: null, calls: [] }, setup);
  const answer = (m) => {
    if (m.type !== 'row.op') return { ok: false };
    state.calls.push({ op: m.op, fields: m.fields });
    if (m.op === 'walkthrough_get' && state.fail > 0) { state.fail -= 1; return { ok: false }; }
    if (m.op === 'walkthrough_get') return { ok: true, answer_command: state.command, run: state.run, walkthrough: state.walkthrough, stale: state.stale, since: state.since };
    if (m.op === 'walkthrough_start') {
      if (state.start) return Object.assign({ ok: true, started: false }, state.start);
      state.run = { state: 'running' };
      return { ok: true, started: true, head: 'c'.repeat(40) };
    }
    if (m.op === 'walkthrough_cancel') { state.run = null; return { ok: true, cancelled: true }; }
    return { ok: false };
  };
  window.fake = state;
  const get = (keys, done) => {
    const out = keys === 'prr.settings' ? { 'prr.settings': state.settings } : {};
    if (done) done(out);
    return Promise.resolve(out);
  };
  const event = { addListener() {}, removeListener() {} };
  state.changeSettings = (settings) => { state.settings = settings; window.dispatchEvent(new Event('focus')); };
  window.chrome = {
    runtime: { id: 'fake', sendMessage: (m, done) => { const reply = answer(m); setTimeout(() => done && done(reply), 10); }, getManifest: () => ({}), onMessage: { addListener() {} }, getURL: (p) => p },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

let browser;
before(async () => { if (!S.skip) browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, args: ['--headless=new'] }); });
after(async () => { if (browser) await browser.close(); });

const host = '.prr-wt-host';
const stamp = (page) => page.evaluate(() => document.documentElement.dataset.prrWalkthroughState);
const calls = (page, op) => page.evaluate((name) => window.fake.calls.filter((c) => c.op === name), op);

async function withPage(setup, run, { html, url = URL, from = OPEN, width = 1280, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const body = html ?? S.fixture('walkthrough-conversation.html').replace('data-color-mode="dark"', 'data-color-mode="' + scheme + '"');
    await page.route('**/*', (route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body }) : route.abort()));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate('(' + fake + ')(' + JSON.stringify(setup) + ')');
    for (const file of entry().js) {
      await page.addScriptTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
      if (file === 'lib/settings.js') await page.evaluate(() => { self.PRR_SETTINGS.read = async () => Object.assign({ walkthrough: true, picture: true }, window.fake.settings); });
    }
    for (const file of entry().css) await page.addStyleTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    await page.evaluate(() => self.PRR.loop.schedule());
    await page.waitForTimeout(800);
    await run(page);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

const t = (name, run) => test(name, { skip: S.skip, timeout: 120000 }, run);
const wt = (page, selector) => page.locator(host + ' ' + selector);
const shown = (page, text) => wt(page, 'span:not([role]):text-is("' + text + '")');
const create = (page) => wt(page, 'button:text-is("Create walkthrough")');

t('the button sits under the description, and nothing starts before it is pressed', () => withPage({}, async (page) => {
  assert.equal(await stamp(page), 'shown');
  assert.equal(await page.evaluate(() => document.querySelector('#issue-1234567').nextElementSibling.className), 'prr-wt-host');
  assert.equal(await create(page).count(), 1);
  assert.equal((await calls(page, 'walkthrough_start')).length, 0);
}));

t('pressing it sends the instructions, waits, and draws the sections in order with every box closed', () => withPage({}, async (page) => {
  await create(page).focus();
  await page.keyboard.press('Enter');
  await shown(page, 'AI is writing the walkthrough…').waitFor();
  const [sent] = await calls(page, 'walkthrough_start');
  assert.deepEqual([sent.fields.owner, sent.fields.repo, sent.fields.pr, sent.fields.again], ['acme', 'widgets', 42, false]);
  assert.match(sent.fields.instructions, /"picture"/);
  await page.evaluate((found) => { window.fake.run = null; window.fake.walkthrough = found; }, ENTRY());
  await wt(page, 'h2').waitFor();
  assert.deepEqual(await wt(page, 'h3').allInnerTexts(), ['Summary', 'Ticket', 'Potentially out of scope', 'A missing item no longer breaks the total', 'Orders over 50 get a discount', 'Other changes']);
  assert.equal(await wt(page, 'details[open]').count(), 0);
  assert.equal(await wt(page, 'svg.pic').count(), 1);
  assert.equal(await wt(page, 'svg.pic').getAttribute('aria-label'), 'Picture of the change, described in the list below');
  assert.match((await wt(page, 'ul.hidden li').allTextContents()).join(' '), /Summary line \(changed\), asks for, to Add up the total \(changed\)\./);
  assert.deepEqual([...new Set(await wt(page, 'svg .flag').allTextContents())], ['Changed']);
  assert.equal(await wt(page, 'ul.hidden li').count(), 3);
  assert.match(await wt(page, '.point').nth(2).innerText(), /Not here\s+The receipt shows it too\.\s+No change adds it/);
}));

t('a box opens by keyboard to before and after, the code, and links to Files changed and the commit', () => withPage(DONE(), async (page) => {
  await wt(page, 'summary').first().focus();
  await page.keyboard.press('Enter');
  const box = wt(page, 'details[data-id=box0]');
  assert.equal(await box.evaluate((d) => d.open), true);
  assert.deepEqual(await box.locator('h4').allInnerTexts(), ['Before', 'After']);
  assert.equal(await box.locator('tr.add').count(), 2);
  assert.equal(await box.locator('.kw').first().innerText(), 'export');
  assert.equal(await box.locator('a:text-is("View in Files changed")').getAttribute('href'), '/acme/widgets/pull/42/files#diff-' + sha('src/cart/total.ts'));
  assert.equal(await box.locator('a:text-is("Whole file")').getAttribute('href'), '/acme/widgets/blob/' + OLD + '/src/cart/total.ts');
  await box.locator('details summary').click();
  assert.equal(await box.locator('a:text-is("aaaaaaa")').getAttribute('href'), '/acme/widgets/pull/42/commits/' + 'a'.repeat(40));
  await page.evaluate(() => document.dispatchEvent(new Event('turbo:load')));
  await page.waitForTimeout(400);
  assert.equal(await box.evaluate((d) => d.open), true, 'a redraw keeps the box open');
  assert.equal(await page.locator(host).count(), 1);
}));

t('Cancel goes back to the button', () => withPage({ run: { state: 'running' } }, async (page) => {
  await wt(page, 'button:text-is("Cancel")').click();
  await create(page).waitFor();
  assert.equal((await calls(page, 'walkthrough_cancel')).length, 1);
}));

t('a failure says why and Try again starts over', () => withPage({ run: { state: 'failed', detail: 'The AI command did not finish.' } }, async (page) => {
  assert.equal(await wt(page, '[role=alert]').innerText(), 'The AI command did not finish.');
  await wt(page, 'button:text-is("Try again")').click();
  await shown(page, 'AI is writing the walkthrough…').waitFor();
}));

t('a refusal to start and an unreadable answer are failures too', async () => {
  await withPage({ start: { message: 'GitHub could not be read. Try again.' } }, async (page) => {
    await create(page).click();
    await wt(page, '[role=alert]').waitFor();
    assert.equal(await wt(page, '[role=alert]').innerText(), 'GitHub could not be read. Try again.');
  });
  await withPage(DONE({}, { nothing: true }), async (page) => {
    assert.equal(await wt(page, '[role=alert]').innerText(), 'The AI answer could not be read.');
  });
});

t('after a push the old one stays, says how many commits came since, and Update asks again', () => withPage(DONE({ stale: true, since: 2 }), async (page) => {
  await shown(page, '2 new commits since this was made').waitFor();
  await wt(page, 'button:text-is("Update")').click();
  await shown(page, 'AI is writing the walkthrough…').waitFor();
  assert.equal((await calls(page, 'walkthrough_start'))[0].fields.again, true);
}));

t('one failed read keeps the box, and three say it could not be read', () => withPage({ run: { state: 'running' } }, async (page) => {
  await page.evaluate(() => { window.fake.fail = 1; });
  await page.waitForTimeout(1600);
  assert.equal(await shown(page, 'AI is writing the walkthrough…').count(), 1);
  assert.equal(await wt(page, '[role=alert]').count(), 0);
  await page.evaluate(() => { window.fake.fail = 3; });
  await wt(page, '[role=alert]:text-is("The walkthrough could not be read. Try again.")').waitFor();
}));

t('Try again after a failed update uses the finished parts again', () => withPage(DONE({ run: { state: 'failed', detail: 'No.' }, stale: true }), async (page) => {
  await wt(page, 'button:text-is("Try again")').click();
  await page.waitForFunction(() => window.fake.calls.some((c) => c.op === 'walkthrough_start'));
  assert.equal((await calls(page, 'walkthrough_start'))[0].fields.again, false);
}));

t('the start and the end are read out, the focus is kept, and the buttons are GitHub size', () => withPage({}, async (page) => {
  const said = wt(page, '[role=status][aria-live], .hidden[role=status]');
  assert.equal((await create(page).boundingBox()).height, 28);
  await create(page).focus();
  await page.keyboard.press('Enter');
  await wt(page, 'button:text-is("Cancel")').waitFor();
  assert.equal(await said.textContent(), 'AI is writing the walkthrough…');
  assert.equal(await wt(page, 'button:text-is("Cancel")').evaluate((b) => b.getRootNode().activeElement === b), true);
  await page.evaluate((found) => { window.fake.run = null; window.fake.walkthrough = found; }, ENTRY());
  await wt(page, 'h2').waitFor();
  assert.equal(await said.textContent(), 'Walkthrough ready');
  assert.equal(await wt(page, 'h2').evaluate((h) => h.getRootNode().activeElement === h), true);
}));

t('a part of the answer that cannot be read is named', () => {
  const found = ENTRY();
  found.answers.push('I could not do it');
  return withPage({ walkthrough: found }, async (page) => {
    assert.equal(await wt(page, ':text-is("Part 2 of 2 of the AI answer could not be read.")').count(), 1);
  });
});

t('a wide picture is a named stop for the Tab key, and a narrow frame gets one column', async () => {
  const wide = ANSWER();
  for (const id of ['a', 'b', 'c', 'd']) {
    wide.picture.nodes.push({ id, label: 'Part ' + id, changed: false });
    wide.picture.edges.push({ from: 'page', to: id, label: 'shows' });
  }
  await withPage(DONE({}, wide), async (page) => {
    assert.deepEqual([await wt(page, '.picture').getAttribute('tabindex'), await wt(page, '.picture').getAttribute('aria-label')], ['0', 'Picture, scrolls sideways']);
  }, { width: 700 });
  await withPage(DONE(), async (page) => {
    assert.equal(await wt(page, '.picture').getAttribute('tabindex'), null);
  });
  await withPage(DONE({}, wide), async (page) => {
    await page.addStyleTag({ content: pageStyle('light') });
    await page.waitForTimeout(200);
    const got = await wt(page, '.picture').evaluate((p) => ({ inside: p.scrollWidth <= p.clientWidth, lefts: new Set([...p.querySelectorAll('rect')].map((r) => r.getAttribute('x'))).size, scale: p.querySelector('svg').getBoundingClientRect().width / Number(p.querySelector('svg').getAttribute('width')) }));
    assert.deepEqual(got, { inside: true, lefts: 1, scale: 1 });
    assert.equal(await wt(page, '.picture').getAttribute('tabindex'), null);
  }, { width: 360 });
  await withPage(DONE(), async (page) => {
    await page.addStyleTag({ content: pageStyle('light') });
    await page.waitForTimeout(200);
    await wt(page, 'svg.pic').waitFor({ state: 'attached' });
    if (SHOTS) await wt(page, '.picture').screenshot({ path: path.join(SHOTS, 'picture-360.png') });
    assert.equal(await wt(page, '.picture').evaluate((p) => p.scrollWidth <= p.clientWidth), true);
  }, { width: 360 });
});

t('a bad picture is left out without a word, and the picture switch hides a good one', async () => {
  const bad = ANSWER();
  bad.picture.edges[0].to = 'nowhere';
  await withPage(DONE({}, bad), async (page) => {
    assert.equal(await wt(page, 'svg').count(), 0);
    assert.equal(await wt(page, '[role=alert]').count(), 0);
    assert.equal(await wt(page, 'h3:text-is("Summary")').count(), 1);
  });
  await withPage(DONE({ settings: { picture: false } }), async (page) => {
    assert.equal(await wt(page, 'svg').count(), 0);
  });
});

t('with the answer command missing or the switch off, nothing is drawn and nothing starts', async () => {
  await withPage({ command: 'missing' }, async (page) => {
    assert.equal(await stamp(page), 'off');
    assert.equal(await page.locator(host).count(), 0);
  });
  await withPage({ settings: { walkthrough: false } }, async (page) => {
    assert.equal(await page.locator(host).count(), 0);
    assert.equal((await calls(page, 'walkthrough_get')).length + (await calls(page, 'walkthrough_start')).length, 0);
    await page.evaluate(() => window.fake.changeSettings({}));
    await create(page).waitFor();
  });
});

t('AI and GitHub text is drawn as text, never as markup', () => {
  const hostile = '<img src=x onerror="document.title=1">';
  const answer = ANSWER();
  answer.summary = hostile;
  answer.changes[0].title = hostile;
  answer.picture.nodes[0].label = hostile;
  return withPage(DONE({}, answer), async (page) => {
    assert.equal(await wt(page, 'img').count(), 0);
    assert.equal(await wt(page, 'h3:text-is("Summary") + .body > p').first().innerText(), hostile);
    assert.notEqual(await page.title(), '1');
  });
});

const REAL = () => S.fixture('real-conversation.html');

t('on the real Conversation page it follows the description box and lines up with it', () => withPage({}, async (page) => {
  const got = await page.evaluate(() => {
    const own = document.querySelector('.prr-wt-host'), box = document.getElementById('pullrequest-7654321');
    return { after: own.previousElementSibling.id, parent: own.parentElement.id, left: own.getBoundingClientRect().left - box.getBoundingClientRect().left };
  });
  assert.deepEqual(got, { after: 'pullrequest-7654321', parent: 'issue-1234567', left: 0 });
}, { html: REAL() }));

t('with no description box, or on Files changed, nothing is added', async () => {
  const gone = REAL().replace(/<rails-partial class="d-contents__KzrRnz">\s*<div class="TimelineItem TimelineItem--condensed[\s\S]*?<\/rails-partial>/, '');
  await withPage({}, async (page) => {
    assert.equal(await stamp(page), 'no-anchor');
    assert.equal(await page.locator(host).count(), 0);
  }, { html: gone });
  await withPage({}, async (page) => {
    assert.equal(await stamp(page), 'idle');
    assert.equal(await page.locator(host).count(), 0);
  }, { url: URL + '/files' });
});

t('as shipped the shadow root is closed', () => withPage(DONE(), async (page) => {
  const seen = await page.evaluate(() => {
    const own = document.querySelector('.prr-wt-host');
    return { root: own.shadowRoot, text: own.textContent, drawn: own.getBoundingClientRect().height > 20 };
  });
  assert.deepEqual(seen, { root: null, text: '', drawn: true });
}, { from: SHIPPED }));

const STATES = [
  ['1-start', {}],
  ['2-waiting', { run: { state: 'running' } }],
  ['3-failed', { run: { state: 'failed', detail: 'The AI command did not finish.' } }],
  ['4-done', DONE()],
  ['5-box-open', DONE()],
  ['6-stale', DONE({ stale: true, since: 2 })]
];
const pageStyle = (scheme) => 'body{margin:0;padding:16px;font:14px -apple-system,sans-serif;background:' + (scheme === 'dark' ? '#0d1117;color:#f0f6fc' : '#fff;color:#1f2328')
  + '}nav,#partial-discussion-sidebar,#review-changes-modal,#issuecomment-1{display:none}#issue-1234567{border:1px solid #8886;border-radius:6px;padding:0 16px}';

t('every state fits at 1280 and 400 wide, light and dark', async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const scheme of ['light', 'dark']) {
    for (const width of [1280, 400]) {
      for (const [name, setup] of STATES) {
        await withPage(setup, async (page) => {
          await page.addStyleTag({ content: pageStyle(scheme) });
          if (name === '5-box-open') {
            await wt(page, 'details[data-id=box0] > summary').click();
            await wt(page, 'details[data-id=box0c] > summary').click();
          }
          await page.waitForTimeout(100);
          const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
          assert.ok(fits, name + ' scrolls sideways at ' + width);
          if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '-' + scheme + '-' + width + '.png'), fullPage: true });
        }, { width, scheme });
      }
    }
  }
});
