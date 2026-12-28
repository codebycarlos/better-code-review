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

test('a closed file is opened by Expand file, and Expand all lines is never pressed', { skip: S.skip }, async () => {
  await on({ closed: FILES[1] }, async (tab: any) => {
    const next = nav(tab).getByRole('button', { name: 'Next pending comment' });
    for (let i = 0; i < 8; i++) { await next.click(); await pass(tab, 600); }
    assert.strictEqual(await count(tab), '8 of 20');
    assert.deepStrictEqual(await tab.evaluate(() => (window as any).pressed), ['toggle']);
    assert.ok(Math.abs(await landed(tab, 8) - UNDER) <= 2);
  });
});

test('a file GitHub has not loaded is not called old, and an outdated comment is', { skip: S.skip }, async () => {
  for (const [outdated, words, action] of [[false, 'GitHub has not loaded src/far.ts yet.', 'Try again'], [true, 'This comment is on an older version of the code.', 'See it on Conversation']]) {
    const far = Object.assign(rows()[0], { id: 99, node_id: 'far', thread: 'far', path: 'src/far.ts', line: 3, outdated });
    await on({ rows: [far] }, async (tab: any) => {
      await nav(tab).getByRole('button', { name: 'Next pending comment' }).click();
      const said = tab.locator('.prr-page-said');
      await said.getByText(words).waitFor({ timeout: 9000 });
      assert.strictEqual(await said.getByRole('button', { name: action }).count(), 1);
    });
  }
});

test('a control reached by keyboard is not left behind the bar or the file header', { skip: S.skip }, async () => {
  await on({ realTime: true }, async (tab: any) => {
    await tab.evaluate(() => {
      const cells = document.querySelectorAll('.diffEntry__a')[0]!.querySelectorAll('td[style]');
      [cells[2], cells[3]].forEach((cell, i) => cell!.prepend(Object.assign(document.createElement('button'), { id: 'key' + i, textContent: 'key' })));
    });
    await scrollDown(tab);
    // the first one sits behind the bar and the header, the second is in the open
    await tab.evaluate(() => { window.scrollBy(0, document.getElementById('key0')!.getBoundingClientRect().top - 80); document.getElementById('key1')!.focus({ preventScroll: true }); });
    await tab.waitForTimeout(100);
    for (let i = 0; i < 20 && await tab.evaluate(() => document.activeElement!.id) !== 'key0'; i++) await tab.keyboard.press('Shift+Tab');
    await tab.waitForTimeout(200);
    const got = await tab.evaluate(() => ({ id: document.activeElement!.id, top: document.activeElement!.getBoundingClientRect().top, head: document.querySelector('[class*="diffHeaderWrapper__"]')!.getBoundingClientRect().bottom }));
    assert.strictEqual(got.id, 'key0');
    assert.ok(got.top >= got.head, 'the control is at ' + got.top + ', the header ends at ' + got.head);
  });
});


test('a status change and scrolling keep the focus', { skip: S.skip }, async () => {
  await on({ rows: rows().reverse() }, async (tab: any) => {
    await scrollDown(tab);
    const next = nav(tab).getByRole('button', { name: 'Next pending comment' });
    await next.focus();
    await tab.evaluate(async () => { window.fake.data.PRRC_1 = { status: 'improve' }; await self.PRR.block.refresh(); });
    assert.strictEqual(await focusName(tab), 'Next pending comment');
    await tab.evaluate(() => window.scrollTo(0, 0));
    await pass(tab, 400);
    assert.strictEqual(await focusName(tab), 'Next pending comment');
  });
});

const menu = async (tab: any) => { await tab.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Review tools' }).click(); return tab.locator('.prr-menu:popover-open'); };
test('the menu stays open when the bar is drawn again, and the delete dialog speaks in two sentences', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    const open = await menu(tab);
    await tab.evaluate(() => self.PRR.block.redrawBar());
    assert.strictEqual(await open.count(), 1);
    await tab.keyboard.press('Escape');
    await pass(tab, 200);
    await (await menu(tab)).getByText('Delete all AI comments').click();
    const said = tab.locator('[data-prr-dialog]');
    await said.waitFor({ state: 'attached' });
    assert.ok((await said.getAttribute('data-prr-dialog')).includes('Comments you wrote or edited stay, including 2 AI comments that were edited or whose review is no longer saved.'));
  });
});

