// GitHub's Submit review dialog: Insert the AI summary, Copy summary and the line naming the suggested review type. The extension never
// picks a type, and the help is drawn in the Submit review dialog only: never in an inline comment, which is a dialog with a text box too.
// Set PRR_PLAYWRIGHT, PRR_CHROME and PRR_SHOTS (a folder for screenshots).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./actions-support.js');
const H = require('./harness.js');

const { skip, SUMMARY } = S;
const PAGE = fs.readFileSync(path.join(__dirname, 'fixtures', 'submit-dialog.html'), 'utf8');
const REDRAW = 'new MutationObserver((list) => list.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) n.remove(); }))).observe(document.querySelector("#mount [role=dialog]"), { childList: true, subtree: true });';

// opts: body (text already in the box), noRequest (a dialog with no Request changes choice), redraw (GitHub removes what it did not draw)
function html(opts = {}) {
  let out = PAGE.replace('{{BODY}}', opts.body ? opts.body : '');
  if (opts.noRequest) out = out.replace(/<!--rc-->.*?<!--\/rc-->/s, '').replace(/<!--ap-->.*?<!--\/ap-->/s, '');
  if (opts.redraw) out = out.replace('/*REDRAW*/', REDRAW);
  return out;
}
const open = (ctx, opts) => S.serve(ctx, S.URL_CONVERSATION, html(opts), () => document.documentElement.dataset.prrAnchors);
const state = (page) => page.evaluate(() => ({ s: document.documentElement.dataset.prrSubmitState, d: document.documentElement.dataset.prrSubmitDetail ? JSON.parse(document.documentElement.dataset.prrSubmitDetail) : null }));
const show = async (page) => { await page.getByRole('button', { name: 'Review changes' }).click(); };
const settled = (page, wanted) => page.waitForFunction((w) => w.includes(document.documentElement.dataset.prrSubmitState), wanted, { timeout: 8000 });
const events = (page) => page.evaluate(() => window.__events);
const DIALOG = '#mount [role="dialog"]', BOX = '#mount textarea';
const radio = (page, value) => page.locator('#mount input[name="reviewEvent"][value="' + value + '"]');
const checked = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#mount input[name="reviewEvent"]')).filter((r) => r.checked).map((r) => r.value));
const INSERT = 'Insert Claude\'s summary';
const ABOUT = 'Your AI reviewer wrote a summary of this review. Insert it into the box above, then edit it. Nothing is submitted.';
const status = (page, text) => page.waitForFunction((t) => { const n = document.querySelector('.prr-submit-status'); return n ? n.textContent === t : false; }, text, { timeout: 8000 });
// words the help shows: none of them may be on a page outside the Submit review dialog
const HELP_WORDS = /Insert Claude|Copy summary|Nothing (was|is) submitted|Could not insert|review suggests/;
const QUIET = { input: 0, change: 0, submitted: 0, discarded: 0, radioClicks: 0, radioChanges: 0 };

test('with the dialog closed nothing happens', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await open(ctx);
    await page.waitForTimeout(500);
    assert.equal((await state(page)).s, 'idle');
    assert.equal(await page.locator('.prr-submit-help').count(), 0);
    assert.doesNotMatch(await page.locator('body').innerText(), HELP_WORDS);
  } finally { await ctx.close(); }
});

