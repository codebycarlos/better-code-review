// The capture tool, the canary and the live check, tested without the live page: what the sanitiser removes and keeps,
// that every capture is as the tool wrote it, and that the live rules fail on a page doctored to break them.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');
const capture = require('./capture.ts');
const index = require('./fixture-index.ts');

const read = (file: string) => fs.readFileSync(path.join(index.FIXTURES, file), 'utf8');
const TOOL = ['canary.js', 'capture.js', 'live-check.js'].map((file) => fs.readFileSync(path.join(__dirname, file), 'utf8')).join('\n;\n');
// No capture is kept in the repo, so the tests that need one have the tool make it from a made-up page.
const URL_OF_MADE = 'https://github.com/owner/repo/pull/1/changes';
let madeUp: any = null;
async function made() {
  if (madeUp) return madeUp;
  const page = await pageOf(URL_OF_MADE, read('react-menu-files.html'));
  madeUp = await page.evaluate(async () => ({
    ...(await (self as any).PRR_CAPTURE.sanitise(document, { name: 'capture-made-up', state: 'a made-up page', date: '2026-01-01' })),
    outline: (self as any).PRR_CANARY.outline(document, [])
  }));
  await page.close();
  return madeUp;
}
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
  assert.deepEqual(capture.LEAKS.map(([name]: any) => name), DIRTY.map(([name]: any) => name), 'a pattern with no sample here, or a sample with no pattern');
  DIRTY.forEach(([name, sample]) => assert.ok(capture.scan(sample, []).some((hit: any) => hit.startsWith(name + ':')), name + ' not found in its sample'));
  CLEAN.forEach((sample) => assert.deepEqual(capture.scan(sample, []), [], sample));
  assert.equal(capture.scan('a line about Octo-Real-Login', ['octo-real-login']).length, 1, 'a withheld word is found in any case');
});

test('an edited capture is refused', { skip: H.skip }, async () => {
  const { text, leaks } = await made();
  assert.deepEqual([leaks, await capture.verify(text, [])], [[], []]);
  assert.match((await capture.verify(text.replace('Pending', 'Pending '), [])).join(' '), /checksum differs/);
  assert.match((await capture.verify(text.replace('Pending', 'jane.doe@example.com'), [])).join(' '), /email/);
  assert.match((await capture.verify(text.split('\n').slice(2).join('\n'), [])).join(' '), /no capture header/);
});

const day = (iso: any) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const surface = (comments: any, pending: any, rows: any) => ({ comments, pending, rows, repeats: 0 });
const facts = (change: any) => ({
  tab: 'files', layout: 'react', build: '0.57.2 abc', state: 'decorated 2 of 2', detail: '', selfcheck: { ok: true }, decorated: { findings: 2, matched: 2 },
  counts: { ownNodes: 6, inChecksList: 0, strays: 0, submitHelp: 0, submitHelpOutside: 0, dialogsOpen: 0, menusOpen: 0 },
  surfaces: { diff: surface(2, 2, 2), panel: surface(0, 0, 0), conversation: surface(0, 0, 0) }, stamps: {}, panelOpen: false, ...change
});
const counts = (change: any) => ({ counts: { ...facts({}).counts, ...change } });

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

let ctx: any = null;
before(async () => { if (!H.skip) ctx = await H.launch(); });
after(async () => { if (ctx) await ctx.close(); });
async function pageOf(url: string, html: string) {
  const page = await H.open(ctx, url, html);
  await page.evaluate(TOOL + '\n;0');
  return page;
}

test('the sanitiser removes what is private from a page, keeps the structure, and writes the same text twice', { skip: H.skip }, async () => {
  const page = await pageOf('https://github.com/acme/widgets/pull/42/changes', DIRTY_PAGE);
  const sanitise = () => (self as any).PRR_CAPTURE.sanitise(document, { name: 'capture-self-test', state: 'a page made dirty by hand', date: '2026-01-01' });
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
