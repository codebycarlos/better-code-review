// Moving between pending comments on a made-up Files changed page: the tracker in GitHub's bar, its cells and its arrows.
// Headless only. Nothing here reaches GitHub: every request but the page itself is refused.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('./harness.ts');

const OPEN = S.copyExtension();
const [main, early] = JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8')).content_scripts;
const entry = { js: [...early.js, ...main.js], css: [...early.css, ...main.css] };
const CSS = fs.readFileSync(path.join(__dirname, 'fixtures', 'real-page.css'), 'utf8');
const SHOTS = process.env.PRR_SHOTS;

const FILES = ['src/cart/total.ts', 'src/cart/view.ts', 'src/menu/list.ts'];
const sha = (p: any) => crypto.createHash('sha256').update(p).digest('hex');
// 20 comments: 7, 7 and 6, the fifth one tall
const PLAN: any[] = [];
FILES.forEach((file, f) => { for (let i = 0; i < [7, 7, 6][f]; i++) PLAN.push({ n: PLAN.length + 1, file, line: 10 + i * 9 }); });

const thread = ({ n, file, line }: any) => `<tr class="diffLineRow__a"><td class="diffTextCell__a" data-diff-cell="text" data-diff-side="right" data-diff-line-key="b:${line}-l:null-r:${line}" data-line-anchor="diff-${sha(file)}R${line}" data-line-number="${line}">
  <code>const line${line} = ${line};</code><div class="markersWrapper__a"><div class="border"><div data-testid="review-thread"><div id="r${n}" data-marker-navigation-comment-id="PRRC_${n}" class="ReviewThreadContainer__a">
  <div data-testid="comment-header" class="ActivityHeaderContainer__a"><a data-testid="avatar-link">me</a> <span data-testid="pending-badge" class="prc-Label-Label">Pending</span></div>
  <div class="BodyHTMLContainer__a"><div><div class="markdown-body"><p>Comment ${n}</p>${n === 5 ? '<p>more</p>'.repeat(25) : ''}</div></div></div></div></div></div></div></td></tr>`;
const code = '<tr><td style="height:120px"><code>unchanged();</code></td></tr>';
const diff = (file: any, closed: any) => `<div class="diffEntry__a"><div id="diff-${sha(file)}" class="diffTargetable__a" role="region">
  <div class="diffHeaderWrapper__a"><div class="diff-file-header__a">
    <button type="button" aria-labelledby="t-${sha(file)}" class="toggle">v</button><span id="t-${sha(file)}" class="prc-TooltipV2-Tooltip-a">${closed ? 'Expand' : 'Collapse'} file</span>
    <h3><a href="#diff-${sha(file)}">${file}</a></h3><button type="button" class="lines" aria-label="Expand all lines: ${file}">lines</button></div></div>
  <table class="tableLayoutFixed__a"${closed ? ' hidden' : ''}><tbody>${PLAN.filter((c) => c.file === file).map((c) => code + thread(c)).join('')}${code}</tbody></table></div></div>`;

const page = ({ closed = '', without = [] as string[], classic = false, scheme = 'light' } = {}) => `<!doctype html><html data-color-mode="${scheme}" data-light-theme="light" data-dark-theme="dark"><head><meta charset="utf-8"><meta name="user-login" content="me"><style>${CSS}
  section[class*="stickyHeader__"] { box-sizing: border-box; height: 60px; display: flex; align-items: center; gap: 8px; padding: 0 16px; white-space: nowrap; }
  section .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
  section > button { flex: none; height: 32px; }
  [data-testid="diff-content"] { padding: 16px; }
  [class*="diffHeaderWrapper__"] { position: sticky; top: 60px; z-index: 5; }
  [class*="diff-file-header__"] { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; background: light-dark(#f6f8fa, #151b23); }
  [class*="diff-file-header__"] h3 { margin: 0; font-size: 12px; overflow: hidden; }
  table[hidden] { display: none; } code { font: 12px ui-monospace, monospace; }
</style></head><body>
<header style="height:140px;padding:16px">A made-up pull request</header>
<section class="stickyHeader__a"><span class="title">Add a basket total #42</span><span class="viewed">0 / 3 viewed</span><button type="button" class="ReviewMenuButton__a">Submit review</button><button type="button" class="gear">S</button></section>
<div data-testid="diff-content"><div data-testid="progressive-diffs-list" style="display:flex;flex-direction:column;gap:16px">${FILES.filter((f) => !without.includes(f)).map((f) => diff(f, f === closed)).join('')}</div></div>
<div style="height:600px"></div>
<script>
  window.pressed = [];
  document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !b.closest('.diffTargetable__a')) return; pressed.push(b.getAttribute('aria-label') || 'toggle');
    if (b.classList.contains('toggle')) b.closest('.diffTargetable__a').querySelector('table').hidden = false; });
</script></body></html>`;