test('an empty summary box gets an Insert Claude\'s summary button under one line that says what it does, and the suggested type is named and not chosen', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await open(ctx);
    await show(page);
    await settled(page, ['offered']);
    const button = page.getByRole('button', { name: INSERT });
    assert.equal(await button.isVisible(), true);
    assert.match(await button.getAttribute('class'), /Button--small/);
    assert.equal(await page.locator('.prr-submit-about').textContent(), ABOUT);
    assert.equal(await page.locator('.prr-submit-about').isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Copy summary' }).count(), 0, 'Copy summary shows only when inserting failed');
    assert.equal(await page.locator('.prr-submit-status').textContent(), '');
    assert.deepEqual(await checked(page), ['comment'], 'GitHub\'s own choice stays: the extension picks no type');
    assert.equal(await page.locator('.prr-submit-suggests').textContent(), 'AI review suggests: Request changes');
    const where = await page.evaluate(() => {
      const help = document.querySelector('.prr-submit-help');
      const box = document.querySelector('#mount textarea');
      return { after: help.previousElementSibling.className, holdsBox: help.previousElementSibling.contains(box), parent: help.parentElement.className, choicesNext: !!help.nextElementSibling.querySelector('[data-component="RadioGroup"]'), boxWidth: box.getBoundingClientRect().width, helpTop: help.getBoundingClientRect().top, boxBottom: box.getBoundingClientRect().bottom };
    });
    assert.match(where.after, /^commentBoxContainer__/, 'the help follows the whole comment box');
    assert.match(where.parent, /^AnchoredReviewBody__/);
    assert.deepEqual([where.holdsBox, where.choicesNext], [true, true], 'between the comment box and the review choices');
    assert.ok(where.boxWidth > 300, 'the help is not squeezed in beside the text box: ' + where.boxWidth);
    assert.ok(where.helpTop >= where.boxBottom, 'and sits below it');
    const s = await state(page);
    assert.deepEqual(s.d, { summary: true, suggested: 'requestchanges', radios: ['comment', 'approve', 'requestchanges'] });
    assert.deepEqual(await events(page), QUIET, 'opening the dialog fires nothing on GitHub\'s controls');
    await S.shoot(page, 'd4-submit-light', DIALOG, 20);
  } finally { await ctx.close(); }
});

test('pressing it fills the box the way typing does, and never submits', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await open(ctx);
    await show(page);
    await settled(page, ['offered']);
    await page.getByRole('button', { name: INSERT }).click();
    assert.equal(await page.locator(BOX).inputValue(), SUMMARY);
    assert.deepEqual(await events(page), Object.assign({}, QUIET, { input: 1, change: 1 }));
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('#mount textarea')), true, 'the box has focus');
    await status(page, 'Inserted. Nothing was submitted.');
    assert.equal(await page.locator(BOX).inputValue(), SUMMARY, 'said only after the box was read back');
    assert.equal(await page.getByRole('button', { name: INSERT }).isVisible(), false, 'nothing left to offer');
    assert.equal(await page.locator('.prr-submit-about').isVisible(), false);
    assert.equal(await page.locator('#mount [role="dialog"] .prr-submit-status').count(), 1, 'the message is inside the help, inside the dialog');
    assert.equal((await state(page)).s, 'filled');
    await page.waitForTimeout(600);
    assert.equal((await events(page)).submitted, 0);
    assert.equal(await page.locator(BOX).inputValue(), SUMMARY, 'the box is not overwritten later');
  } finally { await ctx.close(); }
});

test('a box that already has text gets no button, and clearing it brings the button back', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Comment' });
  try {
    const page = await open(ctx, { body: 'My own words.' });
    await show(page);
    await settled(page, ['box-has-text']);
    const button = page.getByRole('button', { name: INSERT });
    assert.equal(await button.isVisible(), false);
    assert.equal(await page.locator('.prr-submit-about').isVisible(), false, 'and no line about a button that is not there');
    assert.equal(await page.locator(BOX).inputValue(), 'My own words.');
    await page.locator(BOX).fill('');
    assert.equal(await button.isVisible(), true);
  } finally { await ctx.close(); }
});

test('a type the reviewer chose is left alone', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await open(ctx);
    await show(page);
    await radio(page, 'approve').check();
    await settled(page, ['offered']);
    await page.waitForTimeout(500);
    assert.deepEqual(await checked(page), ['approve']);
    assert.deepEqual(await events(page), Object.assign({}, QUIET, { radioClicks: 1, radioChanges: 1 }), 'the one click is the reviewer\'s');
  } finally { await ctx.close(); }
});

test('a dialog with no Request changes choice (the reviewer\'s own pull request) keeps Comment and shows no suggestion', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await open(ctx, { noRequest: true });
    await show(page);
    await settled(page, ['offered']);
    assert.deepEqual(await checked(page), ['comment']);
    assert.equal(await page.locator('.prr-submit-suggests').isVisible(), false);
    assert.deepEqual((await state(page)).d.radios, ['comment']);
  } finally { await ctx.close(); }
});

test('on your own pull request the help suggests no verdict and says why', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes', author: 'reviewer' });
  try {
    const page = await open(ctx, { noRequest: true });
    await show(page);
    await settled(page, ['offered']);
    assert.equal(await page.locator('.prr-submit-suggests').textContent(), 'This is your pull request, so GitHub only allows Comment.');
    assert.deepEqual(await checked(page), ['comment']);
  } finally { await ctx.close(); }
});

