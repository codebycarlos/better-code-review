// The actions in GitHub's own three-dot menu, on markup read from the live signed-in page:
//   tests/fixtures/react-menu-files.html            the Files changed page (React): a pending comment in the diff, the same comment in
//                                                   the Comments side panel, and the menu as Primer draws it in its portal
//   tests/fixtures/classic-menu-conversation.html   the Conversation tab: a review-thread card whose menu GitHub fetches on first open
// Each fixture carries a small TEST-ONLY script that opens and closes the menu the way GitHub's own code does; its header says how.
// Set PRR_PLAYWRIGHT, PRR_CHROME and PRR_SHOTS (a folder for screenshots).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./actions-support.js');

const { skip } = S;
const REACT = S.fixture('react-menu-files.html');
const CARD = S.fixture('classic-menu-conversation.html');
const ID = 5000001, NODE = 'PRRC_fixture5000001';
const BY_ID = [{ id: ID, node_id: NODE, finding: 'f1' }];
const OWN = ['Copy prompt to address', 'Note for the AI review', 'Open in Zed', 'Show reason'];
const openReact = (ctx, mutate = (h) => h) => S.serve(ctx, S.URL_FILES, mutate(REACT), S.READY);
const openCard = (ctx, mutate = (h) => h) => S.serve(ctx, S.URL_CONVERSATION, mutate(CARD), S.READY);
const state = (page) => page.evaluate(() => { const d = document.documentElement.dataset; return { s: d.prrState, d: d.prrDetail ?? '', decorated: d.prrDecorated ?? '', notice: (document.querySelector('.prr-notice') || {}).textContent ?? '' }; });
const labels = (page, scope) => page.locator(scope + ' .prr-label').evaluateAll((list) => list.map((n) => n.textContent));
const menuTexts = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#__primerPortalRoot__ ul[role="menu"] > *')).map((n) => (n.getAttribute('role') === 'menuitem' ? n.textContent.trim() : '-')));
const focused = (page) => page.evaluate(() => { let n = document.activeElement; while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement; return n ? (n.dataset.prrItem || n.getAttribute('data-testid') || n.getAttribute('aria-label') || n.textContent.trim().slice(0, 30) || n.tagName) : ''; });
const dots = (page, scope) => page.locator(scope + ' [data-testid="comment-header-hamburger"]');
// The fixtures hold the first sentence of the comment. The finding's drafted comment is longer, and the words are compared over
// their first 40 letters and digits, so a test that matches by words gives the comment its whole text, as GitHub would draw it.
const WHOLE = (h) => h.split('<p dir="auto">Check the result before using it.</p>').join('<p dir="auto">Check the result before using it.</p>\n<p dir="auto">A <code>null</code> here would throw two lines down.</p>');
const DIFF = '#r' + ID, PANEL = '#paneldiscussion_r' + ID, CONV = '#discussion_r' + ID;

// ---- the React Files changed page ----------------------------------------------------------------------------------------------------

test('React page: the comment in the diff and the same comment in the Comments panel each get the labels, matched by GitHub\'s comment id', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    const s = await state(page);
    assert.match(s.s, /^decorated 2 of 2/, JSON.stringify(s));
    assert.deepEqual(JSON.parse(s.decorated).by, { id: 2 });
    assert.deepEqual(await labels(page, DIFF), ['AI review', 'Should address']);
    assert.deepEqual(await labels(page, PANEL), ['AI review', 'Should address']);
    const look = await page.locator(DIFF + ' .prr-label').first().evaluate((n) => { const badge = n.previousElementSibling; return { before: badge.textContent.trim(), same: n.className === badge.className + ' prr-label', variant: n.getAttribute('data-variant'), testid: n.getAttribute('data-testid') }; });
    assert.deepEqual(look, { before: 'Pending', same: true, variant: 'secondary', testid: null });
    assert.equal(await page.locator('.prr-under, .prr-row-actions').count(), 0, 'nothing is drawn under either comment');
    assert.equal(await page.locator('.prr-menu-item').count(), 0, 'and nothing in a menu until one opens');
    assert.equal(s.notice, '');
  } finally { await ctx.close(); }
});

