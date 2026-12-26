// ui/markdown.js: text becomes paragraphs, lists, code and links, and markup in it stays text.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

let browser: any, page: any;
before(async () => {
  if (H.skip) return;
  browser = await H.playwright.chromium.launch({ headless: true, executablePath: H.chromePath });
  page = await browser.newPage();
  await page.addScriptTag({ content: fs.readFileSync(path.join(H.EXT, 'ui', 'markdown.js'), 'utf8') });
});
after(() => browser && browser.close());
const html = (text: string) => page.evaluate((t: import('node:test').TestContext) => self.PRRUI.markdown(t).innerHTML, text);
const CASES = [
  ['one-character code', '`^` and `~`', '<p><code>^</code> and <code>~</code></p>'],
  ['a wrapped paragraph', 'one\ntwo\n\nthree', '<p>one two</p><p>three</p>'],
  ['a nested list', '- a\n  - b\n- c', '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>'],
  ['bold that wraps in a bullet', '- **one\n  two** x', '<ul><li><strong>one two</strong> x</li></ul>'],
  ['numbers after bullets', '- a\n\n1. b\n2. c', '<ul><li>a</li></ul><ol start="1"><li>b</li><li>c</li></ol>'],
  ['a paragraph after a list', '- a\n\nb', '<ul><li>a</li></ul><p>b</p>'],
  ['emphasis, not inside a word', '_a_ snake_case_name 2 * 3 * 4', '<p><em>a</em> snake_case_name 2 * 3 * 4</p>'],
  ['a relative link', '[docs](../a.md)', '<p>docs</p>'],
  ['a script link', '[x](javascript:alert)', '<p>x</p>'],
  ['markup', '<img src=x onerror=y>', '<p>&lt;img src=x onerror=y&gt;</p>'],
  ['a fence keeps its text', '```ts\n**a** <b>\n  c\n```', '<pre tabindex="0"><code>**a** &lt;b&gt;\n  c</code></pre>'],
  ['a table', '| a | b |\n|---|---|\n| `x` | y |', '<div class="prr-md-table" tabindex="0"><table><tr><th>a</th><th>b</th></tr><tr><td><code>x</code></td><td>y</td></tr></table></div>']
];
for (const [name, text, want] of CASES) test(name, { skip: H.skip }, async () => assert.equal(await html(text), want));

test('an https link opens in a new tab without the opener', { skip: H.skip }, async () => {
  assert.equal(await html('[a](https://example.com/x)'), '<p><a href="https://example.com/x" target="_blank" rel="noopener noreferrer">a</a></p>');
});
test('hostile text is drawn quickly', { skip: H.skip }, async () => {
  for (const text of ['\n'.repeat(20000), '`'.repeat(20000), '*'.repeat(20000), '_a '.repeat(6000), '['.repeat(20000), '**a'.repeat(6000), '- '.repeat(9000), '|'.repeat(20000), ('| a |\n').repeat(3000)]) {
    const ms = await page.evaluate((t: import('node:test').TestContext) => { const from = performance.now(); self.PRRUI.markdown(t); return performance.now() - from; }, text);
    assert.ok(ms < 500, JSON.stringify(text.slice(0, 6)) + ' took ' + Math.round(ms) + 'ms');
  }
});
