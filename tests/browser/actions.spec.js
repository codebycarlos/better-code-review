// The actions of a pending comment, in GitHub's own three-dot menu: Copy prompt to address, Note for the AI review, Open in <editor>, Show reason.
// This spec drives them on the classic Files changed markup (a details menu); tests/menu.spec.js does the same on the markup
// read from the live page (the React page, its Comments panel and the Conversation tab).
// Set PRR_PLAYWRIGHT, PRR_CHROME and PRR_SHOTS (a folder for screenshots).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./actions-support.js');

const { skip, REASON } = S;
const NAMES = ['Copy prompt to address', 'Note for the AI review', 'Open in Zed', 'Show reason'];
const active = (page) => page.evaluate(() => { let n = document.activeElement; while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement; return n ? (n.getAttribute('aria-label') || n.textContent.trim() || n.className) : ''; });
// The menu closes a moment after the item ran, as GitHub's own items do, so the test waits for it.
const menuClosed = (page) => page.waitForFunction(() => !document.querySelector('details[open] > details-menu'), null, { timeout: 5000 });

test('the comment gets two labels and no row; the menu holds the four actions above GitHub\'s own, in GitHub\'s classes', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await S.openRows(ctx);
    const labels = await page.locator('.prr-label').evaluateAll((list) => list.map((n) => ({ text: n.textContent, classes: n.className, after: n.previousElementSibling.textContent, title: n.title })));
    assert.deepEqual(labels.map((l) => l.text), ['AI review', 'Should address']);
    assert.equal(labels[0].after, 'Pending', 'straight after GitHub\'s own label');
    assert.match(labels[0].classes, /\bLabel\b/);
    assert.match(labels[0].classes, /Label--secondary/);
    assert.equal(labels[0].title, 'Added by an AI review');
    assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.prr-row-actions, .prr-actions, .prr-btn').length, document.querySelectorAll('.prr-under').length]), [0, 0], 'nothing under the comment');
    await S.openMenu(page);
    const menu = await page.locator('details[open] > details-menu > *').evaluateAll((list) => list.map((n) => ({ text: n.textContent.trim(), tag: n.tagName, role: n.getAttribute('role'), classes: n.className, type: n.type || '' })));
    assert.deepEqual(menu.map((m) => m.text), NAMES.concat(['', 'Edit', 'Delete']));
    menu.slice(0, 4).forEach((m) => { assert.equal(m.tag, 'BUTTON'); assert.equal(m.role, 'menuitem'); assert.equal(m.type, 'button'); assert.equal(m.classes, 'dropdown-item btn-link prr-menu-item', 'GitHub\'s classes, and none of its js- hooks'); });
    assert.match(menu[4].classes, /dropdown-divider/);
    assert.ok(!NAMES.includes('Copy comment'));
    await S.shoot(page, 'kebab-classic-light', 'details[open]');
  } finally { await ctx.close(); }
});

test('Copy prompt to address copies the helper\'s text, closes the menu, says so politely and gives focus back to the three dots', { skip }, async () => {
  const ctx = await S.launch();
  try {
    await S.grant(ctx);
    const page = await S.openRows(ctx);
    await page.bringToFront();
    await S.choose(page, 'Copy prompt to address');
    await S.said(page, 'Copied. Paste it into Claude.');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /^Address this review finding in packages\/vite\/src\/node\/plugins\/asset\.ts:30\n\nCheck the result before using it\./);
    assert.match(text, /\n\nTeam convention 1\.1: Names say what a value is\n/);
    assert.match(text, /\n\nFlagged code:\n```\nwithTrailingSlash\n```\n/);
    assert.match(text, /\n\nDo not change anything else\.\n$/);
    assert.ok(!/Convention:|General|Finding:|Where:/.test(text), text);
    assert.ok(!text.includes('pr-review:'), 'the marker is never copied');
    await menuClosed(page);
    assert.equal(await active(page), 'Show options', 'focus is back on the three dots');
    assert.deepEqual(await S.status(page).evaluate((n) => [n.getAttribute('role'), n.getAttribute('aria-live'), n.dataset.state]), [null, null, 'ok'], 'the line under the comment is not a live region');
    assert.deepEqual(await S.live(page), ['Copied. Paste it into Claude.'], 'one live region for the page reads it out');
    const region = await page.locator('.prr-live').evaluate((host) => { const n = host.shadowRoot.firstElementChild; return [host.parentElement.localName, n.getAttribute('role'), n.getAttribute('aria-live'), !!host.closest('#r5000001')]; });
    assert.deepEqual(region, ['body', 'status', 'polite', false], 'polite, on the page and outside the comment');
    assert.equal(await page.locator('.prr-under').evaluate((n) => n.previousElementSibling.classList.contains('js-comment-body')), true, 'the line sits under the comment\'s text');
  } finally { await ctx.close(); }
});

