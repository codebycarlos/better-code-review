// The status dropdown on its own: what each kind of comment offers, and which handler each choice calls.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

let browser: any;
after(async () => { await browser?.close(); });

async function draw(data: object, { handlers = ['resolve', 'unresolve'] } = {}) {
  browser ??= await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'] });
  const page = await browser.newPage({ viewport: { width: 700, height: 600 } });
  await page.setContent('<!doctype html><body></body>');
  for (const name of ['kit', 'markdown', 'styles', 'menu', 'copy-prompt', 'set-status', 'comment-block']) await page.addScriptTag({ content: fs.readFileSync(path.join(H.EXT, 'ui', name + '.js'), 'utf8') });
  await page.evaluate(({ data, handlers }: any) => {
    const calls: unknown[] = (window as any).calls = [];
    const on: any = {};
    for (const name of ['set', ...handlers]) on[name] = (...args: unknown[]) => calls.push([name, ...args]);
    document.head.append(PRRUI.kit.el('style', {}, PRRUI.styles));
    document.body.append(PRRUI.commentBlock.footer(data, on)!.root);
  }, { data, handlers });
  const status = page.locator('[data-act="status"]');
  return {
    page, status, calls: () => page.evaluate(() => (window as any).calls),
    choices: async () => { await status.click(); return page.locator('[role="menuitemradio"] .prr-menu-label').allInnerTexts(); },
    choose: async (name: string) => { await status.click(); await page.getByRole('menuitemradio', { name, exact: true }).click(); }
  };
}
const posted = { kind: 'posted', submitted: true, canResolve: true };

test('a pending comment offers Needs work and Ready', { skip: H.skip }, async () => {
  const at = await draw({ kind: 'pending', status: null, canResolve: false });
  assert.deepEqual(await at.choices(), ['Needs work', 'Ready', 'Resolved']);
  const last = at.page.getByRole('menuitemradio', { name: 'Resolved', exact: true });
  assert.equal(await last.getAttribute('aria-disabled'), 'true');
  assert.equal(await last.locator('.prr-menu-hint').innerText(), 'Available after you submit your review');
  await at.page.close();
});

test('a submitted one offers Open, Addressed and Resolved, and each calls its own handler', { skip: H.skip }, async () => {
  const at = await draw(posted);
  assert.equal(await at.status.innerText(), 'Status: Open');
  assert.deepEqual(await at.choices(), ['Open', 'Addressed', 'Resolved']);
  await at.page.keyboard.press('Escape');
  await at.choose('Open');
  await at.choose('Addressed');
  await at.choose('Resolved');
  assert.deepEqual(await at.calls(), [['set', 'addressed'], ['resolve']]);
  assert.equal(await at.status.innerText(), 'Status: Open', 'a choice draws nothing until the data changes');
  assert.ok(await at.status.evaluate((n: Element) => n === document.activeElement), 'focus is back on the button');
  await at.page.close();
});

test('Resolved is disabled, with why, when GitHub offers none', { skip: H.skip }, async () => {
  for (const [data, options] of [[{ ...posted, canResolve: false }, {}], [posted, { handlers: [] }]] as const) {
    const at = await draw(data, options as {});
    assert.deepEqual(await at.choices(), ['Open', 'Addressed', 'Resolved']);
    const last = at.page.getByRole('menuitemradio', { name: 'Resolved', exact: true });
    assert.equal(await last.getAttribute('aria-disabled'), 'true');
    assert.equal(await last.locator('.prr-menu-hint').innerText(), 'GitHub doesn\u2019t let you resolve this thread');
    await last.click({ force: true });
    assert.deepEqual(await at.calls(), []);
    await at.page.close();
  }
});

test('Open and Addressed on a resolved thread unresolve it', { skip: H.skip }, async () => {
  const at = await draw({ ...posted, kind: 'waiting', resolved: true, status: 'addressed' });
  assert.equal(await at.status.innerText(), 'Status: Resolved');
  assert.equal(await at.page.locator('.prr-actions > *').count(), 1, 'only the status is left');
  await at.status.click();
  assert.deepEqual(await at.page.locator('.prr-menu-hint').allInnerTexts(), ['Unresolves this on GitHub', 'Unresolves on GitHub. Private to you', 'Everyone sees this on GitHub']);
  await at.page.keyboard.press('Escape');
  await at.choose('Open');
  await at.choose('Addressed');
  assert.deepEqual(await at.calls(), [['unresolve', null], ['unresolve', 'addressed']]);
  await at.page.close();
});

test('a resolved thread you cannot unresolve has the word and no button', { skip: H.skip }, async () => {
  const at = await draw({ ...posted, resolved: true, canResolve: false });
  assert.equal(await at.status.count(), 0);
  assert.equal(await at.page.locator('.prr-state-done').innerText(), 'Resolved');
  await at.page.close();
});

test('nothing can be chosen while GitHub is asked', { skip: H.skip }, async () => {
  const at = await draw({ ...posted, busy: true });
  await at.status.click();
  await at.page.getByRole('menuitemradio', { name: 'Resolved' }).click({ force: true });
  assert.deepEqual(await at.calls(), []);
  await at.page.close();
});

test('every Resolve of GitHub’s is covered, one it has not shown yet included', { skip: H.skip }, async () => {
  browser ??= await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'] });
  const page = await browser.newPage();
  await page.setContent('<div id="card"><button aria-label="Resolve conversation">✓</button><div hidden><button>Resolve conversation</button></div></div>');
  await page.addScriptTag({ content: 'self.PRR = { anchors: { resolve: {}, header: { resolveButton: (b) => /^(un)?resolve( conversation)?$/i.test(b.getAttribute("aria-label") || b.textContent.trim()) ? b : null } } };' });
  await page.addScriptTag({ content: fs.readFileSync(path.join(H.EXT, 'content', 'anchors', 'resolve.js'), 'utf8') });
  const seen = await page.evaluate(() => {
    const R = (window as any).PRR.anchors.resolve, card = document.getElementById('card')!;
    R.cover(card, true);
    card.querySelector('div')!.hidden = false;
    const shown = [...card.querySelectorAll('button')].filter((b) => b.getClientRects().length && !R.covered(b)).length;
    card.firstElementChild!.remove();
    R.cover(card, false);
    card.querySelector('div')!.hidden = true;
    return { shown, offered: !!R.state(card) };
  });
  assert.deepEqual(seen, { shown: 0, offered: true });
  await page.close();
});

test('after GitHub refuses, only its own button offers Resolve', { skip: H.skip }, async () => {
  const at = await draw({ ...posted, failed: true });
  assert.deepEqual(await at.choices(), ['Open', 'Addressed']);
  await at.page.close();
});

test('a Resolve GitHub names after its file and line is still GitHub\u2019s Resolve', { skip: H.skip }, async () => {
  const fs = require('node:fs'), path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../../extension/content/anchors/header.js'), 'utf8');
  const pattern = new RegExp(source.match(/return name && \/(.+)\/i\.test/)[1], 'i');
  for (const name of ['Resolve', 'Resolve conversation', 'Resolve in src/a.ts, line 52', 'Unresolve conversation in src/a b.ts, lines 3 to 9']) assert.ok(pattern.test(name), name);
  for (const name of ['22 unresolved. Expand comments', 'Resolve in a moment', 'Resolved']) assert.ok(!pattern.test(name), name);
});
