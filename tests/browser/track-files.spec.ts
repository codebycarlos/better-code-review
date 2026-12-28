// Files mode of the tracker on a made-up Files changed page: the list, the file you are on, the arrows, a Viewed tick, and no helper.
// Headless only. Nothing here reaches GitHub: every request but the page itself is refused.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('./harness.ts');

const OPEN = S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8')).content_scripts[0];
const NAMES = ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts', 'src/e.ts'];
const sha = (p: string) => crypto.createHash('sha256').update(p).digest('hex');
const list = (states: Record<string, string> = {}) => NAMES.map((name) => ({ path: name, state: states[name] || 'unviewed' }));

const react = (name: string, on: boolean) => `<div id="diff-${sha(name)}" role="region" class="file-box"><div class="diffHeaderWrapper__a"><h3>${name}</h3>
  <button type="button" class="mark" aria-pressed="${on}" aria-label="${on ? 'Viewed' : 'Not Viewed'}">Viewed</button></div><table><tbody><tr class="diffLineRow__a"><td data-diff-cell="text">code</td></tr></tbody></table></div>`;
const classic = (name: string, on: boolean) => `<div class="file file-box" data-tagsearch-path="${name}"><div class="file-header" data-path="${name}">${name}
  <label class="js-reviewed-toggle"><input type="checkbox" class="js-reviewed-checkbox"${on ? ' checked' : ''}> Viewed</label></div><table class="diff-table"><tbody><tr><td class="blob-code">code</td></tr></tbody></table></div>`;

const page = ({ drawn = NAMES, viewed = [] as string[], total = NAMES.length, old = false, tree = [] as string[] }) => `<!doctype html><html><head><meta charset="utf-8"><meta name="user-login" content="me"><style>
  body { margin: 0; } section { position: sticky; top: 0; height: 60px; z-index: 9; background: #fff; } .file-box { height: 600px; margin-bottom: 16px; }
</style></head><body><header style="height:140px">A made-up pull request</header>
<section class="${old ? 'pr-toolbar' : 'stickyHeader__a'}"><span>Add a total #42</span><span><b>${viewed.length}</b> / ${total} viewed</span><button type="button" class="ReviewMenuButton__a">Submit review</button></section>
<nav>${tree.map((name) => `<a href="#diff-${sha(name)}" data-name="${name}">${name}</a>`).join('')}</nav>
<main>${drawn.map((name) => (old ? classic : react)(name, viewed.includes(name))).join('')}</main>
<script>
  document.addEventListener('click', (e) => {
    const mark = e.target.closest('.mark');
    if (mark) { const on = mark.getAttribute('aria-pressed') !== 'true'; mark.setAttribute('aria-pressed', on); mark.setAttribute('aria-label', on ? 'Viewed' : 'Not Viewed'); }
  });
</script></body></html>`;

function fake(files: any) {
  const state: any = { files, asked: 0, failing: null };
  (window as any).fake = state;
  const answer = (m: any) => {
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'pr_files') { state.asked++; if (state.failing) return state.failing; return state.files ? { ok: true, head: 'a', files: state.files } : { ok: false, state: 'host-missing' }; }
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'sam', state: 'open', comments: [], data: {}, commands: 'missing' };
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => { const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {}; if (done) done(out); return Promise.resolve(out); };
  (window as any).chrome = { runtime: { id: 'x', getURL: (p: any) => p, sendMessage: (m: any) => Promise.resolve(answer(m)), onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event } };
}

let browser: any;
test.after(async () => { if (browser) await browser.close(); });

