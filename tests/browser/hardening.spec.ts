// Hardening: the extension's permissions and sinks, work on pages that are not pull requests, a broken content script, and a helper that
// fails in each way. Nothing leaves the machine; the browser tests skip with one line when Playwright or Chromium is missing.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const tmp = require('./tmp.ts');
const H = require('./harness.ts');

const EXT = H.EXT;
const PLUGIN = path.resolve(EXT, '..');
const FIXTURES = path.join(PLUGIN, 'tests', 'fixtures', 'extension');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const skip = H.skip;

function walk(dir: any, out: string[] = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (name === 'tests' || name === 'node_modules') continue;
    if (fs.statSync(full).isDirectory()) walk(full, out); else out.push(full);
  }
  return out;
}
const rel = (file: string) => path.relative(EXT, file);
const FILES = walk(EXT);
const SCRIPTS = FILES.filter((f) => f.endsWith('.js'));
const PAGES = FILES.filter((f) => f.endsWith('.html'));
const code = (file: string) => fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

// ---- static: no sink that turns text into markup or code, so a new one fails here -------------------------------------------------

test('no source turns text into markup or code', () => {
  const sinks = [/\binnerHTML\b/, /\binsertAdjacentHTML\b/, /\bouterHTML\b/, /\bdocument\.write(ln)?\b/, /\beval\s*\(/, /\bnew\s+Function\b/, /\bFunction\s*\(/,
    /\bsetTimeout\s*\(\s*['"`]/, /\bsetInterval\s*\(\s*['"`]/, /\bcreateContextualFragment\b/, /\bDOMParser\b/, /\bsrcdoc\b/, /\.setHTML\b/, /\bsetHTMLUnsafe\b/,
    /\bimport\s*\(/, /javascript:/i, /\bimportScripts\s*\(\s*['"`]https?:/, /\bunsafeHTML\b/, /\.outerText\s*=/, /\bwebkitRequestFileSystem\b/];
  for (const file of SCRIPTS) {
    const text = code(file);
    for (const sink of sinks) assert.ok(!sink.test(text), rel(file) + ' uses ' + sink);
  }
});

test('the extension pages hold no inline script, no inline handler and no remote file', () => {
  assert.ok(PAGES.length >= 2, 'the panel and the preferences page');
  for (const file of PAGES) {
    const html = fs.readFileSync(file, 'utf8');
    for (const tag of html.match(/<script\b[^>]*>/gi) || []) assert.match(tag, /\bsrc="[^":]+"/, rel(file) + ' has ' + tag);
    for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) assert.equal(m[1].trim(), '', rel(file) + ' holds an inline script');
    assert.ok(!/\son[a-z]+\s*=/i.test(html), rel(file) + ' has an inline handler');
    assert.ok(!/(src|href)="(https?:)?\/\//i.test(html.replace(/<a [^>]*href="https:\/\/github\.com\/[^"]*"[^>]*>/g, '')), rel(file) + ' names a remote file');
    assert.ok(!/<(iframe|object|embed|base)\b/i.test(html), rel(file) + ' embeds something');
  }
});

test('every link the extension draws goes to github.com or the same page, or is an https link in written text', () => {
  // options.js links to the file it has just made, to download your data, to its own Your AI section, and to the
  // fixed addresses of its help lines: this version's helper download, the guides and cli.github.com.
  // The strip's outdated items use location.assign, on an address actions-menu.js builds from owner, repo and numbers.
  // The places that set an href. A new one fails here so someone reads where its address comes from.
  const KNOWN = { 'content/checks.js': 2, 'content/main.js': 1, 'content/since-review.js': 2, 'lib/feedback.js': 1, 'options/options.js': 4, 'panel/inbox.js': 1, 'panel/reviews.js': 1, 'ui/markdown.js': 1, 'ui/reviewer-row.js': 1 };
  const seen: any = {};
  for (const file of SCRIPTS) {
    const text = code(file);
    const n = (text.match(/\.href\s*=(?!=)|setAttribute\(\s*'href'/g) || []).length;
    if (n) seen[rel(file)] = n;
  }
  assert.deepEqual(seen, KNOWN, 'a new place sets an href: check its address is built from owner, repo, number and a 40-character commit only');
  assert.match(fs.readFileSync(path.join(H.EXT, 'ui', 'markdown.js'), 'utf8'), /!m\[7\]\s*\.startsWith\('https:\/\/'\)/, 'a link in written text is https only');
});

// ---- manifest: only what is used ----------------------------------------------------------------------------------------------------

test('the manifest asks for exactly what the code uses', () => {
  assert.deepEqual(MANIFEST.permissions, ['sidePanel', 'storage']);
  assert.deepEqual(MANIFEST.optional_permissions, ['nativeMessaging'], 'asked for only when someone connects an AI');
  assert.deepEqual(MANIFEST.host_permissions, ['https://github.com/*']);
  for (const key of ['optional_host_permissions', 'web_accessible_resources', 'externally_connectable', 'update_url', 'devtools_page', 'chrome_url_overrides', 'declarative_net_request', 'sandbox']) {
    assert.ok(!(key in MANIFEST), key + ' is not asked for');
  }
  for (const script of MANIFEST.content_scripts) {
    assert.deepEqual(script.matches, ['https://github.com/*']);
    assert.ok(!script.all_frames && !script.match_about_blank && !script.match_origin_as_fallback, 'top frame of github.com only');
    assert.ok(!script.world || script.world === 'ISOLATED', 'never the page\'s own world');
  }
  const used = new Set();
  for (const file of SCRIPTS) for (const m of code(file).matchAll(/\bchrome\.([a-zA-Z]+)\b/g)) used.add(m[1]);
  // runtime, commands, windows and tabs (with the github.com host permission) need no permission of their own; sidePanel and storage do.
  assert.deepEqual([...used].sort(), ['commands', 'permissions', 'runtime', 'sidePanel', 'storage', 'tabs', 'windows']);
  const calls = new Set();
  for (const file of SCRIPTS) for (const m of code(file).matchAll(/\bchrome\.runtime\.(sendNativeMessage|connectNative)\b/g)) calls.add(rel(file) + ':' + m[1]);
  // The service worker, and the side panel and preferences pages (extension pages, which name themselves the extension: a GitHub tab cannot reach them).
  assert.deepEqual([...calls].sort(), ['lib/protocol.js:sendNativeMessage', 'lib/provider.js:connectNative', 'options/options.js:sendNativeMessage', 'panel/controls.js:sendNativeMessage']);
  assert.match(code(path.join(EXT, 'options', 'options.js')), /\{ caller: 'extension' \}/);
});

test('the extension pages have a content security policy with no inline script, no eval and no remote script', () => {
  const policy = MANIFEST.content_security_policy.extension_pages;
  assert.match(policy, /script-src 'self'/);
  assert.match(policy, /object-src 'self'/);
  assert.ok(!/unsafe-inline|unsafe-eval|wasm-unsafe-eval|https?:|\*/.test(policy), policy);
});

test('no file the extension loads comes from the network', () => {
  const text = FILES.filter((f) => /\.(js|css|html|json)$/.test(f) && !f.endsWith('manifest.json')).map((f) => [rel(f), fs.readFileSync(f, 'utf8')]);
  for (const [name, body] of text) {
    for (const m of body.matchAll(/(?:url\(|@import\s+|src=|href=)\s*["']?(https?:\/\/[^\s"')]+)/g)) {
      assert.ok(m[1].startsWith('https://github.com'), name + ' loads ' + m[1]);
    }
  }
});

// ---- the browser ---------------------------------------------------------------------------------------------------------------------

const REVIEW_ID = 'parcels-128-review';
const URL_FILES = 'https://github.com/acme/parcels/pull/128/files';
const PAGE = fs.existsSync(path.join(FIXTURES, 'files-changed-classic.html')) ? fs.readFileSync(path.join(FIXTURES, 'files-changed-classic.html'), 'utf8') : '';
const TEMPLATE = fs.readFileSync(path.join(FIXTURES, 'pending-comment.html'), 'utf8');
const ASSET = 'packages/core/src/node/plugins/label.ts';
const MARKER = '<!-- pr-review:1 review=acme/parcels#128@a1b2c3d4e5f6 finding=f1 -->';
const escapeHtml = (s: any) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function pageWithPendingComment() {
  const text = 'Check the result before using it.';
  const fill = { dom: 'r5000001', label: '<span class="Label Label--attention">Pending</span>', body: '<div class="comment-body markdown-body js-comment-body"><p>' + text + '</p></div>', raw: escapeHtml(text + '\n\n' + MARKER) };
  const html = TEMPLATE.replace(/\{\{(\w+)\}\}/g, (_: any, k: any) => (fill as any)[k]);
  const sha = crypto.createHash('sha256').update(ASSET).digest('hex');
  const at = PAGE.indexOf('id="diff-' + sha + 'R30"');
  assert.ok(at > 0, 'the saved page has line 30 of ' + ASSET);
  const end = PAGE.indexOf('</tr>', at) + 5;
  return PAGE.slice(0, end) + html + PAGE.slice(end);
}

// The helper is the real one on a copy of the saved reviews, or a stand-in script for one failure.
function reviewsFolder() {
  const dir = tmp.mk('prr-reviews-');
  fs.cpSync(path.join(FIXTURES, 'runs'), dir, { recursive: true });
  fs.utimesSync(path.join(dir, 'parcels-128-older', 'start.json'), 1.7e9, 1.7e9);
  fs.utimesSync(path.join(dir, REVIEW_ID, 'start.json'), 1.8e9, 1.8e9);
  return dir;
}
function stubGhEnv() {
  const dir = tmp.mk('prr-gh-');
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'bin', 'gh'), '#!/bin/sh\nexec python3 ' + JSON.stringify(path.join(PLUGIN, 'tests', 'fixtures', 'stub-gh.py')) + ' "$@"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'state', 'viewer'), 'reviewer');
  fs.writeFileSync(path.join(dir, 'state', 'reviews'), '');
  fs.writeFileSync(path.join(dir, 'state', 'reviewcomments'), '');
  return { PATH: path.join(dir, 'bin') + path.delimiter + process.env.PATH, STUB_GH_DIR: path.join(dir, 'state') };
}

async function launch(helper: any, extDir = null) {
  const profile = tmp.mk('prr-profile-');
  const dir = extDir || H.copyExtension();
  if (helper) {
    const hosts = path.join(profile, 'NativeMessagingHosts');
    fs.mkdirSync(hosts);
    fs.writeFileSync(path.join(hosts, MANIFEST_HOST), JSON.stringify({ name: 'com.better_code_review.helper', description: 'test', path: helper === 'real' ? path.join(PLUGIN, 'helper', 'host.py') : helper, type: 'stdio', allowed_origins: ['chrome-extension://' + H.extensionId() + '/'] }));
  }
  const ctx = await require(process.env.PRR_PLAYWRIGHT || 'playwright').chromium.launchPersistentContext(profile, {
    executablePath: String(process.env.PRR_CHROME), headless: false, viewport: { width: 1280, height: 900 },
    env: Object.assign({}, process.env, { REVIEW_RUNS_DIR: reviewsFolder() }, stubGhEnv()),
    args: ['--headless=new', '--disable-extensions-except=' + dir, '--load-extension=' + dir]
  });
  try {
    if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    await H.agree(ctx);
  } catch (e) { await ctx.close(); throw e; } // a browser left open holds the whole file open
  return ctx;
}
const MANIFEST_HOST = 'com.better_code_review.helper.json';

async function serve(ctx: import('playwright').BrowserContext, url: string, html: string) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route: import('playwright').Route) => (route.request().url().split('?')[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.route(/githubassets\.com|avatars/, (route: import('playwright').Route) => route.abort());
  return page;
}
// GitHub's page is intact when every id it was served with is still there, its title is the same, and the comment text can still be read.
// (A tab or a row the extension adds is allowed; losing or changing something of GitHub's is not.)
const idsOf = (html: string) => [...new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))].filter((id) => !id.startsWith('prr'));
const titleOf = (html: string) => (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
async function intact(page: import('playwright').Page, html: string) {
  return page.evaluate(({ ids, title }) => {
    const problems = [];
    const missing = ids.filter((id: string) => !document.getElementById(id));
    if (missing.length) problems.push('ids gone: ' + missing.slice(0, 3).join(', '));
    if (title && document.title !== title.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"')) problems.push('title changed: ' + document.title);
    if (!document.body.textContent.includes('Check the result before using it.')) problems.push('the comment text is gone');
    const b = document.createElement('button');
    let hit = 0;
    b.addEventListener('click', () => hit++);
    document.body.appendChild(b);
    b.click();
    b.remove();
    if (hit !== 1) problems.push('the page does not respond');
    return problems;
  }, { ids: idsOf(html), title: titleOf(html) });
}

// ---- GitHub changes its page, or one of our scripts fails ----------------------------------------------------------------------------

test('a content script that throws on load never breaks GitHub\'s page', { skip }, async () => {
  const html = pageWithPendingComment();
  const scripts = [...new Set(MANIFEST.content_scripts.flatMap((s: any) => s.js))];
  assert.ok(scripts.length > 30, 'every content script is tried');
  const problems: any[] = [];
  const work = scripts.slice();
  async function worker() {
    for (let file = work.shift(); file; file = work.shift()) {
      const dir = H.copyExtension();
      const target = path.join(dir, file);
      fs.writeFileSync(target, 'throw new Error("injected failure in ' + file + '");\n' + fs.readFileSync(target, 'utf8'));
      const ctx = await launch('real', dir);
      try {
        const page = await serve(ctx, URL_FILES, html);
        await page.goto(URL_FILES, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(1500);
        for (const p of await intact(page, html)) problems.push(file + ': ' + p);
        // Errors of the extension's scripts (the injected one, and what follows when a script others need is missing) belong to the
        // extension's own world: what counts is that GitHub's page above is intact.
      } finally { await ctx.close(); }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  assert.deepEqual(problems, []);
});
