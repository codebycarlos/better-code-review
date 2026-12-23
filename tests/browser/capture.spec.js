// The capture tool, the canary and the live check, tested without the live page: what the sanitiser removes and keeps,
// that every capture is as the tool wrote it, and that the live rules fail on a page doctored to break them.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness');
const capture = require('./capture.js');
const canary = require('./canary.js');
const live = require('./live-check.js');
const cli = require('./capture-cli.js');
const index = require('./fixture-index.js');

const read = (file) => fs.readFileSync(path.join(index.FIXTURES, file), 'utf8');
const outlineOf = (file) => JSON.parse(read(file.replace(/\.html$/, '.outline.json')));
const HEX = 'c0ffee1234567890c0ffee1234567890c0ffee12';
const DIRTY = [
  ['email', 'mailto jane.doe@example.com'],
  ['github token', 'ghp_' + 'a1B2'.repeat(9)],
  ['jwt', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0'],
  ['long token', 'value="' + 'Ab3d'.repeat(10) + '"'],
  ['absolute url', 'https' + '://example.test/page'],
  ['asset or avatar host', 'avatars.githubusercontent.test/u/1'],
  ['query string', '/owner/repo/pull/1/changes?w=1'],
  ['script element', '<script>let a</script>'],
  ['inline handler', '<a onclick="go()">'],
  ['javascript url', 'href="javascript:void 0"'],
  ['nonce', '<div nonce="abc">'],
  ['style attribute', '<div style="color: red">'],
  ['commit sha', '/owner/repo/commit/' + HEX]
];
const CLEAN = ['<a href="/owner/repo/pull/1/changes#r5000000001">src/file-2.ts</a>', 'class="ReviewThreadContainer__H selected" id="_r_1e_"',
  '/owner/repo/commit/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa00000001', 'data-line-anchor="diff-' + 'ab'.repeat(32) + 'R37"'];

test('the leak table has a pattern for every kind of private text, and each pattern finds its sample', () => {
  assert.deepEqual(capture.LEAKS.map(([name]) => name), DIRTY.map(([name]) => name), 'a pattern with no sample here, or a sample with no pattern');
  DIRTY.forEach(([name, sample]) => assert.ok(capture.scan(sample, []).some((hit) => hit.startsWith(name + ':')), name + ' not found in its sample'));
  CLEAN.forEach((sample) => assert.deepEqual(capture.scan(sample, []), [], sample));
  assert.equal(capture.scan('a line about Octo-Real-Login', ['octo-real-login']).length, 1, 'a withheld word is found in any case');
});

test('every capture is as the tool wrote it, with an outline beside it', async () => {
  for (const row of index.captures()) {
    assert.deepEqual(await capture.verify(read(row.file), []), [], row.file);
    const saved = outlineOf(row.file);
    const meta = capture.parse(read(row.file)).meta;
    assert.deepEqual([saved.route, saved.state], [meta.route, meta.state], row.file + ': the outline names another page');
    assert.deepEqual(capture.scan(JSON.stringify(saved), []).concat(cli.pathIds(saved)), [], row.file + ': the outline holds private text');
  }
  const leaky = { landmarks: { 'file-tree': { up: [], tree: ['li role:treeitem #apps/real/folder .item'] } } };
  assert.match(await cli.saveCapture({ name: 'capture-react-comment-menu', html: read('capture-react-comment-menu.html'), outline: leaky }), /the outline holds an id that is a path/);
  assert.equal(canary.idForm('apps/real/folder'), 'PATH');
});

test('an edited capture is refused', async () => {
  const text = read('capture-react-comment-menu.html');
  assert.match((await capture.verify(text.replace('Pending', 'Pending '), [])).join(' '), /checksum differs/);
  assert.match((await capture.verify(text.replace('Pending', 'jane.doe@example.com'), [])).join(' '), /email/);
  assert.match((await capture.verify(text.split('\n').slice(2).join('\n'), [])).join(' '), /no capture header/);
  assert.match(await cli.saveCapture({ name: 'capture-other-name', html: text, outline: {} }), /^refused capture-other-name: the header does not name/);
  assert.match(await cli.saveCapture({ name: '../escape', html: text, outline: {} }), /^refused .*not a capture name/);
});

const day = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
test('INDEX.md lists every fixture, and a capture row says what the capture header says', () => {
  const files = fs.readdirSync(index.FIXTURES).filter((f) => f !== 'INDEX.md').filter((f) => !f.endsWith('.outline.json')).sort();
  assert.deepEqual(index.rows().map((row) => row.file).sort(), files);
  index.rows().forEach((row) => assert.match(row.kind, /^(capture|reduced|synthetic)$/, row.file));
  const tooled = files.filter((f) => capture.parse(read(f)) !== null);
  assert.deepEqual(index.captures().map((row) => row.file).sort(), tooled, 'a capture row needs a file the tool wrote, and such a file needs a capture row');
  index.captures().forEach((row) => {
    const meta = capture.parse(read(row.file)).meta;
    assert.deepEqual([row.captured, row.url, row.layout], [day(meta.captured), meta.route, meta.layout], row.file);
  });
});

test('the address the server sends a tab to is a pull request page and nothing else', () => {
  ['acme/widgets/pull/42', 'acme/widgets/pull/42/changes', 'acme/widgets/pull/42/checks'].forEach((p) => assert.match(p, cli.PULL));
  ['acme/widgets/settings', 'acme/widgets/pull/42/changes?w=1', 'acme/widgets/pull/42/../../settings', 'login'].forEach((p) => assert.doesNotMatch(p, cli.PULL));
  assert.equal(canary.routeOf('/acme/widgets/pull/42/changes'), '/owner/repo/pull/1/changes');
});

const surface = (comments, pending, rows) => ({ comments, pending, rows, repeats: 0 });
const facts = (change) => ({
  tab: 'files', layout: 'react', build: '0.57.2 abc', state: 'decorated 2 of 2', detail: '', selfcheck: { ok: true }, decorated: { findings: 2, matched: 2 },
  counts: { ownNodes: 6, inChecksList: 0, strays: 0, submitHelp: 0, submitHelpOutside: 0, dialogsOpen: 0, menusOpen: 0 },
  surfaces: { diff: surface(2, 2, 2), panel: surface(0, 0, 0), conversation: surface(0, 0, 0) }, stamps: {}, panelOpen: false, ...change
});
const failing = (change) => live.rulesFor(facts(change)).filter((rule) => !rule.ok).map((rule) => rule.rule);
const counts = (change) => ({ counts: { ...facts({}).counts, ...change } });

test('the live rules pass a healthy page and name what a broken page breaks', () => {
  assert.deepEqual(failing({}), []);
  assert.deepEqual(failing({ build: null }), ['the page names its build']);
  assert.deepEqual(failing({ surfaces: { ...facts({}).surfaces, diff: surface(2, 2, 1) } }), ['rows equal pending comments: diff']);
  assert.deepEqual(failing({ surfaces: { ...facts({}).surfaces, panel: { ...surface(2, 2, 2), repeats: 1 } } }), ['one row for a comment: panel']);
  assert.deepEqual(failing({ decorated: null }), ['unmatched findings are counted']);
  assert.deepEqual(failing(counts({ strays: 1 })), ['no row away from its comment']);
  assert.deepEqual(failing(counts({ submitHelp: 1, submitHelpOutside: 1 })), ['no submit help outside the Submit dialog']);
  assert.deepEqual(failing({ selfcheck: { ok: false } }), ['the self-check reads ok']);
  assert.deepEqual(failing({ tab: 'checks' }), ['the Checks list holds the review entry']);
  assert.deepEqual(failing({ layout: 'preview' }), ['nothing drawn on the preview layout']);
  assert.deepEqual(failing({ layout: 'preview', ...counts({ ownNodes: 0 }) }), []);
  assert.deepEqual(failing({ state: 'off', detail: 'switched off in the popup' }), ['nothing drawn when switched off']);
  const unmatched = live.rulesFor(facts({ decorated: { findings: 5, matched: 2 } })).find((rule) => rule.rule === 'unmatched findings are counted');
  assert.match(unmatched.detail, /^3 unmatched/);
});

test('coming back to a page is compared with the last time the tab showed it', () => {
  const on = (tab, ownNodes) => facts({ tab, ...counts({ ownNodes }) });
  assert.equal(live.roundTrip([on('files', 6)]), null);
  assert.equal(live.roundTrip([on('files', 6), on('files', 9)]), null, 'two reads of one view are not a round trip');
  assert.equal(live.roundTrip([on('files', 6), on('checks', 2), on('files', 6)]).ok, true);
  assert.equal(live.roundTrip([on('files', 6), on('checks', 2), on('files', 12)]).ok, false);
});

const SECRETS = ['octo-real-login', 'jane.doe', 'githubusercontent', 'Qx7Lm2Zp9', 'Secret plan', 'raw secret body', 'stolen()', 'n0nce-value', 'w=1', 'acme', 'widgets',
  '987654321', 'color: red', 'window.leak'];
const KEPT = ['<nav aria-label="Pull request navigation"', 'data-testid="pending-badge"', 'aria-haspopup="true"', 'data-testid="comment-header-hamburger"',
  'name="comment[body]"', 'ReviewThreadContainer__H', 'class="markdown-body"', '>Pending<', 'role="menu"', 'href="/owner/repo/pull/1/commits"', '<textarea'];
const DIRTY_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="user-login" content="octo-real-login">
<script nonce="n0nce-value">window.leak = 1;</script></head><body>
<nav aria-label="Pull request navigation"><a href="/acme/widgets/pull/42">Conversation</a><a href="/acme/widgets/pull/42/commits">Commits</a>
<a href="/acme/widgets/pull/42/changes?w=1">Files changed</a></nav>
<table><tbody><tr><td data-diff-cell="text"><div data-testid="review-thread">
<div id="r987654321" data-marker-navigation-comment-id="PRRC_kwDOAbCdEf" class="ReviewThreadContainer__a1B2c" style="color: red">
<div data-testid="comment-header"><img src="https://avatars.githubusercontent.com/u/12345?v=4" alt="@octo-real-login">
<a href="/octo-real-login">octo-real-login</a><span data-testid="pending-badge">Pending</span>
<button data-testid="comment-header-hamburger" aria-haspopup="true" aria-label="Actions" onclick="stolen()">more</button></div>
<div class="markdown-body"><p>Secret plan, write to jane.doe@example.com</p></div>
<form action="/acme/widgets/pull/42/review_comment/create"><input type="hidden" name="authenticity_token" value="Qx7Lm2Zp9Qx7Lm2Zp9Qx7Lm2Zp9Qx7Lm2Zp9Qx7L">
<textarea name="comment[body]">raw secret body</textarea></form>
</div></div></td></tr></tbody></table><ul role="menu"><li role="menuitem">Edit</li></ul></body></html>`;

let ctx = null;
before(async () => { if (!H.skip) ctx = await H.launch(); });
after(async () => { if (ctx) await ctx.close(); });
async function pageOf(url, html) {
  const page = await H.open(ctx, url, html);
  await page.evaluate(cli.source() + '\n;0');
  return page;
}

test('the sanitiser removes what is private from a page, keeps the structure, and writes the same text twice', { skip: H.skip }, async () => {
  const page = await pageOf('https://github.com/acme/widgets/pull/42/changes', DIRTY_PAGE);
  const sanitise = () => self.PRR_CAPTURE.sanitise(document, { name: 'capture-self-test', state: 'a page made dirty by hand', date: '2026-01-01' });
  const made = await page.evaluate(sanitise);
  const again = await page.evaluate(sanitise);
  await page.close();
  assert.deepEqual(made.leaks, []);
  assert.deepEqual(SECRETS.filter((secret) => made.text.toLowerCase().includes(secret.toLowerCase())), [], 'private text is still in the capture');
  assert.deepEqual(KEPT.filter((piece) => !made.text.includes(piece)), [], 'structure the anchors read is gone from the capture');
  assert.equal(made.text, again.text);
  assert.deepEqual([made.meta.route, made.meta.layout], ['/owner/repo/pull/1/changes', 'react']);
  assert.deepEqual(await capture.verify(made.text, SECRETS), []);
});

const noIds = (line) => String(line).replace(/ #\S+/g, '');
const headsOf = (outline) => Object.entries(outline.landmarks).filter(([, mark]) => mark).map(([name, mark]) => name + ': ' + noIds(mark.tree[0]));
test('each capture holds the landmarks of the outline saved beside it', { skip: H.skip }, async () => {
  for (const row of index.captures()) {
    const text = read(row.file);
    const saved = outlineOf(row.file);
    const page = await pageOf('https://github.com' + capture.parse(text).meta.route, text);
    const now = await page.evaluate((only) => self.PRR_CANARY.outline(document, only), saved.only);
    await page.close();
    assert.ok(headsOf(saved).length > 2, row.file + ': the outline shows too few landmarks to compare anything');
    assert.deepEqual(headsOf(now), headsOf(saved), row.file + ': the capture and its outline are not of the same page');
  }
});

test('the live check reads a capture as the page it is, and sees help drawn outside the Submit dialog', { skip: H.skip }, async () => {
  const text = read('capture-react-files-panel.html');
  const page = await pageOf('https://github.com' + capture.parse(text).meta.route, text);
  const seen = await page.evaluate(() => self.PRR_LIVE.read(document));
  assert.deepEqual([seen.tab, seen.layout, seen.panelOpen], ['files', 'react', true]);
  assert.deepEqual([seen.surfaces.diff.pending, seen.surfaces.panel.pending, seen.counts.pendingLabels], [13, 13, 26]);
  const doctored = await page.evaluate(() => {
    const stray = document.createElement('div');
    stray.className = 'prr-submit-help';
    document.body.append(stray);
    return self.PRR_LIVE.run('doctored').failed;
  });
  await page.close();
  assert.ok(doctored.includes('no submit help outside the Submit dialog'), doctored.join(', '));
});
