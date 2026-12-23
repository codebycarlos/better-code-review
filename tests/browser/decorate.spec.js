// Loads the extension in Playwright's Chromium against a saved Files changed page served as github.com. Nothing leaves the machine.
// Set PRR_PLAYWRIGHT, PRR_CHROME and PRR_SHOTS (a folder for screenshots); the spec skips with one line when Playwright or Chromium is missing.
'use strict';
const { test } = require('node:test');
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
const PAGE = fs.readFileSync(path.join(FIXTURES, 'files-changed-vite-18185.html'), 'utf8');
const TEMPLATE = fs.readFileSync(path.join(FIXTURES, 'pending-comment.html'), 'utf8');
const NEW_PAGE = fs.readFileSync(path.join(FIXTURES, 'new-review-page.html'), 'utf8');
const STUB_GH = path.join(FIXTURES, '..', 'stub-gh.py');
const HEAD = 'f91b5d1f83bb05592c8b974d5ddbff3f500dbaca';
const URL_OK = 'https://github.com/vitejs/vite/pull/18185/files';
const ASSET = 'packages/vite/src/node/plugins/asset.ts';
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const KEY = 'vitejs/vite#18185@f91b5d1f83bb';
const MARKER = (finding, review = KEY) => '<!-- pr-review:1 review=' + review + ' finding=' + finding + ' -->';

function loadPlaywright() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright();
const guess = pw ? pw.chromium.executablePath() : '';
const chromePath = String(process.env.PRR_CHROME ?? guess);
const noPlaywright = pw ? '' : 'Playwright is not installed (set PRR_PLAYWRIGHT to its folder)';
const noChrome = fs.existsSync(chromePath) ? '' : 'no Chromium found (set PRR_CHROME)';
const missing = noPlaywright ? noPlaywright : noChrome;
const skip = missing ? missing : false;
const skipShots = missing ? missing : (SHOTS ? false : 'set PRR_SHOTS to take screenshots');

function extensionId() {
  const key = Buffer.from(JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).key, 'base64');
  const hex = crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);
  return hex.replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
}

function reviewsFolder() {
  const dir = tmp.mk('prr-reviews-');
  fs.cpSync(path.join(FIXTURES, 'runs'), dir, { recursive: true });
  fs.utimesSync(path.join(dir, 'vite-18185-older', 'start.json'), 1.7e9, 1.7e9);
  fs.utimesSync(path.join(dir, 'vite-18185-review', 'start.json'), 1.8e9, 1.8e9);
  return dir;
}

// The helper's gh is always the stand-in in tests/fixtures/stub-gh.py, so a test never reaches GitHub. `pendingRows` are the
// viewer's pending comments it answers: [{id, node_id, finding}], each with the marker the extension wrote. A row with `review`
// carries the marker of that review's key. `null` is a gh that is signed out, so no marker can be read from GitHub.
function stubGh(given) {
  const pendingRows = given || [];
  const dir = tmp.mk('prr-gh-');
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'bin', 'gh'), '#!/bin/sh\nexec python3 ' + JSON.stringify(STUB_GH) + ' "$@"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'state', 'viewer'), given ? 'reviewer' : '');
  const reviews = pendingRows.length ? JSON.stringify({ id: 4242, node_id: 'PRR_mine', state: 'PENDING', submitted_at: null, html_url: '', user: 'reviewer' }) + '\n' : '';
  fs.writeFileSync(path.join(dir, 'state', 'reviews'), reviews);
  const rows = pendingRows.map((r) => JSON.stringify({ id: r.id, node_id: r.node_id, path: ASSET, line: 1, body: 'x\n\n' + MARKER(r.finding, r.review), user: 'reviewer' }) + '\n');
  fs.writeFileSync(path.join(dir, 'state', 'reviewcomments'), rows.join(''));
  return { PATH: path.join(dir, 'bin') + path.delimiter + process.env.PATH, STUB_GH_DIR: path.join(dir, 'state') };
}

// `saved` adds reviews to the folder the helper reads, before Chrome starts: a function given the folder.
async function launch(helper, colorScheme = 'light', pendingRows = [], saved = null) {
  const profile = tmp.mk('prr-profile-');
  const reviews = reviewsFolder();
  if (saved) saved(reviews);
  if (helper) {
    const hosts = path.join(profile, 'NativeMessagingHosts');
    fs.mkdirSync(hosts);
    fs.writeFileSync(path.join(hosts, 'com.ai_pr_review.helper.json'), JSON.stringify({
      name: 'com.ai_pr_review.helper', description: 'test', path: helper === 'real' ? HELPER : helper, type: 'stdio',
      allowed_origins: ['chrome-extension://' + extensionId() + '/']
    }));
  }
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme, viewport: { width: 1280, height: 900 },
    env: Object.assign({}, process.env, { REVIEW_RUNS_DIR: reviews }, stubGh(pendingRows)),
    args: ['--headless=new', '--disable-extensions-except=' + EXT, '--load-extension=' + EXT]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  return ctx;
}

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

function pending(spec) {
  const s = Object.assign({ id: 5000001, file: ASSET, line: 30, pending: true, body: true, text: '', raw: '' }, spec);
  const shown = s.body ? '<div class="comment-body markdown-body js-comment-body"><p>' + escape(s.text) + '</p></div>' : '<p>' + escape(s.text) + '</p>';
  const fill = { dom: 'r' + s.id, label: s.pending ? '<span class="Label Label--attention">Pending</span>' : '', body: shown, raw: escape(s.raw) };
  return { file: s.file, line: s.line, html: TEMPLATE.replace(/\{\{(\w+)\}\}/g, (_, k) => fill[k]) };
}

function withComments(html, comments) {
  let out = html;
  for (const c of comments) {
    const at = out.indexOf('id="diff-' + sha(c.file) + 'R' + c.line + '"');
    assert.ok(at > 0, 'the saved page has line ' + c.line + ' of ' + c.file);
    const end = out.indexOf('</tr>', at) + 5;
    out = out.slice(0, end) + c.html + out.slice(end);
  }
  return out;
}

