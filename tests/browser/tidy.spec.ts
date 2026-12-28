// Which of GitHub's Copilot controls are hidden.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

test('GitHub\u2019s Copilot controls are hidden, except the one in the top bar', { skip: H.skip }, async () => {
  const browser = await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'] });
  const page = await browser.newPage();
  await page.setContent('<!doctype html><body><header class="AppHeader"><button id="top" aria-label="Open Copilot chat"></button></header><div><button id="other" aria-label="Open Copilot chat"></button></div></body>');
  await page.evaluate(() => { (window as any).PRR_SWITCH = { onGone() {}, gone: () => false }; });
  await page.addScriptTag({ content: fs.readFileSync(path.join(H.EXT, 'content', 'tidy-github.js'), 'utf8') });
  await page.waitForSelector('[data-prr-copilot]', { state: 'attached' });
  const hidden = await page.evaluate(() => ['top', 'other'].map((id) => !!document.getElementById(id)!.closest('[data-prr-copilot]')));
  assert.deepEqual(hidden, [false, true]);
  await browser.close();
});
