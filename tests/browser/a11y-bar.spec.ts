// WCAG 2.2 AA for the progress tracker and the status dropdown: axe, contrast in GitHub's own theme colours, target sizes,
// keyboard order, tooltips and where the focus goes when what held it is no longer drawn.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const ROOT = path.join(__dirname, '..', '..');
const need = (file: string) => [path.join(ROOT, 'node_modules', file), path.join(H.EXT, 'node_modules', file)].find((at) => fs.existsSync(at));
const AXE = need('axe-core/axe.min.js'), PRIMER = need('@primer/primitives/dist/css/functional/themes/light.css');
const skip = H.skip || (AXE && PRIMER ? false : 'axe-core and @primer/primitives are not installed');
const THEMES = ['light', 'dark', 'dark-dimmed', 'light-high-contrast', 'dark-high-contrast'];
type Page = import('playwright').Page;
let browser: import('playwright').Browser;
after(async () => { await browser?.close(); });

async function draw(theme = 'light', { size = 'full', forced = false } = {}): Promise<Page> {
  browser ??= await H.playwright.chromium.launch({ executablePath: H.chromePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, forcedColors: forced ? 'active' : 'none' });
  const mode = theme.startsWith('light') ? 'light' : 'dark';
  await page.setContent('<!doctype html><html lang="en" data-color-mode="' + mode + '" data-' + mode + '-theme="' + theme.replace(/-/g, '_') + '"><title>Bar</title><body style="margin: 0; padding: 60px; background: var(--bgColor-default)"><main></main></body></html>');
  await page.addStyleTag({ content: fs.readFileSync(path.join(path.dirname(PRIMER!), theme + '.css'), 'utf8') });
  for (const name of ['kit', 'markdown', 'styles', 'menu', 'copy-prompt', 'set-status', 'comment-block', 'tracker']) await page.addScriptTag({ content: fs.readFileSync(path.join(H.EXT, 'ui', name + '.js'), 'utf8') });
  await page.evaluate((size: any) => {
    const w = window as any, main = document.querySelector('main')!, status = ['improve', 'ready', null];
    document.head.append(PRRUI.kit.el('style', {}, PRRUI.styles));
    w.data = { mode: 'comments', size, files: { items: ['viewed', 'unviewed'].map((state, i) => ({ path: 'src/' + i + '.ts', state })), at: 0 },
      comments: { set: 'pending', at: 0, items: status.map((state, i) => ({ author: 'you', when: 'now', text: 'Comment ' + (i + 1), path: 'src/a.ts', line: i + 1, status: state })) } };
    w.made = PRRUI.tracker.build(w.data, { go() {}, mode() {} });
    main.append(w.made.root);
    const on: any = { set() {}, resolve() {}, unresolve() {}, improve() {}, copy() {} };
    for (const one of [{ kind: 'pending', status: 'improve', improve: true }, { kind: 'posted', submitted: true, canResolve: true, status: 'addressed', newReply: true }, { kind: 'posted', submitted: true, canResolve: true, resolved: true }]) {
      main.append(PRRUI.commentBlock.footer({ ...one, place: 'a.ts, line ' + main.children.length } as any, on)!.root);
    }
  }, size);
  return page;
}

async function axe(page: Page) {
  if (!await page.evaluate(() => 'axe' in window)) await page.addScriptTag({ content: fs.readFileSync(AXE!, 'utf8') });
  return page.evaluate(async () => (await (window as any).axe.run('main', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], rules: { 'target-size': { enabled: false } } })).violations.map((v: any) => v.id + ': ' + v.nodes.map((n: any) => n.html.slice(0, 120)).join(' | ')));
}

// the contrast of two drawn colours, whatever notation they are in
const contrasts = (page: Page) => page.evaluate(() => {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const light = (...colours: string[]) => {
    pen.clearRect(0, 0, 1, 1);
    colours.forEach((colour) => { pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); });
    const [r, g, b] = Array.from(pen.getImageData(0, 0, 1, 1).data).slice(0, 3).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const page = getComputedStyle(document.body).backgroundColor, out: Record<string, number> = {};
  for (const kind of ['work', 'done', 'none']) out[kind] = ratio(light(page, getComputedStyle(document.querySelector('.prr-track-cell.prr-track-' + kind)!, '::before').backgroundColor), light(page));
  out.current = ratio(light(page, getComputedStyle(document.querySelector('.prr-track-cell[aria-current]')!, '::after').backgroundColor), light(page));
  out.chosen = ratio(light(page, getComputedStyle(document.querySelector('.prr-track-mode[aria-pressed="true"]')!).borderTopColor), light(page));
  return out;
});