function fake(arg: any) {
  const state = { data: {}, rows: arg.rows, commands: arg.commands, author: arg.author, files: arg.files };
  const answer = (m: any) => {
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: state.author, state: 'open', comments: state.rows, data: state.data, commands: state.commands };
    if (m.op === 'comment_save') { (state.data as any)[m.fields.node_id] = { status: m.fields.status }; return Object.assign({ ok: true }, m.fields); }
    if (m.op === 'pr_files' && state.files) return { ok: true, files: state.files };
    if (m.op === 'delete_ai') return { ok: true, ids: state.rows.filter((r: any) => r.ai).map((r: any) => r.node_id), kept: 2 };
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  window.fake = state;
  const get = (keys: any, done: any) => { if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); } const out = keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {}; if (done) done(out); return Promise.resolve(out); };
  (window as any).chrome = { runtime: { id: 'x', getURL: (p: any) => p, sendMessage: (m: any, cb: any) => { const r = answer(m); if (cb) cb(r); return Promise.resolve(r); }, onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async (what: any) => { (window as any).kept = what['prr.track']; } }, sync: { get, set: async () => {} }, onChanged: event } };
}

const rows = (extra = []) => PLAN.map((c) => ({ id: c.n, node_id: 'PRRC_' + c.n, author: 'me', mine: true, pending: true, body: 'Comment ' + c.n, ai: c.n === 1, thread: 'T' + c.n, resolved: false, path: c.file, line: c.line, old: false, outdated: false })).concat(extra);

let browser: any;
test.after(async () => { if (browser) await browser.close(); });

// moves the page's clock on in steps, with a real frame after each: scrolling and IntersectionObserver need one
const pass = async (tab: any, ms: number) => {
  const steps = Math.max(2, Math.ceil(ms / 400));
  for (let i = 0; i < steps; i++) { await tab.clock.runFor(Math.ceil(ms / steps)); await tab.waitForTimeout(20); }
};

async function on(options: any, run: any) {
  browser = browser || await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width: options.width || 1469, height: 800 }, colorScheme: options.scheme || 'light' });
  try {
    const url = 'https://github.com/acme/widgets/pull/42/' + (options.suffix || 'changes');
    const tab = await ctx.newPage();
    if (!options.realTime) await tab.clock.install();
    const errors: any[] = [];
    tab.on('pageerror', (e: any) => errors.push(String(e)));
    await tab.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: options.html || page(options) }) : route.abort()));
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
    await tab.evaluate('(' + fake + ')(' + JSON.stringify({ rows: options.rows || rows(), commands: options.commands || 'ok', author: options.author || 'sam', files: options.files && FILES.map((path) => ({ path, state: 'unviewed' })) }) + ')');
    for (const file of entry.js) await tab.addScriptTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    for (const file of entry.css) await tab.addStyleTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    await tab.evaluate(() => { self.PRR.block.reset(); self.PRR.loop.schedule(); });
    await tab.locator('.prr-tracker').waitFor({ timeout: 8000 });
    await pass(tab, 400);
    await run(tab);
    assert.deepStrictEqual(errors, []);
  } finally { await ctx.close(); }
}

