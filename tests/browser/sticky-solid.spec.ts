// While classic Files changed scrolls, nothing of the files may show in the pinned area: from the top of the window to the foot
// of the stuck file header. The lines of the files are painted in a colour nothing else on the page has, and the pinned area is
// searched for it, pixel by pixel. GitHub's is-stuck is held back for half the positions, as on a busy page.
// Headless only. PRR_SHOTS saves pictures.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');
const { on, close } = require('./sticky-support.ts');

const SHOTS = process.env.PRR_SHOTS;
test.after(close);
const CLASSIC = 'classic Files changed';
const PAINT = '.fixture-line { background: #ff00ff !important; color: #ff00ff !important; }';

const frames = (tab: any) => tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const boxes = (tab: any) => tab.evaluate(() => {
  const bar = document.querySelector('.pr-toolbar')!.getBoundingClientRect(), strip = document.querySelector('.prr-strip-host')?.shadowRoot!.querySelector('.prr-strip')!.getBoundingClientRect();
  const heads = Array.from(document.querySelectorAll('.sticky-file-header')).filter((n) => {
    const at = n.getBoundingClientRect();
    return Math.abs(at.top - parseFloat(getComputedStyle(n).top)) < 0.6 && n.closest('.file')!.getBoundingClientRect().top < at.top;
  }).map((n) => n.getBoundingClientRect());
  const said = document.querySelector('.prr-said-host');
  return { y: scrollY, barTop: bar.top, bar: bar.bottom, height: bar.height, strip: strip ? strip.bottom : 0, said: said ? said.getBoundingClientRect().bottom : 0, head: heads[0] ? { top: heads[0].top, bottom: heads[0].bottom } : null };
});
// how many pixels of the picture have the colour of the lines, and the rows they are in
const leaked = (blank: any, png: Buffer) => blank.evaluate(async (data: string) => {
  const image = new Image();
  image.src = 'data:image/png;base64,' + data;
  await image.decode();
  const canvas = new OffscreenCanvas(image.width, image.height), pen = canvas.getContext('2d')!;
  pen.drawImage(image, 0, 0);
  const at = pen.getImageData(0, 0, image.width, image.height).data, rows = new Set<number>();
  for (let i = 0; i < at.length; i += 4) if (at[i]! - at[i + 1]! > 60 && at[i + 2]! - at[i + 1]! > 60) rows.add(Math.floor(i / 4 / image.width));
  return Array.from(rows);
}, png.toString('base64'));

const barTop = (tab: any) => tab.evaluate(() => { const n = document.querySelector<HTMLElement>('.pr-toolbar')!; return Math.round(n.getBoundingClientRect().top + scrollY); });

async function scan(tab: any, where: string) {
  const blank = await tab.context().newPage(), wrong: string[] = [];
  const start = await barTop(tab), heights = new Set<string>();
  // the edges of sticking, then a few lines at a time, a header pushed out by the next file, big jumps, and back up
  const down = [1, 7, 60, 143, 400.5, 777, 1015, 1040, 1066, 1090, 1700, 2600], all = [...down, 1080, 333, 12];
  let heads = 0;
  for (const stuck of [false, true]) {
    await tab.evaluate((yes: boolean) => document.querySelector('.pr-toolbar')!.classList.toggle('is-stuck', yes), stuck);
    for (const by of all) {
      await tab.evaluate((y: number) => scrollTo({ top: y, behavior: 'instant' }), start + by);
      await frames(tab);
      const at = await boxes(tab), foot = at.head ? at.head.bottom : Math.max(at.bar, at.said), label = where + ', is-stuck ' + stuck + ', ' + by + 'px in: ';
      heights.add(at.height.toFixed(2));
      if (at.barTop > 0 || at.barTop < -1.01) wrong.push(label + 'the bar is at ' + at.barTop);
      if (at.head) {
        heads++;
        const over = Math.max(at.bar, at.said) - at.head.top;
        if (over < 0 || over > 2) wrong.push(label + 'the file header starts ' + -over + 'px under what is above it');
      }
      // up to the last whole pixel
      const width = await tab.evaluate(() => document.documentElement.clientWidth);
      const rows = await leaked(blank, await tab.screenshot({ clip: { x: 0, y: 0, width, height: Math.floor(foot) - 1 } }));
      if (rows.length) wrong.push(label + 'the files show in ' + rows.length + ' rows of pixels, from ' + rows[0]);
    }
  }
  await blank.close();
  assert.ok(heads > 10, where + ': file headers were stuck at only ' + heads + ' positions');
  assert.deepEqual(wrong, []);
  assert.equal(heights.size, 1, where + ': the bar changes height: ' + Array.from(heights));
}

for (const [width, scale, scheme] of [[1470, 2, 'dark'], [1470, 1, 'light'], [1280, 1.25, 'dark'], [1057, 1.1, 'light'], [900, 1.5, 'dark'], [700, 2, 'light'], [480, 1.75, 'dark'], [360, 3, 'light']] as const) {
  const where = width + 'px at ' + scale + 'x, ' + scheme;
  test(where + ': no line of a file shows in the pinned area', { skip: S.skip, timeout: 180000 }, () => on(CLASSIC, (tab: any) => scan(tab, where), { width, scale, scheme, late: true, css: PAINT }));
}

test('a message under the bar leaves no gap either', { skip: S.skip, timeout: 180000 }, () => on(CLASSIC, async (tab: any) => {
  await tab.evaluate(() => { self.PRR.pageActions.say('danger', 'This comment is on an older version of the code.'); });
  await frames(tab);
  await scan(tab, 'with a message');
}, { width: 1280, scale: 1.25, late: true, css: PAINT }));

