// With no helper installed: the whole extension on a saved page, and nothing answers the service worker.
// Set PRR_SHOTS to a folder for screenshots.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const H = require('./harness.ts');

const URL = 'https://github.com/acme/widgets/pull/42';
const SHOTS = process.env.PRR_SHOTS;
const comment = (id: any, words: string) => `<div class="js-comment-container js-resolvable-timeline-thread-container"><a class="text-mono" href="#">src/cart/total.ts</a><table class="diff-table"><tr><td class="blob-num" data-line-number="${id - 9000}"></td><td class="blob-code">code</td></tr></table><div class="js-inline-comments-container"><div class="js-line-comments"><div class="js-comments-holder">
  <div id="discussion_r${id}" class="timeline-comment-group js-comment review-comment js-pending-review-comment"><div class="clearfix"><h3 class="timeline-comment-header"><strong><a class="author" href="#">secretperson</a></strong> <span title="Label: Pending" class="Label">Pending</span></h3>
  <div class="timeline-comment-actions"><details class="details-overlay"><summary class="timeline-comment-action" aria-haspopup="menu" role="button"><svg class="octicon octicon-kebab-horizontal" width="16" height="16"></svg></summary>
  <details-menu class="dropdown-menu" role="menu" src="/x"><button type="button" class="dropdown-item" role="menuitem">Quote reply</button></details-menu></details></div></div>
  <div class="edit-comment-hide"><div class="comment-body markdown-body js-comment-body"><p>${words}</p></div></div></div></div></div></div></div>`;

const [SHELL, INNER] = H.fixture('classic-conversation.html').replace('<title>Synthetic conversation page</title>', '<title>Count the basket once by sam · Pull Request #42 · acme/widgets</title>').split('<div id="repo-content-pjax-container">');
const html = (scheme: any) => {
  const inner = INNER.split('</body>')[0].replace(/<\/div>\s*$/, '');
  const threads = comment(9003, 'First comment') + '<div style="height:900px"></div>' + comment(9006, 'Second comment') + '<div style="height:900px"></div>';
  return SHELL.replace('data-color-mode="dark"', `data-color-mode="${scheme}"`) + '<div id="repo-content-pjax-container">' + inner.replace('SECRET-DESC-TEXT</p></div>\n    </div>', 'SECRET-DESC-TEXT</p></div>\n    </div>' + threads) + '</div></body></html>';
};
const shoot = async (page: import('playwright').Page, name: string) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const menu = async (page: import('playwright').Page, id: any, words: string) => {
  await page.evaluate((n: number) => { (document.querySelector('#discussion_r' + n + ' details') as HTMLDetailsElement)!.open = true; }, id);
  await page.locator(`#discussion_r${id} .prr-menu-item`, { hasText: words }).click();
};

const BAR = '<div class="pr-toolbar"><div class="diffbar"><div class="pr-review-tools"><button type="button" class="js-reviews-toggle">Review changes <span class="js-pending-review-comment-count">1</span></button></div></div></div>';
test('with no helper: it draws, a status stays after a reload, Copy prompt works', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const ctx = await H.launch('light');
  t.after(() => ctx.close());
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' });
  const errors: any[] = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e: any) => errors.push(String(e)));
  await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === URL ? route.fulfill({ contentType: 'text/html', body: html('light') }) : route.abort()));
  await page.goto(URL, { waitUntil: 'domcontentloaded' });

  // a pending comment's buttons are under it
  const first = page.locator('.prr-block').filter({ has: page.getByRole('button', { name: /Copy prompt/ }) }).first();
  await first.getByRole('button', { name: /Set status/ }).click();
  await first.locator('[role^=menuitem]', { hasText: 'Needs work' }).click();
  // the field saves itself, stays through Ready and comes back with Needs work
  const field = page.getByRole('textbox', { name: /What should change/ }).first();
  await field.fill('Say what to do first');
  await field.blur();
  await page.getByText('Saved', { exact: true }).first().waitFor({ state: 'attached' });
  await first.getByRole('button', { name: /Status: Needs work/ }).click();
  await first.locator('[role^=menuitem]', { hasText: 'Ready' }).last().click();
  await field.waitFor({ state: 'detached' });
  await first.getByRole('button', { name: /Status: Ready/ }).click();
  await first.locator('[role^=menuitem]', { hasText: 'Needs work' }).click();
  assert.strictEqual(await field.inputValue(), 'Say what to do first');
  await first.getByRole('button', { name: /Copy prompt/ }).click();
  await first.locator('[role^=menuitem]', { hasText: 'Address this comment' }).click();
  await page.waitForTimeout(300);
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /What I want changed: Say what to do first/);
  await first.getByRole('button', { name: /Status: Needs work/ }).click();
  await first.locator('[role^=menuitem]', { hasText: 'Ready' }).last().click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await first.getByRole('button', { name: /^Status: Ready/ }).waitFor();
  // Finish your review needs no helper: GitHub's page says how many are pending
  await page.locator('.prr-finish-review').waitFor();
  await first.getByRole('button', { name: /Copy prompt/ }).click();
  await first.locator('[role^=menuitem]', { hasText: 'Address this comment' }).click();
  await page.waitForTimeout(300);
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /First comment/);

  assert.deepStrictEqual(errors, []);
});
