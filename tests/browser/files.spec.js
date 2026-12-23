// "Not reviewed" chips on file headers, on the classic page and the new React page. Run against saved pages served as github.com.
// The helper is a stand-in (fixtures/files-host.py) that sends the `coverage` the test chooses; the extension loaded is the real one.
// PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots; the spec skips with one line when they are missing.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.js');
const { execSync } = require('node:child_process');
const H = require('./harness');

// harness.js does not export its Playwright, so this spec finds the same one
function loadPlaywright() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright();
const chromePath = String(process.env.PRR_CHROME ?? (pw ? pw.chromium.executablePath() : ''));

const HOST = path.join(__dirname, 'fixtures', 'files-host.py');
const CLASSIC_URL = 'https://github.com/vitejs/vite/pull/18185/files';
const REACT_URL = 'https://github.com/acme/widgets/pull/42/changes';
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const skip = H.skip;
const CLASSIC = fs.readFileSync(path.join(H.EXT, '..', 'tests', 'fixtures', 'extension', 'files-changed-vite-18185.html'), 'utf8');
const REACT = H.fixture('react-files.html');
const ASSET = 'packages/vite/src/node/plugins/asset.ts', RESOLVE = 'packages/vite/src/node/plugins/resolve.ts';
const cover = (rows) => JSON.stringify(rows.map(([p, read, reason]) => ({ path: p, chunk: 1, read, conventions: [], reason_not_read: reason || '' })));

async function launch(coverage, colorScheme = 'light') {
  const profile = tmp.mk('prr-profile-');
  const hosts = path.join(profile, 'NativeMessagingHosts');
  fs.mkdirSync(hosts);
  fs.writeFileSync(path.join(hosts, 'com.ai_pr_review.helper.json'), JSON.stringify({
    name: 'com.ai_pr_review.helper', description: 'test', path: HOST, type: 'stdio', allowed_origins: ['chrome-extension://' + H.extensionId() + '/']
  }));
  const ext = H.EXT;
  const env = Object.assign({}, process.env);
  if (coverage) env.PRR_STUB_COVERAGE = coverage; else delete env.PRR_STUB_COVERAGE;
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme, viewport: { width: 1280, height: 900 }, env,
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  return ctx;
}

async function open(ctx, url, html) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route) => (route.request().url().split('?')[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  if (SHOTS) await page.route(/githubassets\.com/, (route) => route.continue()); else await page.route(/githubassets\.com|avatars/, (route) => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.prrChipsState, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  return page;
}

// per header: the file it names and the chips inside it
const chips = (page, headerSel) => page.evaluate((sel) => Array.from(document.querySelectorAll(sel)).map((h) => ({
  path: h.getAttribute('data-path') || (h.querySelector('h3 a') || {}).textContent,
  chips: Array.from(h.querySelectorAll('[data-prr-chip]')).map((c) => ({ kind: c.dataset.prrChip, text: c.textContent, title: c.title, tag: c.tagName, inInfo: !!c.closest('.file-info'), tone: c.dataset.tone }))
})), headerSel);
const shoot = async (page, name, sel) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const box = await page.locator(sel).first().boundingBox();
  const top = await page.evaluate(() => window.scrollY);
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true, clip: { x: 0, y: Math.max(0, box.y + top - 12), width: 1000, height: 150 } });
};

