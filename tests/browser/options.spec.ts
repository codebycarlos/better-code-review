// The preferences page:
// saving the review request, and the helper card.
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

test('Preferences shows where the helper keeps things, saves the reviews folder and opens the log', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const asked: any[] = ((self as any).asked = []);
      (chrome.runtime as any).sendNativeMessage = (_name: string, msg: any, done: (reply: object) => void) => {
        asked.push(msg);
        const hello = { v: msg.v, ok: true, host_version: '1.2.3', install_folder: '~/helper', log_file: '~/helper.log', reviews_folder: '~/reviews', github: 'ok' };
        done(msg.op === 'set_reviews_folder' ? { v: msg.v, ok: true, saved: true, reviews_folder: msg.folder || '~/reviews' }
          : msg.op === 'open_logs' ? { v: msg.v, ok: true, opened: false, path: '~/helper.log' } : hello);
      };
    });
    await page.goto(URL);
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    await page.locator('#card-version', { hasText: '1.2.3' }).waitFor();
    await page.locator('#reviews-folder').fill('~/elsewhere');
    await page.locator('#reviews-form button[type="submit"]').click();
    await page.getByText('Saved. Nothing already there was moved.').waitFor();
    await page.locator('#open-logs').click();
    await page.getByText('Could not open the log. It is at ~/helper.log.').waitFor();
    assert.equal(await page.evaluate(() => (self as any).asked.find((m: any) => m.op === 'set_reviews_folder').folder), '~/elsewhere');
  } finally {
    await ctx.close();
  }
});
