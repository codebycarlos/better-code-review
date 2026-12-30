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
  const threads = comment(9003, 'First comment</p>\n<ul>\n<li>Call <code>sum()</code> once</li>\n</ul>\n<pre><code>total = 1\n\nreturn total\n</code></pre>\n<p>Then stop.') + '<div style="height:900px"></div>' + comment(9006, 'Second comment. Call <code>sum()</code> once. Then stop.') + '<div style="height:900px"></div>';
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

  // a new pending thread's buttons are in its one row
  const first = page.locator('.prr-block').filter({ has: page.getByRole('button', { name: /^Status:/ }) }).first();
  const copy = page.locator(".prr-pops").getByRole("button", { name: /(^Copy prompt| actions)/ }).first();
  // Cmd+A on your comment selects all of it, as the pencil does: the annotation is saved and goes with the prompt
  const text = page.getByRole('group', { name: /Your comment/ }).first();
  await text.focus();
  await page.keyboard.press('ControlOrMeta+a');
  const field = page.getByRole('textbox', { name: /Annotate/ });
  await field.fill('Say what to do first');
  await field.press('Enter');
  await page.getByRole('button', { name: /^First comment[^]*Then stop\. Annotation: Say what to do first/ }).waitFor();
  // pressing Annotate again with the editor open must leave Cancel working
  const pencil = page.getByRole('button', { name: /^Annotate whole comment/ }).first();
  for (let n = 0; n < 3; n++) await pencil.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await field.waitFor({ state: 'detached' });
  // Annotate on an open box saves nothing: the typing stays, and Cancel throws it away
  await pencil.click();
  await field.fill('Say it last');
  for (let n = 0; n < 2; n++) await pencil.click();
  assert.equal(await field.inputValue(), 'Say it last');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await field.waitFor({ state: 'detached' });
  await pencil.click();
  assert.equal(await field.inputValue(), 'Say what to do first');
  await field.press('Escape');
  await copy.click();
  await page.locator('.prr-agent:popover-open .prr-agent-copy, .prr-agent-none:popover-open .prr-agent-run').first().click();
  await page.waitForTimeout(300);
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /- "First comment.*Then stop\.": Say what to do first/);
  await first.getByRole('button', { name: /^Status:/ }).click();
  await first.locator('[role^=menuitem]', { hasText: 'Ready' }).last().click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await first.getByRole('button', { name: /^Status: Ready/ }).waitFor();
  await page.getByRole('button', { name: /^First comment[^]*Then stop\. Annotation: Say what to do first/ }).waitFor();
  // Finish your review needs no helper: GitHub's page says how many are pending
  await page.locator('.prr-finish-review').waitFor();
  await copy.click();
  await page.locator('.prr-agent:popover-open .prr-agent-copy, .prr-agent-none:popover-open .prr-agent-run').first().click();
  await page.waitForTimeout(300);
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /First comment/);

  assert.deepStrictEqual(errors, []);
});

test('one selection over two sentences is one annotation, lit while its field is open', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const ctx = await H.launch('dark');
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === URL ? route.fulfill({ contentType: 'text/html', body: html('dark') }) : route.abort()));
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.locator('.prr-block').nth(1).waitFor({ state: 'attached' });
  const body = page.locator('#discussion_r9006 .comment-body');
  const marks = body.locator('mark[data-prr-ann]');
  const annotate = async (from: string, to: string, says: string) => {
    await body.evaluate((n: Element, [a, b]: string[]) => {
      const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), range = document.createRange();
      for (let node = walk.nextNode() as Text | null, started = false; node; node = walk.nextNode() as Text | null) {
        if (!started && node.data.includes(a!)) { range.setStart(node, node.data.indexOf(a!)); started = true; }
        if (started && node.data.includes(b!)) { range.setEnd(node, node.data.indexOf(b!) + b!.length); break; }
      }
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(range);
    }, [from, to]);
    await page.getByRole('button', { name: 'Annotate selection' }).click();
    const field = page.getByRole('textbox', { name: /Annotate/ });
    await field.waitFor();
    assert.ok(await body.locator('mark.prr-mark-on').count(), 'the words stay lit while the field is open');
    await field.fill(says);
    await field.press('Enter');
    await field.waitFor({ state: 'detached' });
  };
  const pieces = () => marks.evaluateAll((all: Element[]) => [...new Set(all.map((m) => m.getAttribute('data-prr-ann')))]);

  const of = (says: string) => body.locator(`mark[data-prr-says="${says}"]`);
  const lit = (says: string) => page.waitForFunction((title: string) => !!document.querySelector(`mark.prr-mark-on[data-prr-says="${title}"]`), says);

  await annotate('comment.', 'once.', 'Shorter');
  assert.equal((await pieces()).length, 1, 'one selection, one annotation, however many text nodes it crosses');
  assert.ok(await marks.count() > 1);
  await of('Shorter').first().hover();
  await page.locator('.prr-ann-tip-host').getByText('Shorter').waitFor();
  await page.mouse.move(0, 0);
  await page.locator('.prr-ann-tip-host').waitFor({ state: 'detached' });
  await annotate('Then', 'stop', 'Drop it');
  assert.equal((await pieces()).length, 2);

  // another annotation pressed: the field stays open and its words are swapped
  const field = page.getByRole('textbox', { name: /Annotate/ });
  await of('Shorter').first().click();
  await field.waitFor();
  await of('Drop it').hover();
  await page.mouse.down();
  await page.waitForTimeout(100);
  assert.equal(await field.count(), 1);
  await page.mouse.up();
  await lit('Drop it');
  assert.equal(await field.inputValue(), 'Drop it');

  // deleting the first takes all of its pieces with it
  await of('Shorter').first().click();
  await lit('Shorter');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('#discussion_r9006 mark[data-prr-ann]').length === 1);
  assert.equal(await marks.innerText(), 'Then stop');
});
