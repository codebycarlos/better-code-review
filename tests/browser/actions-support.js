// Shared setup of actions.spec.js and submit.spec.js.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.js');
const { execSync } = require('node:child_process');

const EXT = path.resolve(__dirname, '..', '..', 'extension');
const PLUGIN = path.resolve(EXT, '..');
const HELPER = path.join(PLUGIN, 'helper', 'host.py');
const FIXTURES = path.join(PLUGIN, 'tests', 'fixtures', 'extension');
const STUB_GH = path.join(FIXTURES, '..', 'stub-gh.py');
const PAGE = fs.readFileSync(path.join(FIXTURES, 'files-changed-vite-18185.html'), 'utf8');
const TEMPLATE = fs.readFileSync(path.join(FIXTURES, 'pending-comment.html'), 'utf8');
const ASSET = 'packages/vite/src/node/plugins/asset.ts';
const URL_FILES = 'https://github.com/vitejs/vite/pull/18185/files';
const URL_CONVERSATION = 'https://github.com/vitejs/vite/pull/18185';
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const MARKER = (finding) => '<!-- pr-review:1 review=vitejs/vite#18185@f91b5d1f83bb finding=' + finding + ' -->';
const SUMMARY = 'Six findings, all small. Fix the unchecked result first.';
const REASON = 'The result of the call is used on the next line and nothing checks it.';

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
const missing = noPlaywright ? noPlaywright : noChrome;
const skip = missing ? missing : false;

function extensionId() {
  const key = Buffer.from(JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).key, 'base64');
  const hex = crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);
  return hex.replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}

// a copy without the tests: what ./install copies, with sw.js as it is. The panels under a comment sit in closed shadow
// roots, which a spec cannot look inside, so the copy opens them; asShipped leaves the roots closed, as the build has them.
const SHIPPED_MODE = "shadowMode: 'closed'";
function copyExtension(asShipped) {
  const dir = tmp.mk('prr-d4-ext-');
  fs.cpSync(EXT, dir, { recursive: true, filter: (src) => !/node_modules|[\\/]tests([\\/]|$)/.test(src) });
  if (asShipped) return dir;
  const file = path.join(dir, 'lib', 'render.js');
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(SHIPPED_MODE)) throw new Error('lib/render.js no longer says ' + SHIPPED_MODE + ': the specs cannot open the shadow roots');
  fs.writeFileSync(file, text.replace(SHIPPED_MODE, "shadowMode: 'open'"));
  return dir;
}

function reviewsFolder(opts) {
  const dir = tmp.mk('prr-reviews-');
  fs.cpSync(path.join(FIXTURES, 'runs'), dir, { recursive: true });
  fs.utimesSync(path.join(dir, 'vite-18185-older', 'start.json'), 1.7e9, 1.7e9);
  fs.utimesSync(path.join(dir, 'vite-18185-review', 'start.json'), 1.8e9, 1.8e9);
  const report = path.join(dir, 'vite-18185-review', 'report.json');
  const data = JSON.parse(fs.readFileSync(report, 'utf8'));
  data.verdict.decision = opts.decision;
  if (opts.summary) data.summary = { text: opts.summary };
  data.findings.forEach((f) => { f.reason = REASON; });                // the verifier's reason, which get_review sends on
  if (opts.report) opts.report(data);                                  // a spec changes the saved report here
  fs.writeFileSync(report, JSON.stringify(data));
  if (opts.checkout) {
    const start = path.join(dir, 'vite-18185-review', 'start.json');
    fs.writeFileSync(start, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(start, 'utf8')), { checkout: opts.checkout })));
    fs.utimesSync(start, 1.8e9, 1.8e9);
  }
  return dir;
}