async function open(ctx, url, comments = [], mutate = (h) => h, base = PAGE) {
  const page = await ctx.newPage();
  const html = mutate(base === PAGE ? withComments(PAGE, comments) : comments.reduce((h, c) => h.replace('<!--thread:' + c.slot + '-->', c.html), base));
  await page.route('https://github.com/**', (route) => route.request().url().split('?')[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
  if (SHOTS) await page.route(/githubassets\.com/, (route) => route.continue()); else await page.route(/githubassets\.com|avatars/, (route) => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /^(decorated|no-comments|no-match|off$|message$)/.test(document.documentElement.dataset.prrState), null, { timeout: 15000 });
  return page;
}
const ORIGIN = '.prr-label[data-prr-label="origin"]';
const state = (page) => page.evaluate(() => {
  const d = document.documentElement.dataset;
  const notice = document.querySelector('.prr-notice');
  return { s: d.prrState, d: d.prrDetail ?? '', v: d.prrVersion, review: d.prrReview ?? '', decorated: d.prrDecorated ?? '', selfcheck: d.prrSelfcheck ?? '',
    rows: Array.from(document.querySelectorAll('.prr-label[data-prr-label="origin"]')).map((r) => r.dataset.prrFinding), notice: notice ? notice.textContent : '',
    threads: document.querySelectorAll('.prr-thread, tr.prr-row, .prr-filelevel').length,
    under: document.querySelectorAll('.prr-under, .prr-row-actions, .prr-actions').length };
});
const settle = (page) => page.waitForTimeout(500);
const ROWS = ['rows', 'menus', 'pending'];
const rowsOf = (found) => { const mine = found.surfaces.filter((x) => ROWS.includes(x.surface)); return [mine.every((x) => x.ok), mine.filter((x) => x.status === 'ok').map((x) => x.surface), found.containers]; };
const surfaces = (s) => JSON.parse(s.selfcheck).surfaces.filter((x) => ROWS.includes(x.surface)).map((x) => [x.surface, x.ok, x.pending, x.labels ?? x.menus ?? x.anchored]);
const shoot = async (page, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const box = await page.locator('.prr-label').first().boundingBox();
  const top = await page.evaluate(() => window.scrollY);
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true, clip: { x: 0, y: Math.max(0, box.y + top - 200), width: 1280, height: 420 } });
};

const F1 = pending({ id: 5000001, line: 30, text: 'Check the result before using it.', raw: 'Check the result before using it.\n\n' + MARKER('f1') });

test('two labels sit in the header of GitHub\'s own pending comment, matched by the hidden marker, and nothing is drawn under it', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const page = await open(ctx, URL_OK, [F1]);
    const s = await state(page);
    const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
    assert.equal(s.s, 'decorated 1 of 1', JSON.stringify(s));
    assert.equal(s.d, 'classic page, 1 comment container');
    assert.equal(s.v, manifest.version, 'the version is stamped in the DOM');
    assert.equal(s.review, 'vite-18185-review');
    assert.deepEqual(s.rows, ['f1']);
    assert.equal(s.threads, 0, 'no thread of its own is drawn');
    assert.equal(s.under, 0, 'no row, no band and no panel under the comment');
    assert.equal(s.notice, '');
    const where = await page.evaluate(() => {
      const labels = Array.from(document.querySelectorAll('#r5000001 .prr-label'));
      return { labels: labels.map((n) => [n.textContent, n.dataset.prrLabel, n.dataset.prrFinding, n.tagName]), classes: labels.map((n) => n.className), title: labels[0].title,
        before: labels[0].previousElementSibling.textContent, header: !!labels[0].closest('.timeline-comment-header'), inText: !!labels[0].closest('.js-comment-body'),
        body: document.querySelector('#r5000001 .js-comment-body').textContent, afterBody: document.querySelector('#r5000001 .js-comment-body').nextElementSibling.className,
        textareaKept: document.querySelector('#r5000001 .js-comment-edit-form textarea').value.includes('pr-review:1') };
    });
    assert.deepEqual(where.labels, [['AI review', 'origin', 'f1', 'SPAN'], ['Should address', 'severity', 'f1', 'SPAN']]);
    for (const c of where.classes) { assert.match(c, /^Label /, 'GitHub\'s own label class'); assert.match(c, /Label--secondary/); assert.ok(!/Label--attention/.test(c), 'not the colour of Pending'); }
    assert.equal(where.title, 'Added by an AI review');
    assert.deepEqual([where.before, where.header, where.inText], ['Pending', true, false], 'straight after GitHub\'s Pending label, in the comment\'s header');
    assert.equal(where.body, 'Check the result before using it.', 'GitHub\'s comment is untouched');
    assert.ok(!/prr-/.test(where.afterBody), 'nothing of ours follows the comment\'s text');
    assert.ok(where.textareaKept, 'the marker stays in the edit box');
    await shoot(page, 'light');
  } finally { await ctx.close(); }
});

test('the severity label says the tier in words, a blocking finding in red, and a finding with no tier gets one label', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const two = pending({ id: 5000012, line: 4, text: 'Two.', raw: 'Two.\n\n' + MARKER('f2') });
    const four = pending({ id: 5000014, line: 31, text: 'Four.', raw: 'Four.\n\n' + MARKER('f4') });
    const page = await open(ctx, URL_OK, [two, F1, four]);
    const labels = await page.evaluate(() => Array.from(document.querySelectorAll('.prr-label')).map((n) => n.dataset.prrFinding + ' ' + n.textContent));
    assert.deepEqual(labels.sort(), ['f1 AI review', 'f1 Should address', 'f2 AI review', 'f2 Nitpick', 'f4 AI review', 'f4 Question']);
  } finally { await ctx.close(); }
});

test('without a marker the comment is found by file, line and opening words', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const plain = pending({ id: 5000002, line: 30, text: 'Check the result before using it.', raw: 'Check the result before using it.\n\nA `null` here would throw two lines down.' });
    const other = pending({ id: 5000003, line: 31, text: 'Something nobody flagged.', raw: 'Something nobody flagged.' });
    const page = await open(ctx, URL_OK, [plain, other]);
    const s = await state(page);
    assert.deepEqual(s.rows, ['f1']);
    assert.equal(JSON.parse(s.decorated).by.text, 1);
    assert.equal(await page.locator('#r5000003 .prr-label').count(), 0, 'a comment typed by hand gets no label');
    const renamed = await state(await open(ctx, URL_OK, [plain], (h) => h.split('data-tagsearch-path').join('data-path')));
    assert.deepEqual([renamed.s, renamed.rows], ['no-match', []], 'with no file to read the path from, a comment without a marker gets no label');
  } finally { await ctx.close(); }
});

