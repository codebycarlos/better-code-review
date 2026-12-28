// Scrolling the files under GitHub's sticky bar moves nothing but the page itself, and the tracker in the bar stays where it is.
// Stuck means the files have reached the bar. PRR_SHIFT_LOG=1 prints every step.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./harness.ts');
const { PAGES, ROWS, on, close } = require('./sticky-support.ts');

const STEP = 2;
test.after(close);

interface Step { y: number; at: string; stuck: boolean; foot: number; head: number; file: number; shifts: { value: number; parts: string[] }[] }

const steps = (name: string): Promise<{ down: Step[]; up: Step[] }> => on(name, (tab: any) => tab.evaluate(async ({ head, step }: { head: string; step: number }) => {
      const seen: any[] = [];
      const label = (n: any) => (n ? n.localName + '.' + String(n.className || n.id).split(' ')[0] : 'gone');
      const found: any[] = [];
      const watch = new PerformanceObserver((list) => { found.push(...list.getEntries()); });
      watch.observe({ type: 'layout-shift', buffered: false });
      const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const bar = self.PRR.anchors.header.stickyBar()!;
      const read = async (y: number) => {
        scrollTo(0, y);
        await frame();
        const row = document.querySelector('.prr-tracker-host')!.shadowRoot!.querySelector('.prr-tracker')!.getBoundingClientRect(), box = bar.getBoundingClientRect(), file = document.querySelector(head)!.parentElement!.getBoundingClientRect().top;
        seen.push({ y: scrollY, at: [row.left, row.top - box.top, row.width, row.height, box.height].map((n) => n.toFixed(1)).join(' '), stuck: file < box.bottom - 1.5, foot: box.bottom, head: rect(head).top, file,
          shifts: found.splice(0).concat(watch.takeRecords()).map((e: any) => ({ value: e.value, parts: e.sources.map((s: any) => label(s.node) + ' ' + Math.round(s.previousRect.top) + '>' + Math.round(s.currentRect.top)) })) });
      };
      const at = Math.floor(document.querySelector(head)!.parentElement!.getBoundingClientRect().top + scrollY - bar.getBoundingClientRect().height), from = Math.max(0, at - 40), to = at + 100;
      for (let y = from; y <= to; y += step) await read(y);
      const down = seen.splice(0);
      for (let y = to; y >= from; y -= step) await read(y);
      return { down, up: seen };
    }, { head: PAGES[name]!.head, step: STEP }));

// Scrolled down, a header rides up with the page or stays stuck; scrolled up, the reverse. Anything else is a jump.
function jumps(list: Step[]) {
  return list.slice(1).flatMap((now, i) => {
    const was = list[i]!, page = was.y - now.y, moved = now.head - was.head;
    const jumped = Math.max(moved - Math.max(page, 0), Math.min(page, 0) - moved);
    return jumped > 1 ? ['scroll ' + was.y + ' to ' + now.y + ': the file header went from ' + was.head.toFixed(1) + ' to ' + now.head.toFixed(1)] : [];
  });
}
const covered = (list: Step[]) => list.filter((s) => s.stuck && s.head < s.foot - 1.1).map((s) => s.y);

for (const name of Object.keys(PAGES)) {
  test(name + ': the files go under GitHub\u2019s bar without anything in it moving or changing size', { skip: S.skip, timeout: 60000 }, async () => {
    const { down, up } = await steps(name), all = [...down, ...up];
    if (process.env.PRR_SHIFT_LOG) for (const s of all) console.log(JSON.stringify(s));
    assert.ok(down.some((s) => !s.stuck) && down.some((s) => s.stuck), 'the steps cross the threshold');
    assert.deepEqual({ down: jumps(down), up: jumps(up) }, { down: [], up: [] });
    assert.deepEqual(covered(down), [], 'the bar covers no file header');
    assert.equal(new Set(all.map((s) => s.at)).size, 1, 'stuck or not, the tracker is in the same place and the bar the same height');
    assert.deepEqual(all.flatMap((s) => s.shifts), [], 'the browser reports no layout shift');
  });
}

for (const name of Object.keys(PAGES)) {
  test(name + ': when GitHub\u2019s bar grows, the file header follows it in the same frame', { skip: S.skip, timeout: 60000 }, async () => {
    const seen = await on(name, (tab: any) => tab.evaluate(async (head: string) => {
      const bar = self.PRR.anchors.header.stickyBar()!, frame = () => new Promise((done) => requestAnimationFrame(done));
      const look = (when: string) => ({ when, header: document.querySelector(head)!.getBoundingClientRect().top - bar.getBoundingClientRect().bottom });
      // a resize observer added last sees the page as it is about to be painted
      const seen: any[] = [];
      scrollTo(0, 500);
      await frame(); await frame();
      seen.push(look('before'));
      let when = '';
      const last = new ResizeObserver(() => { if (when) seen.push(look(when)); });
      last.observe(bar);
      await frame(); await frame();
      for (const height of [105, 112, 100]) {
        when = 'at ' + height;
        bar.style.setProperty('height', height + 'px', 'important');
        await frame(); await frame(); await frame();
        seen.push(look('after ' + height));
      }
      return seen;
    }, PAGES[name]!.head));
    assert.equal(seen.length, 7);
    for (const s of seen) {
      // on the classic page it starts behind the bar's own line
      assert.ok(s.header < 0.6 && s.header > -1.6, s.when + ': the header is ' + s.header + 'px from the bar');
    }
  });
}

test('the bar keeps its height while the comments load, so the files stay where they are', { skip: S.skip, timeout: 60000 }, async () => {
  for (const name of Object.keys(PAGES)) for (const rows of [ROWS, []]) {
    await on(name, async (tab: any) => {
      const look = () => tab.evaluate((head: string) => ({ file: document.querySelector('[role="region"], .file')!.getBoundingClientRect().top, head: getComputedStyle(document.querySelector(head)!).top, bar: self.PRR.anchors.header.stickyBar()!.getBoundingClientRect().height }), PAGES[name]!.head);
      const tracker = tab.locator('.prr-tracker');
      const before = await look();
      assert.match(await tracker.innerText(), /^Loading( comments)?$/, 'nothing is counted yet');
      assert.equal(await tracker.getByRole('button').count(), 0, 'and there is nothing to press');
      await tab.evaluate(() => (window as any).release());
      await tab.waitForTimeout(800);
      assert.deepEqual(await look(), before, name);
      assert.equal(await tracker.isVisible(), true);
      if (!rows.length) assert.match(await tracker.innerText(), /pending/, 'nothing to track is said');
    }, { rows: rows as any, slow: true });
  }
});