const CLASSIC_HEADERS = '.file-header[data-path]';
// the React page as GitHub draws it: the header wrapper's class starts diffHeaderWrapper__, and the name sits in file-path-section__
const HEADERS = 'div[class*="diffHeaderWrapper"]';
const PLACE = { section: true, last: true, afterName: true, header: true, inTable: false };
const places = (page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-chip]')).map((c) => ({
  section: /^.*file-path-section__/.test(c.parentElement.className), last: c.parentElement.lastElementChild === c,
  afterName: Boolean(c.parentElement.querySelector('h3').compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING),
  header: !!c.closest('div[class*="diffHeaderWrapper"]'), inTable: !!c.closest('table')
})));
test('classic page: a skipped file gets one chip after its name, the files the review read get none', { skip }, async () => {
  const ctx = await launch(cover([[ASSET, true], [RESOLVE, false, 'Lockfile, generated'], ['packages/vite/src/shared/utils.ts', true]]));
  try {
    const page = await open(ctx, CLASSIC_URL, CLASSIC);
    const got = await chips(page, CLASSIC_HEADERS);
    assert.deepEqual(got.map((g) => g.chips.length), got.map((g) => (g.path === RESOLVE ? 1 : 0)), JSON.stringify(got));
    const chip = got.find((g) => g.path === RESOLVE).chips[0];
    assert.deepEqual([chip.kind, chip.text, chip.tag, chip.inInfo, chip.tone], ['not-reviewed', 'Not reviewed', 'SPAN', true, 'secondary']);
    assert.equal(chip.title, 'The review did not read this file. Reason: Lockfile, generated.');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.prrChips), '1');
    assert.equal(await page.locator('[data-prr-chip]').first().evaluate((n) => n.tabIndex), 0, 'a keyboard can reach the reason');
    await shoot(page, 'classic-light', '[data-prr-chip]');
  } finally { await ctx.close(); }
});

test('classic page as GitHub draws it signed in (tests/fixtures/classic-files-header.html): the chip ends .file-info, after the name and the copy button', { skip }, async () => {
  const ctx = await launch(cover([[ASSET, false, 'Lockfile, generated']]));
  try {
    const page = await open(ctx, CLASSIC_URL, H.fixture('classic-files-header.html'));
    const got = await chips(page, CLASSIC_HEADERS);
    assert.deepEqual(got.map((g) => [g.path, g.chips.map((c) => [c.text, c.inInfo])]), [[ASSET, [['Not reviewed', true]]]], JSON.stringify(got));
    const place = await page.locator('[data-prr-chip]').evaluate((c) => ({
      last: c.parentElement.lastElementChild === c, info: c.parentElement.matches('.file-header[data-path] > .file-info'),
      afterName: Boolean(c.parentElement.querySelector('a[title]').compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING),
      afterCopy: Boolean(c.parentElement.querySelector('clipboard-copy').compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)
    }));
    assert.deepEqual(place, { last: true, info: true, afterName: true, afterCopy: true });
    assert.equal(await page.locator('file-tree [data-prr-chip], .pr-toolbar [data-prr-chip]').count(), 0);
  } finally { await ctx.close(); }
});

test('the dark classic page keeps the chip legible', { skip }, async () => {
  const ctx = await launch(cover([[ASSET, false, 'Over the size limit']]), 'dark');
  try {
    const page = await open(ctx, CLASSIC_URL, CLASSIC);
    assert.equal(await page.locator('[data-prr-chip]').count(), 1);
    await shoot(page, 'classic-dark', '[data-prr-chip]');
  } finally { await ctx.close(); }
});

test('it is idempotent, comes back when GitHub redraws the header, and shows review text as text', { skip }, async () => {
  const evil = '<img src=x onerror="document.title=1">';
  const ctx = await launch(cover([[ASSET, false, evil]]));
  try {
    const page = await open(ctx, CLASSIC_URL, CLASSIC);
    for (let i = 0; i < 3; i++) await page.evaluate(() => document.dispatchEvent(new Event('turbo:load', { bubbles: true })));
    await page.waitForTimeout(500);
    assert.equal(await page.locator('[data-prr-chip]').count(), 1, 'one chip however often the page loads');
    assert.equal(await page.locator('.file-header[data-path] img[src="x"]').count(), 0, 'the reason is text, not markup');
    assert.match(await page.locator('[data-prr-chip]').getAttribute('title'), /<img src=x/);
    await page.evaluate(() => document.querySelector('[data-prr-chip]').remove());
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 1, null, { timeout: 3000 });
    // the whole header redrawn: the chip returns inside the new one
    await page.evaluate(() => { const h = document.querySelector('.file-header[data-path]'); h.replaceWith(h.cloneNode(true)); });
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 1, null, { timeout: 3000 });
  } finally { await ctx.close(); }
});

