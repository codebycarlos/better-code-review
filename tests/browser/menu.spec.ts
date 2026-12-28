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
const focused = (page: import('playwright').Page) => page.evaluate(() => { let n = document.activeElement; while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement; return n ? ((n as HTMLElement).dataset.prrItem || n.getAttribute('data-testid') || n.getAttribute('aria-label') || n.textContent.trim().slice(0, 30) || n.tagName) : ''; });
const dots = (page: import('playwright').Page, scope: any) => page.locator(scope + ' [data-testid="comment-header-hamburger"]');
const DIFF = '#r' + ID, PANEL = '#paneldiscussion_r' + ID, CONV = '#discussion_r' + ID;
const noteBox = (page: import('playwright').Page) => page.getByRole('textbox', { name: 'Private note' });
const typing = (page: import('playwright').Page) => page.waitForFunction(() => { const h = document.querySelector('.prr-block:not(.prr-thread)'); return h && h.shadowRoot!.activeElement && h.shadowRoot!.activeElement.tagName === 'TEXTAREA'; });

// ---- the React Files changed page ----------------------------------------------------------------------------------------------------

test('React page: the comment in the diff gets the label and the block, matched by GitHub\'s comment id, and the Comments panel gets nothing', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    // the block waits for the helper's answer, so it can come after the label and the "decorated" state
    await page.locator('.prr-block:not(.prr-thread)').first().waitFor({ state: 'attached' });
    const s = await state(page);
    assert.match(s.s, /^decorated 1 of 1/, JSON.stringify(s));
    assert.deepEqual(await labels(page, DIFF), ['From AI review']);
    assert.deepEqual(await labels(page, PANEL), []);
    assert.equal(await page.locator('.prr-block:not(.prr-thread)').count(), 1);
    assert.equal(await page.locator(PANEL + ' [class*="prr-"]').count(), 0);
    assert.equal(await page.locator(S.ITEMS).count(), 0, 'and nothing in a menu until one opens');
    assert.equal(s.notice, '');
    await dots(page, PANEL).click();
    await page.waitForSelector('#__primerPortalRoot__ ul[role="menu"]');
    await page.waitForTimeout(300);
    assert.equal(await page.locator(S.ITEMS).count(), 0, 'the panel\'s menu stays GitHub\'s');
  } finally { await ctx.close(); }
});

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

test('React page: the arrow keys walk GitHub\'s items and ours in the order shown, Enter and Space choose, and the menu closes', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await page.bringToFront();
    await dots(page, DIFF).click();
    await page.waitForSelector(S.ITEMS);
    const walked = [];
    for (let i = 0; i < 10; i++) { walked.push(await page.evaluate(() => document.activeElement!.textContent.trim())); await page.keyboard.press('ArrowDown'); }
    assert.deepEqual(walked, ['Copy link', 'Copy Markdown', 'Quote reply', 'Reference in a new issue'].concat(OWN, ['Edit', 'Delete']));
    await S.item(page, 'Add private note').focus();
    await page.keyboard.press('Space');
    await noteBox(page).waitFor();
    await typing(page);
    assert.deepEqual(await page.evaluate((sel: string) => [(window as any).__fixture.isOpen(), document.querySelectorAll(sel).length, (window as any).__fixture.chosen], S.ITEMS), [false, 0, []], 'the menu closed, and no item of GitHub\'s was chosen');
    await dots(page, DIFF).focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector(S.ITEMS);
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
    assert.equal(await focused(page), 'note');
    await page.keyboard.press('Enter');
    await typing(page);
    assert.equal(await page.evaluate(() => (window as any).__fixture.isOpen()), false);
    assert.equal(await noteBox(page).count(), 1);
  } finally { await ctx.close(); }
});

