// Every kind of button looks different at rest, under the pointer and while pressed.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const H = require('./harness.ts');

const file = (name: string) => path.join(H.EXT, name);
const face = (button: any) => button.evaluate((n: any) => getComputedStyle(n).backgroundColor);

async function looks(page: import('playwright').Page, button: any) {
  await page.mouse.move(0, 0);
  const rest = await face(button);
  await button.hover();
  const hover = await face(button);
  await page.mouse.down();
  const pressed = await face(button);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  return [rest, hover, pressed];
}

async function onBlank(scheme: any, run: any) {
  const browser = await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'], headless: false });
  try {
    const page = await browser.newPage({ colorScheme: scheme });
    await page.addInitScript(() => {
      const real = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function () { return real.call(this, { mode: 'open' }); };
    });
    await page.route('**/*', (route: import('playwright').Route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' }));
    await page.goto('https://blank.test/');
    await run(page);
  } finally { await browser.close(); }
}

for (const scheme of ['light', 'dark']) {
  test('dialog buttons have their own rest, hover and pressed looks, ' + scheme, { skip: H.skip }, async () => {
    await onBlank(scheme, async (page: import('playwright').Page) => {
      for (const part of ['ui/kit.js', 'ui/confirm.js']) await page.addScriptTag({ path: file(part) });
      for (const danger of [false, true]) {
        await page.evaluate((red: any) => { self.PRRUI.confirm.ask({ danger: red }); }, danger);
        for (const name of ['button.no', 'button.go']) {
          assert.equal(new Set(await looks(page, page.locator(name))).size, 3, name + (danger ? ' danger' : ''));
        }
        await page.keyboard.press('Escape');
        await page.locator('[data-prr-confirm]').waitFor({ state: 'detached' });
      }
    });
  });

  test('side panel and Preferences buttons have their own rest, hover and pressed looks, ' + scheme, { skip: H.skip }, async () => {
    await onBlank(scheme, async (page: import('playwright').Page) => {
      await page.addStyleTag({ path: file('ui/base.css') });
      for (const kind of ['', 'primary', 'danger', 'danger-solid']) {
        await page.evaluate((k: any) => { document.body.innerHTML = '<button class="prrui-btn" style="transition:none" data-kind="' + k + '">Press</button>'; }, kind);
        assert.equal(new Set(await looks(page, page.locator('button'))).size, 3, kind || 'default');
      }
    });
  });
}
