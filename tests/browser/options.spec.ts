// The preferences page with no helper:
// saving the review request.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.ts');

const URL = 'chrome-extension://' + H.extensionId() + '/options/options.html';
const skip = H.skip;

test('Preferences saves the review request', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const open = async () => {
      const page = await ctx.newPage();
      await page.goto(URL);
      await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      return page;
    };
    const page = await open();
    await page.locator('#prompt-review').fill('Look at {{pr_url}}');
    await page.locator('#prompt-review-save').click();
    await page.locator('#prompt-review-save', { hasText: 'Saved' }).waitFor();
    assert.equal(await (await open()).locator('#prompt-review').inputValue(), 'Look at {{pr_url}}');
  } finally {
    await ctx.close();
  }
});
