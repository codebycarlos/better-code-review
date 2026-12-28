// Nothing happens before the person agrees: on the consent page for GitHub, and in a dialog before an AI is connected.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.ts');

const BASE = 'chrome-extension://' + H.extensionId();
const stored = (ctx: any, key: any) => ctx.serviceWorkers()[0].evaluate(async (k: any) => (await chrome.storage.local.get(k))[k], key);
const forget = (ctx: any, keys: any) => ctx.serviceWorkers()[0].evaluate((k: any) => chrome.storage.local.remove(k), keys);

test('before Agree the switch is off, and Agree turns it on', { skip: H.skip }, async () => {
  const ctx = await H.launch('light', 'none');
  try {
    await forget(ctx, ['prr.consent']);
    const panel = await ctx.newPage();
    await panel.goto(BASE + '/panel/panel.html');
    await panel.locator('#consent').waitFor();
    assert.equal(await panel.locator('#switch').isHidden(), true);
    assert.equal(await panel.evaluate(() => self.PRR_SWITCH.read()), false);

    const page = await ctx.newPage();
    await page.goto(BASE + '/consent/consent.html');
    await page.click('#agree');
    await page.locator('#done').waitFor();
    await page.locator('h1', { hasText: 'Better Code Review is on' }).waitFor();
    assert.equal((await stored(ctx, 'prr.consent')).version, 1);
    for (const gone of ['#agree', '#not-now', '#turn-on']) assert.equal(await page.locator(gone).isVisible(), false, gone);
    assert.equal(await page.getByRole('link', { name: 'set up the helper or an AI' }).getAttribute('href'), '../options/options.html#helper');
    await panel.locator('#switch').waitFor();
    assert.equal(await panel.locator('#consent').isHidden(), true);
  } finally { await ctx.close(); }
});

test('Connect asks first: Cancel connects nothing, Agree and connect saves the answer', { skip: H.skip }, async () => {
  const ctx = await H.launch('light', 'none');
  try {
    await forget(ctx, ['prr.consent.ai']);
    const page = await ctx.newPage();
    await page.goto(BASE + '/options/options.html');
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.evaluate(() => { document.querySelector<HTMLDetailsElement>('#extra')!.open = true; });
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
    await page.waitForFunction(() => document.getElementById('ai-status')!.textContent.startsWith('Not found.'));
    assert.equal((await stored(ctx, 'prr.consent.ai')).version, 1);
  } finally { await ctx.close(); }
});