// with nothing pending there is no comment row, and the bar is GitHub's alone, with our buttons in it
for (const [width, scale, scheme] of [[1470, 2, 'dark'], [980, 1, 'light'], [880, 1.25, 'dark'], [780, 1.5, 'light'], [480, 2, 'dark']] as const) {
  const where = width + 'px at ' + scale + 'x, ' + scheme + ', no comments';
  test(where + ': the bar is solid and one height, and no line of a file shows', { skip: S.skip, timeout: 180000 }, () => on(CLASSIC, async (tab: any) => {
    assert.equal(await tab.locator('.prr-strip').count(), 0);
    await scan(tab, where);
  }, { rows: [], width, scale, scheme, late: true, css: PAINT }));
}

test('with no comments, a message under the bar leaves no gap either', { skip: S.skip, timeout: 180000 }, () => on(CLASSIC, async (tab: any) => {
  await tab.evaluate(() => { self.PRR.pageActions.say('danger', 'This comment is on an older version of the code.'); });
  await frames(tab);
  await scan(tab, 'no comments, with a message');
}, { rows: [], width: 1280, scale: 1.25, late: true, css: PAINT }));

// GitHub loads stylesheets as the page is used, after the one of ours that squares a stuck header
for (const rows of [undefined, [] as unknown[]]) {
  const where = 'with a later stylesheet of GitHub' + (rows ? ', no comments' : '');
  test(where + ': the stuck header stays square', { skip: S.skip, timeout: 180000 }, () => on(CLASSIC, async (tab: any) => {
    await tab.addStyleTag({ content: '.file-header::before { content: ""; display: table; }' });
    await scan(tab, where);
  }, { rows, width: 1280, late: true, css: PAINT }));
}

test('in every frame of a scroll, with GitHub calling the bar stuck by itself, the bar is solid and nothing in it moves', { skip: S.skip, timeout: 60000 }, () => on(CLASSIC, async (tab: any) => {
  const start = await barTop(tab);
  const seen = await tab.evaluate(async (from: number) => {
    const out: any[] = [], bar = document.querySelector<HTMLElement>('.pr-toolbar')!;
    const parts = () => [...bar.querySelectorAll('summary, button'), ...document.querySelector('.prr-strip-host')!.shadowRoot!.querySelectorAll('button')].map((n) => n.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.top - bar.getBoundingClientRect().top].map(Math.round).join()).join(' ');
    for (let y = from - 60; y < from + 1500; y += 17) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((done) => requestAnimationFrame(done));
      const box = bar.getBoundingClientRect(), paint = getComputedStyle(bar);
      out.push({ height: box.height, solid: /^rgb\(/.test(paint.backgroundColor), line: paint.borderBottomWidth, parts: parts(), page: document.documentElement.scrollHeight, stuck: bar.classList.contains('is-stuck') });
    }
    return out;
  }, start);
  assert.ok(seen.some((s: any) => s.stuck) && seen.some((s: any) => !s.stuck));
  assert.ok(seen.every((s: any) => s.solid));
  for (const key of ['height', 'line', 'parts', 'page']) assert.equal(new Set(seen.map((s: any) => s[key])).size, 1, key + ' changes');
}, { width: 1470 }));

test('no button in the bar touches a line or another button', { skip: S.skip, timeout: 60000 }, async () => {
  for (const width of [1470, 1057, 768, 480, 320]) await on(CLASSIC, async (tab: any) => {
    await tab.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }));
    await frames(tab);
    const got = await tab.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('.pr-toolbar')!, all: Element[] = [];
      const walk = (root: ParentNode) => root.querySelectorAll('*').forEach((n) => { if (n.matches('button, summary') && !n.closest('[popover]')) all.push(n); if (n.shadowRoot) walk(n.shadowRoot); });
      walk(bar);
      const at = all.map((n) => ({ name: n.textContent!.trim().replace(/\s+/g, ' ') || n.getAttribute('aria-label'), box: n.getBoundingClientRect(), ours: n.matches('.prr-button') })).filter((n) => n.box.width > 2);
      const foot = bar.getBoundingClientRect().bottom - 1;
      const near = at.flatMap((a, i) => at.slice(i + 1).filter((b) => a.ours || b.ours).map((b) => ({ names: a.name + ' / ' + b.name, gap: Math.max(a.box.left - b.box.right, b.box.left - a.box.right, a.box.top - b.box.bottom, b.box.top - a.box.bottom) }))).filter((p) => p.gap < 4);
      return { top: Math.min(...at.map((n) => n.box.top)), foot: foot - Math.max(...at.map((n) => n.box.bottom)), near, wide: document.documentElement.scrollWidth - innerWidth, count: at.length };
    });
    assert.ok(got.count > 4 && got.top >= 4 && got.foot >= 4, width + ': ' + JSON.stringify(got));
    assert.deepEqual(got.near, [], String(width));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await tab.screenshot({ path: path.join(SHOTS, 'buttons-' + width + '.png'), clip: { x: 0, y: 0, width, height: 260 } }); }
  }, { width, scheme: 'light' });
});
if (SHOTS) test('pictures', { timeout: 60000 }, async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const scheme of ['dark', 'light']) for (const late of [true, false]) await on(CLASSIC, async (tab: any) => {
    await tab.screenshot({ path: path.join(SHOTS, 'at-rest-' + scheme + '.png'), clip: { x: 0, y: 0, width: 1470, height: 420 } });
    await tab.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }));
    await tab.waitForTimeout(300);
    await tab.screenshot({ path: path.join(SHOTS, 'scrolled-' + scheme + (late ? '-before-github-calls-it-stuck' : '') + '.png'), clip: { x: 0, y: 0, width: 1470, height: 320 } });
  }, { scheme, late, scale: 2 });
});