test('React page: a real click on Add private note opens the note under that comment, outside the text React redraws, and it saves', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await S.choose(page, 'Add private note');
    await noteBox(page).waitFor();
    const where = await page.locator('.prr-block:not(.prr-thread)').evaluateAll((list: any) => list.map((h: any) => [!!h.closest('#r5000001'), !!h.closest('.markdown-body')]));
    assert.deepEqual(where, [[true, false]]);
    await noteBox(page).fill('Only for me.');
    await page.getByRole('button', { name: 'Save note' }).click();
    await page.waitForFunction(() => { const h = document.querySelector('.prr-block:not(.prr-thread)'); return h && !h.shadowRoot!.querySelector('textarea'); });
    await page.getByRole('button', { name: 'Edit note' }).waitFor();
    await S.choose(page, 'Edit private note');
    assert.equal(await noteBox(page).inputValue(), 'Only for me.', 'the saved note comes back');
    // closed with unsaved words, the box keeps them
    await noteBox(page).fill('Typed, not saved.');
    await page.getByRole('button', { name: 'Close private note' }).click();
    await page.getByText('Private note, not saved').waitFor();
    await page.getByRole('button', { name: 'Edit note' }).click();
    assert.equal(await noteBox(page).inputValue(), 'Typed, not saved.');
  } finally { await ctx.close(); }
});

test('React page: when React draws the open menu again our items come back once, in the same place', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await dots(page, DIFF).click();
    await page.waitForSelector(S.ITEMS);
    const before = await menuTexts(page);
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => (window as any).__fixture.redraw());
      await page.waitForSelector(S.ITEMS);
      await page.waitForTimeout(150);
      assert.deepEqual(await menuTexts(page), before, 'redraw ' + (i + 1));
    }
    await S.item(page, 'Add private note').click();
    await noteBox(page).waitFor();
    assert.equal(await noteBox(page).count(), 1, 'the item still works after the redraws');
  } finally { await ctx.close(); }
});

test('React page: a comment typed by hand gets the note and editor actions, and no AI review label', { skip }, async () => {
  const ctx = await launch({ pending: [{ id: ID, node_id: NODE, finding: null }] });
  try {
    const page = await openReact(ctx);
    assert.deepEqual(await labels(page, DIFF), []);
    await dots(page, DIFF).click();
    await page.waitForSelector(S.ITEMS);
    assert.deepEqual(await S.items(page), OWN);
  } finally { await ctx.close(); }
});

test('React page: a menu with no item to copy says so in the menu and on the page, and never fails silently', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    // GitHub draws its items another way: the list is there, and none of its children is an item with a label
    const page = await openReact(ctx, (h) => h.split('role="menuitem"').join('role="option"'));
    assert.deepEqual(await labels(page, DIFF), ['From AI review'], 'the label does not depend on the menu');
    await dots(page, DIFF).click();
    await page.waitForSelector(S.ITEMS);
    const miss = await page.locator(S.ITEMS).evaluateAll((list: any) => list.map((n: any) => [n.dataset.prrItem, n.textContent, n.getAttribute('aria-disabled'), n.getAttribute('role')]));
    assert.deepEqual(miss, [['miss', 'Better Code Review could not add its items here', 'true', 'menuitem']]);
    assert.equal(await page.evaluate((sel: string) => document.querySelector(sel) === document.querySelector('#__primerPortalRoot__ ul[role="menu"]')!.lastElementChild, S.ITEMS), true, 'the last item');
    const s = await state(page);
    assert.equal(s.s, 'menu-miss', JSON.stringify(s));
    assert.match(s.d, /no item to copy/);
    await page.locator(S.ITEMS).click({ force: true });                     // Playwright will not click a disabled item unless told to
    await page.waitForTimeout(300);
    assert.equal(await noteBox(page).count(), 0, 'it does nothing');
  } finally { await ctx.close(); }
});