test('React page: with no id from GitHub both are matched by file, line and opening words', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await openReact(ctx, WHOLE);
    const s = await state(page);
    assert.match(s.s, /^decorated 2 of 2/, JSON.stringify(s));
    assert.deepEqual(JSON.parse(s.decorated).by, { text: 2 }, 'the panel card has no diff around it: its file and line are read from its heading');
  } finally { await ctx.close(); }
});

test('React page: opening the three dots adds the four actions as copies of GitHub\'s own items, above Edit and Delete', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await dots(page, DIFF).click();
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await menuTexts(page), ['Copy link', 'Copy Markdown', 'Quote reply', '-', 'Reference in a new issue', '-'].concat(OWN, ['-', 'Edit', 'Delete']));
    const made = await page.evaluate(() => {
      const theirs = document.querySelector('#__primerPortalRoot__ li[role="menuitem"][id]');
      return Array.from(document.querySelectorAll('li.prr-menu-item')).map((n) => ({ key: n.dataset.prrItem, role: n.getAttribute('role'), tab: n.getAttribute('tabindex'), name: n.getAttribute('aria-label'),
        classes: n.className === theirs.className + ' prr-menu-item', id: n.id, ids: n.querySelectorAll('[id]').length, icon: n.querySelectorAll('svg').length, danger: n.getAttribute('data-variant'),
        height: Math.round(n.getBoundingClientRect().height) === Math.round(theirs.getBoundingClientRect().height) }));
    });
    assert.deepEqual(made.map((m) => m.key), ['prompt', 'note', 'editor', 'reason']);
    made.forEach((m, i) => assert.deepEqual([m.role, m.tab, m.name, m.classes, m.id, m.ids, m.icon, m.danger, m.height], ['menuitem', '-1', OWN[i], true, '', 0, 1, null, true], JSON.stringify(m)));
    assert.equal(await page.locator('li.prr-menu-divider').count(), 1, 'one divider of ours, a copy of GitHub\'s');
    assert.equal(await page.evaluate(() => new Set(Array.from(document.querySelectorAll('[id]')).map((n) => n.id)).size === document.querySelectorAll('[id]').length), true, 'no id is on the page twice');
    await S.shoot(page, 'kebab-react-light', '#__primerPortalRoot__ ul[role="menu"]');
  } finally { await ctx.close(); }
});

test('React page: the arrow keys walk GitHub\'s items and ours in the order shown, Enter and Space choose, and the menu closes with focus on the three dots', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    await S.grant(ctx);
    const page = await openReact(ctx);
    await page.bringToFront();
    await dots(page, DIFF).click();
    await page.waitForSelector('.prr-menu-item');
    const walked = [];
    for (let i = 0; i < 10; i++) { walked.push(await page.evaluate(() => document.activeElement.textContent.trim())); await page.keyboard.press('ArrowDown'); }
    assert.deepEqual(walked, ['Copy link', 'Copy Markdown', 'Quote reply', 'Reference in a new issue'].concat(OWN, ['Edit', 'Delete']));
    await S.item(page, 'Copy prompt to address').focus();
    await page.keyboard.press('Space');
    await S.said(page, 'Copied. Paste it into Claude.');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Address this review finding in packages\/vite\/src\/node\/plugins\/asset\.ts:30\n/);
    assert.deepEqual(await page.evaluate(() => [window.__fixture.isOpen(), document.querySelectorAll('.prr-menu-item').length, window.__fixture.chosen]), [false, 0, []], 'the menu closed, and no item of GitHub\'s was chosen');
    assert.equal(await focused(page), 'comment-header-hamburger', 'focus is back on the three dots');
    await page.keyboard.press('Enter');                                   // the three dots have focus: Enter opens the menu again
    await page.waitForSelector('.prr-menu-item');
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
    assert.equal(await focused(page), 'reason');
    await page.keyboard.press('Enter');
    await page.getByRole('region', { name: 'AI review reason' }).waitFor();
    assert.equal(await page.evaluate(() => window.__fixture.isOpen()), false);
    await page.waitForFunction(() => { const h = document.querySelector('.prr-under'); return h && h.shadowRoot.activeElement && h.shadowRoot.activeElement.matches('.panel'); });
  } finally { await ctx.close(); }
});