test('Enter and Space choose an item, once each, and the arrow keys walk our items and GitHub\'s in order', { skip }, async () => {
  const ctx = await S.launch();
  try {
    await S.grant(ctx);
    const page = await S.openRows(ctx);
    await page.bringToFront();
    await S.openMenu(page);
    await S.item(page, 'Show reason').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('region', { name: 'AI review reason' }).waitFor();
    await menuClosed(page);
    await S.openMenu(page);
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Note for the AI review', 'Open in Zed', 'Hide reason'], 'the item now closes the panel');
    await S.item(page, 'Hide reason').focus();
    await page.keyboard.press('Space');
    await page.waitForFunction(() => !document.querySelector('.prr-under') && !document.querySelector('details[open] > details-menu'));
    assert.equal(await active(page), 'Show options');
  } finally { await ctx.close(); }
});

test('Note for the AI review opens a box under the comment only when chosen, saves through the helper, and the menu then says Edit note', { skip }, async () => {
  const ctx = await S.launch();
  try {
    await S.grant(ctx);
    const page = await S.openRows(ctx);
    await page.bringToFront();
    assert.equal(await page.locator('.prr-under').count(), 0);
    await S.choose(page, 'Note for the AI review');
    const box = page.getByRole('textbox', { name: 'Note for the AI review' });
    await box.waitFor();
    await page.waitForFunction(() => { const h = document.querySelector('.prr-under'); return h && h.shadowRoot.activeElement && h.shadowRoot.activeElement.tagName === 'TEXTAREA'; });
    // typing stays in the box: a key listener of the page (GitHub's single-key shortcuts) hears none of it
    await page.evaluate(() => { window.__keys = 0; document.addEventListener('keydown', () => { window.__keys++; }); });
    await page.keyboard.type('Keep the old name; ');
    assert.equal(await page.evaluate(() => window.__keys), 0, 'no key reached the page');
    await box.fill('Keep the old name; <img src=x onerror="window.__pwned=1"> is just text.');
    await page.getByRole('button', { name: 'Save note' }).click();
    await S.said(page, 'Note saved');
    assert.equal(await page.locator('.prr-under .panel:not([hidden])').count(), 0, 'the box closed');
    await S.shoot(page, 'kebab-note-light');
    await S.openMenu(page);
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Edit note', 'Open in Zed', 'Show reason']);
    await S.item(page, 'Copy prompt to address').click();
    await S.said(page, 'Copied. Paste it into Claude.');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /My note for you:\nKeep the old name; <img src=x onerror="window\.__pwned=1"> is just text\./);
    assert.equal(await page.evaluate(() => window.__pwned), undefined);
    assert.equal(await page.locator('.prr-under img').count(), 0);
    assert.ok(fs.readdirSync(path.join(ctx.prrReviews)).filter((n) => n.startsWith('vite-18185-review')).length, 'the note is kept beside the review');
  } finally { await ctx.close(); }
});