const shot = async (tab: any, name: string) => { if (SHOTS) await tab.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const nav = (tab: any) => tab.locator('.prr-tracker');
const press = async (tab: any, at: any) => { await tab.mouse.click(at.x, at.y); await pass(tab, 500); };
const centre = async (part: any) => { const b = await part.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
// where the comment's thread landed, and the file it is in
const landed = (tab: any, n: any) => tab.evaluate((id: any) => {
  const top = document.getElementById('r' + id)!.closest('[data-testid="review-thread"]')!.getBoundingClientRect().top;
  return Math.round(top);
}, n);
const focusName = (tab: any) => tab.evaluate(() => { let at = document.activeElement; while (at!.shadowRoot && at!.shadowRoot.activeElement) at = at!.shadowRoot.activeElement; return at!.getAttribute('aria-label') || at!.textContent.trim(); });
// "Comment 3 of 20, ready, total.ts, line 10" reads here as "3 of 20"
const current = (tab: any) => nav(tab).locator('.prr-track-cell[aria-current]');
const count = async (tab: any) => (await current(tab).getAttribute('aria-label')).match(/\d+ of \d+/)[0];
const toggled = (tab: any) => nav(tab).locator('.prr-track-mode[aria-pressed="true"]').getAttribute('aria-label');
const label = (tab: any) => nav(tab).locator('.prr-track-label').textContent();
// bar, file header, air
const UNDER = 52 + 40 + 16;
// a message said under the bar pushes the landing down by its own height, so it covers nothing
const under = (tab: any) => tab.evaluate(() => { const said = document.querySelector('.prr-said-host'); return said ? (said as any).offsetHeight : 0; }).then((h: any) => UNDER + h);

test('21 presses of Next without moving the pointer put every comment in view, and Previous goes back the same way', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await scrollDown(tab);
    assert.strictEqual(await current(tab).count(), 0);
    const next = await centre(nav(tab).getByRole('button', { name: 'Next pending comment' }));
    const from = [];
    await press(tab, next);
    const first = Number((await count(tab)).split(' ')[0]);
    for (let i = 0; i < 21; i++) {
      if (i) await press(tab, next);
      const n = Number((await count(tab)).split(' ')[0]);
      from.push(n);
      const top = await landed(tab, n);
      assert.ok(Math.abs(top - await under(tab)) <= 2, 'comment ' + n + ' lands at ' + top);
      assert.strictEqual(await focusName(tab), 'Next pending comment');
      assert.strictEqual(await tab.locator('.prr-announce').textContent().then((t: import('node:test').TestContext) => (t as any).includes('Comment ' + n + ' of 20. ' + PLAN[n - 1].file + ', line ' + PLAN[n - 1].line + '.')), true);
      if (i === 4) await shot(tab, 'landed');
    }
    assert.deepStrictEqual(from, Array.from({ length: 21 }, (_, i) => (first - 1 + i) % 20 + 1));
    const prev = await centre(nav(tab).getByRole('button', { name: 'Previous pending comment' }));
    for (let i = 1; i <= 21; i++) {
      await press(tab, prev);
      const n = (from[20] - 1 - i + 40) % 20 + 1;
      assert.strictEqual(await count(tab), n + ' of 20');
      assert.ok(Math.abs(await landed(tab, n) - await under(tab)) <= 2, 'comment ' + n);
    }
    assert.strictEqual(await focusName(tab), 'Previous pending comment');
  });
});
const scrollDown = async (tab: any) => { await tab.evaluate(() => window.scrollTo(0, 700)); await pass(tab, 300); };

// 5 pending of yours; 12 threads left open by others (one with a reply); one resolved, one outdated, one not on a line
const posted = (c: any, more?: any) => Object.assign({}, c, { author: 'kim', mine: false, pending: false, ai: false }, more);
const mixed = () => {
  const all = rows();
  return all.slice(0, 5)
    .concat(all.slice(5, 17).map((c) => posted(c)))
    .concat([posted(all[17], { resolved: true }), posted(all[18], { outdated: true })])
    .concat([posted(all[5], { id: 90, node_id: 'PRRC_90' }), posted(all[19], { id: 91, node_id: 'PRRC_91', thread: '', path: '', line: null })]);
};

// your own pull request: every conversation others started, resolved and outdated ones too
const own = (list: any[]) => ({ rows: list, author: 'me' });