test('only the reviewer\'s own pending comments get a label', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const submitted = pending({ id: 5000004, line: 30, pending: false, text: 'Posted', raw: 'Posted\n\n' + MARKER('f1') });
    const typed = pending({ id: 5000005, line: 31, text: 'Typed', raw: 'Typed\n\n' + MARKER('f99') });
    const page = await open(ctx, URL_OK, [submitted, typed]);
    const s = await state(page);
    assert.equal(s.s, 'no-match');
    assert.deepEqual(s.rows, [], 'a submitted comment, and a marker for a finding the review does not have');
  } finally { await ctx.close(); }
});

test('a second pass adds nothing, and GitHub redrawing a comment\'s header brings the labels back once', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const page = await open(ctx, URL_OK, [F1]);
    assert.deepEqual((await state(page)).rows, ['f1']);
    await page.evaluate(() => { document.body.appendChild(document.createElement('div')); document.dispatchEvent(new Event('turbo:load')); });
    await settle(page);
    assert.deepEqual((await state(page)).rows, ['f1']);
    assert.equal(await page.locator('.prr-label').count(), 2);
    await page.evaluate(() => {
      const old = document.querySelector('#r5000001 .timeline-comment-header');
      const next = old.cloneNode(true);
      next.querySelectorAll('.prr-label').forEach((n) => n.remove());
      old.replaceWith(next);
    });
    await settle(page);
    assert.deepEqual((await state(page)).rows, ['f1']);
    assert.equal(await page.locator('.prr-label').count(), 2);
    await page.evaluate(() => { document.querySelectorAll('.prr-label').forEach((n) => n.remove()); document.dispatchEvent(new Event('turbo:render')); });
    await settle(page);
    assert.equal(await page.locator('.prr-label').count(), 2);
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('.prr-label')).map((n) => n.textContent)), ['AI review', 'Should address']);
  } finally { await ctx.close(); }
});

test('a comment added later is decorated by the observer', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const page = await open(ctx, URL_OK, []);
    const quiet = await state(page);
    assert.deepEqual([quiet.s, quiet.rows, quiet.review, quiet.decorated], ['no-comments', [], '', '0'], 'with no pending comment the helper is not asked');
    const later = pending({ id: 5000009, line: 30, text: 'Check the result before using it.', raw: 'Check the result before using it.\n\n' + MARKER('f1') });
    await page.evaluate((html) => { document.querySelector('td[data-line-number="30"]').closest('tr').insertAdjacentHTML('afterend', html); }, later.html);
    await page.waitForSelector('.prr-label');
    assert.deepEqual((await state(page)).rows, ['f1']);
  } finally { await ctx.close(); }
});

test('the self-check turns the labels and the menu items off when a comment has no place for a panel', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const page = await open(ctx, URL_OK, [F1, pending({ id: 5000007, line: 31, body: false, text: 'drawn another way' })]);
    const s = await state(page);
    assert.equal(s.s, 'off');
    assert.equal(s.d, 'rows');
    assert.equal(s.notice, 'The extra actions are off on this page: GitHub changed its layout. Your comments are unaffected.');
    assert.deepEqual(s.rows, []);
    assert.equal(await page.locator('#r5000001 .js-comment-body').count(), 1, 'GitHub\'s comment is still there');
    assert.deepEqual(surfaces(s), [['rows', false, 2, 1], ['menus', true, 2, 2], ['pending', true, 2, 2]]);
    assert.deepEqual([JSON.parse(s.selfcheck).ok, JSON.parse(s.selfcheck).verified], [false, false]);
    await page.locator('#r5000001 summary').click();
    await settle(page);
    assert.equal(await page.locator('.prr-menu-item').count(), 0, 'GitHub\'s menu is as GitHub drew it');
  } finally { await ctx.close(); }
});

test('the self-check turns everything off when no pending comment has a three-dot menu', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const s = await state(await open(ctx, URL_OK, [F1], (h) => h.split('<details class="details-overlay').join('<div class="details-overlay').split('</details-menu>\n            </details>').join('</details-menu>\n            </div>')));
    assert.deepEqual([s.s, s.d, s.rows], ['off', 'menus', []]);
    assert.deepEqual(surfaces(s), [['rows', true, 1, 1], ['menus', false, 1, 0], ['pending', true, 1, 1]]);
  } finally { await ctx.close(); }
});

test('a review of another commit is marked older and still gets its labels', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const s = await state(await open(ctx, URL_OK, [F1], (h) => h.split(HEAD).join('1'.repeat(40))));
    assert.equal(s.s, 'decorated 1 of 1');
    assert.equal(s.notice, 'The PR has new commits since this review.');
    assert.deepEqual(s.rows, ['f1']);
  } finally { await ctx.close(); }
});

// ---- The newer page: the same comments in GitHub's newer markup (tests/fixtures/extension/new-review-page.html). ----
const URL_NEW = 'https://github.com/vitejs/vite/pull/18185/changes';

