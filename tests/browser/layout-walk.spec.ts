// Every Storybook story and every saved page: our controls keep a gap from edges and each other, nothing overlaps or leaves
// the page, no line stops half way, Copy prompt is the one component, and nothing throws.
'use strict';
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const H = require('./harness.ts');
const tmp = require('./tmp.ts');
const index = require('./fixture-index.ts');
const { faults } = require('./layout-faults.ts');

const ROOT = path.resolve(__dirname, '..', '..');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
// the list of stories to approve is a page of links, not a part of the product
const SKIPPED = /^to-approve/;
const WIDTHS = [1000, 400];
const PRIMER = ['primitives/dist/css/functional/themes/light.css', 'primitives/dist/css/functional/size/size.css', 'css/dist/buttons.css'];

async function built() {
  const out = tmp.mk('prr-storybook-');
  execFileSync(path.join(ROOT, 'node_modules', '.bin', 'storybook'), ['build', '--quiet', '-o', out], { cwd: ROOT, stdio: 'pipe' });
  const server = http.createServer((req: any, res: any) => {
    const file = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(out) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const entries = Object.values(JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8')).entries) as { id: string; type: string }[];
  return { server, origin: 'http://127.0.0.1:' + server.address().port, ids: entries.filter((e) => e.type === 'story' && !SKIPPED.test(e.id)).map((e) => e.id) };
}

describe('layout', { concurrency: true }, () => {
test('every story keeps the layout rules and throws nothing', { skip: H.skip, timeout: 600000 }, async (t: import('node:test').TestContext) => {
  const { server, origin, ids } = await built();
  const browser = await H.playwright.chromium.launch({ executablePath: H.chromePath, headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  assert.ok(ids.length > 50, ids.length + ' stories');
  const found: string[] = [];
  const queue = ids.flatMap((id) => WIDTHS.map((width) => ({ id, width })));
  await Promise.all(Array.from({ length: 8 }, async () => {
    const page = await browser.newPage();
    let errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { id, width } = next;
      errors = [];
      await page.setViewportSize({ width, height: 800 });
      await page.goto(origin + '/iframe.html?viewMode=story&id=' + id);
      try {
        await page.waitForFunction(() => {
          const root = document.getElementById('storybook-root')!;
          return /sb-show-errordisplay/.test(document.body.className) || (root.firstElementChild && (!root.querySelector('.gh-comment, [data-story-top]') || root.querySelector('[data-story-drawn]')));
        }, undefined, { timeout: 15000 });
      } catch { errors.push('never drawn'); }
      await page.waitForTimeout(500);
      if (await page.evaluate(() => /sb-show-errordisplay/.test(document.body.className))) errors.push(await page.locator('.sb-errordisplay').innerText());
      // the story's data holds a convention, so its box must be drawn
      if (id === '5a-1-comment-blocks--status-ready' && !await page.locator('.prr-convention').count()) errors.push('no convention box');
      errors.concat(await page.evaluate(faults, false)).forEach((f: string) => found.push(id + ' @' + width + ': ' + f.slice(0, 300)));
    }
    await page.close();
  }));
  assert.equal(found.length, 0, found.sort().join('\n'));
});

test('every saved page keeps the layout rules', { skip: H.skip, timeout: 600000 }, async (t: import('node:test').TestContext) => {
  const ctx = await H.launch('light');
  t.after(() => ctx.close());
  const found: string[] = [];
  for (const row of index.rows().filter((r: { file: string; url: string }) => r.file.endsWith('.html') && r.url !== '-')) {
    for (const width of WIDTHS) {
      const page = await ctx.newPage();
      await page.setViewportSize({ width, height: 900 });
      const url = 'https://github.com' + row.url.replace('owner/repo', 'acme/widgets');
      await page.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: H.fixture(row.file) }) : route.abort()));
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      // a saved page has none of GitHub's CSS: give its buttons Primer's, so ours are judged beside them
      for (const sheet of PRIMER) await page.addStyleTag({ path: path.join(ROOT, 'node_modules', '@primer', sheet) });
      (await page.evaluate(faults, true)).forEach((f: string) => found.push(row.file + ' @' + width + ': ' + f));
      await page.close();
    }
  }
  assert.equal(found.length, 0, found.sort().join('\n'));
});
});
