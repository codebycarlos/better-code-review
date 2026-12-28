// Hardening: the extension's permissions and sinks, work on pages that are not pull requests, a broken content script, and a helper that
// fails in each way. Nothing leaves the machine; the browser tests skip with one line when Playwright or Chromium is missing.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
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
  assert.deepEqual([...calls].sort(), ['lib/provider.js:connectNative', 'options/options.js:sendNativeMessage', 'panel/controls.js:sendNativeMessage', 'sw.js:sendNativeMessage']);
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
// A stand-in helper: `body` is Python run once per request with `msg` (the request) and `reply(obj)` / `raw(bytes)` to answer.
function fakeHelper(body: any) {
  const file = path.join(tmp.mk('prr-fake-'), 'helper.py');
  fs.writeFileSync(file, [
    '#!/usr/bin/env python3', 'import json, struct, sys',
    'def raw(b):', '    sys.stdout.buffer.write(b); sys.stdout.buffer.flush()',
    'def reply(o):', '    d = json.dumps(dict(o, v=2)).encode(); raw(struct.pack("<I", len(d)) + d)',
    'n = struct.unpack("<I", sys.stdin.buffer.read(4))[0]', 'msg = json.loads(sys.stdin.buffer.read(n))', body, ''].join('\n'), { mode: 0o755 });
  return file;
}
const REVIEW_LIST = 'if msg["op"] == "list_reviews": reply({"ok": True, "pick": "r1", "reviews": [{"id": "r1", "owner": "acme", "repo": "parcels", "pr": "128", "head_sha": "' + 'f'.repeat(40) + '", "created_at": "2026-01-01T00:00:00Z", "findings": 1}]}); sys.exit(0)';

