// WCAG 2.2 AA details of the shared styles, the walkthrough and Preferences: target height, menu contrast, links in muted text.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const read = (...parts: string[]) => fs.readFileSync(path.join(H.EXT, ...parts), 'utf8');
let browser: import('playwright').Browser;
after(async () => { await browser?.close(); });

async function blank(scripts: string[]) {
  browser ??= await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'] });
  const page = await browser.newPage();
  await page.setContent('<body></body>');
  for (const name of scripts) await page.addScriptTag({ content: read('ui', name) });
  return page;
}
const height = (page: import('playwright').Page, selector: string) => page.locator(selector).first().evaluate((node: Element) => node.getBoundingClientRect().height);

test('folds are at least 24 pixels high', { skip: H.skip }, async () => {
  const page = await blank(['styles.js']);
  await page.evaluate(() => {
    document.head.appendChild(document.createElement('style')).textContent = PRRUI.styles;
    document.body.innerHTML = ['prr-points', 'prr-note-head', 'prr-qa-old'].map((name) => name === 'prr-note-head'
      ? '<div class="' + name + '"><details><summary>a</summary></details></div>' : '<details class="' + name + '"><summary>a</summary></details>').join('');
  });
  for (const name of ['.prr-points', '.prr-note-head', '.prr-qa-old']) assert.ok(await height(page, name + ' summary') >= 24, name);
  await page.setContent('<style>' + read('options', 'options.css') + '</style><details class="opt-more"><summary>a</summary></details><details class="opt-advanced"><summary>a</summary></details>');
  for (const name of ['.opt-more', '.opt-advanced']) assert.ok(await height(page, name + ' summary') >= 24, name);
  await page.close();
});

test('muted menu text reads at 4.5:1 on a highlighted item in Dark dimmed', { skip: H.skip }, async () => {
  const page = await blank(['styles.js']);
  const ratios = await page.evaluate(() => {
    document.head.appendChild(document.createElement('style')).textContent = ':root{--fgColor-default:#d1d7e0;--fgColor-muted:#9198a1}' + PRRUI.styles;
    document.body.innerHTML = '<div class="prr-menu"><div class="prr-menu-title">a</div><span class="prr-menu-hint">a</span><div class="prr-menu-footer">a</div><p class="prr-muted">a</p></div>';
    const context = document.createElement('canvas').getContext('2d')!;
    const light = (colour: string) => {
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3), (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    return Array.from(document.querySelectorAll('.prr-menu > *'), (node) => (light(getComputedStyle(node).color) + 0.05) / (light('#333a45') + 0.05));
  });
  assert.equal(ratios.length, 4);
  for (const ratio of ratios) assert.ok(ratio >= 4.5, String(ratio));
  await page.close();
});

test('in the walkthrough, Go to change is 24 pixels high and a file link in muted text is underlined', { skip: H.skip }, async () => {
  const page = await blank(['kit.js', 'markdown.js', 'walkthrough.js']);
  await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement('div'));
    const view = { head: 'a'.repeat(40), summary: 'a', outOfScope: [], boxes: [{ title: 'a', files: [], commits: [] }], picture: null, notRead: ['src/big.ts'],
      ticket: { state: 'read', title: 'a', url: '', answer: '', points: [{ text: 'a', state: 'met', status: 'Met', change: 1, note: '' }] } };
    (PRRUI as any).walkthrough.mount(host.attachShadow({ mode: 'open' })).update({ phase: 'done', view, message: '', stale: false, since: 0, repoUrl: '/a/b', pr: 1, showPicture: false, create() {}, cancel() {} });
    host.shadowRoot!.querySelectorAll('details').forEach((d) => { d.open = true; });
  });
  assert.ok(await height(page, 'button.go') >= 24);
  assert.equal(await page.locator('.muted a').evaluate((node: Element) => getComputedStyle(node).textDecorationLine), 'underline');
  await page.close();
});
