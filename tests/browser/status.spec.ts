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
  const at = await draw({ kind: 'pending', status: null, canResolve: true });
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

test('New reply shows on Addressed only, and the button is described by it', { skip: H.skip }, async () => {
  const at = await draw({ ...posted, status: 'addressed', newReply: true });
  assert.equal(await at.status.innerText(), 'Status: Addressed');
  assert.equal(await at.page.locator('#' + await at.status.getAttribute('aria-describedby')).innerText(), 'New reply');
  await at.page.close();
  const open = await draw({ ...posted, newReply: true });
  assert.equal(await open.page.locator('.prr-tag-new').count(), 0);
  await open.page.close();
});

test('nothing can be chosen while GitHub is asked', { skip: H.skip }, async () => {
  const at = await draw({ ...posted, busy: true });
  await at.status.click();
  await at.page.getByRole('menuitemradio', { name: 'Resolved' }).click({ force: true });
  assert.deepEqual(await at.calls(), []);
  await at.page.close();
});

test('New reply goes to a new line with the status it is about', { skip: H.skip }, async () => {
  const at = await draw({ kind: 'waiting', draft: true, submitted: true, canResolve: true, status: 'addressed', newReply: true });
  for (let width = 700; width >= 200; width -= 20) {
    await at.page.setViewportSize({ width, height: 600 });
    const [tag, status] = [await at.page.locator('.prr-tag-new').boundingBox(), await at.status.boundingBox()];
    assert.ok(Math.abs(tag!.y + tag!.height / 2 - status!.y - status!.height / 2) <= 1 && tag!.x < status!.x, width + 'px');
  }
  await at.page.close();
});