test('pageActions.focus() puts the focus on the Actions button', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await tab.evaluate(() => { (document.activeElement as any)!.blur(); self.PRR.pageActions.focus(); });
    assert.strictEqual(await focusName(tab), 'Review tools');
  });
});

const strip = nav;
const scrollDown = async (tab: any) => { await tab.evaluate(() => window.scrollTo(0, 700)); await pass(tab, 300); };

test('a comment in a folded thread is landed on by its card, with no notice', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await tab.evaluate(() => { (document.querySelector('#r1') as any)!.hidden = true; document.querySelector('#r1')!.before('Resolved'); });
    await strip(tab).getByRole('button', { name: 'Next pending comment' }).click();
    await pass(tab, 1500);
    assert.ok(Math.abs(await landed(tab, 1) - UNDER) <= 2, String(await landed(tab, 1)));
    assert.strictEqual((await tab.locator('.prr-page-said').allTextContents()).join(''), '');
  });
});

// GitHub draws the last file only when the reader nears the end, and there is no file tree
const lazy = (tab: any) => tab.evaluate(() => {
  const last = document.querySelectorAll('.diffEntry__a')[2], list = last.parentNode;
  last.remove();
  window.addEventListener('scroll', function near() {
    if (window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 200) return;
    window.removeEventListener('scroll', near);
    setTimeout(() => list!.append(last), 400);
  });
});

test('a file with no tree link is scrolled to until GitHub draws it', { skip: S.skip }, async () => {
  await on({ rows: rows().slice(14) }, async (tab: any) => {
    await lazy(tab);
    await strip(tab).getByRole('button', { name: 'Next pending comment' }).click();
    await pass(tab, 4000);
    assert.ok(Math.abs(await landed(tab, 15) - UNDER) <= 2);
    assert.strictEqual((await tab.locator('.prr-page-said').allTextContents()).join(''), '');
  });
});

test('looking for a file stops as soon as the reader presses something', { skip: S.skip }, async () => {
  const far = Object.assign(rows()[0], { id: 99, node_id: 'far', thread: 'far', path: 'src/zz.ts', line: 3 });
  await on({ rows: [far] }, async (tab: any) => {
    await tab.evaluate(() => { document.body.lastElementChild!.before(Object.assign(document.createElement('div'), { style: 'height:40000px' })); });
    await strip(tab).getByRole('button', { name: 'Next pending comment' }).click();
    await pass(tab, 400);
    assert.ok(await tab.evaluate(() => window.scrollY) > 500, 'it is looking');
    await tab.keyboard.press('Shift');
    await pass(tab, 300);
    const at = await tab.evaluate(() => window.scrollY);
    await pass(tab, 1000);
    assert.strictEqual(await tab.evaluate(() => window.scrollY), at);
    assert.strictEqual((await tab.locator('.prr-page-said').allTextContents()).join(''), '');
  });
});

test('a comment deleted on GitHub leaves the count at once, and an unloaded file reads nothing', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await tab.evaluate(() => { (window as any).reads = 0; const send = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m, cb) => { if ((m as any)!.op === 'pr_comments') (window as any).reads++; return (send as any)(m, cb); }; });
    await scrollDown(tab);
    await tab.evaluate(() => document.querySelectorAll('.diffEntry__a')[2].remove());
    await pass(tab, 1000);
    assert.strictEqual(await tab.evaluate(() => (window as any).reads), 0);
    await tab.evaluate(() => { window.fake.rows = window.fake.rows.filter((r: any) => r.id !== 2); document.getElementById('r2')!.closest('tr')!.remove(); });
    await pass(tab, 1500);
    assert.strictEqual(await toggled(tab), 'Comments, 0 of 19 ready');
    assert.strictEqual(await tab.evaluate(() => (window as any).reads), 1);
    // gone from the page but still on GitHub: read once, not for ever
    await tab.evaluate(() => document.getElementById('r3')!.closest('tr')!.remove());
    await pass(tab, 2500);
    assert.strictEqual(await tab.evaluate(() => (window as any).reads), 2);
  });
});

