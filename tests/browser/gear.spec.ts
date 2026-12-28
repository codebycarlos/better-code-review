// GitHub's Files changed bar as one 52px row: what gives way as it narrows, and the gear that opens GitHub's own menus
// (content/tidy-github.ts). The page is the saved classic toolbar; ours in the bar are the real tracker and two plain buttons.
// Headless only. PRR_SHOTS names a folder for pictures.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const { skip } = S;
type Page = import('playwright').Page;
const read = (file: string) => fs.readFileSync(path.join(S.EXT, file), 'utf8');
const URL = 'https://github.com/acme/widgets/pull/42/files';
// GitHub's rules for an open details menu, which the saved styles leave out
const CSS = 'details-menu { display: block; position: absolute; width: 200px; background: Canvas; } .position-relative { position: relative; } .details-overlay[open] > summary::before { content: ""; position: fixed; inset: 0; z-index: 80; display: block; cursor: default; }';
let browser: import('playwright').Browser;
after(async () => { await browser?.close(); });

function fake() {
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: unknown, done?: (out: object) => void) => { const out = keys === 'prr.consent' ? { 'prr.consent': { version: 1 } } : {}; if (done) done(out); return Promise.resolve(out); };
  (window as any).chrome = { runtime: { id: 'x', getURL: (p: string) => p, sendMessage: async () => ({}), onMessage: event, getManifest: () => ({ version: '0' }) }, storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event } };
  const real = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function () { return real.call(this, { mode: 'open' }); };
}
// what actions-menu.ts puts in the bar, and its call
function ours() {
  const w = window as any, { el, icon, button } = PRRUI.kit;
  w.PRR = { config: { shadowMode: 'open' } };
  const items = Array.from({ length: 20 }, (_, i) => ({ author: 'you', text: 'Comment ' + (i + 1), path: 'src/a.ts', line: i + 1, status: (i < 2 ? 'ready' : null) as any }));
  const tracker = PRRUI.tracker.build({ mode: 'comments', files: { items: [{ path: 'src/a.ts', state: 'viewed' }], at: 0 }, comments: { set: 'pending', items, at: 0 } }, { go() {}, mode() {} });
  const copy = button(icon('copy'), { 'aria-label': 'Copy prompt' }, 'small'), tools = button('Review tools', { 'aria-label': 'Review tools' }, 'small');
  const row = el('div', { style: 'display: flex; align-items: center; gap: 8px' }, tracker.root, copy, tools);
  const slot = document.querySelector('.pr-review-tools')!;
  const host = PRRUI.shadow('div', 'prr-page-actions', row).host;
  PRR_TIDY.codespace();
  host.setAttribute('data-prr-codespace', '');
  slot.insertBefore(host, document.querySelector('.js-reviews-toggle')!.closest('.diffbar-item'));
  const bar = document.querySelector<HTMLElement>('.pr-toolbar')!;
  w.fit = () => PRR_TIDY.fit(bar, { size: (name) => { w.size = name; tracker.size(name); const small = name === 'tight' || name === 'mini'; row.style.gap = small ? '4px' : '8px'; for (const b of [copy, tools]) b.style.padding = name === 'mini' ? '0 9px' : small ? '0 12px' : ''; }, tools: (small) => { w.small = small; tools.replaceChildren(small ? icon('comment') : 'Review tools'); }, files: true });
  w.fit();
}

async function open(width: number, scheme: 'light' | 'dark' = 'light') {
  browser ??= await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const page = await browser.newPage({ viewport: { width, height: 700 }, colorScheme: scheme });
  const body = S.fixture('classic-files-header.html').replace('</head>', () => '<style>' + read('../tests/browser/fixtures/classic-sticky.css') + CSS + read('content/tidy-github.css') + '</style></head>');
  await page.route('**/*', (route) => (route.request().url() === URL ? route.fulfill({ contentType: 'text/html', body }) : route.abort()));
  const start = '(' + fake + ')();\n' + ['lib/switch.js', 'lib/settings.js', 'content/tidy-github.js'].map(read).join('\n;\n');
  await page.addInitScript('new MutationObserver((_, o) => { if (!document.documentElement) return; o.disconnect(); (0, eval)(' + JSON.stringify(start) + '); }).observe(document, { childList: true });');
  await load(page);
  return page;
}
async function load(page: Page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  const before = await look(page);
  for (const name of ['kit', 'styles', 'menu', 'tracker']) await page.addScriptTag({ content: read('ui/' + name + '.js') });
  await page.evaluate(ours);
  return before;
}
const look = (page: Page) => page.evaluate(() => {
  const at = (s: string) => document.querySelector(s)!.getBoundingClientRect();
  const button = at('.js-reviews-toggle'), bar = at('.pr-toolbar');
  const seen = (s: string) => document.querySelector(s)!.checkVisibility({ visibilityProperty: true });
  return { height: bar.height, right: button.right, left: button.left, top: button.top, file: at('.file').top, words: (document.querySelector('.js-review-changes') as HTMLElement).innerText.replace(/\s+/g, ' ').trim(),
    controls: seen('.diffbar-range-menu summary'), gone: document.documentElement.getAttribute('data-prr-bar') };
});
const gear = (page: Page) => page.getByRole('button', { name: 'View options' });

