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
  fs.writeFileSync(path.join(hosts, 'com.better_code_review.helper.json'), JSON.stringify({
    name: 'com.better_code_review.helper', description: 'test', path: launcher, type: 'stdio', allowed_origins: ['chrome-extension://' + H.extensionId() + '/']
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
const shoot = async (page: import('playwright').Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
};
const filled = (page: import('playwright').Page) => page.waitForFunction(() => {
  const host = document.getElementById('prr-checks-pane');
  const root = host && host.shadowRoot;
  return !!root && !!root.querySelector('[data-part="tab"] .prr-checked li');
}, null, { timeout: 15000 });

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
    assert.equal(got.status, '4 comments. Reviewed on 15 January 2026 at 1234567');
    assert.equal(got.more, '/acme/widgets/pull/12/files');
    assert.equal(got.warn, 0, 'no warning when the head commit is the reviewed one');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.prrChecksDetail || ''), '');
    await shoot(page, 'checks-pane-light');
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

test('#ai-review says why the review could not be read, with Try again, in place of GitHub\'s pane', { skip }, async () => {
  const ctx = await launch();
  try {
    await ctx.serviceWorkers()[0].evaluate(() => { chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => cb({ v: 2, ok: false, state: 'failed', detail: 'no' })) as any); });
    const page = await open(ctx, URL + '#ai-review', pageFor('light', REVIEWED));
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    assert.equal(await page.locator('#gh-pane').isVisible(), false);
  } finally { await ctx.close(); }
});
