// The shared dialog, button and toast (ui/confirm.ts, ui/kit.ts, ui/toast.ts), on the preferences page: presses that repeat,
// where the focus goes, line breaks, words said while a dialog is open, and links to a heading.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.ts');

const URL = 'chrome-extension://' + H.extensionId() + '/options/options.html';

async function withPage(run: (page: any) => Promise<void>) {
  const ctx = await H.launch('light');
  try {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      chrome.runtime.sendNativeMessage = (() => {}) as any;
      // the dialog's shadow root is closed: open it, to read it
      const real = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (o) { return real.call(this, Object.assign({}, o, { mode: 'open' })); };
    });
    await page.goto(URL);
    await page.waitForFunction(() => Boolean(self.PRRUI.confirm) && document.querySelector('#ai-prompt'));
    await run(page);
  } finally { await ctx.close(); }
}
// a button at the top that opens a dialog, and what each answer was
const opener = (page: any, more = '') => page.evaluate((redraw: string) => {
  const box = document.createElement('div');
  box.id = 'box';
  const draw = () => { const b = self.PRRUI.kit.button('Ask', { 'data-act': 'ask' }); b.addEventListener('click', ask); box.replaceChildren(b); };
  const ask = async (event: Event) => {
    const asked = self.PRRUI.confirm.ask({ title: 'Go on?', lines: ['one\n  two\n\nthree'], confirmLabel: 'Go on', opener: event.currentTarget as Element });
    if (redraw) draw();
    (window as any).answers = ((window as any).answers || []).concat(await asked);
  };
  draw();
  document.body.prepend(box);
}, more);
const dialog = (page: any) => page.locator('[data-prr-confirm] dialog');
const active = (page: any) => page.evaluate(() => (document.activeElement as HTMLElement).dataset.act || document.activeElement!.id || document.activeElement!.localName);

test('Enter held down opens one dialog and does not cancel it', { skip: H.skip }, () => withPage(async (page) => {
  await opener(page);
  await page.focus('[data-act="ask"]');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await dialog(page).count(), 1);
  assert.equal(await page.evaluate(() => (window as any).answers), undefined);
  await page.keyboard.press('Enter');
  await dialog(page).waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => (window as any).answers), [false]);
}));

test('a double click on the opener leaves the dialog open, and one press outside closes it', { skip: H.skip }, () => withPage(async (page) => {
  await opener(page);
  await page.dblclick('[data-act="ask"]');
  assert.equal(await dialog(page).count(), 1);
  await page.mouse.click(5, 5);
  await dialog(page).waitFor({ state: 'detached' });
}));

test('the same question asked twice at once opens one dialog', { skip: H.skip }, () => withPage(async (page) => {
  await page.evaluate(() => { const ask = () => self.PRRUI.confirm.ask({ title: 'Go on?' }); ask(); ask().then((yes) => { (window as any).second = yes; }); });
  assert.equal(await dialog(page).count(), 1);
  await page.waitForFunction(() => (window as any).second === false);
}));

test('a greyed button keeps the focus and does nothing, and once() takes one press', { skip: H.skip }, () => withPage(async (page) => {
  await page.evaluate(() => {
    const { button, once } = self.PRRUI.kit;
    const made = button('Save', { id: 'one' });
    (window as any).runs = 0;
    made.addEventListener('click', () => once(made, () => { (window as any).runs += 1; return new Promise((done) => { (window as any).done = done; }); }));
    document.body.prepend(made);
  });
  await page.click('#one');
  await page.focus('#one');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => (window as any).runs), 1);
  assert.equal(await active(page), 'one');
  await page.evaluate(() => (window as any).done());
  await page.waitForFunction(() => !document.getElementById('one')!.hasAttribute('aria-disabled'));
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => (window as any).runs), 2);
}));
