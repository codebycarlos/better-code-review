// The shared styles (extension/ui/styles.js) drawn on a bare page.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const STYLES = H.skip ? '' : fs.readFileSync(path.join(H.EXT, 'ui', 'styles.js'), 'utf8');
let browser: import('playwright').Browser;
after(async () => { await browser?.close(); });

async function draw(html: string, options = {}) {
  browser ??= await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'] });
  const page = await browser.newPage(options);
  await page.setContent('<body></body>');
  await page.addScriptTag({ content: STYLES });
  await page.evaluate((markup: string) => { document.head.appendChild(document.createElement('style')).textContent = PRRUI.styles; document.body.innerHTML = markup; }, html);
  return page;
}
const css = (page: import('playwright').Page, selector: string, name: string) => page.locator(selector).evaluate((node: Element, prop: string) => getComputedStyle(node).getPropertyValue(prop), name);

test('in forced colours the chosen tab has a Highlight line under it', { skip: H.skip }, async () => {
  const page = await draw('<div class="prr-tabs"><button class="prr-tab" aria-selected="true">Write</button><button class="prr-tab" aria-selected="false">Preview</button></div><i style="color: Highlight">x</i>', { forcedColors: 'active' });
  const highlight = await css(page, 'i', 'color');
  assert.equal(await css(page, '[aria-selected="true"]', 'border-bottom-color'), highlight);
  assert.notEqual(await css(page, '[aria-selected="false"]', 'border-bottom-color'), highlight);
});

test('at 360 wide the reply panel heading keeps its own width', { skip: H.skip }, async () => {
  const page = await draw('<div class="prr-note prr-ai prr-reply" style="width: 300px"><div class="prr-note-head"><strong>Replies since your comment</strong><span style="white-space: nowrap">Checked against the latest commit</span></div></div>');
  assert.equal(await page.locator('strong').evaluate((n) => n.scrollWidth <= n.clientWidth), true);
});

test('the AI box grows with its text and stops at 240px', { skip: H.skip }, async () => {
  const page = await draw('<div class="prr-ai"><textarea class="prr-textarea"></textarea></div>');
  const height = async (lines: number) => { await page.locator('textarea').fill('line\n'.repeat(lines)); return (await page.locator('textarea').boundingBox())!.height; };
  assert.equal(await height(0), 76);
  const some = await height(6);
  assert.ok(some > 100 && some < 240, String(some));
  assert.equal(await height(40), 240);
});

test('the follow-up field and its button are the size of a small button', { skip: H.skip }, async () => {
  const page = await draw('<p class="prr-line"><input class="prr-input"><button class="prr-button">Ask</button></p><button class="prr-button" id="plain">Ask</button>');
  assert.equal(await css(page, 'input', 'height'), '28px');
  assert.equal(await css(page, 'input', 'font-size'), '12px');
  assert.equal(await css(page, '.prr-line button', 'height'), await css(page, '#plain', 'height'));
});

test('the spinner of a waiting line stays beside its words when they wrap', { skip: H.skip }, async () => {
  const page = await draw('<div style="width: 220px"><div class="prr-working"><span class="prr-spinner"></span><span id="words">AI is reading the code around this comment. This can take a minute.</span><button class="prr-button">Cancel</button></div></div>');
  const [spinner, words, button] = [(await page.locator('.prr-spinner').boundingBox())!, (await page.locator('#words').boundingBox())!, (await page.locator('button').boundingBox())!];
  assert.ok(words.height > 30, 'the words wrap');
  assert.ok(spinner.x + spinner.width <= words.x && spinner.y >= words.y && spinner.y + spinner.height <= words.y + words.height, 'the spinner is beside them');
  assert.ok(button.x + button.width <= 8 + 220 + 1, 'the button is inside');
});

test('the check of a Resolved status is green on its button too', { skip: H.skip }, async () => {
  const page = await draw('<button class="prr-button" data-status="resolved"><svg class="prr-icon"></svg><span>Status: Resolved</span><svg class="prr-icon" id="caret"></svg></button><span class="prr-state prr-state-done"><svg class="prr-icon" id="done"></svg></span>');
  assert.equal(await css(page, 'button > svg:first-child', 'color'), await css(page, '#done', 'color'));
  assert.notEqual(await css(page, '#caret', 'color'), await css(page, '#done', 'color'));
});