test('a verdict with no matching word suggests nothing', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Undecided' });
  try {
    const page = await open(ctx);
    await show(page);
    await settled(page, ['offered']);
    assert.deepEqual(await checked(page), ['comment']);
    assert.equal(await page.locator('.prr-submit-suggests').isVisible(), false);
  } finally { await ctx.close(); }
});

test('a review with no summary text offers no button', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Approve', summary: '' });
  try {
    const page = await open(ctx);
    await show(page);
    await settled(page, ['no-summary']);
    assert.equal(await page.getByRole('button', { name: INSERT }).isVisible(), false);
    assert.equal(await page.locator('.prr-submit-suggests').textContent(), 'AI review suggests: Approve', 'the type is still named');
    assert.deepEqual(await checked(page), ['comment'], 'and still not chosen');
  } finally { await ctx.close(); }
});

for (const decision of ['Request changes', 'Approve', 'Comment']) {
  test('no click and no change reaches a review type when the review says ' + decision + ', before or after the summary is used', { skip }, async () => {
    const ctx = await S.launch({ decision });
    try {
      const page = await open(ctx);
      await show(page);
      await settled(page, ['offered']);
      await page.waitForTimeout(800);
      assert.deepEqual(await events(page), QUIET);
      await page.getByRole('button', { name: INSERT }).click();
      await page.waitForTimeout(800);
      const seen = await events(page);
      assert.deepEqual([seen.radioClicks, seen.radioChanges, seen.submitted, seen.discarded], [0, 0, 0, 0]);
      assert.deepEqual(await checked(page), ['comment'], 'Comment, which GitHub chose, is still the one checked');
    } finally { await ctx.close(); }
  });
}

test('when GitHub removes what it did not draw, nothing is added and the state says so', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await open(ctx, { redraw: true });
    await show(page);
    await settled(page, ['unverified']);
    assert.equal(await page.locator('.prr-submit-help').count(), 0);
    assert.equal(await page.locator('[data-prr-probe]').count(), 0, 'the throwaway element is gone');
  } finally { await ctx.close(); }
});

test('a page with no review for this pull request says so and adds nothing', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await S.serve(ctx, 'https://github.com/vitejs/vite/pull/99', html(), () => document.documentElement.dataset.prrAnchors);
    await show(page);
    await settled(page, ['no-review']);
    assert.equal(await page.locator('.prr-submit-help').count(), 0);
  } finally { await ctx.close(); }
});

// ---- The real captures (20 December 2026): the Submit review dialog, and the inline comment that is a dialog with a text box too. ----
const URL_CHANGES = 'https://github.com/vitejs/vite/pull/18185/changes';
const REAL_DIALOG = H.fixture('react-submit-dialog.html');
const REAL_REPLY = H.fixture('react-inline-reply.html');
const REAL = '[role="dialog"][aria-labelledby="anchored-review-title"]';
const INLINE = 'td[role="dialog"]';
const portal = () => REAL_DIALOG.slice(REAL_DIALOG.indexOf('<div data-component="Portal">'), REAL_DIALOG.indexOf('</body>'));
const serveReal = (ctx, html) => S.serve(ctx, URL_CHANGES, html, () => document.documentElement.dataset.prrAnchors);
const helpPlaces = (page) => page.evaluate((sel) => Array.from(document.querySelectorAll('.prr-submit-help')).map((h) => !!h.closest(sel)), REAL);

test('on the real Submit review dialog the help is drawn once, inside the dialog, and inserting fills the dialog\'s own box', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await serveReal(ctx, REAL_DIALOG);
    await settled(page, ['offered']);
    assert.deepEqual(await helpPlaces(page), [true], 'one help block, in the Submit review dialog');
    assert.equal(await page.locator('.prr-submit-about').textContent(), ABOUT);
    assert.equal(await page.locator('.prr-submit-suggests').textContent(), 'AI review suggests: Request changes');
    const where = await page.evaluate((sel) => {
      const dialog = document.querySelector(sel), help = dialog.querySelector('.prr-submit-help');
      return { afterBox: help.previousElementSibling.contains(dialog.querySelector('textarea')), choicesNext: !!help.nextElementSibling.querySelector('input[name="reviewEvent"]') };
    }, REAL);
    assert.deepEqual(where, { afterBox: true, choicesNext: true }, 'between the summary box and the review choices');
    await page.getByRole('button', { name: INSERT }).click();
    await status(page, 'Inserted. Nothing was submitted.');
    assert.equal(await page.locator(REAL + ' textarea').inputValue(), SUMMARY);
    assert.deepEqual((await state(page)).s, 'filled');
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('input[name="reviewEvent"]')).filter((r) => r.checked).map((r) => r.value)), ['comment'], 'no type was picked');
  } finally { await ctx.close(); }
});

