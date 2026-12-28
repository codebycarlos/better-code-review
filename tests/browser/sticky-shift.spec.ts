// Scrolling the strip into its place under GitHub's sticky bar moves nothing but the page itself: it only changes its paint.
// On classic GitHub the strip is part of the bar, and stuck means the files have reached it. PRR_SHIFT_LOG=1 prints every step.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./harness.ts');
const { PAGES, ROWS, on, close } = require('./sticky-support.ts');

const STEP = 2;
test.after(close);

interface Step { y: number; strip: number; height: number; width: number; stuck: boolean; bar: number; foot: number; head: number; file: number; shifts: { value: number; parts: string[] }[] }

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
        const host = document.querySelector('.prr-strip-host')!, row = host.shadowRoot!.querySelector('.prr-strip')!.getBoundingClientRect();
        seen.push({ y: scrollY, strip: row.bottom, height: row.height, width: row.width, stuck: host.hasAttribute('data-prr-stuck'),
          bar: bar.contains(host) ? row.top : bar.getBoundingClientRect().bottom, foot: bar.getBoundingClientRect().bottom, head: rect(head).top, file: document.querySelector(head)!.parentElement!.getBoundingClientRect().top,
          shifts: found.splice(0).concat(watch.takeRecords()).map((e: any) => ({ value: e.value, parts: e.sources.map((s: any) => label(s.node) + ' ' + Math.round(s.previousRect.top) + '>' + Math.round(s.currentRect.top)) })) });
      };
      const at = Math.floor(document.querySelector(head)!.parentElement!.getBoundingClientRect().top + scrollY - bar.getBoundingClientRect().height - (bar.contains(document.querySelector('.prr-strip-host')) ? 0 : 56)), from = Math.max(0, at - 40), to = at + 100;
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
const covered = (list: Step[]) => list.filter((s) => s.stuck && s.file < s.strip && s.head < s.strip - 1).map((s) => s.y);

for (const name of Object.keys(PAGES)) {
  test(name + ': the strip sticks under GitHub\u2019s bar without moving or resizing anything', { skip: S.skip, timeout: 60000 }, async () => {
    const { down, up } = await steps(name), all = [...down, ...up];
    if (process.env.PRR_SHIFT_LOG) for (const s of all) console.log(JSON.stringify(s));
    assert.ok(down.some((s) => !s.stuck) && down.some((s) => s.stuck), 'the steps cross the threshold');
    assert.deepEqual({ down: jumps(down), up: jumps(up) }, { down: [], up: [] });
    assert.deepEqual(covered(down), [], 'the strip covers no file header');
    assert.equal(new Set(all.map((s) => s.height + 'x' + s.width)).size, 1, 'stuck or not, it is the same size');
    if (name.startsWith('classic')) assert.equal(new Set(all.map((s) => (s.foot - s.strip).toFixed(1))).size, 1, 'the strip never moves against the bar');
    for (const s of all.filter((s) => s.stuck)) assert.ok(Math.abs(s.strip - s.height - s.bar) < 0.6, 'stuck at the foot of the bar, at scroll ' + s.y);
    assert.deepEqual(all.flatMap((s) => s.shifts), [], 'the browser reports no layout shift');
  });
}

for (const name of Object.keys(PAGES)) {
  test(name + ': when GitHub\u2019s bar grows, the strip and the file header follow it in the same frame', { skip: S.skip, timeout: 60000 }, async () => {
    const seen = await on(name, (tab: any) => tab.evaluate(async (head: string) => {
      const bar = self.PRR.anchors.header.stickyBar()!, frame = () => new Promise((done) => requestAnimationFrame(done));
      const row = document.querySelector('.prr-strip-host')!.shadowRoot!.querySelector('.prr-strip')!;
      const look = (when: string) => {
        const at = row.getBoundingClientRect();
        const box = bar.getBoundingClientRect(), mine = bar.contains(document.querySelector('.prr-strip-host'));
        return { when, gap: mine ? 0 : at.top - box.bottom, header: document.querySelector(head)!.getBoundingClientRect().top - (mine ? box.bottom - 1 : at.bottom) };
      };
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
      assert.ok(Math.abs(s.gap) < 0.6, s.when + ': the strip is ' + s.gap + 'px from the bar');
      assert.ok(Math.abs(s.header) < 0.6, s.when + ': the header is ' + s.header + 'px from the strip');
    }
  });
}

test('the strip\u2019s room is kept while the comments load, so the files stay where they are', { skip: S.skip, timeout: 60000 }, async () => {
  const card = (n: number) => '<div data-testid="review-thread"><div id="r' + n + '" data-marker-navigation-comment-id="PRRC_' + n + '" class="ReviewThreadContainer__a"><div data-testid="comment-header" class="ActivityHeaderContainer__a"><a data-testid="avatar-link">kim</a></div><div class="BodyHTMLContainer__a"><div class="markdown-body"><p>Comment</p></div></div></div></div>';
  const rows = ROWS.map((r: object) => Object.assign({}, r, { author: 'kim', mine: false, pending: false }));
  for (const [posted, kept] of [[rows, true], [[], false]] as const) {
    const got = await on('new Files changed', async (tab: any) => {
      const look = () => tab.evaluate(() => ({ top: document.querySelector('[role="region"]')!.getBoundingClientRect().top, head: getComputedStyle(document.querySelector('[class*="diffHeaderWrapper__"]')!).top, room: document.querySelectorAll('.prr-strip-host').length }));
      const before = await look(), hidden = !(await tab.locator('.prr-strip').isVisible());
      await tab.evaluate(() => (window as any).release());
      await tab.waitForTimeout(800);
      return { before, hidden, after: await look() };
    }, { rows: posted as any, slow: true, add: card(1) + card(2) });
    assert.equal(got.before.room, 1);
    assert.equal(got.hidden, true, 'nothing is drawn in it yet');
    if (kept) assert.deepEqual(got.after, got.before);
    else assert.equal(got.after.room, 0, 'the room goes when there is nothing to show');
  }
});
