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
