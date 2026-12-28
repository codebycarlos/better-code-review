// The Checks tab entry on a sanitised copy of the real Checks page (normal layout, signed in) served as github.com, with the real helper (helper/host.py) reading a saved review.
// The loaded copy of the extension gets what the merge task adds: the three ui/ modules in the content scripts and the service worker's review.part.
// PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots; the spec skips with one line when they are missing.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tmp = require('./tmp.ts');
const { execSync } = require('node:child_process');
const H = require('./harness.ts');

function loadPlaywright() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require((t as any)); } catch (e) { /* next */ } }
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
const commit = (sha: any) => '<a href="/acme/widgets/pull/12/commits/' + sha + '">' + sha.slice(0, 7) + '</a>';
const pageFor = (mode: any, sha: any) => PAGE.replace('__MODE__', mode).replace('__COMMIT__', sha ? commit(sha) : '');

// a runs folder holding the saved review, and a launcher that starts the helper with no gh on its PATH
function hostFor(profile: any, mutate: any) {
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
  await H.agree(ctx);
  return ctx;
}

async function open(ctx: any, url: string, html: any) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route: any) => (route.request().url().split('?')[0].split('#')[0] === URL ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.prrChecksState && !['loading', 'idle'].includes(document.documentElement.dataset.prrChecksState), null, { timeout: 15000 });
  return page;
}

const state = (page: import('playwright').Page) => page.evaluate(() => document.documentElement.dataset.prrChecksState);
const pane = (page: import('playwright').Page) => page.locator('#prr-checks-pane');
const shoot = async (page: import('playwright').Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
};
const OTHER_ROW = 'aside a[href$="check_run_id=222"]';
// GitHub draws a suite closed unless it holds the picked run: open the second one the way a reviewer does
const openSuite = (page: import('playwright').Page) => page.locator('#sidebar_check_suite_104 > summary span.Details-content--closed').click();
const filled = (page: import('playwright').Page) => page.waitForFunction(() => {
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
    const made = await group.evaluate((n: any) => {
      const aside = document.querySelector('aside[aria-label="Check suites"]');
      const theirs = document.querySelector('#sidebar_check_suite_103');
      const cls = (root: any, sel: string) => { const hit = root.querySelector(sel); return hit ? hit.className : null; };
      const mine = n.querySelector('details');
      const svg = n.querySelector('[data-prr-checks="item"] svg');
      return {
        last: aside!.lastElementChild === n, after: n.previousElementSibling.id, tag: n.localName, lists: n.querySelectorAll('ul, ol, li').length,
        suite: [mine.className, theirs!.className], open: mine.open,
        summary: [cls(mine, 'summary'), cls(theirs, 'summary')],
        title: [n.querySelector('[data-prr-checks="title"]').parentElement.className, cls(theirs, 'summary span.h5')],
        chevrons: mine.querySelectorAll('summary svg.octicon-chevron-down, summary svg.octicon-chevron-right').length,
        item: n.querySelector('[data-prr-checks="item"]').className, theirRow: theirs!.querySelector('div.checks-list-item')!.className,
        link: [n.querySelector('[data-prr-checks="row"]').className, cls(theirs, 'a.SideNav-subItem')],
        icon: [svg.getAttribute('role'), svg.getAttribute('aria-label'), svg.parentElement.parentElement.className],
        ids: n.querySelectorAll('[id]').length, hooks: Array.from(n.querySelectorAll('*')).filter((x) => /(^| )js-/.test((x as any).getAttribute('class') || '')).length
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
    assert.deepEqual(made.icon, ['img', 'AI review: AI suggests changes', 'checks-list-item-icon d-inline-block text-center ml-1 mr-2 v-align-middle selected-color-white']);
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
    assert.equal(await page.locator('#gh-pane').evaluate((n: any) => n.nextElementSibling.id), 'prr-checks-pane');
    assert.equal(await page.locator('[data-prr-checks="row"]').getAttribute('aria-current'), 'true');
    const got = await page.evaluate(() => {
      const root = document.getElementById('prr-checks-pane')!.shadowRoot;
      const text = (sel: string) => Array.from(root!.querySelectorAll(sel)).map((n) => n.textContent.trim());
      return {
        title: text('h1'), names: text('.prr-checked .name'), sides: text('.prr-checked .side'), status: root!.querySelector('.status')!.textContent,
        more: root!.querySelector('.more a')!.getAttribute('href'), warn: root!.querySelectorAll('.warn').length
      };
    });
    assert.deepEqual(got.title, ['AI review']);
    assert.deepEqual(got.names, ['Security', 'Files', 'Conventions', 'Bugs', 'Ticket', 'Other comments', 'Checks not needed (1)']);
    assert.deepEqual(got.sides, ['Not checked', '4 of 5 read', '12 checked, 1 not followed', '2 comments', '', '1 comment'], 'GitHub cannot be read, so nothing is called a comment');
    assert.equal(got.status, 'AI suggests changes. 4 comments. Reviewed on 15 January 2026 at 1234567');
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
      return [getComputedStyle((item as any)).backgroundColor, getComputedStyle((item!.querySelector('[data-prr-checks="row"]') as any)).color];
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
      const strip = document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector('.warn');
      return strip ? strip.textContent : '';
    });
    assert.match(warn, /Reviewed on 15 January 2026 at 1234567\. There are new commits since this review, now at aaaaaaa\./);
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
    const warn = await page.evaluate(() => { const strip = document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector('.warn'); return strip ? strip.textContent : ''; });
    assert.match(warn, /There are new commits since this review, now at aaaaaaa\./);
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
  const hostile = (report: any) => { report.checks[0].note = '<img src=x onerror="window.__owned=1"> <b>bold</b>'; };
  const ctx = await launch('light', (hostile as any));
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    await page.locator('#prr-checks-pane h1').click();
    await page.keyboard.type('gj');
    assert.equal(await page.evaluate(() => (window as any).__keys), 0);
    const markup = await page.evaluate(() => {
      const root = document.getElementById('prr-checks-pane')!.shadowRoot;
      return { images: root!.querySelectorAll('img').length, bold: Array.from(root!.querySelectorAll('b')).filter((b) => b.textContent === 'bold').length, owned: (window as any).__owned || 0 };
    });
    assert.deepEqual(markup, { images: 0, bold: 0, owned: 0 });
  } finally { await ctx.close(); }
});