test('an inline comment with its reply box open is a dialog with a text box, and gets no help and no message', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await serveReal(ctx, REAL_REPLY);
    assert.equal(await page.locator(INLINE + ' textarea[aria-label="Markdown value"]').count(), 1, 'the capture holds the reply box that was read as the summary box');
    await page.waitForTimeout(1500);
    assert.equal((await state(page)).s, 'idle');
    assert.equal(await page.locator('.prr-submit-help, .prr-submit-status, [data-prr-probe]').count(), 0);
    assert.doesNotMatch(await page.locator('body').innerText(), HELP_WORDS);
    assert.equal(await page.locator(INLINE + ' textarea[aria-label="Markdown value"]').inputValue(), '', 'the reply box is left alone');
  } finally { await ctx.close(); }
});

test('with a reply box open and the Submit review dialog open, the help is in the Submit review dialog only', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Approve' });
  try {
    const page = await serveReal(ctx, REAL_REPLY.replace('</body>', portal() + '</body>'));
    await settled(page, ['offered']);
    assert.deepEqual(await helpPlaces(page), [true]);
    assert.equal(await page.locator(INLINE + ' .prr-submit-help').count(), 0);
    await page.getByRole('button', { name: INSERT }).click();
    await status(page, 'Inserted. Nothing was submitted.');
    assert.equal(await page.locator(REAL + ' textarea').inputValue(), SUMMARY);
    assert.equal(await page.locator(INLINE + ' textarea[aria-label="Markdown value"]').inputValue(), '', 'the summary never goes into a reply box');
  } finally { await ctx.close(); }
});

test('help left outside the Submit review dialog is removed', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const stray = '<div class="prr-submit-help"><button type="button">Use the review summary</button><span class="prr-submit-status">Summary added. Nothing was submitted.</span></div>';
    const page = await serveReal(ctx, REAL_REPLY.replace('<div id="react-issue-comment-composer"', stray + '<div id="react-issue-comment-composer"'));
    await page.waitForFunction(() => !document.querySelector('.prr-submit-help'), null, { timeout: 8000 });
    assert.equal((await state(page)).s, 'idle');
    assert.doesNotMatch(await page.locator('body').innerText(), /Nothing was submitted|review summary/);
  } finally { await ctx.close(); }
});

// A box the page controls, as React does: the page puts its own value back after the input event. once: only the first time.
const CONTROLLED = (once) => '<script>(() => { let left = ' + (once ? 1 : 99) + '; const box = document.querySelector(\'[aria-labelledby="anchored-review-title"] textarea\'); box.addEventListener("input", () => { if (left-- > 0) setTimeout(() => { box.value = ""; }, 0); }); })();</script>';

test('when the page puts the box back, the help says it could not insert and offers Copy summary, which copies', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' });
    const page = await serveReal(ctx, REAL_DIALOG.replace('</body>', CONTROLLED(false) + '</body>'));
    await settled(page, ['offered']);
    await page.bringToFront();
    await page.getByRole('button', { name: INSERT }).click();
    await status(page, 'Could not insert the summary. Use Copy summary.');
    assert.equal(await page.locator(REAL + ' textarea').inputValue(), '', 'the page kept the box empty');
    assert.equal((await state(page)).s, 'insert-failed');
    const copy = page.getByRole('button', { name: 'Copy summary' });
    assert.equal(await copy.isVisible(), true);
    assert.deepEqual(await helpPlaces(page), [true], 'still one help block, in the dialog');
    await copy.click();
    await status(page, 'Copied. Paste it into the box above.');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), SUMMARY);
    assert.equal(await page.locator(REAL + ' textarea').inputValue(), '', 'copying writes nothing into the box');
  } finally { await ctx.close(); }
});