test('a saved note is in the box on the next load, an empty save removes it, Escape closes the box and returns focus', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await S.openRows(ctx);
    await S.choose(page, 'Note for the AI review');
    await page.getByRole('textbox', { name: 'Note for the AI review' }).fill('first');
    await page.getByRole('textbox', { name: 'Note for the AI review' }).press('Control+Enter');
    await S.said(page, 'Note saved');
    await page.reload();
    await page.waitForSelector('.prr-label');
    await S.openMenu(page);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.prr-menu-item')).some((n) => n.textContent === 'Edit note'), null, { timeout: 15000 });
    await S.item(page, 'Edit note').click();
    const box = page.getByRole('textbox', { name: 'Note for the AI review' });
    await page.waitForFunction(() => document.querySelector('.prr-under').shadowRoot.querySelector('textarea').value === 'first');
    await box.fill('');
    await page.getByRole('button', { name: 'Save note' }).click();
    await S.said(page, 'Note removed');
    await S.choose(page, 'Note for the AI review');
    await box.waitFor();
    await box.press('Escape');
    assert.equal(await page.locator('.prr-under .panel:not([hidden])').count(), 0, 'closed');
    assert.equal(await active(page), 'Show options', 'focus is back on the three dots');
  } finally { await ctx.close(); }
});

test('Open in <editor> is named after the editor in the settings, sends the path and line, and the editor opens there', { skip }, async () => {
  const kit = S.editorKit();
  const ctx = await S.launch({ editor: kit });
  try {
    const page = await S.openRows(ctx);
    await S.openMenu(page);
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Note for the AI review', 'Open in editor', 'Show reason'], 'an editor the extension has no name for is "editor"');
    await S.item(page, 'Open in editor').click();
    await S.said(page, 'Opened in your editor');
    for (let i = 0; i < 100 && !fs.existsSync(kit.log); i++) await page.waitForTimeout(100);   // the editor is a separate process: wait for its file
    assert.equal(fs.readFileSync(kit.log, 'utf8').trim(), path.join(kit.checkout, S.ASSET) + ':30');
  } finally { await ctx.close(); }
});

const NO_CLONE = 'No local clone of vitejs/vite was found under ~/Code. Clone it under ~/Code.';

test('a failure says what went wrong and what to do next, in orange and never red, and stays until it is dismissed', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await S.openRows(ctx);
    await S.choose(page, 'Open in Zed');
    await S.said(page, NO_CLONE);
    const rgb = await page.locator('.prr-under .prr-error-text').evaluate((n) => getComputedStyle(n).color.match(/\d+/g).map(Number));
    const [r, g, b] = rgb;
    assert.ok(r > g && g > b && g > 60, 'orange: ' + rgb);
    assert.deepEqual(await S.live(page), [NO_CLONE], 'the page\'s live region reads it out');
    assert.equal(await S.failure(page).evaluate((n) => n.querySelectorAll('[role], [aria-live]').length), 0, 'no second live region under the comment');
    await S.shoot(page, 'kebab-warn-light');
    await page.waitForTimeout(9500);
    assert.equal(await page.locator('.prr-under .prr-error-text').innerText(), NO_CLONE, 'still there after the 9 seconds it used to last');
    const dismiss = page.getByRole('button', { name: 'Dismiss message' });
    const size = await dismiss.boundingBox();
    assert.ok(size.width >= 24 && size.height >= 24, 'a 24px target: ' + JSON.stringify(size));
    await dismiss.click();
    assert.equal(await page.locator('.prr-under').count(), 0, 'nothing is left under the comment');
    assert.equal(await active(page), 'Show options', 'focus is back on the three dots');
    assert.deepEqual(await S.live(page), ['']);
  } finally { await ctx.close(); }
});

test('a failure goes when the next action succeeds, and Escape dismisses it from the keyboard', { skip }, async () => {
  const ctx = await S.launch();
  try {
    await S.grant(ctx);
    const page = await S.openRows(ctx);
    await page.bringToFront();
    await S.choose(page, 'Open in Zed');
    await S.said(page, NO_CLONE);
    await S.choose(page, 'Copy prompt to address');
    await S.said(page, 'Copied. Paste it into Claude.');
    assert.equal(await S.failure(page).isVisible(), false, 'the failure went with the success');
    await S.choose(page, 'Open in Zed');
    await S.said(page, NO_CLONE);
    await page.getByRole('button', { name: 'Dismiss message' }).focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.prr-under').count(), 0);
    assert.equal(await active(page), 'Show options');
  } finally { await ctx.close(); }
});