test('a ticket that could not be read says so, with its link', { skip }, async () => {
  const unread = (report: any) => { report.ticket = { state: 'not_read', title: 'Empty the basket', url: 'https://example.com/tickets/7' }; };
  const ctx = await launch('light', (unread as any));
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    const said = page.locator('#prr-checks-pane .prr-checked li', { hasText: 'The ticket could not be read, so it was not checked.' });
    assert.equal(await said.count(), 1);
    assert.equal(await said.getByRole('link', { name: 'Empty the basket' }).getAttribute('href'), 'https://example.com/tickets/7');
  } finally { await ctx.close(); }
});

// Every other test here loads a copy with open shadow roots, to read them. This one loads the extension as it ships.
test('as shipped, the pane\'s shadow root is closed: a script of the page cannot read the review text', { skip }, async () => {
  const ctx = await launch('light', null, { asShipped: true, granted: true });
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    assert.equal(await state(page), 'selected');
    await page.waitForFunction(() => { const host = document.getElementById('prr-checks-pane'); return host ? host.getBoundingClientRect().height > 100 : false; }, null, { timeout: 15000 });
    const seen = await page.evaluate(() => {
      const host = document.getElementById('prr-checks-pane');
      return { root: host!.shadowRoot, text: host!.textContent, inner: host!.innerHTML, kids: host!.children.length };
    });
    assert.deepEqual(seen, { root: null, text: '', inner: '', kids: 0 });
  } finally { await ctx.close(); }
});

