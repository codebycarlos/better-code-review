// The Checks tab entry on a sanitised copy of the real Checks page (normal layout, signed in) served as github.com, with the real helper (helper/host.py) reading a saved review.
// The loaded copy of the extension gets what the merge task adds: the three ui/ modules in the content scripts and the service worker's review.part.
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

function loadPlaywright() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright();
const chromePath = String(process.env.PRR_CHROME ?? (pw ? pw.chromium.executablePath() : ''));
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const skip = H.skip;
const PLUGIN = path.resolve(H.EXT, '..');
const PARTS_FIXTURE = path.join(PLUGIN, 'tests', 'fixtures', 'extension', 'review-parts.json');
const PAGE = fs.readFileSync(path.join(__dirname, 'fixtures', 'checks-page.html'), 'utf8');
const URL = 'https://github.com/acme/widgets/pull/12/checks';
const REVIEWED = '1234567890abcdef1234567890abcdef12345678';
const NEWER = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const commit = (sha) => '<a href="/acme/widgets/pull/12/commits/' + sha + '">' + sha.slice(0, 7) + '</a>';
const pageFor = (mode, sha) => PAGE.replace('__MODE__', mode).replace('__COMMIT__', sha ? commit(sha) : '');

// a runs folder holding the saved review, and a launcher that starts the helper with no gh on its PATH
function hostFor(profile, mutate) {
  const home = fs.realpathSync(tmp.mk('prr-checks-runs-'));
  const runs = path.join(home, '.local', 'share', 'ai-pr-review', 'reviews');
  fs.mkdirSync(runs, { recursive: true });
  const report = JSON.parse(fs.readFileSync(PARTS_FIXTURE, 'utf8'));
  report.pr = 'https://github.com/acme/widgets/pull/12';
  report.head_sha = REVIEWED;
  if (mutate) mutate(report);
  fs.writeFileSync(path.join(runs, 'fixture-parts.json'), JSON.stringify(report));
  const python = execSync('command -v python3').toString().trim();
  const launcher = path.join(profile, 'host.sh');
  fs.writeFileSync(launcher, '#!/bin/sh\nexec /usr/bin/env -i PATH=/var/empty HOME=' + JSON.stringify(home) + ' ' + JSON.stringify(python) + ' ' + JSON.stringify(path.join(PLUGIN, 'helper', 'host.py')) + '\n', { mode: 0o755 });
  const hosts = path.join(profile, 'NativeMessagingHosts');
  fs.mkdirSync(hosts);
  fs.writeFileSync(path.join(hosts, 'com.ai_pr_review.helper.json'), JSON.stringify({
    name: 'com.ai_pr_review.helper', description: 'test', path: launcher, type: 'stdio', allowed_origins: ['chrome-extension://' + H.extensionId() + '/']
  }));
}

async function launch(colorScheme = 'light', mutate = null, copy = {}) {
  const profile = tmp.mk('prr-profile-');
  hostFor(profile, mutate);
  const ext = H.copyExtension(copy);
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme, viewport: { width: 1280, height: 900 },
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  return ctx;
}

async function open(ctx, url, html) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route) => (route.request().url().split('?')[0].split('#')[0] === URL ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.prrChecksState && !['loading', 'idle'].includes(document.documentElement.dataset.prrChecksState), null, { timeout: 15000 });
  return page;
}

const state = (page) => page.evaluate(() => document.documentElement.dataset.prrChecksState);
const pane = (page) => page.locator('#prr-checks-pane');
const shoot = async (page, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
};
const GH_ROW = '#js-selected-check-run', OTHER_ROW = 'aside a[href$="check_run_id=222"]';
// GitHub draws a suite closed unless it holds the picked run: open the second one the way a reviewer does
const openSuite = (page) => page.locator('#sidebar_check_suite_104 > summary span.Details-content--closed').click();
const filled = (page) => page.waitForFunction(() => {
  const host = document.getElementById('prr-checks-pane');
  const root = host && host.shadowRoot;
  return !!root && !!root.querySelector('[data-part="tab"] .prr-checked li');
}, null, { timeout: 15000 });