test('when only the first fill is put back, a second press that holds says Inserted and hides Copy summary', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await serveReal(ctx, REAL_DIALOG.replace('</body>', CONTROLLED(true) + '</body>'));
    await settled(page, ['offered']);
    await page.getByRole('button', { name: INSERT }).click();
    await status(page, 'Could not insert the summary. Use Copy summary.');
    await page.getByRole('button', { name: INSERT }).click();
    await status(page, 'Inserted. Nothing was submitted.');
    assert.equal(await page.locator(REAL + ' textarea').inputValue(), SUMMARY);
    assert.equal(await page.getByRole('button', { name: 'Copy summary' }).count(), 0);
  } finally { await ctx.close(); }
});

// ---- The classic page. Its review form was not captured (GitHub sends this account to the new page): the names below are the
// classic form's field names, and the page around it is tests/fixtures/classic-conversation.html. ----
const CLASSIC = H.fixture('classic-conversation.html');
const CLASSIC_MODAL = /<details id="review-changes-modal"[^>]*>.*?<\/details>/s;
const classicForm = (open) => '<details id="review-changes-modal" class="js-reviews-container"' + (open ? ' open' : '') + '><summary>Review changes</summary><div role="dialog" aria-label="Review changes"><form>'
  + '<textarea name="pull_request_review[body]" aria-label="Comment"></textarea>'
  + '<label><input type="radio" name="pull_request_review[event]" value="comment" checked> Comment</label><label><input type="radio" name="pull_request_review[event]" value="approve"> Approve</label><label><input type="radio" name="pull_request_review[event]" value="reject"> Request changes</label>'
  + '<button type="button">Submit review</button></form></div></details>';

test('the classic page: no help without the review choices or while the menu is shut, help in the open form that has them', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    assert.match(CLASSIC, CLASSIC_MODAL);
    const bare = await S.serve(ctx, S.URL_CONVERSATION, CLASSIC, () => document.documentElement.dataset.prrAnchors);
    await bare.waitForTimeout(1200);
    assert.deepEqual([(await state(bare)).s, await bare.locator('.prr-submit-help').count()], ['idle', 0], 'a review menu with no choices in it');
    await bare.close();
    const shut = await S.serve(ctx, S.URL_CONVERSATION, CLASSIC.replace(CLASSIC_MODAL, classicForm(false)), () => document.documentElement.dataset.prrAnchors);
    await shut.waitForTimeout(1200);
    assert.deepEqual([(await state(shut)).s, await shut.locator('.prr-submit-help').count()], ['idle', 0], 'the form is in the page and its menu is shut');
    await shut.close();
    const page = await S.serve(ctx, S.URL_CONVERSATION, CLASSIC.replace(CLASSIC_MODAL, classicForm(true)), () => document.documentElement.dataset.prrAnchors);
    await settled(page, ['offered']);
    assert.equal(await page.locator('#review-changes-modal .prr-submit-help').count(), 1);
    assert.equal(await page.locator('.prr-submit-help').count(), 1);
    assert.deepEqual((await state(page)).d.radios, ['comment', 'approve', 'requestchanges']);
    await page.getByRole('button', { name: INSERT }).click();
    await status(page, 'Inserted. Nothing was submitted.');
    assert.equal(await page.locator('textarea[name="pull_request_review[body]"]').inputValue(), SUMMARY);
  } finally { await ctx.close(); }
});

test('submit.js is written with textContent and never presses GitHub\'s own button', { skip: false }, async () => {
  const code = fs.readFileSync(path.join(S.EXT, 'content', 'submit.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function/.test(code));
  assert.ok(!/real-submit|\.submit\(|requestSubmit/.test(code));
  assert.ok(!/review-button|submit-review-button.*click\(/.test(code));
  // it holds no call that clicks, checks or sends a pointer event to anything
  assert.ok(!/\.click\(|\.checked\s*=|\.check\(|MouseEvent|PointerEvent/.test(code));
});

test('dark theme', { skip: skip ? skip : (S.SHOTS ? false : 'set PRR_SHOTS to take screenshots') }, async () => {
  const ctx = await S.launch({ decision: 'Request changes', colorScheme: 'dark' });
  try {
    const page = await open(ctx);
    await show(page);
    await settled(page, ['offered']);
    await S.shoot(page, 'd4-submit-dark', DIALOG, 20);
  } finally { await ctx.close(); }
});