test('the shipped setting is closed, and no block opens a root by name', { skip: false }, () => {
  const read = (file: any) => fs.readFileSync(path.join(H.EXT, file), 'utf8');
  assert.match(read('lib/render.js'), /shadowMode: 'closed'/);
  for (const file of ['content/checks.js', 'ui/styles.js']) {
    assert.ok(!/attachShadow\(\{\s*mode:\s*'open'/.test(read(file)), file);
    assert.match(read(file), /attachShadow\(\{ mode: PRR\.config\.shadowMode \}\)/, file);
  }
});

test('a review that lists no checks gets no AI review page', { skip }, async () => {
  const ctx = await launch('light', (((report: any) => { delete report.checks; delete report.conventions; }) as any));
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    assert.equal(await state(page), 'no-checks');
    assert.equal(await page.locator('[data-prr-checks="group"]').count(), 0);
    assert.equal(await pane(page).count(), 0);
    assert.equal(await page.locator('#gh-pane').isVisible(), true);
  } finally { await ctx.close(); }
});

test('conventions that did not load are a line above the list, and Try again says its answer in one place', { skip }, async () => {
  const ctx = await launch('light', (((report: any) => { report.conventions = { state: 'not_loaded', note: 'tests.md could not be read.' }; }) as any));
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    const read = () => page.evaluate(() => {
      const root = document.getElementById('prr-checks-pane')!.shadowRoot;
      return { text: root!.querySelector('[data-part="tab"]')!.textContent, said: root!.querySelectorAll('[role="status"]').length,
               paragraphs: root!.querySelectorAll('[data-part="tab"] > p').length, height: root!.querySelector('.prr-again')!.getBoundingClientRect().height };
    });
    const press = () => page.evaluate(() => (document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector('.prr-again') as any)!.click());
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
    await page.waitForFunction(() => document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector('[data-part="tab"] > p[role="status"]')!.textContent !== '', null, { timeout: 10000 });
    const after = await read();
    assert.deepEqual([after.said, after.paragraphs], [before.said, before.paragraphs], 'no paragraph is added by a press');
  } finally { await ctx.close(); }
});

test('Try again asks first, warns on a merged pull request, and shows the helper message', { skip }, async () => {
  const ctx = await launch('light', (((report: any) => { report.conventions = { state: 'not_loaded', note: 'tests.md could not be read.' }; }) as any));
  try {
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(() => {
      (self as any).__starts = 0;
      const real = chrome.runtime.sendNativeMessage.bind(chrome.runtime);
      chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => {
        if ((msg as any).op === 'hello') cb({ v: 2, ok: true, commands: 'ok' });
        else if ((msg as any).op === 'github_info') cb({ v: 2, ok: true, state: 'MERGED', unavailable: '' });
        else if ((msg as any).op === 'start_review') { (self as any).__starts += 1; cb({ v: 2, ok: true, started: false, reason: 'github', message: 'GitHub could not be read. Try again.' }); }
        else real(name, msg, cb);
      }) as any);
    });
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    await page.evaluate(() => (document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector('.prr-again') as any)!.click());
    const dialog = page.locator('[data-prr-confirm]');
    await dialog.waitFor({ state: 'attached' });
    assert.match(await dialog.getAttribute('data-prr-dialog'), /This pull request is merged\./);
    assert.equal(await worker.evaluate(() => (self as any).__starts), 0, 'nothing starts before the answer');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector('[data-part="tab"] > p[role="status"]')!.textContent === 'GitHub could not be read. Try again.', null, { timeout: 10000 });
  } finally { await ctx.close(); }
});

const inPane = (page: import('playwright').Page, work: any, arg?: any) => page.evaluate('(' + work + ')(document.getElementById("prr-checks-pane").shadowRoot, ' + JSON.stringify(arg === undefined ? null : arg) + ')');
const TOGGLE = '#prr-checks-pane .prr-conv > .prr-toggle';