async function on(options: any, run: (tab: any) => Promise<void>) {
  browser = browser || await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const url = 'https://github.com/acme/widgets/pull/42/' + (options.suffix || 'changes');
    const tab = await ctx.newPage(), errors: string[] = [];
    tab.on('pageerror', (e: any) => errors.push(String(e)));
    await tab.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: page(options) }) : route.abort()));
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
    await tab.evaluate('(' + fake + ')(' + JSON.stringify(options.files === undefined ? list() : options.files) + ')');
    for (const file of entry.js) await tab.addScriptTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    // a tracker of our own, so that this tests the module and not where the bar puts it
    await tab.evaluate(() => {
      const w = window as any, T = self.PRR.trackFiles, ctx = () => self.PRR.anchors.pageContext()!;
      const now = () => ({ mode: 'files' as const, files: (w.side = T.side(ctx())), comments: null });
      const made = self.PRRUI.tracker.build(now(), { go: (i, how) => { w.how = how; T.go(i, how); }, mode() {} });
      const before = self.PRR.block.redrawBar;
      self.PRR.block.redrawBar = () => { before(); made.update(now()); };
      self.PRR.pageActions.track = () => made.update(now());
      const { host } = self.PRRUI.shadow('div', 'prr-test-host', made.root);
      // the bar's own tracker would push this one onto a second row
      document.head.insertAdjacentHTML('beforeend', '<style>.prr-tracker-host { display: none !important; }</style>');
      document.querySelector('section')!.append(host);
    });
    await tab.waitForTimeout(400);
    await run(tab);
    assert.deepStrictEqual(errors, []);
  } finally { await ctx.close(); }
}
const side = (tab: any) => tab.evaluate(() => (window as any).side);
const words = (tab: any, host: string) => tab.evaluate((selector: string) => Array.from(document.querySelectorAll(selector), (node) => Array.from(node.shadowRoot!.querySelectorAll('[role="status"], .prr-notice, .prr-page-said'), (part) => part.textContent).join(' ')).join(' '), host);
const states = async (tab: any) => (await side(tab)).items.map((f: any) => f.state).join(' ');
const arrow = async (tab: any, name: string) => { await tab.locator('.prr-test-host').getByRole('button', { name: new RegExp('^' + name) }).click(); await tab.waitForTimeout(450); };
const top = (tab: any, name: string) => tab.evaluate((id: string) => Math.round(document.getElementById(id)!.getBoundingClientRect().top), 'diff-' + sha(name));
const mark = (tab: any, name: string) => tab.evaluate((id: string) => (document.getElementById(id)!.querySelector('.mark') as HTMLElement).click(), 'diff-' + sha(name));

test('lists every file the helper names, and keeps a changed one apart', { skip: S.skip }, async () => {
  await on({ viewed: ['src/b.ts'], drawn: NAMES.slice(0, 3), files: list({ 'src/b.ts': 'viewed', 'src/c.ts': 'changed', 'src/e.ts': 'viewed' }) }, async (tab) => {
    assert.strictEqual(await states(tab), 'unviewed viewed changed unviewed viewed');
    assert.strictEqual((await side(tab)).at, -1);
  });
});

test('the arrows step through the files not viewed, from the one on the screen, and go round', { skip: S.skip }, async () => {
  await on({ viewed: ['src/b.ts'], files: list({ 'src/b.ts': 'viewed' }) }, async (tab) => {
    for (const name of ['src/a.ts', 'src/c.ts', 'src/d.ts']) { await arrow(tab, 'Next'); assert.strictEqual(await top(tab, name), 60, name); }
    await arrow(tab, 'Previous');
    assert.strictEqual(await top(tab, 'src/c.ts'), 60);
    // the reader scrolls on: Next follows on from there
    await tab.mouse.move(400, 500);
    await tab.mouse.wheel(0, 650);
    await tab.waitForTimeout(500);
    assert.strictEqual((await side(tab)).at, 3);
    await arrow(tab, 'Next');
    // the last file may not reach the bar, and it is still the one you are on
    assert.strictEqual((await side(tab)).at, 4);
    await arrow(tab, 'Next');
    assert.strictEqual((await side(tab)).at, 0);
    assert.match(await words(tab, '.prr-said-host'), /Back to the top of the files\./);
    await arrow(tab, 'Next');
    assert.strictEqual(await words(tab, '.prr-said-host'), '');
  });
});

test('ticking Viewed changes the cells at once, and the list is read again', { skip: S.skip }, async () => {
  await on({ files: list({ 'src/c.ts': 'changed' }) }, async (tab) => {
    const asked = await tab.evaluate(() => (window as any).fake.asked);
    await mark(tab, 'src/a.ts');
    await mark(tab, 'src/c.ts');
    await tab.waitForTimeout(100);
    assert.strictEqual(await states(tab), 'viewed unviewed viewed unviewed unviewed');
    // unticked is not changed
    await mark(tab, 'src/c.ts');
    await tab.waitForTimeout(100);
    assert.strictEqual(await states(tab), 'viewed unviewed unviewed unviewed unviewed');
    // GitHub takes the file off the page before the helper has answered: the tick stands
    await tab.evaluate((id: string) => document.getElementById(id)!.remove(), 'diff-' + sha('src/a.ts'));
    await tab.waitForTimeout(600);
    assert.match(await states(tab), /^viewed/);
    await tab.waitForTimeout(1300);
    assert.strictEqual(await tab.evaluate(() => (window as any).fake.asked), asked + 1);
  });
});