test('React page: a real click chooses an item once; the panel opens under that comment and Show reason becomes Hide reason', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await dots(page, DIFF).click();
    await S.item(page, 'Show reason').click();
    const panel = page.getByRole('region', { name: 'AI review reason' });
    await panel.waitFor();
    const where = await page.locator('.prr-under').evaluateAll((list) => list.map((h) => [h.dataset.prrSurface, h.dataset.prrOpen, !!h.closest('#r5000001'), !!h.closest('.markdown-body')]));
    assert.deepEqual(where, [['diff', 'reason', true, false]], 'one panel, inside the diff comment and outside the text React redraws');
    const text = await panel.innerText();
    assert.ok(text.includes('Name the function after what it returns') && text.includes(S.REASON), text);
    assert.ok(!text.includes('Flagged code'), 'the flagged code is the line the comment sits on: it is not quoted again');
    await S.shoot(page, 'kebab-react-reason-light', DIFF);
    await dots(page, DIFF).click();
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Note for the AI review', 'Open in Zed', 'Hide reason']);
    await S.item(page, 'Hide reason').click();
    await page.waitForFunction(() => !document.querySelector('.prr-under'));
    assert.equal(await page.evaluate(() => window.__fixture.isOpen()), false);
  } finally { await ctx.close(); }
});

test('React page: the Comments panel card has the same items, and what they open stays in the card', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await dots(page, PANEL).click();
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await S.items(page), OWN);
    await S.item(page, 'Note for the AI review').click();
    const box = page.getByRole('textbox', { name: 'Note for the AI review' });
    await box.waitFor();
    assert.deepEqual(await page.locator('.prr-under').evaluateAll((list) => list.map((h) => [h.dataset.prrSurface, !!h.closest('#paneldiscussion_r5000001')])), [['panel', true]]);
    await box.fill('From the panel.');
    await box.press('Control+Enter');
    await S.said(page, 'Note saved');
    await dots(page, DIFF).click();
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Edit note', 'Open in Zed', 'Show reason'], 'the note belongs to the finding: the diff comment\'s menu knows it too');
  } finally { await ctx.close(); }
});

test('React page: when React draws the open menu again our items come back once, in the same place', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await openReact(ctx);
    await dots(page, DIFF).click();
    await page.waitForSelector('.prr-menu-item');
    const before = await menuTexts(page);
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.__fixture.redraw());
      await page.waitForSelector('.prr-menu-item');
      await page.waitForTimeout(150);
      assert.deepEqual(await menuTexts(page), before, 'redraw ' + (i + 1));
    }
    await S.item(page, 'Show reason').click();
    await page.getByRole('region', { name: 'AI review reason' }).waitFor();
    assert.equal(await page.locator('.prr-under').count(), 1, 'the item still works after the redraws');
  } finally { await ctx.close(); }
});

test('React page: a comment typed by hand keeps GitHub\'s menu as it is', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await openReact(ctx, (h) => h.split('Check the result before using it.').join('Typed by hand, about nothing a review found.'));
    assert.equal((await state(page)).s, 'no-match');
    await dots(page, DIFF).click();
    await page.waitForSelector('#__primerPortalRoot__ ul[role="menu"]');
    await page.waitForTimeout(300);
    assert.deepEqual(await menuTexts(page), ['Copy link', 'Copy Markdown', 'Quote reply', '-', 'Reference in a new issue', '-', 'Edit', 'Delete']);
  } finally { await ctx.close(); }
});

test('React page: a menu with no item to copy says so in the menu and on the page, and never fails silently', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    // GitHub draws its items another way: the list is there, and none of its children is an item with a label
    const page = await openReact(ctx, (h) => h.split('role="menuitem"').join('role="option"'));
    assert.deepEqual(await labels(page, DIFF), ['AI review', 'Should address'], 'the labels do not depend on the menu');
    await dots(page, DIFF).click();
    await page.waitForSelector('.prr-menu-item');
    const miss = await page.locator('.prr-menu-item').evaluateAll((list) => list.map((n) => [n.dataset.prrItem, n.textContent, n.getAttribute('aria-disabled'), n.getAttribute('role')]));
    assert.deepEqual(miss, [['miss', 'AI review actions unavailable here', 'true', 'menuitem']]);
    assert.equal(await page.evaluate(() => document.querySelector('.prr-menu-item') === document.querySelector('#__primerPortalRoot__ ul[role="menu"]').lastElementChild), true, 'the last item');
    const s = await state(page);
    assert.equal(s.s, 'menu-miss', JSON.stringify(s));
    assert.match(s.d, /no item to copy/);
    await page.locator('.prr-menu-item').click({ force: true });           // Playwright will not click a disabled item unless told to
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.prr-under').count(), 0, 'it does nothing');
  } finally { await ctx.close(); }
});