// a checkout holding the file the findings name, and an editor command that writes its arguments to a file
function editorKit() {
  const root = fs.realpathSync(tmp.mk('prr-editor-'));
  const checkout = path.join(root, 'checkout');
  fs.mkdirSync(path.join(checkout, path.dirname(ASSET)), { recursive: true });
  fs.writeFileSync(path.join(checkout, ASSET), 'export {}\n');
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  const log = path.join(root, 'editor-args.txt');
  fs.writeFileSync(path.join(bin, 'prr-fake-editor'), '#!/bin/sh\nprintf "%s\\n" "$@" > ' + JSON.stringify(log) + '\n', { mode: 0o755 });
  return { checkout, bin, log };
}

// pendingRows: the viewer's pending comments GitHub answers with, [{id, node_id, finding}], each holding its finding's marker
function stubGh(pendingRows = []) {
  const dir = tmp.mk('prr-gh-');
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'bin', 'gh'), '#!/bin/sh\nexec python3 ' + JSON.stringify(STUB_GH) + ' "$@"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'state', 'viewer'), 'reviewer');
  const mine = pendingRows.length ? JSON.stringify({ id: 4242, node_id: 'PRR_mine', state: 'PENDING', submitted_at: null, html_url: '', user: 'reviewer' }) + '\n' : '';
  fs.writeFileSync(path.join(dir, 'state', 'reviews'), mine);
  const rows = pendingRows.map((r) => JSON.stringify({ id: r.id, node_id: r.node_id, path: ASSET, line: 1, body: 'x\n\n' + MARKER(r.finding), user: 'reviewer' }) + '\n');
  fs.writeFileSync(path.join(dir, 'state', 'reviewcomments'), rows.join(''));
  return { bin: path.join(dir, 'bin'), state: path.join(dir, 'state') };
}

// opts: colorScheme, decision (the verdict), summary (the review's summary, '' for none), editor (an editorKit), asShipped (closed
// shadow roots, as the build has them), report (a function that changes the saved report), pending (GitHub's pending comments, see stubGh)
async function launch(opts = {}) {
  const o = Object.assign({ colorScheme: 'light', decision: 'Comment', summary: SUMMARY, editor: null, asShipped: false, report: null, pending: [] }, opts);
  const profile = tmp.mk('prr-profile-');
  const hosts = path.join(profile, 'NativeMessagingHosts');
  fs.mkdirSync(hosts);
  fs.writeFileSync(path.join(hosts, 'com.ai_pr_review.helper.json'), JSON.stringify({
    name: 'com.ai_pr_review.helper', description: 'test', path: HELPER, type: 'stdio', allowed_origins: ['chrome-extension://' + extensionId() + '/']
  }));
  const gh = stubGh(o.pending);
  if (o.author) fs.writeFileSync(path.join(gh.state, 'author'), o.author);
  const reviews = reviewsFolder({ decision: o.decision, summary: o.summary, checkout: o.editor ? o.editor.checkout : '', report: o.report });
  const dirs = [o.editor ? o.editor.bin : '', gh.bin, process.env.PATH].filter(Boolean);
  // HOME is an empty folder: the helper looks for a local clone under ~/Code, and a spec must never find a real one.
  const env = Object.assign({}, process.env, { REVIEW_RUNS_DIR: reviews, PATH: dirs.join(path.delimiter), STUB_GH_DIR: gh.state, HOME: tmp.mk('prr-home-') });
  if (o.editor) env.REVIEW_EDITOR = 'prr-fake-editor';
  const ext = copyExtension(o.asShipped);
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme: o.colorScheme, viewport: { width: 1280, height: 900 }, env,
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  ctx.prrReviews = reviews;
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  return ctx;
}

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

function pending(spec) {
  const s = Object.assign({ id: 5000001, file: ASSET, line: 30, pending: true, text: '', raw: '' }, spec);
  const fill = { dom: 'r' + s.id, label: s.pending ? '<span class="Label Label--attention">Pending</span>' : '',
    body: '<div class="comment-body markdown-body js-comment-body"><p>' + escape(s.text) + '</p></div>', raw: escape(s.raw) };
  return { file: s.file, line: s.line, html: TEMPLATE.replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k]) };
}

