// The buttons beside GitHub's own, at the top of the pull request: same height, and a gap
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const URL_ = 'https://github.com/acme/widgets/pull/42/files';
const ext = S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8')).content_scripts[0];
let browser: import('playwright').Browser;
test.after(async () => { if (browser) await browser.close(); });

// a saved page with comments, under GitHub's saved toolbar, at GitHub's two button sizes and with no space between items
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const page = (height: any) => fixture('classic-files-pending.html').replace(/<body[^>]*>/, (body: any) => body + fixture('classic-files-header.html').replace(/^[\s\S]*<body[^>]*>|<\/body>[\s\S]*$/g, '')) +
  '<style>.diffbar,.pr-review-tools{display:flex;align-items:center}.diffbar-item{margin:0}.js-reviews-toggle{box-sizing:border-box;height:' + height + 'px;margin:0}</style>';

for (const [height, ours] of [[28, 28], [32, 32]]) {
  test('beside a ' + height + 'px button ours is ' + ours + 'px with 8px between', { skip: S.skip }, async () => {
    if (!browser) browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
    const tab = await browser.newPage();
    const errors: string[] = [];
    tab.on('pageerror', (e) => errors.push(e.message));
    tab.on('console', (m) => errors.push(m.text()));
    await tab.route('**/*', (route: import('playwright').Route) => (route.request().url() === URL_ ? route.fulfill({ contentType: 'text/html', body: page(height) }) : route.abort()));
    await tab.goto(URL_);
    await tab.evaluate(() => {
      const event = { addListener() {}, removeListener() {} };
      const get = (keys: any, done: any) => { if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); } const out = Array.isArray(keys) || typeof keys !== 'object' ? {} : Object.assign({}, keys); if (done) done(out); return Promise.resolve(out); };
      const reply = (m: any) => (m.type === 'row.op' && m.op === 'pr_comments'
        ? { ok: true, viewer: 'me', author: 'sam-k', state: 'open', comments: [], data: {}, commands: 'ok' } : { ok: false, state: 'no-review' });
      (window as any).chrome = {
        runtime: { id: 'fake', sendMessage: (m: any, done: any) => { if (done) setTimeout(() => done(reply(m)), 10); return Promise.resolve(reply(m)); }, getManifest: (() => ({})) as any, onMessage: (event as any), getURL: (p: any) => p },
        storage: { local: { get: get as any, set: async () => {} }, sync: { get: get as any, set: async () => {} }, onChanged: (event as any) }
      };
    });
    for (const file of entry.js) await tab.addScriptTag({ content: fs.readFileSync(path.join(ext, file), 'utf8') });
    for (const file of entry.css) await tab.addStyleTag({ content: fs.readFileSync(path.join(ext, file), 'utf8') });
    const button = tab.locator('.prr-page-actions button').first();
    await button.waitFor({ timeout: 5000 }).catch(async (e) => {
      console.log('errors', errors, await tab.evaluate(() => [location.href, document.querySelector('.diffbar')!.innerHTML.slice(0, 600), self.PRR && Object.keys(self.PRR)]));
      throw e;
    });
    const [mine, theirs] = [await button.boundingBox(), await tab.locator('.js-reviews-toggle').boundingBox()];
    assert.equal(mine!.height, ours);
    assert.equal(Math.round(theirs!.x - (mine!.x + mine!.width)), 8);
    if (process.env.PRR_SHOTS) await tab.screenshot({ path: path.join(process.env.PRR_SHOTS, 'toolbar-' + height + '.png'), clip: { x: 700, y: 0, width: 580, height: 80 } });
    await tab.close();
  });
}