test('React page: matched by the name link, or by the diff id when the name is cut short', { skip }, async () => {
  const ctx = await launch(cover([['src/app.ts', true], ['yarn.lock', false, 'Lockfile, generated'], ['src/generated/schema.ts', false, 'Generated code']]));
  try {
    const page = await open(ctx, REACT_URL, REACT);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.prrChipsState), 'on');
    const got = await chips(page, HEADERS);
    assert.deepEqual(got.map((g) => g.chips.map((c) => c.title)), [[], ['The review did not read this file. Reason: Lockfile, generated.'], ['The review did not read this file. Reason: Generated code.']]);
    assert.deepEqual(await places(page), [PLACE, PLACE], 'each chip ends the box that holds the name and its buttons, inside the header');
    await shoot(page, 'react-light', '[data-prr-chip]');
  } finally { await ctx.close(); }
});

test('React page: with the header\'s class renamed, the chip still sits in the header and never in the diff box', { skip }, async () => {
  const ctx = await launch(cover([['yarn.lock', false, 'Lockfile, generated']]));
  try {
    const renamed = REACT.replace(/diffHeaderWrapper__/g, 'somethingNew__');
    assert.ok(!renamed.includes('diffHeaderWrapper'));
    const page = await open(ctx, REACT_URL, renamed);
    assert.equal(await page.locator('[data-prr-chip]').count(), 1);
    assert.deepEqual(await places(page), [Object.assign({}, PLACE, { header: false })], 'found through the diff box\'s id, and placed after the name all the same');
    assert.equal(await page.locator('div[id^="diff-"] > [data-prr-chip]').count(), 0, 'not a child of the diff box');
  } finally { await ctx.close(); }
});

test('React page: dark, and a file drawn later gets its chip (a virtualised list)', { skip }, async () => {
  const ctx = await launch(cover([['src/late.ts', false, 'Excluded by the settings'], ['yarn.lock', false, '']]), 'dark');
  try {
    const page = await open(ctx, REACT_URL, REACT);
    assert.equal(await page.locator('[data-prr-chip]').count(), 1, 'a skipped file with no reason still gets a chip');
    assert.equal(await page.locator('[data-prr-chip]').getAttribute('title'), 'The review did not read this file.');
    await shoot(page, 'react-dark', '[data-prr-chip]');
    await page.evaluate(() => {
      const box = document.createElement('div');
      box.className = 'diffEntry__YLOXdm';
      box.innerHTML = '<div class="diffTargetable__jbrCub diff__GZFl4M"><div class="diffHeaderWrapper__INiK1j"><div class="diff-file-header__CV6GPS"><div class="d-flex px-1 flex-items-center overflow-hidden file-path-section__ZYYNNI"><h3><a href="#late"><code>\u200esrc/late.ts</code></a></h3></div></div></div></div>';
      document.getElementById('files').appendChild(box);
    });
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 2, null, { timeout: 3000 });
    assert.equal(await page.locator('[data-prr-chip]').last().getAttribute('title'), 'The review did not read this file. Reason: Excluded by the settings.');
  } finally { await ctx.close(); }
});

// GitHub's new Files changed page removes files from the page and puts them back: a large pull request shows one file at a time,
// and the virtualised mode unloads a file as it scrolls away. The chip is put on whatever header is in the page now.
const entryOf = (page, name) => page.evaluate((n) => {
  const entry = Array.from(document.querySelectorAll('#files > div')).find((e) => e.querySelector('h3 code').textContent.includes(n));
  const copy = entry.cloneNode(true);
  copy.querySelectorAll('[data-prr-chip]').forEach((c) => c.remove());
  return copy.outerHTML;
}, name);
const chipped = (page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-chip]')).map((c) => c.closest('div[id^="diff-"]').querySelector('h3 code').textContent.replace(/\u200e/g, '')));