test('a tick on the classic page counts too', { skip: S.skip }, async () => {
  await on({ old: true, suffix: 'files' }, async (tab) => {
    await tab.locator('.js-reviewed-checkbox').nth(1).check();
    await tab.waitForTimeout(100);
    assert.strictEqual(await states(tab), 'unviewed viewed unviewed unviewed unviewed');
  });
});

test('without the helper it lists the files only when the page holds all of them', { skip: S.skip }, async () => {
  await on({ files: null, viewed: ['src/b.ts'] }, async (tab) => {
    assert.strictEqual(await states(tab), 'unviewed viewed unviewed unviewed unviewed');
    await arrow(tab, 'Next');
    assert.strictEqual(await top(tab, 'src/a.ts'), 60);
  });
  await on({ files: null, drawn: NAMES.slice(0, 3) }, async (tab) => { assert.strictEqual(await side(tab), null); });
  await on({ files: null, total: 9 }, async (tab) => { assert.strictEqual(await side(tab), null); });
  // one commit is not the pull request
  await on({ suffix: 'changes/abc1234' }, async (tab) => { assert.strictEqual(await side(tab), null); });
});

test('a file not drawn yet is asked for in the file tree, whose order the cells follow', { skip: S.skip }, async () => {
  const tree = ['src/e.ts', ...NAMES.slice(0, 4)];
  await on({ drawn: NAMES.slice(0, 2), tree }, async (tab) => {
    assert.deepStrictEqual((await side(tab)).items.map((f: any) => f.path), tree);
    await tab.evaluate((html: string) => {
      document.querySelector('[data-name="src/e.ts"]')!.addEventListener('click', () => setTimeout(() => document.querySelector('main')!.insertAdjacentHTML('afterbegin', html), 200));
    }, react('src/e.ts', false));
    await arrow(tab, 'Next');
    await tab.waitForTimeout(500);
    assert.strictEqual(await top(tab, 'src/e.ts'), 60);
  });
});

test('a file GitHub never draws is said so, and the page goes back', { skip: S.skip }, async () => {
  await on({ drawn: NAMES.slice(0, 2), viewed: NAMES.slice(0, 2), files: list({ 'src/a.ts': 'viewed', 'src/b.ts': 'viewed' }) }, async (tab) => {
    await arrow(tab, 'Next');
    await tab.waitForTimeout(3000);
    assert.match(await words(tab, '.prr-said-host'), /GitHub has not loaded src\/c\.ts yet\./);
    assert.strictEqual(await tab.evaluate(() => Math.round(scrollY)), 0);
  });
});

test('going to a file from its cell takes the focus there', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    await tab.evaluate(() => self.PRR.trackFiles.go(2, { mode: 'files', from: 'cell', by: 0, wrapped: false }));
    assert.strictEqual(await tab.evaluate(() => document.activeElement!.id), 'diff-' + sha('src/c.ts'));
    assert.match(await words(tab, '.prr-announce-host'), /File 3 of 5\. src\/c\.ts\. Not viewed\./);
  });
});

test('a list that could not be read is asked for again', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    const asked = () => tab.evaluate(() => (window as any).fake.asked);
    // the page is left and come back to, with GitHub out of reach
    for (const failing of [{ ok: false, state: 'host-error' }, { ok: true, unavailable: 'GitHubError' }]) {
      const before = await asked();
      await tab.evaluate((reply: any) => { (window as any).fake.failing = reply; self.PRR.trackFiles.remove(); self.PRR.block.redrawBar(); }, failing);
      await tab.waitForTimeout(200);
      assert.strictEqual(await asked(), before + 1);
      await tab.evaluate(() => { (window as any).fake.failing = null; });
      await tab.waitForTimeout(10500);
      assert.strictEqual(await asked(), before + 2);
      assert.strictEqual((await side(tab)).items.length, NAMES.length);
    }
    // with no helper there is nothing to ask again
    await tab.evaluate(() => { (window as any).fake.failing = { ok: false, state: 'host-missing' }; self.PRR.trackFiles.remove(); self.PRR.block.redrawBar(); });
    const before = await asked();
    await tab.waitForTimeout(10500);
    assert.strictEqual(await asked(), before);
  });
});