test('the row sits in a group of its own with GitHub-looking classes, and GitHub\'s pane stays', { skip }, async () => {
  const ctx = await launch();
  try {
    const page = await open(ctx, URL, pageFor('light', REVIEWED));
    assert.equal(await state(page), 'ready');
    const group = page.locator('[data-prr-checks="group"]');
    assert.equal(await group.count(), 1);
    assert.equal(await group.locator('[data-prr-checks="title"]').textContent(), 'AI review');
    const row = page.locator('[data-prr-checks="row"]');
    assert.equal(await row.textContent(), 'AI review');
    assert.equal(await row.getAttribute('href'), '#ai-review');
    const made = await group.evaluate((n) => {
      const aside = document.querySelector('aside[aria-label="Check suites"]');
      const theirs = document.querySelector('#sidebar_check_suite_103');
      const cls = (root, sel) => { const hit = root.querySelector(sel); return hit ? hit.className : null; };
      const mine = n.querySelector('details');
      const svg = n.querySelector('[data-prr-checks="item"] svg');
      return {
        last: aside.lastElementChild === n, after: n.previousElementSibling.id, tag: n.localName, lists: n.querySelectorAll('ul, ol, li').length,
        suite: [mine.className, theirs.className], open: mine.open,
        summary: [cls(mine, 'summary'), cls(theirs, 'summary')],
        title: [n.querySelector('[data-prr-checks="title"]').parentElement.className, cls(theirs, 'summary span.h5')],
        chevrons: mine.querySelectorAll('summary svg.octicon-chevron-down, summary svg.octicon-chevron-right').length,
        item: n.querySelector('[data-prr-checks="item"]').className, theirRow: theirs.querySelector('div.checks-list-item').className,
        link: [n.querySelector('[data-prr-checks="row"]').className, cls(theirs, 'a.SideNav-subItem')],
        icon: [svg.getAttribute('role'), svg.getAttribute('aria-label'), svg.parentElement.parentElement.className],
        ids: n.querySelectorAll('[id]').length, hooks: Array.from(n.querySelectorAll('*')).filter((x) => /(^| )js-/.test(x.getAttribute('class') || '')).length
      };
    });
    assert.deepEqual([made.last, made.after, made.tag, made.lists], [true, 'check_suite_104', 'div', 0], 'the group is the last box of GitHub\'s list, which holds no ul or li');
    assert.equal(made.suite[0], made.suite[1], 'the suite carries GitHub\'s classes');
    assert.equal(made.suite[0], 'checks-list-item Details-element details-reset');
    assert.equal(made.open, true, 'the suite starts open, since it holds one row');
    assert.equal(made.summary[0], made.summary[1]);
    assert.equal(made.title[0], made.title[1]);
    assert.equal(made.chevrons, 2, 'GitHub\'s two chevrons, one shown at a time');
    assert.equal(made.item, 'd-flex position-relative checks-list-item', 'the row carries GitHub\'s classes, without the selected marker');
    assert.equal(made.theirRow, 'd-flex position-relative checks-list-item selected');
    assert.equal(made.link[0], made.link[1]);
    assert.deepEqual(made.icon, ['img', 'AI review: Changes requested', 'checks-list-item-icon d-inline-block text-center ml-1 mr-2 v-align-middle selected-color-white']);
    assert.deepEqual([made.ids, made.hooks], [0, 0], 'no id and no js- hook is copied from GitHub');
    assert.equal(await page.locator('#gh-pane').isVisible(), true);
    assert.equal(await pane(page).count(), 0);
    await shoot(page, 'checks-list-light');
  } finally { await ctx.close(); }
});