test('one row at every width, in the approved order', { skip, timeout: 60000 }, async () => {
  const page = await open(1440);
  let last = -1;
  for (const width of [1440, 1100, 1012, 834, 768, 700, 600, 504, 503, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    const small = await page.evaluate(() => { (window as any).fit(); return (window as any).small; });
    const now = await look(page), steps = now.gone!.split(' ');
    if (process.env.PRR_SHOTS) await page.locator('.pr-toolbar').screenshot({ path: path.join(process.env.PRR_SHOTS, 'bar-' + width + '.png') });
    assert.equal(now.height > 52, width === 320, width + 'px: ' + now.gone);
    assert.ok(now.right <= width, width + 'px: the review button ends at ' + now.right);
    assert.equal(now.words, width < 504 ? 'Review' : 'Review changes', width + 'px');
    if (small) assert.ok(steps.includes('gear'), 'the view controls go before Review tools shrinks');
    assert.equal(now.controls, !steps.includes('gear'));
    assert.equal(await gear(page).count(), steps.includes('gear') ? 1 : 0);
    // the shorter word makes room of its own
    assert.ok(steps.length >= last || width === 503, width + 'px: narrower never brings anything back');
    last = steps.length;
    const gaps = await page.evaluate(() => {
      const root = document.querySelector('.prr-page-actions')!.shadowRoot!;
      const boxes = [...Array.from(document.querySelectorAll('.prr-view-gear, .js-reviews-toggle')), ...Array.from(root.querySelectorAll('.prr-track, .prr-track-toggle, .prr-track-arrows button, .prr-button-small:not(.prr-track-mode)'))].map((n) => n.getBoundingClientRect()).filter((b) => b.width).sort((a, b) => a.left - b.left);
      return boxes.slice(1).map((b, i) => b.left - boxes[i]!.right).filter((gap) => gap > -20);
    });
    assert.ok(Math.min(...gaps) >= 4, width + 'px: buttons touch, ' + gaps.join(' '));
  }
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.evaluate(() => (window as any).fit());
  assert.equal((await look(page)).controls, true, 'wider brings the controls back');
  await page.close();
});

test('the gear opens GitHub\'s own menu under it, and closing it returns to the gear', { skip, timeout: 60000 }, async () => {
  const page = await open(600);
  await gear(page).focus();
  await page.keyboard.press('Enter');
  const names = await page.getByRole('menuitem').allInnerTexts();
  assert.deepEqual(names, ['Changes from all commits', 'File filter', 'Conversations', 'Jump to', 'Diff settings']);
  if (process.env.PRR_SHOTS) await page.screenshot({ path: path.join(process.env.PRR_SHOTS, 'menu-600.png') });
  await page.getByRole('menuitem', { name: 'Conversations' }).click();
  const menu = page.locator('#conversations-menu');
  await menu.waitFor({ state: 'attached' });
  await page.waitForFunction(() => document.querySelector('.js-conversations-details')!.contains(document.activeElement));
  const at = await page.evaluate(() => { const m = document.querySelector('#conversations-menu')!, a = m.getBoundingClientRect(), b = document.querySelector('.prr-view-gear')!.getBoundingClientRect(); return { seen: m.checkVisibility({ visibilityProperty: true }), down: a.top - b.bottom, across: a.left - b.left }; });
  assert.equal(at.seen, true);
  assert.ok(at.down >= 0 && at.down <= 8 && Math.abs(at.across) <= 1, JSON.stringify(at));
  const onGear = () => page.waitForFunction(() => document.activeElement === document.querySelector('.prr-view-gear') && !document.querySelector('details[open]'));
  await page.keyboard.press('Escape');
  await onGear();
  // a press outside closes it too
  await gear(page).click();
  await page.getByRole('menuitem', { name: 'File filter' }).click();
  await page.waitForFunction(() => document.querySelector('file-filter details[open]'));
  await page.mouse.click(300, 600);
  await onGear();
  await page.close();
});

test('a control named twice by its tooltip has its name once, and an unchanged row is not fitted again', { skip, timeout: 60000 }, async () => {
  const page = await open(600);
  const got = await page.evaluate(() => {
    const view = document.querySelector('.pr-toolbar .diffbar > .flex-auto > .d-flex')!;
    view.insertAdjacentHTML('beforeend', '<button type="button" id="tree-toggle" aria-labelledby="tree-tip"><svg width="16" height="16"></svg></button><tool-tip id="tree-tip" for="tree-toggle" hidden>Show file tree</tool-tip>');
    (window as any).fit();
    let writes = 0;
    const real = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) { if (name === 'data-prr-bar') writes++; real.call(this, name, value); };
    (window as any).fit();
    Element.prototype.setAttribute = real;
    return writes;
  });
  assert.equal(got, 0);
  await gear(page).click();
  assert.ok((await page.getByRole('menuitem').allInnerTexts()).includes('Show file tree'));
  await page.close();
});

test('the focus follows a control into the gear and out', { skip, timeout: 60000 }, async () => {
  const page = await open(1440);
  await page.locator('.diffbar-range-menu summary').focus();
  await page.setViewportSize({ width: 600, height: 700 });
  await page.evaluate(() => (window as any).fit());
  assert.equal(await page.evaluate(() => document.activeElement!.className), 'prr-view-gear');
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.evaluate(() => (window as any).fit());
  assert.equal(await page.evaluate(() => !!document.activeElement!.closest('.pr-toolbar') && document.activeElement!.className !== 'prr-view-gear'), true);
  await page.close();
});

for (const width of [1440, 834, 390]) {
  test(width + 'px: a reload draws the bar as it was, and nothing moves', { skip, timeout: 60000 }, async () => {
    const page = await open(width);
    await page.evaluate(() => PRR_TIDY.settle());
    const last = await look(page), first = await load(page);
    assert.deepEqual(first, last);
    assert.deepEqual(await look(page), last);
    await page.close();
  });
}

test('switched off, GitHub\'s bar is as GitHub has it', { skip, timeout: 60000 }, async () => {
  const page = await open(600);
  await page.evaluate(() => PRR_TIDY.unfit());
  const now = await look(page);
  assert.deepEqual([now.gone, now.controls, await gear(page).count()], [null, true, 0]);
  await page.close();
});