test('React page: a file GitHub removes from the page and mounts again gets its chip back, once (virtualised mode)', { skip }, async () => {
  const ctx = await launch(cover([['yarn.lock', false, 'Lockfile, generated'], ['src/generated/schema.ts', false, 'Generated code']]));
  try {
    const page = await open(ctx, REACT_URL, REACT);
    assert.deepEqual(await chipped(page), ['yarn.lock', '…/generated/schema.ts']);
    const lock = await entryOf(page, 'yarn.lock');
    assert.ok(!lock.includes('data-prr-chip'), 'the copy to mount again is as GitHub draws it, with no chip');
    for (let round = 0; round < 3; round++) {
      await page.evaluate(() => Array.from(document.querySelectorAll('#files > div')).find((e) => e.querySelector('h3 code').textContent.includes('yarn.lock')).remove());
      await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 1, null, { timeout: 3000 });
      await page.evaluate((html) => document.querySelector('#files > div').insertAdjacentHTML('afterend', html), lock);
      await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 2, null, { timeout: 3000 });
    }
    await page.waitForTimeout(500);
    assert.deepEqual(await chipped(page), ['yarn.lock', '…/generated/schema.ts'], 'one chip per skipped file after three rounds');
    assert.deepEqual(await places(page), [PLACE, PLACE]);
  } finally { await ctx.close(); }
});

test('React page: with one file in the page at a time, the chip follows the file shown (single-file mode)', { skip }, async () => {
  const ctx = await launch(cover([['yarn.lock', false, 'Lockfile, generated']]));
  try {
    const page = await open(ctx, REACT_URL, REACT);
    const app = await entryOf(page, 'src/app.ts'), lock = await entryOf(page, 'yarn.lock');
    const show = (html) => page.evaluate((h) => { document.getElementById('files').innerHTML = h; }, html);
    await show(app);
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 0, null, { timeout: 3000 });
    await show(lock);
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 1, null, { timeout: 3000 });
    assert.deepEqual(await chipped(page), ['yarn.lock']);
    await show(app);
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 0, null, { timeout: 3000 });
    await show(lock);
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 1, null, { timeout: 3000 });
    assert.deepEqual(await places(page), [PLACE]);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.prrChipsState), 'on');
  } finally { await ctx.close(); }
});

test('classic page: a file box mounted after load, and one mounted again, each get the chip', { skip }, async () => {
  const ctx = await launch(cover([[ASSET, false, 'Over the size limit']]));
  try {
    const page = await open(ctx, CLASSIC_URL, CLASSIC);
    assert.equal(await page.locator('[data-prr-chip]').count(), 1);
    const taken = await page.evaluate((p) => {
      const box = document.querySelector('.file-header[data-path="' + p + '"]').closest('.file');
      const mark = document.createElement('span');
      mark.id = 'prr-test-mark';
      box.before(mark);
      const copy = box.cloneNode(true);
      copy.querySelectorAll('[data-prr-chip]').forEach((c) => c.remove());
      box.remove();
      return copy.outerHTML;
    }, ASSET);
    await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 0, null, { timeout: 3000 });
    for (let round = 0; round < 2; round++) {
      await page.evaluate((html) => document.getElementById('prr-test-mark').insertAdjacentHTML('afterend', html), taken);
      await page.waitForFunction(() => document.querySelectorAll('[data-prr-chip]').length === 1, null, { timeout: 3000 });
      const got = await chips(page, CLASSIC_HEADERS);
      assert.deepEqual(got.filter((g) => g.chips.length).map((g) => [g.path, g.chips[0].inInfo]), [[ASSET, true]]);
      if (round === 0) await page.evaluate((p) => document.querySelector('.file-header[data-path="' + p + '"]').closest('.file').remove(), ASSET);
    }
  } finally { await ctx.close(); }
});

test('a review with no coverage draws no chips and says so', { skip }, async () => {
  const ctx = await launch('');
  try {
    const page = await open(ctx, REACT_URL, REACT);
    assert.equal(await page.locator('[data-prr-chip]').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.prrChipsState), 'no-coverage');
  } finally { await ctx.close(); }
});
