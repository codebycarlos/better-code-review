// The classic Files changed page (/pull/N/files) as GitHub draws it signed in, from four captures of 20 Dec 2026 served as github.com:
//   tests/fixtures/classic-files-pending.html   one file with a pending inline comment, its three-dot menu shut
//   tests/fixtures/classic-menu-open.html       the same comment with the menu open and loaded, and the edit form GitHub loaded with it
//   tests/fixtures/classic-submit-dialog.html   the Review changes button and the Submit review dialog it opens
//   tests/fixtures/classic-files-header.html    the toolbar, the file tree and one file's header
// Each fixture's first comment says what was read and what was changed. Set PRR_PLAYWRIGHT and PRR_CHROME.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./actions-support.js');
const H = require('./harness.js');

const { skip, SUMMARY } = S;
const PENDING = S.fixture('classic-files-pending.html');
const MENU = S.fixture('classic-menu-open.html');
const SUBMIT = S.fixture('classic-submit-dialog.html');
const HEADER = S.fixture('classic-files-header.html');
const ID = 5000001, NODE = 'PRRC_fixture5000001';
const BY_ID = [{ id: ID, node_id: NODE, finding: 'f1' }];
const OWN = ['Copy prompt to address', 'Note for the AI review', 'Open in Zed', 'Show reason'];
const COMMENT = '#r' + ID;
const DOTS = COMMENT + ' summary.timeline-comment-action';
const WORDS = 'Check the result before using it.';
const WHOLE = (h) => h.split('<p>' + WORDS + '</p>').join('<p>' + WORDS + '</p>\n<p>A <code>null</code> here would throw two lines down.</p>');
const ANCHORED = () => document.documentElement.dataset.prrAnchors;
const state = (page) => page.evaluate(() => { const d = document.documentElement.dataset; return { s: d.prrState, decorated: d.prrDecorated ?? '' }; });
const help = (page) => page.evaluate(() => { const d = document.documentElement.dataset; return { s: d.prrSubmitState, d: d.prrSubmitDetail ? JSON.parse(d.prrSubmitDetail) : null, blocks: document.querySelectorAll('.prr-submit-help').length }; });
const helpIs = (page, name) => page.waitForFunction((n) => document.documentElement.dataset.prrSubmitState === n, name, { timeout: 8000 });
const labels = (page) => page.locator(COMMENT + ' .prr-label').evaluateAll((list) => list.map((n) => n.textContent));
const menu = (page) => page.locator(COMMENT + ' details-menu > *').evaluateAll((list) => list.map((n) => (n.matches('.dropdown-divider') ? '-' : n.textContent.trim())));
const menuShut = async (page) => {
  await page.waitForFunction(() => document.querySelector('.prr-menu-item') === null);
  return page.evaluate((sel) => [document.querySelector('details[open] > details-menu') === null, document.activeElement === document.querySelector(sel)], DOTS);
};
const loaded = async (page) => { await page.waitForFunction(() => window.__fixture.loads === 1); await page.waitForTimeout(150); };
const openMenu = async (page) => { await page.locator(DOTS).click(); await page.waitForSelector('.prr-menu-item'); };

test('classic Files page: the labels follow Pending in the comment\'s header, matched by GitHub\'s comment id, or by file, line and opening words', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await S.serve(ctx, S.URL_FILES, PENDING, S.READY);
    const s = await state(page);
    assert.match(s.s, /^decorated 1 of 1/, JSON.stringify(s));
    assert.deepEqual(JSON.parse(s.decorated).by, { id: 1 });
    assert.deepEqual(await labels(page), ['AI review', 'Should address']);
    const look = await page.locator(COMMENT + ' .prr-label').first().evaluate((n) => ({
      before: n.previousElementSibling.textContent, classes: n.className, title: n.title,
      inHeading: !!n.closest('h3'), besidePending: n.parentElement === n.previousElementSibling.parentElement, inBody: !!n.closest('.comment-body')
    }));
    assert.deepEqual([look.before, look.inHeading, look.besidePending, look.inBody], ['Pending', true, true, false]);
    assert.match(look.classes, /^Label /);
    assert.match(look.classes, /Label--secondary/);
    assert.ok(!/Label--warning/.test(look.classes), 'the label never takes the colour of Pending');
    assert.equal(look.title, 'Added by an AI review');
    assert.equal(await page.locator('.prr-under, .prr-row-actions, .prr-notice, .prr-submit-help').count(), 0);
  } finally { await ctx.close(); }
  const bare = await S.launch();
  try {
    assert.ok(WHOLE(PENDING) !== PENDING, 'the fixture holds the comment text in a paragraph');
    const page = await S.serve(bare, S.URL_FILES, WHOLE(PENDING), S.READY);
    const s = await state(page);
    assert.match(s.s, /^decorated 1 of 1/, JSON.stringify(s));
    assert.deepEqual(JSON.parse(s.decorated).by, { text: 1 }, 'the file box names the path, the row above names the line');
    const moved = await S.serve(bare, S.URL_FILES, WHOLE(PENDING).split('data-line-number="30"').join('data-line-number="31"'), S.READY);
    assert.equal((await state(moved)).s, 'no-match', 'another line is another comment');
  } finally { await bare.close(); }
});