test('Show reason opens a panel with the team rule and the reason, and quotes the code only when it is not the commented line', { skip }, async () => {
  // f1 quotes withTrailingSlash, which line 30 of the saved page holds; f10 quotes text that is not on its line
  const F10 = S.pending({ id: 5000010, line: 31, text: 'Ten.', raw: 'Ten.\n\n' + S.MARKER('f10') });
  const ctx = await S.launch();
  try {
    const page = await S.openRows(ctx, [S.F1, F10]);
    const before = ctx.pages().length;
    await S.choose(page, 'Show reason', 0);
    const panel = page.getByRole('region', { name: 'AI review reason' });
    await panel.waitFor();
    assert.equal(ctx.pages().length, before, 'no new tab');
    const text = await panel.innerText();
    assert.equal(await panel.locator('h4').innerText(), 'Team convention 1.1: Names say what a value is', 'the first line says what the finding rests on');
    for (const part of ['Name the function after what it returns', 'In this change', REASON]) assert.ok(text.includes(part), part);
    assert.ok(!text.includes('Flagged code'), 'the commented line is already above the comment');
    assert.ok(!/Why it was kept|Convention:|General|The convention|Why it exists|Final check/.test(text), 'a part with no text is left out: ' + text);
    await S.shoot(page, 'kebab-reason-light');
    const close = panel.getByRole('button', { name: 'Close reason' });
    const size = await close.boundingBox();
    assert.ok(size.width >= 24 && size.height >= 24, 'a 24px target: ' + JSON.stringify(size));
    await close.click();
    assert.equal(await page.locator('.prr-under').count(), 0, 'nothing is left under the comment');
    assert.equal(await active(page), 'Show options', 'focus is back on the three dots');
    await S.choose(page, 'Show reason', 1);
    const second = await page.getByRole('region', { name: 'AI review reason' }).innerText();
    assert.ok(second.includes('Flagged code') && second.includes('this text is not on that line'), second);
  } finally { await ctx.close(); }
});

const LONG_RULE = 'Every exported function states its return type. '.repeat(12).trim();

