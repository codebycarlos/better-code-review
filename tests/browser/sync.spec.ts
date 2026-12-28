// The service worker runs the sync for a `sync.pull` row op: what an agent set on the helper's side lands in this browser.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.ts');
const S = require('./helper-stand-in.ts');

test('the agent\'s status is pulled in, and Preferences says once where the copy is', { skip: H.skip }, async () => {
  const ctx = await H.launch();
  try {
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(S.install, { shared: { PRRC_a: { fields: { status: { v: 'ready', by: 'agent' } } } } });
    const page = await ctx.newPage();
    await page.addInitScript(() => { chrome.runtime.sendNativeMessage = (((_name: any, _msg: any, cb: any) => cb({ v: 2, ok: true, commands: 'ok' })) as any); });
    await page.goto('chrome-extension://' + H.extensionId() + '/options/options.html');
    const reply = await page.evaluate(() => chrome.runtime.sendMessage({ v: 2, type: 'row.op', op: 'sync.pull', fields: { owner: 'acme', repo: 'widgets', pr: 42 } }));
    assert.deepEqual(reply.agent, ['PRRC_a status']);
    const note = page.locator('#shared-note');
    await note.waitFor();
    await page.locator('#shared-note-close').click();
    await page.reload();
    await page.locator('#version').filter({ hasText: 'Version' }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(await note.isVisible(), false);
  } finally { await ctx.close(); }
});
