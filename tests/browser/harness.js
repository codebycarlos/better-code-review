// Shared test setup: loads the extension in Playwright's Chromium and serves a saved page as github.com
// PRR_PLAYWRIGHT and PRR_CHROME choose the packages; skip holds one line when either is missing
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.js');
const { execSync } = require('node:child_process');

const EXT = path.resolve(__dirname, '..', '..', 'extension');
const FIXTURES = path.join(__dirname, 'fixtures');
const PLUGIN_FIXTURES = path.join(__dirname, '..', 'fixtures', 'extension');

function loadPlaywright() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright();
const chromePath = String(process.env.PRR_CHROME ?? (pw ? pw.chromium.executablePath() : ''));
const noPlaywright = pw ? '' : 'Playwright is not installed (set PRR_PLAYWRIGHT to its folder)';
const noChrome = fs.existsSync(chromePath) ? '' : 'no Chromium found (set PRR_CHROME)';
const skip = (noPlaywright || noChrome) || false;

// a copy of the extension without its tests, so the loaded folder is what ./install copies, with one change:
// the shadow roots that hold review text are closed in the build, and a spec cannot look inside a closed root, so the
// copy opens them. asShipped: true leaves the copy as the build is (tests/browser/checks.spec.js and walkthrough.spec.js check the roots are closed).
const SHIPPED_MODE = "shadowMode: 'closed'";
function copyExtension(opts = {}) {
  const dir = tmp.mk('prr-ext-');
  fs.cpSync(EXT, dir, { recursive: true, filter: (src) => !/node_modules|[\\/]tests([\\/]|$)/.test(src) });
  if (opts.asShipped) return dir;
  const file = path.join(dir, 'lib', 'render.js');
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(SHIPPED_MODE)) throw new Error('lib/render.js no longer says ' + SHIPPED_MODE + ': the specs cannot open the shadow roots');
  fs.writeFileSync(file, text.replace(SHIPPED_MODE, "shadowMode: 'open'"));
  return dir;
}

async function launch(colorScheme = 'light') {
  const profile = tmp.mk('prr-profile-');
  const ext = copyExtension();
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme, viewport: { width: 1280, height: 900 },
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  return ctx;
}

// serves html for the one URL, refuses every other request
async function open(ctx, url, html) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route) => (route.request().url().split('?')[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.route(/githubassets\.com|avatars/, (route) => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.prrAnchors, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return page;
}

// asks every open tab for its diagnostics through the service worker, as the side panel's footer button does; returns {tab, reply}
async function diagnose(ctx) {
  const worker = ctx.serviceWorkers()[0];
  return worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      try {
        const reply = await chrome.tabs.sendMessage(t.id, { type: 'diagnostics.collect' });
        if (reply) return { tab: t.id, reply };
      } catch (e) { /* a tab without the content script */ }
    }
    return { tab: 0, reply: null };
  });
}

const fixture = (name) => fs.readFileSync(path.join(FIXTURES, name), 'utf8');
const pluginFixture = (name) => fs.readFileSync(path.join(PLUGIN_FIXTURES, name), 'utf8');
function extensionId() {
  const key = Buffer.from(JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).key, 'base64');
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 32).replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}

module.exports = { playwright: pw, chromePath, skip, launch, open, diagnose, fixture, pluginFixture, extensionId, EXT, copyExtension };