test('Show reason with every field: the rule in three lines with Show more, why it exists and the second look in words; Escape closes it', { skip }, async () => {
  const ctx = await S.launch({ report: (data) => {
    data.meta.title = 'ABC-12: Count page views';
    Object.assign(data.findings.find((f) => f.id === 'f1'), { basis: 'team_rule', rule_id: '3.8', section: 'TypeScript', rule_title: 'Explicit return types', convention: 'Annotate the return type of callbacks',
      convention_text: LONG_RULE, convention_why: 'A reader sees what a function gives back without opening it.', reason: '', verifier_outcome: 'downgraded', verifier_reason: 'Only one caller reads the value.' });
  } });
  try {
    const page = await S.openRows(ctx);
    await S.choose(page, 'Show reason');
    const panel = page.getByRole('region', { name: 'AI review reason' });
    await panel.waitFor();
    assert.equal(await panel.locator('h4').innerText(), 'Team convention 3.8: Explicit return types');
    assert.equal(await panel.locator('.prr-reason-section').innerText(), 'TypeScript');
    assert.equal(await panel.locator('.prr-reason-detail').innerText(), 'Annotate the return type of callbacks');
    assert.deepEqual(await panel.locator('dt').allInnerTexts(), ['The convention', 'Why it exists', 'Final check']);
    assert.equal(await panel.locator('dd[data-part="second"]').innerText(), 'Lowered by the Final check. Only one caller reads the value.');
    const rule = panel.locator('dd[data-part="rule"] p');
    const more = panel.getByRole('button', { name: 'Show more' });
    const short = (await rule.boundingBox()).height;
    assert.ok(short <= 62, 'three lines of 20px: ' + short);
    assert.equal(await more.getAttribute('aria-expanded'), 'false');
    await S.shoot(page, 'kebab-reason-full-light');
    await more.click();
    assert.ok((await rule.boundingBox()).height > short, 'the whole rule shows');
    assert.equal(await panel.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.prr-under').count(), 0, 'Escape closed the panel');
    assert.equal(await active(page), 'Show options', 'focus is back on the three dots');
    await S.choose(page, 'Show reason');
    await panel.waitFor();
    assert.equal(await more.getAttribute('aria-expanded'), 'false', 'opened again, the rule is back to three lines');
    assert.ok((await rule.boundingBox()).height <= 62);
  } finally { await ctx.close(); }
});

test('a finding with no rule says Reviewer\'s judgement, a ticket finding names the ticket, and an empty one has no Show reason', { skip }, async () => {
  const F2 = S.pending({ id: 5000002, line: 4, text: 'Two.', raw: 'Two.\n\n' + S.MARKER('f2') });
  const F10 = S.pending({ id: 5000010, line: 31, text: 'Ten.', raw: 'Ten.\n\n' + S.MARKER('f10') });
  const ctx = await S.launch({ report: (data) => {
    data.meta.title = 'ABC-12: Count page views';
    const none = { convention: 'General', rule_title: '', rule_id: '', reason: '' };
    Object.assign(data.findings.find((f) => f.id === 'f1'), none, { kind: 'observation' });
    Object.assign(data.findings.find((f) => f.id === 'f2'), none, { kind: 'ticket', ticket_status: 'missing' });
    Object.assign(data.findings.find((f) => f.id === 'f10'), none, { kind: 'observation', quote: '', verifier_outcome: 'confirmed' });
  } });
  try {
    const page = await S.openRows(ctx, [F2, S.F1, F10]);
    await S.openMenu(page, 1);
    assert.deepEqual(await S.items(page), ['Copy prompt to address', 'Note for the AI review', 'Open in Zed'], 'nothing to show, so no item');
    await page.keyboard.press('Escape');
    await S.choose(page, 'Show reason', 0);
    const ticket = page.getByRole('region', { name: 'AI review reason' });
    assert.equal(await ticket.locator('h4').innerText(), 'Ticket: ABC-12');
    assert.ok((await ticket.innerText()).includes('The ticket asks for this and the change does not do it.'));
    await ticket.getByRole('button', { name: 'Close reason' }).click();
    await S.choose(page, 'Show reason', 2);
    const judged = page.getByRole('region', { name: 'AI review reason' });
    assert.equal(await judged.locator('h4').innerText(), 'Reviewer\'s judgement');
    assert.deepEqual(await judged.locator('dt').allInnerTexts(), ['Final check']);
    assert.equal(await judged.locator('dd').innerText(), 'Confirmed by a second reviewer.');
    assert.ok(!/General|Convention:|Team convention/.test(await judged.innerText()));
  } finally { await ctx.close(); }
});

test('asking again when the tab is shown again: a comment deleted on GitHub drops its labels', { skip }, async () => {
  const ctx = await S.launch();
  try {
    const page = await S.openRows(ctx);
    assert.equal(await page.locator('.prr-label').count(), 2);
    await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => document.documentElement.dataset.prrRefreshed === '1');
    assert.equal(await page.locator('.prr-label').count(), 2, 'still there');
    await page.evaluate(() => { document.querySelector('#r5000001').closest('tr').remove(); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => document.documentElement.dataset.prrRefreshed === '2');
    assert.equal(await page.locator('.prr-label').count(), 0);
  } finally { await ctx.close(); }
});

test('review text in the reason panel stays text: markup in a rule, a headline or a reason draws nothing and runs nothing', { skip }, async () => {
  const BAD = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';
  const ctx = await S.launch({ report: (data) => {
    const f = data.findings.find((x) => x.id === 'f1');
    f.convention = 'Naming ' + BAD;
    f.rule_title = 'Title ' + BAD;
    f.reason = 'Reason ' + BAD;
  } });
  try {
    const page = await S.openRows(ctx);
    await S.choose(page, 'Show reason');
    const panel = page.getByRole('region', { name: 'AI review reason' });
    await panel.waitFor();
    const text = await panel.innerText();
    for (const part of ['Naming <img src=x onerror=', 'Title <img src=x onerror=', 'Reason <img src=x onerror=']) assert.ok(text.includes(part), part + ' shows as typed: ' + text);
    assert.equal(await panel.locator('img, script').count(), 0, 'no element was made from review text');
    assert.equal(await page.evaluate(() => window.__pwned), undefined, 'nothing ran');
  } finally { await ctx.close(); }
});

test('everything is built with textContent only, and a page script cannot choose an item', { skip }, async () => {
  for (const file of ['actions.js', 'decorate.js', 'menu.js', 'under.js', 'submit.js']) {
    const code = fs.readFileSync(path.join(S.EXT, 'content', file), 'utf8');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function/.test(code), file);
  }
  const ctx = await S.launch();
  try {
    const page = await S.openRows(ctx);
    await S.openMenu(page);
    await page.evaluate(() => {
      const item = document.querySelector('.prr-menu-item');
      item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.prr-under').count(), 0, 'a click or a key press the page made itself does nothing');
  } finally { await ctx.close(); }
});

test('the build keeps the panel in a closed shadow root: a script of the page cannot read it', { skip }, async () => {
  const ctx = await S.launch({ asShipped: true });
  try {
    const page = await S.openRows(ctx);
    await S.choose(page, 'Show reason');
    await page.waitForSelector('.prr-under[data-prr-open="reason"]', { state: 'attached' });
    const seen = await page.evaluate(() => { const host = document.querySelector('.prr-under'); return { root: host.shadowRoot, text: host.textContent, kids: host.children.length }; });
    assert.deepEqual(seen, { root: null, text: '', kids: 0 });
    await S.choose(page, 'Open in Zed');
    await page.waitForSelector('.prr-under[data-prr-said="error"]', { state: 'attached' });
    const live = await page.evaluate(() => Array.from(document.querySelectorAll('.prr-live')).map((host) => ({ root: host.shadowRoot, text: host.textContent, kids: host.children.length })));
    assert.deepEqual(live, [{ root: null, text: '', kids: 0 }], 'the live region is closed to the page too');
  } finally { await ctx.close(); }
});

test('a review with no tier words shows High, Medium or Low: High in the attention colour, the others neutral, and none when it has neither', { skip }, async () => {
  const F2 = S.pending({ id: 5000002, line: 4, text: 'Two.', raw: 'Two.\n\n' + S.MARKER('f2') });
  const F10 = S.pending({ id: 5000010, line: 31, text: 'Ten.', raw: 'Ten.\n\n' + S.MARKER('f10') });
  const ctx = await S.launch({ report: (data) => {
    data.comments.forEach((c) => { c.nitpick = false; });
    Object.assign(data.findings.find((f) => f.id === 'f1'), { tier: 'High', severity: '' });
    Object.assign(data.findings.find((f) => f.id === 'f2'), { tier: '', severity: 'Medium' });
    Object.assign(data.findings.find((f) => f.id === 'f10'), { tier: '', severity: '' });
  } });
  try {
    const page = await S.openRows(ctx, [F2, S.F1, F10]);
    const labels = await page.locator('.prr-label[data-prr-label="severity"]').evaluateAll((list) => list.map((n) => [n.dataset.prrFinding, n.textContent, Array.from(n.classList).filter((c) => /^Label--/.test(c)).join(' ')]));
    assert.deepEqual(labels, [['f2', 'Medium', 'Label--secondary'], ['f1', 'High', 'Label--attention']]);
    assert.equal(await page.locator('.prr-label[data-prr-label="origin"]').count(), 3, 'each comment keeps its AI review label');
  } finally { await ctx.close(); }
});

test('dark theme', { skip: skip ? skip : (S.SHOTS ? false : 'set PRR_SHOTS to take screenshots') }, async () => {
  const ctx = await S.launch({ colorScheme: 'dark' });
  try {
    const page = await S.openRows(ctx);
    await S.openMenu(page);
    await S.shoot(page, 'kebab-classic-dark', 'details[open]');
    await S.item(page, 'Show reason').click();
    await page.getByRole('region', { name: 'AI review reason' }).waitFor();
    await S.shoot(page, 'kebab-reason-dark');
    await S.choose(page, 'Note for the AI review');
    await S.shoot(page, 'kebab-note-dark');
  } finally { await ctx.close(); }
});

// A pending comment that an earlier review of the pull request added: its marker names that review, and every action asks about it.
const EARLIER = 'vite-18185-earlier';
const EARLIER_KEY = 'vitejs/vite#18185@1111aaaa2222';
function saveEarlier(dir) {
  const folder = path.join(dir, EARLIER);
  fs.mkdirSync(folder);
  const meta = { owner: 'vitejs', repo: 'vite', pr: 18185, title: 'An earlier title', head_sha: '1111aaaa2222' + '0'.repeat(28) };
  const findings = [{ id: 'f1', rank: 1, path: S.ASSET, line: 30, tier: 'fix', headline: 'An earlier finding with the id of a newer one', reason: 'The earlier reason.' }];
  const comments = [{ finding: 'f1', path: S.ASSET, line: 30, side: 'RIGHT', body: 'An earlier comment.' }];
  fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify({ review_key: EARLIER_KEY, meta, verdict: { decision: 'Comment', counts: {} }, findings, comments }));
  fs.writeFileSync(path.join(folder, 'start.json'), JSON.stringify({ repo: 'vitejs/vite', pr: '18185', mode: 'background' }));
  fs.utimesSync(path.join(folder, 'start.json'), 1.75e9, 1.75e9);
}

test('a comment from an earlier review keeps the menu: the reason, the note and the fix prompt are the earlier review\'s, not the newer one\'s', { skip }, async () => {
  const ctx = await S.launch();
  try {
    saveEarlier(ctx.prrReviews);
    await S.grant(ctx);
    const marker = '<!-- pr-review:1 review=' + EARLIER_KEY + ' finding=f1 -->';
    const old = S.pending({ id: 6000001, line: 30, text: 'An earlier comment.', raw: 'An earlier comment.\n\n' + marker });
    const page = await S.openRows(ctx, [old]);
    await page.bringToFront();
    assert.deepEqual(await page.locator('.prr-label').evaluateAll((list) => list.map((n) => n.textContent)), ['AI review', 'Should address', 'Older review']);
    await S.openMenu(page);
    assert.deepEqual(await S.items(page), NAMES);
    await S.item(page, 'Show reason').click();
    const panel = page.getByRole('region', { name: 'AI review reason' });
    await panel.waitFor();
    const text = await panel.innerText();
    assert.ok(text.includes('The earlier reason.'), text);
    assert.ok(!text.includes(REASON), 'the newer review has a finding with the same id, and its reason is not the one shown');
    await panel.getByRole('button', { name: 'Close reason' }).click();
    await S.choose(page, 'Note for the AI review');
    await page.getByRole('textbox', { name: 'Note for the AI review' }).fill('Kept from the earlier review.');
    await page.getByRole('button', { name: 'Save note' }).click();
    await S.said(page, 'Note saved');
    assert.match(fs.readFileSync(path.join(ctx.prrReviews, EARLIER, 'notes.json'), 'utf8'), /Kept from the earlier review\./, 'the note is kept beside the earlier review');
    assert.equal(fs.existsSync(path.join(ctx.prrReviews, 'vite-18185-review', 'notes.json')), false, 'and not beside the newer one');
    await S.choose(page, 'Copy prompt to address');
    await S.said(page, 'Copied. Paste it into Claude.');
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(prompt, /\n\nAn earlier comment\.\n\nMy note for you:/, 'the words of the earlier review\'s comment');
    assert.match(prompt, /Kept from the earlier review\./);
  } finally { await ctx.close(); }
});