async function reviewed(mode: any, mutate: any, work: any) {
  const ctx = await launch(mode, mutate);
  try {
    const page = await open(ctx, URL + '#ai-review', pageFor(mode, REVIEWED));
    await filled(page);
    await work(page);
  } finally { await ctx.close(); }
}

test('the Conventions row opens onto every convention, the ones not followed open, the rest folded by section', { skip }, async () => {
  await reviewed('light', null, async (page: import('playwright').Page) => {
    const toggle = page.locator(TOGGLE);
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.match(await toggle.textContent(), /Conventions12 checked, 1 not followed/);
    assert.equal(await page.locator('#prr-checks-pane .prr-item-title').count(), 0, 'nothing is built while closed');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#prr-checks-pane .prr-item-title').count(), 1, 'only the convention not followed is listed');
    const folded = page.locator('#prr-checks-pane h2 > button[aria-expanded="false"]');
    while (await folded.count()) await folded.first().click();
    assert.deepEqual(await page.locator('#prr-checks-pane .prr-group').allTextContents(), ['Not followed1', 'Naming 2', 'Money 2', 'Screens 2', 'Tests 2', 'Style 3']);
    assert.equal(await page.locator('#prr-checks-pane .prr-item-title').count(), 12);
    assert.equal(await page.locator('#prr-checks-pane .prr-item-title').first().textContent(), 'Names say the unit');
    const states = await page.locator('#prr-checks-pane .prr-state').allTextContents();
    assert.deepEqual([...new Set(states)].sort(), ['Checked by a tool', 'Does not apply', 'No problem reported', 'Not followed']);
    assert.equal(await page.locator('#prr-checks-pane .prr-item-findings li').textContent(), 'Finding: Price has no unit');
    await toggle.click();
    assert.equal(await page.locator('#prr-checks-pane .prr-conv-body').isVisible(), false);
  });
});