// ---- the Conversation tab ------------------------------------------------------------------------------------------------------------

test('Conversation tab: the review-thread card gets the labels after Pending, matched by GitHub\'s comment id, and nothing under the comment', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await openCard(ctx);
    const s = await state(page);
    assert.match(s.s, /^decorated 1 of 1/, JSON.stringify(s));
    assert.deepEqual(JSON.parse(s.decorated).by, { id: 1 });
    assert.deepEqual(await labels(page, CONV), ['AI review', 'Should address']);
    const look = await page.locator(CONV + ' .prr-label').first().evaluate((n) => ({ before: n.previousElementSibling.textContent, classes: n.className, title: n.title }));
    assert.equal(look.before, 'Pending');
    assert.match(look.classes, /^Label /);
    assert.match(look.classes, /Label--secondary/);
    assert.ok(!/Label--warning/.test(look.classes));
    assert.equal(look.title, 'Added by an AI review');
    assert.equal(await page.locator('.prr-under, .prr-row-actions, .prr-notice').count(), 0);
    await S.shoot(page, 'kebab-conversation-light', CONV);
  } finally { await ctx.close(); }
});

test('Conversation tab: with no id from GitHub the card is matched by the file in its header, the last line of its hunk and the opening words', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await openCard(ctx, WHOLE);
    const s = await state(page);
    assert.match(s.s, /^decorated 1 of 1/, JSON.stringify(s));
    assert.deepEqual(JSON.parse(s.decorated).by, { text: 1 });
    const moved = await state(await openCard(ctx, (h) => WHOLE(h).split('data-line-number="30"').join('data-line-number="31"')));
    assert.equal(moved.s, 'no-match', 'another line is another comment');
  } finally { await ctx.close(); }
});

test('Conversation tab: the menu GitHub fetches on first open has our items at once, and again above Edit and Delete when the fetch lands', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    await S.grant(ctx);
    const page = await openCard(ctx);
    await page.bringToFront();
    assert.equal(await page.locator(CONV + ' details-menu > *').count(), 0, 'the menu is empty until it is opened, as on the live page');
    await page.locator(CONV + ' summary').click();
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await page.evaluate(() => [window.__fixture.loads, Array.from(document.querySelectorAll('.prr-menu-item')).map((n) => n.textContent)]), [0, OWN], 'before GitHub\'s own items are there');
    await page.waitForFunction(() => window.__fixture.loads === 1);
    await page.waitForTimeout(150);
    const menu = await page.locator(CONV + ' details-menu > *').evaluateAll((list) => list.map((n) => [n.textContent.trim(), n.className]));
    assert.deepEqual(menu.map((m) => m[0]), OWN.concat(['', 'Edit', 'Delete']));
    const edit = menu.find((m) => m[0] === 'Edit')[1].split(' ').filter((c) => !/^js-/.test(c)).join(' ');
    menu.slice(0, 4).forEach((m) => assert.equal(m[1], edit + ' prr-menu-item', 'Edit\'s classes without its js- hooks'));
    await S.shoot(page, 'kebab-conversation-menu-light', CONV);
    await S.item(page, 'Copy prompt to address').click();
    await S.said(page, 'Copied. Paste it into Claude.');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Address this review finding in packages\/vite\/src\/node\/plugins\/asset\.ts:30\n/);
    assert.deepEqual(await page.evaluate(() => [document.querySelector('details[open] > details-menu') !== null, document.activeElement.tagName, window.__fixture.chosen]), [false, 'SUMMARY', ['Copy prompt to address']]);
    assert.deepEqual(await page.locator('.prr-under').evaluateAll((list) => list.map((h) => [h.dataset.prrSurface, !!h.closest('#discussion_r5000001'), h.previousElementSibling.className.includes('js-comment-body') || !!h.previousElementSibling.querySelector('.js-comment-body')])), [['conversation', true, true]]);
  } finally { await ctx.close(); }
});

