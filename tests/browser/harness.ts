// Shared test setup: loads the extension in Playwright's Chromium and serves a saved page as github.com
// PRR_PLAYWRIGHT and PRR_CHROME choose the packages; skip holds one line when either is missing
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.ts');
const { execSync } = require('node:child_process');
const runAll = require('./run-all.ts');
import type { BrowserContext, Route } from 'playwright';

const EXT = path.resolve(__dirname, '..', '..', 'extension');
const FIXTURES = path.join(__dirname, 'fixtures');
const PLUGIN_FIXTURES = path.join(__dirname, '..', 'fixtures', 'extension');

function loadPlaywright() {
  const tries: (string | undefined)[] = [process.env.PRR_PLAYWRIGHT, 'playwright', runAll.playwrightDir({}, process.cwd())];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require(t as string) as typeof import('playwright'); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright()!;
const wanted = pw ? pw.chromium.executablePath() : '';
const chromePath = process.env.PRR_CHROME ?? (fs.existsSync(wanted) ? wanted : runAll.chromePath({}, os.homedir()));
if (chromePath) process.env.PRR_CHROME = chromePath;
const noPlaywright = pw ? '' : 'Playwright is not installed (set PRR_PLAYWRIGHT to its folder)';
const noChrome = fs.existsSync(chromePath) ? '' : 'no Chromium found (set PRR_CHROME)';
const skip = (noPlaywright || noChrome) || false;
// run-all.js counts skips; a spec run alone would skip everything and still exit 0
if (skip && !process.env.PRR_RUNNER) throw new Error(skip);

const AXE = [path.join(EXT, 'node_modules'), path.join(EXT, '..', 'node_modules')].map((dir) => path.join(dir, 'axe-core', 'axe.min.js')).find((file) => fs.existsSync(file));
if (!process.env.PRR_AXE && AXE) process.env.PRR_AXE = AXE;

// a copy of the extension without its tests, so the loaded folder is what ./install copies, with one change:
// the shadow roots that hold review text are closed in the build, and a spec cannot look inside a closed root, so the
// copy opens them. asShipped: true leaves the copy as the build is (tests/browser/checks.spec.ts and walkthrough.spec.ts check the roots are closed).
const SHIPPED_MODE = "shadowMode: 'closed'";
function copyExtension(opts: { asShipped?: boolean; granted?: boolean } = {}) {
  const dir = tmp.mk('prr-ext-');
  fs.cpSync(EXT, dir, { recursive: true, filter: (src: string) => !/node_modules|[\\/]tests([\\/]|$)/.test(src) });
  if (opts.asShipped && !opts.granted) return dir;
  // A headless test cannot accept Chrome's permission prompt, so the copy under test has the optional permissions already.
  const manifest = path.join(dir, 'manifest.json');
  const wanted = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  if (wanted.optional_permissions) {
    wanted.permissions = wanted.permissions.concat(wanted.optional_permissions).sort();
    delete wanted.optional_permissions;
    fs.writeFileSync(manifest, JSON.stringify(wanted, null, 2));
  }
  if (opts.asShipped) return dir;
  const file = path.join(dir, 'lib', 'render.js');
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(SHIPPED_MODE)) throw new Error('lib/render.js no longer says ' + SHIPPED_MODE + ': the specs cannot open the shadow roots');
  fs.writeFileSync(file, text.replace(SHIPPED_MODE, "shadowMode: 'open'"));
  return dir;
}

// github.com resolves nowhere: a page is served by page.route, and the side panel's Inbox never reaches GitHub
// Writes what a connected AI leaves in storage: 'ready' answers, 'silent' has stopped answering, 'none' was never connected.
// The hello is dated ahead, so it is never asked for again.
// what a person agrees to before anything runs, for a context a spec launches itself
const agree = (ctx: BrowserContext) => ctx.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ 'prr.consent': { version: 1 }, 'prr.consent.ai': { version: 1 } }));
async function connectAi(ctx: BrowserContext, state = 'ready') {
  await ctx.serviceWorkers()[0]!.evaluate(async (said: string) => {
    await chrome.storage.local.set({ 'prr.consent': { version: 1 }, 'prr.consent.ai': { version: 1 } });
    if (said === 'none') return chrome.storage.local.remove(['prr.ai', 'prr.ai.hello']);
    const hello = { at: Date.now() + 1e9, state: said === 'silent' ? 'timeout' : 'ready', id: 'test_ai', name: 'Test AI', version: '1', jobs: said === 'silent' ? [] : ['improve', 'ask', 'reply', 'check', 'walkthrough', 'review', 'review_since', 'reviews', 'stop'], problem: '', detail: '' };
    await chrome.storage.local.set({ 'prr.ai': { id: 'test_ai' }, 'prr.ai.hello': hello });
  }, state);
}

// github.com resolves nowhere: a page is served by page.route, and the side panel's Inbox never reaches GitHub
async function launch(colorScheme: 'light' | 'dark' = 'light', ai = 'ready') {
  const profile = tmp.mk('prr-profile-');
  const ext = copyExtension();
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme, viewport: { width: 1280, height: 900 },
    args: ['--headless=new', '--host-resolver-rules=MAP github.com ~NOTFOUND', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  await connectAi(ctx, ai);
  return ctx;
}

// serves html for the one URL, refuses every other request
async function open(ctx: BrowserContext, url: string, html: string) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route: Route) => (route.request().url().split('?')[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.route(/githubassets\.com|avatars/, (route: Route) => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.prrAnchors, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return page;
}

const LOOK = '<style>' + fs.readFileSync(path.join(FIXTURES, 'real-page.css'), 'utf8') + '</style>';
const fixture = (name: string) => fs.readFileSync(path.join(FIXTURES, name), 'utf8').replace('</head>', () => LOOK + '</head>');
const pluginFixture = (name: string) => fs.readFileSync(path.join(PLUGIN_FIXTURES, name), 'utf8');
function extensionId() {
  const key = Buffer.from(JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).key, 'base64');
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 32).replace(/./g, (c: string) => String.fromCharCode(97 + parseInt(c, 16)));
}

module.exports = { playwright: pw, chromePath, skip, launch, connectAi, agree, open, fixture, pluginFixture, extensionId, EXT, copyExtension };