async function launch(helper: any, extDir = null) {
  const profile = tmp.mk('prr-profile-');
  const dir = extDir || H.copyExtension();
  if (helper) {
    const hosts = path.join(profile, 'NativeMessagingHosts');
    fs.mkdirSync(hosts);
    fs.writeFileSync(path.join(hosts, MANIFEST_HOST), JSON.stringify({ name: 'com.ai_pr_review.helper', description: 'test', path: helper === 'real' ? path.join(PLUGIN, 'helper', 'host.py') : helper, type: 'stdio', allowed_origins: ['chrome-extension://' + H.extensionId() + '/'] }));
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
const MANIFEST_HOST = 'com.ai_pr_review.helper.json';

async function serve(ctx: import('playwright').BrowserContext, url: string, html: string) {
  const page = await ctx.newPage();
  await page.route('https://github.com/**', (route: import('playwright').Route) => (route.request().url().split('?')[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.route(/githubassets\.com|avatars/, (route: import('playwright').Route) => route.abort());
  return page;
}
async function openPr(ctx: import('playwright').BrowserContext, html = pageWithPendingComment(), url = URL_FILES) {
  const page = await serve(ctx, url, html);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /^(decorated|no-comments|no-match|off$|message$|idle)/.test(document.documentElement.dataset.prrState || 'x') || !document.documentElement.dataset.prrState, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
  // the comments are drawn before the helper answers
  await page.waitForFunction(() => document.documentElement.dataset.prrState !== 'loading', null, { timeout: 15000 }).catch(() => {});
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
const stateOf = (page: import('playwright').Page) => page.evaluate(() => ({ s: document.documentElement.dataset.prrState || '', d: document.documentElement.dataset.prrDetail || '', ours: document.querySelectorAll('[class*="prr-"]').length }));

// A reply from the service worker to a LOAD, asked from an extension page.
async function loadFrom(ctx: import('playwright').BrowserContext) {
  const page = await ctx.newPage();
  await page.goto('chrome-extension://' + H.extensionId() + '/options/options.html');
  const reply = await page.evaluate((v: any) => chrome.runtime.sendMessage({ v: 2, type: 'review.load', owner: 'acme', repo: 'parcels', pr: '128', head: v }), 'f'.repeat(40));
  await page.close();
  return reply;
}
const calm = (reply: any) => {
  assert.equal(reply.ok, false, JSON.stringify(reply));
  assert.ok(typeof reply.state === 'string' && reply.state.length < 40);
  assert.ok(String(reply.detail || '').length <= 200);
  assert.ok(!/\bat \S+:\d+|Traceback|stack/i.test(String(reply.detail || '')), 'no stack trace: ' + reply.detail);
};

test('a reply from the helper that is cut off, repeats or is not what was promised becomes one calm line', { skip }, async () => {
  const cases = {
    'a reply cut off mid-frame': ['raw(b"\\x40\\x00\\x00\\x00{\\"v\\":1,\\"ok\\"")', ['host-error']],
    'a reply that is not JSON': ['raw(b"\\x05\\x00\\x00\\x00hello")', ['host-error']],
    'a helper that dies before it answers': ['sys.exit(3)', ['host-error']],
    'a list that is not a list': ['reply({"ok": True, "reviews": 5})', ['host-error']],
    'a page with no findings': [REVIEW_LIST + '\nreply({"ok": True, "review": {"id": "r1"}, "next": None})', ['review-unreadable']],
    'a page that points back at itself': [REVIEW_LIST + '\nreply({"ok": True, "review": {"id": "r1"}, "findings": [], "next": 0})', ['review-unreadable']],
    'pages that never end': [REVIEW_LIST + '\nreply({"ok": True, "review": {"id": "r1"}, "findings": [], "next": msg.get("offset", 0) + 1})', ['review-unreadable']],
    'another contract version': ['reply({"ok": True}); ', ['host-error', 'protocol']]
  };
  for (const [name, [body, states]] of Object.entries(cases)) {
    const ctx = await launch(fakeHelper(body === 'reply({"ok": True}); ' ? 'd = json.dumps({"v": 9, "ok": True}).encode(); raw(struct.pack("<I", len(d)) + d)' : body));
    try {
      const reply = await loadFrom(ctx);
      calm(reply);
      assert.ok(states.includes(reply.state), name + ': ' + JSON.stringify(reply));
    } finally { await ctx.close(); }
  }
});

test('GitHub\'s page is intact whenever the helper is missing, crashes or sends half a reply', { skip }, async () => {
  const html = pageWithPendingComment();
  const none = await H.playwright.chromium.launch({ executablePath: String(process.env.PRR_CHROME), headless: true });
  try {   // the check itself holds on the page with no extension at all
    const page = await serve(await none.newContext(), URL_FILES, html);
    await page.goto(URL_FILES, { waitUntil: 'domcontentloaded' });
    assert.deepEqual(await intact(page, html), []);
  } finally { await none.close(); }
  for (const [name, helper] of [['missing', null], ['crash', fakeHelper('sys.exit(1)')], ['half a reply', fakeHelper('raw(b"\\x40\\x00\\x00\\x00{\\"v\\":1")')]]) {
    const ctx = await launch(helper);
    try {
      const page = await openPr(ctx);
      const s = await stateOf(page);
      // the page's own comments are enough for Copy prompt, on the comment and in the top bar; nothing that needs the helper is offered
      assert.match(s.s, /^decorated 1 of 1/, name + ' ' + JSON.stringify(s));
      assert.equal(await page.locator('.prr-block').count(), 1, name);
      assert.equal(await page.locator('.prr-label-ai').count(), 0, name + ': no AI review label');
      assert.deepEqual(await intact(page, html), [], name);
    } finally { await ctx.close(); }
  }
});

// ---- not a pull request: no work ----------------------------------------------------------------------------------------------------

test('on a page that is not a pull request nothing is asked of the helper, drawn or watched for', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(() => { (self as any).__prrSeen = 0; chrome.runtime.onMessage.addListener(() => { (self as any).__prrSeen++; return false; }); });
    const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'react-changes.html'), 'utf8');
    for (const url of ['https://github.com/acme/widgets', 'https://github.com/acme/widgets/issues/42', 'https://github.com/acme/widgets/pulls', 'https://github.com/acme/widgets/blob/main/a.ts',
      'https://github.com/acme/widgets/actions', 'https://github.com/settings/profile', 'https://github.com/']) {
      const page = await serve(ctx, url, html);
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.documentElement.dataset.prrVersion, null, { timeout: 15000 });
      await page.evaluate(() => { const d = document.createElement('div'); d.className = 'late-content'; document.body.appendChild(d); d.appendChild(document.createElement('table')); });
      await page.waitForTimeout(700);
      const s = await page.evaluate(() => ({ state: document.documentElement.dataset.prrState, ours: document.querySelectorAll('[class*="prr-"]').length,
        marks: Object.keys(document.documentElement.dataset).filter((k) => /^prr/.test(k) && !/^prr(Version|Build|Contract|Anchors|State)$/.test(k) && !/State$/.test(k)) }));
      assert.deepEqual(s, { state: 'idle', ours: 0, marks: [] }, url);
      await page.close();
    }
    assert.equal(await worker.evaluate(() => (self as any).__prrSeen), 0, 'no message reached the service worker');
  } finally { await ctx.close(); }
});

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

test('a page the scripts cannot read (GitHub changed its markup) shows one calm line and GitHub\'s page stays as it was', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const original = pageWithPendingComment();
    const variants = {
      'file paths renamed': (h: any) => h.split('data-tagsearch-path').join('data-path'),
      'diff table renamed': (h: any) => h.split('diff-table').join('diff-grid').split('js-file-content').join('js-file-body'),
      'comment bodies renamed': (h: any) => h.split('js-comment-body').join('js-comment-text').split('markdown-body').join('md'),
      'comment ids renamed': (h: any) => h.replace(/id="r5000001"/g, 'id="note-1"'),
      'the whole page emptied': (h: any) => h.replace(/<body[\s\S]*<\/body>/i, '<body><main>Nothing here</main></body>')
    };
    let offs = 0;
    for (const [name, change] of Object.entries(variants)) {
      const html = change(original);
      const page = await serve(ctx, URL_FILES, html);
      const errors: any[] = [];
      page.on('pageerror', (e: any) => errors.push(String(e)));
      await page.goto(URL_FILES, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1800);
      const s = await stateOf(page);
      assert.ok(['off', 'no-comments', 'no-match', 'message', 'loading', 'idle', 'actions-miss'].includes(s.s) || /^decorated/.test(s.s), name + ' ' + JSON.stringify(s));
      const notice = await page.evaluate(() => (document.querySelector('.prr-notice') || {}).textContent || '');
      assert.ok(!notice || /^(The extra actions are off|The PR has new commits)/.test(notice), name + ': ' + notice);
      if (s.s === 'off') {
        const report = new URL(await page.locator('.prr-notice a').getAttribute('href') as string).searchParams.get('details');
        assert.match(report, /^Better Code Review \S+, Chrome \d+, \w+\nChecks that failed: [\w, -]+$/, name);
        offs += 1;
      }
      assert.deepEqual(errors, [], name);
      if (!/emptied/.test(name)) assert.deepEqual(await intact(page, html), [], name);
      else assert.equal(await page.evaluate(() => document.body.textContent.includes('Nothing here')), true);
      await page.close();
    }
    assert.ok(offs > 0, 'one of these layouts shows the notice');
  } finally { await ctx.close(); }
});
