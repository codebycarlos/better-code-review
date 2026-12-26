// Our toolbar buttons beside GitHub's in each of its four layouts: same height, a gap, no overlap, review button last.
// PRR_SHOTS saves a picture of each.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const S = require('./harness.ts');
const L = require('./layout.ts');

const FROM = process.env.PRR_EXT_DIR || S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(FROM, 'manifest.json'), 'utf8')).content_scripts[0];
const ORIGIN = 'https://github.com/acme/widgets/pull/42';

function fake() {
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => { if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); } const out = Array.isArray(keys) || typeof keys !== 'object' ? {} : Object.assign({}, keys); if (done) done(out); return Promise.resolve(out); };
  const answer = (m: any) => (m.op === 'pr_comments' ? { ok: true, viewer: 'me', author: 'me', state: 'open', comments: [{ id: 1, node_id: 'N1', mine: true, pending: true, ai: true, body: 'A made-up comment.', resolved: false, old: false, author: 'me', review: 'r1', finding: 'f1', thread: 'T1', path: 'src/a.ts', line: 12 }], data: {}, commands: 'ok' }
    : m.keys ? { ok: true, review: { key: 'r1' }, findings: [] } : { ok: false, state: 'no-review' });
  (window as any).chrome = {
    runtime: { id: 'fake', sendMessage: (m: any, done: any) => { const reply = answer(m); if (done) setTimeout(() => done(reply), 10); return Promise.resolve(reply); }, getManifest: () => ({}), onMessage: event, getURL: (p: any) => p },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

let browser: any, variants: any;
test.before(async () => {
  variants = await import(pathToFileURL(path.resolve(__dirname, '..', '..', 'stories', 'variants.ts')).href);
  browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
});
test.after(async () => { if (browser) await browser.close(); });

async function load(name: string, scheme: any) {
  const { suffix, body } = variants.VARIANTS[name];
  const page = await browser.newPage({ viewport: { width: 1280, height: 600 }, colorScheme: scheme });
  page.setDefaultTimeout(8000);
  const url = ORIGIN + suffix;
  const html = '<!DOCTYPE html><html data-color-mode="' + scheme + '"><head><meta name="user-login" content="me"><meta name="color-scheme" content="' + scheme + '"><style>body{margin:0;font:14px/1.5 -apple-system,sans-serif}' + variants.VARIANT_CSS + '</style></head><body>' + body + '</body></html>';
  await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate('(' + fake + ')()');
  for (const file of entry.js) await page.addScriptTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
  for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
  await page.waitForTimeout(900);
  return page;
}

for (const name of ['classic Files changed', 'new Files changed', 'Conversation', 'Overview']) {
  test(name + ': our buttons match GitHub\'s height, keep a gap and leave the review button last', async () => {
    const wrong = [];
    for (const scheme of ['light', 'dark']) {
      const page = await load(name, scheme);
      const spec = variants.VARIANTS[name];
      for (const width of [1280, 400]) {
        await page.setViewportSize({ width, height: 600 });
        await page.waitForTimeout(400);
        if (process.env.PRR_SHOTS) await page.screenshot({ path: path.join(process.env.PRR_SHOTS, [name.replace(/ /g, '-'), scheme, width].join('_') + '.png'), clip: { x: 0, y: 0, width, height: 200 } });
        try {
          const ours = page.locator('.prr-page-actions button:visible');
          const count = await ours.count();
          // on a narrow Files changed bar our buttons leave rather than make GitHub's bar taller
          if (!count && width === 400 && /Files changed/.test(name) && await page.evaluate(() => (document.querySelector('.prr-page-actions') as HTMLElement)!.style.display === 'none')) continue;
          assert.ok(count > 0, 'our buttons are drawn');
          const height = (await page.locator(spec.theirs[0]).boundingBox()).height;
          const parts: any = {};
          for (let i = 0; i < count; i++) {
            assert.equal((await ours.nth(i).boundingBox()).height, height, 'button ' + i + ' height');
            parts['our button ' + i] = ours.nth(i);
          }
          spec.theirs.forEach((selector: string, i: number) => { parts['GitHub button ' + i] = page.locator(selector); });
          await L.apart(parts, 8);
          // a narrow Files changed bar drops Copy prompt before it grows
          if (!(width === 400 && /Files changed/.test(name))) assert.ok(count > 1, 'Copy prompt and Actions are both drawn');
          for (let i = 1; i < count; i++) {
            const a = await ours.nth(i - 1).boundingBox(), b = await ours.nth(i).boundingBox();
            if (a.y === b.y) assert.equal(b.x - a.x - a.width, 8, 'the gap between our buttons');
          }
          if (spec.last) {
            const last = await page.locator(spec.last).boundingBox();
            for (let i = 0; i < count; i++) {
              const box = await ours.nth(i).boundingBox();
              if (box.y < last.y + last.height && box.y + box.height > last.y) assert.ok(box.x + box.width <= last.x, 'the review button is furthest right');
            }
          }
          await L.fits(page, width);
        } catch (e: any) { wrong.push(scheme + ' ' + width + ': ' + e.message); }
      }
      await page.close();
    }
    assert.deepEqual(wrong, []);
  });
}

test('Overview: the comment block and the AI review reviewer row are drawn', async () => {
  const page = await load('Overview', 'light');
  await page.evaluate(() => {
    const thread = document.createElement('div');
    thread.innerHTML = '<div class="ReviewThreadContainer__x" id="discussion_r1" data-marker-navigation-comment-id="N1"><div class="ReviewThreadInnerContainer__x"><div data-testid="comment-header"><a>me</a> <span data-testid="pending-badge">Pending</span></div></div><div class="ReviewThreadWrapper__x"><div class="BodyHTMLContainer__x"><div><div class="markdown-body">A made-up comment.</div></div></div></div></div>';
    document.body.appendChild(thread);
  });
  await page.waitForTimeout(900);
  assert.equal(await page.locator('#discussion_r1 [data-prr-block]').count(), 1, 'the block under the comment');
  assert.equal(await page.locator('section[aria-label="Reviewers"] .prr-rr-host').count(), 1, 'the reviewer row');
  await page.close();
});