test('a convention opens from the keyboard and its explanation is formatted', { skip }, async () => {
  await reviewed('light', null, async (page: import('playwright').Page) => {
    await page.locator(TOGGLE).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    const text = page.locator('#prr-checks-pane .prr-item-text').first();
    assert.equal(await text.isVisible(), true);
    assert.equal(await text.locator('code').first().textContent(), 'priceInPence');
    assert.equal(await text.locator('strong').textContent(), 'name');
    assert.doesNotMatch(await text.textContent(), /[`*]/);
    await shoot(page, 'conventions-open-light');
    await page.setViewportSize({ width: 400, height: 900 });
    // the saved page's sidebar has a fixed width, so it is taken away to leave the pane the whole 400px
    await page.evaluate(() => { const aside = document.querySelector('aside[aria-label="Check suites"]'); (((aside!.closest('.Layout-sidebar') || aside)) as any)!.style.display = 'none'; });
    await shoot(page, 'conventions-open-400');
    assert.equal(await inPane(page, (root: any) => { const w = root.querySelector('.prr-checked'); return w.scrollWidth <= w.clientWidth; }), true);
  });
});

test('the open row in dark', { skip }, async () => {
  await reviewed('dark', null, async (page: import('playwright').Page) => {
    await page.locator(TOGGLE).click();
    await page.locator('#prr-checks-pane .prr-item-head[aria-expanded]').first().click();
    await shoot(page, 'conventions-open-dark');
  });
});

test('a review that did not save the list shows the count and no disclosure', { skip }, async () => {
  await reviewed('light', (report: any) => { delete report.conventions.list; report.conventions.count = 224; }, async (page: import('playwright').Page) => {
    assert.equal(await page.locator(TOGGLE).count(), 0);
    assert.match(await page.locator('#prr-checks-pane .prr-checked > li', { hasText: 'Conventions' }).textContent(), /224 conventions checked\. This review did not save which\./);
  });
});

for (const [state, side] of [['failed', 'Not checked'], ['skipped', 'Not run']]) {
  test('a conventions check that ' + state + ', with no count and no list, says ' + side + ' and why, with no number', { skip }, async () => {
    const without = (report: any) => {
      delete report.conventions.list;
      delete report.conventions.count;
      delete report.conventions.note;
      const check = report.checks.find((c: any) => c.name.toLowerCase() === 'conventions');
      Object.assign(check, { state, note: 'The rules could not be opened.', findings: [] });
    };
    await reviewed('light', without, async (page: import('playwright').Page) => {
      const row = page.locator('#prr-checks-pane .prr-checked > li', { hasText: 'Conventions' });
      await shoot(page, 'conventions-' + state);
      assert.equal(await row.count(), 1);
      assert.equal(await row.textContent(), 'Conventions' + side + 'The rules could not be opened.');
    });
  });
}

test('every name in the list starts in one column', { skip }, async () => {
  await reviewed('light', null, async (page: import('playwright').Page) => {
    await shoot(page, 'column');
    const lefts = await inPane(page, (root: any) => Array.from(root.querySelectorAll('.prr-checked > li > .top > .name, .prr-checked > li > .prr-toggle > .name'), (n) => Math.round((n as any).getBoundingClientRect().left)));
    assert.ok((lefts as any).length > 3);
    assert.deepEqual([...new Set((lefts as any))], [(lefts as any)[0]], (lefts as any).join(' '));
  });
});

test('500 conventions arrive in pages and are all listed', { skip }, async () => {
  const many = (report: any) => {
    report.conventions.count = 500;
    report.conventions.list = Array.from({ length: 500 }, (_, i) => ({ title: 'Convention number ' + i, state: i % 100 ? 'followed' : 'broken', section: 'Section ' + (i % 7), text: 'Because `value` matters. '.repeat(120) }));
  };
  await reviewed('light', many, async (page: import('playwright').Page) => {
    assert.match(await page.locator(TOGGLE).textContent(), /500 checked, 5 not followed/);
    await page.locator(TOGGLE).click();
    const folded = page.locator('#prr-checks-pane h2 > button[aria-expanded="false"]');
    while (await folded.count()) await folded.first().click();
    assert.equal(await page.locator('#prr-checks-pane .prr-item-title').count(), 500);
  });
});

test('every finding of a check is shown, the rest behind a button, with code as code', { skip }, async () => {
  const many = (report: any) => {
    const extra = Array.from({ length: 6 }, (_, i) => ({ id: 'more-' + i, title: 'Check `item' + i + '` for null', body: 'Is it set?' }));
    report.findings.push(...extra);
    report.checks[1].findings = extra.map((f) => f.id);
  };
  await reviewed('light', many, async (page: import('playwright').Page) => {
    const bugs = page.locator('#prr-checks-pane .prr-checked > li').filter({ has: page.locator('.name', { hasText: 'Bugs' }) });
    assert.equal(await bugs.locator('.titles li:visible').count(), 3);
    assert.equal(await bugs.locator('.titles code').first().textContent(), 'item0');
    assert.doesNotMatch(await bugs.textContent(), /`|and \d+ more/);
    const more = bugs.locator('.prr-more');
    assert.equal(await more.textContent(), 'Show all 6');
    await more.focus();
    await page.keyboard.press('Enter');
    assert.equal(await bugs.locator('.titles li:visible').count(), 6);
    assert.deepEqual([await more.textContent(), await more.getAttribute('aria-expanded')], ['Show fewer', 'true']);
    await shoot(page, 'conventions-findings-light');
  });
});

// GitHub as the helper would report it: the comments that are there, and what the last run did.
async function github(ctx: any, answers: any) {
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate((given: any) => {
    (self as any).__answers = given;
    const real = chrome.runtime.sendNativeMessage.bind(chrome.runtime);
    chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => {
      if ((msg as any).op === 'pr_comments') cb({ v: 2, ok: true, comments: (self as any).__answers.comments });
      else if ((msg as any).op === 'review_status') cb(Object.assign({ v: 2, ok: true, running: null, last: null, review: null }, (self as any).__answers.status));
      else real(name, msg, cb);
    }) as any);
  }, answers);
  return worker;
}
const comment = (finding: any, id: any) => ({ finding, id, mine: true });
const ALL = [comment('basket-total', 901), comment('price-name', 902), comment('old-test', 903), comment('no-voucher', 904)];

