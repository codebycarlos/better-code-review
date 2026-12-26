// "View changes since my review" on the Conversation page, and when it must not be there. Invented pages; nothing leaves the machine.
// PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const { skip } = H;
const URL = 'https://github.com/acme/widgets/pull/42';
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const LINK = 'a.prr-since';
let T: any, ctx: any;

before(async () => {
  T = await import('../../stories/since-timeline.ts');
  if (!skip) ctx = await H.launch('light');
});
after(async () => { if (ctx) await ctx.close(); });

const html = (timeline: any, data?: any) => H.fixture('classic-conversation.html')
  .replace('<div class="js-discussion">', () => '<div class="js-discussion">' + timeline)
  .replace('</body>', () => (data === undefined ? T.pullData() : data) + '</body>');

async function drawn(timeline: any, data?: any, check?: any) {
  const page = await H.open(ctx, URL, html(timeline, data));
  try {
    const links = await page.locator(LINK).evaluateAll((list: any) => list.map((a: any) => a.getAttribute('href')));
    if (check) await check(page);
    return links;
  } finally { await page.close(); }
}

const RANGE = () => [T.PR + '/files/' + T.OLD + '..HEAD'];
const mine = (commit: any, id?: any) => T.review(id || 1, 'secretperson', commit);

test('new commits: one link, straight after GitHub\'s button and in its style', { skip }, async () => {
  const links = await drawn(mine(T.OLD), undefined, async (page: import('playwright').Page) => {
    const link = page.locator(LINK);
    assert.equal(await link.innerText(), 'View changes since my review');
    assert.equal(await link.evaluate((a: any) => a.previousElementSibling.textContent.trim()), 'View reviewed changes');
    assert.match(await link.getAttribute('class'), /Button--invisible/);
    // a redraw of the entry gets the link back, once
    await page.evaluate(() => { const e = document.getElementById('pullrequestreview-1'); e!.querySelector('.prr-since')!.remove(); e!.outerHTML = e!.outerHTML; });
    await link.waitFor();
    await page.waitForTimeout(400);
    assert.equal(await link.count(), 1);
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      for (const scheme of ['light', 'dark']) {
        await page.evaluate((s: any) => document.documentElement.setAttribute('data-color-mode', s), scheme);
        await page.locator('#pullrequestreview-1').screenshot({ path: path.join(SHOTS, 'since-review-' + scheme + '.png') });
      }
      await page.screenshot({ path: path.join(SHOTS, 'since-review-page.png') });
    }
  });
  assert.deepEqual(links, RANGE());
});

test('only your newest review gets the link', { skip }, async () => {
  const older = 'c'.repeat(40);
  assert.deepEqual(await drawn(mine(older, 1) + mine(T.OLD, 2) + T.review(3, 'ada', older), undefined), RANGE());
});

test('no link when there is nothing to show or the page does not say', { skip }, async () => {
  const cases = {
    'nothing new': [mine(T.HEAD)],
    'branch rewritten': [mine('')],
    'newest review hidden, older one linked': [mine(T.OLD, 1) + mine(null, 2)],
    'more to load below': [mine(T.OLD) + T.loadMore],
    'a link written in a comment': [mine(null) + '<div class="comment-body"><a href="' + T.PR + '/files/' + T.OLD + '">View reviewed changes</a></div>'],
    'someone else\'s review': [T.review(1, 'ada', T.OLD)],
    'merged': [mine(T.OLD), T.pullData({ state: 'MERGED' })],
    'closed': [mine(T.OLD), T.pullData({ state: 'CLOSED' })],
    'data of another pull request': [mine(T.OLD), T.pullData({ number: 7 })],
    'no page data': [mine(T.OLD), '']
  };
  for (const [name, [timeline, data]] of Object.entries(cases)) assert.deepEqual(await drawn(timeline, data), [], name);
});

test('the React timeline keeps GitHub\'s /changes/ address', { skip }, async () => {
  const item = '<div data-testid="timeline-item"><h3><a data-hovercard-url="/users/secretperson/hovercard" href="/secretperson">secretperson</a> reviewed</h3>' +
    '<a href="' + T.PR + '/changes/' + T.OLD + '"><span>View reviewed changes</span></a></div>';
  assert.deepEqual(await drawn(item), [T.PR + '/changes/' + T.OLD + '..HEAD']);
});

test('your own comment gets a menu item to the commits since its review, at its file', { skip }, async () => {
  const hash = 'e'.repeat(64);
  const timeline = T.reviewWith(1, 'secretperson', T.OLD, T.thread(T.comment(5, 'secretperson', T.comment(6, 'secretperson').replace(/^<div class="js-comments-holder">|<\/div>$/g, '')), hash)) +
    T.reviewWith(2, 'ada', T.OLD, T.comment(7, 'secretperson') + T.comment(8, 'ada')) + T.reviewWith(3, 'secretperson', '', T.comment(9, 'secretperson'));
  const page = await H.open(ctx, URL, html(timeline));
  try {
    const items = () => page.locator('.prr-since-comment').evaluateAll((list: any) => list.map((a: any) => [a.closest('[id^="discussion_r"]').id, a.getAttribute('href'), a.textContent]));
    const want = [['discussion_r5', T.PR + '/files/' + T.OLD + '..HEAD#diff-' + hash, 'View changes since this comment']];
    await page.locator('.prr-since-comment').first().waitFor({ state: 'attached' });
    assert.deepEqual(await items(), want);
    await page.evaluate(() => { const e = document.getElementById('pullrequestreview-1'); e!.outerHTML = e!.outerHTML.replace(/<a [^>]*prr-since-comment[^>]*>[^<]*<\/a>/, ''); });
    await page.locator('.prr-since-comment').waitFor({ state: 'attached' });
    await page.waitForTimeout(400);
    assert.deepEqual(await items(), want);
  } finally { await page.close(); }
});

test('no link when the page\'s head is older than your review', { skip }, async () => {
  const stale = 'c'.repeat(40);
  const timeline = T.commitRow(stale) + T.commitRow(T.OLD) + mine(T.OLD);
  assert.deepEqual(await drawn(timeline, T.pullData({ head: stale.replace(/c/g, 'd') })), []);
  assert.deepEqual(await drawn(T.commitRow(T.OLD) + T.commitRow(T.HEAD) + mine(T.OLD)), RANGE());
});

test('a commit counts as listed by its timeline row, not by a link in a comment', { skip }, async () => {
  const inComment = '<div class="comment-body markdown-body"><a href="' + T.PR + '/commits/' + T.OLD + '">old</a></div>';
  const react = '<div data-testid="timeline-commit-row"><a href="' + T.PR + '/changes/' + T.OLD + '">Add a total</a></div>';
  const source = ['page.js', 'timeline.js'].map((name) => fs.readFileSync(path.join(H.EXT, 'content', 'anchors', name), 'utf8')).join('\n;\n');
  const page = await ctx.newPage();
  try {
    for (const [body, listed] of [[T.commitRow(T.OLD), true], [react, true], [inComment, false], ['<a href="' + T.PR + '/files/' + T.OLD + '">sidebar</a>', false], ['', false]]) {
      await page.setContent(body);
      await page.addScriptTag({ content: 'self.PRR = { config: {} };\n' + source });
      assert.equal(await page.evaluate((sha: any) => self.PRR.anchors.timeline.listsCommit((({ owner: 'acme', repo: 'widgets', pr: '42' }) as any), sha), T.OLD), listed, body);
    }
  } finally { await page.close(); }
});
