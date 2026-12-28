// GitHub's Submit review dialog: Insert AI summary above the text box, and Copy summary. The extension never
// suggests or picks a review type, and the help is drawn in the Submit review dialog only: never in an inline comment, which is a dialog with a text box too.
// Set PRR_PLAYWRIGHT, PRR_CHROME and PRR_SHOTS (a folder for screenshots).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./actions-support.ts');
const H = require('./harness.ts');
const L = require('./layout.ts');

const { skip, SUMMARY } = S;
const PAGE = fs.readFileSync(path.join(__dirname, 'fixtures', 'submit-dialog.html'), 'utf8');
const REDRAW = 'new MutationObserver((list) => list.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) n.remove(); }))).observe(document.querySelector("#mount [role=dialog]"), { childList: true, subtree: true });';

// opts: body (text already in the box), noRequest (a dialog with no Request changes choice), redraw (GitHub removes what it did not draw)
function html(opts = {}) {
  let out = PAGE.replace('{{BODY}}', (opts as any).body ? (opts as any).body : '');
  if ((opts as any).noRequest) out = out.replace(/<!--rc-->.*?<!--\/rc-->/s, '').replace(/<!--ap-->.*?<!--\/ap-->/s, '');
  if ((opts as any).redraw) out = out.replace('/*REDRAW*/', REDRAW);
  return out;
}
const open = (ctx: any, opts?: any) => S.serve(ctx, S.URL_CONVERSATION, html(opts), () => document.documentElement.dataset.prrAnchors);
const state = (page: import('playwright').Page) => page.evaluate(() => ({ s: document.documentElement.dataset.prrSubmitState, d: document.documentElement.dataset.prrSubmitDetail ? JSON.parse(document.documentElement.dataset.prrSubmitDetail) : null }));
const show = async (page: import('playwright').Page) => { await page.getByRole('button', { name: 'Review changes' }).click(); };
const settled = (page: import('playwright').Page, wanted: any) => page.waitForFunction((w: any) => w.includes(document.documentElement.dataset.prrSubmitState), wanted, { timeout: 8000 });
const events = (page: import('playwright').Page) => page.evaluate(() => (window as any).__events);
const DIALOG = '#mount [role="dialog"]', BOX = '#mount textarea';
const checked = (page: import('playwright').Page) => page.evaluate(() => Array.from(document.querySelectorAll('#mount input[name="reviewEvent"]')).filter((r) => (r as any).checked).map((r) => (r as any).value));
const INSERT = 'Insert AI summary';
const ABOUT = 'You can edit it before you submit';
// the button, then the hint on the same line, both above the text box
async function aboveBox(page: import('playwright').Page, box: any, wraps = false) {
  const button = page.getByRole('button', { name: INSERT }), hint = page.locator('.prr-submit-about');
  if (!wraps) await L.inOrder({ button, hint });
  await L.apart({ button, hint }, 8);
  const [b, t] = [await button.boundingBox(), await page.locator(box).boundingBox()];
  const h = await hint.boundingBox();
  assert.ok(Math.max(b!.y + b!.height, h!.y + h!.height) + 8 <= t!.y, 'the button is above the text box: ' + (b!.y + b!.height) + ' against ' + t!.y);
  assert.equal(Math.round(b!.height), 28);
}
const status = (page: import('playwright').Page, text: string) => page.locator('.prr-submit-status').filter({ hasText: text }).waitFor({ timeout: 8000 });
const QUIET = { input: 0, change: 0, submitted: 0, discarded: 0, radioClicks: 0, radioChanges: 0 };

test('an empty summary box gets Insert AI summary above it, and no review type is suggested or chosen', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await open(ctx);
    await show(page);
    await settled(page, ['offered']);
    const button = page.getByRole('button', { name: INSERT });
    assert.equal(await button.isVisible(), true);
    assert.match(await button.getAttribute('class'), /prr-button-small/);
    assert.equal(await page.locator('.prr-submit-about').textContent(), ABOUT);
    await aboveBox(page, BOX);
    assert.equal(await page.getByRole('button', { name: 'Copy summary' }).count(), 0, 'Copy summary shows only when inserting failed');
    assert.equal(await page.locator('.prr-submit-status').textContent(), '');
    assert.deepEqual(await checked(page), ['comment'], 'GitHub\'s own choice stays: the extension picks no type');
    assert.equal(await page.getByText(/suggests/).count(), 0);
    const where = await page.evaluate(() => {
      const help = document.querySelector('.prr-submit-help');
      return { holdsBox: !!help!.nextElementSibling!.querySelector('textarea'), parent: help!.parentElement!.className };
    });
    assert.match(where.parent, /^AnchoredReviewBody__/);
    assert.equal(where.holdsBox, true, 'straight before the whole comment box');
    assert.deepEqual((await state(page)).d, { summary: true });
    assert.deepEqual(await events(page), QUIET, 'opening the dialog fires nothing on GitHub\'s controls');
    await S.shoot(page, 'd4-submit-light', DIALOG, 20);
    if (S.SHOTS) {
      await page.addStyleTag({ content: '[role="dialog"] { width: auto !important; }' });
      await page.setViewportSize({ width: 400, height: 900 });
      await L.fits(page, 400, { button });
      await aboveBox(page, BOX, true);
      await S.shoot(page, 'd4-submit-400', DIALOG, 8);
    }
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

// ---- The real captures (20 December 2026): the Submit review dialog, and the inline comment that is a dialog with a text box too. ----
const URL_CHANGES = 'https://github.com/acme/parcels/pull/128/changes';
const REAL_DIALOG = H.fixture('react-submit-dialog.html');
const REAL = '[role="dialog"][aria-labelledby="anchored-review-title"]';
const serveReal = (ctx: any, html: any) => S.serve(ctx, URL_CHANGES, html, () => document.documentElement.dataset.prrAnchors);
const helpPlaces = (page: import('playwright').Page) => page.evaluate((sel: string) => Array.from(document.querySelectorAll('.prr-submit-help')).map((h) => !!h.closest(sel)), REAL);

test('on the real Submit review dialog the help is drawn once, inside the dialog, and inserting fills the dialog\'s own box', { skip }, async () => {
  const ctx = await S.launch({ decision: 'Request changes' });
  try {
    const page = await serveReal(ctx, REAL_DIALOG);
    await settled(page, ['offered']);
    assert.deepEqual(await helpPlaces(page), [true], 'one help block, in the Submit review dialog');
    assert.equal(await page.locator('.prr-submit-about').textContent(), ABOUT);
    const where = await page.evaluate((sel: string) => {
      const dialog = document.querySelector(sel), help = dialog!.querySelector('.prr-submit-help');
      return { beforeBox: help!.nextElementSibling!.contains(dialog!.querySelector('textarea')) };
    }, REAL);
    assert.deepEqual(where, { beforeBox: true }, 'above the summary box');
    await aboveBox(page, REAL + ' textarea');
    await S.shoot(page, 'd4-submit-real', REAL, 8);
    await page.getByRole('button', { name: INSERT }).click();
    await status(page, 'Inserted. Nothing was submitted.');
    assert.equal(await page.locator(REAL + ' textarea').inputValue(), SUMMARY);
    assert.deepEqual((await state(page)).s, 'filled');
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('input[name="reviewEvent"]')).filter((r) => (r as any).checked).map((r) => (r as any).value)), ['comment'], 'no type was picked');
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