async function onGitHub(answers: any, mutate: any, work: any, mode = 'light') {
  const ctx = await launch(mode, mutate);
  try {
    const worker = await github(ctx, answers);
    const page = await open(ctx, URL + '#ai-review', pageFor(mode, REVIEWED));
    await filled(page);
    await work(page, worker);
  } finally { await ctx.close(); }
}
const textsOf = (page: import('playwright').Page, selector: string) => inPane(page, (root: any, sel: string) => Array.from(root.querySelectorAll(sel), (n) => (n as any).textContent), selector);
const until = (page: import('playwright').Page, selector: string, pattern: any) => page.waitForFunction(([sel, source]: any) => {
  const node = document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector(sel);
  return !!node && new RegExp(source).test(node.textContent);
}, [selector, pattern.source], { timeout: 10000 });

test('counts are the comments on GitHub, and a title links to its own', { skip }, async () => {
  await onGitHub({ comments: ALL.slice(0, 2) }, null, async (page: import('playwright').Page) => {
    await until(page, '.status', /4 on GitHub/);
    assert.deepEqual(await textsOf(page, '.prr-checked .side'), ['Not checked', '4 of 5 read', '12 checked, 1 not followed', '1 of 2 on GitHub', '', '0 of 1 on GitHub']);
    assert.match((((await textsOf(page, '.status'))) as any)[0], /^AI suggests changes\. 2 of 4 on GitHub\. Reviewed on/);
    const links = await inPane(page, (root: any) => Array.from(root.querySelectorAll('.prr-checked .titles a'), (a) => [(a as any).textContent, (a as any).getAttribute('href')]));
    assert.deepEqual(links, [['The total is never reset', '/acme/widgets/pull/12/files#r901']]);
    assert.match((((await textsOf(page, '.titles'))) as any)[0], /The refund test was removed/, 'a finding with no comment is plain text');
    await shoot(page, 'checks-part-light');
  });
});

