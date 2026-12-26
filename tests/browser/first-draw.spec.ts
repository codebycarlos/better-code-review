// The first draw on a pull request page never waits for the helper: here its read of the comments is held back until the test
// lets it go. Headless only, with a fake chrome object; nothing reaches GitHub.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const OPEN = S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8')).content_scripts[0];

function fake() {
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => { const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {}; if (done) done(out); return Promise.resolve(out); };
  const answer = (m: any) => {
    if (m.type !== 'row.op' || m.op !== 'pr_comments') return Promise.resolve({ ok: false, state: 'no-review' });
    if (m.fields.cached) return Promise.resolve({ ok: true, last: null, data: {} });
    return new Promise((resolve) => { (window as any).release = () => resolve({ ok: true, viewer: 'me', author: 'me', state: 'open', comments: [], data: {}, commands: 'ok' }); });
  };
  (window as any).chrome = {
    runtime: { id: 'fake', sendMessage: answer, getManifest: () => ({}), onMessage: event, getURL: (p: any) => p },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

test('Files changed draws its controls and a loading status before the helper answers', { skip: S.skip }, async () => {
  const browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const url = 'https://github.com/acme/widgets/pull/42/changes';
    await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: S.fixture('react-pending-real.html').replace('</body>', '<div><button type="button" class="x-ReviewMenuButton">Submit review</button></div></body>') }) : route.abort()));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate('(' + fake + ')()');
    for (const file of entry.js) await page.addScriptTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    await page.locator('.prr-loading').getByText('Loading comments').waitFor({ timeout: 5000 });
    assert.strictEqual(await page.locator('.prr-loading').getAttribute('role'), 'status');
    assert.ok(await page.locator('.prr-block').count() > 0, 'no comment has its controls');
    assert.strictEqual(await page.evaluate(() => typeof (window as any).release), 'function', 'the helper was not asked');
    await page.evaluate(() => (window as any).release());
    await page.locator('.prr-loading').waitFor({ state: 'detached', timeout: 5000 });
  } finally { await browser.close(); }
});