test('a click on the row shows the review in a shadow pane and hides GitHub\'s pane with the hidden attribute', { skip }, async () => {
  const ctx = await launch();
  try {
    const page = await open(ctx, URL, pageFor('light', REVIEWED));
    await page.locator('[data-prr-checks="row"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.prrChecksState === 'selected');
    await filled(page);
    assert.equal(await page.evaluate(() => location.hash), '#ai-review');
    assert.equal(await page.locator('#gh-pane').getAttribute('hidden'), '');
    assert.equal(await page.locator('#gh-pane').isVisible(), false);
    assert.equal(await page.locator('#gh-pane').evaluate((n) => n.nextElementSibling.id), 'prr-checks-pane');
    assert.equal(await page.locator('[data-prr-checks="row"]').getAttribute('aria-current'), 'true');
    const got = await page.evaluate(() => {
      const root = document.getElementById('prr-checks-pane').shadowRoot;
      const text = (sel) => Array.from(root.querySelectorAll(sel)).map((n) => n.textContent.trim());
      return {
        title: text('h1'), names: text('.prr-checked .name'), sides: text('.prr-checked .side'),
        more: root.querySelector('.more a').getAttribute('href'), warn: root.querySelectorAll('.warn').length
      };
    });
    assert.deepEqual(got.title, ['AI review']);
    assert.deepEqual(got.names, ['Conventions', 'Bugs', 'Accessibility', 'Security', 'Files']);
    assert.deepEqual(got.sides.slice(2), ['Not run', 'Not checked', '4 of 5 read']);
    assert.equal(got.more, '/acme/widgets/pull/12/files');
    assert.equal(got.warn, 0, 'no warning when the head commit is the reviewed one');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.prrChecksDetail || ''), '');
    await shoot(page, 'checks-pane-light');
  } finally { await ctx.close(); }
});

test('the address #ai-review selects the entry on load, in dark too', { skip }, async () => {
  const ctx = await launch('dark');
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('dark', REVIEWED));
    assert.equal(await state(page), 'selected');
    await filled(page);
    assert.equal(await pane(page).count(), 1);
    await shoot(page, 'checks-pane-dark');
  } finally { await ctx.close(); }
});

test('a click on one of GitHub\'s rows clears the address and brings GitHub\'s pane back', { skip }, async () => {
  const ctx = await launch();
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await openSuite(page);
    assert.equal(await state(page), 'selected', 'opening a suite picks nothing');
    assert.equal(await pane(page).count(), 1);
    await page.locator(OTHER_ROW).click({ noWaitAfter: true });
    await page.waitForFunction(() => !document.getElementById('prr-checks-pane'));
    assert.equal(await page.locator('#gh-pane').isVisible(), true);
    assert.equal(await page.locator('#gh-pane').getAttribute('hidden'), null);
    assert.equal(await page.evaluate(() => location.hash), '');
  } finally { await ctx.close(); }
});