test('every comment there is counted as comments, and a Final check that ran is not listed', { skip }, async () => {
  const older = (report: any) => {
    report.checks.push({ name: 'Final check', state: 'ran' }, { name: 'stylelint', state: 'ran', note: 'no changed files of this kind' });
    delete report.checks[3].note;
    report.checks[3].state = 'ran';
  };
  await onGitHub({ comments: ALL }, older, async (page: import('playwright').Page) => {
    await until(page, '.status', /4 comments/);
    assert.deepEqual(await textsOf(page, '.prr-checked .name'), ['Files', 'Conventions', 'Bugs', 'Ticket', 'Other comments', 'Security', 'Checks not needed (2)']);
    assert.deepEqual((((await textsOf(page, '.prr-checked .side'))) as any).filter((t: import('node:test').TestContext) => /comments?$/.test((t as any))), ['2 comments', '1 comment', 'No comments']);
    assert.doesNotMatch((((await textsOf(page, '.prr-checked'))) as any)[0], /Final check|`/);
    const last = page.locator('#prr-checks-pane .prr-toggle', { hasText: 'Not needed' });
    await last.click();
    assert.match((((await textsOf(page, '.prr-checked > li:last-child'))) as any)[0], /AccessibilityNo screens changed\.stylelintno changed files of this kind/);
  });
});

test('a Final check that failed is kept', { skip }, async () => {
  await onGitHub({ comments: ALL }, (report: any) => report.checks.push({ name: 'Final check', state: 'failed' }), async (page: import('playwright').Page) => {
    assert.match((((await textsOf(page, '.prr-checked'))) as any)[0], /Final checkNot checkedThe comments were not checked a second time\./);
  });
});

test('the ticket says how many points were met, and lists the unmet ones first', { skip }, async () => {
  await onGitHub({ comments: ALL }, null, async (page: import('playwright').Page) => {
    assert.match((((await textsOf(page, '.prr-checked'))) as any)[0], /Ticket1 of 2 points met, 1 missing/);
    await page.locator('#prr-checks-pane .prr-toggle', { hasText: 'Ticket' }).click();
    assert.deepEqual(await textsOf(page, '.prr-point .prr-item-title'), ['Vouchers are removed too', 'A shopper can empty the basket']);
    assert.deepEqual(await textsOf(page, '.prr-point .prr-state'), ['Missing', 'Met']);
  });
});

test('files not read are one to a line with why, counted before the list is cut', { skip }, async () => {
  const many = (report: any) => { report.files = { total: 500, not_read: Array.from({ length: 200 }, (_, i) => ({ path: 'data/file-' + i + '.json', why: 'Too big.' })) }; };
  await onGitHub({ comments: ALL }, many, async (page: import('playwright').Page) => {
    assert.match((((await textsOf(page, '.prr-checked'))) as any)[0], /300 of 500 read/);
    const lines = page.locator('#prr-checks-pane .prr-unread li:visible');
    assert.equal(await lines.count(), 5);
    assert.equal(await lines.first().textContent(), 'data/file-0.json Too big.');
    await page.locator('#prr-checks-pane .prr-more', { hasText: 'Show all 60' }).click();
    assert.equal(await lines.count(), 60);
    assert.match((((await textsOf(page, '.prr-checked'))) as any)[0], /140 more are not listed here\./);
  });
});

test('a newer run is said, and its review is read when the tab is looked at again', { skip }, async () => {
  await onGitHub({ comments: ALL, status: { last: { state: 'failed', reason: 'It took too long.', finished_at: '2026-02-01T10:00:00Z' } } }, null, async (page: import('playwright').Page, worker: import('playwright').Worker) => {
    await until(page, '.newer', /A newer AI review failed: It took too long\./);
    await worker.evaluate(() => { (self as any).__answers.status = { running: { started_at: '2026-02-02T10:00:00Z' } }; });
    await page.waitForTimeout(3100);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await until(page, '.newer', /A new AI review is running\./);
  });
});

test('coming back to the tab again and again reads the review once', { skip }, async () => {
  await onGitHub({ comments: ALL }, null, async (page: import('playwright').Page, worker: import('playwright').Worker) => {
    await page.waitForTimeout(3100);
    await worker.evaluate(() => {
      const w = self as any, real = chrome.runtime.sendNativeMessage.bind(chrome.runtime);
      w.__reads = 0;
      chrome.runtime.sendNativeMessage = ((name: string, msg: any, cb: any) => { if (msg.op === 'review_status') w.__reads++; return (real as any)(name, msg, cb); }) as any;
    });
    for (let n = 0; n < 9; n++) { await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(300); }
    assert.equal(await worker.evaluate(() => (self as any).__reads), 1);
  });
});

test('a failed read says so, and Try again reads it', { skip }, async () => {
  const ctx = await launch();
  try {
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(() => {
      const real = chrome.runtime.sendNativeMessage.bind(chrome.runtime);
      (self as any).__broken = true;
      chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => ((msg as any).op === 'get_part' && (self as any).__broken ? cb({ v: 2, ok: false, state: 'host-error' }) : real(name, msg, cb))) as any);
    });
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await until(page, '[data-part="tab"]', /The checks could not be read\./);
    const focused = () => inPane(page, (root: any) => root.activeElement && root.activeElement.textContent);
    await shoot(page, 'unread');
    assert.equal(await inPane(page, (root: any) => root.querySelector('.failed').getAttribute('role')), 'alert');
    await inPane(page, (root: any) => { const b = root.querySelector('.prr-again'); b.dataset.old = '1'; b.focus(); b.click(); });
    await page.waitForFunction(() => { const b = document.getElementById('prr-checks-pane')!.shadowRoot!.querySelector('.prr-again'); return b && !(b as any).dataset.old; });
    await page.waitForTimeout(100);
    assert.equal(await focused(), 'Try again', 'focus is on the new button');
    await worker.evaluate(() => { (self as any).__broken = false; });
    await inPane(page, (root: any) => root.querySelector('.prr-again').click());
    await filled(page);
    await page.waitForTimeout(100);
    assert.equal(await focused(), 'AI review', 'focus is on the title');
    assert.match((((await textsOf(page, '.prr-checked'))) as any)[0], /Conventions/);
  } finally { await ctx.close(); }
});

for (const mode of ['light', 'dark']) {
  test('the whole page, ' + mode + ' and narrow', { skip }, async () => {
    await onGitHub({ comments: ALL.slice(0, 3) }, null, async (page: import('playwright').Page) => {
      await until(page, '.status', /on GitHub/);
      await shoot(page, 'page-' + mode);
      for (const name of ['Conventions', 'Ticket', 'Not needed']) await page.locator('#prr-checks-pane .prr-toggle', { hasText: name }).click();
      await shoot(page, 'page-open-' + mode);
      await page.setViewportSize({ width: 400, height: 900 });
      await page.evaluate(() => { const aside = document.querySelector('aside[aria-label="Check suites"]'); (((aside!.closest('.Layout-sidebar') || aside)) as any)!.style.display = 'none'; });
      await shoot(page, 'page-open-400-' + mode);
      assert.equal(await inPane(page, (root: any) => { const w = root.querySelector('.prr-checked'); return w.scrollWidth <= w.clientWidth; }), true);
      assert.equal(await inPane(page, (root: any) => Array.from(root.querySelectorAll('.prr-checked .side'), (n) => (n as any).getClientRects().length).every((n) => n <= 1)), true, 'a count never wraps');
    }, mode);
  });
}

test('#ai-review says why the review could not be read, with Try again, in place of GitHub\'s pane', { skip }, async () => {
  const ctx = await launch();
  try {
    await ctx.serviceWorkers()[0].evaluate(() => { chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => cb({ v: 2, ok: false, state: 'failed', detail: 'no' })) as any); });
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    assert.equal(await page.locator('#gh-pane').isVisible(), false);
  } finally { await ctx.close(); }
});

test('while an AI review runs only its state is asked for, and not at all in a hidden tab', { skip, timeout: 90000 }, async () => {
  const ctx = await launch('light', null);
  try {
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(() => {
      const w = self as any, real = chrome.runtime.sendNativeMessage.bind(chrome.runtime);
      w.ops = [];
      w.running = { started_at: '2026-12-20T10:00:00Z' };
      chrome.runtime.sendNativeMessage = ((name: string, msg: any, cb: any) => {
        w.ops.push(msg.op);
        if (msg.op === 'review_status') cb({ v: 2, ok: true, running: w.running, last: null, review: null });
        else real(name, msg, cb);
      }) as any;
    });
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await filled(page);
    const since = () => worker.evaluate(() => (self as any).ops.splice(0).filter((op: string) => !op.startsWith('settings_')));
    await page.waitForTimeout(1500);
    await since();
    await page.waitForTimeout(11000);
    assert.deepEqual(await since(), ['review_status']);
    await worker.evaluate(() => { (self as any).running = null; });
    await page.waitForTimeout(11000);
    const ended = await since();
    assert.equal(ended.filter((op: string) => op === 'list_reviews' || op === 'pr_comments').length <= 2, true, ended.join(' '));
    assert.ok(ended.includes('list_reviews'), 'its review is read once it ends: ' + ended.join(' '));
    await page.waitForTimeout(11000);
    assert.deepEqual(await since(), [], 'and nothing after that');
  } finally { await ctx.close(); }
});
