// The actions in GitHub's own three-dot menu, on markup read from the live signed-in page:
//   tests/fixtures/react-menu-files.html            the Files changed page (React): a pending comment in the diff, the same comment in
//                                                   the Comments side panel, and the menu as Primer draws it in its portal
//   tests/fixtures/classic-menu-conversation.html   the Conversation tab: a review-thread card whose menu GitHub fetches on first open
// Each fixture carries a small TEST-ONLY script that opens and closes the menu the way GitHub's own code does; its header says how.
// Set PRR_PLAYWRIGHT, PRR_CHROME and PRR_SHOTS (a folder for screenshots).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./actions-support.ts');

const { skip } = S;
const REACT = S.fixture('react-menu-files.html');
const CARD = S.fixture('classic-menu-conversation.html');
const ID = 5000001, NODE = 'PRRC_fixture5000001';
const BY_ID = [{ id: ID, node_id: NODE, finding: 'f1' }];
const OWN = ['Improve with AI', 'Ask AI about this comment', 'Add private note', 'Open in editor'];
const KEYS = ['improve', 'ask', 'note', 'editor'];
// whether there is an AI command arrives a moment after the comments, and the page shows nothing when it does
const open = async (ctx: import('playwright').BrowserContext, url: string, html: string) => { const page = await S.serve(ctx, url, html, S.READY); await page.waitForTimeout(800); return page; };
const openReact = (ctx: import('playwright').BrowserContext, mutate = (h: any) => h) => open(ctx, S.URL_FILES, mutate(REACT));
const openCard = (ctx: import('playwright').BrowserContext, mutate = (h: any) => h) => open(ctx, S.URL_CONVERSATION, mutate(CARD));
const launch = (opts: any) => S.launch(Object.assign({ ai: true }, opts));
const state = (page: import('playwright').Page) => page.evaluate(() => { const d = document.documentElement.dataset; return { s: d.prrState, d: d.prrDetail ?? '', decorated: d.prrDecorated ?? '', notice: (document.querySelector('.prr-notice') || {}).textContent ?? '' }; });
const labels = (page: import('playwright').Page, scope: any) => page.locator(scope + ' .prr-label-ai').evaluateAll((list: any) => list.map((n: any) => n.textContent));
const menuTexts = (page: import('playwright').Page) => page.evaluate(() => Array.from(document.querySelectorAll('#__primerPortalRoot__ ul[role="menu"] > *')).map((n) => (n.getAttribute('role') === 'menuitem' ? n.textContent.trim() : '-')));
const dots = (page: import('playwright').Page, scope: any) => page.locator(scope + ' [data-testid="comment-header-hamburger"]');
const DIFF = '#r' + ID, PANEL = '#paneldiscussion_r' + ID, CONV = '#discussion_r' + ID;

test('React page: opening the three dots adds the actions as copies of GitHub\'s own items, above Edit and Delete', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await dots(page, DIFF).click();
    await page.waitForSelector(S.ITEMS);
    assert.deepEqual(await menuTexts(page), ['Copy link', 'Copy Markdown', 'Quote reply', '-', 'Reference in a new issue', '-'].concat(OWN, ['-', 'Edit', 'Delete']));
    const made = await page.evaluate(() => {
      const theirs = document.querySelector('#__primerPortalRoot__ li[role="menuitem"][id]');
      return Array.from(document.querySelectorAll('li.prr-menu-item')).map((n) => ({ key: (n as HTMLElement).dataset.prrItem, role: n.getAttribute('role'), tab: n.getAttribute('tabindex'), name: n.getAttribute('aria-label'),
        classes: n.className === theirs!.className + ' prr-menu-item', id: n.id, ids: n.querySelectorAll('[id]').length, icon: n.querySelectorAll('svg path').length > 0, danger: n.getAttribute('data-variant'),
        height: Math.round(n.getBoundingClientRect().height) === Math.round(theirs!.getBoundingClientRect().height) }));
    });
    assert.deepEqual(made.map((m: any) => m.key), KEYS);
    made.forEach((m: any, i: number) => assert.deepEqual([m.role, m.tab, m.name, m.classes, m.id, m.ids, m.icon, m.danger, m.height], ['menuitem', '-1', OWN[i], true, '', 0, true, null, true], JSON.stringify(m)));
    assert.equal(await page.locator('li.prr-menu-divider').count(), 1, 'one divider of ours, a copy of GitHub\'s');
    assert.equal(await page.evaluate(() => new Set(Array.from(document.querySelectorAll('[id]')).map((n) => n.id)).size === document.querySelectorAll('[id]').length), true, 'no id is on the page twice');
    await S.shoot(page, 'kebab-react-light', '#__primerPortalRoot__ ul[role="menu"]');
  } finally { await ctx.close(); }
});

// ---- the Conversation tab ------------------------------------------------------------------------------------------------------------

test('Conversation tab: the review-thread card gets the AI review label, matched by GitHub\'s comment id', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openCard(ctx);
    // the block waits for the helper's answer, which a busy machine gives late
    await page.locator('.prr-block:not(.prr-thread)').first().waitFor({ state: 'attached' });
    const s = await state(page);
    assert.match(s.s, /^decorated 1 of 1/, JSON.stringify(s));
    assert.deepEqual(await labels(page, CONV), ['From AI review']);
    assert.equal(await page.locator('.prr-block:not(.prr-thread)').count(), 1);
    assert.equal(await page.locator('.prr-notice').count(), 0);
    await S.shoot(page, 'kebab-conversation-light', CONV);
  } finally { await ctx.close(); }
});
