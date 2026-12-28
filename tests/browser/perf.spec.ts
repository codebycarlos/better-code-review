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

// what Chrome styled again, one number for each time
async function styledBy(run: () => Promise<unknown>): Promise<number[]> {
  await browser.startTracing(page.tab, { categories: ['devtools.timeline'] });
  await run();
  const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
  return events.filter((e: any) => e.name === 'UpdateLayoutTree').map((e: any) => e.args.elementCount || 0);
}

test('each step the bar takes to fit a width styles the bar, not the page', { skip: S.skip }, async () => {
  // at one width, so only the steps are counted: a new width styles whatever has a width rule of its own
  const all = await page.tab.evaluate(() => document.querySelectorAll('*').length);
  const steps = await styledBy(() => page.tab.evaluate(() => {
    const html = document.documentElement, was = html.getAttribute('data-prr-bar')!;
    for (const step of ['close', 'close gear', 'close gear snug', 'close gear snug tight', 'close gear snug tight mini wrap', was]) { html.setAttribute('data-prr-bar', step); document.body.getBoundingClientRect(); }
  }));
  assert.ok(steps.length >= 5 && Math.max(...steps) < 500, `of ${all} elements, styled at once: ${steps.join(', ')}`);
  const resized = await styledBy(async () => { await page.tab.setViewportSize({ width: 700, height: 900 }); await page.tab.waitForTimeout(1500); });
  assert.ok(resized.reduce((sum, n) => sum + n, 0) < all, `of ${all} elements, styled in all: ${resized.join(', ')}`);
  await page.tab.setViewportSize({ width: 1280, height: 900 });
  await page.tab.waitForTimeout(1500);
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

// GitHub's Resolve is covered by ours and has no size: its place must not read as a new one after every scroll
test('a change to the page after a scroll writes no row', { skip: S.skip }, async () => {
  await page.tab.evaluate(async () => {
    const w = window as any;
    scrollBy(0, 3000);
    await new Promise((done) => setTimeout(done, 1200));
    w.wrote = 0;
    w.seen = new MutationObserver((all) => { w.wrote += all.length; });
    document.querySelectorAll('.prr-thread').forEach((n) => w.seen.observe(n, { attributes: true }));
  });
  const cost = await page.cost(() => page.tab.evaluate(() => { document.querySelector('main')!.append(document.createElement('i')); }));
  assert.equal(await page.tab.evaluate(() => { (window as any).seen.disconnect(); return (window as any).wrote; }), 0);
  within(cost, { layouts: 4 });
});

test('with the gear in the bar, a change to the page styles only what changed', { skip: S.skip }, async () => {
  await page.tab.setViewportSize({ width: 700, height: 900 });
  await page.tab.waitForTimeout(1500);
  assert.match(await page.tab.evaluate(() => document.documentElement.dataset.prrBar || ''), /gear/);
  const styled = await styledBy(() => page.tab.evaluate(async () => { document.querySelector('main')!.append(document.createElement('i')); await new Promise((done) => setTimeout(done, 1000)); }));
  assert.ok(styled.length && Math.max(...styled) < 1000, 'elements styled at once: ' + styled.join(', '));
});

test('threads that wait for a reply are laid out together too', { skip: S.skip }, async () => {
  const other = await big(browser, true);
  const cost = await other.cost(other.start, 4000);
  assert.ok(await other.tab.evaluate(() => Array.from(document.querySelectorAll('.prr-thread'), (n) => n.shadowRoot!.textContent).filter((words) => /Draft reply/.test(words!)).length) > 90, 'the rows offer a draft');
  within(cost, { layouts: 60, longest: 800 });
  await other.tab.close();
});

test("the classic page with a note on every comment is laid out a few times, and comments that go together are read about once", { skip: S.skip }, async () => {
  const old = await big(browser, false, true);
  const cost = await old.cost(old.start, 4000);
  const notes = await old.tab.evaluate(() => Array.from(document.querySelectorAll('[data-prr-block]'), (n) => n.shadowRoot!.textContent).filter((words) => /A private note/.test(words!)).length);
  assert.equal(notes, COMMENTS);
  within(cost, { layouts: 60 });
  const before = await old.tab.evaluate(() => (window as any).reads);
  await old.tab.evaluate(() => { Array.from(document.querySelectorAll('.inline-comments')).slice(0, 20).forEach((n) => n.remove()); });
  await old.tab.waitForTimeout(2500);
  assert.equal(await old.tab.evaluate(() => (window as any).reads) - before, 1);
  assert.deepEqual(old.errors, []);
  await old.tab.close();
});