for (const theme of THEMES) {
  test(theme + ': axe finds nothing, with the preview and the menu open too, and the cells stand out', { skip }, async () => {
    const page = await draw(theme);
    assert.deepEqual(await axe(page), []);
    for (const [what, ratio] of Object.entries(await contrasts(page))) assert.ok(ratio >= 3, what + ' is ' + ratio.toFixed(2) + ':1');
    await page.locator('.prr-track-cell').first().hover();
    await page.locator('.prr-track-pop').waitFor();
    assert.deepEqual(await axe(page), []);
    await page.keyboard.press('Escape');
    await page.locator('[data-act="status"]').nth(1).click();
    assert.deepEqual(await axe(page), []);
    await page.close();
  });
}

test('every button is at least 24 by 24 at every size; a cell is 24 high, and the arrows do the same job', { skip }, async () => {
  for (const size of ['full', 'tight', 'mini']) {
    const page = await draw('light', { size });
    assert.equal(await page.locator('.prr-tracker').getAttribute('data-size'), size);
    const small = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('main button')).filter((n) => n.getClientRects().length).map((n) => ({ name: n.getAttribute('aria-label') || n.textContent, box: n.getBoundingClientRect(), cell: n.matches('.prr-track-cell') }))
      .filter(({ box, cell }) => box.height < 24 || (!cell && box.width < 24)).map(({ name, box }) => name + ' ' + box.width + 'x' + box.height));
    assert.deepEqual(small, [], size);
    await page.close();
  }
});

const focused = (page: Page) => page.evaluate(() => document.activeElement!.getAttribute('aria-label') || document.activeElement!.textContent!.trim());

test('Tab goes cells, preview, toggle, arrows, then the thread\'s buttons', { skip }, async () => {
  const page = await draw(), names = [];
  for (let i = 0; i < 9; i += 1) { await page.keyboard.press('Tab'); names.push(await focused(page)); }
  assert.deepEqual(names.slice(0, 6), ['Comment 1 of 3, needs work, a.ts, line 1', 'Go to comment', 'Files, 1 of 2 viewed', 'Comments, 1 of 3 ready', 'Previous pending comment', 'Next pending comment']);
  assert.ok(names.slice(6).every((name) => name.endsWith(', a.ts, line 1')), names.join(' / '));
  await page.close();
});

test('Escape puts a hovered tooltip away while the focus is elsewhere, and it comes back next time', { skip }, async () => {
  const page = await draw(), next = page.getByRole('button', { name: 'Next pending comment' }), tip = page.locator('.prr-tip', { hasText: 'Next pending comment' });
  await next.hover();
  assert.equal(await tip.isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await tip.isVisible(), false);
  await page.mouse.move(5, 600);
  await next.hover();
  assert.equal(await tip.isVisible(), true);
  await page.close();
});

test('the focus is kept when the arrows or cells that held it go', { skip }, async () => {
  const page = await draw();
  const none = () => page.evaluate(() => { const w = window as any; w.made.update({ ...w.data, comments: { set: 'pending', items: [], at: -1 } }); });
  await page.getByRole('button', { name: 'Next pending comment' }).focus();
  await none();
  assert.equal(await focused(page), 'Comments, 0 of 0 ready');
  await page.evaluate(() => { const w = window as any; w.made.update(w.data); });
  await page.locator('.prr-track-cell').first().focus();
  await none();
  assert.equal(await focused(page), 'Comments, 0 of 0 ready');
  await page.close();
});

test('in forced colours the pressed half of the toggle differs from the other', { skip }, async () => {
  const page = await draw('light', { forced: true });
  const [files, comments] = await page.locator('.prr-track-mode').evaluateAll((all) => all.map((n) => getComputedStyle(n).backgroundColor));
  assert.notEqual(files, comments);
  await page.close();
});
