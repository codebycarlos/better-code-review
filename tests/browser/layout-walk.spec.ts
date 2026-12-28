// Every saved page, wide and narrow: our controls keep a gap from edges and each other, nothing overlaps, no line stops half way,
// and Copy prompt is the one component.
'use strict';
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const H = require('./harness.ts');
const index = require('./fixture-index.ts');
const { faults } = require('./layout-faults.ts');

const ROOT = path.resolve(__dirname, '..', '..');
const WIDTHS = [1000, 400];
const PRIMER = ['primitives/dist/css/functional/themes/light.css', 'primitives/dist/css/functional/size/size.css', 'css/dist/buttons.css'];

describe('layout', { concurrency: true }, () => {

test('every saved page keeps the layout rules', { skip: H.skip, timeout: 600000 }, async (t: import('node:test').TestContext) => {
  const ctx = await H.launch('light');
  t.after(() => ctx.close());
  const found: string[] = [];
  const work = index.rows().filter((r: { file: string; url: string }) => r.file.endsWith('.html') && r.url !== '-');
  async function worker() {
    for (let row = work.shift(); row; row = work.shift()) {
      const page = await ctx.newPage();
      await page.setViewportSize({ width: WIDTHS[0], height: 900 });
      const url = 'https://github.com' + row.url.replace('owner/repo', 'acme/widgets'), file = row.file;
      await page.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: H.fixture(file) }) : route.abort()));
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      // a saved page has none of GitHub's CSS: give its buttons Primer's, so ours are judged beside them
      for (const sheet of PRIMER) await page.addStyleTag({ path: path.join(ROOT, 'node_modules', '@primer', sheet) });
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(400);
        (await page.evaluate(faults, true)).forEach((f: string) => found.push(file + ' @' + width + ': ' + f));
      }
      await page.close();
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  assert.equal(found.length, 0, found.sort().join('\n'));
});
});
