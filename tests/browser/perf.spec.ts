// What the extension may cost on a Files changed page with 300 files and 300 comments. The budgets count layouts, which do not
// depend on the machine. The two times are several times what they take, so only a real slowdown crosses them.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./harness.ts');
const { big, FILES, COMMENTS, THREADS } = require('./perf-support.ts');

let browser: any, page: any, first: any;
const within = (cost: any, budget: Record<string, number>) => Object.entries(budget).forEach(([name, most]) => assert.ok(cost[name] <= most, `${name} ${cost[name]}, budget ${most}: ${JSON.stringify(cost)}`));

test.before(async () => {
  if (S.skip) return;
  browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  page = await big(browser);
  first = await page.cost(page.start, 4000);
});
test.after(async () => { await browser?.close(); });

test('the first draw reaches every thread and lays the page out a few times, not once a thread', { skip: S.skip }, async () => {
  const drawn = await page.tab.evaluate(() => ({ state: document.documentElement.dataset.prrState, rows: document.querySelectorAll('.prr-thread').length,
    toggles: Array.from(document.querySelector('.prr-tracker-host')!.shadowRoot!.querySelectorAll('.prr-track-mode'), (n) => n.textContent) }));
  assert.equal(drawn.state, `decorated ${THREADS} of ${COMMENTS}`);
  assert.equal(drawn.rows, THREADS);
  assert.equal(drawn.toggles[0], '0/' + FILES);
  within(first, { layouts: 45, longest: 500 });
});

test('a page left alone costs nothing', { skip: S.skip }, async () => {
  within(await page.cost(async () => {}, 1000), { layouts: 1, script: 20 });
});

test('a change to the page that is not about a comment moves nothing', { skip: S.skip }, async () => {
  await page.tab.evaluate(() => {
    const w = window as any;
    w.wrote = [];
    w.seen = new MutationObserver((all) => all.forEach((m) => { if (m.target !== document.documentElement) w.wrote.push((m.target as Element).tagName + ' ' + (m.attributeName || m.type)); }));
    document.querySelector('main')!.append(document.createElement('i'));
    w.seen.observe(document, { subtree: true, childList: true, attributes: true });
  });
  const cost = await page.cost(() => page.tab.evaluate(() => { document.querySelector('main')!.append(document.createElement('i')); }));
  assert.deepEqual(await page.tab.evaluate(() => { (window as any).seen.disconnect(); return (window as any).wrote; }), ['MAIN childList']);
  within(cost, { layouts: 3, longest: 300 });
});

test('scrolling draws only the bar again', { skip: S.skip }, async () => {
  within(await page.cost(() => page.tab.evaluate(async () => { for (let i = 0; i < 20; i++) { scrollBy(0, 600); await new Promise((done) => setTimeout(done, 30)); } })), { layouts: 8 });
});

test('a Viewed tick draws only the bar again', { skip: S.skip }, async () => {
  const cost = await page.cost(() => page.tab.evaluate(() => { const w = window as any; w.bars = 0; new MutationObserver((all) => { w.bars += all.length; }).observe(document.documentElement, { attributeFilter: ['data-prr-bar'] }); const b = document.querySelector('button[aria-label="Not Viewed"]')!; b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', 'Viewed'); }), 2500);
  assert.equal(await page.tab.evaluate(() => document.querySelector('.prr-tracker-host')!.shadowRoot!.querySelector('.prr-track-mode')!.textContent), '1/' + FILES);
  within(cost, { layouts: 8 });
  assert.deepEqual(await page.tab.evaluate(() => (window as any).bars), 0, 'the bar is not fitted again');
});

test('a new width lays the page out a few times, with some rows of ours beside GitHub\u2019s and some not', { skip: S.skip }, async () => {
  const cost = await page.cost(() => page.tab.setViewportSize({ width: 700, height: 900 }), 2000);
  const joined = await page.tab.evaluate(() => Array.from(document.querySelectorAll('.prr-thread'), (n) => n.classList.contains('prr-joined')));
  assert.ok(joined.includes(true) && joined.includes(false), 'both kinds of row');
  within(cost, { layouts: 28 });
  await page.tab.setViewportSize({ width: 1280, height: 900 });
  await page.tab.waitForTimeout(1500);
});

test('the tracker keeps to 24 cells and one preview, filled only while it is open', { skip: S.skip }, async () => {
  const look = () => page.tab.evaluate(() => { const root = document.querySelector('.prr-tracker-host')!.shadowRoot!;
    return { cells: root.querySelectorAll('.prr-track-cell').length, pops: root.querySelectorAll('[popover]').length, inside: root.querySelector('[popover]')!.childElementCount }; });
  const before = await look();
  assert.ok(before.cells > 0 && before.cells <= 24, String(before.cells));
  assert.deepEqual([before.pops, before.inside], [1, 0]);
  for (const at of [0, 1, 2]) { await page.tab.locator('.prr-track-cell').nth(at).hover(); await page.tab.waitForTimeout(250); }
  const open = await look();
  assert.equal(open.pops, 1);
  assert.ok(open.inside > 0);
});

// a row left as it was must not be left where it no longer fits
test("our buttons move when GitHub's in the same row change", { skip: S.skip }, async () => {
  const where = (width: string) => page.tab.evaluate(async (width: string) => {
    const bar = document.querySelector('.prr-thread')!, theirs = Array.from(bar.parentElement!.querySelectorAll('.foot button'));
    (theirs[0] as HTMLElement).style.width = width;
    document.querySelector('main')!.append(document.createElement('i'));
    await new Promise((done) => setTimeout(done, 700));
    const ours = Array.from(bar.shadowRoot!.querySelectorAll('.prr-actions > *'), (n) => n.getBoundingClientRect()).filter((r) => r.width);
    const over = theirs.map((n) => n.getBoundingClientRect()).some((a) => ours.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    return { joined: bar.classList.contains('prr-joined'), over };
  }, width);
  assert.deepEqual(await where(''), { joined: true, over: false });
  assert.deepEqual(await where('820px'), { joined: false, over: false });
  assert.deepEqual(await where(''), { joined: true, over: false });
  assert.deepEqual(page.errors, []);
});
