// Scrolling the strip into its place under GitHub's sticky bar moves nothing but the page itself: it only changes its paint.
// Headless only, on the saved Files changed pages. PRR_SHIFT_LOG=1 prints every step,
// PRR_EXT_DIR loads another copy of the extension.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const FROM = process.env.PRR_EXT_DIR || S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(FROM, 'manifest.json'), 'utf8')).content_scripts[0];
const STEP = 2;

// the saved pages lack GitHub's rules for what sticks, and their files are too short to scroll
const PAGES: Record<string, { fixture: string; suffix: string; head: string; css: string }> = {
  'new Files changed': { fixture: 'react-files.html', suffix: 'changes', head: '[class*="diffHeaderWrapper__"]',
    css: 'section[class*="stickyHeader__"] { box-sizing: border-box; height: 60px; align-items: center; } section > .prc-Stack-Stack-UQ9k6 { display: flex; align-items: center; gap: 8px; } [class*="ReviewMenuButton"] { height: 32px; } [class*="diffHeaderWrapper__"] { position: sticky; top: 60px; z-index: 5; } [role="region"] { min-height: 900px; } header { height: 140px; }' },
  'classic Files changed': { fixture: 'classic-files-header.html', suffix: 'files', head: '.file-header',
    css: '.pr-toolbar { position: sticky; top: 0; z-index: 10; box-sizing: border-box; height: 60px; padding: 14px 16px; background: #0d1117; } .diffbar { display: flex; flex: 1; align-items: center; gap: 8px; white-space: nowrap; } .show-if-stuck { display: none; } .file-header { position: sticky; top: 60px; z-index: 5; min-height: 40px; background: #151b23; } .file { min-height: 900px; }' }
};

function fake({ rows, slow }: { rows: unknown[]; slow: boolean }) {
  const event = { addListener() {}, removeListener() {} };
  const answer = (m: any) => (m.op === 'pr_comments' ? { ok: true, viewer: 'me', author: 'sam', state: 'open', comments: rows, data: {}, commands: 'ok' } : { ok: false, state: 'bad-op' });
  const send = (m: any, done: any) => {
    const reply = slow && m.op === 'pr_comments' ? (m.fields.cached ? Promise.resolve({ ok: true, last: null, data: {} }) : new Promise((go) => { (window as any).release = () => go(answer(m)); })) : Promise.resolve(answer(m));
    if (done) reply.then(done);
    return reply;
  };
  const get = (keys: any, done: any) => {
    const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
    if (done) done(out);
    return Promise.resolve(out);
  };
  (window as any).chrome = {
    runtime: { id: 'x', getURL: (p: string) => p, sendMessage: send, onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

let browser: any;
test.after(async () => { if (browser) await browser.close(); });

const ROWS = [1, 2, 3].map((n) => ({ id: n, node_id: 'PRRC_' + n, author: 'me', mine: true, pending: true, body: 'Comment ' + n, ai: false, thread: 'T' + n, resolved: false, path: 'src/app.ts', line: n, old: false, outdated: false }));
interface Step { y: number; strip: number; height: number; width: number; stuck: boolean; bar: number; head: number; file: number; shifts: { value: number; parts: string[] }[] }

async function on(name: string, run: (tab: any) => Promise<any>, { rows = ROWS, slow = false, add = '' } = {}): Promise<any> {
  const spec = PAGES[name]!;
  browser = browser || await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1470, height: 800 }, colorScheme: 'dark' });
  try {
    const tab = await ctx.newPage();
    const url = 'https://github.com/acme/widgets/pull/42/' + spec.suffix;
    const body = S.fixture(spec.fixture).replace(/data-color-mode="\w+"/, 'data-color-mode="dark"').replace('</head>', () => '<style>' + spec.css + '</style></head>');
    await tab.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body }) : route.abort()));
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
    await tab.evaluate((html: string) => document.querySelector('[role="region"], .file')!.insertAdjacentHTML('beforeend', html), add);
    await tab.evaluate('(' + fake + ')(' + JSON.stringify({ rows, slow }) + ')');
    for (const file of entry.js) await tab.addScriptTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    for (const file of entry.css) await tab.addStyleTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    await tab.evaluate(() => { self.PRR.block.reset(); self.PRR.loop.schedule(); });
    if (!slow) await tab.locator('.prr-strip').waitFor({ timeout: 8000 });
    await tab.waitForTimeout(800);
    return await run(tab);
  } finally { await ctx.close(); }
}

const steps = (name: string): Promise<{ down: Step[]; up: Step[] }> => on(name, (tab) => tab.evaluate(async ({ head, step }: { head: string; step: number }) => {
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
          bar: bar.getBoundingClientRect().bottom, head: rect(head).top, file: document.querySelector(head)!.parentElement!.getBoundingClientRect().top,
          shifts: found.splice(0).concat(watch.takeRecords()).map((e: any) => ({ value: e.value, parts: e.sources.map((s: any) => label(s.node) + ' ' + Math.round(s.previousRect.top) + '>' + Math.round(s.currentRect.top)) })) });
      };
      const at = Math.floor(rect('.prr-strip-host').top + scrollY - bar.offsetHeight), from = Math.max(0, at - 40), to = at + 100;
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
    for (const s of all.filter((s) => s.stuck)) assert.ok(Math.abs(s.strip - s.height - s.bar) < 0.6, 'stuck at the foot of the bar, at scroll ' + s.y);
    assert.deepEqual(all.flatMap((s) => s.shifts), [], 'the browser reports no layout shift');
  });
}

for (const name of Object.keys(PAGES)) {
  test(name + ': when GitHub\u2019s bar grows, the strip and the file header follow it in the same frame', { skip: S.skip, timeout: 60000 }, async () => {
    const seen = await on(name, (tab) => tab.evaluate(async (head: string) => {
      const bar = self.PRR.anchors.header.stickyBar()!, frame = () => new Promise((done) => requestAnimationFrame(done));
      const row = document.querySelector('.prr-strip-host')!.shadowRoot!.querySelector('.prr-strip')!;
      const look = (when: string) => {
        const at = row.getBoundingClientRect();
        return { when, gap: at.top - bar.getBoundingClientRect().bottom, header: document.querySelector(head)!.getBoundingClientRect().top - at.bottom };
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
      for (const height of [65, 72, 60]) {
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
  const rows = ROWS.map((r) => Object.assign({}, r, { author: 'kim', mine: false, pending: false }));
  for (const [posted, kept] of [[rows, true], [[], false]] as const) {
    const got = await on('new Files changed', async (tab) => {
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