test('React page: with no AI command there are no AI actions', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID, connected: 'none' });
  try {
    const page = await openReact(ctx);
    await dots(page, DIFF).click();
    await page.waitForSelector(S.ITEMS);
    assert.deepEqual(await S.items(page), ['Add private note', 'Open in editor']);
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

test('Conversation tab: the menu GitHub fetches on first open has our items at once, and again above Edit and Delete when the fetch lands', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openCard(ctx);
    await page.bringToFront();
    assert.equal(await page.locator(CONV + ' details-menu > *').count(), 0, 'the menu is empty until it is opened, as on the live page');
    await page.evaluate(() => { (window as any).__fixtureHold = true; });
    await page.locator(CONV + ' summary.timeline-comment-action').click();
    await page.waitForSelector(S.ITEMS);
    assert.deepEqual(await page.evaluate((sel: string) => [(window as any).__fixture.loads, Array.from(document.querySelectorAll(sel)).map((n) => n.textContent)], S.ITEMS), [0, OWN], 'before GitHub\'s own items are there');
    await page.evaluate(() => (window as any).__fixtureLand());
    await page.waitForFunction(() => (window as any).__fixture.loads === 1);
    await page.waitForTimeout(150);
    const menu = await page.locator(CONV + ' details-menu > *').evaluateAll((list: any) => list.map((n: any) => [n.textContent.trim(), n.className]));
    assert.deepEqual(menu.map((m: any) => m[0]), OWN.concat(['', 'Edit', 'Delete']));
    const edit = menu.find((m: any) => m[0] === 'Edit')[1].split(' ').filter((c: any) => !/^js-/.test(c)).join(' ');
    menu.slice(0, OWN.length).forEach((m: any) => assert.equal(m[1], edit + ' prr-menu-item', 'Edit\'s classes without its js- hooks'));
    await S.shoot(page, 'kebab-conversation-menu-light', CONV);
    await S.item(page, 'Add private note').click();
    await noteBox(page).waitFor();
    assert.deepEqual(await page.evaluate(() => [document.querySelector('details[open] > details-menu') !== null, (window as any).__fixture.chosen]), [false, ['Add private note']]);
    assert.equal(await page.locator(CONV + ' .prr-block').count(), 1);
  } finally { await ctx.close(); }
});

test('Conversation tab: Enter and Space choose an item once and close the menu; the note box takes typing', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openCard(ctx);
    for (const key of ['Enter', 'Space']) {
      await page.locator(CONV + ' summary.timeline-comment-action').click();
      await page.waitForFunction(() => (window as any).__fixture.loads === 1);
      await page.waitForTimeout(150);
      await S.item(page, 'Add private note').focus();
      await page.keyboard.press(key);
      await typing(page);
      await page.waitForFunction(() => !document.querySelector('details[open] > details-menu'), null, { timeout: 3000 }); // closes a tick later
      assert.equal(await noteBox(page).count(), 1, key);
    }
    await page.keyboard.type('r then e then a space');                   // letters GitHub binds to shortcuts on this page
    assert.equal(await noteBox(page).inputValue(), 'r then e then a space');
  } finally { await ctx.close(); }
});

test('Conversation tab: a card that arrives later (Load more) is labelled, and its menu gets the items', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const start = CARD.indexOf('<turbo-frame'), end = CARD.indexOf('</turbo-frame>') + '</turbo-frame>'.length;
    assert.ok(start > 0 && end > start, 'the fixture holds the card in a turbo-frame');
    const card = CARD.slice(start, end);
    const page = await openCard(ctx, (h) => h.slice(0, start) + '<div id="js-progressive-timeline-item-container"></div>' + h.slice(end));
    const quiet = await state(page);
    assert.deepEqual([quiet.s, quiet.d, quiet.notice], ['no-comments', 'unknown page, 0 comment containers', '']);
    await page.evaluate((html: string) => document.getElementById('js-progressive-timeline-item-container')!.insertAdjacentHTML('beforeend', html), card);
    await page.waitForSelector('.prr-label-ai');
    assert.deepEqual(await labels(page, CONV), ['From AI review']);
    await page.locator(CONV + ' summary.timeline-comment-action').click();
    await page.waitForSelector(S.ITEMS);
    assert.deepEqual(await S.items(page), OWN);
  } finally { await ctx.close(); }
});

test('React page: the saved note is a box whose pencil is ringed after the keyboard only', { skip }, async () => {
  const ctx = await launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    const pencil = page.getByRole('button', { name: 'Edit note' });
    const ringed = () => pencil.evaluate((b: Element) => [(b.getRootNode() as ShadowRoot).activeElement === b, getComputedStyle(b).outlineStyle]);
    await S.choose(page, 'Add private note');
    await noteBox(page).fill('Only for me.');
    await page.getByRole('button', { name: 'Save note' }).click();
    await pencil.waitFor();
    assert.deepEqual(await ringed(), [true, 'none'], 'focus comes back without a ring after a click');
    assert.equal(await page.getByRole('group', { name: 'Private note' }).locator('p').textContent(), 'Only for me.');
    await pencil.press('Enter');
    await page.getByRole('button', { name: 'Save note' }).press('Enter');
    await pencil.waitFor();
    assert.deepEqual(await ringed(), [true, 'solid'], 'and with one after a key press');
  } finally { await ctx.close(); }
});