// One pending comment as the newer page draws it, cut down from tests/fixtures/react-pending-real.html: the same ids, attributes and nesting,
// class names with a hashed suffix. The label holds an icon beside the word, the text box holds the reactions, and there is no textarea.
function reactComment(spec) {
  const s = Object.assign({ slot: 'R30', id: 4991340514, node: 'PRRC_kwDOHgz-Xs8AAAABKYHP4g', thread: 3332230061, pending: true, hidden: true, text: 'Check the result before using it.' }, spec);
  const label = s.pending ? '<span class="CommentHeaderBadge__8Nb prc-Label-Label-x9" data-testid="pending-badge" data-variant="attention" aria-label="This review comment is pending" aria-describedby="_R_b' + s.id + '_"><svg aria-hidden="true" class="octicon octicon-dot-fill" width="16" height="16"><path></path></svg>Pending</span>' : '';
  return { slot: s.slot, html: `<div data-testid="review-thread">
  <div class="ReviewThreadContainer__SkW" data-limit-height="false"><div>
  <div id="r${s.id}" class="ReviewThreadContainer__9f3a2 anchorable__CYZ" data-first-thread-comment="true" data-marker-navigation-comment-thread-id="${s.thread}" data-marker-navigation-comment-id="${s.node}"${s.hidden ? ' aria-hidden="true"' : ''}>
    <div class="ReviewThreadInnerContainer__c41d7">
      <div data-testid="comment-header" class="ActivityHeaderContainer__k2">
        <a aria-label="@reviewer's profile" class="avatarLink__sq"><img alt="" width="24" height="24" class="activityAvatar__jA"></a>
        <div data-testid="comment-header-left-side-items"><a class="AuthorName__V4">reviewer</a> <span class="HeaderMutedText__fi">just now</span></div>
        <div data-testid="comment-header-right-side-items" class="ActionsContainer__m5"><div class="BadgesContainer__t6"><div class="BadgesGroupContainer__W9">${label}</div></div>
          <button data-component="IconButton" type="button" aria-label="Actions" aria-haspopup="true" aria-expanded="false" data-testid="comment-header-hamburger" id="_R_k${s.id}_" class="prc-Button-ButtonBase-x1 prc-Button-IconButton-y2"><svg aria-hidden="true" class="octicon octicon-kebab-horizontal" width="16" height="16"><path></path></svg></button></div>
      </div>
    </div>
    <div class="ReviewThreadWrapper__b27e0">
      <div class="BodyHTMLContainer__e8c15">
        <div><div class="markdown-body">${s.html || '<p>' + escape(s.text) + '</p>'}</div></div>
        <div class="d-flex"><div class="ReactionViewerContainer__a60b3"><div role="toolbar" aria-label="Reactions"></div></div></div>
      </div>
    </div>
  </div>
  </div>
  <div id="react-issue-comment-composer" data-marker-navigation-comment-thread-id="${s.thread}" data-marker-navigation-comment-id="${s.thread}-reply-comment" data-marker-navigation-thread-reply="true"><button type="button">Write a reply</button></div>
  </div>
</div>` };
}
const NEW_ID = 4991340514, NEW_NODE = 'PRRC_kwDOHgz-Xs8AAAABKYHP4g';
const openNew = (ctx, comments, mutate) => open(ctx, URL_NEW, comments, mutate, NEW_PAGE);
const placed = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.prr-label[data-prr-label="origin"]')).map((label) => ({
  finding: label.dataset.prrFinding, text: label.textContent, classes: label.className, variant: label.getAttribute('data-variant'), parent: label.parentElement.className,
  before: label.previousElementSibling ? label.previousElementSibling.getAttribute('data-testid') : '', next: label.nextElementSibling ? label.nextElementSibling.textContent : '',
  copied: ['id', 'data-testid', 'aria-label', 'aria-describedby'].filter((a) => label.hasAttribute(a)), icons: label.querySelectorAll('svg').length,
  insideText: !!label.closest('.markdown-body'), inContainer: !!label.closest('[id^="r"]'), under: label.closest('[id^="r"]').querySelectorAll('.prr-under, .prr-row-actions').length })));

test('new page: a comment is matched by GitHub\'s comment id although the marker is hidden, and its label is a copy of GitHub\'s own', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const page = await openNew(ctx, [reactComment({})]);
    const s = await state(page);
    assert.equal(s.s, 'decorated 1 of 1', JSON.stringify(s));
    assert.equal(s.d, 'react page, 1 comment container');
    assert.ok(!/unverified/.test(s.s + s.d));
    assert.deepEqual(JSON.parse(s.decorated).by, { id: 1 });
    const where = await placed(page);
    assert.equal(where.length, 1);
    assert.deepEqual([where[0].finding, where[0].text, where[0].next], ['f1', 'AI review', 'Should address']);
    assert.equal(where[0].classes, 'CommentHeaderBadge__8Nb prc-Label-Label-x9 prr-label', 'the classes of GitHub\'s Pending label, whatever their hashes are');
    assert.equal(where[0].variant, 'secondary', 'in the neutral colour, not the colour of Pending');
    assert.equal(where[0].before, 'pending-badge', 'straight after GitHub\'s label');
    assert.match(where[0].parent, /^BadgesGroupContainer__/);
    assert.deepEqual([where[0].copied, where[0].icons], [[], 0], 'nothing that names GitHub\'s own label is copied');
    assert.deepEqual([where[0].insideText, where[0].inContainer, where[0].under], [false, true, 0], 'never inside the text that gets redrawn, and nothing under the comment');
    assert.equal(await page.locator('.markdown-body').innerText(), 'Check the result before using it.', 'GitHub\'s comment is untouched');
    assert.equal(await page.locator('[data-testid="pending-badge"]').count(), 1, 'GitHub\'s label is still the only one with its test id');
    await shoot(page, 'react');
  } finally { await ctx.close(); }
});

test('new page: the node id matches when the database id is not the one saved', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: 777, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const page = await openNew(ctx, [reactComment({})]);
    const s = await state(page);
    assert.deepEqual([s.s, s.rows, JSON.parse(s.decorated).by], ['decorated 1 of 1', ['f1'], { id: 1 }]);
  } finally { await ctx.close(); }
});

test('new page: without GitHub\'s ids a comment is found by file (read from the hashed anchor), line and opening words', { skip }, async () => {
  const ctx = await launch('real');
  try {
    const a = reactComment({ slot: 'R4', id: 4991340601, node: 'PRRC_a', text: 'The four lines can be one import.' });
    const b = reactComment({ slot: 'L2', id: 4991340602, node: 'PRRC_b', text: 'The import on line 2 is still used by `resolve.ts`.' });
    const other = reactComment({ slot: 'R31', id: 4991340603, node: 'PRRC_c', text: 'Something nobody flagged.' });
    const s = await state(await openNew(ctx, [a, b, other]));
    assert.deepEqual([s.s, s.d], ['decorated 2 of 3', 'react page, 3 comment containers']);
    assert.deepEqual(s.rows.sort(), ['f2', 'f3']);
    assert.deepEqual(JSON.parse(s.decorated).by, { text: 2 });
  } finally { await ctx.close(); }
});

