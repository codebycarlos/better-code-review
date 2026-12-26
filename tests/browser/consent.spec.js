// Nothing happens before the person agrees: on the consent page for GitHub, and in a dialog before an AI is connected.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

const BASE = 'chrome-extension://' + H.extensionId();
const stored = (ctx, key) => ctx.serviceWorkers()[0].evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
const forget = (ctx, keys) => ctx.serviceWorkers()[0].evaluate((k) => chrome.storage.local.remove(k), keys);

test('before Agree the switch is off, and Agree turns it on', { skip: H.skip }, async () => {
  const ctx = await H.launch('light', 'none');
  try {
    await forget(ctx, ['prr.consent']);
    const popup = await ctx.newPage();
    await popup.goto(BASE + '/popup/popup.html');
    await popup.locator('#consent').waitFor();
    assert.equal(await popup.locator('#switch').isHidden(), true);
    assert.equal(await popup.evaluate(() => self.PRR_SWITCH.read()), false);

    const page = await ctx.newPage();
    await page.goto(BASE + '/consent/consent.html');
    await page.click('#agree');
    await page.locator('#done').waitFor();
    await page.locator('h1', { hasText: 'Better Code Review is on' }).waitFor();
    assert.equal((await stored(ctx, 'prr.consent')).version, 1);
    await popup.locator('#switch').waitFor();
    assert.equal(await popup.locator('#consent').isHidden(), true);
  } finally { await ctx.close(); }
});

test('Connect asks first: Cancel connects nothing, Agree and connect saves the answer', { skip: H.skip }, async () => {
  const ctx = await H.launch('light', 'none');
  try {
    await forget(ctx, ['prr.consent.ai']);
    const page = await ctx.newPage();
    await page.goto(BASE + '/options/options.html');
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.click('.opt-group-name');
    await page.click('[aria-controls="panel-ai"]');
    await page.check('#ai-kind-other');
    await page.fill('#ai-name', 'Nobody');
    const dialog = page.locator('[data-prr-confirm="open"]');

    await page.click('#ai-connect');
    assert.match(await dialog.getAttribute('data-prr-dialog'), /^Connect your AI\? \| When you press an AI button/);
    await page.keyboard.press('Enter');          // focus starts on Cancel
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await stored(ctx, 'prr.consent.ai'), undefined);
    assert.equal(await page.locator('#ai-status').innerText(), '');

    await page.click('#ai-connect');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('ai-status').textContent.startsWith('Not found.'));
    assert.equal((await stored(ctx, 'prr.consent.ai')).version, 1);
  } finally { await ctx.close(); }
});
