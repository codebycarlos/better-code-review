// One accessibility check: axe over what the extension draws on every saved page.
// Environment: PRR_PLAYWRIGHT, PRR_CHROME, PRR_AXE (the path of axe.min.js; default: the root node_modules/axe-core).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const H = require('./harness.ts');
const index = require('./fixture-index.ts');

const AXE = String(process.env.PRR_AXE ?? require.resolve('axe-core/axe.min.js'));
const RULES = ['wcag2a', 'wcag2aa', 'wcag22aa', 'best-practice'];
const OURS = '[data-prr-block], [data-prr-row], [class*="prr-"]';

test('what we draw on the saved pages has no serious accessibility violation', { skip: H.skip, timeout: 600000 }, async (t: import('node:test').TestContext) => {
  const ctx = await H.launch('light');
  t.after(() => ctx.close());
  const source = fs.readFileSync(AXE, 'utf8');
  const found: string[] = [];
  let checked = 0;
  const work = index.rows().filter((r: { file: string; url: string }) => r.file.endsWith('.html') && r.url !== '-');
  async function worker() {
    for (let row = work.shift(); row; row = work.shift()) {
      const page = await ctx.newPage();
      const url = 'https://github.com' + row.url.replace('owner/repo', 'acme/widgets'), file = row.file;
      await page.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: H.fixture(file) }) : route.abort()));
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      if (await page.locator(OURS).count()) {
        checked += 1;
        await page.addScriptTag({ content: source });
        const bad = await page.evaluate(async ([ours, rules]: [string, string[]]) => {
          const result = await (window as any).axe.run({ include: [ours] }, { runOnly: { type: 'tag', values: rules } });
          return result.violations.filter((v: any) => v.impact === 'serious' || v.impact === 'critical')
            .map((v: any) => v.id + ' ' + v.nodes.map((n: any) => n.target.join(' ')).join(', '));
        }, [OURS, RULES]);
        bad.forEach((b: string) => found.push(file + ': ' + b));
      }
      await page.close();
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  assert.ok(checked > 0, 'something of ours was drawn');
  assert.equal(found.length, 0, found.sort().join('\n'));
});