test('new page: only a comment with a Pending label gets ours, and the page says what it found', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const posted = await state(await openNew(ctx, [reactComment({ pending: false })]));
    assert.deepEqual([posted.s, posted.d, posted.rows, posted.decorated], ['no-comments', 'react page, 1 comment container', [], '0']);
    const found = JSON.parse(posted.selfcheck);
    assert.deepEqual([rowsOf(found), found.verified], [[true, [], 1], false], 'a pass with nothing to check is not a verified page, and the stamp says what the page showed');
    const none = await state(await openNew(ctx, []));
    assert.deepEqual([none.s, none.d, none.rows], ['no-comments', 'react page, 0 comment containers', []]);
    const stranger = await state(await openNew(ctx, [reactComment({ id: 123, node: 'PRRC_other', text: 'Written by hand.' })]));
    assert.deepEqual([stranger.s, stranger.d, stranger.rows], ['no-match', 'react page, 1 comment container', []]);
    const checked = JSON.parse(stranger.selfcheck);
    assert.deepEqual(rowsOf(checked), [true, ['rows', 'menus', 'pending'], 1], 'a pending comment with a place for a panel and a three-dot menu, under its Pending label, is what verifies the page');
  } finally { await ctx.close(); }
});

test('new page: a comment drawn late is decorated, and the labels come back once after a redraw', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const page = await openNew(ctx, []);
    assert.equal((await state(page)).s, 'no-comments');
    const late = reactComment({});
    await page.evaluate((html) => { document.querySelector('td[data-line-anchor][data-diff-line-key="b:30-l:29-r:30"]').insertAdjacentHTML('beforeend', html); }, late.html);
    await page.waitForSelector('.prr-label');
    assert.equal((await state(page)).s, 'decorated 1 of 1');
    await page.evaluate(() => document.querySelectorAll('.prr-label').forEach((n) => n.remove()));
    await page.waitForSelector('.prr-label');
    await settle(page);
    assert.equal(await page.locator('.prr-label').count(), 2);
    // React draws the header again: the badges group is a new node with GitHub's label only
    await page.evaluate(() => {
      const old = document.querySelector('[class*="BadgesGroupContainer__"]');
      const next = old.cloneNode(true);
      next.querySelectorAll('.prr-label').forEach((n) => n.remove());
      old.replaceWith(next);
    });
    await settle(page);
    const where = await placed(page);
    assert.equal(where.length, 1);
    assert.equal(where[0].before, 'pending-badge');
    await page.evaluate(() => {
      const box = document.querySelector('[id^="r"]');
      const next = box.cloneNode(true);
      next.querySelectorAll('.prr-label').forEach((r) => r.remove());
      next.setAttribute('aria-hidden', 'true');
      box.replaceWith(next);
    });
    await settle(page);
    const s = await state(page);
    assert.deepEqual([s.s, s.rows], ['decorated 1 of 1', ['f1']]);
    assert.equal(await page.locator('.prr-label').count(), 2);
  } finally { await ctx.close(); }
});

// ---- The real markup: tests/fixtures/react-pending-real.html, three pending comments as a live React page nests them. ----
const REAL_PAGE = fs.readFileSync(path.join(__dirname, 'fixtures', 'react-pending-real.html'), 'utf8');
const openReal = (ctx, mutate) => open(ctx, URL_NEW, [], mutate, REAL_PAGE);
// Where each label sits against GitHub's own label and the three dots of the same header.
const measured = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.prr-label[data-prr-label="origin"]')).map((label) => {
  const comment = label.closest('[id^="r"]'), badge = comment.querySelector('[data-testid="pending-badge"]'), kebab = comment.querySelector('[data-testid="comment-header-hamburger"]');
  const box = (n) => n.getBoundingClientRect();
  return { finding: label.dataset.prrFinding, comment: comment.id, afterBadge: label.previousElementSibling === badge, inHeader: !!label.closest('[data-testid="comment-header"]'),
    rightOfBadge: box(label).left >= box(badge).right - 1, beforeDots: !!(label.compareDocumentPosition(kebab) & Node.DOCUMENT_POSITION_FOLLOWING), visible: box(label).width > 0,
    under: comment.querySelectorAll('.prr-under, .prr-row-actions').length, last: comment.lastElementChild.className };
}));

test('real React markup: the label with its icon is read, the reply boxes are not comments, and our labels sit between Pending and the three dots', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const page = await openReal(ctx);
    const s = await state(page);
    assert.equal(s.s, 'decorated 2 of 3', JSON.stringify(s));
    assert.equal(s.d, 'react page, 3 comment containers', 'the three "Write a reply" boxes are not counted');
    assert.deepEqual(s.rows.sort(), ['f1', 'f2']);
    const facts = await page.evaluate(() => ({ textareas: document.querySelectorAll('textarea').length, replyBoxes: document.querySelectorAll('[data-marker-navigation-thread-reply]').length,
      oursInReplyBoxes: document.querySelectorAll('[data-marker-navigation-thread-reply] [class*="prr-"]').length,
      labels: Array.from(document.querySelectorAll('[data-testid="pending-badge"]')).map((n) => n.children.length + ' ' + n.textContent) }));
    assert.deepEqual(facts, { textareas: 0, replyBoxes: 3, oursInReplyBoxes: 0, labels: ['1 Pending', '1 Pending', '1 Pending'] }, 'GitHub\'s own markup is as it was');
    assert.deepEqual(JSON.parse(s.decorated).by, { id: 1, text: 1 }, 'no marker is on the page: one by GitHub\'s id, one by file, line and opening words');
    assert.deepEqual(surfaces(s), [['rows', true, 3, 3], ['menus', true, 3, 3], ['pending', true, 3, 3]]);
    const where = (await measured(page)).sort((a, b) => a.finding.localeCompare(b.finding));
    assert.deepEqual(where.map((w) => [w.finding, w.comment]), [['f1', 'r4991340514'], ['f2', 'r4991340601']]);
    for (const w of where) {
      assert.deepEqual([w.afterBadge, w.inHeader, w.rightOfBadge, w.beforeDots, w.visible, w.under], [true, true, true, true, true, 0], JSON.stringify(w));
      assert.match(w.last, /^ReviewThreadWrapper__/, 'the comment still ends with GitHub\'s own block: nothing is added under it');
    }
    await shoot(page, 'react-real');
  } finally { await ctx.close(); }
});