test('classic Files page: the three dots open GitHub\'s menu with our items above Edit and Delete; Escape, Enter and a click close it with focus on the three dots', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await S.serve(ctx, S.URL_FILES, PENDING, S.READY);
    await page.bringToFront();
    assert.equal(await page.locator(COMMENT + ' details-menu > include-fragment').count(), 1, 'GitHub has not loaded the menu yet');
    assert.equal(await page.locator('.prr-menu-item').count(), 0);
    await openMenu(page);
    assert.deepEqual(await page.evaluate(() => [window.__fixture.loads, Array.from(document.querySelectorAll('.prr-menu-item')).map((n) => n.textContent)]), [0, OWN], 'our items are there before GitHub\'s own');
    await loaded(page);
    assert.deepEqual(await menu(page), OWN.concat(['-', 'Edit', 'Delete']));
    const drawn = await page.locator(COMMENT + ' details-menu > button').evaluateAll((list) => list.map((n) => [n.textContent.trim(), n.className, n.getBoundingClientRect().height]));
    const edit = drawn.find((c) => c[0] === 'Edit');
    drawn.slice(0, 4).forEach((c) => {
      assert.equal(c[1], edit[1].split(' ').filter((k) => !/^js-/.test(k)).join(' ') + ' prr-menu-item', 'the classes of Edit without its js- hooks');
      assert.equal(c[2], edit[2], 'as tall as GitHub\'s own item');
    });
    await S.item(page, 'Copy prompt to address').focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Note for the AI review', 'the arrow keys walk our items');
    await page.keyboard.press('Escape');
    assert.deepEqual(await menuShut(page), [true, true]);
    await openMenu(page);
    await S.item(page, 'Show reason').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('region', { name: 'AI review reason' }).waitFor();
    assert.equal(await page.locator('details[open] > details-menu').count(), 0);
    assert.deepEqual(await page.locator('.prr-under').evaluateAll((list) => list.map((h) => [h.dataset.prrSurface, h.previousElementSibling.matches('.comment-body.js-comment-body'), h.parentElement.localName, !!h.closest('#r5000001')])),
      [['diff', true, 'task-lists', true]], 'the reason opens straight under the text of the comment');
    await openMenu(page);
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Note for the AI review', 'Open in Zed', 'Hide reason']);
    await S.item(page, 'Hide reason').click();
    await page.waitForFunction(() => document.querySelectorAll('.prr-under .panel:not([hidden])').length === 0);
    assert.deepEqual(await menuShut(page), [true, true]);
    assert.deepEqual(await menu(page), ['Edit', 'Delete'], 'the shut menu is as GitHub drew it');
  } finally { await ctx.close(); }
});

test('classic Files page: a menu that is open and loaded holds our items, and a reworded comment is matched by the marker in GitHub\'s edit box', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const raw = 'Said another way.\n\n' + S.MARKER('f1');
    const BOX = '>FIXTURE_RAW</textarea>';
    assert.ok(MENU.includes(BOX), 'the fixture holds the edit box');
    assert.ok(MENU.includes(WORDS), 'the fixture holds the comment text');
    const page = await S.serve(ctx, S.URL_FILES, MENU.split(WORDS).join('Said another way.').replace(BOX, '>' + raw.replace(/</g, '&lt;') + '</textarea>'), S.READY);
    await page.waitForFunction(() => /^decorated/.test(document.documentElement.dataset.prrState), null, { timeout: 15000 });
    const s = await state(page);
    assert.deepEqual(JSON.parse(s.decorated).by, { marker: 1 }, JSON.stringify(s));
    assert.deepEqual(await labels(page), ['AI review', 'Should address']);
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await menu(page), OWN.concat(['-', 'Edit', 'Delete']));
    await S.item(page, 'Show reason').click();
    await page.getByRole('region', { name: 'AI review reason' }).waitFor();
    assert.equal(await page.locator('details[open] > details-menu').count(), 0);
    await page.waitForTimeout(600);
    const quiet = await help(page);
    assert.deepEqual([quiet.s, quiet.blocks], ['idle', 0]);
  } finally { await ctx.close(); }
});