test('leaving Files changed stops following the page, and coming back reads the list again with the old one shown', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    const got = await tab.evaluate(async (names: string[]) => {
      const w = window as any, T = self.PRR.trackFiles, ctx = self.PRR.anchors.pageContext()!, before = w.fake.asked;
      T.rest();
      let redraws = 0;
      const redraw = self.PRR.block.redrawBar;
      self.PRR.block.redrawBar = () => { redraws++; };
      (document.querySelector('.mark') as HTMLElement).click();
      await new Promise((done) => setTimeout(done, 100));
      const away = redraws;
      self.PRR.block.redrawBar = redraw;
      w.fake.files = names.concat('src/new.ts').map((path) => ({ path, state: 'unviewed' }));
      const at = T.side(ctx)!.items.length;
      await new Promise((done) => setTimeout(done, 100));
      return { away, at, asked: w.fake.asked - before, after: T.side(ctx)!.items.length };
    }, NAMES);
    assert.deepStrictEqual(got, { away: 0, at: NAMES.length, asked: 1, after: NAMES.length + 1 });
  });
});

test('files to ask for again while one commit is shown are asked for when every change is back', { skip: S.skip }, async () => {
  await on({ files: list() }, async (tab) => {
    const asked = () => tab.evaluate(() => (window as any).fake.asked);
    // the list is read again a while after a tick: by then one commit is shown
    await mark(tab, 'src/a.ts');
    await tab.waitForTimeout(100);
    await tab.evaluate(() => { const A = self.PRR.anchors, real = A.pageContext, w = window as any; w.part = true; A.pageContext = () => { const c = real(); return c && { ...c, wholeDiff: !w.part && c.wholeDiff }; }; self.PRR.loop.schedule(); });
    const before = await asked();
    await tab.waitForTimeout(2500);
    assert.strictEqual(await asked(), before);
    await tab.evaluate(() => { (window as any).part = false; self.PRR.loop.schedule(); document.querySelector('main')!.append(document.createElement('i')); });
    await tab.waitForTimeout(1000);
    assert.strictEqual(await asked(), before + 1);
  });
});

test('leaving Files changed stops a move that is under way', { skip: S.skip }, async () => {
  await on({ files: list(), drawn: NAMES.slice(0, 2), tree: NAMES }, async (tab) => {
    await tab.evaluate(() => { const T = self.PRR.trackFiles; T.go(4, { by: 1, from: 'cell', mode: 'files' } as any); });
    await tab.waitForTimeout(50);
    await tab.evaluate(() => {
      history.pushState({}, '', '/acme/widgets/pull/42');
      self.PRR.loop.schedule();
      (window as any).moves = 0;
      const real = window.scrollTo;
      window.scrollTo = ((...a: any[]) => { (window as any).moves++; (real as any)(...a); }) as any;
      Element.prototype.scrollIntoView = () => { (window as any).moves++; };
    });
    await tab.waitForTimeout(100);
    // the file it was on its way to is drawn after all
    const y = await tab.evaluate((id: string) => {
      const added = document.querySelector('.file-box')!.cloneNode(true) as HTMLElement;
      added.id = id;
      document.querySelector('main')!.append(added);
      (window as any).moves = 0;
      return scrollY;
    }, 'diff-' + sha(NAMES[4]!));
    await tab.waitForTimeout(2500);
    assert.deepStrictEqual(await tab.evaluate(() => [(window as any).moves, scrollY]), [0, y]);
    assert.strictEqual(await words(tab, '.prr-said-host'), '');
  });
});

test('a list that cannot be read is asked for once on coming back to the tab, and not again from an old helper', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    const asked = () => tab.evaluate(() => (window as any).fake.asked);
    const look = (hidden: boolean) => tab.evaluate((away: boolean) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => away });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (away ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    const fail = (state: string) => tab.evaluate((why: string) => { (window as any).fake.failing = { ok: false, state: why }; self.PRR.trackFiles.remove(); self.PRR.block.redrawBar(); }, state);
    await fail('host-error');
    await look(true);
    const before = await asked();
    await tab.waitForTimeout(10500);
    assert.strictEqual(await asked(), before, 'not while hidden');
    await look(false);
    await tab.waitForTimeout(200);
    assert.strictEqual(await asked(), before + 1);
    await fail('bad-op');
    await tab.waitForTimeout(200);
    const old = await asked();
    await tab.waitForTimeout(10500);
    assert.strictEqual(await asked(), old);
  });
});