// A fourth pending comment, typed by hand: a copy of the third thread with ids and text of its own, in the same cell.
const MANUAL_ID = 'r4991340777';
function withManualComment(html) {
  const start = html.indexOf('<div class="mt-1 border rounded-2 color-border-default color-shadow-small mb-1" data-first-marker="true" data-marker-id="3332230063"');
  const cell = html.indexOf('</td>', start);
  const end = html.lastIndexOf('</div>', html.lastIndexOf('</div>', cell) - 1);
  assert.ok(start > 0, 'the fixture holds the third thread');
  assert.ok(end > start, 'the third thread ends before its cell does');
  const copy = html.slice(start, end).replaceAll('4991340603', MANUAL_ID.slice(1)).replaceAll('3332230063', '3332230077').replaceAll('PRRC_c', 'PRRC_manual')
    .replaceAll('_R_t3', '_R_t4').replace('Something nobody flagged.', 'Rename this, please.');
  assert.ok(copy.includes('id="' + MANUAL_ID + '"'), 'the copy has an id of its own');
  return html.slice(0, end) + copy + html.slice(end);
}

test('real React markup: "AI review" follows Pending on each comment matched to a finding, and no comment typed by hand has it', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const page = await openReal(ctx, withManualComment);
    const s = await state(page);
    assert.deepEqual([s.s, s.d], ['decorated 2 of 4', 'react page, 4 comment containers'], JSON.stringify(s));
    const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.prr-label[data-prr-label="origin"]')).map((first) => {
      const comment = first.closest('[id^="r"]'), badge = comment.querySelector('[data-testid="pending-badge"]');
      return { comment: comment.id, finding: first.dataset.prrFinding, text: first.textContent, title: first.title, size: first.getAttribute('data-size'), component: first.getAttribute('data-component'),
        variant: first.getAttribute('data-variant'), sameClasses: first.className === badge.className + ' prr-label', hidden: first.getAttribute('aria-hidden'), named: first.hasAttribute('aria-label') || first.hasAttribute('aria-describedby'),
        next: first.nextElementSibling.dataset.prrLabel, nextText: first.nextElementSibling.textContent, count: comment.querySelectorAll('.prr-label[data-prr-label="origin"]').length, visible: first.getBoundingClientRect().width > 0 };
    }));
    assert.deepEqual(rows.map((r) => [r.comment, r.finding, r.nextText]).sort(), [['r4991340514', 'f1', 'Should address'], ['r4991340601', 'f2', 'Nitpick']]);
    for (const r of rows) {
      assert.deepEqual([r.text, r.title, r.size, r.component, r.variant, r.sameClasses], ['AI review', 'Added by an AI review', 'small', 'Label', 'secondary', true], r.comment);
      assert.deepEqual([r.hidden, r.named], [null, false], 'the label is read out as its own words, never as "This review comment is pending"');
      assert.deepEqual([r.next, r.count, r.visible], ['severity', 1, true], 'one label, before the severity label: ' + JSON.stringify(r));
    }
    const manual = await page.evaluate((ids) => ids.map((id) => {
      const comment = document.getElementById(id);
      return { id, pending: !!comment.querySelector('[data-testid="pending-badge"]'), ours: comment.querySelectorAll('[class*="prr-"]').length };
    }), ['r4991340603', MANUAL_ID]);
    assert.deepEqual(manual, [{ id: 'r4991340603', pending: true, ours: 0 }, { id: MANUAL_ID, pending: true, ours: 0 }], 'a pending comment typed by hand gets nothing');
    assert.equal(await page.locator(ORIGIN).count(), 2);
    await shoot(page, 'react-real-origin');
  } finally { await ctx.close(); }
});

test('real React markup: a comment being edited keeps its labels, and its marker is read from the edit box', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const page = await openReal(ctx);
    assert.equal((await state(page)).s, 'decorated 2 of 3');
    // What GitHub draws when Edit is chosen: the text box is gone and the same wrapper holds the editor with the raw text.
    await page.evaluate((raw) => {
      const wrapper = document.querySelector('#r4991340601 > [class*="ReviewThreadWrapper__"]');
      wrapper.innerHTML = '<div class="flex-1 min-width-0 pr-2 pt-1 pb-2 pl-2"><div class="commentBoxContainer__ENsp3V"><fieldset class="fieldSet__Iyv63E"><div class="container__l8D3Du">' +
        '<div class="writeWrapper__4K2MB1"><div class="inputWrapper__Y2hEnV"><div class="container__YpJHmd"><span class="textArea__nu8suQ prc-components-TextInputBaseWrapper-wY-n0">' +
        '<textarea class="prc-Textarea-TextArea-snlco" aria-label="Markdown value" placeholder="Leave a comment" rows="5"></textarea></span></div></div></div>' +
        '<button type="button">Cancel</button><button type="button">Update</button></div></fieldset></div></div>';
      wrapper.querySelector('textarea').value = raw;
    }, 'The four lines can be one import, said another way.\n\n' + MARKER('f2'));
    await settle(page);
    const s = await state(page);
    assert.deepEqual([s.s, s.d, s.notice], ['decorated 2 of 3', 'react page, 3 comment containers', ''], 'editing a comment does not switch the extension off');
    assert.deepEqual(JSON.parse(s.decorated).by, { id: 1, marker: 1 });
    assert.equal(await page.locator('#r4991340601 ' + ORIGIN).count(), 1);
    assert.equal(await page.locator('#r4991340601 textarea').count(), 1, 'the only text box is GitHub\'s');
  } finally { await ctx.close(); }
});

test('real React markup: the word Pending in a comment\'s text or beside other words is not the label', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    const badge = /<span class="CommentHeaderBadge__[^>]*>.*?<\/span>/g;
    let seen = 0;
    // The second thread in the file (f1's) keeps its label. The first has the word beside others, the third has it only in its text.
    const page = await openReal(ctx, (h) => h.replace(badge, (m) => { seen++; return seen === 2 ? m : (seen === 1 ? '<span class="prc-Label-Label-qG-Zu">Pending <b>your reply</b></span>' : ''); })
      .replace('<p aria-hidden="true">Something nobody flagged.</p>', '<p><strong>Pending</strong></p><p>Something nobody flagged.</p>'));
    const s = await state(page);
    assert.equal(seen, 3);
    assert.deepEqual([s.s, s.d, s.rows], ['decorated 1 of 1', 'react page, 3 comment containers', ['f1']]);
  } finally { await ctx.close(); }
});