test('your own pull request: the arrows go through the conversations oldest first, round and back, and a reply is not a stop', { skip: S.skip }, async () => {
  const list = rows().slice(0, 6).map((c) => posted(c));
  // written in another order than the page shows them, with a reply to the last
  [40, 10, 60, 20, 50, 30].forEach((id, i) => { list[i].id = id; });
  list.push(posted(list[2], { id: 90, node_id: 'PRRC_90' }));
  await on(own(list), async (tab: any) => {
    assert.strictEqual(await label(tab), 'comments addressed');
    const next = nav(tab).getByRole('button', { name: 'Next comment' });
    const seen = [];
    for (let i = 0; i < 7; i++) {
      await next.click();
      await pass(tab, 500);
      assert.strictEqual(await count(tab), (i % 6 + 1) + ' of 6');
      const n = [2, 4, 6, 1, 5, 3][i % 6];
      seen.push(Math.abs(await landed(tab, n) - await under(tab)) <= 2);
    }
    assert.ok(seen.every(Boolean), seen.join());
    assert.match(await tab.locator('.prr-announce').textContent(), /^Back to the first comment\. Comment 1 of 6\. src\/cart\/total\.ts, line 19\. Open\.$/);
    assert.match((await tab.locator('.prr-page-said').allTextContents()).join(''), /Back to the first comment\./);
    await nav(tab).getByRole('button', { name: 'Previous comment' }).click();
    await pass(tab, 500);
    assert.strictEqual(await count(tab), '6 of 6');
    assert.match(await tab.locator('.prr-announce').textContent(), /^Back to the last comment\./);
  });
});

test('pressing a cell goes to its comment and takes the focus there', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await nav(tab).getByRole('button', { name: /^Comment 12 of 20/ }).click();
    await pass(tab, 600);
    assert.strictEqual(await count(tab), '12 of 20');
    assert.ok(Math.abs(await landed(tab, 12) - UNDER) <= 2);
    assert.ok(await tab.evaluate(() => document.activeElement!.contains(document.getElementById('r12'))));
    await nav(tab).getByRole('button', { name: 'Next pending comment' }).click();
    await pass(tab, 600);
    assert.strictEqual(await count(tab), '13 of 20', 'the arrows go on from there');
  });
});

test('a status and a resolved conversation change the count without moving the page', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await tab.evaluate(async () => { window.fake.data.PRRC_1 = { status: 'improve' }; window.fake.data.PRRC_2 = { status: 'ready' }; await self.PRR.block.refresh(); });
    assert.strictEqual(await toggled(tab), 'Comments, 1 of 20 ready');
    assert.deepStrictEqual([await nav(tab).locator('.prr-track-work').count(), await nav(tab).locator('.prr-track-done').count()], [1, 1]);
  });
  await on(own(rows().slice(0, 6).map((c) => posted(c))), async (tab: any) => {
    const at = await tab.evaluate(() => window.scrollY);
    await tab.evaluate(async () => { window.fake.rows[3].resolved = true; await self.PRR.block.refresh(); });
    assert.strictEqual(await toggled(tab), 'Comments, 1 of 6 addressed');
    assert.strictEqual(await tab.evaluate(() => window.scrollY), at);
  });
});

test('the comment you were on leaves the list: Next goes on from its place', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await nav(tab).getByRole('button', { name: /^Comment 5 of 20/ }).click();
    await pass(tab, 600);
    await tab.evaluate(async () => { window.fake.rows = window.fake.rows.filter((r: any) => r.id !== 5); await self.PRR.block.refresh(); });
    await nav(tab).getByRole('button', { name: 'Next pending comment' }).click();
    await pass(tab, 600);
    assert.strictEqual(await count(tab), '5 of 19');
    assert.match(await tab.locator('.prr-announce').textContent(), /line 55\./);
  });
});

test('pressing GitHub\u2019s Resolve conversation reads the comments again, and our code never presses it', { skip: S.skip }, async () => {
  await on(own(mixed()), async (tab: any) => {
    await tab.evaluate(() => {
      const button = document.createElement('button');
      button.textContent = 'Resolve conversation';
      button.id = 'resolve';
      button.addEventListener('click', () => { window.fake.rows.forEach((r: any) => { if (r.thread === 'T6') r.resolved = true; }); });
      document.getElementById('r6')!.append(button);
    });
    assert.strictEqual(await toggled(tab), 'Comments, 1 of 14 addressed');
    await tab.locator('#resolve').click();
    await nav(tab).locator('[aria-label="Comments, 2 of 14 addressed"]').waitFor({ state: 'attached', timeout: 8000 });
    assert.deepStrictEqual(await tab.evaluate(() => (window as any).pressed), ['toggle']);
  });
});