test('classic Files page: the Submit review help is drawn in the open dialog only, between the comment box and the review choices', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await S.serve(ctx, S.URL_FILES, SUBMIT, ANCHORED);
    await page.bringToFront();
    await page.waitForTimeout(1200);
    const shut = await help(page);
    assert.deepEqual([shut.s, shut.blocks], ['idle', 0], 'a shut dialog stays in the page, with no help in it');
    const got = await H.diagnose(ctx);
    const button = JSON.parse(got.reply.text).surfaces.submit;
    assert.deepEqual([button.found, button.by, button.counter.found], [true, 'button.js-reviews-toggle', true], 'the toolbar button with its count, never the dialog');
    await page.getByRole('button', { name: /^Review changes/ }).click();
    assert.equal(await page.locator('#review-changes-modal').evaluate((n) => n.matches(':popover-open')), true);
    await helpIs(page, 'offered');
    const place = await page.locator('.prr-submit-help').evaluateAll((list) => list.map((n) => ({
      inBody: !!n.closest('#review-changes-modal .Overlay-body'), inFooter: !!n.closest('.Overlay-footer'), after: n.previousElementSibling.localName,
      afterBox: !!n.previousElementSibling.querySelector('textarea[name="pull_request_review[body]"]'),
      beforeChoices: Boolean(n.compareDocumentPosition(document.querySelector('input[name="pull_request_review[event]"]')) & Node.DOCUMENT_POSITION_FOLLOWING),
      shown: n.getBoundingClientRect().height > 0
    })));
    assert.deepEqual(place, [{ inBody: true, inFooter: false, after: 'tab-container', afterBox: true, beforeChoices: true, shown: true }]);
    assert.deepEqual((await help(page)).d.radios, ['comment', 'approve', 'requestchanges']);
    assert.equal(await page.locator('.prr-submit-suggests').textContent(), 'AI review suggests: Request changes');
    const untouched = await page.evaluate(() => [document.getElementById('pull_request_review_body').value, Array.from(document.querySelectorAll('input[name="pull_request_review[event]"]')).filter((r) => r.checked).map((r) => r.value)]);
    assert.deepEqual(untouched, ['', ['comment']], 'nothing typed, nothing picked');
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => [document.getElementById('review-changes-modal').matches(':popover-open'), document.activeElement.id]), [false, 'overlay-show-review-changes-modal']);
    await helpIs(page, 'idle');
    assert.equal((await help(page)).blocks, 0);
    await page.getByRole('button', { name: /^Review changes/ }).click();
    await page.getByRole('button', { name: 'Insert Claude\'s summary' }).click();
    await helpIs(page, 'filled');
    assert.equal(await page.locator('#pull_request_review_body').inputValue(), SUMMARY);
    assert.equal((await help(page)).blocks, 1);
  } finally { await ctx.close(); }
});

test('classic Files page: the diagnostics find the file header with its path and the review button with its count, and nothing is drawn in the toolbar or the file tree', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await S.serve(ctx, S.URL_FILES, HEADER, ANCHORED);
    await page.waitForTimeout(600);
    const got = await H.diagnose(ctx);
    assert.equal(got.reply.ok, true, JSON.stringify(got.reply));
    const data = JSON.parse(got.reply.text);
    assert.equal(data.page.flavour, 'classic');
    assert.deepEqual([data.surfaces.files.by, data.surfaces.files.count, data.surfaces.files.headersWithAPath], ['.file-header[data-path]', 1, 1]);
    assert.deepEqual([data.surfaces.submit.by, data.surfaces.submit.counter.found], ['button.js-reviews-toggle', true]);
    assert.ok(!got.reply.text.includes('packages/vite'), 'no file path in the report');
    assert.equal(await page.locator('file-tree [class*="prr-"], .pr-toolbar [class*="prr-"]').count(), 0);
  } finally { await ctx.close(); }
});