test('while our entry is selected GitHub\'s row loses its selected marker, and gets it back when its row is clicked', { skip }, async () => {
  const ctx = await launch();
  try {
    const page = await open(ctx, URL, pageFor('light', REVIEWED));
    const marked = () => page.evaluate(() => Array.from(document.querySelectorAll('aside div.checks-list-item.selected')).map((n) => n.id || n.getAttribute('data-prr-checks')));
    assert.deepEqual(await marked(), ['js-selected-check-run']);
    await page.locator('[data-prr-checks="row"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.prrChecksState === 'selected');
    assert.deepEqual(await marked(), ['item'], 'only our row looks selected, with GitHub\'s own selected class');
    const colours = await page.evaluate(() => {
      const item = document.querySelector('[data-prr-checks="item"]');
      return [getComputedStyle(item).backgroundColor, getComputedStyle(item.querySelector('[data-prr-checks="row"]')).color];
    });
    assert.deepEqual(colours, ['rgb(9, 105, 218)', 'rgb(255, 255, 255)'], 'the page\'s stylesheet colours the selected row, as it does GitHub\'s');
    await openSuite(page);
    await page.locator(OTHER_ROW).click({ noWaitAfter: true });
    await page.waitForFunction(() => !document.getElementById('prr-checks-pane'));
    assert.deepEqual(await marked(), ['js-selected-check-run'], 'GitHub\'s marker is back');
  } finally { await ctx.close(); }
});

test('back and forward follow the address', { skip }, async () => {
  const ctx = await launch();
  try {
    const page = await open(ctx, URL, pageFor('light', REVIEWED));
    await page.locator('[data-prr-checks="row"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.prrChecksState === 'selected');
    await page.goBack();
    await page.waitForFunction(() => document.documentElement.dataset.prrChecksState === 'ready');
    assert.equal(await page.locator('#gh-pane').isVisible(), true);
    await page.goForward();
    await page.waitForFunction(() => document.documentElement.dataset.prrChecksState === 'selected');
    assert.equal(await page.locator('#gh-pane').isVisible(), false);
  } finally { await ctx.close(); }
});

test('a moved head commit shows the warning strip with both commits', { skip }, async () => {
  const ctx = await launch();
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', NEWER));
    await filled(page);
    const warn = await page.evaluate(() => {
      const strip = document.getElementById('prr-checks-pane').shadowRoot.querySelector('.warn');
      return strip ? strip.textContent : '';
    });
    assert.match(warn, /Reviewed at 1234567\. The pull request has moved on to aaaaaaa\./);
    await shoot(page, 'checks-stale-light');
  } finally { await ctx.close(); }
});

test('the head commit is also read from the picked run\'s address, the only place the real page names it', { skip }, async () => {
  const ctx = await launch();
  try {
    const withRun = pageFor('light', '').replace('id="check_run_111"', 'id="check_run_111" data-url="/acme/widgets/commit/' + NEWER + '/checks/111"');
    assert.ok(withRun.includes(NEWER));
    const page = await open(ctx, URL + '#ai-review', withRun);
    await filled(page);
    const warn = await page.evaluate(() => { const strip = document.getElementById('prr-checks-pane').shadowRoot.querySelector('.warn'); return strip ? strip.textContent : ''; });
    assert.match(warn, /The pull request has moved on to aaaaaaa\./);
  } finally { await ctx.close(); }
});

test('a list where no suite holds a row gives nothing to copy: no entry, and the state says so', { skip }, async () => {
  const ctx = await launch();
  try {
    const empty = pageFor('light', REVIEWED).replace(/<div class="d-flex position-relative checks-list-item[\s\S]*?<\/div>\n          <\/div>\n        <\/div>\n/g, '');
    assert.ok(!empty.includes('checks-list-item-name'));
    const page = await open(ctx, URL + '#ai-review', empty);
    assert.equal(await state(page), 'no-anchor');
    assert.equal(await page.locator('[data-prr-checks]').count(), 0);
    assert.equal(await page.locator('#gh-pane').isVisible(), true);
  } finally { await ctx.close(); }
});

test('without the list, nothing is added and the state says no-anchor', { skip }, async () => {
  const ctx = await launch();
  try {
    const bare = pageFor('light', REVIEWED).replace('aria-label="Check suites"', 'aria-label="Something else"').replace('js-check-suites-sidebar', 'renamed-sidebar').replace(/check_run_id/g, 'run');
    const page = await open(ctx, URL + '#ai-review', bare);
    assert.equal(await state(page), 'no-anchor');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.prrChecksDetail), 'list');
    assert.equal(await page.locator('[data-prr-checks]').count(), 0);
    assert.equal(await page.locator('#gh-pane').isVisible(), true);
  } finally { await ctx.close(); }
});

test('typing in the pane triggers no GitHub shortcut, and review text is never markup', { skip }, async () => {
  const hostile = (report) => { report.checks[0].note = '<img src=x onerror="window.__owned=1"> <b>bold</b>'; };
  const ctx = await launch('light', hostile);
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    await page.locator('#prr-checks-pane h1').click();
    await page.keyboard.type('gj');
    assert.equal(await page.evaluate(() => window.__keys), 0);
    const markup = await page.evaluate(() => {
      const root = document.getElementById('prr-checks-pane').shadowRoot;
      return { images: root.querySelectorAll('img').length, bold: Array.from(root.querySelectorAll('b')).filter((b) => b.textContent === 'bold').length, owned: window.__owned || 0 };
    });
    assert.deepEqual(markup, { images: 0, bold: 0, owned: 0 });
  } finally { await ctx.close(); }
});

// Every other test here loads a copy with open shadow roots, to read them. This one loads the extension as it ships.
test('as shipped, the pane\'s shadow root is closed: a script of the page cannot read the review text', { skip }, async () => {
  const ctx = await launch('light', null, { asShipped: true });
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    assert.equal(await state(page), 'selected');
    await page.waitForFunction(() => { const host = document.getElementById('prr-checks-pane'); return host ? host.getBoundingClientRect().height > 100 : false; }, null, { timeout: 15000 });
    const seen = await page.evaluate(() => {
      const host = document.getElementById('prr-checks-pane');
      return { root: host.shadowRoot, text: host.textContent, inner: host.innerHTML, kids: host.children.length };
    });
    assert.deepEqual(seen, { root: null, text: '', inner: '', kids: 0 });
  } finally { await ctx.close(); }
});

