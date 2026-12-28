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

test('line breaks in a line are shown', { skip: H.skip }, () => withPage(async (page) => {
  await opener(page);
  await page.click('[data-act="ask"]');
  assert.equal(await dialog(page).locator('.body p').innerText(), 'one\n  two\n\nthree');
}));

test('the focus returns to the opener, also when it was drawn again', { skip: H.skip }, async () => {
  for (const redraw of ['', 'yes']) {
    await withPage(async (page) => {
      await opener(page, redraw);
      await page.focus('[data-act="ask"]');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      await dialog(page).waitFor({ state: 'detached' });
      assert.equal(await active(page), 'ask');
    });
  }
});

test('an opener that is gone leaves the focus beside where it was', { skip: H.skip }, () => withPage(async (page) => {
  await opener(page);
  await page.focus('[data-act="ask"]');
  await page.keyboard.press('Enter');
  await page.evaluate(() => document.querySelector('[data-act="ask"]')!.replaceWith('Done'));
  await page.keyboard.press('Escape');
  await dialog(page).waitFor({ state: 'detached' });
  assert.equal(await active(page), 'box');
}));

test('Export first says what happened inside the dialog, where it can be read', { skip: H.skip }, () => withPage(async (page) => {
  await page.evaluate(() => { document.getElementById('h-data')!.closest('details')?.setAttribute('open', ''); });
  await page.click('#delete-data');
  await dialog(page).getByRole('button', { name: 'Export first' }).click();
  await dialog(page).getByRole('status').getByText('Exported.', { exact: true }).waitFor();
  assert.equal(await page.locator('.prrui-toast[data-open]').count(), 0);
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  // with no dialog open the toast is back
  await page.click('#export');
  await page.locator('.prrui-toast[data-open]').getByText('Exported.').waitFor();
}));

test('words said while a dialog works wait for the page', { skip: H.skip }, () => withPage(async (page) => {
  await page.evaluate(() => { self.PRRUI.confirm.ask({ title: 'Go on?', confirmLabel: 'Go on', run: async () => { self.PRRUI.toast.show('Could not do it.', 'error'); } }); });
  await dialog(page).getByRole('button', { name: 'Go on' }).click();
  await page.locator('.prrui-toast[data-open]').getByText('Could not do it.').waitFor();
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

test('every link to a heading opens its row and moves the focus there', { skip: H.skip }, () => withPage(async (page) => {
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true' || document.getElementById('version')!.textContent);
  const links = await page.evaluate(() => [...new Set(Array.from(document.querySelectorAll('a[href^="#h-"]'), (a) => a.getAttribute('href')!))]);
  assert.ok(links.includes('#h-file'));
  for (const href of links) {
    await page.evaluate((to: string) => {
      const fold = document.querySelector(to)!.closest('details');
      if (fold) fold.open = false;
      (document.querySelector('a[href="' + to + '"]') as HTMLElement).click();
    }, href);
    assert.equal(await active(page), href.slice(1));
    assert.ok(await page.locator(href).isVisible());
  }
  await page.evaluate(() => { location.hash = '#ai'; });
  await page.waitForFunction(() => document.activeElement!.id === 'h-ai');
}));