test('real React markup: Pending labels that no comment was read around switch the extension off, and the page says so', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'f1' }]);
  try {
    // GitHub renames what marks a comment: the labels are still drawn, and nothing is found around them.
    const renamed = (h) => h.replace(/ id="r(\d+)"/g, ' id="comment-$1"').replace(/data-marker-navigation-comment-id=/g, 'data-comment-node=');
    const s = await state(await openReal(ctx, renamed));
    assert.deepEqual([s.s, s.d, s.rows], ['off', 'pending', []]);
    assert.equal(s.notice, 'The extra actions are off on this page: GitHub changed its layout. Your comments are unaffected.');
    assert.deepEqual(surfaces(s), [['rows', true, 0, 0], ['menus', true, 0, 0], ['pending', false, 0, 3]]);
  } finally { await ctx.close(); }
});

test('one line for each thing that can be missing, and nothing added', { skip }, async () => {
  const noReview = await launch('real');
  try {
    const s = await state(await open(noReview, 'https://github.com/vitejs/vite/pull/99/files', [F1]));
    assert.deepEqual([s.s, s.d.split(':')[0], s.rows], ['message', 'no-review', []]);
  } finally { await noReview.close(); }
  const missingHelper = await launch(null);
  try {
    const s = await state(await open(missingHelper, URL_OK, [F1]));
    assert.deepEqual([s.s, s.d.split(':')[0], s.rows], ['message', 'host-missing', []]);
  } finally { await missingHelper.close(); }
  const crash = path.join(os.tmpdir(), 'prr-crash-' + process.pid + '.sh');
  fs.writeFileSync(crash, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const crashing = await launch(crash);
  try {
    const s = await state(await open(crashing, URL_OK, [F1]));
    assert.deepEqual([s.s, s.d.split(':')[0], s.rows], ['message', 'host-error', []]);
  } finally { await crashing.close(); fs.rmSync(crash, { force: true }); }
});

test('dark theme', { skip: skipShots }, async () => {
  const ctx = await launch('real', 'dark');
  try {
    const page = await open(ctx, URL_OK, [F1]);
    assert.equal((await state(page)).s, 'decorated 1 of 1');
    await shoot(page, 'dark');
  } finally { await ctx.close(); }
});

// ---- Earlier reviews. Synthetic data that mirrors a real report: ten pending comments that an earlier review of the pull request
// added. The page shows a newer review with another key. Before 0.61.0 the page stamped matched 0 and labelled 0. ----
const EARLIER = 'vite-18185-earlier';
const EARLIER_KEY = 'vitejs/vite#18185@1111aaaa2222';
const EARLIER_HEAD = '1111aaaa2222' + '0'.repeat(28);
const EARLIER_LINES = [1, 2, 3, 4, 24, 25, 26, 27, 28, 29];
const earlierText = (n) => 'Earlier comment ' + n + ', about line ' + EARLIER_LINES[n - 1] + '.';
function saveEarlier(dir) {
  const folder = path.join(dir, EARLIER);
  fs.mkdirSync(folder);
  const findings = EARLIER_LINES.map((line, i) => ({ id: 'e' + (i + 1), rank: i + 1, path: ASSET, line, tier: 'fix', headline: 'Earlier finding ' + (i + 1), reason: 'Earlier reason ' + (i + 1) + '.' }));
  const comments = EARLIER_LINES.map((line, i) => ({ finding: 'e' + (i + 1), path: ASSET, line, side: 'RIGHT', body: earlierText(i + 1) }));
  const meta = { owner: 'vitejs', repo: 'vite', pr: 18185, title: 'refactor: replace `parse` with `splitFileAndPostfix`', head_sha: EARLIER_HEAD };
  fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify({ review_key: EARLIER_KEY, meta, verdict: { decision: 'Comment', counts: {} }, findings, comments }));
  fs.writeFileSync(path.join(folder, 'start.json'), JSON.stringify({ repo: 'vitejs/vite', pr: '18185', mode: 'background' }));
  fs.utimesSync(path.join(folder, 'start.json'), 1.75e9, 1.75e9);
}
const labelsOf = (page, id) => page.evaluate((dom) => Array.from(document.querySelectorAll('#' + dom + ' .prr-label')).map((n) => [n.textContent, n.dataset.prrLabel, n.dataset.prrFinding, n.title]), 'r' + id);
const OLDER_TITLE = 'Added by an earlier review of this pull request, ' + EARLIER + ', saved on 15 Jun 2025. It read commit 1111aaa, and the review shown on this page read f91b5d1.';