test('after a scroll by hand Next and Previous start from the screen, and our own scrolling is not one', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await tab.addStyleTag({ content: 'html { scroll-behavior: smooth; }' });
    await scrollDown(tab);
    const press1 = async (name: string) => { await nav(tab).getByRole('button', { name }).click(); await pass(tab, 600); };
    await press1('Next comment');
    const first = Number((await count(tab)).split(' ')[0]);
    // the page shifts as it loads: something tall arrives above, and no scrolling by the reader
    await tab.evaluate(() => document.querySelector('header')!.append(Object.assign(document.createElement('div'), { style: 'height:900px' })));
    await pass(tab, 300);
    await press1('Next comment');
    assert.strictEqual(await count(tab), (first + 1) + ' of 20');
    await press1('Next comment');
    assert.strictEqual(await count(tab), (first + 2) + ' of 20');
    const toward = (n: any) => tab.evaluate((id: any) => window.scrollBy({ top: document.getElementById('r' + id)!.getBoundingClientRect().top - 130, behavior: 'instant' }), n);
    await tab.mouse.move(700, 400);
    await tab.mouse.wheel(0, 10);
    await toward(12);
    await pass(tab, 400);
    await press1('Next comment');
    assert.strictEqual(await count(tab), '12 of 20');
    await toward(17);
    await pass(tab, 400);
    await press1('Previous comment');
    const n = Number((await count(tab)).split(' ')[0]);
    assert.ok(n >= 17 && n <= 20, 'the last one on the screen, not 11: ' + n);
  });
});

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

test('over 24 comments a cell stands for several, and the arrows still stop at each', { skip: S.skip }, async () => {
  const far = Array.from({ length: 20 }, (_, i) => Object.assign(rows()[0]!, { id: 100 + i, node_id: 'far' + i, thread: 'far' + i, path: 'src/menu/list.ts', line: 200 + i }));
  await on({ rows: rows(far as any) }, async (tab: any) => {
    assert.strictEqual(await nav(tab).locator('.prr-track-cell').count(), 20);
    const next = nav(tab).getByRole('button', { name: 'Next pending comment' });
    for (let i = 0; i < 3; i++) { await next.click(); await pass(tab, 500); }
    assert.match(await tab.locator('.prr-announce').textContent(), /^Comment 3 of 40\./);
    assert.strictEqual(await current(tab).getAttribute('aria-label'), 'Comments 3 to 4');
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

test('the toggle swaps the files for the comments, and nothing moves', { skip: S.skip }, async () => {
  await on({ files: true }, async (tab: any) => {
    assert.strictEqual(await label(tab), 'comments ready');
    const files = nav(tab).getByRole('button', { name: /^Files,/ });
    await files.click();
    await pass(tab, 300);
    assert.strictEqual(await toggled(tab), 'Files, 0 of 3 viewed');
    assert.strictEqual(await focusName(tab), 'Files, 0 of 3 viewed');
    assert.strictEqual(await label(tab), 'files viewed');
    assert.strictEqual(await nav(tab).getByRole('button', { name: 'Next unviewed file' }).count(), 1);
    assert.strictEqual(await tab.evaluate(() => window.scrollY), 0);
    assert.strictEqual(await tab.evaluate(() => (window as any).kept), 'files', 'and it is remembered');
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

const AXE = process.env.PRR_AXE || path.join(S.EXT, 'node_modules', 'axe-core', 'axe.min.js');
test('the bar passes axe at rest and with a preview open, light and dark', { skip: S.skip || (fs.existsSync(AXE) ? false : 'axe-core is not installed') }, async () => {
  for (const scheme of ['light', 'dark']) for (const options of [{}, own(mixed())]) {
    await on({ scheme, ...options }, async (tab: any) => {
      await tab.evaluate(fs.readFileSync(AXE, 'utf8'));
      const look = () => tab.evaluate(async () => (await window.axe.run({ include: [['.prr-tracker-host'], ['.prr-page-actions']] } as any,
        { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v: any) => v.id + ': ' + v.nodes.map((n: any) => n.target.join(' ') + ' ' + n.any.map((a: any) => a.message).join(' ')).join(', ')));
      assert.deepStrictEqual(await look(), [], scheme);
      await nav(tab).locator('.prr-track-cell').nth(2).hover();
      await pass(tab, 400);
      await nav(tab).locator('.prr-track-card').waitFor();
      assert.deepStrictEqual(await look(), [], 'preview ' + scheme);
    });
  }
});