test('Conversation tab: Enter and Space choose an item once and close the menu; the note box takes typing', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const page = await openCard(ctx);
    await page.locator(CONV + ' summary').click();
    await page.waitForFunction(() => window.__fixture.loads === 1);
    await page.waitForTimeout(150);
    await S.item(page, 'Show reason').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('region', { name: 'AI review reason' }).waitFor();
    assert.equal(await page.locator('details[open] > details-menu').count(), 0);
    await page.locator(CONV + ' summary').click();
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Note for the AI review', 'Open in Zed', 'Hide reason']);
    await S.item(page, 'Note for the AI review').focus();
    await page.keyboard.press('Space');
    const box = page.getByRole('textbox', { name: 'Note for the AI review' });
    await box.waitFor();
    await page.waitForFunction(() => { const h = document.querySelector('.prr-under'); return h && h.shadowRoot.activeElement && h.shadowRoot.activeElement.tagName === 'TEXTAREA'; });
    await page.keyboard.type('r then e then a space');                   // letters GitHub binds to shortcuts on this page
    assert.equal(await box.inputValue(), 'r then e then a space');
    assert.equal(await page.locator('.prr-under .panel:not([hidden])').count(), 1, 'the note box replaced the reason: one panel at a time');
  } finally { await ctx.close(); }
});

test('Conversation tab: a comment whose words were edited is matched by its marker once GitHub has loaded the edit box', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const raw = 'Said another way.\n\n' + S.MARKER('f1');
    const page = await openCard(ctx, (h) => h.split('Check the result before using it.').join('Said another way.').replace('<body>', '<body><script>window.__fixtureRaw = ' + JSON.stringify(raw) + ';</script>'));
    assert.equal((await state(page)).s, 'no-match', 'nothing on the page ties the comment to a finding yet');
    await page.locator(CONV + ' summary').click();
    await page.waitForFunction(() => window.__fixture.loads === 1);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.prr-menu-item')).some((n) => n.textContent === 'Open in Zed'), null, { timeout: 15000 });
    assert.deepEqual(await S.items(page), OWN, 'the items arrive in the menu that is open');
    assert.deepEqual(await labels(page, CONV), ['AI review', 'Should address']);
    assert.deepEqual(JSON.parse((await state(page)).decorated).by, { marker: 1 });
  } finally { await ctx.close(); }
});

test('Conversation tab: a card that arrives later (Load more) is labelled, and its menu gets the items', { skip }, async () => {
  const ctx = await S.launch({ pending: BY_ID });
  try {
    const start = CARD.indexOf('<turbo-frame'), end = CARD.indexOf('</turbo-frame>') + '</turbo-frame>'.length;
    assert.ok(start > 0 && end > start, 'the fixture holds the card in a turbo-frame');
    const card = CARD.slice(start, end);
    const page = await openCard(ctx, (h) => h.slice(0, start) + '<div id="js-progressive-timeline-item-container"></div>' + h.slice(end));
    const quiet = await state(page);
    assert.deepEqual([quiet.s, quiet.d, quiet.notice], ['no-comments', 'conversation, no review comments', '']);
    await page.evaluate((html) => document.getElementById('js-progressive-timeline-item-container').insertAdjacentHTML('beforeend', html), card);
    await page.waitForSelector('.prr-label');
    assert.deepEqual(await labels(page, CONV), ['AI review', 'Should address']);
    await page.locator(CONV + ' summary').click();
    await page.waitForSelector('.prr-menu-item');
    assert.deepEqual(await S.items(page), OWN);
  } finally { await ctx.close(); }
});

test('Conversation tab: a comment typed by hand gets no label and its menu stays GitHub\'s', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await openCard(ctx, (h) => h.split('Check the result before using it.').join('Typed by hand.'));
    assert.equal((await state(page)).s, 'no-match');
    await page.locator(CONV + ' summary').click();
    await page.waitForFunction(() => window.__fixture.loads === 1);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('[class*="prr-"]').count(), 0);
  } finally { await ctx.close(); }
});