test('ten pending comments that an earlier review added keep their labels and say Older review, and the review shown is unchanged', { skip }, async () => {
  const ctx = await launch('real', 'light', [], saveEarlier);
  try {
    const earlier = EARLIER_LINES.map((line, i) => pending({ id: 6000001 + i, line, text: earlierText(i + 1), raw: earlierText(i + 1) + '\n\n' + MARKER('e' + (i + 1), EARLIER_KEY) }));
    const unknown = pending({ id: 6000099, line: 31, text: earlierText(1), raw: earlierText(1) + '\n\n' + MARKER('e1', 'vitejs/vite#18185@ffffffffffff') });
    const page = await open(ctx, URL_OK, earlier.concat([F1, unknown]));
    const s = await state(page);
    assert.deepEqual([s.s, s.review, s.notice], ['decorated 11 of 12', 'vite-18185-review', ''], JSON.stringify(s));
    const stamp = JSON.parse(s.decorated);
    assert.deepEqual([stamp.pending, stamp.anchored, stamp.matched, stamp.labelled, stamp.older, stamp.findings, stamp.by], [12, 12, 11, 11, 10, 11, { marker: 11 }]);
    for (let i = 0; i < 10; i++) {
      assert.deepEqual(await labelsOf(page, 6000001 + i), [['AI review', 'origin', 'e' + (i + 1), 'Added by an AI review'], ['Should address', 'severity', 'e' + (i + 1), ''],
        ['Older review', 'older', 'e' + (i + 1), OLDER_TITLE]], 'comment ' + (i + 1));
    }
    assert.deepEqual(await labelsOf(page, 5000001), [['AI review', 'origin', 'f1', 'Added by an AI review'], ['Should address', 'severity', 'f1', '']], 'a comment of the review shown is as before');
    assert.deepEqual(await labelsOf(page, 6000099), [], 'a marker that names a review nobody saved matches nothing, and its text is not tried');
    assert.match(await page.locator('#r6000001 .prr-label[data-prr-label="older"]').getAttribute('class'), /Label--secondary/);
    assert.deepEqual(rowsOf(JSON.parse(s.selfcheck)), [true, ROWS, 12], 'the self-check of each surface still passes');
    // A second pass and a redraw: the three labels stay, and come back once.
    await page.evaluate(() => { document.body.appendChild(document.createElement('div')); document.dispatchEvent(new Event('turbo:load')); });
    await settle(page);
    assert.equal(await page.locator('.prr-label').count(), 32);
    await page.evaluate(() => { document.querySelectorAll('#r6000001 .prr-label').forEach((n) => n.remove()); document.dispatchEvent(new Event('turbo:render')); });
    await settle(page);
    assert.deepEqual((await labelsOf(page, 6000001)).map((l) => l[0]), ['AI review', 'Should address', 'Older review']);
    assert.equal(await page.locator('.prr-label').count(), 32);
    await shoot(page, 'older-review');
  } finally { await ctx.close(); }
});

async function inContentWorld(page, expression) {
  const cdp = await page.context().newCDPSession(page);
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context));
  await cdp.send('Runtime.enable');
  const world = worlds.find((c) => String(c.origin).startsWith('chrome-extension://'));
  assert.ok(world, 'the content scripts have a world on the page');
  const got = await cdp.send('Runtime.evaluate', { expression, contextId: world.id, awaitPromise: true, returnByValue: true });
  await cdp.detach();
  return got.result.value;
}

test('an earlier review made at the same commit says so without naming two commits', { skip }, async () => {
  const sameHead = (dir) => {
    saveEarlier(dir);
    const file = path.join(dir, EARLIER, 'report.json');
    const report = JSON.parse(fs.readFileSync(file, 'utf8'));
    report.meta.head_sha = HEAD;
    fs.writeFileSync(file, JSON.stringify(report));
  };
  const ctx = await launch('real', 'light', [], sameHead);
  try {
    const page = await open(ctx, URL_OK, [pending({ id: 6000001, line: 1, text: earlierText(1), raw: earlierText(1) + '\n\n' + MARKER('e1', EARLIER_KEY) })]);
    assert.equal((await state(page)).review, 'vite-18185-review', 'the fuller review of the commit is still the one shown');
    assert.deepEqual((await labelsOf(page, 6000001)).map((l) => [l[0], l[3]])[2], ['Older review', 'Added by an earlier review of this pull request, ' + EARLIER + ', saved on 15 Jun 2025.']);
  } finally { await ctx.close(); }
});

test('new page: a comment whose hidden marker names an earlier review is matched by GitHub\'s id to that review', { skip }, async () => {
  const ctx = await launch('real', 'light', [{ id: NEW_ID, node_id: NEW_NODE, finding: 'e7', review: EARLIER_KEY }], saveEarlier);
  try {
    const page = await openNew(ctx, [reactComment({ text: 'Words edited since, so only the id can match.' })]);
    const s = await state(page);
    assert.deepEqual([s.s, s.d, s.review], ['decorated 1 of 1', 'react page, 1 comment container', 'vite-18185-review'], JSON.stringify(s));
    const stamp = JSON.parse(s.decorated);
    assert.deepEqual([stamp.by, stamp.older, stamp.labelled], [{ id: 1 }, 1, 1]);
    const labels = await page.evaluate(() => Array.from(document.querySelectorAll('.prr-label')).map((n) => [n.textContent, n.dataset.prrLabel, n.dataset.prrFinding, n.getAttribute('data-variant'), n.title]));
    assert.deepEqual(labels, [['AI review', 'origin', 'e7', 'secondary', 'Added by an AI review'], ['Should address', 'severity', 'e7', 'secondary', ''], ['Older review', 'older', 'e7', 'secondary', OLDER_TITLE]]);
    assert.equal(await page.locator('[data-testid="pending-badge"]').count(), 1, 'GitHub\'s label is still the only one with its test id');
  } finally { await ctx.close(); }
});

test('new page: with gh signed out and the markers hidden, file, line and opening words are tried against the earlier reviews too', { skip }, async () => {
  const ctx = await launch('real', 'light', null, saveEarlier);
  try {
    const old = reactComment({ slot: 'R4', id: 4991340601, node: 'PRRC_a', text: earlierText(4) });
    const shown = reactComment({ slot: 'R30', id: 4991340602, node: 'PRRC_b', html: '<p>Check the result before using it.</p><p>A <code>null</code> here would throw two lines down.</p>' });
    const typed = reactComment({ slot: 'R31', id: 4991340603, node: 'PRRC_c', text: 'Something nobody flagged.' });
    const page = await openNew(ctx, [old, shown, typed]);
    const s = await state(page);
    assert.deepEqual([s.s, s.review], ['decorated 2 of 3', 'vite-18185-review'], JSON.stringify(s));
    const stamp = JSON.parse(s.decorated);
    assert.deepEqual([stamp.by, stamp.older], [{ text: 2 }, 1]);
    const texts = (id) => page.evaluate((dom) => Array.from(document.querySelectorAll('#' + dom + ' .prr-label')).map((n) => n.textContent + ' ' + n.dataset.prrFinding), 'r' + id);
    assert.deepEqual(await texts(4991340601), ['AI review e4', 'Should address e4', 'Older review e4']);
    assert.deepEqual(await texts(4991340602), ['AI review f1', 'Should address f1'], 'the review shown is tried first');
    assert.deepEqual(await texts(4991340603), []);
  } finally { await ctx.close(); }
});