test('the shipped setting is closed, and no block opens a root by name', { skip: false }, () => {
  const read = (file) => fs.readFileSync(path.join(H.EXT, file), 'utf8');
  assert.match(read('lib/render.js'), /shadowMode: 'closed'/);
  for (const file of ['content/checks.js', 'content/walkthrough.js', 'ui/styles.js']) {
    assert.ok(!/attachShadow\(\{\s*mode:\s*'open'/.test(read(file)), file);
    assert.match(read(file), /attachShadow\(\{ mode: PRR\.config\.shadowMode \}\)/, file);
  }
});

test('a review that lists no checks gets no AI review page', { skip }, async () => {
  const ctx = await launch('light', (report) => { delete report.checks; delete report.conventions; });
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    assert.equal(await state(page), 'no-checks');
    assert.equal(await page.locator('[data-prr-checks="group"]').count(), 0);
    assert.equal(await pane(page).count(), 0);
    assert.equal(await page.locator('#gh-pane').isVisible(), true);
  } finally { await ctx.close(); }
});

test('conventions that did not load are a line above the list, and Try again says its answer in one place', { skip }, async () => {
  const ctx = await launch('light', (report) => { report.conventions = { state: 'not_loaded', note: 'tests.md could not be read.' }; });
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    const read = () => page.evaluate(() => {
      const root = document.getElementById('prr-checks-pane').shadowRoot;
      return { text: root.querySelector('[data-part="tab"]').textContent, said: root.querySelectorAll('[role="status"]').length,
               paragraphs: root.querySelectorAll('[data-part="tab"] > p').length, height: root.querySelector('.prr-again').getBoundingClientRect().height };
    });
    const press = () => page.evaluate(() => document.getElementById('prr-checks-pane').shadowRoot.querySelector('.prr-again').click());
    const before = await read();
    assert.match(before.text, /The conventions could not be loaded: tests\.md could not be read\./);
    assert.doesNotMatch(before.text, /No review ran/);
    assert.equal(before.height, 32);
    await press();
    await press();
    await page.locator('[data-prr-confirm]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('[data-prr-confirm]').count(), 1, 'two presses ask once');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('prr-checks-pane').shadowRoot.querySelector('[data-part="tab"] > p[role="status"]').textContent !== '', null, { timeout: 10000 });
    const after = await read();
    assert.deepEqual([after.said, after.paragraphs], [before.said, before.paragraphs], 'no paragraph is added by a press');
  } finally { await ctx.close(); }
});

test('Try again asks first, warns on a merged pull request, and shows the helper message', { skip }, async () => {
  const ctx = await launch('light', (report) => { report.conventions = { state: 'not_loaded', note: 'tests.md could not be read.' }; });
  try {
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(() => {
      self.__starts = 0;
      const real = chrome.runtime.sendNativeMessage.bind(chrome.runtime);
      chrome.runtime.sendNativeMessage = (name, msg, cb) => {
        if (msg.op === 'github_info') cb({ v: 2, ok: true, state: 'MERGED', unavailable: '' });
        else if (msg.op === 'start_review') { self.__starts += 1; cb({ v: 2, ok: true, started: false, reason: 'github', message: 'GitHub could not be read. Try again.' }); }
        else real(name, msg, cb);
      };
    });
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    await page.evaluate(() => document.getElementById('prr-checks-pane').shadowRoot.querySelector('.prr-again').click());
    const dialog = page.locator('[data-prr-confirm]');
    await dialog.waitFor({ state: 'attached' });
    assert.match(await dialog.getAttribute('data-prr-dialog'), /This pull request is merged\./);
    assert.equal(await worker.evaluate(() => self.__starts), 0, 'nothing starts before the answer');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('prr-checks-pane').shadowRoot.querySelector('[data-part="tab"] > p[role="status"]').textContent === 'GitHub could not be read. Try again.', null, { timeout: 10000 });
  } finally { await ctx.close(); }
});