function withComments(comments) {
  let out = PAGE;
  for (const c of comments) {
    const at = out.indexOf('id="diff-' + sha(c.file) + 'R' + c.line + '"');
    assert.ok(at > 0, 'the saved page has line ' + c.line + ' of ' + c.file);
    const end = out.indexOf('</tr>', at) + 5;
    out = out.slice(0, end) + c.html + out.slice(end);
  }
  return out;
}

// serves html as github.com at url and waits for ready; with SHOTS set the page loads GitHub's styles
// The menu calls the editor "editor" until the settings have answered, a moment after the first comment is matched. A spec that
// reads the menu waits for that answer, so it never sees the first name.
const editorKnown = (page) => page.waitForFunction(() => !/^decorated/.test(document.documentElement.dataset.prrState) || !!document.documentElement.dataset.prrEditor, null, { timeout: 15000 });
async function serve(ctx, url, html, ready) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route) => (route.request().url().split('?')[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  if (SHOTS) await page.route(/githubassets\.com/, (route) => route.continue()); else await page.route(/githubassets\.com|avatars/, (route) => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(ready, null, { timeout: 15000 });
  await editorKnown(page);
  return page;
}

const F1 = pending({ id: 5000001, line: 30, text: 'Check the result before using it.', raw: 'Check the result before using it.\n\n' + MARKER('f1') });
const openRows = (ctx, comments = [F1]) => serve(ctx, URL_FILES, withComments(comments), () => /^(decorated|no-comments|no-match|off$|message$)/.test(document.documentElement.dataset.prrState));

// ---- the three-dot menu and what it opens under the comment -----------------------------------------------------------------------
// Playwright's CSS reaches into open shadow roots, so '.prr-under .status' finds the line inside the host.
const READY = () => /^(decorated|no-comments|no-match|off$|message$|menu-miss)/.test(document.documentElement.dataset.prrState);
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const status = (page) => page.locator('.prr-under .status');
const said = (page, words) => page.waitForFunction((w) => Array.from(document.querySelectorAll('.prr-under')).some((h) => h.shadowRoot && Array.from(h.shadowRoot.querySelectorAll('.status, .prr-error-text')).some((n) => n.textContent === w)), words, { timeout: 15000 });
const failure = (page) => page.locator('.prr-under .prr-error');
const live = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.prr-live')).map((h) => (h.shadowRoot ? h.shadowRoot.textContent : null)));
const items = (page) => page.locator('.prr-menu-item').evaluateAll((list) => list.map((n) => n.textContent.trim()));
const item = (page, name) => page.locator('.prr-menu-item', { hasText: name }).first();
// opens the three-dot menu of the nth pending comment with a real click: the classic details, or the React button
async function openMenu(page, nth = 0) {
  await page.locator('summary.timeline-comment-action, [data-testid="comment-header-hamburger"]').nth(nth).click();
  await page.waitForSelector('.prr-menu-item');
}
async function choose(page, name, nth = 0) {
  await openMenu(page, nth);
  await item(page, name).click();
}
const grant = (ctx) => ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' });

const shoot = async (page, name, selector = '.prr-under', pad = 60) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const box = await page.locator(selector).first().boundingBox();
  const top = await page.evaluate(() => window.scrollY);
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true, clip: { x: 0, y: Math.max(0, box.y + top - pad), width: 1280, height: Math.min(560, box.height + pad * 2) } });
};

module.exports = { READY, editorKnown, fixture, status, said, failure, live, items, item, openMenu, choose, grant, copyExtension, skip, SHOTS, EXT, FIXTURES, URL_FILES, URL_CONVERSATION, ASSET, SUMMARY, REASON, F1, MARKER, launch, serve, openRows, pending, shoot, editorKit };
